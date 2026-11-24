import os
import uuid
from datetime import datetime, timedelta
from django.utils import timezone
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

import socket
import ipaddress
import urllib.parse
import hashlib
import requests
from django.core.cache import cache

from ..models import (
    ChitChatUser, SocialPost, SocialComment, Story, Highlight, UserNote,
    SavedCollection, AuditLog
)
from ..sio import emit_event_sync
from ..tasks import async_opensearch_index
from ..infra import publish_kafka_event
from .common import (
    require_auth, create_user_notification, record_audit
)

@api_view(['GET'])
@require_auth
def social_feed(request):
    """
    Returns authentic social feed ordered by user interest, following posts, and popular engagement.
    Enforces privacy controls and block lists.
    """
    me = request.user_obj
    following_ids = set(str(x) for x in (me.following or []))
    blocked_ids = set(str(x) for x in (me.blocked_users or []))
    my_id = str(me.id)
    my_location = (me.location or '').strip().lower()

    before_id = request.query_params.get('before_id') or request.query_params.get('cursor')
    limit = min(int(request.query_params.get('limit', 20)), 50)

    qs = SocialPost.objects.filter(is_archived=False).select_related('author').prefetch_related('comments__author')
    if before_id:
        cursor_post = SocialPost.objects.filter(id=before_id).first()
        if cursor_post:
            qs = qs.filter(created_at__lt=cursor_post.created_at)

    candidates = list(qs[:100])

    # Filter out own posts (own posts belong on Profile), blocked authors, and unauthorized private posts
    visible_posts = []
    for p in candidates:
        author = p.author
        author_id = str(author.id)
        if author_id == my_id:
            continue
        if author_id in blocked_ids:
            continue
        if author.is_private and author_id not in following_ids:
            continue
        visible_posts.append(p)

    # Score and rank: Following posts + Popular (likes & comments) + Location/Interest match
    def compute_post_score(post):
        author_id = str(post.author.id)
        score = 0
        # 1. Following boost
        if author_id in following_ids:
            score += 1000
        # 2. Engagement boost (popular posts)
        likes_count = len(post.likes or [])
        comments_count = len(getattr(post, 'cached_comments', None) or post.comments.all())
        score += (likes_count * 10) + (comments_count * 15)
        # 3. Location affinity
        post_loc = (post.location or '').strip().lower()
        if my_location and post_loc and (my_location in post_loc or post_loc in my_location):
            score += 200
        # 4. Recency decay (posts within last 24h get higher boost)
        age_hours = max((timezone.now() - post.created_at).total_seconds() / 3600.0, 0.1)
        score += max(500 - int(age_hours * 10), 0)
        return score

    visible_posts.sort(key=compute_post_score, reverse=True)
    posts_page = visible_posts[:limit]
    next_cursor = posts_page[-1].id if len(posts_page) == limit else None

    now = timezone.now()
    # Stories: ONLY show own active story (for "Your story" ring) + active stories of followed accounts
    raw_stories = Story.objects.filter(expires_at__gt=now, is_archived=False).select_related('author').order_by('-created_at')
    stories = []
    for s in raw_stories:
        s_author = s.author
        s_author_id = str(s_author.id)
        if s_author_id in blocked_ids:
            continue
        if s_author_id != my_id and s_author_id not in following_ids:
            continue
        stories.append(s.to_dict())

    return Response({
        'posts': [p.to_dict() for p in posts_page],
        'stories': stories,
        'next_cursor': next_cursor,
        'has_more': next_cursor is not None,
    })


@api_view(['GET', 'POST'])
@require_auth
def create_post(request):
    if request.method == 'GET':
        posts = [p.to_dict() for p in SocialPost.objects.all().order_by('-created_at')[:60]]
        return Response({'posts': posts})
    user = request.user_obj
    data = request.data
    media_url = (data.get('mediaUrls') and data.get('mediaUrls')[0]) or data.get('mediaUrl', '')
    media_type = data.get('mediaType') or ('video' if data.get('is_reel') or media_url.endswith('.mp4') else 'image')
    thumbnail_url = (data.get('thumbnail_url') or data.get('cover_thumbnail') or data.get('thumbnailUrl') or '').strip()

    post = SocialPost.objects.create(
        id=str(uuid.uuid4()),
        author=user,
        caption=data.get('caption', ''),
        media_url=media_url,
        thumbnail_url=thumbnail_url,
        media_type=media_type,
        is_reel=bool(data.get('is_reel') or media_type == 'video'),
        location=data.get('location', ''),
        tags=data.get('tags', []),
        likes=[],
        bookmarks=[]
    )
    post_dict = post.to_dict()
    emit_event_sync('post:new', post_dict)
    emit_event_sync('social:post_created', post_dict)
    # Stream real-time event to Kafka & index in OpenSearch
    try:
        publish_kafka_event('chitchat-social-events', post.id, {'event': 'POST_CREATED', 'author': user.username, 'post_id': post.id})
        async_opensearch_index.delay('chitchat-posts', post.id, {'caption': post.caption, 'author': user.username, 'media_url': post.media_url})
    except Exception:
        pass
    return Response({'post': post_dict})


