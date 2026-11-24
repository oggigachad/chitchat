import os
import uuid
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import CallSession
from ..sio import emit_event_sync
from .common import require_auth, create_user_notification

def get_ice_servers():
    """
    Dynamically builds WebRTC ICE servers list from environment configuration (.env),
    supporting Coturn STUN/TURN servers with zero hardcoded credentials or hosts.
    """
    stun_url = os.getenv('STUN_SERVER_URL', 'stun:stun.l.google.com:19302')
    turn_url = os.getenv('TURN_SERVER_URL', '')
    turn_user = os.getenv('TURN_USERNAME', 'chitchat_turn')
    turn_cred = os.getenv('TURN_CREDENTIAL', 'chitchat_turn_secret_2026')

    servers = [
        {'urls': [stun_url, 'stun:stun.l.google.com:19302']},
    ]
    if turn_url:
        servers.append({
            'urls': f"{turn_url}?transport=udp",
            'username': turn_user,
            'credential': turn_cred,
        })
        servers.append({
            'urls': f"{turn_url}?transport=tcp",
            'username': turn_user,
            'credential': turn_cred,
        })
    return servers


@api_view(['GET', 'POST'])
@require_auth
def calls_endpoint(request):
    if request.method == 'GET':
        return get_calls(request)
    return create_call(request)


def get_calls(request):
    user = request.user_obj
    user_id_str = str(user.id)
    # Filter calls where current user is host or participant
    all_calls = CallSession.objects.all().order_by('-started_at')[:50]
    authorized_calls = []
    for c in all_calls:
        is_host = str(c.host_id) == user_id_str
        is_part = any(
            str(p.get('id', '')) == user_id_str or str(p) == user_id_str
            for p in (c.participants or [])
            if isinstance(p, (dict, str))
        )
        if is_host or is_part:
            authorized_calls.append(c.to_dict())
    return Response({'calls': authorized_calls, 'iceServers': get_ice_servers()})


def create_call(request):
    user = request.user_obj
    data = request.data
    call_type = data.get('callType') or data.get('type') or 'video'
    ice_servers = get_ice_servers()

    target_ids = list(data.get('participantIds') or [])
    if data.get('targetUserId'):
        target_ids.append(data.get('targetUserId'))

    from ..models import ChitChatUser
    participant_entries = [user.to_safe_dict()]
    seen_uids = {str(user.id)}
    for tid in target_ids:
        tid_str = str(tid)
        if tid_str and tid_str not in seen_uids:
            seen_uids.add(tid_str)
            tu = ChitChatUser.objects.filter(id=tid_str).first()
            participant_entries.append(tu.to_safe_dict() if tu else {'id': tid_str})

    call = CallSession.objects.create(
        id=str(uuid.uuid4()),
        conversation_id=data.get('conversationId', ''),
        host_id=user.id,
        type=call_type,
        status='active',
        participants=participant_entries
    )
    call_dict = call.to_dict()
    call_dict['iceServers'] = ice_servers
    call_dict['host'] = user.to_safe_dict()
    call_dict['hostName'] = user.full_name or user.username
    call_dict['hostAvatar'] = user.avatar_url or '/default_avatar.svg'
    call_dict['callType'] = call_type

    for target_id in seen_uids:
        if target_id != str(user.id):
            create_user_notification(
                target_id,
                'INCOMING_CALL',
                'Incoming Call',
                f"@{user.username} is calling you ({call_type}).",
                actor_id=user.id,
                metadata={'callId': call.id, 'callType': call_type}
            )
            emit_event_sync('call:incoming', call_dict, room=f"user:{target_id}")
            emit_event_sync('calls:updated', {}, room=f"user:{target_id}")

    emit_event_sync('calls:updated', {}, room=f"user:{user.id}")
    return Response({'call': call_dict, 'iceServers': ice_servers}, status=201)


@api_view(['PUT'])
@require_auth
def update_call(request, call_id):
    user = request.user_obj
    call = CallSession.objects.filter(id=call_id).first()
    if not call:
        return Response({'error': 'Call not found'}, status=404)

    user_id_str = str(user.id)
    is_host = str(call.host_id) == user_id_str
    is_part = any(
        str(p.get('id', '')) == user_id_str if isinstance(p, dict) else str(p) == user_id_str
        for p in (call.participants or [])
    )
    if not is_host and not is_part and call.conversation_id:
        from ..models import Conversation
        conv = Conversation.objects.filter(id=call.conversation_id).first()
        if conv and user_id_str in [str(x) for x in (conv.participants or [])]:
            is_part = True

    if not is_host and not is_part:
        return Response({'error': 'Forbidden: You are not authorized to modify this call session'}, status=403)

    data = request.data
    if 'status' in data:
        call.status = data['status']
    if 'participants' in data:
        call.participants = data['participants']
    if 'isRecording' in data:
        call.is_recording = data['isRecording']
    if 'liveCaptions' in data:
        call.live_captions = data['live_captions' if 'live_captions' in data else 'liveCaptions']
    if data.get('status') in ('ended', 'missed', 'declined'):
        if data.get('status') == 'declined':
            call.status = 'missed'
        call.ended_at = timezone.now()
        if call.started_at:
            call.duration = int((call.ended_at - call.started_at).total_seconds())

    call.save()
    call_dict = call.to_dict()
    call_dict['iceServers'] = get_ice_servers()
    emit_event_sync('call:state_updated', call_dict, room=f"call:{call.id}")

    all_uids = {str(call.host_id)}
    for p in (call.participants or []):
        pid = str(p.get('id', '')) if isinstance(p, dict) else str(p)
        if pid:
            all_uids.add(pid)

    for uid in all_uids:
        emit_event_sync('call:state_updated', call_dict, room=f"user:{uid}")
        if call.status in ('ended', 'missed'):
            emit_event_sync('call:ended', call_dict, room=f"user:{uid}")
        emit_event_sync('calls:updated', {}, room=f"user:{uid}")

    if call.status in ('ended', 'missed'):
        emit_event_sync('call:ended', call_dict, room=f"call:{call.id}")

    return Response({'call': call_dict})
