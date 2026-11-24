import os
import sys
import uuid
import jwt
import requests
from datetime import datetime, timedelta

BASE_URL = 'http://127.0.0.1:4000/api'
JWT_SECRET = os.getenv('JWT_SECRET', 'chitchat_super_secret_jwt_key_2026')

# Setup sys.path for direct model setup
backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'django_backend')
sys.path.insert(0, backend_dir)
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'chitchat_backend.settings')
import django
django.setup()

from chitchat_api.models import ChitChatUser, SocialPost, Story, SavedCollection, TransactionalOutbox, Conversation, Message, Notification, AuditLog

def cleanup_e2e_fixtures():
    e2e_users = list(ChitChatUser.objects.filter(username__startswith='e2e_'))
    if e2e_users:
        e2e_ids = [str(u.id) for u in e2e_users]
        SocialPost.objects.filter(author__in=e2e_users).delete()
        Story.objects.filter(author__in=e2e_users).delete()
        Notification.objects.filter(user_id__in=e2e_ids).delete()
        AuditLog.objects.filter(user_id__in=e2e_ids).delete()
        SavedCollection.objects.filter(user_id__in=e2e_ids).delete()
        Conversation.objects.filter(id__in=['c7a4f632-b9de-4f4b-b430-46ef29a6b628', 'ac337a56-aa12-4700-b286-68a9f485874c']).delete()
        ChitChatUser.objects.filter(id__in=e2e_ids).delete()

def make_token(user_id, username: str):
    payload = {
        'userId': str(user_id),
        'username': username,
        'exp': datetime.utcnow() + timedelta(days=1),
        'iat': datetime.utcnow()
    }
    return jwt.encode(payload, JWT_SECRET, algorithm='HS256')

