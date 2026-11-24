import os
import uuid
import requests
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import (
    ChitChatUser, SocialPost, Conversation, CloudFile,
    ProductivityTask, Message, SearchEvent
)
from .common import require_auth


@api_view(['GET'])
@require_auth
def global_search(request):
    """
    Unified multi-entity search powered by OpenSearch with PostgreSQL fallback.
    Enforces account privacy and blocks.
    """
    q = (request.query_params.get('q') or '').strip().lower()
    if not q:
        return Response({'users': [], 'posts': [], 'groups': [], 'messages': [], 'files': [], 'tasks': []})

    me = request.user_obj
    blocked_ids = me.blocked_users or []

    # 1. Users Search (Excluding self and blocked users)
    user_qs = (
        ChitChatUser.objects.filter(Q(username__icontains=q) | Q(full_name__icontains=q))
        .exclude(id=me.id)
        .exclude(id__in=blocked_ids)
    )[:25]
    users = [u.to_safe_dict() for u in user_qs]

    # 2. Posts Search via OpenSearch cluster, falling back to PostgreSQL
    post_ids = []
    try:
        os_host = os.getenv('OPENSEARCH_HOST', 'localhost')
        os_port = os.getenv('OPENSEARCH_PORT', 9200)
        os_url = f"http://{os_host}:{os_port}/chitchat-posts/_search"
        resp = requests.get(os_url, params={'q': q}, timeout=1.5)
        if resp.status_code == 200:
            hits = resp.json().get('hits', {}).get('hits', [])
            post_ids = [h['_id'] for h in hits]
    except Exception:
        pass

    if post_ids:
        post_qs = SocialPost.objects.filter(id__in=post_ids).select_related('author').prefetch_related('comments__author')
    else:
        post_qs = SocialPost.objects.filter(caption__icontains=q).select_related('author').prefetch_related('comments__author')[:25]

    # Enforce audience and account privacy on posts
    visible_posts = []
    for p in post_qs:
        author = p.author
        if author.id in blocked_ids:
            continue
        if author.is_private and author.id != me.id and author.id not in (me.following or []):
            continue
        visible_posts.append(p.to_dict())

    # 3. Public Groups / Communities
    groups = [
        c.to_dict() for c in Conversation.objects.filter(
            type__in=['group', 'community'],
            name__icontains=q
        )[:20] if not c.is_private or me.id in (c.participants or [])
    ]

    # 4. Files, Tasks, and Messages
    files = [f.to_dict() for f in CloudFile.objects.filter(original_name__icontains=q, uploaded_by=me.id)[:20]]
    tasks = [t.to_dict() for t in ProductivityTask.objects.filter(Q(title__icontains=q) & (Q(assignee_id=str(me.id)) | Q(creator_id=str(me.id))))[:20]]
    messages = [
        m.to_dict() for m in Message.objects.filter(
            text__icontains=q,
            deleted=False,
            conversation__participants__contains=me.id
        )[:20]
    ]

    return Response({
        'users': users,
        'posts': visible_posts,
        'groups': groups,
        'files': files,
        'tasks': tasks,
        'messages': messages
    })


@api_view(['POST'])
@require_auth
def record_search_event(request):
    """
    Explicitly records when a user searches for or clicks on a user profile / post / tag.
    Used to track 'who is being searched more' in real time.
    """
    me = request.user_obj
    target_user_id = request.data.get('targetUserId') or request.data.get('target_user_id')
    target_username = request.data.get('targetUsername') or request.data.get('target_username')
    query = (request.data.get('query') or '').strip()
    category = request.data.get('category') or ('user' if (target_user_id or target_username) else 'keyword')

    target_user = None
    if target_user_id:
        target_user = ChitChatUser.objects.filter(id=target_user_id).first()
    elif target_username:
        target_user = ChitChatUser.objects.filter(username__iexact=target_username).first()

    ev = SearchEvent.objects.create(
        id=str(uuid.uuid4()),
        query=query or (target_user.username if target_user else ''),
        searched_by=me,
        target_user=target_user,
        category=category,
        ip=request.META.get('REMOTE_ADDR', '127.0.0.1')
    )
    return Response({'success': True, 'event': ev.to_dict()})
