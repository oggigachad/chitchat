import os
import socketio
import uuid
from datetime import datetime
from asgiref.sync import async_to_sync

def _build_redis_manager():
    try:
        import socket
        r_host = os.getenv('REDIS_HOST', '127.0.0.1')
        if r_host == 'localhost':
            r_host = '127.0.0.1'
        r_port = int(os.getenv('REDIS_PORT', '6379'))
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.3)
        ok = s.connect_ex((r_host, r_port)) == 0
        s.close()
        if ok:
            redis_url = f'redis://{r_host}:{r_port}/0'
            return socketio.AsyncRedisManager(redis_url)
    except Exception:
        pass
    return None

# Async Socket.IO Server backed by Redis Pub/Sub for distributed real-time delivery
_redis_mgr = _build_redis_manager()
sio = socketio.AsyncServer(
    async_mode='asgi',
    client_manager=_redis_mgr,
    cors_allowed_origins='*',
)

# Track online sockets: socket_id -> user_id
online_sockets = {}
user_sockets = {} # user_id -> set of socket_ids
airdrop_nearby = {} # sid -> { id, username, fullName, avatar, presence }


async def _set_user_presence(user_id_str: str, presence: str):
    from asgiref.sync import sync_to_async
    from django.utils import timezone
    from .models import ChitChatUser

    now = timezone.now()

    @sync_to_async
    def _update():
        user = ChitChatUser.objects.filter(id=user_id_str).first()
        if not user:
            return presence
        # Preserve explicit custom presence modes ('busy', 'invisible') on socket connect
        if presence == 'online' and user.presence in ('busy', 'invisible'):
            user.last_seen = now
            user.save(update_fields=['last_seen'])
            return 'offline' if user.presence == 'invisible' else user.presence
        if presence == 'offline' and user.presence == 'invisible':
            user.last_seen = now
            user.save(update_fields=['last_seen'])
            return 'offline'
        user.presence = presence
        user.last_seen = now
        user.save(update_fields=['presence', 'last_seen'])
        return presence

    effective_presence = presence
    try:
        effective_presence = await _update()
    except Exception:
        pass
    return now.isoformat(), effective_presence


async def _broadcast_airdrop_nearby():
    seen = {}
    for info in airdrop_nearby.values():
        uid = str(info.get('id', ''))
        if uid and uid not in seen:
            seen[uid] = info
    await sio.emit('airdrop:nearby_list', {'users': list(seen.values())}, room='airdrop:radar')


def emit_event_sync(event: str, data: dict, room: str = None):
    """
    Safely emit an event to Socket.IO clients from synchronous Django views,
    and persist into TransactionalOutbox for reliable Kafka streaming.
    """
    try:
        coro = sio.emit(event, data, room=room)
        async_to_sync(lambda: coro)()
    except Exception:
        pass

    try:
        import json
        from .models import TransactionalOutbox
        clean_data = json.loads(json.dumps(data, default=str)) if isinstance(data, (dict, list)) else {}
        key = 'sys'
        if isinstance(clean_data, dict):
            key = str(clean_data.get('id') or clean_data.get('userId') or clean_data.get('targetId') or clean_data.get('postId') or clean_data.get('conversationId') or 'sys')
        TransactionalOutbox.objects.create(
            topic='chitchat-social-events',
            key=f"{event}:{key}",
            payload={'event': event, 'data': clean_data, 'room': room}
        )
    except Exception:
        pass



@sio.event
async def connect(sid, environ):
    pass


@sio.event
async def disconnect(sid):
    if sid in airdrop_nearby:
        airdrop_nearby.pop(sid, None)
        await _broadcast_airdrop_nearby()
    user_id = online_sockets.pop(sid, None)
    if user_id and user_id in user_sockets:
        user_sockets[user_id].discard(sid)
        if not user_sockets[user_id]:
            del user_sockets[user_id]
            last_seen_iso, effective_presence = await _set_user_presence(user_id, 'offline')
            # Emit user presence update with exact lastSeen timestamp
            await sio.emit('presence:update', {'userId': user_id, 'presence': effective_presence, 'lastSeen': last_seen_iso})


@sio.event
async def auth_identify(sid, data):
    if not isinstance(data, dict):
        return
    user_id = data.get('userId')
    token = data.get('token') or data.get('accessToken')
    if token:
        try:
            import jwt
            from .views.common import JWT_SECRET
            payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
            token_user_id = payload.get('userId')
            if token_user_id:
                user_id = str(token_user_id)
        except Exception:
            # Cryptographic token rejected: do not authorize spoofed user_id
            return

    if not user_id:
        return
    user_id_str = str(user_id)
    online_sockets[sid] = user_id_str
    if user_id_str not in user_sockets:
        user_sockets[user_id_str] = set()
    user_sockets[user_id_str].add(sid)

    last_seen_iso, effective_presence = await _set_user_presence(user_id_str, 'online')
    await sio.enter_room(sid, f"user:{user_id_str}")
    await sio.emit('presence:update', {'userId': user_id_str, 'presence': effective_presence, 'lastSeen': last_seen_iso})


