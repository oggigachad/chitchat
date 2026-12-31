from django.db import transaction
import os
import uuid
from datetime import timedelta
from django.db.models import Q
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import CallSession
from ..sio import emit_event_sync
from .common import require_auth, create_user_notification

def get_ice_servers():
    """
    Dynamically builds WebRTC ICE servers list from environment configuration (.env),
    with public STUN + OpenRelay TURN fallback so calls connect across different networks/NATs.
    """
    stun_url = os.getenv('STUN_SERVER_URL', 'stun:stun.l.google.com:19302')
    turn_url = os.getenv('TURN_SERVER_URL', 'turn:openrelay.metered.ca:80')
    turn_user = os.getenv('TURN_USERNAME', 'openrelayproject')
    turn_cred = os.getenv('TURN_CREDENTIAL', 'openrelayproject')

    servers = [
        {'urls': [stun_url, 'stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:openrelay.metered.ca:80']},
    ]
    if turn_url:
        servers.append({
            'urls': f"{turn_url}?transport=udp" if '?' not in turn_url else turn_url,
            'username': turn_user,
            'credential': turn_cred,
        })
        servers.append({
            'urls': f"{turn_url}?transport=tcp" if '?' not in turn_url else turn_url,
            'username': turn_user,
            'credential': turn_cred,
        })
        if 'openrelay.metered.ca:80' in turn_url:
            servers.append({
                'urls': 'turns:openrelay.metered.ca:443?transport=tcp',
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
    # Filter calls in SQL where current user is host or participant before slicing
    authorized_calls = [
        c.to_dict()
        for c in CallSession.objects.filter(
            Q(host_id=user_id_str)
            | Q(participants__contains=[user_id_str])
            | Q(participants__contains=[{'id': user_id_str}])
        ).order_by('-started_at')[:50]
    ]
    return Response({'calls': authorized_calls, 'iceServers': get_ice_servers()})


@transaction.atomic
def create_call(request):
    user = request.user_obj
    data = request.data
    call_type = data.get('callType') or data.get('type') or 'video'
    ice_servers = get_ice_servers()

    target_ids = list(data.get('participantIds') or [])
    if data.get('targetUserId'):
        target_ids.append(data.get('targetUserId'))

    conv_id = (data.get('conversationId') or '').strip()
    group = False
    if call_type not in ('voice', 'video'):
        return Response({'error':'Choose voice or video.'}, status=400)
    if conv_id:
        from ..models import Conversation
        conv_obj = Conversation.objects.select_for_update().filter(id=conv_id).first()
        if not conv_obj or str(user.id) not in [str(p.get('id') if isinstance(p, dict) else p) for p in conv_obj.participants]:
            return Response({'error': 'Conversation unavailable'}, status=404)
        group = conv_obj.type == 'group'
        target_ids = list(conv_obj.participants or [])
        if group:
            previous = CallSession.objects.select_for_update().filter(
                conversation_id=conv_id, ended_at=None, status__in=['active','ringing']
            ).order_by('-started_at').first()
            if previous and previous.is_group:
                if timezone.now().timestamp() - max(p.get('seen',previous.started_at.timestamp())
                                                    for p in previous.participants) < 50:
                    return Response({'error':'There is already a call in this group.'}, status=409)
                previous.ended_at = timezone.now()
                previous.status = 'ended'
                previous.save()

    from ..models import ChitChatUser
    participant_entries = [user.to_safe_dict()]
    seen_uids = {str(user.id)}
    other_target_ids = []
    for tid in target_ids:
        raw_tid = tid.get('id') if isinstance(tid, dict) else tid
        tid_str = str(raw_tid or '').strip()
        if tid_str and tid_str not in seen_uids:
            seen_uids.add(tid_str)
            other_target_ids.append(tid_str)

    if group:
        if not 2 <= len(seen_uids) <= 6:
            return Response({'error':'Group calls support 2 to 6 members.'}, status=400)
        participant_entries[0]['callState'] = 'joined'
    elif len(other_target_ids) != 1:
        return Response({'error':'Choose one other person for a direct call.'}, status=400)

    # Mutual-follow enforcement & simultaneous-call ("glare") auto-connect for 1-on-1 direct calls
    if not group and len(other_target_ids) == 1:
        # Lock both participants in the same order for simultaneous calls.
        pair = {str(u.id): u for u in ChitChatUser.objects.select_for_update()
                .filter(id__in=seen_uids).order_by('id')}
        target = pair.get(other_target_ids[0])
        if not target:
            return Response({'error': 'User unavailable'}, status=404)
        user = pair[str(user.id)]
        if target:
            my_following = [str(x) for x in (user.following or [])]
            target_following = [str(x) for x in (target.following or [])]
            if str(target.id) not in my_following or str(user.id) not in target_following:
                return Response({'error': 'You can only call users who follow you back.'}, status=403)

            # Check if target is ALREADY calling us right now (simultaneous call collision within 45s)
            recent_cutoff = timezone.now() - timedelta(seconds=45)
            existing_glare_call = (
                CallSession.objects.filter(
                    host_id=str(target.id),
                    status='ringing',
                    ended_at__isnull=True,
                    started_at__gte=recent_cutoff,
                )
                .order_by('-started_at')
                .first()
            )
            if existing_glare_call and not existing_glare_call.is_group:
                eparts = existing_glare_call.participants or []
                is_for_me = (
                    (conv_id and str(existing_glare_call.conversation_id) == conv_id)
                    or any(
                        (str(p.get('id', '')) if isinstance(p, dict) else str(p)) == str(user.id)
                        for p in eparts
                    )
                )
                if is_for_me and len(eparts) == 2:
                    existing_glare_call.status = 'active'
                    existing_glare_call.save(update_fields=['status'])
                    merged_dict = existing_glare_call.to_dict()
                    merged_dict['iceServers'] = ice_servers
                    merged_dict['host'] = target.to_safe_dict()
                    merged_dict['hostName'] = target.full_name or target.username
                    merged_dict['hostAvatar'] = target.avatar_url or '/default_avatar.svg'
                    merged_dict['callType'] = existing_glare_call.type or call_type
                    merged_dict['peerOnline'] = True
                    merged_dict['autoConnected'] = True
                    emit_event_sync('call:accepted', merged_dict, room=f"user:{target.id}")
                    emit_event_sync('call:accepted', merged_dict, room=f"user:{user.id}")
                    emit_event_sync('call:accepted', merged_dict, room=f"call:{existing_glare_call.id}")
                    return Response({'call': merged_dict, 'iceServers': ice_servers, 'autoConnected': True}, status=200)

    for tid_str in other_target_ids:
        tu = ChitChatUser.objects.filter(id=tid_str).first()
        if not tu or str(user.pk) in (tu.blocked_users or []) or tid_str in (user.blocked_users or []):
            return Response({'error':'A participant is unavailable.'}, status=403)
        if group:
            participant_entries.append({'id': tid_str, 'fullName': tu.full_name,
                                        'username': tu.username, 'callState':'invited'})
        else:
            participant_entries.append(tu.to_safe_dict())

    call = CallSession.objects.create(
        id=str(uuid.uuid4()),
        conversation_id=conv_id,
        host_id=user.id,
        type=call_type,
        status='ringing',
        participants=participant_entries
    )
    from ..sio import user_sockets
    peer_online = any(
        bool(user_sockets.get(tid)) or (
            ChitChatUser.objects.filter(id=tid, presence='online').exists()
        )
        for tid in seen_uids
        if tid != str(user.id)
    )

    call_dict = call.to_dict()
    call_dict['iceServers'] = ice_servers
    call_dict['host'] = user.to_safe_dict()
    call_dict['hostName'] = user.full_name or user.username
    call_dict['hostAvatar'] = user.avatar_url or '/default_avatar.svg'
    call_dict['callType'] = call_type
    call_dict['peerOnline'] = peer_online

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
@transaction.atomic
def update_call(request, call_id):
    user = request.user_obj
    call = CallSession.objects.select_for_update().filter(id=call_id).first()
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
    if call.ended_at or call.status in ('ended', 'missed'):
        return Response({'error': 'This call has already ended.'}, status=409)
    if call.is_group:
        return update_group(call, user_id_str, data.get('status'))
    if 'status' in data:
        if data['status'] not in ('active', 'ended', 'declined', 'missed'):
            return Response({'error': 'Invalid call status'}, status=400)
        if call.status == 'active' and data['status'] in ('declined', 'missed'):
            return Response({'error': 'This call has already been answered.'}, status=409)
        if data['status'] == 'active' and (call.status != 'ringing' or is_host):
            return Response({'error':'Call already answered or unavailable'}, status=409)
        call.status = data['status']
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
        if data.get('status') == 'active':
            emit_event_sync('call:accepted', call_dict, room=f"user:{uid}")
        if call.status in ('ended', 'missed'):
            emit_event_sync('call:ended', call_dict, room=f"user:{uid}")
        emit_event_sync('calls:updated', {}, room=f"user:{uid}")

    if data.get('status') == 'active':
        emit_event_sync('call:accepted', call_dict, room=f"call:{call.id}")
    if call.status in ('ended', 'missed'):
        emit_event_sync('call:ended', call_dict, room=f"call:{call.id}")

    return Response({'call': call_dict})


def update_group(call, uid, action):
    # Caller holds the session row lock. Never replace membership from a client payload.
    members = {str(p['id']): p for p in call.participants}
    member = members.get(uid)
    if not member:
        return Response({'error':'Not invited'}, status=403)
    state = member['callState']
    now = timezone.now().timestamp()
    expired = []
    for key, other in members.items():
        if other['callState'] == 'invited' and now - call.started_at.timestamp() >= 30:
            other['callState'] = 'missed'
            expired.append(key)
        elif key != uid and other['callState'] == 'joined' and now - other.get('seen',call.started_at.timestamp()) > 50:
            other['callState'] = 'left'
            expired.append(key)
    if action == 'heartbeat' and state == 'joined':
        member['seen'] = now
        if not expired:
            call.save(update_fields=['participants'])
            return Response({'call':call.to_dict()})
    elif action == 'active' and member['callState'] == 'invited':
        member['seen'] = now
        member['callState'] = 'joined'
        call.status = 'active'
    elif action in ('declined','missed') and state == 'invited':
        member['callState'] = 'declined'
    elif action == 'ended' and state == 'joined':
        member['callState'] = 'left'
    else:
        return Response({'error':'Invitation already handled'}, status=409)

    joined = sum(p['callState'] == 'joined' for p in members.values())
    invited = sum(p['callState'] == 'invited' for p in members.values())
    if not joined or (joined == 1 and not invited):
        call.ended_at = timezone.now()
        call.duration = int((call.ended_at - call.started_at).total_seconds())
        call.status = 'ended' if call.status == 'active' else 'missed'
    call.save()
    result = call.to_dict()
    rooms = [f'user:{key}' for key in members]
    emit_event_sync('group:state', result, room=rooms)
    if call.ended_at:
        emit_event_sync('call:ended', result, room=rooms)
    else:
        for key in expired:
            emit_event_sync('call:ended', result, room=f'user:{key}')
    if not call.ended_at and action != 'heartbeat':
        emit_event_sync('call:accepted' if action == 'active' else 'call:ended', result, room=f'user:{uid}')
    emit_event_sync('calls:updated', {}, room=rooms)
    return Response({'call': result})
