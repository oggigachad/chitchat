import os
import uuid
import secrets
import jwt
from django.utils import timezone
from django.db import transaction
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import (
    ChitChatUser, UserSession, JWTAuthRecord, UserBlock, UserReport,
    SocialPost, Highlight, AuditLog, Notification
)
from ..sio import emit_event_sync
from .common import (
    JWT_SECRET, require_auth, get_authenticated_user,
    record_audit, create_user_notification, generate_key_bundle,
    generate_username_suggestions, check_spam_and_enforce_ban
)

@api_view(['GET'])
@require_auth
def get_all_users(request):
    me = request.user_obj
    blocked_ids = set(str(x) for x in (me.blocked_users or []))
    qs = ChitChatUser.objects.exclude(id=me.id).exclude(id__in=blocked_ids).order_by('-created_at')[:100]
    users = [
        u.to_safe_dict()
        for u in qs
        if str(me.id) not in [str(b) for b in (u.blocked_users or [])]
    ]
    return Response({'users': users})


@api_view(['GET', 'PUT', 'POST', 'PATCH'])
@require_auth
def update_profile(request):
    user = request.user_obj
    if request.method == 'GET':
        return Response({'user': user.to_self_dict()})
    data = request.data
    import re
    emoji_pattern = re.compile(r'[\U00010000-\U0010ffff\u2600-\u27bf\u2300-\u23ff\u2b50\u2b55\u200d\ufe0f]')

    was_private = bool(user.is_private)
    updates = {}
    for field in ['full_name', 'username', 'bio', 'status', 'presence', 'avatar_url', 'cover_url', 'dnd_enabled', 'is_private', 'birthday', 'location', 'notification_mode', 'is_onboarded']:
        camel = ''.join(w.capitalize() if i > 0 else w for i, w in enumerate(field.split('_')))
        val = data.get(camel) if camel in data else data.get(field)
        if val is None and field == 'avatar_url':
            val = data.get('avatar')
        if val is not None:
            if isinstance(val, str):
                val = emoji_pattern.sub('', val).strip()
            elif field in ['is_private', 'dnd_enabled', 'is_onboarded']:
                val = bool(val)
            updates[field] = val

    if 'username' in updates:
        new_uname = updates['username']
        if not re.match(r'^[a-zA-Z0-9._]{3,30}$', new_uname):
            return Response({'error': 'Username must be 3-30 characters and contain only letters, numbers, periods, and underscores.'}, status=400)
        if new_uname.lower() != (user.username or '').lower():
            if ChitChatUser.objects.filter(username__iexact=new_uname).exclude(id=user.id).exists():
                return Response({'error': f"The username '{new_uname}' is already taken."}, status=400)

    for url_field in ('avatar_url', 'cover_url'):
        if url_field in updates and updates[url_field]:
            u_val = str(updates[url_field])
            if not (u_val.startswith('http://') or u_val.startswith('https://') or u_val.startswith('/')):
                return Response({'error': f'Invalid URL for {url_field}. Must start with http://, https://, or /.'}, status=400)

    with transaction.atomic():
        user = ChitChatUser.objects.select_for_update().filter(id=user.id).first()
        for field, val in updates.items():
            setattr(user, field, val)

        # If switching from Private -> Public, automatically approve pending follow requests
        if was_private and not user.is_private:
            pending_reqs = [str(x) for x in (getattr(user, 'follow_requests', []) or [])]
            if pending_reqs:
                followers = [str(x) for x in (user.followers or [])]
                me_id_str = str(user.id)
                for req_user in ChitChatUser.objects.select_for_update().filter(id__in=pending_reqs):
                    req_uid = str(req_user.id)
                    if req_uid not in followers:
                        followers.append(req_uid)
                    req_following = [str(x) for x in (req_user.following or [])]
                    if me_id_str not in req_following:
                        req_following.append(me_id_str)
                        req_user.following = req_following
                        req_user.save(update_fields=['following'])
                user.followers = followers
                user.follow_requests = []

        if 'mutedConversations' in data:
            user.muted_conversations = data['mutedConversations']

        user.save()
    effective_pres = 'offline' if user.presence == 'invisible' else user.presence
    emit_event_sync('presence:update', {'userId': user.id, 'presence': effective_pres})
    emit_event_sync('user:updated', user.to_self_dict(), room=f"user:{user.id}")
    emit_event_sync('users:updated', {})
    return Response({'user': user.to_self_dict()})


