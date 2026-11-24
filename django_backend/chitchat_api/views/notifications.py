from datetime import timedelta
from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import Notification, ChitChatUser
from ..sio import emit_event_sync
from .common import require_auth, create_user_notification


@api_view(['GET'])
@require_auth
def get_notifications(request):
    """
    Returns purely authentic, real-time notifications for the authenticated user.
    Automatically resurfaces notifications whose snooze timer has expired while hiding actively snoozed ones.
    """
    user = request.user_obj
    now = timezone.now()
    # Unsnooze expired notifications so they resurface as unread
    Notification.objects.filter(
        user_id=user.id,
        snoozed_until__isnull=False,
        snoozed_until__lte=now,
    ).update(snoozed_until=None, read=False)

    notifs = list(
        Notification.objects.filter(user_id=user.id)
        .exclude(snoozed_until__gt=now)
        .order_by('-created_at')[:50]
    )
    return Response({'notifications': [n.to_dict() for n in notifs]})


@api_view(['POST'])
@require_auth
def follow_request_action(request, notif_id):
    action = request.data.get('action') # 'confirm' or 'delete'
    with transaction.atomic():
        me = ChitChatUser.objects.select_for_update().filter(id=request.user_obj.id).first()
        notif = Notification.objects.select_for_update().filter(id=notif_id, user_id=me.id).first()
        if not notif:
            return Response({'error': 'Notification not found'}, status=404)

        actor_username = (notif.metadata or {}).get('actor_username')
        actor = (
            ChitChatUser.objects.select_for_update().filter(id=notif.actor_id).first()
            if notif.actor_id
            else None
        ) or (
            ChitChatUser.objects.select_for_update().filter(username__iexact=actor_username).first()
            if actor_username
            else None
        )

        requests_list = [str(x) for x in (getattr(me, 'follow_requests', []) or [])]
        if actor:
            actor_id_str = str(actor.id)
            if actor_id_str in requests_list:
                requests_list.remove(actor_id_str)
                me.follow_requests = requests_list

            if action == 'confirm':
                followers = [str(x) for x in (me.followers or [])]
                if actor_id_str not in followers:
                    followers.append(actor_id_str)
                    me.followers = followers

                actor_following = [str(x) for x in (actor.following or [])]
                me_id_str = str(me.id)
                if me_id_str not in actor_following:
                    actor_following.append(me_id_str)
                    actor.following = actor_following
                    actor.save(update_fields=['following'])

                from .users import _promote_pending_direct_conversations
                _promote_pending_direct_conversations(recipient_id=me_id_str, sender_id=actor_id_str)

                create_user_notification(
                    actor_id_str,
                    'FOLLOW',
                    'Follow Request Accepted',
                    f"@{me.username} accepted your follow request.",
                    actor_id=me.id,
                    metadata={'actor_username': me.username, 'actor_avatar': me.avatar_url or '/default_avatar.svg'}
                )
                emit_event_sync('user:updated', actor.to_safe_dict(), room=f"user:{actor_id_str}")

        me.save()
        meta = notif.metadata or {}
        meta['status'] = 'confirmed' if action == 'confirm' else 'deleted'
        meta['action_needed'] = False
        notif.metadata = meta
        notif.read = True
        notif.save()

    emit_event_sync('user:updated', me.to_safe_dict(), room=f"user:{me.id}")
    emit_event_sync('users:updated', {})
    return Response({'success': True, 'action': action, 'notification': notif.to_dict()})


@api_view(['PUT', 'DELETE'])
@require_auth
def update_notification(request, notif_id):
    user = request.user_obj
    notif = Notification.objects.filter(id=notif_id, user_id=user.id).first()
    if not notif:
        return Response({'error': 'Notification not found'}, status=404)

    if request.method == 'DELETE':
        notif.delete()
        emit_event_sync('notification:deleted', {'id': str(notif_id)}, room=f"user:{user.id}")
        return Response({'success': True, 'deletedId': notif_id})

    data = request.data
    if 'snoozeMinutes' in data and data['snoozeMinutes']:
        notif.snoozed_until = timezone.now() + timedelta(minutes=int(data['snoozeMinutes']))
        notif.read = False
    elif 'snoozedUntil' in data:
        notif.snoozed_until = data['snoozedUntil']
        if data['snoozedUntil']:
            notif.read = False
    elif 'read' in data:
        notif.read = bool(data['read'])
        if notif.read:
            notif.snoozed_until = None
    notif.save()
    n_dict = notif.to_dict()
    emit_event_sync('notification:updated', n_dict, room=f"user:{user.id}")
    return Response({'notification': n_dict})


@api_view(['POST'])
@require_auth
def mark_all_notifications_read(request):
    user = request.user_obj
    Notification.objects.filter(user_id=user.id, read=False).update(read=True)
    emit_event_sync('notification:read_all', {'userId': str(user.id)}, room=f"user:{user.id}")
    return Response({'success': True})


@api_view(['POST', 'DELETE'])
@require_auth
def clear_all_notifications(request):
    user = request.user_obj
    count, _ = Notification.objects.filter(user_id=user.id).delete()
    emit_event_sync('notification:cleared', {'userId': str(user.id)}, room=f"user:{user.id}")
    return Response({'success': True, 'deletedCount': count})
