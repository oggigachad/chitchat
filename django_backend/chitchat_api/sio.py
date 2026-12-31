import logging
from django.db import transaction
logger = logging.getLogger(__name__)
import asyncio
import os
import socketio
import uuid
from datetime import datetime
from asgiref.sync import async_to_sync

def _build_redis_manager():
    if os.getenv('DISABLE_REDIS_PUBSUB', '').lower() in ('1', 'true', 'yes'):
        return None
    from django.conf import settings
    import socket
    from urllib.parse import urlparse
    url = getattr(settings, 'CHAT_REDIS_URL', '') or ''
    if not url:
        return None
    try:
        parsed = urlparse(url)
        host = parsed.hostname or '127.0.0.1'
        port = parsed.port or 6379
        with socket.create_connection((host, port), timeout=0.25):
            pass
    except OSError:
        logger.warning("Redis unreachable at %s; Socket.IO running in single-node mode.", url)
        return None
    return socketio.AsyncRedisManager(url)


_extra_sio_origins = [
    o.strip().rstrip('/')
    for o in os.getenv('CORS_ALLOWED_ORIGINS', os.getenv('FRONTEND_URL', '')).split(',')
    if o.strip()
]
_allowed_sio_origins = list(dict.fromkeys([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:4000',
    'http://127.0.0.1:4000',
    *_extra_sio_origins,
]))

# Async Socket.IO Server backed by Redis Pub/Sub with explicit origin allowlist
_sio_cors = (
    _allowed_sio_origins
    if (os.getenv('APP_ENV') == 'production' and _extra_sio_origins)
    else '*'
)
_redis_mgr = _build_redis_manager()
sio = socketio.AsyncServer(
    async_mode='asgi',
    client_manager=_redis_mgr,
    cors_allowed_origins=_sio_cors,
)

# Track online sockets: socket_id -> user_id
online_sockets = {}
user_sockets = {} # user_id -> set of socket_ids
airdrop_nearby = {} # sid -> { id, username, fullName, avatar, presence }


async def _presence_count(uid, sid, remove=False):
    if not _redis_mgr:
        return len(user_sockets.get(uid, ()))
    from django.conf import settings
    import redis.asyncio as redis
    import time
    now = int(time.time())
    name = 'presence:leases:' + uid
    async with redis.from_url(settings.CHAT_REDIS_URL, socket_timeout=2) as client:
        async with client.pipeline(transaction=True) as pipe:
            pipe.zremrangebyscore(name, '-inf', now)
            if remove:
                pipe.zrem(name, sid)
            else:
                pipe.zadd(name, {sid: now + 90})
                pipe.expire(name, 120)
                pipe.zadd('presence:expiry', {uid: now + 90})
            pipe.zcard(name)
            return (await pipe.execute())[-1]


@sio.on('presence:heartbeat')
async def heartbeat(sid, data=None):
    uid = online_sockets.get(sid)
    if uid:
        await _presence_count(uid, sid)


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
    from math import radians, cos, hypot
    import json
    participants = list(airdrop_nearby.items())
    # Share AirDrop nearby participants across workers via Redis when available
    if _redis_mgr:
        try:
            from django.conf import settings
            import redis.asyncio as redis
            async with redis.from_url(settings.CHAT_REDIS_URL, socket_timeout=1.5) as client:
                for sid, me in participants:
                    await client.hset('airdrop:nearby:v1', sid, json.dumps(me))
                await client.expire('airdrop:nearby:v1', 120)
                raw_all = await client.hgetall('airdrop:nearby:v1')
                if raw_all:
                    participants = [
                        (k.decode() if isinstance(k, bytes) else k, json.loads(v))
                        for k, v in raw_all.items()
                    ]
        except Exception:
            pass

    for sid, me in participants:
        if sid not in airdrop_nearby:
            continue
        nearby = {}
        for _, other in participants:
            if other['id'] == me['id'] or other['id'] in me.get('blocked', []) or me['id'] in other.get('blocked', []):
                continue
            distance = 111 * hypot(me['lat']-other['lat'],
                ((me['lon']-other['lon']+180)%360-180)*cos(radians(me['lat'])))
            if distance <= 5:
                nearby[other['id']] = {k:other[k] for k in ('id','username','fullName','avatar','presence')}
        await sio.emit('airdrop:nearby_list', {'users':list(nearby.values())},room=sid)