@api_view(['GET'])
@require_auth
def get_user_followers(request, user_id):
    """
    Returns followers list for user.
    Private account: visible only if viewer follows target or is self.
    Public account: visible directly.
    Includes suggestions below list.
    """
    viewer = request.user_obj
    target = ChitChatUser.objects.filter(id=user_id).first() or ChitChatUser.objects.filter(username__iexact=user_id).first()
    if not target:
        return Response({'error': 'User not found'}, status=404)

    is_self = str(viewer.id) == str(target.id)
    viewer_follows = str(viewer.id) in (target.followers or [])

    if target.is_private and not is_self and not viewer_follows:
        return Response({
            'isPrivate': True,
            'canView': False,
            'message': 'This account is private. Follow this account to see their followers.',
            'users': [],
            'suggestions': []
        }, status=403)

    follower_ids = target.followers or []
    users = [u.to_safe_dict() for u in ChitChatUser.objects.filter(id__in=follower_ids)]

    # Suggestions: users the viewer doesn't follow yet, excluding viewer
    following_ids = set(viewer.following or [])
    following_ids.add(str(viewer.id))
    suggested = [u.to_safe_dict() for u in ChitChatUser.objects.exclude(id__in=following_ids)[:6]]

    return Response({
        'isPrivate': target.is_private,
        'canView': True,
        'users': users,
        'suggestions': suggested
    })


@api_view(['GET'])
@require_auth
def get_user_following(request, user_id):
    """
    Returns following list for user.
    Private account: visible only if viewer follows target or is self.
    Public account: visible directly.
    Includes suggestions below list.
    """
    viewer = request.user_obj
    target = ChitChatUser.objects.filter(id=user_id).first() or ChitChatUser.objects.filter(username__iexact=user_id).first()
    if not target:
        return Response({'error': 'User not found'}, status=404)

    is_self = str(viewer.id) == str(target.id)
    viewer_follows = str(viewer.id) in (target.followers or [])

    if target.is_private and not is_self and not viewer_follows:
        return Response({
            'isPrivate': True,
            'canView': False,
            'message': 'This account is private. Follow this account to see who they follow.',
            'users': [],
            'suggestions': []
        }, status=403)

    following_ids = target.following or []
    users = [u.to_safe_dict() for u in ChitChatUser.objects.filter(id__in=following_ids)]

    # Suggestions: users the viewer doesn't follow yet, excluding viewer
    following_ids_set = set(viewer.following or [])
    following_ids_set.add(str(viewer.id))
    suggested = [u.to_safe_dict() for u in ChitChatUser.objects.exclude(id__in=following_ids_set)[:6]]

    return Response({
        'isPrivate': target.is_private,
        'canView': True,
        'users': users,
        'suggestions': suggested
    })


NEARBY_CLUSTERS = [
    {'mumbai', 'thane', 'navi mumbai', 'pune', 'kalyan', 'dombivli', 'panvel', 'mira-bhayandar'},
    {'delhi', 'new delhi', 'noida', 'greater noida', 'gurugram', 'gurgaon', 'faridabad', 'ghaziabad', 'ncr'},
    {'bengaluru', 'bangalore', 'mysuru', 'mysore'},
    {'hyderabad', 'secunderabad'},
    {'ahmedabad', 'gandhinagar'},
    {'kolkata', 'howrah'},
    {'chennai', 'kanchipuram'},
    {'new york', 'brooklyn', 'queens', 'manhattan', 'jersey city', 'hoboken', 'bronx', 'staten island'},
    {'san francisco', 'oakland', 'san jose', 'berkeley', 'palo alto', 'fremont', 'silicon valley'},
    {'los angeles', 'long beach', 'anaheim', 'santa monica', 'pasadena', 'burbank', 'irvine'},
    {'london', 'croydon', 'watford', 'greenwich'},
    {'tokyo', 'yokohama', 'chiba', 'saitama', 'kawasaki'},
    {'dubai', 'sharjah', 'ajman', 'abu dhabi'},
    {'toronto', 'mississauga', 'brampton', 'markham', 'vaughan'},
    {'sydney', 'parramatta', 'penrith'},
]


