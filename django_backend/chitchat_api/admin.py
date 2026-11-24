from django.contrib import admin
from django.utils.html import format_html
from .models import (
    ChitChatUser, SocialPost, SocialComment, Story,
    Conversation, Message, CloudFile, SearchEvent,
    Notification, AuditLog, OTPVerification, UserReport
)

admin.site.site_header = "ChitChat Administration"
admin.site.site_title = "ChitChat Operations"
admin.site.index_title = "ChitChat Management Console"


@admin.register(ChitChatUser)
class ChitChatUserAdmin(admin.ModelAdmin):
    list_display = ('username', 'full_name', 'email', 'location', 'is_verified', 'is_private', 'followers_count', 'created_at')
    search_fields = ('username', 'full_name', 'email', 'location')
    list_filter = ('is_verified', 'is_private', 'notification_mode', 'created_at')
    readonly_fields = ('created_at',)

    def followers_count(self, obj):
        return len(obj.followers or [])
    followers_count.short_description = 'Followers'


@admin.register(SocialPost)
class SocialPostAdmin(admin.ModelAdmin):
    list_display = ('id', 'author', 'caption_preview', 'media_type', 'is_reel', 'likes_count', 'comments_count', 'created_at')
    search_fields = ('caption', 'author__username', 'location')
    list_filter = ('media_type', 'is_reel', 'created_at')
    readonly_fields = ('created_at',)

    def caption_preview(self, obj):
        return obj.caption[:50] if obj.caption else '(No caption)'
    caption_preview.short_description = 'Caption'

    def likes_count(self, obj):
        return len(obj.likes or [])
    likes_count.short_description = 'Likes'

    def comments_count(self, obj):
        return obj.comments.count()
    comments_count.short_description = 'Comments'


@admin.register(SearchEvent)
class SearchEventAdmin(admin.ModelAdmin):
    list_display = ('query', 'category', 'target_user', 'searched_by', 'ip', 'created_at')
    search_fields = ('query', 'target_user__username', 'searched_by__username', 'ip')
    list_filter = ('category', 'created_at')
    readonly_fields = ('created_at',)


@admin.register(Story)
class StoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'author', 'caption', 'views_count', 'expires_at', 'created_at')
    readonly_fields = ('created_at',)

    def views_count(self, obj):
        return len(obj.views or [])


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ('id', 'conversation_id', 'sender_id', 'text_preview', 'created_at')
    search_fields = ('text', 'sender_id')
    readonly_fields = ('created_at',)

    def text_preview(self, obj):
        return (obj.text or '')[:50]


@admin.register(CloudFile)
class CloudFileAdmin(admin.ModelAdmin):
    list_display = ('original_name', 'size', 'mime_type', 'uploaded_by', 'created_at')
    search_fields = ('original_name', 'filename', 'uploaded_by')
    readonly_fields = ('created_at',)


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ('event_type', 'user_id', 'ip', 'timestamp')
    search_fields = ('event_type', 'user_id', 'ip')
    list_filter = ('event_type', 'timestamp')
    readonly_fields = ('timestamp',)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('user_id', 'type', 'title', 'read', 'created_at')
    list_filter = ('type', 'read', 'created_at')
    readonly_fields = ('created_at',)