_EPHEMERAL_EVENTS = {
    'presence:update', 'typing:update', 'group:state', 'calls:updated', 'users:updated',
    'airdrop:nearby_list', 'whiteboard:stroke', 'doc:remote_edit',
}


def _deliver(event, data, room):
    async def send():
        await asyncio.wait_for(sio.emit(event, data, room=room), timeout=2)
    try:
        async_to_sync(send)()
    except Exception:
        logger.exception("Realtime delivery failed for %s", event)


def emit_event_sync(event: str, data: dict, room=None):
    """Persist once per event and notify connected devices after commit."""
    import json
    from .models import TransactionalOutbox
    clean = json.loads(json.dumps(data, default=str))
    if event not in _EPHEMERAL_EVENTS:
        key = next((clean.get(k) for k in ('id','userId','targetId','postId','conversationId')
                    if isinstance(clean, dict) and clean.get(k)), 'sys')
        try:
            TransactionalOutbox.objects.create(
                topic='chitchat-social-events', key=f"{event}:{key}"[:255],
                payload={'event': event, 'data': clean, 'room': room})
        except Exception:
            logger.exception("Outbox persistence failed for %s", event)
            raise
    for target in room if isinstance(room, list) else [room]:
        transaction.on_commit(lambda target=target: _deliver(event, clean, target))


@sio.event
async def connect(sid, environ):
    pass


@sio.event
async def disconnect(sid, reason=None):
    for room in list(sio.rooms(sid)):
        if room.startswith('mesh:') and room.count(':') == 1:
            await sio.emit('group:gone', {'callId': room[5:], 'sid': sid}, room=room, skip_sid=sid)
    if sid in airdrop_nearby:
        airdrop_nearby.pop(sid, None)
        await _broadcast_airdrop_nearby()
    user_id = online_sockets.pop(sid, None)
    if user_id and user_id in user_sockets:
        user_sockets[user_id].discard(sid)
        if not user_sockets[user_id]:
            del user_sockets[user_id]
        if not await _presence_count(user_id, sid, remove=True):
            last_seen_iso, effective_presence = await _set_user_presence(user_id, 'offline')
            # Emit user presence update with exact lastSeen timestamp
            await sio.emit('presence:update', {'userId': user_id, 'presence': effective_presence, 'lastSeen': last_seen_iso})