def extract_city_tokens(loc_str):
    if not loc_str:
        return set()
    cleaned = loc_str.lower().replace(',', ' ').replace('-', ' ')
    parts = set(p.strip() for p in cleaned.split() if len(p.strip()) > 2)
    for c in loc_str.lower().split(','):
        if c.strip():
            parts.add(c.strip())
    return parts


def is_nearby_location(loc1, loc2):
    if not loc1 or not loc2:
        return False, None
    toks1 = extract_city_tokens(loc1)
    toks2 = extract_city_tokens(loc2)
    overlap = toks1.intersection(toks2)
    meaningful = [t for t in overlap if t not in {'india', 'usa', 'united', 'states', 'kingdom', 'state', 'city'}]
    if meaningful:
        return True, meaningful[0].title()
    for cluster in NEARBY_CLUSTERS:
        has1 = any(t in cluster for t in toks1)
        has2 = any(t in cluster for t in toks2)
        if has1 and has2:
            return True, loc2.split(',')[0].strip()
    return False, None


@api_view(['GET'])
@require_auth
def get_suggestions(request):
    """
    Returns suggested users and suggested posts for discovery.
    Prioritizes:
    1. Contact persons (phone/direct match)
    2. Mutual followers & shared connections
    3. Users from nearby location or nearby metropolitan city
    4. Recently joined creators
    """
    me = request.user_obj
    exclude_ids = set(str(x) for x in (me.following or []))
    exclude_ids.add(str(me.id))
    for b in (me.blocked_users or []):
        exclude_ids.add(str(b))

    candidates = list(ChitChatUser.objects.exclude(id__in=exclude_ids).order_by('-created_at')[:40])
    my_loc = (me.location or '').strip()
    my_following_set = set(str(x) for x in (me.following or []))

    following_users_map = {
        str(u.id): u.username for u in ChitChatUser.objects.filter(id__in=my_following_set)
    }

    scored_candidates = []
    for u in candidates:
        u_loc = (u.location or '').strip()
        u_followers = set(str(x) for x in (u.followers or []))

        # Check mutual connections
        mutual_ids = my_following_set.intersection(u_followers)
        mutual_name = None
        if mutual_ids:
            first_mutual_id = next(iter(mutual_ids))
            mutual_name = following_users_map.get(first_mutual_id)

        # Check contact person
        is_contact_person = False
        if me.mobile and u.mobile and me.mobile.strip() == u.mobile.strip():
            is_contact_person = True

        is_near, matched_city = is_nearby_location(my_loc, u_loc)

        score = 100
        reason = "Recently joined ChitChat"

        if is_contact_person:
            score = -120
            reason = "From your contacts"
        elif mutual_name:
            count = len(mutual_ids)
            score = -100 - count * 10
            if count > 1:
                reason = f"Followed by @{mutual_name} + {count - 1} mutuals"
            else:
                reason = f"Followed by @{mutual_name}"
        elif is_near and matched_city:
            score = -60
            reason = f"Near your city in {matched_city}"
        elif u_loc:
            score = -10
            reason = f"From {u_loc.split(',')[0].strip()}"

        d = u.to_safe_dict()
        d['suggestionReason'] = reason
        scored_candidates.append((score, d))

    scored_candidates.sort(key=lambda x: x[0])
    suggested_users = [item[1] for item in scored_candidates[:10]]

    suggested_posts = [p.to_dict() for p in SocialPost.objects.exclude(author_id=me.id).select_related('author').prefetch_related('comments__author').order_by('-created_at')[:12]]
    return Response({'users': suggested_users, 'posts': suggested_posts})


def _promote_pending_direct_conversations(recipient_id: str, sender_id: str):
    from ..models import Conversation
    convs = Conversation.objects.filter(
        type='direct',
        status='pending_request',
        request_recipient_id=str(recipient_id),
    )
    for conv in convs:
        parts = {str(p) for p in (conv.participants or [])}
        if {str(recipient_id), str(sender_id)}.issubset(parts):
            conv.status = 'active'
            conv.request_accepted_at = timezone.now()
            conv.save(update_fields=['status', 'request_accepted_at'])
            for pid in parts:
                emit_event_sync('conversation:updated', conv.to_dict(viewer_id=pid), room=f"user:{pid}")


