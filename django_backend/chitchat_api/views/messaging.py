import os
import uuid
import secrets
from datetime import timedelta
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import Conversation, Message, ProductivityTask, ChitChatUser
from ..sio import emit_event_sync
from ..infra import realtime_messages_counter, publish_kafka_event
from .common import (
    require_auth, create_user_notification, record_audit, check_spam_and_enforce_ban
)


@api_view(['GET', 'POST'])
@require_auth
def conversations_endpoint(request):
    if request.method == 'GET':
        return get_conversations(request)
    return create_conversation(request)


@api_view(['GET', 'POST'])
@require_auth
def conversation_messages_endpoint(request, conv_id):
    if request.method == 'GET':
        return get_messages(request, conv_id)
    return send_message(request, conv_id)


def get_conversations(request):
    user = request.user_obj
    viewer_id = str(user.id)
    convs = list(
        Conversation.objects.filter(
            Q(participants__contains=[viewer_id]) | Q(type='community', is_private=False)
        ).order_by('-created_at')[:100]
    )

    conv_ids = [c.id for c in convs]
    all_part_ids = set()
    for c in convs:
        for p in (c.participants or []):
            all_part_ids.add(str(p))

    user_map = {
        str(u.id): u.to_safe_dict()
        for u in ChitChatUser.objects.filter(id__in=all_part_ids)
    } if all_part_ids else {}

    last_msg_map = {}
    if conv_ids:
        latest_msgs = (
            Message.objects.filter(conversation_id__in=conv_ids, deleted=False)
            .order_by('conversation_id', '-created_at')
            .distinct('conversation_id')
        )
        for m in latest_msgs:
            last_msg_map[str(m.conversation_id)] = m

    from django.db.models import Count
    pending_ids = [c.pk for c in convs if c.status == 'pending_request']
    sent_counts = dict(Message.objects.filter(conversation_id__in=pending_ids, sender_id=viewer_id,
        deleted=False).values('conversation_id').annotate(total=Count('pk')).values_list('conversation_id','total'))
    primary = []
    from django.db.models import Count
    unread = dict(Message.objects.filter(conversation_id__in=[c.pk for c in convs], deleted=False)
        .exclude(sender_id=viewer_id).exclude(readers__pk=viewer_id).values('conversation_id')
        .annotate(total=Count('pk')).values_list('conversation_id','total'))
    requests_list = []

    for c in convs:
        parts = [str(p) for p in (c.participants or [])]
        if viewer_id not in parts and (c.is_private or c.type != 'community'):
            continue
        cd = c.to_dict(
            viewer_id=viewer_id,
            last_msg_provided=True,
            last_msg_obj=last_msg_map.get(str(c.id)),
            pending_sent=sent_counts.get(c.pk, 0),
            user_map=user_map,
        )
        cd['unreadCount'] = unread.get(c.pk,0)
        # Skip orphaned direct conversations where the other user no longer exists
        if c.type == 'direct' and len(cd.get('participantUsers') or []) < 2:
            continue
        if c.status == 'pending_request' and str(c.request_recipient_id) == viewer_id:
            requests_list.append(cd)
        else:
            primary.append(cd)

    return Response({
        'conversations': primary,
        'requests': requests_list,
        'requestsCount': len(requests_list),
    })