@sio.event
async def auth_identify(sid, data):
    if not isinstance(data, dict):
        return
    token = data.get('token') or data.get('accessToken')
    if not token:
        return

    from asgiref.sync import sync_to_async
    import jwt
    from .views.common import JWT_SECRET
    from .models import UserSession, JWTAuthRecord, ChitChatUser

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
        user_id = str(payload.get('userId') or '')
        session_id = payload.get('sessionId')
    except Exception:
        return

    if not user_id:
        return

    @sync_to_async
    def _verify_active_session():
        if session_id:
            if JWTAuthRecord.objects.filter(session_id=session_id, is_revoked=True).exists():
                return None
            if not UserSession.objects.filter(id=session_id, user_id=user_id).exists():
                return None
        elif JWTAuthRecord.objects.filter(access_token=token, is_revoked=True).exists():
            return None
        return ChitChatUser.objects.filter(id=user_id).first()

    user_obj = await _verify_active_session()
    if not user_obj or not sio.manager.is_connected(sid,'/'):
        return

    user_id_str = str(user_obj.id)
    online_sockets[sid] = user_id_str
    if user_id_str not in user_sockets:
        user_sockets[user_id_str] = set()
    user_sockets[user_id_str].add(sid)

    await _presence_count(user_id_str, sid)
    last_seen_iso, effective_presence = await _set_user_presence(user_id_str, 'online')
    if not sio.manager.is_connected(sid,'/'):
        return
    await sio.enter_room(sid, f"user:{user_id_str}")
    await sio.emit("auth:ready", {}, room=sid)
    await sio.enter_room(sid, 'authenticated:workspace')
    await sio.emit('presence:update', {'userId': user_id_str, 'presence': effective_presence, 'lastSeen': last_seen_iso})

    # Never downgrade read receipts when an offline recipient reconnects.
    @sync_to_async
    def _mark_pending_delivered():
        from .models import Conversation, Message
        convs = list(Conversation.objects.filter(participants__contains=[user_id_str]).values_list('id', flat=True))
        if not convs:
            return []
        pending_msgs = list(Message.objects.filter(conversation_id__in=convs, status='sent', deleted=False).exclude(sender_id=user_id_str)[:100])
        if not pending_msgs:
            return []
        ids = [m.id for m in pending_msgs]
        Message.objects.filter(id__in=ids,status='sent').update(status='delivered')
        updated = []
        for m in Message.objects.filter(id__in=ids,status='delivered'):
            updated.append((str(m.sender_id), str(m.conversation_id), m.to_dict()))
        return updated

    try:
        delivered_items = await _mark_pending_delivered()
        for sender_uid, cid, m_dict in delivered_items:
            await sio.emit('message:updated', m_dict, room=f"user:{sender_uid}")
            await sio.emit('message:updated', m_dict, room=f"conv:{cid}")
    except Exception:
        pass