@api_view(['POST'])
@require_auth
def toggle_follow(request, user_id):
    if str(user_id) == str(request.user_obj.id):
        return Response({'error': 'Cannot follow yourself'}, status=400)

    with transaction.atomic():
        me = ChitChatUser.objects.select_for_update().filter(id=request.user_obj.id).first()
        target = (
            ChitChatUser.objects.select_for_update().filter(id=user_id).first()
            or ChitChatUser.objects.select_for_update().filter(username__iexact=user_id).first()
        )
        if not me or not target:
            return Response({'error': 'User not found'}, status=404)

        if str(target.id) == str(me.id):
            return Response({'error': 'Cannot follow yourself'}, status=400)

        target_id = str(target.id)
        me_id = str(me.id)

        if target_id in [str(x) for x in (me.blocked_users or [])] or me_id in [str(x) for x in (target.blocked_users or [])]:
            return Response({'error': 'Cannot follow a blocked account'}, status=403)

        following = [str(x) for x in (me.following or [])]
        followers = [str(x) for x in (target.followers or [])]
        target_requests = [str(x) for x in (getattr(target, 'follow_requests', []) or [])]

        desired = request.data.get('following')
        if isinstance(desired, bool) and desired == (target_id in following or me_id in target_requests):
            return Response({'isFollowing': target_id in following, 'isPending': me_id in target_requests,
                             'followersCount': len(followers), 'followingCount': len(following),
                             'me': me.to_self_dict(), 'target': target.to_safe_dict()})

        if target_id in following:
            following = [x for x in following if x != target_id]
            followers = [x for x in followers if x != me_id]
            target_requests = [x for x in target_requests if x != me_id]
            target.follow_requests = target_requests
            is_following = False
            is_pending = False
        elif me_id in target_requests:
            target_requests = [x for x in target_requests if x != me_id]
            target.follow_requests = target_requests
            target.save(update_fields=['follow_requests'])
            Notification.objects.filter(user_id=target.id, actor_id=me.id, type='FOLLOW_REQUEST').delete()
            emit_event_sync('users:updated', {'userId': me_id, 'targetId': target_id})
            return Response({
                'isFollowing': False,
                'isPending': False,
                'followersCount': len(followers),
                'followingCount': len(following),
                'me': me.to_self_dict(),
                'target': target.to_safe_dict(),
            })
        else:
            if target.is_private:
                if me_id not in target_requests:
                    target_requests.append(me_id)
                    target.follow_requests = target_requests
                    target.save(update_fields=['follow_requests'])
                create_user_notification(
                    target.id,
                    'FOLLOW_REQUEST',
                    'Follow Request',
                    f"@{me.username} requested to follow you.",
                    actor_id=me.id,
                    metadata={'action_needed': True, 'actor_username': me.username, 'actor_avatar': me.avatar_url or '/default_avatar.svg', 'target_id': target.id}
                )
                emit_event_sync('user:follow_request', {'targetId': target.id, 'requesterId': me.id, 'requesterUsername': me.username}, room=f"user:{target.id}")
                emit_event_sync('users:updated', {'userId': me_id, 'targetId': target_id}, room=f"user:{target.id}")
                return Response({
                    'isFollowing': False,
                    'isPending': True,
                    'followersCount': len(followers),
                    'followingCount': len(following),
                    'me': me.to_self_dict(),
                    'target': target.to_safe_dict(),
                })
            else:
                if target_id not in following:
                    following.append(target_id)
                if me_id not in followers:
                    followers.append(me_id)
                target_requests = [x for x in target_requests if x != me_id]
                target.follow_requests = target_requests
                is_following = True
                is_pending = False
                if getattr(target, 'notification_mode', 'active') == 'active':
                    create_user_notification(
                        target.id,
                        'FOLLOW',
                        'New Follower',
                        f"@{me.username} started following you.",
                        actor_id=me.id,
                        metadata={'actor_username': me.username, 'actor_avatar': me.avatar_url or '/default_avatar.svg'}
                    )
                emit_event_sync('user:followed', {'targetId': target.id, 'followerId': me.id, 'followerUsername': me.username}, room=f"user:{target.id}")

        me.following = following
        target.followers = followers
        me.save(update_fields=['following'])
        target.save(update_fields=['followers', 'follow_requests'])

        if is_following:
            _promote_pending_direct_conversations(recipient_id=me_id, sender_id=target_id)

    me_self = me.to_self_dict()
    target_dict = target.to_safe_dict()
    emit_event_sync('user:updated', me_self, room=f"user:{me_id}")
    emit_event_sync('user:updated', target.to_self_dict(), room=f"user:{target_id}")
    emit_event_sync('users:updated', {'userId': me_id, 'targetId': target_id})
    try:
        from ..infra import publish_kafka_event
        publish_kafka_event('chitchat-social-events', f"{me_id}:{target_id}", {
            'event': 'USER_FOLLOWED' if is_following else 'USER_UNFOLLOWED',
            'actor_id': me_id,
            'target_id': target_id,
            'followers_count': len(followers),
        })
    except Exception:
        pass

    return Response({
        'isFollowing': is_following,
        'isPending': is_pending,
        'followersCount': len(followers),
        'followingCount': len(following),
        'me': me_self,
        'target': target_dict,
    })