def create_conversation(request):
    user = request.user_obj
    data = request.data
    c_type = data.get('type', 'direct')
    name = (data.get('name') or data.get('title') or '').strip()
    is_private = data.get('isPrivate', True)
    raw_participants = data.get('participants') or data.get('participantIds') or []
    participants = list(set([str(p) for p in raw_participants] + [str(user.id)]))

    # If > 2 participants, it is a group chat
    if len(participants) > 2 and c_type == 'direct':
        c_type = 'group'

    with transaction.atomic():
        # If direct conversation with 2 people, check if already exists using indexed participant filter
        if c_type == 'direct' and len(participants) == 2:
            part_set = set(participants)
            user_map = {
                str(u.id): u.to_safe_dict()
                for u in ChitChatUser.objects.filter(id__in=participants)
            }
            for existing in Conversation.objects.select_for_update().filter(type='direct', participants__contains=[str(user.id)]):
                if set([str(p) for p in (existing.participants or [])]) == part_set:
                    return Response({'conversation': existing.to_dict(viewer_id=str(user.id), user_map=user_map)})

        status = 'active'
        request_recipient_id = None

        if c_type == 'direct' and len(participants) == 2:
            other_id = [p for p in participants if p != str(user.id)][0]
            other_user = ChitChatUser.objects.filter(id=other_id).first()
            if other_user:
                # Check blocks
                if str(user.id) in (other_user.blocked_users or []) or str(other_user.id) in (user.blocked_users or []):
                    return Response({'error': 'Cannot message this user due to privacy preferences'}, status=403)

                other_follows_me = str(user.id) in [str(x) for x in (other_user.following or [])]
                i_follow_other = str(other_user.id) in [str(x) for x in (user.following or [])]

                if not other_follows_me and not (other_follows_me and i_follow_other):
                    # Public account or not following back -> Message Request
                    status = 'pending_request'
                    request_recipient_id = str(other_user.id)

        conv = Conversation.objects.create(
            id=str(uuid.uuid4()),
            type=c_type,
            name=name or ('Group Chat' if c_type == 'group' else ''),
            avatar=data.get('avatar', ''),
            is_private=is_private,
            participants=participants,
            admins=[user.id],
            status=status,
            request_recipient_id=request_recipient_id,
            channels=data.get('channels', [{'id': 'c1', 'name': 'general', 'type': 'text'}]) if c_type == 'community' else [],
            invite_code=secrets.token_urlsafe(8)
        )
    user_map = {
        str(u.id): u.to_safe_dict()
        for u in ChitChatUser.objects.filter(id__in=participants)
    }
    conv_dict = conv.to_dict(viewer_id=str(user.id), last_msg_provided=True, last_msg_obj=None, user_map=user_map)
    for pid in participants:
        emit_event_sync('conversation:new', conv.to_dict(viewer_id=pid, last_msg_provided=True, last_msg_obj=None, user_map=user_map), room=f"user:{pid}")
    return Response({'conversation': conv_dict}, status=201)


@api_view(['POST'])
@require_auth
def accept_conversation_request(request, conv_id):
    user = request.user_obj
    conv = Conversation.objects.filter(id=conv_id).first()
    if not conv:
        return Response({'error': 'Conversation not found'}, status=404)

    if str(conv.request_recipient_id) != str(user.id):
        return Response({'error': 'Only the recipient can accept this message request'}, status=403)

    conv.status = 'active'
    conv.request_accepted_at = timezone.now()
    conv.save(update_fields=['status', 'request_accepted_at'])

    conv_dict = conv.to_dict(viewer_id=str(user.id))
    emit_event_sync('conversation:request_accepted', conv_dict, room=f"conv:{conv.id}")
    for pid in (conv.participants or []):
        emit_event_sync('conversation:updated', conv.to_dict(viewer_id=pid), room=f"user:{pid}")

    return Response({'success': True, 'conversation': conv_dict})


@api_view(['POST'])
@require_auth
def decline_conversation_request(request, conv_id):
    user = request.user_obj
    conv = Conversation.objects.filter(id=conv_id).first()
    if not conv:
        return Response({'error': 'Conversation not found'}, status=404)

    if str(conv.request_recipient_id) != str(user.id):
        return Response({'error': 'Only the recipient can decline this message request'}, status=403)

    participants = list(conv.participants)
    conv.delete()
    for pid in participants:
        emit_event_sync('conversation:deleted', {'conversationId': conv_id}, room=f"user:{pid}")
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def join_conversation(request):
    user = request.user_obj
    invite_code = request.data.get('inviteCode', '').strip()
    with transaction.atomic():
        conv = Conversation.objects.select_for_update().filter(invite_code=invite_code).first()
        if not conv:
            return Response({'error': 'Invalid invite code'}, status=404)

        parts = list(conv.participants or [])
        if user.id not in parts:
            parts.append(user.id)
            conv.participants = parts
            conv.save(update_fields=['participants'])
        conv_dict = conv.to_dict()

    emit_event_sync('conversation:updated', conv_dict, room=f"conv:{conv.id}")
    return Response({'conversation': conv_dict})