@api_view(['POST'])
@require_auth
def toggle_post_like(request, post_id):
    user = request.user_obj
    post = SocialPost.objects.filter(id=post_id).first()
    if not post:
        return Response({'error': 'Post not found'}, status=404)

    likes = post.likes or []
    if user.id in likes:
        likes.remove(user.id)
        is_liked = False
    else:
        likes.append(user.id)
        is_liked = True
        if str(post.author_id) != user.id:
            create_user_notification(str(post.author_id), 'LIKE', 'Post Liked', f"@{user.username} liked your post.", actor_id=user.id)

    post.likes = likes
    post.save()
    p_dict = post.to_dict()
    emit_event_sync('post:like_update', {'postId': post.id, 'likes': likes})
    emit_event_sync('social:post_updated', p_dict)
    try:
        publish_kafka_event('chitchat-social-events', str(post.id), {'event': 'POST_LIKED', 'post_id': str(post.id), 'user_id': str(user.id), 'is_liked': is_liked})
    except Exception:
        pass
    return Response({'isLiked': is_liked, 'likesCount': len(likes)})


@api_view(['POST'])
@require_auth
def toggle_post_bookmark(request, post_id):
    user = request.user_obj
    post = SocialPost.objects.filter(id=post_id).first()
    if not post:
        return Response({'error': 'Post not found'}, status=404)

    bms = post.bookmarks or []
    user_bms = user.bookmarks or []
    post_id_str = str(post.id)

    if user.id in bms or post_id_str in user_bms:
        if user.id in bms:
            bms.remove(user.id)
        if post_id_str in user_bms:
            user_bms.remove(post_id_str)
        is_bookmarked = False
    else:
        bms.append(user.id)
        if post_id_str not in user_bms:
            user_bms.append(post_id_str)
        is_bookmarked = True

    post.bookmarks = bms
    user.bookmarks = user_bms
    post.save()
    user.save()
    return Response({'isBookmarked': is_bookmarked, 'bookmarksCount': len(bms)})


@api_view(['GET'])
@require_auth
def get_saved_posts(request):
    """
    Returns saved posts & chitclips visible ONLY to the account owner.
    """
    user = request.user_obj
    saved_ids = [str(x) for x in (user.bookmarks or [])]
    posts = SocialPost.objects.filter(
        Q(id__in=saved_ids) | Q(bookmarks__contains=str(user.id))
    ).order_by('-created_at')

    return Response({
        'posts': [p.to_dict() for p in posts]
    })


@api_view(['POST'])
@require_auth
def add_post_comment(request, post_id):
    user = request.user_obj
    post = SocialPost.objects.filter(id=post_id).first()
    if not post:
        return Response({'error': 'Post not found'}, status=404)

    text = (request.data.get('text') or '').strip()
    if not text:
        return Response({'error': 'Comment text required'}, status=400)

    parent_id = (request.data.get('parentId') or request.data.get('parent_id') or '').strip() or None
    parent_comment = None
    if parent_id:
        parent_comment = SocialComment.objects.filter(id=parent_id, post=post).first()
        if not parent_comment:
            parent_id = None

    comment = SocialComment.objects.create(
        id=str(uuid.uuid4()),
        post=post,
        author=user,
        text=text,
        parent_id=parent_id,
        likes=[]
    )
    if str(post.author_id) != str(user.id):
        create_user_notification(
            str(post.author_id),
            'COMMENT',
            'New Comment',
            f"@{user.username} {'replied' if parent_id else 'commented'}: {text[:50]}",
            actor_id=user.id,
            metadata={'actor_username': user.username, 'actor_avatar': user.avatar_url or '', 'postId': str(post.id)}
        )
    if parent_comment and str(parent_comment.author_id) != str(user.id) and str(parent_comment.author_id) != str(post.author_id):
        create_user_notification(
            str(parent_comment.author_id),
            'COMMENT',
            'Comment Reply',
            f"@{user.username} replied to your comment: {text[:50]}",
            actor_id=user.id,
            metadata={'actor_username': user.username, 'actor_avatar': user.avatar_url or '', 'postId': str(post.id)}
        )

    comm_dict = comment.to_dict()
    emit_event_sync('post:comment_new', {'postId': post.id, 'comment': comm_dict})
    emit_event_sync('social:post_updated', post.to_dict())
    try:
        publish_kafka_event('chitchat-social-events', str(comment.id), {'event': 'COMMENT_ADDED', 'post_id': str(post.id), 'comment_id': str(comment.id), 'user_id': str(user.id), 'parent_id': parent_id})
    except Exception:
        pass
    return Response({'comment': comm_dict})