@api_view(['POST'])
@require_auth
def block_user(request, user_id):
    with transaction.atomic():
        me = ChitChatUser.objects.select_for_update().filter(id=request.user_obj.id).first()
        target = ChitChatUser.objects.select_for_update().filter(id=user_id).first()
        me_id = str(me.id)
        user_id_str = str(target.id) if target else str(user_id)
        blocked = [str(x) for x in (me.blocked_users or [])]

        if user_id_str in blocked:
            blocked = [x for x in blocked if x != user_id_str]
            UserBlock.objects.filter(user_id=me.id, target_user_id=user_id_str).delete()
            is_blocked = False
        else:
            blocked.append(user_id_str)
            UserBlock.objects.get_or_create(user_id=me.id, target_user_id=user_id_str)
            is_blocked = True
            # Sever all follow/request links so Blocked and Following are mutually exclusive
            me.following = [str(x) for x in (me.following or []) if str(x) != user_id_str]
            me.followers = [str(x) for x in (me.followers or []) if str(x) != user_id_str]
            me.follow_requests = [str(x) for x in (me.follow_requests or []) if str(x) != user_id_str]
            if target:
                target.following = [str(x) for x in (target.following or []) if str(x) != me_id]
                target.followers = [str(x) for x in (target.followers or []) if str(x) != me_id]
                target.follow_requests = [str(x) for x in (target.follow_requests or []) if str(x) != me_id]
                target.save(update_fields=['following', 'followers', 'follow_requests'])
            Notification.objects.filter(
                Q(user_id=me.id, actor_id=user_id_str) | Q(user_id=user_id_str, actor_id=me.id),
                type='FOLLOW_REQUEST',
            ).delete()

        me.blocked_users = blocked
        me.save(update_fields=['blocked_users', 'following', 'followers', 'follow_requests'])

    emit_event_sync('user:updated', me.to_self_dict(), room=f"user:{me_id}")
    if target:
        emit_event_sync('user:updated', target.to_self_dict(), room=f"user:{user_id_str}")
    record_audit(me.id, 'USER_BLOCKED' if is_blocked else 'USER_UNBLOCKED', {'targetUserId': user_id_str}, request)
    return Response({'success': True, 'blocked': is_blocked, 'me': me.to_self_dict()})


@api_view(['POST'])
@require_auth
def report_user(request, user_id):
    me = request.user_obj
    spam_resp = check_spam_and_enforce_ban(me, 'report_user', max_per_min=8, ban_days=5)
    if spam_resp is not None:
        return spam_resp
    reason = request.data.get('reason', 'Spam/Abuse')
    details = request.data.get('details', '')
    UserReport.objects.create(
        reporter_id=me.id,
        target_user_id=user_id,
        reason=reason,
        details=details
    )
    record_audit(me.id, 'USER_REPORTED', {'targetUserId': user_id, 'reason': reason}, request)
    return Response({'success': True, 'message': 'Report submitted for review.'})


@api_view(['GET'])
@require_auth
def security_overview(request):
    user = request.user_obj
    sessions = [s.to_dict() for s in user.sessions.all().order_by('-last_active')]
    audit = [a.to_dict() for a in AuditLog.objects.filter(user_id=user.id).order_by('-timestamp')[:50]]
    return Response({
        'sessions': sessions,
        'auditLogs': audit,
        'signalKeyBundle': user.to_self_dict().get('signalKeyBundle'),
        'blockedUsers': user.blocked_users or []
    })