@api_view(['PUT', 'DELETE'])
@require_auth
def update_conversation(request, conv_id):
    user = request.user_obj
    with transaction.atomic():
        conv = Conversation.objects.select_for_update().filter(id=conv_id).first()
        if not conv:
            return Response({'error': 'Conversation not found'}, status=404)

        parts = [str(p) for p in (conv.participants or [])]
        admins = [str(a) for a in (conv.admins or [])]
        if str(user.id) not in parts and str(user.id) not in admins:
            return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

        if request.method == 'DELETE':
            cid = str(conv.id)
            # Non-admin members of group/community leave the conversation instead of deleting it for everyone
            if conv.type in ('group', 'community') and admins and str(user.id) not in admins:
                conv.participants = [p for p in parts if p != str(user.id)]
                conv.save(update_fields=['participants'])
                left_dict = conv.to_dict()
            else:
                conv.delete()
                left_dict = None
        else:
            data = request.data
            if 'name' in data:
                conv.name = data['name']
            if 'isPrivate' in data:
                conv.is_private = bool(data['isPrivate'])
            if 'avatar' in data:
                conv.avatar = data['avatar']
            if 'channels' in data:
                conv.channels = data['channels']
            if 'retentionSeconds' in data or 'retention_seconds' in data:
                raw_secs = data.get('retentionSeconds', data.get('retention_seconds', 0))
                try:
                    secs = max(0, int(raw_secs or 0))
                except (TypeError, ValueError):
                    secs = 0
                conv.retention_seconds = secs
                secs_to_mode = {0: 'off', 60: '1m', 3600: '1h', 86400: '24h', 604800: '7d'}
                if 'disappearingMode' not in data and 'disappearing_mode' not in data and 'ephemeralMode' not in data:
                    conv.disappearing_mode = secs_to_mode.get(secs, f'{secs}s')
            raw_mode = data.get('disappearingMode', data.get('disappearing_mode', data.get('ephemeralMode')))
            if raw_mode is not None:
                mode = str(raw_mode).strip().lower() or 'off'
                if mode in ('keep', 'none', 'forever', '0'):
                    mode = 'off'
                conv.disappearing_mode = mode
                if 'retentionSeconds' not in data and 'retention_seconds' not in data:
                    mode_to_secs = {'off': 0, '1m': 60, '1h': 3600, '24h': 86400, '7d': 604800, 'after_seen': 0}
                    conv.retention_seconds = mode_to_secs.get(mode, conv.retention_seconds or 0)
            if data.get('toggleMute'):
                muted = [str(x) for x in (user.muted_conversations or [])]
                cid_str = str(conv.id)
                if cid_str in muted:
                    muted = [x for x in muted if x != cid_str]
                else:
                    muted.append(cid_str)
                user.muted_conversations = muted
                user.save(update_fields=['muted_conversations'])
            if 'togglePinMessageId' in data and data['togglePinMessageId']:
                mid = str(data['togglePinMessageId'])
                pinned_list = [str(x) for x in (conv.pinned_message_ids or [])]
                if conv.pinned_message_id and conv.pinned_message_id not in pinned_list:
                    pinned_list.append(str(conv.pinned_message_id))
                if mid in pinned_list:
                    pinned_list.remove(mid)
                    Message.objects.filter(id=mid, conversation=conv).update(pinned=False)
                else:
                    pinned_list.append(mid)
                    Message.objects.filter(id=mid, conversation=conv).update(pinned=True)
                conv.pinned_message_ids = pinned_list
                conv.pinned_message_id = pinned_list[-1] if pinned_list else None
            conv.save()
            conv_dict = conv.to_dict(viewer_id=str(user.id))

    if request.method == 'DELETE':
        if left_dict is not None:
            emit_event_sync('conversation:deleted', {'conversationId': cid}, room=f"user:{user.id}")
            emit_event_sync('conversation:updated', left_dict, room=f"conv:{cid}")
            return Response({'success': True, 'leftId': cid})
        emit_event_sync('conversation:deleted', {'conversationId': cid}, room=f"conv:{cid}")
        for pid in parts:
            emit_event_sync('conversation:deleted', {'conversationId': cid}, room=f"user:{pid}")
        return Response({'success': True, 'deletedId': cid})

    emit_event_sync('conversation:updated', conv_dict, room=f"conv:{conv.id}")
    emit_event_sync('conversation:updated', conv_dict, room=f"conv:{conv.id}")
    return Response({'conversation': conv_dict})


