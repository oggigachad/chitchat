from .views.social import view_story
from .views.messaging import read_messages
from .views.files import share_file, shared_file, preview_file
from .views.auth import end_browser_session
from django.urls import path
from . import views

urlpatterns = [
    path('social/stories/<str:story_id>/view',view_story),
    path('conversations/<str:conv_id>/read',read_messages),
    # Infrastructure & Monitoring
    path('infra/status', views.infra_status, name='infra_status'),

    # Authentication & OTP
    path('auth/end-session', end_browser_session),
    path('auth/login', views.login_view, name='login_view'),
    path('auth/validate-saved-accounts', views.validate_saved_accounts, name='validate_saved_accounts'),
    path('auth/request-otp', views.request_otp, name='request_otp'),
    path('auth/verify-otp', views.verify_otp, name='verify_otp'),
    path('auth/magic-login', views.magic_login, name='magic_login'),
    path('auth/supabase-sync', views.supabase_sync, name='supabase_sync'),
    path('auth/refresh', views.refresh_token_view, name='refresh_token'),
    path('auth/me', views.get_current_user, name='get_current_user'),

    # Scoped Content Moderation Queue (Assignment-based report reviews)
    path('moderation/reports', views.get_moderation_reports, name='get_moderation_reports'),
    path('moderation/reports/<str:report_id>/action', views.take_moderation_action, name='take_moderation_action'),

    # Users & Profiles
    path('users', views.get_all_users, name='get_all_users'),
    path('users/check-username', views.check_username, name='check_username'),
    path('users/by-username/<str:username>', views.get_user_profile, name='get_user_profile'),
    path('users/profile', views.update_profile, name='update_profile'),
    path('users/<str:user_id>/followers', views.get_user_followers, name='get_user_followers'),
    path('users/<str:user_id>/following', views.get_user_following, name='get_user_following'),
    path('users/<str:user_id>/follow', views.toggle_follow, name='toggle_follow'),
    path('users/<str:user_id>/block', views.block_user, name='block_user'),
    path('users/<str:user_id>/report', views.report_user, name='report_user'),

    # Security & Sessions
    path('security/overview', views.security_overview, name='security_overview'),
    path('security/rotate-keys', views.rotate_keys, name='rotate_keys'),
    path('security/sessions/<str:session_id>', views.revoke_session, name='revoke_session'),

    # Social Feed & Stories
    path('social/feed', views.social_feed, name='social_feed'),
    path('social/posts/saved', views.get_saved_posts, name='get_saved_posts'),
    path('social/suggestions', views.get_suggestions, name='get_suggestions'),
    path('social/search-event', views.record_search_event, name='record_search_event'),
    path('social/posts', views.create_post, name='create_post'),
    path('social/posts/<str:post_id>/like', views.toggle_post_like, name='toggle_post_like'),
    path('social/posts/<str:post_id>/bookmark', views.toggle_post_bookmark, name='toggle_post_bookmark'),
    path('social/posts/<str:post_id>/comment', views.add_post_comment, name='add_post_comment'),
    path('social/comments/<str:comment_id>', views.delete_comment, name='delete_comment'),
    path('social/comments/<str:comment_id>/like', views.toggle_comment_like, name='toggle_comment_like'),
    path('social/posts/<str:post_id>/thumbnail', views.update_post_thumbnail, name='update_post_thumbnail'),
    path('social/posts/<str:post_id>', views.get_or_delete_post, name='get_or_delete_post'),
    path('social/clips', views.get_social_clips, name='get_social_clips'),
    path('social/reels', views.get_social_clips, name='get_social_reels'),
    path('social/stories/archive', views.get_user_story_archive, name='get_user_story_archive'),
    path('social/stories/available-for-highlights', views.stories_available_for_highlights, name='stories_available_for_highlights'),
    path('social/stories', views.create_story, name='create_story'),
    path('social/stories/<str:story_id>/reply', views.reply_to_story, name='reply_to_story'),
    path('social/stories/<str:story_id>/like', views.like_story, name='like_story'),
    path('social/stories/<str:story_id>', views.delete_story, name='delete_story'),
    path('social/highlights/<str:username>', views.get_user_highlights, name='get_user_highlights'),
    path('social/highlights', views.create_highlight, name='create_highlight'),
    path('social/highlights/edit/<str:highlight_id>', views.update_or_delete_highlight, name='update_or_delete_highlight'),
    path('social/notes', views.social_notes_endpoint, name='social_notes_endpoint'),
    path('social/resolve-music', views.resolve_music_track, name='resolve_music_track'),
    path('archive/stories', views.archive_stories, name='archive_stories'),
    path('archive/posts', views.archive_posts, name='archive_posts'),
    path('social/posts/<str:post_id>/archive', views.toggle_post_archive, name='toggle_post_archive'),
    path('social/collections', views.saved_collections_list_create, name='saved_collections_list_create'),
    path('social/collections/<str:collection_id>', views.saved_collection_detail, name='saved_collection_detail'),
    path('social/collections/<str:collection_id>/toggle', views.saved_collection_toggle_item, name='saved_collection_toggle_item'),
    path('users/activity/interactions', views.user_activity_interactions, name='user_activity_interactions'),
    path('users/activity/history', views.user_activity_history, name='user_activity_history'),
    path('users/activity/unlike-batch', views.user_activity_batch_unlike, name='user_activity_batch_unlike'),
    path('users/activity/delete-comments-batch', views.user_activity_batch_delete_comments, name='user_activity_batch_delete_comments'),
    path('social/qr-follow', views.qr_follow, name='qr_follow'),
    path('reports', views.report_problem, name='report_problem'),

    # Conversations & Real-Time Chat
    path('conversations', views.conversations_endpoint, name='conversations_endpoint'),
    path('conversations/join', views.join_conversation, name='join_conversation'),
    path('conversations/<str:conv_id>', views.update_conversation, name='update_conversation'),
    path('conversations/<str:conv_id>/accept', views.accept_conversation_request, name='accept_conversation_request'),
    path('conversations/<str:conv_id>/decline', views.decline_conversation_request, name='decline_conversation_request'),
    path('conversations/<str:conv_id>/messages', views.conversation_messages_endpoint, name='conversation_messages_endpoint'),
    path('conversations/messages/<str:msg_id>', views.update_message, name='update_conversation_message'),
    path('messages/<str:msg_id>', views.update_message, name='update_message'),
    path('messages/<str:msg_id>/convert-to-task', views.convert_message_to_task, name='convert_message_to_task'),

    # File Sharing & Cloud Storage
    path('files/<str:file_id>/share', share_file),
    path('files/<str:file_id>/preview', preview_file),
    path('shared/<uuid:token>', shared_file),
    path('files/upload', views.upload_file, name='upload_file'),
    path('files', views.get_files, name='get_files'),
    path('files/folders', views.create_folder, name='create_folder'),
    path('files/<str:file_id>', views.delete_file, name='delete_file'),

    # Calls & WebRTC Meetings
    path('calls', views.calls_endpoint, name='calls_endpoint'),
    path('calls/<str:call_id>', views.update_call, name='update_call'),

    # Productivity & Collaboration Hub
    path('productivity', views.get_productivity, name='get_productivity'),
    path('productivity/notes', views.create_note, name='create_note'),
    path('productivity/notes/<str:note_id>', views.delete_note, name='delete_note'),
    path('productivity/tasks', views.create_task, name='create_task'),
    path('productivity/tasks/<str:task_id>', views.update_task, name='update_task'),
    path('productivity/events', views.create_event, name='create_event'),
    path('productivity/announcements', views.create_announcement, name='create_announcement'),
    path('productivity/workflows', views.create_workflow, name='create_workflow'),

    # Notifications
    path('notifications', views.get_notifications, name='get_notifications'),
    path('notifications/follow-request/<str:notif_id>', views.follow_request_action, name='follow_request_action'),
    path('notifications/clear-all', views.clear_all_notifications, name='clear_all_notifications'),
    path('notifications/mark-all-read', views.mark_all_notifications_read, name='mark_all_notifications_read'),
    path('notifications/<str:notif_id>', views.update_notification, name='update_notification'),

    # Global Multi-Entity Search
    path('search', views.global_search, name='global_search'),
]