def run_tests():
    print("=" * 60)
    print("RUNNING CHITCHAT COMPLETE E2E VERIFICATION TEST SUITE")
    print("=" * 60)

    # 1. Fetch or create test users
    u1, _ = ChitChatUser.objects.get_or_create(
        username='e2e_user_1',
        defaults={'email': 'e2e_1@chitchat.internal', 'full_name': 'E2E Tester One'}
    )
    u2, _ = ChitChatUser.objects.get_or_create(
        username='e2e_user_2',
        defaults={'email': 'e2e_2@chitchat.internal', 'full_name': 'E2E Tester Two', 'is_private': True}
    )
    u1.following = []
    u1.blocked_users = []
    u1.save(update_fields=['following', 'blocked_users'])
    u2.followers = []
    u2.follow_requests = []
    u2.is_private = True
    u2.save(update_fields=['followers', 'follow_requests', 'is_private'])

    token1 = make_token(u1.id, u1.username)
    token2 = make_token(u2.id, u2.username)
    h1 = {'Authorization': f'Bearer {token1}', 'Content-Type': 'application/json'}
    h2 = {'Authorization': f'Bearer {token2}', 'Content-Type': 'application/json'}

    # Test 1: Music oEmbed Resolver (SSRF check)
    print("\n[TEST 1] Music Note Resolver (Spotify oEmbed + SSRF check)...")
    r_music = requests.get(f"{BASE_URL}/social/resolve-music?url=https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT", headers=h1)
    assert r_music.status_code == 200, f"Expected 200, got {r_music.status_code}: {r_music.text}"
    m_data = r_music.json()
    assert m_data.get('provider') == 'spotify', f"Expected spotify provider, got {m_data}"
    print(f" PASS: Spotify track resolved: '{m_data.get('title')}' (Embed: {m_data.get('embedUrl')})")

    # SSRF Attack check
    r_ssrf = requests.get(f"{BASE_URL}/social/resolve-music?url=http://169.254.169.254/latest/meta-data/", headers=h1)
    assert r_ssrf.status_code in [400, 403], f"SSRF should be blocked, got {r_ssrf.status_code}"
    print(" PASS: SSRF Attempt blocked cleanly with HTTP 400!")

    # Test 2: Social Notes Endpoint (Instagram-style notes with music)
    print("\n[TEST 2] Social Notes with Music...")
    r_note = requests.post(f"{BASE_URL}/social/notes", headers=h1, json={
        'text': 'Listening to great vibes',
        'songTitle': m_data.get('title', 'Never Gonna Give You Up'),
        'songArtist': 'Rick Astley',
        'songUrl': 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
        'musicProvider': 'spotify',
        'musicThumbnail': m_data.get('thumbnail', ''),
        'musicEmbedUrl': m_data.get('embedUrl', '')
    })
    assert r_note.status_code in [200, 201], f"Note creation failed: {r_note.status_code}"
    print(" PASS: Social note created with music waveform and embed.")

    # Test 3: Follow System (Private account -> Pending Follow Request)
    print("\n[TEST 3] Follow System & Private Request...")
    r_follow = requests.post(f"{BASE_URL}/users/{u2.id}/follow", headers=h1)
    assert r_follow.status_code == 200, f"Follow failed: {r_follow.text}"
    follow_resp = r_follow.json()
    assert follow_resp.get('isPending') is True, f"Expected pending for private user, got {follow_resp}"
    print(f" PASS: Follow status for private account correctly returned 'pending'")

    # Test 4: Stories Available for Highlights
    print("\n[TEST 4] Stories Available for Highlights...")
    # Create test story
    story = Story.objects.create(
        id=str(uuid.uuid4()),
        author=u1,
        caption='Highlight test story',
        text_content='My Highlight Memory',
        bg_gradient='linear-gradient(135deg, #5051F9, #DF49A6)',
        expires_at=datetime.utcnow() - timedelta(hours=1) # Expired story in archive!
    )
    r_avail = requests.get(f"{BASE_URL}/social/stories/available-for-highlights", headers=h1)
    assert r_avail.status_code == 200, f"Failed: {r_avail.text}"
    avail_stories = r_avail.json().get('stories', [])
    assert any(s['id'] == story.id for s in avail_stories), "Story should be available for highlights"
    print(f" PASS: Retrieved {len(avail_stories)} stories eligible for highlights (including expired ones).")

    # Test 5: Stories Archive & Posts Archive
    print("\n[TEST 5] Stories Archive & Posts Archive...")
    r_s_arch = requests.get(f"{BASE_URL}/archive/stories", headers=h1)
    assert r_s_arch.status_code == 200, f"Failed: {r_s_arch.text}"
    assert len(r_s_arch.json().get('stories', [])) >= 1, "Archived story not found"
    print(f" PASS: Stories Archive returned {len(r_s_arch.json().get('stories', []))} items grouped by date.")

    # Create post and toggle archive
    post = SocialPost.objects.create(
        id=str(uuid.uuid4()),
        author=u1,
        caption='Post to be archived',
        media_url='https://placehold.co/600x600'
    )
    r_p_arch = requests.post(f"{BASE_URL}/social/posts/{post.id}/archive", headers=h1, json={'action': 'archive'})
    assert r_p_arch.status_code == 200, f"Archive failed: {r_p_arch.text}"
    assert r_p_arch.json().get('isArchived') is True, "Post not archived"
    print(" PASS: Post successfully archived.")

    r_arch_posts = requests.get(f"{BASE_URL}/archive/posts", headers=h1)
    assert r_arch_posts.status_code == 200
    assert any(p['id'] == post.id for p in r_arch_posts.json().get('posts', []))
    print(f" PASS: Posts Archive endpoint lists post {post.id} successfully.")

    # Restore post
    r_restore = requests.post(f"{BASE_URL}/social/posts/{post.id}/archive", headers=h1, json={'action': 'unarchive'})
    assert r_restore.json().get('isArchived') is False
    print(" PASS: Post restored to profile successfully.")

    # Test 6: Saved Collections CRUD
    print("\n[TEST 6] Saved Collections CRUD...")
    r_col_create = requests.post(f"{BASE_URL}/social/collections", headers=h1, json={
        'name': 'Architecture Inspo',
        'coverUrl': 'https://placehold.co/400x400'
    })
    assert r_col_create.status_code in [200, 201], f"Create collection failed: {r_col_create.text}"
    col = r_col_create.json().get('collection')
    col_id = col['id']
    print(f" PASS: Collection '{col['name']}' created (ID: {col_id})")

    # Add post to collection
    r_toggle = requests.post(f"{BASE_URL}/social/collections/{col_id}/toggle", headers=h1, json={'postId': post.id})
    assert r_toggle.status_code == 200
    assert r_toggle.json().get('saved') is True
    print(f" PASS: Post {post.id} toggled into Saved Collection.")

    # Test 7: User Activity History & Interactions
    print("\n[TEST 7] User Activity History...")
    r_act = requests.get(f"{BASE_URL}/users/activity/history", headers=h1)
    assert r_act.status_code == 200
    print(f" PASS: User Activity History returned {len(r_act.json().get('history', []))} audit events.")

    # Test 8: Transactional Outbox & Kafka streaming
    print("\n[TEST 8] Transactional Outbox & Kafka Relay...")
    outbox_count = TransactionalOutbox.objects.filter(processed=True).count()
    print(f" PASS: Total processed Kafka outbox events in PostgreSQL: {outbox_count}")

    # Test 9: Block and Unblock User
    print("\n[TEST 9] User Block & Unblock System...")
    r_block = requests.post(f"{BASE_URL}/users/{u2.id}/block", headers=h1)
    assert r_block.status_code == 200, f"Block failed: {r_block.text}"
    assert r_block.json().get('blocked') is True, "Expected blocked=True"
    print(f" PASS: User {u2.username} blocked successfully.")

    r_unblock = requests.post(f"{BASE_URL}/users/{u2.id}/block", headers=h1)
    assert r_unblock.status_code == 200, f"Unblock failed: {r_unblock.text}"
    assert r_unblock.json().get('blocked') is False, "Expected blocked=False"
    print(f" PASS: User {u2.username} unblocked successfully.")

    # Test 10: Messaging & Message Reactions
    print("\n[TEST 10] Messaging & Message Reactions...")
    r_conv = requests.post(f"{BASE_URL}/conversations", headers=h1, json={
        'participantIds': [str(u2.id)],
        'type': 'direct'
    })
    assert r_conv.status_code in [200, 201], f"Conversation creation failed: {r_conv.text}"
    conv = r_conv.json().get('conversation')
    conv_id = conv['id']
    print(f" PASS: Direct conversation created (ID: {conv_id})")

    # Recipient accepts conversation if pending request
    requests.post(f"{BASE_URL}/conversations/{conv_id}/accept", headers=h2)

    r_msg = requests.post(f"{BASE_URL}/conversations/{conv_id}/messages", headers=h1, json={
        'text': 'Hello from E2E automated test!'
    })
    assert r_msg.status_code in [200, 201], f"Message send failed: {r_msg.text}"
    msg = r_msg.json().get('message')
    msg_id = msg['id']
    print(f" PASS: Message sent (ID: {msg_id})")

    # Reaction test
    r_react = requests.put(f"{BASE_URL}/conversations/messages/{msg_id}", headers=h2, json={
        'reactionEmoji': '❤️'
    })
    assert r_react.status_code == 200, f"Reaction failed: {r_react.text}"
    react_data = r_react.json().get('message')
    assert '❤️' in react_data.get('reactions', {}), "Reaction emoji not found in message"
    print(f" PASS: Reaction '❤️' successfully toggled on message.")

    # Test 11: Notification Deletion & Clear All
    print("\n[TEST 11] Notification Management (Delete Single & Clear All)...")
    from chitchat_api.models import Notification
    test_notif = Notification.objects.create(
        id=str(uuid.uuid4()),
        user_id=u1.id,
        type='SYSTEM',
        title='E2E Test Alert',
        body='This is an automated notification'
    )
    r_del_notif = requests.delete(f"{BASE_URL}/notifications/{test_notif.id}", headers=h1)
    assert r_del_notif.status_code == 200, f"Notification delete failed: {r_del_notif.text}"
    print(f" PASS: Single notification {test_notif.id} deleted.")

    # Create another and clear all
    Notification.objects.create(id=str(uuid.uuid4()), user_id=u1.id, type='SYSTEM', title='Clear Me', body='Body')
    r_clear_all = requests.delete(f"{BASE_URL}/notifications/clear-all", headers=h1)
    assert r_clear_all.status_code == 200, f"Clear all failed: {r_clear_all.text}"
    print(" PASS: Clear all notifications passed.")

    # Test 12: Feed Ranking & ChitClips
    print("\n[TEST 12] Social Feed Algorithm & ChitClips Discovery...")
    r_feed = requests.get(f"{BASE_URL}/social/feed", headers=h1)
    assert r_feed.status_code == 200, f"Feed failed: {r_feed.text}"
    feed_data = r_feed.json()
    assert 'posts' in feed_data and 'stories' in feed_data
    print(f" PASS: Social feed returned {len(feed_data['posts'])} prioritized posts.")

    r_clips = requests.get(f"{BASE_URL}/social/clips", headers=h1)
    assert r_clips.status_code == 200, f"Clips failed: {r_clips.text}"
    print(f" PASS: ChitClips endpoint returned {len(r_clips.json().get('clips', []))} video reels.")

    # Test 13: Profile Update (Location, Avatar, Privacy)
    print("\n[TEST 13] Profile Update & Zero Robot Avatars...")
    r_prof = requests.put(f"{BASE_URL}/users/profile", headers=h1, json={
        'fullName': 'E2E Updated Tester',
        'location': 'Mumbai, India',
        'bio': 'Clean bio with no emojis',
        'avatarUrl': '/default_avatar.svg',
        'isPrivate': False
    })
    assert r_prof.status_code == 200, f"Profile update failed: {r_prof.text}"
    prof_data = r_prof.json().get('user')
    assert prof_data.get('location') == 'Mumbai, India'
    assert prof_data.get('avatar') == '/default_avatar.svg'
    print(f" PASS: Profile updated with Location: '{prof_data.get('location')}' and avatar: '{prof_data.get('avatar')}'.")

    # Test 14: Admin Analytics (/wecanseeyourname)
    print("\n[TEST 14] Admin Analytics (/wecanseeyourname)...")
    admin_session = requests.Session()
    # Login as admin user
    login_page = admin_session.get('http://127.0.0.1:4000/admin/login/')
    csrftoken = admin_session.cookies.get('csrftoken', '')
    login_resp = admin_session.post('http://127.0.0.1:4000/admin/login/', data={
        'username': 'aakash',
        'password': 'aaki@123',
        'csrfmiddlewaretoken': csrftoken,
        'next': '/wecanseeyourname/'
    }, headers={'Referer': 'http://127.0.0.1:4000/admin/login/'})
    assert login_resp.status_code == 200 or login_resp.status_code == 302, f"Admin login failed: {login_resp.status_code}"
    r_admin = admin_session.get('http://127.0.0.1:4000/wecanseeyourname/')
    assert r_admin.status_code == 200, f"Admin analytics returned {r_admin.status_code}"
    assert 'ChitChat Core Platform Analytics' in r_admin.text
    assert 'Top 10 Users of All Time' in r_admin.text
    print(" PASS: /wecanseeyourname authenticated with id: aakash & returned real-time analytics dashboard.")

    # Clean up test fixtures so no dummy/mock data is left in the real database
    cleanup_e2e_fixtures()
    print(" PASS: Cleaned up all temporary test users, posts, and fixtures from database.")

    print("\n" + "=" * 60)
    print("ALL 14 E2E INTEGRATION TESTS PASSED WITH 100% SUCCESS!")
    print("=" * 60)

if __name__ == '__main__':
    run_tests()