def get_messages(request, conv_id):
    """
    Returns conversation messages with cursor pagination and limit enforcement.
    """
    user = request.user_obj
    conv = Conversation.objects.filter(id=conv_id).first()
    if not conv:
        return Response({'error': 'Conversation not found'}, status=404)

    parts = [str(p) for p in (conv.participants or [])]
    if str(user.id) not in parts and (conv.is_private or conv.type != 'community'):
        return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

    before_id = request.query_params.get('before_id') or request.query_params.get('cursor')
    limit = min(int(request.query_params.get('limit', 50)), 100)

    qs = Message.objects.filter(conversation_id=conv_id, deleted=False).order_by('-created_at')
    if conv.retention_seconds and conv.retention_seconds > 0:
        cutoff = timezone.now() - timedelta(seconds=conv.retention_seconds)
        qs = qs.filter(created_at__gte=cutoff)
    elif conv.disappearing_mode == 'after_seen':
        qs = qs.exclude(status='read')
    if before_id:
        cursor_msg = Message.objects.filter(id=before_id).first()
        if cursor_msg:
            qs = qs.filter(created_at__lt=cursor_msg.created_at)

    msgs_page = list(qs[:limit])
    next_cursor = msgs_page[-1].id if len(msgs_page) == limit else None
    msgs_page.reverse()
    return Response({
        'messages': [m.to_dict() for m in msgs_page],
        'next_cursor': next_cursor,
        'has_more': next_cursor is not None,
    })