@sio.on('airdrop:join')
async def on_airdrop_join(sid, data):
    if isinstance(data, dict) and data.get('id'):
        airdrop_nearby[sid] = {
            'id': str(data.get('id')),
            'username': data.get('username', ''),
            'fullName': data.get('fullName', ''),
            'avatar': data.get('avatar', '/default_avatar.svg'),
            'presence': 'online',
        }
        await sio.enter_room(sid, 'airdrop:radar')
        await _broadcast_airdrop_nearby()


@sio.on('airdrop:leave')
async def on_airdrop_leave(sid, data=None):
    airdrop_nearby.pop(sid, None)
    await sio.leave_room(sid, 'airdrop:radar')
    await _broadcast_airdrop_nearby()


# Support both colon and underscore event names for Socket.IO clients
@sio.on('auth:identify')
async def on_auth_identify(sid, data):
    await auth_identify(sid, data)


@sio.on('conversation:join')
async def on_conversation_join(sid, data):
    if isinstance(data, dict):
        cid = data.get('conversationId')
        if not cid:
            return
        user_id = online_sockets.get(sid)
        if user_id:
            try:
                from asgiref.sync import sync_to_async
                from .models import Conversation

                @sync_to_async
                def check_access():
                    c = Conversation.objects.filter(id=cid).first()
                    if not c:
                        return False
                    if c.type in ['community', 'public']:
                        return True
                    parts = [str(p) for p in (c.participants or [])]
                    return str(user_id) in parts

                allowed = await check_access()
                if not allowed:
                    return
            except Exception:
                pass

        await sio.enter_room(sid, f"conv:{cid}")


@sio.on('typing:start')
async def on_typing_start(sid, data):
    if isinstance(data, dict):
        cid = data.get('conversationId')
        if cid:
            await sio.emit('typing:update', {**data, 'isTyping': True}, room=f"conv:{cid}", skip_sid=sid)


@sio.on('typing:stop')
async def on_typing_stop(sid, data):
    if isinstance(data, dict):
        cid = data.get('conversationId')
        if cid:
            await sio.emit('typing:update', {**data, 'isTyping': False}, room=f"conv:{cid}", skip_sid=sid)


@sio.on('doc:edit')
async def on_doc_edit(sid, data):
    if isinstance(data, dict):
        await sio.emit('doc:remote_edit', data, skip_sid=sid)


@sio.on('whiteboard:draw')
async def on_whiteboard_draw(sid, stroke):
    await sio.emit('whiteboard:stroke', stroke, skip_sid=sid)


@sio.on('whiteboard:clear')
async def on_whiteboard_clear(sid, data=None):
    await sio.emit('whiteboard:cleared')


@sio.on('webrtc:join-room')
async def on_webrtc_join(sid, data):
    if isinstance(data, dict):
        call_id = data.get('callId')
        user = data.get('user')
        if call_id:
            await sio.enter_room(sid, f"call:{call_id}")
            await sio.emit('webrtc:user-joined', {'socketId': sid, 'user': user}, room=f"call:{call_id}", skip_sid=sid)


@sio.on('webrtc:signal')
async def on_webrtc_signal(sid, data):
    if isinstance(data, dict):
        to_socket_id = data.get('toSocketId')
        call_id = data.get('callId')
        signal_data = data.get('signalData')
        from_user = data.get('fromUser')
        payload = {'fromSocketId': sid, 'signalData': signal_data, 'fromUser': from_user}
        if to_socket_id:
            await sio.emit('webrtc:signal', payload, room=to_socket_id)
        elif call_id:
            await sio.emit('webrtc:signal', payload, room=f"call:{call_id}", skip_sid=sid)


@sio.on('call:reaction')
async def on_call_reaction(sid, data):
    if isinstance(data, dict):
        call_id = data.get('callId')
        if call_id:
            payload = {
                'id': str(uuid.uuid4()),
                'emoji': data.get('emoji', 'Like'),
                'senderName': data.get('senderName', 'Anonymous')
            }
            await sio.emit('call:reaction', payload, room=f"call:{call_id}")


@sio.on('call:remote-control')
async def on_call_remote_control(sid, data):
    if isinstance(data, dict):
        call_id = data.get('callId')
        if call_id:
            await sio.emit('call:remote-control', {
                'action': data.get('action'),
                'requesterName': data.get('requesterName'),
                'timestamp': datetime.utcnow().isoformat()
            }, room=f"call:{call_id}")