@sio.on('airdrop:join')
async def on_airdrop_join(sid, data):
    uid = online_sockets.get(sid)
    if not uid or not isinstance(data, dict):
        return
    from asgiref.sync import sync_to_async
    from .models import ChitChatUser

    user = await sync_to_async(lambda: ChitChatUser.objects.filter(id=uid).first())()
    if not user:
        return

    lat,lon=data.get('lat'),data.get('lon')
    if not (isinstance(lat,(int,float)) and isinstance(lon,(int,float)) and -90<=lat<=90 and -180<=lon<=180):
        return
    airdrop_nearby[sid] = {
        'lat':round(lat,2),'lon':round(lon,2),'blocked':user.blocked_users or [],
        'id': str(user.id),
        'username': user.username,
        'fullName': user.full_name,
        'avatar': user.avatar_url or '/default_avatar.svg',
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
    user_id = online_sockets.get(sid)
    if not user_id or not isinstance(data, dict):
        return
    cid = data.get('conversationId')
    if not cid:
        return
    try:
        from asgiref.sync import sync_to_async
        from .models import Conversation

        @sync_to_async
        def check_access():
            c = Conversation.objects.filter(id=cid).first()
            if not c:
                return False
            if c.type == 'community' and not c.is_private:
                return True
            parts = [str(p) for p in (c.participants or [])]
            return str(user_id) in parts

        allowed = await check_access()
        if not allowed:
            return
    except Exception:
        return

    await sio.enter_room(sid, f"conv:{cid}")


@sio.on('typing:start')
async def on_typing_start(sid, data):
    if sid not in online_sockets or not isinstance(data, dict):
        return
    cid = data.get('conversationId')
    if cid and f"conv:{cid}" in sio.rooms(sid):
        await sio.emit('typing:update', {**data, 'userId': online_sockets[sid], 'isTyping': True}, room=f"conv:{cid}", skip_sid=sid)


@sio.on('typing:stop')
async def on_typing_stop(sid, data):
    if sid not in online_sockets or not isinstance(data, dict):
        return
    cid = data.get('conversationId')
    if cid and f"conv:{cid}" in sio.rooms(sid):
        await sio.emit('typing:update', {**data, 'userId': online_sockets[sid], 'isTyping': False}, room=f"conv:{cid}", skip_sid=sid)


@sio.on('room:leave')
async def leave_room(sid, data):
    room = data.get('room') if isinstance(data, dict) else None
    if isinstance(room, str) and room.startswith(('call:', 'conv:', 'note:')) and room in sio.rooms(sid):
        await sio.leave_room(sid, room)


@sio.on('doc:join')
async def join_doc(sid, data):
    from .models import Note
    uid = online_sockets.get(sid)
    if not uid or not isinstance(data, dict):
        return
    note = await Note.objects.filter(id=data.get('noteId')).afirst()
    if note and (str(note.author_id) == uid or uid in (note.shared_with or [])):
        await sio.enter_room(sid, f"note:{note.id}")
        await sio.emit('doc:saved', note.to_dict(), room=sid)


@sio.on('doc:edit')
async def on_doc_edit(sid, data):
    uid = online_sockets.get(sid)
    if not uid or not isinstance(data, dict):
        return
    note_id = data.get('noteId')
    if not note_id:
        return
    from asgiref.sync import sync_to_async
    from .models import Note

    @sync_to_async
    def _can_edit_note():
        n = Note.objects.filter(id=note_id).first()
        if not n:
            return False
        return str(n.author_id) == str(uid) or str(uid) in [str(x) for x in (n.shared_with or [])]

    if await _can_edit_note():
        note_room = f"note:{note_id}"
        await sio.enter_room(sid, note_room)
        await sio.emit('doc:remote_edit', data, room=note_room, skip_sid=sid)


@sio.on('whiteboard:draw')
async def on_whiteboard_draw(sid, stroke):
    uid = online_sockets.get(sid)
    if not uid or not isinstance(stroke, dict):
        return
    from asgiref.sync import sync_to_async
    from .models import WhiteboardStroke

    tagged_stroke = {**stroke, 'userId': uid}

    @sync_to_async
    def _persist_stroke():
        WhiteboardStroke.objects.create(stroke_data=tagged_stroke)
        # Bound table to latest 1000 strokes
        excess_ids = list(
            WhiteboardStroke.objects.order_by('-created_at').values_list('id', flat=True)[1000:]
        )
        if excess_ids:
            WhiteboardStroke.objects.filter(id__in=excess_ids).delete()

    try:
        await _persist_stroke()
    except Exception:
        pass
    await sio.emit('whiteboard:stroke', tagged_stroke, room='authenticated:workspace', skip_sid=sid)


@sio.on('whiteboard:clear')
async def on_whiteboard_clear(sid, data=None):
    uid = online_sockets.get(sid)
    if not uid:
        return
    from asgiref.sync import sync_to_async
    from .models import WhiteboardStroke
    try:
        await sync_to_async(lambda: WhiteboardStroke.objects.filter(stroke_data__userId=uid).delete())()
    except Exception:
        pass
    await sio.emit('whiteboard:cleared', {'userId': uid}, room='authenticated:workspace')


@sio.on('webrtc:join-room')
async def on_webrtc_join(sid, data):
    uid = online_sockets.get(sid)
    if not uid or not isinstance(data, dict):
        return
    call_id = data.get('callId')
    user = data.get('user')
    if not call_id:
        return
    from asgiref.sync import sync_to_async
    from .models import CallSession, Conversation

    @sync_to_async
    def _can_join_call():
        c = CallSession.objects.filter(id=call_id, ended_at__isnull=True, status__in=['active', 'ringing']).first()
        if not c or c.is_group:
            return False
        if str(c.host_id) == str(uid):
            return True
        if any((str(p.get('id', '')) if isinstance(p, dict) else str(p)) == str(uid) for p in (c.participants or [])):
            return True
        if c.conversation_id:
            conv = Conversation.objects.filter(id=c.conversation_id).first()
            if conv and str(uid) in [str(x) for x in (conv.participants or [])]:
                return True
        return False

    if not await _can_join_call():
        return

    await sio.enter_room(sid, f"call:{call_id}")
    await sio.emit('webrtc:user-joined', {'callId': call_id, 'socketId': sid, 'user': user}, room=f"call:{call_id}", skip_sid=sid)


@sio.on('webrtc:signal')
async def on_webrtc_signal(sid, data):
    if sid not in online_sockets or not isinstance(data, dict):
        return
    to_socket_id = data.get('toSocketId')
    call_id = data.get('callId')
    signal_data = data.get('signalData')
    from_user = data.get('fromUser')
    rooms = sio.rooms(sid)
    payload = {'callId': call_id, 'fromSocketId': sid, 'signalData': signal_data, 'fromUser': from_user}
    if call_id:
        if f"call:{call_id}" not in rooms:
            return
        if to_socket_id and f"call:{call_id}" in sio.rooms(to_socket_id):
            await sio.emit('webrtc:signal', payload, room=to_socket_id)
        else:
            await sio.emit('webrtc:signal', payload, room=f"call:{call_id}", skip_sid=sid)
    elif to_socket_id:
        call_rooms = [r for r in rooms if r.startswith('call:')]
        target_rooms = set(sio.rooms(to_socket_id))
        if any(r in target_rooms for r in call_rooms):
            await sio.emit('webrtc:signal', payload, room=to_socket_id)


@sio.on('call:reaction')
async def on_call_reaction(sid, data):
    if sid not in online_sockets or not isinstance(data, dict):
        return
    call_id = data.get('callId')
    if call_id and f"call:{call_id}" in sio.rooms(sid):
        payload = {
            'id': str(uuid.uuid4()),
            'emoji': str(data.get('emoji', 'Like'))[:16],
            'senderName': str(data.get('senderName', 'Member'))[:60]
        }
        await sio.emit('call:reaction', payload, room=f"call:{call_id}")


@sio.on('call:remote-control')
async def on_call_remote_control(sid, data):
    if sid not in online_sockets or not isinstance(data, dict):
        return
    call_id = data.get('callId')
    if call_id and f"call:{call_id}" in sio.rooms(sid):
        from django.utils import timezone
        await sio.emit('call:remote-control', {
            'action': data.get('action'),
            'requesterName': data.get('requesterName'),
            'timestamp': timezone.now().isoformat()
        }, room=f"call:{call_id}")


@sio.on('group:join')
async def group_join(sid, data):
    from .models import CallSession, Conversation
    uid = online_sockets.get(sid)
    if not uid or not isinstance(data, dict):
        return
    call = await CallSession.objects.filter(pk=data.get('callId'), ended_at=None).afirst()
    if not call or not call.is_group or not any(
            str(p['id']) == uid and p.get('callState') == 'joined' for p in call.participants):
        return
    if not await Conversation.objects.filter(pk=call.conversation_id, participants__contains=[uid]).aexists():
        return
    room = f'mesh:{call.pk}'
    if room in sio.rooms(sid):
        return
    await sio.enter_room(sid, room)
    await sio.enter_room(sid, f'{room}:{sid}')
    await sio.emit('group:joined', {'callId':call.pk, 'sid':sid, 'uid':uid}, room=room, skip_sid=sid)


@sio.on('group:signal')
async def group_signal(sid, data):
    uid = online_sockets.get(sid)
    if not uid or not isinstance(data, dict):
        return
    cid, target = data.get('callId'), data.get('target')
    room = f'mesh:{cid}'
    if target and room in sio.rooms(sid):
        await sio.emit('group:signal', {'sid':sid, 'uid':uid, 'callId':cid,
                       'signal':data.get('signal')}, room=f'{room}:{target}')


@sio.on('group:leave')
async def group_leave(sid, data):
    cid = data.get('callId') if isinstance(data, dict) else None
    room = f'mesh:{cid}'
    if room in sio.rooms(sid):
        await sio.leave_room(sid, room)
        await sio.leave_room(sid, f'{room}:{sid}')
        await sio.emit('group:gone', {'callId':cid, 'sid':sid}, room=room)