@transaction.atomic
def send_message(request, conv_id):
    user = request.user_obj
    spam_resp = check_spam_and_enforce_ban(user, 'send_message', max_per_min=20, ban_days=5)
    if spam_resp is not None:
        return spam_resp

    conv = Conversation.objects.select_for_update().filter(id=conv_id).first()
    if not conv:
        return Response({'error': 'Conversation not found'}, status=404)

    parts = [str(p) for p in (conv.participants or [])]
    if str(user.id) not in parts:
        return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

    client_id = str(request.data.get('clientId') or '').strip() or None
    if client_id:
        if len(client_id) > 100:
            return Response({'error': 'Invalid message ID'}, status=400)
        prior = conv.messages.filter(sender_id=user.id, client_id=client_id).first()
        if prior:
            return Response({'message': prior.to_dict()})

    # Mutual-follow + 1-time message request enforcement for direct conversations
    recipient_online = False
    if conv.type == 'direct':
        other_ids = [p for p in parts if p != str(user.id)]
        if other_ids:
            other_user = ChitChatUser.objects.filter(id=other_ids[0]).first()
            if other_user:
                from ..sio import user_sockets
                other_follows_me = str(user.id) in [str(x) for x in (other_user.following or [])]
                i_follow_other = str(other_user.id) in [str(x) for x in (user.following or [])]
                if other_follows_me and i_follow_other and conv.status == 'pending_request':
                    conv.status = 'active'
                    conv.save()
                recipient_online = bool(user_sockets.get(str(other_user.id))) or other_user.presence == 'online'
                if str(user.id) in (other_user.blocked_users or []) or str(other_user.id) in (user.blocked_users or []):
                    return Response({'error': 'Conversation unavailable'}, status=403)

    data = request.data
    msg_type = data.get('type') or data.get('messageType') or 'text'
    raw_atts = list(data.get('attachments')) if isinstance(data.get('attachments'), list) else []

    # Preserve rich shared post/clip metadata cleanly so shared photos & ChitClips render as rich media cards in DMs
    shared_post = data.get('sharedPost')
    if isinstance(shared_post, dict):
        shared_media_url = shared_post.get('mediaUrl') or shared_post.get('media_url') or ''
        shared_entry = {
            'type': 'shared_post',
            'postId': shared_post.get('id') or '',
            'url': shared_media_url,
            'thumbnailUrl': shared_post.get('thumbnailUrl') or shared_post.get('thumbnail_url') or '',
            'mediaType': shared_post.get('mediaType') or shared_post.get('media_type') or 'image',
            'isReel': bool(shared_post.get('isReel') or shared_post.get('is_reel')),
            'caption': shared_post.get('caption') or '',
            'author': shared_post.get('author') or {},
            'sharedPost': shared_post,
        }
        if not any(isinstance(a, dict) and a.get('type') in ('shared_post','post','clip') for a in raw_atts):
            raw_atts.insert(0, shared_entry)
        if msg_type == 'text':
            msg_type = 'shared_post'

    first_att = raw_atts[0] if raw_atts and isinstance(raw_atts[0], dict) else {}

    # Enforce Message Request restrictions
    if conv.status == 'pending_request' and str(conv.request_recipient_id) != str(user.id):
        if msg_type != 'text' or raw_atts:
            return Response({'error': 'Cannot send attachments or media until the message request is accepted.'}, status=403)
        limit = int(os.getenv('MESSAGE_REQUEST_LIMIT', '1'))
        sent_count = conv.messages.filter(sender_id=str(user.id), deleted=False).count()
        if sent_count >= limit:
            return Response({'code': 'MESSAGE_REQUEST_LIMIT', 'error': f'You can send only {limit} message(s) until your request is accepted.'}, status=403)

    msg = Message.objects.create(
        client_id=client_id,
        id=str(uuid.uuid4()),
        conversation=conv,
        sender_id=user.id,
        sender_name=user.full_name or user.username,
        sender_avatar=user.avatar_url or '',
        text=data.get('text', ''),
        type=msg_type,
        media_url=data.get('mediaUrl') or first_att.get('url', ''),
        media_name=data.get('mediaName') or first_att.get('originalName', ''),
        file_size=int(data.get('fileSize') or first_att.get('size') or 0),
        attachments=raw_atts,
        status='delivered' if recipient_online else 'sent',
        is_secret=bool(data.get('isSecret', False)),
        encrypted_data=data.get('encryptedData'),
        reply_to_id=data.get('replyToId'),
        forward_from_id=data.get('forwardFromId') or data.get('forwardedFrom'),
        pinned=False,
        reactions={}
    )

    realtime_messages_counter.labels(type=msg.type).inc()
    msg_dict = msg.to_dict()

    from ..models import Workflow
    # Only opted-in participants can receive tasks from inbound messages.
    text = (msg.text or '').casefold()
    owners = set()
    if '#task' in text or 'todo:' in text:
        owners.add(str(user.id))
    eligible = parts if conv.status == 'active' else [str(user.id)]
    for uid, keyword in Workflow.objects.filter(created_by__in=eligible, active=True).exclude(
            trigger_keyword='').values_list('created_by', 'trigger_keyword'):
        if keyword.casefold() in text:
            owners.add(uid)
    for owner in ChitChatUser.objects.filter(pk__in=owners):
        ProductivityTask.objects.create(
            title=msg.text[:255], priority='high', creator_id=owner.id,
            assignee_id=owner.id, assignee_name=owner.full_name or owner.username,
            conversation_id=conv.id)
        emit_event_sync('productivity:updated', {}, room=f"user:{owner.id}")

    emit_event_sync('message:new', msg_dict, room=[f"user:{pid}" for pid in parts])
    for pid_str in parts:
        if pid_str != str(user.id):
            create_user_notification(pid_str, 'MESSAGE', f"New message from {user.username}", msg.text[:50] or '[Attachment]', actor_id=user.id, conv_id=conv.id)

    publish_kafka_event('chitchat-messages', msg.id, {
        'conversation_id': conv.id, 'sender_id': user.id, 'message_id': msg.id})
    return Response({'message': msg_dict})