@api_view(['POST'])
@require_auth
def toggle_comment_like(request, comment_id):
    user = request.user_obj
    comment = SocialComment.objects.filter(id=comment_id).select_related('post', 'author').first()
    if not comment:
        return Response({'error': 'Comment not found'}, status=404)

    likes = [str(x) for x in (comment.likes or [])]
    uid = str(user.id)
    if uid in likes:
        likes.remove(uid)
        is_liked = False
    else:
        likes.append(uid)
        is_liked = True
        if str(comment.author_id) != uid:
            create_user_notification(
                str(comment.author_id),
                'LIKE',
                'Comment Liked',
                f"@{user.username} liked your comment: {comment.text[:40]}",
                actor_id=user.id,
                metadata={'actor_username': user.username, 'actor_avatar': user.avatar_url or '', 'postId': str(comment.post_id)}
            )

    comment.likes = likes
    comment.save(update_fields=['likes'])
    emit_event_sync('social:post_updated', comment.post.to_dict())
    try:
        publish_kafka_event('chitchat-social-events', str(comment.id), {'event': 'COMMENT_LIKED', 'comment_id': str(comment.id), 'user_id': uid, 'is_liked': is_liked})
    except Exception:
        pass
    return Response({'isLiked': is_liked, 'likes': likes, 'likesCount': len(likes), 'comment': comment.to_dict()})


@api_view(['GET', 'DELETE'])
@require_auth
def get_or_delete_post(request, post_id):
    post = SocialPost.objects.filter(id=post_id).first()
    if not post:
        return Response({'error': 'Post not found'}, status=404)
    if request.method == 'GET':
        return Response({'post': post.to_dict()})
    elif request.method == 'DELETE':
        user = request.user_obj
        if str(post.author_id) != str(user.id):
            return Response({'error': 'Unauthorized'}, status=403)
        post.delete()
        emit_event_sync('post:deleted', {'postId': post_id})
        return Response({'success': True})


@api_view(['GET'])
@require_auth
def get_social_clips(request):
    """
    Returns authentic vertical video clips (ChitClips/Reels), enforcing account privacy and blocks.
    """
    me = request.user_obj
    blocked_ids = me.blocked_users or []
    clips_qs = SocialPost.objects.filter(
        (Q(media_type='video') | Q(is_reel=True) | Q(media_url__iendswith='.mp4') | Q(media_url__iendswith='.webm') | Q(media_url__iendswith='.mov')),
        is_archived=False
    ).select_related('author').order_by('-created_at')[:50]

    visible_clips = []
    for c in clips_qs:
        author = c.author
        if author.id in blocked_ids:
            continue
        if author.is_private and author.id != me.id and author.id not in (me.following or []):
            continue
        visible_clips.append(c.to_dict())

    return Response({'clips': visible_clips})


@api_view(['GET', 'POST'])
@require_auth
def create_story(request):
    if request.method == 'GET':
        active = [s.to_dict() for s in Story.objects.filter(expires_at__gt=timezone.now()).order_by('-created_at')]
        return Response({'stories': active})
    user = request.user_obj
    data = request.data
    story = Story.objects.create(
        id=str(uuid.uuid4()),
        author=user,
        media_url=data.get('mediaUrl', ''),
        media_type=data.get('mediaType', 'image'),
        caption=data.get('caption', ''),
        text_content=data.get('textContent', ''),
        bg_gradient=data.get('bgGradient', ''),
        text_color=data.get('textColor', '#FFFFFF'),
        expires_at=timezone.now() + timedelta(hours=24)
    )
    s_dict = story.to_dict()
    emit_event_sync('story:new', s_dict)
    emit_event_sync('social:story_created', s_dict)
    return Response({'story': s_dict})


