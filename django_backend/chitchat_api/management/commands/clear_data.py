from django.core.management.base import BaseCommand
from chitchat_api.models import (
    ChitChatUser,
    SocialPost,
    SocialComment,
    Story,
    Highlight,
    Conversation,
    Message,
    CallSession,
    Note,
    ProductivityTask,
    CalendarEvent,
    Announcement,
    Workflow,
    WhiteboardStroke,
    CloudFile,
    CloudFolder,
    Notification,
    AuditLog
)

class Command(BaseCommand):
    help = 'Clears all seeded and dummy feed data from PostgreSQL.'

    def handle(self, *args, **options):
        self.stdout.write("Wiping all dummy feed data from PostgreSQL...")

        SocialPost.objects.all().delete()
        SocialComment.objects.all().delete()
        Story.objects.all().delete()
        Highlight.objects.all().delete()
        Conversation.objects.all().delete()
        Message.objects.all().delete()
        CallSession.objects.all().delete()
        Note.objects.all().delete()
        ProductivityTask.objects.all().delete()
        CalendarEvent.objects.all().delete()
        Announcement.objects.all().delete()
        Workflow.objects.all().delete()
        WhiteboardStroke.objects.all().delete()
        CloudFile.objects.all().delete()
        CloudFolder.objects.all().delete()
        Notification.objects.all().delete()
        AuditLog.objects.all().delete()

        # Keep primary user (aakash._.fr) if exists, clean up other seeded demo bots
        ChitChatUser.objects.exclude(username='aakash._.fr').delete()

        primary = ChitChatUser.objects.filter(username='aakash._.fr').first()
        if primary:
            primary.followers = []
            primary.following = []
            primary.save(update_fields=['followers', 'following'])
            self.stdout.write(f"Cleaned database. Preserved user: {primary.username}")
        else:
            self.stdout.write("Cleaned database. 0 posts, 0 stories, 0 highlights, 0 dummy records.")