@api_view(['POST'])
@require_auth
def rotate_keys(request):
    user = request.user_obj
    ident_key, signed_pre, fingerprint = generate_key_bundle()
    user.signal_identity_key = ident_key
    user.signal_signed_prekey = signed_pre
    user.signal_fingerprint = fingerprint
    user.save()
    record_audit(user.id, 'SIGNAL_KEYS_ROTATED', {'fingerprint': fingerprint}, request)
    return Response({'success': True, 'bundle': user.to_self_dict().get('signalKeyBundle')})


@api_view(['DELETE'])
@require_auth
def revoke_session(request, session_id):
    user = request.user_obj
    sess = UserSession.objects.filter(id=session_id, user=user).first()
    if sess:
        if sess.jwt_token:
            JWTAuthRecord.objects.filter(user=user, access_token=sess.jwt_token).update(is_revoked=True)
        if sess.refresh_token:
            JWTAuthRecord.objects.filter(user=user, refresh_token=sess.refresh_token).update(is_revoked=True)
        sess.delete()
    JWTAuthRecord.objects.filter(Q(id=session_id) | Q(session_id=session_id), user=user).update(is_revoked=True)
    record_audit(user.id, 'SESSION_REVOKED', {'sessionId': session_id}, request)
    return Response({'success': True})


# ==========================================
# SOCIAL FEED & STORIES
# ==========================================



@api_view(['GET'])
def check_username(request):
    """
    Sub-millisecond indexed check if username is available in PostgreSQL.
    If unavailable, returns available username suggestions.
    """
    username = (request.query_params.get('username') or '').strip().lower()
    if not username or len(username) < 3:
        return Response({
            'available': False,
            'username': username,
            'message': 'Username must be at least 3 characters',
            'suggestions': generate_username_suggestions(username or 'user') if username else [],
        })
    import re
    if not re.match(r'^[a-zA-Z0-9._]+$', username):
        return Response({
            'available': False,
            'username': username,
            'message': 'Username can only contain letters, numbers, periods, and underscores',
            'suggestions': generate_username_suggestions(username),
        })
    exists = ChitChatUser.objects.filter(username__iexact=username).exists()
    if exists:
        return Response({
            'available': False,
            'username': username,
            'message': f"'{username}' is not available.",
            'suggestions': generate_username_suggestions(username),
        })
    return Response({'available': True, 'username': username, 'suggestions': []})


@api_view(['GET'])
@require_auth
def get_user_profile(request, username):
    """
    Returns full profile data for a specific unique username or user ID.
    """
    clean_uname = (username or '').strip().lstrip('@')
    user = (
        ChitChatUser.objects.filter(username__iexact=clean_uname).first()
        or ChitChatUser.objects.filter(id=clean_uname).first()
    )
    if not user:
        return Response({'error': 'User not found'}, status=404)
    posts = [
        p.to_dict()
        for p in SocialPost.objects.filter(author_id=user.id, is_archived=False)
        .select_related('author')
        .prefetch_related('comments__author')
        .order_by('-created_at')[:100]
    ]
    highlights = [h.to_dict() for h in Highlight.objects.filter(author_id=user.id).select_related('author').order_by('-created_at')[:100]]
    me = request.user_obj
    target_id_str = str(user.id)
    me_id_str = str(me.id)
    is_following = target_id_str in [str(x) for x in (me.following or [])]
    is_pending = me_id_str in [str(x) for x in (getattr(user, 'follow_requests', []) or [])]
    is_blocked = target_id_str in [str(x) for x in (me.blocked_users or [])]
    is_self = target_id_str == me_id_str
    total_posts_count = len(posts)

    # Privacy enforcement: if account is private, only followers or self can view posts & highlights
    if (user.is_private and not is_self and not is_following) or is_blocked:
        visible_posts = []
        visible_highlights = []
    else:
        visible_posts = posts
        visible_highlights = highlights

    return Response({
        'user': user.to_safe_dict(),
        'posts': visible_posts,
        'highlights': visible_highlights,
        'postsCount': total_posts_count,
        'followersCount': len(user.followers or []),
        'followingCount': len(user.following or []),
        'isFollowing': is_following,
        'isPending': is_pending,
        'isBlocked': is_blocked,
        'isSelf': is_self,
        'isPrivate': user.is_private,
        'currentNote': user.current_note or {},
    })