@api_view(['POST'])
@require_auth
def reply_to_story(request, story_id):
    """
    Sends a real direct message reply to the story author + real-time notification.
    """
    from ..models import Conversation, Message
    user = request.user_obj
    story = Story.objects.filter(id=story_id).select_related('author').first()
    if not story:
        return Response({'error': 'Story not found'}, status=404)

    if str(story.author_id) == str(user.id):
        return Response({'error': 'You cannot like your own story'}, status=400)

    text = (request.data.get('text') or '').strip()
    if not text:
        return Response({'error': 'Reply text required'}, status=400)

    target = story.author
    if not target:
        return Response({'error': 'Story author not found'}, status=404)

    me_id = str(user.id)
    target_id = str(target.id)
    if target_id == me_id:
        return Response({'error': 'You cannot reply to your own story'}, status=400)

    # Find or create direct conversation between me and story author
    conv = None
    for c in Conversation.objects.filter(type='direct'):
        parts = [str(p) for p in (c.participants or [])]
        if set(parts) == {me_id, target_id} and len(parts) == (1 if me_id == target_id else 2):
            conv = c
            break

    if not conv:
        participants = [me_id] if me_id == target_id else [me_id, target_id]
        conv = Conversation.objects.create(
            id=str(uuid.uuid4()),
            type='direct',
            name='',
            participants=participants,
            admins=[me_id],
            status='active',
            is_private=True,
        )
        for pid in participants:
            emit_event_sync('conversation:created', conv.to_dict(viewer_id=pid), room=f"user:{pid}")

    msg = Message.objects.create(
        id=str(uuid.uuid4()),
        conversation=conv,
        sender_id=user.id,
        sender_name=user.full_name or user.username,
        sender_avatar=user.avatar_url or '',
        text=f"Replied to your story: {text}",
        type='text',
        media_url=story.media_url or '',
        pinned=False,
        reactions={}
    )
    msg_dict = msg.to_dict()
    emit_event_sync('message:new', msg_dict, room=f"conv:{conv.id}")
    emit_event_sync('conversation:updated', conv.to_dict(viewer_id=me_id), room=f"conv:{conv.id}")
    emit_event_sync('conversation:activity', {'conversationId': conv.id, 'lastMessage': msg_dict})
    emit_event_sync('story:replied', {'storyId': str(story.id), 'message': msg_dict}, room=f"user:{target_id}")
    try:
        publish_kafka_event('chitchat-social-events', str(story.id), {'event': 'STORY_REPLIED', 'story_id': str(story.id), 'user_id': me_id, 'target_id': target_id})
    except Exception:
        pass

    if target_id != me_id:
        create_user_notification(
            target_id,
            'MESSAGE',
            'Story Reply',
            f"@{user.username} replied to your story: {text[:50]}",
            actor_id=user.id,
            conv_id=conv.id,
            metadata={'actor_username': user.username, 'actor_avatar': user.avatar_url or '', 'storyId': str(story.id)}
        )

    return Response({'success': True, 'message': msg_dict, 'conversationId': str(conv.id)})


@api_view(['POST'])
@require_auth
def like_story(request, story_id):
    """
    Toggles like on a story (persisted in PostgreSQL), broadcasts via Redis/Socket.IO & Kafka,
    and notifies the author in real time.
    """
    user = request.user_obj
    story = Story.objects.filter(id=story_id).select_related('author').first()
    if not story:
        return Response({'error': 'Story not found'}, status=404)

    if str(story.author_id) == str(user.id):
        return Response({'error': 'You cannot like your own story'}, status=400)

    likes = [str(x) for x in (getattr(story, 'likes', []) or [])]
    uid = str(user.id)
    if uid in likes:
        likes.remove(uid)
        is_liked = False
    else:
        likes.append(uid)
        is_liked = True
        if str(story.author_id) != uid:
            create_user_notification(
                str(story.author_id),
                'LIKE',
                'Story Liked',
                f"@{user.username} liked your story.",
                actor_id=user.id,
                metadata={'actor_username': user.username, 'actor_avatar': user.avatar_url or '', 'storyId': str(story.id)}
            )

    story.likes = likes
    story.save(update_fields=['likes'])
    emit_event_sync('story:like_update', {'storyId': str(story.id), 'likes': likes})
    try:
        publish_kafka_event('chitchat-social-events', str(story.id), {'event': 'STORY_LIKED', 'story_id': str(story.id), 'user_id': uid, 'is_liked': is_liked})
    except Exception:
        pass
    return Response({'success': True, 'isLiked': is_liked, 'likes': likes, 'likesCount': len(likes)})