@api_view(['PUT'])
@require_auth
def update_message(request, msg_id):
    user = request.user_obj
    with transaction.atomic():
        msg = Message.objects.select_for_update().select_related('conversation').filter(id=msg_id).first()
        if not msg:
            return Response({'error': 'Message not found'}, status=404)

        conv = msg.conversation
        parts = [str(p) for p in (conv.participants or [])]
        if str(user.id) not in parts and (conv.is_private or conv.type != 'community'):
            return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

        data = request.data
        if 'reactionEmoji' in data:
            emoji = str(data['reactionEmoji'])[:32]
            curr = dict(msg.reactions) if isinstance(msg.reactions, dict) else {}
            uids = list(curr.get(emoji, []))
            uid_str = str(user.id)
            if uid_str in uids:
                uids.remove(uid_str)
                if not uids:
                    del curr[emoji]
                else:
                    curr[emoji] = uids
            else:
                uids.append(uid_str)
                curr[emoji] = uids
            msg.reactions = curr

        if 'pinned' in data:
            msg.pinned = bool(data['pinned'])
        if 'text' in data:
            if str(msg.sender_id) != str(user.id):
                return Response({'error': 'Forbidden: Only the author can edit this message'}, status=403)
            msg.text = data['text']
        if 'deleted' in data or 'deleteMessage' in data:
            is_sender = str(msg.sender_id) == str(user.id)
            is_admin = str(user.id) in [str(a) for a in (conv.admins or [])]
            if not is_sender and not is_admin:
                return Response({'error': 'Forbidden: You cannot delete this message'}, status=403)
            msg.deleted = bool(data.get('deleted', data.get('deleteMessage')))

        msg.save()
        msg_dict = msg.to_dict()

    emit_event_sync('message:update', msg_dict, room=f"conv:{msg.conversation_id}")
    emit_event_sync('message:updated', msg_dict, room=f"conv:{msg.conversation_id}")
    return Response({'message': msg_dict})


@api_view(['POST'])
@require_auth
def convert_message_to_task(request, msg_id):
    user = request.user_obj
    msg = Message.objects.select_related('conversation').filter(id=msg_id).first()
    if not msg:
        return Response({'error': 'Message not found'}, status=404)

    conv = msg.conversation
    parts = [str(p) for p in (conv.participants or [])]
    if str(user.id) not in parts and (conv.is_private or conv.type != 'community'):
        return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

    task = ProductivityTask.objects.create(
        id=str(uuid.uuid4()),
        title=msg.text[:100] or 'Task from message',
        description=f"Converted from message by {msg.sender_name}:\n{msg.text}",
        status='todo',
        priority='medium',
        assignee_id=str(user.id),
        assignee_name=user.full_name or user.username,
        creator_id=str(user.id),
        conversation_id=str(conv.id),
    )
    emit_event_sync('productivity:updated', {}, room=f"user:{user.id}")
    return Response({'success': True, 'task': task.to_dict()})


@api_view(['POST'])
@require_auth
@transaction.atomic
def read_messages(request,conv_id):
    uid = str(request.user_obj.pk)
    conv = Conversation.objects.filter(pk=conv_id,participants__contains=[uid]).first()
    if not conv:
        return Response(status=404)
    ids = request.data.get('ids')
    if not isinstance(ids,list) or len(ids)>100 or not all(isinstance(i,str) for i in ids):
        return Response(status=400)
    msgs = Message.objects.filter(conversation_id=conv_id,pk__in=ids,deleted=False).exclude(sender_id=uid).exclude(readers__pk=uid)
    fresh = list(msgs.values_list('pk',flat=True))
    if fresh:
        request.user_obj.seen_messages.add(*fresh)
        Message.objects.filter(pk__in=fresh).update(status='read')
        emit_event_sync('messages:read',{'conversationId':conv_id,'userId':uid,'ids':fresh},room=[f'user:{p}' for p in conv.participants])
    return Response({'read':len(fresh)})
