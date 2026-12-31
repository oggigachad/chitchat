from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import ChitChatUser, Notification


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class SocialFlows(TestCase):
    def setUp(self):
        self.client = APIClient()
        for uid in ("alice", "bob"):
            ChitChatUser.objects.create(id=uid, username=uid, email=uid+"@example.test",
                                        full_name=uid, is_private=uid == "bob")
        for name in ("views.common.emit_event_sync", "views.messaging.emit_event_sync",
                     "views.users.emit_event_sync", "views.notifications.emit_event_sync",
                     "infra.publish_kafka_event", "views.messaging.publish_kafka_event",
                     "views.calls.emit_event_sync"):
            self.events = self.enterContext(patch("chitchat_api."+name))

    def request_as(self, uid, url, data, method="post", expected=None):
        user = ChitChatUser.objects.get(pk=uid)
        with patch("chitchat_api.views.common.get_authenticated_user", return_value=(user, None)):
            response = getattr(self.client, method)("/api/"+url, data, format="json")
        if expected:
            self.assertEqual(response.status_code, expected)
        else:
            self.assertTrue(response.status_code in (200, 201), response.content[:250])
        return response.json()

    def mutual(self):
        self.assertTrue(self.request_as("alice", "users/bob/follow", {})["isPending"])
        notif = Notification.objects.get(type="FOLLOW_REQUEST")
        self.request_as("bob", "notifications/follow-request/"+str(notif.pk), {"action":"confirm"})
        self.assertTrue(self.request_as("bob", "users/alice/follow", {})["isFollowing"])

    def test_chat(self):
        self.mutual()
        conv = self.request_as("alice", "conversations", {"participants":["bob"]})["conversation"]
        path = "conversations/"+conv["id"]+"/messages"
        for uid in ("alice", "bob"):
            self.assertEqual(self.request_as(uid, path, {"text":uid})["message"]["text"], uid)
        self.assertEqual(len(self.request_as("bob", path, {}, "get")["messages"]), 2)

    def test_link_expiration_and_rotation(self):
        from .models import CloudFile
        from django.utils import timezone
        from datetime import timedelta
        item = CloudFile.objects.create(pk='example', uploaded_by='alice', filename='drive-test.txt',
                                        original_name='test.txt', url='/uploads/drive-test.txt')
        path = 'files/example/share'
        self.request_as('bob',path,{'minutes':60},expected=404)
        self.request_as('alice',path,{'minutes':-1},expected=400)
        first = self.request_as('alice',path,{'minutes':15})['url']
        second = self.request_as('alice',path,{'minutes':60})['url']
        self.assertNotEqual(first,second)
        self.request_as('bob',path,{},'delete',404)
        with patch('chitchat_backend.urls.serve_upload') as serve:
            self.assertEqual(self.client.get(first).status_code,404)
            item.refresh_from_db()
            self.assertGreater(item.share_expires,timezone.now()+timedelta(minutes=59))
            item.share_expires = timezone.now()-timedelta(seconds=1)
            item.save()
            self.assertEqual(self.client.get(second).status_code,404)
            serve.assert_not_called()

    def test_unique_story_views_and_clip_comments(self):
        from .models import Story,SocialPost,SocialComment
        from django.utils import timezone
        from datetime import timedelta
        alice=ChitChatUser.objects.get(pk='alice')
        Story.objects.create(pk='story',author=alice,expires_at=timezone.now()+timedelta(hours=1))
        path='social/stories/story/view'
        for _ in range(2):
            self.assertEqual(self.request_as('bob',path,{}),{'seen':True})
        self.assertEqual(self.request_as('alice',path,{})['viewers'],[{'username':'bob','full_name':'bob'}])
        SocialPost.objects.create(author=alice,is_reel=True,caption='Cats',likes=['bob'])
        match=SocialPost.objects.create(author=alice,is_reel=True,caption='pets')
        SocialComment.objects.create(post=match,author=alice,text='cat')
        SocialPost.objects.create(author=alice,is_reel=True,caption='dogs')
        self.assertEqual(self.request_as('bob','social/clips',{},'get')['clips'][0]['caption'],'pets')

    def test_receipt_is_per_account(self):
        from .models import Conversation,Message
        ChitChatUser.objects.create(id='dee',username='dee',email='d@example.test')
        Conversation.objects.create(pk='friends',type='group',participants=['alice','bob','dee'])
        Message.objects.create(pk='one',sender_id='alice',conversation_id='friends',text='hello')
        def unread(uid):
            return self.request_as(uid,'conversations',{},'get')['conversations'][0]['unreadCount']
        self.assertEqual(unread('bob'),1)
        self.request_as('bob','conversations/friends/read',{'ids':['one']})
        self.assertEqual((unread('bob'),unread('dee')),(0,1))

    def test_background_cleanup(self):
        from .models import CallSession, CloudFile
        from .tasks import expire_shares_and_calls
        from datetime import timedelta
        from django.utils import timezone
        import uuid
        cutoff = timezone.now()-timedelta(minutes=2)
        item = CloudFile.objects.create(pk='owned', uploaded_by='alice', filename='drive-owned.txt',
            original_name='owned.txt', url='/uploads/drive-owned.txt', share_token=uuid.uuid4(),share_expires=cutoff)
        call = CallSession.objects.create(host_id='alice',status='active',participants=[
            {'id':'alice','callState':'joined'},{'id':'bob','callState':'joined'}])
        CallSession.objects.filter(pk=call.pk).update(started_at=cutoff)
        expire_shares_and_calls()
        item.refresh_from_db()
        call.refresh_from_db()
        self.assertIsNone(item.share_token)
        self.assertEqual(call.status,'ended')

    def test_group_decline_timeout_and_membership(self):
        from .models import Conversation, CallSession
        from datetime import timedelta
        ChitChatUser.objects.create(id='charlie',username='charlie',email='c@example.test')
        Conversation.objects.create(id='team', type='group', participants=['alice','bob','charlie'])
        data = {'conversationId':'team','callType':'voice','participantIds':['bob']}
        call = self.request_as('alice','calls',data)['call']
        self.assertEqual(len(call['participants']),3)
        path = 'calls/'+call['id']
        self.request_as('bob','calls',data,expected=409)
        self.request_as('bob',path,{'status':'missed'},'put')
        self.request_as('bob',path,{'status':'active'},'put',409)
        session = CallSession.objects.get(pk=call['id'])
        session.started_at -= timedelta(seconds=32)
        session.save()
        result = self.request_as('alice',path,{'status':'heartbeat'},'put')
        self.assertEqual(result['call']['status'],'missed')

    def test_call(self):
        self.mutual()
        call = self.request_as("alice", "calls", {"participantIds":["bob"], "callType":"voice"})["call"]
        rooms = [c.kwargs["room"] for c in self.events.call_args_list if c.args[0]=="call:incoming"]
        self.assertEqual(rooms, ["user:bob"])
        path = "calls/"+call["id"]
        self.request_as("bob", path, {"status":"active"}, "put")
        self.request_as("alice", path, {"status":"ended"}, "put")
        self.request_as("bob", path, {"status":"active"}, "put", 409)

    def test_request_acceptance(self):
        conv = self.request_as("alice", "conversations", {"participants":["bob"]})["conversation"]
        path = "conversations/"+conv["id"]
        self.request_as("alice", path+"/messages", {"text":"hello"})
        self.request_as("alice", path+"/messages", {"text":"again"}, expected=403)
        self.request_as("bob", path+"/accept", {})
        self.request_as("alice", path+"/messages", {"text":"again"})

    def test_paused_request(self):
        ChitChatUser.objects.filter(pk="bob").update(notification_mode="paused")
        self.mutual()

    def test_crossed_calls(self):
        self.mutual()
        first = self.request_as("alice", "calls", {"participantIds":["bob"]})
        second = self.request_as("bob", "calls", {"participantIds":["alice"]})
        self.assertEqual(first["call"]["id"], second["call"]["id"])
        self.assertEqual(second["call"]["status"], "active")

    def test_rule_once_on_retry(self):
        self.mutual()
        self.request_as("alice", "productivity/workflows", {"name":"Work","triggerKeyword":"#task"})
        conv = self.request_as("alice", "conversations", {"participants":["bob"]})["conversation"]
        url = "conversations/"+conv["id"]+"/messages"
        data = {"clientId":"first-send","text":"Check #TASK"}
        one = self.request_as("alice", url, data)
        two = self.request_as("alice", url, data)
        self.assertEqual(one["message"]["id"], two["message"]["id"])
        tasks = self.request_as("alice", "productivity", {}, "get")["tasks"]
        self.assertEqual([t["title"] for t in tasks], ["Check #TASK"])

    def test_revision_conflict(self):
        url = "productivity/notes"
        note = self.request_as("alice", url, {"workspace":"Work", "title":"A"})["note"]
        updated = self.request_as("alice", url, dict(note, title="B"))["note"]
        self.assertEqual(updated["revision"], 1)
        self.request_as("alice", url, dict(note, title="C"), expected=409)
        saved = self.request_as("alice", "productivity", {}, "get")["notes"][0]
        self.assertEqual((saved["title"],saved["workspace"]), ("B","Work"))

    def test_second_answer_and_group(self):
        self.mutual()
        url = "calls/" + self.request_as("alice","calls",{"participantIds":["bob"]})["call"]["id"]
        self.request_as("bob",url,{"status":"active"},"put")
        self.request_as("bob",url,{"status":"active"},"put",409)
        self.request_as("alice","calls",{"participantIds":["bob","third"]},expected=400)

    def test_follow_intent(self):
        for _ in range(2):
            result = self.request_as("alice","users/bob/follow",{"following":True})
            self.assertTrue(result["isPending"])
        self.assertEqual(Notification.objects.filter(type="FOLLOW_REQUEST").count(),1)

    def test_refresh_cookie(self):
        import bcrypt
        password = "test-session-only"
        ChitChatUser.objects.filter(pk="alice").update(
            password_hash=bcrypt.hashpw(password.encode(), bcrypt.gensalt(4)).decode())
        with patch("chitchat_api.views.auth.notify_login_event"):
            response = self.client.post("/api/auth/login", {"identifier":"alice","password":password},format="json")
        self.assertEqual(response.status_code,200)
        self.assertNotIn("refreshToken",response.json())
        cookie = next(iter(response.cookies.values()))
        self.assertTrue(cookie["httponly"])
        self.assertTrue(cookie["secure"])
        def action(path):
            return self.client.post("/api/auth/"+path,{"userId":"alice"},format="json",HTTP_X_CHITCHAT_SESSION="1")
        self.assertEqual(action("refresh").status_code,200)
        self.assertEqual(action("end-session").status_code,200)
        self.assertEqual(action("refresh").status_code,401)

    def test_recipient_keyword(self):
        self.mutual()
        self.request_as("bob","productivity/workflows",{"triggerKeyword":"urgent"})
        conv = self.request_as("alice","conversations",{"participants":["bob"]})["conversation"]
        self.request_as("alice","conversations/"+conv["id"]+"/messages",{"text":"Urgent reminder"})
        tasks = self.request_as("bob", "productivity", {}, "get")["tasks"]
        self.assertEqual([(t["title"],t["assigneeId"]) for t in tasks],[("Urgent reminder","bob")])