@api_view(['GET'])
@require_auth
def get_user_story_archive(request):
    """
    Returns all stories (active or archived) for the current authenticated user to build highlights.
    """
    user = request.user_obj
    stories = [s.to_dict() for s in Story.objects.filter(author_id=user.id).order_by('-created_at')]
    return Response({'stories': stories})


@api_view(['GET'])
@require_auth
def get_user_highlights(request, username):
    """
    Returns highlights for a specific user.
    """
    user = ChitChatUser.objects.filter(username__iexact=username).first()
    if not user:
        return Response({'error': 'User not found'}, status=404)
    highlights = [h.to_dict() for h in Highlight.objects.filter(author_id=user.id).order_by('-created_at')]
    return Response({'highlights': highlights})


@api_view(['POST'])
@require_auth
def create_highlight(request):
    """
    Creates a new Story Highlight on user's profile with customizable cover thumbnail.
    """
    user = request.user_obj
    data = request.data
    title = (data.get('title') or 'Highlight').strip()
    cover_url = (data.get('coverUrl') or '').strip()
    story_ids = data.get('storyIds', [])

    hl = Highlight.objects.create(
        id=str(uuid.uuid4()),
        author=user,
        title=title,
        cover_url=cover_url,
        story_ids=story_ids
    )
    hl_dict = hl.to_dict()
    emit_event_sync('highlight:created', hl_dict, room=f"user:{user.id}")
    return Response({'highlight': hl_dict}, status=201)


@api_view(['PUT', 'DELETE'])
@require_auth
def update_or_delete_highlight(request, highlight_id):
    """
    Updates or deletes a user's profile Story Highlight (title, cover thumbnail, stories).
    """
    user = request.user_obj
    hl = Highlight.objects.filter(id=highlight_id, author_id=user.id).first()
    if not hl:
        return Response({'error': 'Highlight not found or unauthorized'}, status=404)
    
    if request.method == 'DELETE':
        hl.delete()
        emit_event_sync('highlight:deleted', {'id': highlight_id}, room=f"user:{user.id}")
        return Response({'success': True})

    data = request.data
    if 'title' in data:
        hl.title = data['title'].strip()
    if 'coverUrl' in data:
        hl.cover_url = data['coverUrl'].strip()
    if 'storyIds' in data:
        hl.story_ids = data['storyIds']
    hl.save()
    hl_dict = hl.to_dict()
    emit_event_sync('highlight:updated', hl_dict, room=f"user:{user.id}")
    return Response({'highlight': hl_dict})


@api_view(['POST', 'PUT'])
@require_auth
def update_post_thumbnail(request, post_id):
    """
    Updates the custom cover thumbnail of a ChitClip / Post.
    """
    user = request.user_obj
    post = SocialPost.objects.filter(id=post_id, author_id=user.id).first()
    if not post:
        return Response({'error': 'Post not found or unauthorized'}, status=404)
    thumbnail_url = (request.data.get('thumbnailUrl') or '').strip()
    if thumbnail_url:
        post.thumbnail_url = thumbnail_url
        post.save()
    p_dict = post.to_dict()
    emit_event_sync('social:post_updated', p_dict)
    return Response({'post': p_dict})


