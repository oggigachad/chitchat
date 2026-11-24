import uuid
from django.db import models
from django.utils import timezone


class ChitChatUser(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    username = models.CharField(max_length=150, unique=True)
    email = models.EmailField(unique=True)
    mobile = models.CharField(max_length=50, blank=True, null=True)
    full_name = models.CharField(max_length=255)
    password_hash = models.CharField(max_length=255)
    avatar_url = models.TextField(blank=True, default='')
    cover_url = models.TextField(blank=True, default='')
    bio = models.TextField(blank=True, default='')
    status = models.CharField(max_length=255, default='', blank=True)
    presence = models.CharField(max_length=50, default='offline') # online, offline, busy, invisible
    last_seen = models.DateTimeField(null=True, blank=True)
    is_verified = models.BooleanField(default=False)
    badges = models.JSONField(default=list)
    signal_identity_key = models.TextField(blank=True, default='')
    signal_signed_prekey = models.TextField(blank=True, default='')
    signal_fingerprint = models.TextField(blank=True, default='')
    muted_conversations = models.JSONField(default=list)
    blocked_users = models.JSONField(default=list)
    dnd_enabled = models.BooleanField(default=False)
    followers = models.JSONField(default=list)
    following = models.JSONField(default=list)
    follow_requests = models.JSONField(default=list)
    birthday = models.CharField(max_length=100, blank=True, default='')
    location = models.CharField(max_length=255, blank=True, default='')
    is_private = models.BooleanField(default=False)
    notification_mode = models.CharField(max_length=50, default='active') # active, paused, stopped
    bookmarks = models.JSONField(default=list)
    is_onboarded = models.BooleanField(default=False)
    current_note = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.username} ({self.full_name})"

    def to_safe_dict(self):
        avatar = self.avatar_url or '/default_avatar.svg'
        if not avatar or any(x in avatar.lower() for x in ['bottts', 'dicebear', 'identicon', 'robohash', 'robot']):
            avatar = '/default_avatar.svg'
        return {
            'id': str(self.id),
            'username': self.username,
            'email': self.email,
            'mobile': self.mobile or '',
            'fullName': self.full_name,
            'avatar': avatar,
            'avatarUrl': avatar,
            'coverUrl': self.cover_url or '',
            'bio': self.bio or '',
            'status': self.status or '',
            'presence': self.presence,
            'lastSeen': self.last_seen.isoformat() if self.last_seen else (self.created_at.isoformat() if self.created_at else None),
            'isVerified': self.is_verified,
            'badges': self.badges or [],
            'signalKeyBundle': {
                'identityKey': self.signal_identity_key,
                'signedPreKey': self.signal_signed_prekey,
                'fingerprint': self.signal_fingerprint,
            } if self.signal_identity_key else None,
            'mutedConversations': self.muted_conversations or [],
            'blockedUsers': self.blocked_users or [],
            'dndEnabled': self.dnd_enabled,
            'followers': self.followers or [],
            'following': self.following or [],
            'followRequests': getattr(self, 'follow_requests', []) or [],
            'birthday': self.birthday or '',
            'location': getattr(self, 'location', '') or '',
            'isPrivate': self.is_private,
            'notificationMode': getattr(self, 'notification_mode', 'active'),
            'bookmarks': getattr(self, 'bookmarks', []) or [],
            'isOnboarded': getattr(self, 'is_onboarded', False),
            'currentNote': self.current_note or {},
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class UserSession(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='sessions')
    jwt_token = models.TextField(blank=True, default='')
    refresh_token = models.TextField(blank=True, default='')
    supabase_uid = models.CharField(max_length=150, blank=True, default='')
    device = models.CharField(max_length=255, default='Web Client')
    ip = models.CharField(max_length=100, default='127.0.0.1')
    user_agent = models.TextField(default='Browser')
    last_active = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'userId': str(self.user_id),
            'device': self.device,
            'ip': self.ip,
            'userAgent': self.user_agent,
            'hasJwtToken': bool(self.jwt_token),
            'supabaseUid': self.supabase_uid,
            'lastActive': self.last_active.isoformat() if self.last_active else timezone.now().isoformat(),
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class JWTAuthRecord(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='jwt_records')
    access_token = models.TextField()
    refresh_token = models.TextField()
    supabase_uid = models.CharField(max_length=150, blank=True, default='')
    device = models.CharField(max_length=255, default='Web Client')
    ip = models.CharField(max_length=100, default='127.0.0.1')
    user_agent = models.TextField(default='Browser')
    is_revoked = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'userId': str(self.user_id),
            'device': self.device,
            'ip': self.ip,
            'isRevoked': self.is_revoked,
            'expiresAt': self.expires_at.isoformat() if self.expires_at else None,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }



class OTPVerification(models.Model):
    identifier = models.CharField(max_length=255, db_index=True)
    code = models.CharField(max_length=10)
    purpose = models.CharField(max_length=50, default='login')
    payload = models.JSONField(default=dict)
    attempts = models.IntegerField(default=0)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)


class AuditLog(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    user_id = models.CharField(max_length=100, null=True, blank=True)
    event_type = models.CharField(max_length=100)
    details = models.JSONField(default=dict)
    ip = models.CharField(max_length=100, default='127.0.0.1')
    user_agent = models.TextField(default='Web Client')
    timestamp = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'userId': self.user_id,
            'eventType': self.event_type,
            'details': self.details,
            'ip': self.ip,
            'userAgent': self.user_agent,
            'timestamp': self.timestamp.isoformat() if self.timestamp else timezone.now().isoformat(),
        }


class SocialPost(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='posts')
    caption = models.TextField(blank=True, default='')
    media_url = models.TextField(blank=True, default='')
    thumbnail_url = models.TextField(blank=True, default='')
    media_type = models.CharField(max_length=50, default='image') # image, video
    is_reel = models.BooleanField(default=False)
    is_archived = models.BooleanField(default=False)
    location = models.CharField(max_length=255, blank=True, default='')
    tags = models.JSONField(default=list)
    likes = models.JSONField(default=list)
    bookmarks = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        comments = [c.to_dict() for c in self.comments.all().order_by('created_at')]
        media_list = [self.media_url] if self.media_url else []
        return {
            'id': str(self.id),
            'authorId': str(self.author_id),
            'author': self.author.to_safe_dict() if self.author else None,
            'caption': self.caption,
            'mediaUrl': self.media_url,
            'mediaUrls': media_list,
            'thumbnailUrl': self.thumbnail_url or self.media_url,
            'mediaType': self.media_type,
            'is_reel': self.is_reel,
            'isArchived': self.is_archived,
            'location': self.location,
            'tags': self.tags or [],
            'likes': self.likes or [],
            'bookmarks': self.bookmarks or [],
            'comments': comments,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class SocialComment(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    post = models.ForeignKey(SocialPost, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE)
    text = models.TextField()
    likes = models.JSONField(default=list)
    parent_id = models.CharField(max_length=100, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'postId': str(self.post_id),
            'authorId': str(self.author_id),
            'author': self.author.to_safe_dict() if self.author else None,
            'username': self.author.username if self.author else 'member',
            'avatar': self.author.avatar_url if self.author else '',
            'text': self.text,
            'likes': self.likes or [],
            'parentId': self.parent_id or None,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class UserNote(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='social_notes')
    text = models.CharField(max_length=60, default='')
    song_title = models.CharField(max_length=150, blank=True, default='')
    song_artist = models.CharField(max_length=150, blank=True, default='')
    song_url = models.TextField(blank=True, default='')
    music_provider = models.CharField(max_length=50, blank=True, default='')
    music_thumbnail = models.TextField(blank=True, default='')
    music_embed_url = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now=True)
    expires_at = models.DateTimeField()

    def to_dict(self):
        return {
            'id': str(self.id),
            'authorId': str(self.author_id),
            'author': self.author.to_safe_dict() if self.author else None,
            'username': self.author.username if self.author else '',
            'fullName': self.author.full_name if self.author else '',
            'avatar': self.author.avatar_url if self.author else '',
            'text': self.text,
            'songTitle': self.song_title,
            'songArtist': self.song_artist,
            'songUrl': self.song_url,
            'musicProvider': self.music_provider,
            'musicThumbnail': self.music_thumbnail,
            'musicEmbedUrl': self.music_embed_url,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
            'expiresAt': self.expires_at.isoformat() if self.expires_at else '',
        }


class Story(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='stories')
    media_url = models.TextField(blank=True, default='')
    media_type = models.CharField(max_length=50, default='image') # image, video, text
    caption = models.TextField(blank=True, default='')
    text_content = models.TextField(blank=True, default='')
    bg_gradient = models.CharField(max_length=150, blank=True, default='')
    text_color = models.CharField(max_length=50, blank=True, default='#FFFFFF')
    is_archived = models.BooleanField(default=False)
    archived_at = models.DateTimeField(null=True, blank=True)
    likes = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'authorId': str(self.author_id),
            'author': self.author.to_safe_dict() if self.author else None,
            'mediaUrl': self.media_url,
            'mediaType': self.media_type,
            'caption': self.caption,
            'textContent': self.text_content,
            'bgGradient': self.bg_gradient,
            'textColor': self.text_color,
            'likes': self.likes or [],
            'isArchived': self.is_archived,
            'archivedAt': self.archived_at.isoformat() if self.archived_at else '',
            'expiresAt': self.expires_at.isoformat() if self.expires_at else '',
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class Highlight(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    author = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='highlights')
    title = models.CharField(max_length=100, default='Highlight')
    cover_url = models.TextField(blank=True, default='')
    story_ids = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def to_dict(self):
        stories = []
        if self.story_ids:
            stories = [s.to_dict() for s in Story.objects.filter(id__in=self.story_ids).order_by('created_at')]
        return {
            'id': str(self.id),
            'authorId': str(self.author_id),
            'author': self.author.to_safe_dict() if self.author else None,
            'title': self.title,
            'coverUrl': self.cover_url or (stories[0]['mediaUrl'] if stories and stories[0].get('mediaUrl') else ''),
            'storyIds': self.story_ids or [],
            'stories': stories,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
            'updatedAt': self.updated_at.isoformat() if self.updated_at else timezone.now().isoformat(),
        }


class Conversation(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    type = models.CharField(max_length=50, default='direct') # direct, group, community
    name = models.CharField(max_length=255, blank=True, default='')
    avatar = models.TextField(blank=True, default='')
    is_private = models.BooleanField(default=True)
    participants = models.JSONField(default=list)
    admins = models.JSONField(default=list)
    pinned_message_id = models.CharField(max_length=100, null=True, blank=True)
    unread_count = models.IntegerField(default=0)
    channels = models.JSONField(default=list)
    invite_code = models.CharField(max_length=100, blank=True, default='')
    status = models.CharField(max_length=50, default='active') # active, pending_request, declined
    request_recipient_id = models.CharField(max_length=100, null=True, blank=True)
    request_accepted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self, viewer_id=None):
        last_msg = self.messages.filter(deleted=False).order_by('-created_at').first()
        is_request = (self.status == 'pending_request' and str(self.request_recipient_id) == str(viewer_id)) if viewer_id else (self.status == 'pending_request')
        is_pending_sender = (self.status == 'pending_request' and str(self.request_recipient_id) != str(viewer_id)) if viewer_id else False
        return {
            'id': str(self.id),
            'type': self.type,
            'name': self.name,
            'avatar': self.avatar or '/default_avatar.svg',
            'isPrivate': self.is_private,
            'participants': self.participants or [],
            'admins': self.admins or [],
            'pinnedMessageId': self.pinned_message_id,
            'unreadCount': self.unread_count,
            'channels': self.channels or [],
            'inviteCode': self.invite_code,
            'status': self.status,
            'isRequest': is_request,
            'requestPendingForSender': is_pending_sender,
            'requestRecipientId': self.request_recipient_id,
            'lastMessage': last_msg.to_dict() if last_msg else None,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class Message(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name='messages')
    sender_id = models.CharField(max_length=100)
    sender_name = models.CharField(max_length=255)
    sender_avatar = models.TextField(blank=True, default='')
    text = models.TextField(blank=True, default='')
    type = models.CharField(max_length=50, default='text') # text, image, video, file, audio, sticker
    media_url = models.TextField(blank=True, default='')
    media_name = models.CharField(max_length=255, blank=True, default='')
    file_size = models.BigIntegerField(default=0)
    status = models.CharField(max_length=50, default='sent') # sent, delivered, read
    is_secret = models.BooleanField(default=False)
    encrypted_data = models.JSONField(null=True, blank=True)
    reply_to_id = models.CharField(max_length=100, null=True, blank=True)
    forward_from_id = models.CharField(max_length=100, null=True, blank=True)
    pinned = models.BooleanField(default=False)
    reactions = models.JSONField(default=dict) # { emoji: [userId1, userId2] }
    deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'conversationId': str(self.conversation_id),
            'senderId': self.sender_id,
            'senderName': self.sender_name,
            'senderAvatar': self.sender_avatar,
            'text': self.text,
            'type': self.type,
            'mediaUrl': self.media_url,
            'mediaName': self.media_name,
            'fileSize': self.file_size,
            'status': self.status,
            'isSecret': self.is_secret,
            'encryptedData': self.encrypted_data,
            'replyToId': self.reply_to_id,
            'forwardFromId': self.forward_from_id,
            'pinned': self.pinned,
            'reactions': self.reactions if isinstance(self.reactions, (dict, list)) else {},
            'deleted': self.deleted,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
            'updatedAt': self.updated_at.isoformat() if self.updated_at else timezone.now().isoformat(),
        }


class CallSession(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    conversation_id = models.CharField(max_length=100, blank=True, default='')
    host_id = models.CharField(max_length=100)
    type = models.CharField(max_length=50, default='video') # audio, video, meeting
    status = models.CharField(max_length=50, default='active') # active, ended, missed
    participants = models.JSONField(default=list)
    is_recording = models.BooleanField(default=False)
    live_captions = models.BooleanField(default=False)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    duration = models.IntegerField(default=0)

    def to_dict(self):
        return {
            'id': str(self.id),
            'conversationId': self.conversation_id,
            'hostId': self.host_id,
            'type': self.type,
            'status': self.status,
            'participants': self.participants or [],
            'isRecording': self.is_recording,
            'liveCaptions': self.live_captions,
            'startedAt': self.started_at.isoformat() if self.started_at else timezone.now().isoformat(),
            'endedAt': self.ended_at.isoformat() if self.ended_at else None,
            'duration': self.duration,
        }


class CloudFile(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    original_name = models.CharField(max_length=255)
    filename = models.CharField(max_length=255)
    url = models.TextField()
    size = models.BigIntegerField(default=0)
    mime_type = models.CharField(max_length=150, default='application/octet-stream')
    folder_id = models.CharField(max_length=100, null=True, blank=True)
    uploaded_by = models.CharField(max_length=100)
    is_favorite = models.BooleanField(default=False)
    tags = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'originalName': self.original_name,
            'filename': self.filename,
            'url': self.url,
            'size': self.size,
            'mimeType': self.mime_type,
            'folderId': self.folder_id,
            'uploadedBy': self.uploaded_by,
            'isFavorite': self.is_favorite,
            'tags': self.tags or [],
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class CloudFolder(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    created_by = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'createdBy': self.created_by,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class Note(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255, default='Untitled Note')
    content = models.TextField(blank=True, default='')
    author_id = models.CharField(max_length=100)
    author_name = models.CharField(max_length=255)
    last_edited_by = models.CharField(max_length=255, blank=True, default='')
    shared_with = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'title': self.title,
            'content': self.content,
            'authorId': self.author_id,
            'authorName': self.author_name,
            'lastEditedBy': self.last_edited_by,
            'sharedWith': self.shared_with or [],
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
            'updatedAt': self.updated_at.isoformat() if self.updated_at else timezone.now().isoformat(),
        }


class ProductivityTask(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default='')
    status = models.CharField(max_length=50, default='todo') # todo, in_progress, review, done
    priority = models.CharField(max_length=50, default='medium') # low, medium, high, urgent
    due_date = models.CharField(max_length=100, blank=True, default='')
    assignee_id = models.CharField(max_length=100, blank=True, default='')
    assignee_name = models.CharField(max_length=255, blank=True, default='')
    conversation_id = models.CharField(max_length=100, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'title': self.title,
            'description': self.description,
            'status': self.status,
            'priority': self.priority,
            'dueDate': self.due_date,
            'assigneeId': self.assignee_id,
            'assigneeName': self.assignee_name,
            'conversationId': self.conversation_id,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class CalendarEvent(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default='')
    start_date = models.CharField(max_length=100)
    end_date = models.CharField(max_length=100, blank=True, default='')
    location = models.CharField(max_length=255, blank=True, default='')
    organizer_id = models.CharField(max_length=100)
    attendees = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'title': self.title,
            'description': self.description,
            'startDate': self.start_date,
            'endDate': self.end_date,
            'location': self.location,
            'organizerId': self.organizer_id,
            'attendees': self.attendees or [],
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class Announcement(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    content = models.TextField()
    author_id = models.CharField(max_length=100)
    author_name = models.CharField(max_length=255)
    priority = models.CharField(max_length=50, default='normal')
    is_pinned = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'title': self.title,
            'content': self.content,
            'authorId': self.author_id,
            'authorName': self.author_name,
            'priority': self.priority,
            'isPinned': self.is_pinned,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class Workflow(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    trigger = models.CharField(max_length=255)
    action = models.CharField(max_length=255)
    active = models.BooleanField(default=True)
    created_by = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'trigger': self.trigger,
            'action': self.action,
            'active': self.active,
            'createdBy': self.created_by,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class WhiteboardStroke(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    stroke_data = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)


class Notification(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    user_id = models.CharField(max_length=100)
    type = models.CharField(max_length=100)
    title = models.CharField(max_length=255)
    body = models.TextField()
    priority = models.CharField(max_length=50, default='normal')
    actor_id = models.CharField(max_length=100, null=True, blank=True)
    conversation_id = models.CharField(max_length=100, null=True, blank=True)
    link = models.TextField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    read = models.BooleanField(default=False)
    snoozed_until = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        actor_data = None
        if self.actor_id:
            try:
                actor_user = ChitChatUser.objects.filter(id=self.actor_id).first()
                if actor_user:
                    actor_data = {
                        'id': str(actor_user.id),
                        'username': actor_user.username,
                        'fullName': actor_user.full_name,
                        'avatar': actor_user.avatar_url or '/default_avatar.svg',
                        'isVerified': actor_user.is_verified,
                    }
            except Exception:
                pass
        return {
            'id': str(self.id),
            'userId': self.user_id,
            'type': self.type,
            'title': self.title,
            'body': self.body,
            'priority': self.priority,
            'actorId': self.actor_id,
            'actor': actor_data,
            'conversationId': self.conversation_id,
            'link': self.link,
            'metadata': self.metadata or {},
            'read': self.read,
            'snoozedUntil': self.snoozed_until.isoformat() if self.snoozed_until else None,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class UserBlock(models.Model):
    user_id = models.CharField(max_length=100)
    target_user_id = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)


class UserReport(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    reporter_id = models.CharField(max_length=100)
    target_user_id = models.CharField(max_length=100)
    reason = models.CharField(max_length=255)
    details = models.TextField(blank=True, default='')
    status = models.CharField(max_length=50, default='pending')
    created_at = models.DateTimeField(auto_now_add=True)


class SearchEvent(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    query = models.CharField(max_length=255, db_index=True)
    searched_by = models.ForeignKey(ChitChatUser, on_delete=models.SET_NULL, null=True, blank=True, related_name='search_events')
    target_user = models.ForeignKey(ChitChatUser, on_delete=models.SET_NULL, null=True, blank=True, related_name='searched_as_target')
    category = models.CharField(max_length=50, default='keyword') # keyword, user
    ip = models.CharField(max_length=100, default='127.0.0.1')
    created_at = models.DateTimeField(auto_now_add=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'query': self.query,
            'searchedBy': self.searched_by.username if self.searched_by else 'anonymous',
            'targetUsername': self.target_user.username if self.target_user else '',
            'targetFullName': self.target_user.full_name if self.target_user else '',
            'category': self.category,
            'ip': self.ip,
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class SavedCollection(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(ChitChatUser, on_delete=models.CASCADE, related_name='saved_collections')
    name = models.CharField(max_length=100)
    cover_url = models.TextField(blank=True, default='')
    post_ids = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'coverUrl': self.cover_url,
            'postIds': self.post_ids or [],
            'count': len(self.post_ids or []),
            'createdAt': self.created_at.isoformat() if self.created_at else timezone.now().isoformat(),
        }


class TransactionalOutbox(models.Model):
    id = models.CharField(primary_key=True, max_length=100, default=uuid.uuid4, editable=False)
    topic = models.CharField(max_length=100)
    key = models.CharField(max_length=255)
    payload = models.JSONField(default=dict)
    processed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.topic}:{self.key}"