@api_view(['POST'])
@require_auth
def qr_follow(request):
    """
    Follow or send follow-request via QR code / AirDrop handshake, strictly honoring blocks and private-account approval.
    """
    me_id = str(request.user_obj.id)
    target_handle = (request.data.get('targetUsername') or request.data.get('targetUserId') or '').strip().lstrip('@')
    if not target_handle:
        return Response({'error': 'Target username required'}, status=400)

    with transaction.atomic():
        me = ChitChatUser.objects.select_for_update().filter(id=me_id).first()
        target = (
            ChitChatUser.objects.select_for_update().filter(username__iexact=target_handle).first()
            or ChitChatUser.objects.select_for_update().filter(id=target_handle).first()
        )
        if not me or not target:
            return Response({'error': f'User "{target_handle}" not found'}, status=404)
        if str(target.id) == me_id:
            return Response({'error': 'You cannot follow yourself'}, status=400)

        target_id = str(target.id)
        if target_id in [str(x) for x in (me.blocked_users or [])] or me_id in [str(x) for x in (target.blocked_users or [])]:
            return Response({'error': 'Cannot follow this user due to privacy settings.'}, status=403)

        following = [str(x) for x in (me.following or [])]
        followers = [str(x) for x in (target.followers or [])]
        target_requests = [str(x) for x in (target.follow_requests or [])]

        if target_id in following:
            return Response({
                'success': True,
                'isFollowing': True,
                'isPending': False,
                'me': me.to_self_dict(),
                'targetUser': target.to_safe_dict(),
                'followersCount': len(followers),
            })

        if target.is_private:
            if me_id not in target_requests:
                target_requests.append(me_id)
                target.follow_requests = target_requests
                target.save(update_fields=['follow_requests'])
                create_user_notification(
                    target.id,
                    'FOLLOW_REQUEST',
                    'AirDrop Follow Request',
                    f"@{me.username} requested to follow you via AirDrop / QR.",
                    actor_id=me.id,
                    metadata={'action_needed': True, 'actor_username': me.username, 'actor_avatar': me.avatar_url or '/default_avatar.svg', 'target_id': target.id}
                )
            return Response({
                'success': True,
                'isFollowing': False,
                'isPending': True,
                'me': me.to_self_dict(),
                'targetUser': target.to_safe_dict(),
                'followersCount': len(followers),
            })

        following.append(target_id)
        if me_id not in followers:
            followers.append(me_id)
        target_requests = [x for x in target_requests if x != me_id]
        me.following = following
        target.followers = followers
        target.follow_requests = target_requests
        me.save(update_fields=['following'])
        target.save(update_fields=['followers', 'follow_requests'])
        _promote_pending_direct_conversations(recipient_id=me_id, sender_id=target_id)

    create_user_notification(
        target.id,
        'FOLLOW',
        'AirDrop Follow Received',
        f"@{me.username} followed you via AirDrop QR scan.",
        actor_id=me.id,
        metadata={'method': 'QR_AIRDROP', 'actor_username': me.username, 'actor_avatar': me.avatar_url}
    )

    emit_event_sync('user:follow_update', {
        'targetId': target.id,
        'followerId': me.id,
        'followerUsername': me.username,
        'followersCount': len(followers)
    }, room=f"user:{target.id}")
    emit_event_sync('user:follow_update', {
        'targetId': target.id,
        'followerId': me.id,
        'followerUsername': me.username,
        'followersCount': len(followers)
    }, room=f"user:{me.id}")
    emit_event_sync('user:updated', me.to_self_dict(), room=f"user:{me.id}")
    emit_event_sync('user:updated', target.to_self_dict(), room=f"user:{target.id}")
    emit_event_sync('users:updated', {'userId': str(me.id), 'targetId': str(target.id)})

    return Response({
        'success': True,
        'isFollowing': True,
        'isPending': False,
        'me': me.to_self_dict(),
        'targetUser': target.to_safe_dict(),
        'followersCount': len(followers)
    })