@api_view(['GET', 'POST', 'DELETE'])
@require_auth
def social_notes_endpoint(request):
    """
    Manages 24-hour social thoughts/notes with music songs attached (Instagram Notes feature).
    """
    user = request.user_obj
    now = timezone.now()

    if request.method == 'GET':
        notes = [n.to_dict() for n in UserNote.objects.filter(expires_at__gt=now).order_by('-created_at')]
        return Response({'notes': notes})

    elif request.method == 'POST':
        data = request.data
        text = (data.get('text') or '').strip()[:60]
        song_title = (data.get('songTitle') or '').strip()
        song_artist = (data.get('songArtist') or '').strip()
        song_url = (data.get('songUrl') or '').strip()
        music_provider = (data.get('musicProvider') or '').strip()
        music_thumbnail = (data.get('musicThumbnail') or '').strip()
        music_embed_url = (data.get('musicEmbedUrl') or '').strip()

        UserNote.objects.filter(author_id=user.id).delete()

        note = UserNote.objects.create(
            id=str(uuid.uuid4()),
            author=user,
            text=text,
            song_title=song_title,
            song_artist=song_artist,
            song_url=song_url,
            music_provider=music_provider,
            music_thumbnail=music_thumbnail,
            music_embed_url=music_embed_url,
            expires_at=now + timedelta(hours=24)
        )
        note_dict = note.to_dict()
        user.current_note = note_dict
        user.save(update_fields=['current_note'])
        emit_event_sync('social:note_updated', {'note': note_dict, 'userId': user.id})
        return Response({'note': note_dict}, status=201)

    elif request.method == 'DELETE':
        UserNote.objects.filter(author_id=user.id).delete()
        user.current_note = {}
        user.save(update_fields=['current_note'])
        emit_event_sync('social:note_deleted', {'userId': user.id})
        return Response({'success': True})


@api_view(['GET'])
@require_auth
def resolve_music_track(request):
    """
    SSRF-safe oEmbed resolver for Spotify, YouTube, and Apple Music tracks.
    Validates domain against allowlist, enforces private IP blocks, caches in Redis for 24 hours.
    """
    raw_url = request.query_params.get('url', '').strip()
    if not raw_url:
        return Response({'error': 'URL query parameter required'}, status=400)

    parsed = urllib.parse.urlparse(raw_url)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        return Response({'error': 'Invalid URL scheme'}, status=400)

    hostname = parsed.netloc.split(':')[0].lower()

    # Check domain allowlist
    provider = None
    if hostname in ('open.spotify.com', 'spotify.com'):
        provider = 'spotify'
    elif hostname in ('www.youtube.com', 'youtube.com', 'youtu.be', 'm.youtube.com'):
        provider = 'youtube'
    elif hostname in ('music.apple.com',):
        provider = 'apple'
    else:
        return Response({'error': 'Unsupported music provider. Please provide a Spotify, YouTube, or Apple Music link.'}, status=400)

    # SSRF Protection: verify all resolved IP addresses are safe public hosts
    try:
        addr_info = socket.getaddrinfo(hostname, None)
        for family, _, _, _, sockaddr in addr_info:
            ip = ipaddress.ip_address(sockaddr[0])
            if ip.is_private or ip.is_loopback or ip.is_reserved or ip.is_link_local or ip.is_multicast:
                return Response({'error': 'Restricted network destination'}, status=403)
    except Exception:
        return Response({'error': 'Failed to resolve host address'}, status=400)

    cache_key = f"oembed:{hashlib.sha256(raw_url.encode()).hexdigest()}"
    cached = cache.get(cache_key)
    if cached:
        return Response(cached)

    title = ''
    artist = ''
    thumbnail = ''
    embed_url = ''

    try:
        if provider == 'spotify':
            oembed_url = f"https://open.spotify.com/oembed?url={urllib.parse.quote(raw_url)}"
            resp = requests.get(oembed_url, timeout=4.0)
            if resp.status_code == 200 and len(resp.content) <= 65536:
                d = resp.json()
                title = d.get('title', '')
                thumbnail = d.get('thumbnail_url', '')
                parts = [p for p in parsed.path.split('/') if p]
                if len(parts) >= 2:
                    embed_url = f"https://open.spotify.com/embed/{parts[0]}/{parts[1]}?utm_source=generator&theme=0"
                else:
                    embed_url = f"https://open.spotify.com/embed{parsed.path}"
        elif provider == 'youtube':
            oembed_url = f"https://www.youtube.com/oembed?url={urllib.parse.quote(raw_url)}&format=json"
            resp = requests.get(oembed_url, timeout=4.0)
            if resp.status_code == 200 and len(resp.content) <= 65536:
                d = resp.json()
                title = d.get('title', '')
                artist = d.get('author_name', '')
                thumbnail = d.get('thumbnail_url', '')
                video_id = ''
                if 'youtu.be' in hostname:
                    video_id = parsed.path.lstrip('/')
                else:
                    qs = urllib.parse.parse_qs(parsed.query)
                    video_id = qs.get('v', [''])[0]
                if video_id:
                    embed_url = f"https://www.youtube-nocookie.com/embed/{video_id}"
        elif provider == 'apple':
            embed_url = f"https://embed.music.apple.com{parsed.path}"
            title = 'Apple Music Track'

        result = {
            'provider': provider,
            'title': title or 'Music Track',
            'artist': artist,
            'thumbnail': thumbnail,
            'embedUrl': embed_url,
            'originalUrl': raw_url
        }
        cache.set(cache_key, result, timeout=86400)
        return Response(result)
    except Exception as e:
        return Response({'error': f'Failed to resolve music metadata: {str(e)}'}, status=502)


