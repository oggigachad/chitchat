import os
import uuid
import secrets
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import Conversation, Message, ProductivityTask, ChitChatUser
from ..sio import emit_event_sync
from ..infra import realtime_messages_counter, publish_kafka_event
from .common import (
    require_auth, create_user_notification, record_audit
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
    all_convs = list(Conversation.objects.all().order_by('-created_at'))

    primary = []
    requests = []

    for c in all_convs:
        parts = [str(p) for p in (c.participants or [])]
        if viewer_id not in parts and (c.is_private or c.type != 'community'):
            continue
        cd = c.to_dict(viewer_id=viewer_id)
        # Skip orphaned direct conversations where the other user no longer exists
        if c.type == 'direct' and len(cd.get('participantUsers') or []) < 2:
            continue
        if c.status == 'pending_request' and str(c.request_recipient_id) == viewer_id:
            requests.append(cd)
        else:
            primary.append(cd)

    return Response({
        'conversations': primary,
        'requests': requests,
        'requestsCount': len(requests),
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

    # If direct conversation with 2 people, check if already exists
    if c_type == 'direct' and len(participants) == 2:
        part_set = set(participants)
        for existing in Conversation.objects.filter(type='direct'):
            if set([str(p) for p in (existing.participants or [])]) == part_set:
                return Response({'conversation': existing.to_dict(viewer_id=str(user.id))})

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
    conv_dict = conv.to_dict(viewer_id=str(user.id))
    for pid in participants:
        emit_event_sync('conversation:new', conv.to_dict(viewer_id=pid), room=f"user:{pid}")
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
        emit_event_sync('conversation:update', conv.to_dict(viewer_id=pid), room=f"user:{pid}")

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

    conv.delete()
    emit_event_sync('conversation:deleted', {'conversationId': conv_id}, room=f"conv:{conv_id}")
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def join_conversation(request):
    user = request.user_obj
    invite_code = request.data.get('inviteCode', '').strip()
    conv = Conversation.objects.filter(invite_code=invite_code).first()
    if not conv:
        return Response({'error': 'Invalid invite code'}, status=404)

    parts = conv.participants or []
    if user.id not in parts:
        parts.append(user.id)
        conv.participants = parts
        conv.save(update_fields=['participants'])

    conv_dict = conv.to_dict()
    emit_event_sync('conversation:update', conv_dict, room=f"conv:{conv.id}")
    return Response({'conversation': conv_dict})


@api_view(['PUT', 'DELETE'])
@require_auth
def update_conversation(request, conv_id):
    user = request.user_obj
    conv = Conversation.objects.filter(id=conv_id).first()
    if not conv:
        return Response({'error': 'Conversation not found'}, status=404)

    parts = [str(p) for p in (conv.participants or [])]
    admins = [str(a) for a in (conv.admins or [])]
    if str(user.id) not in parts and str(user.id) not in admins:
        return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

    if request.method == 'DELETE':
        cid = str(conv.id)
        conv.delete()
        emit_event_sync('conversation:deleted', {'conversationId': cid}, room=f"conv:{cid}")
        for pid in parts:
            emit_event_sync('conversation:deleted', {'conversationId': cid}, room=f"user:{pid}")
        return Response({'success': True, 'deletedId': cid})

    data = request.data
    if 'name' in data: conv.name = data['name']
    if 'isPrivate' in data: conv.is_private = data['isPrivate']
    if 'avatar' in data: conv.avatar = data['avatar']
    if 'channels' in data: conv.channels = data['channels']
    conv.save()
    conv_dict = conv.to_dict()
    emit_event_sync('conversation:update', conv_dict, room=f"conv:{conv.id}")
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


def send_message(request, conv_id):
    user = request.user_obj
    conv = Conversation.objects.filter(id=conv_id).first()
    if not conv:
        return Response({'error': 'Conversation not found'}, status=404)

    parts = [str(p) for p in (conv.participants or [])]
    if str(user.id) not in parts:
        return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

    data = request.data

    # Enforce Message Request restrictions
    if conv.status == 'pending_request' and str(conv.request_recipient_id) != str(user.id):
        msg_type = data.get('type', 'text')
        if msg_type != 'text':
            return Response({'error': 'Cannot send attachments or media until the message request is accepted.'}, status=403)
        limit = int(os.getenv('MESSAGE_REQUEST_LIMIT', '1'))
        sent_count = conv.messages.filter(sender_id=str(user.id), deleted=False).count()
        if sent_count >= limit:
            return Response({'error': f'You can send only {limit} message(s) until your request is accepted.'}, status=403)

    msg = Message.objects.create(
        id=str(uuid.uuid4()),
        conversation=conv,
        sender_id=user.id,
        sender_name=user.full_name or user.username,
        sender_avatar=user.avatar_url or '',
        text=data.get('text', ''),
        type=data.get('type', 'text'),
        media_url=data.get('mediaUrl', ''),
        media_name=data.get('mediaName', ''),
        file_size=data.get('fileSize', 0),
        status='sent',
        is_secret=data.get('isSecret', False),
        encrypted_data=data.get('encryptedData'),
        reply_to_id=data.get('replyToId'),
        forward_from_id=data.get('forwardFromId'),
        pinned=False,
        reactions=[]
    )

    realtime_messages_counter.labels(type=msg.type).inc()
    msg_dict = msg.to_dict()

    # Emit to conversation room & individual users
    emit_event_sync('message:new', msg_dict, room=f"conv:{conv.id}")
    emit_event_sync('conversation:updated', conv.to_dict(viewer_id=user.id), room=f"conv:{conv.id}")
    emit_event_sync('conversation:activity', {'conversationId': conv.id, 'lastMessage': msg_dict})
    for pid in (conv.participants or []):
        if pid != user.id:
            create_user_notification(pid, 'MESSAGE', f"New message from {user.username}", msg.text[:50] or '[Attachment]', actor_id=user.id, conv_id=conv.id)

    # Publish real-time event to Kafka
    try:
        publish_kafka_event('chitchat-messages', msg.id, {'conversation_id': conv.id, 'sender_id': user.id, 'message_id': msg.id})
    except Exception:
        pass

    return Response({'message': msg_dict})


@api_view(['PUT'])
@require_auth
def update_message(request, msg_id):
    user = request.user_obj
    msg = Message.objects.filter(id=msg_id).first()
    if not msg:
        return Response({'error': 'Message not found'}, status=404)

    conv = msg.conversation
    parts = [str(p) for p in (conv.participants or [])]
    if str(user.id) not in parts and (conv.is_private or conv.type != 'community'):
        return Response({'error': 'Forbidden: You are not a participant in this conversation'}, status=403)

    data = request.data
    if 'reactionEmoji' in data:
        emoji = str(data['reactionEmoji'])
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
    if 'deleted' in data:
        is_sender = str(msg.sender_id) == str(user.id)
        is_admin = str(user.id) in [str(a) for a in (conv.admins or [])]
        if not is_sender and not is_admin:
            return Response({'error': 'Forbidden: You cannot delete this message'}, status=403)
        msg.deleted = data['deleted']

    msg.save()
    msg_dict = msg.to_dict()
    emit_event_sync('message:update', msg_dict, room=f"conv:{msg.conversation_id}")
    emit_event_sync('message:updated', msg_dict, room=f"conv:{msg.conversation_id}")
    return Response({'message': msg_dict})


@api_view(['POST'])
@require_auth
def convert_message_to_task(request, msg_id):
    user = request.user_obj
    msg = Message.objects.filter(id=msg_id).first()
    if not msg:
        return Response({'error': 'Message not found'}, status=404)

    task = ProductivityTask.objects.create(
        id=str(uuid.uuid4()),
        title=msg.text[:100] or 'Task from message',
        description=f"Converted from message by {msg.sender_name}:\n{msg.text}",
        status='todo',
        priority='medium',
        assigned_to=[user.id],
        creator_id=user.id
    )
    return Response({'success': True, 'task': task.to_dict()})