@api_view(['GET'])
@require_auth
def stories_available_for_highlights(request):
    """
    Returns all stories (active and expired/archived) belonging to the user for creating Highlights.
    """
    user = request.user_obj
    user_stories = Story.objects.filter(author_id=user.id).order_by('-created_at')
    return Response({'stories': [s.to_dict() for s in user_stories]})


@api_view(['GET'])
@require_auth
def archive_stories(request):
    """
    Returns stories in the user's private archive (expired or archived), grouped by date.
    """
    user = request.user_obj
    now = timezone.now()
    archived = Story.objects.filter(
        Q(author_id=user.id) & (Q(expires_at__lte=now) | Q(is_archived=True))
    ).order_by('-created_at')
    
    # Group by date YYYY-MM-DD
    groups = {}
    for s in archived:
        date_key = s.created_at.strftime('%Y-%m-%d')
        if date_key not in groups:
            groups[date_key] = []
        groups[date_key].append(s.to_dict())
    
    return Response({
        'stories': [s.to_dict() for s in archived],
        'groupedByDate': [{'date': k, 'items': v} for k, v in groups.items()]
    })


@api_view(['GET'])
@require_auth
def archive_posts(request):
    """
    Returns user's archived posts and clips, grouped by date. Visible only to account owner.
    """
    user = request.user_obj
    archived = SocialPost.objects.filter(author_id=user.id, is_archived=True).order_by('-created_at')
    groups = {}
    for p in archived:
        date_key = p.created_at.strftime('%Y-%m-%d')
        if date_key not in groups:
            groups[date_key] = []
        groups[date_key].append(p.to_dict())
    
    return Response({
        'posts': [p.to_dict() for p in archived],
        'groupedByDate': [{'date': k, 'items': v} for k, v in groups.items()]
    })


@api_view(['POST'])
@require_auth
def toggle_post_archive(request, post_id):
    """
    Archives or unarchives a post. Only the post author can archive it.
    """
    user = request.user_obj
    post = SocialPost.objects.filter(id=post_id).first()
    if not post:
        return Response({'error': 'Post not found'}, status=404)
    if str(post.author_id) != str(user.id):
        return Response({'error': 'Unauthorized to modify this post'}, status=403)
    
    action = request.data.get('action') # 'archive' | 'unarchive'
    if action == 'unarchive':
        post.is_archived = False
    else:
        post.is_archived = True
    post.save(update_fields=['is_archived'])
    emit_event_sync('post:archive_changed', {'postId': post.id, 'isArchived': post.is_archived})
    return Response({'success': True, 'isArchived': post.is_archived, 'post': post.to_dict()})


@api_view(['DELETE'])
@require_auth
def delete_story(request, story_id):
    """
    Permanently deletes a story from the user's stories or archive.
    """
    user = request.user_obj
    story = Story.objects.filter(id=story_id).first()
    if not story:
        return Response({'error': 'Story not found'}, status=404)
    if str(story.author_id) != str(user.id):
        return Response({'error': 'Unauthorized to delete this story'}, status=403)
    story.delete()
    emit_event_sync('story:deleted', {'storyId': story_id, 'authorId': user.id})
    return Response({'success': True, 'deletedId': story_id})


@api_view(['GET', 'POST'])
@require_auth
def saved_collections_list_create(request):
    """
    CRUD for Saved Collections. Visible ONLY to account owner.
    """
    user = request.user_obj
    if request.method == 'GET':
        collections = list(SavedCollection.objects.filter(user=user).order_by('-created_at'))
        # Collect all bookmarked post ids
        all_bookmarks = user.bookmarks or []
        # Fetch up to 4 latest bookmarked post covers for "All Posts" cover collage
        latest_posts = SocialPost.objects.filter(id__in=all_bookmarks).order_by('-created_at')[:4]
        preview_covers = [p.media_url or p.thumbnail_url for p in latest_posts if p.media_url or p.thumbnail_url]

        return Response({
            'allPosts': {
                'count': len(all_bookmarks),
                'previewCovers': preview_covers,
                'postIds': all_bookmarks
            },
            'collections': [c.to_dict() for c in collections]
        })
    elif request.method == 'POST':
        name = (request.data.get('name') or '').strip()
        if not name:
            return Response({'error': 'Collection name is required'}, status=400)
        cover_url = request.data.get('coverUrl') or ''
        post_ids = request.data.get('postIds') or []
        collection = SavedCollection.objects.create(
            user=user,
            name=name,
            cover_url=cover_url,
            post_ids=post_ids
        )
        return Response({'collection': collection.to_dict()}, status=201)


@api_view(['DELETE'])
@require_auth
def saved_collection_detail(request, collection_id):
    """
    Deletes a custom saved collection.
    """
    user = request.user_obj
    col = SavedCollection.objects.filter(id=collection_id, user=user).first()
    if not col:
        return Response({'error': 'Collection not found'}, status=404)
    col.delete()
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def saved_collection_toggle_item(request, collection_id):
    """
    Adds or removes a post from a saved collection.
    """
    user = request.user_obj
    col = SavedCollection.objects.filter(id=collection_id, user=user).first()
    if not col:
        return Response({'error': 'Collection not found'}, status=404)
    post_id = request.data.get('postId')
    if not post_id:
        return Response({'error': 'Post ID required'}, status=400)
    
    pids = list(col.post_ids or [])
    if post_id in pids:
        pids.remove(post_id)
        saved = False
    else:
        pids.append(post_id)
        saved = True
        if not col.cover_url:
            p = SocialPost.objects.filter(id=post_id).first()
            if p and (p.media_url or p.thumbnail_url):
                col.cover_url = p.media_url or p.thumbnail_url
    col.post_ids = pids
    col.save(update_fields=['post_ids', 'cover_url'])
    return Response({'success': True, 'saved': saved, 'collection': col.to_dict()})


@api_view(['GET'])
@require_auth
def user_activity_interactions(request):
    """
    Instagram 'Your Activity' layout: Interactions (Likes, Comments).
    """
    user = request.user_obj
    # 1. Liked posts
    liked_posts = [p.to_dict() for p in SocialPost.objects.filter(likes__contains=[user.id]).order_by('-created_at')[:50]]
    # 2. Comments created by user
    comments = []
    for c in SocialComment.objects.filter(author=user).select_related('post').order_by('-created_at')[:50]:
        comments.append({
            'id': str(c.id),
            'text': c.text,
            'createdAt': c.created_at.isoformat(),
            'postId': str(c.post_id),
            'postCaption': c.post.caption if c.post else '',
            'postCover': c.post.media_url or c.post.thumbnail_url if c.post else ''
        })
    return Response({
        'likes': liked_posts,
        'comments': comments
    })


@api_view(['GET'])
@require_auth
def user_activity_history(request):
    """
    Instagram 'Your Activity': Account History audit log.
    """
    user = request.user_obj
    logs = AuditLog.objects.filter(user_id=user.id).order_by('-timestamp')[:50]
    return Response({'history': [l.to_dict() for l in logs]})


@api_view(['POST'])
@require_auth
def user_activity_batch_unlike(request):
    """
    Batch unlikes multiple posts in Your Activity.
    """
    user = request.user_obj
    post_ids = request.data.get('postIds', [])
    for pid in post_ids:
        p = SocialPost.objects.filter(id=pid).first()
        if p and user.id in (p.likes or []):
            p.likes = [u for u in p.likes if u != user.id]
            p.save(update_fields=['likes'])
    return Response({'success': True, 'unlikedCount': len(post_ids)})


@api_view(['POST'])
@require_auth
def user_activity_batch_delete_comments(request):
    """
    Batch deletes user's own comments in Your Activity.
    """
    user = request.user_obj
    comment_ids = request.data.get('commentIds', [])
    deleted = SocialComment.objects.filter(id__in=comment_ids, author=user).delete()
    return Response({'success': True, 'deletedCount': deleted[0]})


