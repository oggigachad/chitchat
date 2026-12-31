"""Optional local smoke test. Build the frontend and disable Redis pubsub first."""
import json
import os
import secrets
import threading
import time
from pathlib import Path
from unittest.mock import patch

import bcrypt
import uvicorn
from django.test import TransactionTestCase, override_settings
from playwright.sync_api import sync_playwright
from starlette.responses import FileResponse
from starlette.staticfiles import StaticFiles

from .models import ChitChatUser, Conversation
from .sio import sio
from chitchat_backend.asgi import application


@override_settings(CACHES={"default":{"BACKEND":"django.core.cache.backends.locmem.LocMemCache"}})
class BrowserFlows(TransactionTestCase):
    def test_direct(self):
        self.assertEqual(type(sio.manager).__name__, "AsyncManager", "Disable Redis pubsub before this test")
        key = secrets.token_hex(32)
        self.enterContext(patch("chitchat_api.views.common.JWT_SECRET", key))
        self.enterContext(patch("chitchat_api.views.auth.JWT_SECRET", key))
        self.enterContext(patch("chitchat_api.views.auth.notify_login_event"))
        self.enterContext(patch("chitchat_api.views.messaging.publish_kafka_event"))
        self.enterContext(patch("chitchat_api.infra.publish_kafka_event"))
        import tempfile
        uploads = self.enterContext(tempfile.TemporaryDirectory())
        for module in ("chitchat_backend.urls",):
            self.enterContext(patch(module+".UPLOADS_DIR", uploads))
        self.enterContext(patch("chitchat_api.views.files.async_opensearch_index"))
        if os.getenv('TEST_LOCAL_STORAGE') == '1':
            from .infra import upload_bytes_to_minio, get_minio_client, minio_address
            self.assertIn(minio_address()[0],('localhost','127.0.0.1','::1'))
            self.enterContext(patch.dict(os.environ,{'APP_ENV':'production'}))
            def store(content, name, mime):
                upload_bytes_to_minio(content,name,mime)
                self.addCleanup(get_minio_client().remove_object,
                                os.getenv('MINIO_BUCKET','chitchat-media'),name)
        else:
            self.enterContext(patch("chitchat_api.views.files.scan_file_clamav",return_value=True))
            def store(content, name, mime):
                (Path(uploads) / name).write_bytes(content)
        self.enterContext(patch("chitchat_api.views.files.upload_bytes_to_minio", side_effect=store))
        relay = os.getenv('TEST_LOCAL_TURN') == '1'
        ice = []
        print('Relay only',relay)
        if relay:
            from .views.calls import get_ice_servers
            ice = [server for server in get_ice_servers()
                   if str(server['urls']).startswith(('turn:localhost:3478?', 'turn:127.0.0.1:3478?'))]
            self.assertTrue(ice, 'Local TURN configuration required')
        self.enterContext(patch("chitchat_api.views.calls.get_ice_servers", return_value=ice))
        dist = Path(__file__).resolve().parents[2] / "dist"
        static = StaticFiles(directory=dist)
        import mimetypes
        assets={'/assets/'+p.name:(p.read_bytes(),mimetypes.guess_type(p.name)[0]) for p in (dist/'assets').iterdir() if p.is_file()}
        async def app(scope, receive, send):
            path = scope["path"]
            from starlette.responses import Response
            if path in assets:
                data,mime=assets[path]
                return await Response(data,media_type=mime)(scope,receive,send)
            handler = application if path.startswith(("/api/", "/socket.io/", "/uploads/")) else static
            if path in ("/", "/messages", "/direct", "/drive"):
                handler = FileResponse(dist/"index.html")
            from starlette.exceptions import HTTPException
            from starlette.responses import Response
            try:
                await handler(scope, receive, send)
            except HTTPException as exc:
                if handler is not static or exc.status_code != 404:
                    raise
                await Response(status_code=404)(scope,receive,send)

        people = [ChitChatUser.objects.create(id=u, username=u, email=u+"@example.test",
                  full_name=u, password_hash=bcrypt.hashpw(key.encode(), bcrypt.gensalt(4)).decode(),
                  is_onboarded=True, is_private=u=="bob", following=[], followers=[])
                  for u,v in [("alice","bob"), ("bob","alice"), ("charlie","alice"),("dee","alice"),("eve","alice"),("frank","alice")]]
        Conversation.objects.create(id="chat", participants=["alice","bob"], type="direct", status="active" if os.getenv("GROUP_ONLY") else "pending_request", request_recipient_id="bob")
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=4198,
                                               lifespan="off", log_level="error"))
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(.05)
            self.assertTrue(server.started)
            import asyncio
            if hasattr(asyncio, "WindowsProactorEventLoopPolicy"):
                asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
            users = {u.pk:json.dumps(u.to_self_dict()) for u in people}
            with sync_playwright() as p:
                def launch(): return p.chromium.launch(channel="chrome", args=["--disable-background-timer-throttling","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows","--use-fake-device-for-media-stream",
                    "--use-fake-ui-for-media-stream","--auto-select-desktop-capture-source=Entire screen","--autoplay-policy=no-user-gesture-required"])
                browsers=[]
                pages = []
                tokens = {}
                for u in people:
                    if relay or not browsers:
                        browsers.append(launch())
                    page = browsers[-1].new_page()
                    page.add_init_script('''const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
                      navigator.mediaDevices.getUserMedia = async opts => {
                        try { return await original(opts); } catch(e){console.error('Media error', e.name); throw e;}
                      };''')
                    page.on('console',lambda m: print(m.text) if m.text.startswith(('Media error','Connection failed')) else None)
                    page.add_init_script('''window.peers = new Set();
                        window.RTCPeerConnection = class extends RTCPeerConnection {
                          constructor(config) {
                            super(RELAY_ONLY ? {...config,iceTransportPolicy:'relay'} : config);
                            window.peers.add(this);
                            this.events=[];
                            this.addEventListener('icecandidateerror',e=>this.events.push(e.errorCode));
                            this.addEventListener('connectionstatechange',()=>this.events.push(this.connectionState));
                          }
                          close() { window.peers.delete(this); super.close(); }
                        };
                        window.receiving = async count => {
                          if (window.peers.size !== count) return false;
                          for (const pc of window.peers) {
                            const stats = [...(await pc.getStats()).values()];
                            if (!stats.some(s => s.type === 'inbound-rtp' && s.kind === 'audio' && s.bytesReceived > 0))
                              return false;
                          }
                          return true;
                        };'''.replace('RELAY_ONLY',json.dumps(relay)))
                    page.set_default_timeout(22000)
                    page.on("pageerror", lambda e: print("JS error", str(e)[:160]))
                    page.on("response", lambda r: print("HTTP", r.status, r.url.split("?")[0]) if r.status>=400 and "/api/" in r.url else None)
                    response = page.request.post("http://127.0.0.1:4198/api/auth/login",
                                                 data={"identifier":u.pk, "password":key})
                    self.assertEqual(response.status,200)
                    tokens[page] = response.json()["accessToken"]
                    session = {"chitchat_current_user":users[u.pk]}
                    page.add_init_script("Object.assign(localStorage,"+json.dumps(session)+")")
                    page.goto("http://127.0.0.1:4198/messages")
                    pages.append(page)
                a,b,c = pages[:3]
                a.wait_for_timeout(900)
                print("UI", a.locator("body").inner_text()[:240].encode("ascii","replace"))
                if not os.getenv('GROUP_ONLY'):
                    box = a.get_by_placeholder("Message...", exact=True)
                    box.fill("hello from alice")
                    box.press("Enter")
                    for page in (a,b):
                        page.get_by_text("hello from alice", exact=True).last.wait_for()
                    self.assertFalse(a.evaluate("Boolean(localStorage.chitchat_access_token || localStorage.chitchat_refresh_token)"))
                    print("Delivered and cookie session restored")
                    b.get_by_text("Accept", exact=True).first.click()
                    b.get_by_text("Accept", exact=True).first.wait_for(state="hidden")
                    box.fill("after acceptance")
                    box.press("Enter")
                    b.get_by_text("after acceptance", exact=True).last.wait_for()
                    for page, target in [(a,"bob"),(b,"alice")]:
                        status = page.evaluate("""async ([user, token]) => (await fetch('/api/users/'+user+'/follow',
                            {method:'POST',headers:{Authorization:'Bearer '+token}})).status""",[target,tokens[page]])
                        self.assertEqual(status, 200)
                        if target == "bob":
                            b.get_by_title("Notifications", exact=True).first.click()
                            b.get_by_text("Confirm", exact=True).first.click()
                            b.get_by_text("Confirmed", exact=True).first.wait_for()
                            b.get_by_label("Close notifications").click()
                            print("Private request confirmed")
                    a.get_by_title("Voice Note", exact=True).click()
                    a.wait_for_timeout(800)
                    a.get_by_title("Stop and send voice note").click()
                    b.wait_for_function("Array.from(document.querySelectorAll('audio[controls]')).some(a => a.readyState > 0)")
                    print("Voice note received")
                    for kind in ("Voice", "Video"):
                        a.get_by_title(kind+" Call", exact=True).click()
                        b.get_by_text("Accept", exact=True).first.wait_for()
                        self.assertFalse(a.get_by_text("Accept", exact=True).first.is_visible())
                        b.get_by_text("Accept", exact=True).first.click()
                        for page in (a,b):
                            page.wait_for_function("() => window.receiving(1)")
                            page.wait_for_function("Array.from(document.querySelectorAll('audio')).some(a => a.srcObject && a.currentTime > .2)")
                            if kind == "Video":
                                page.wait_for_function("Array.from(document.querySelectorAll('video')).filter(v => v.srcObject && v.videoWidth > 0).length >= 2")
                        print(kind, "media received")
                        a.get_by_label("End call").click()
                        b.get_by_label("End call").wait_for(state="hidden")
                    a.get_by_title("Voice Call", exact=True).click()
                    b.get_by_text("Decline", exact=True).first.click()
                    a.get_by_label("End call").wait_for(state="hidden")
                    print("Decline cleared caller")
                    b.evaluate("() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('denied')); }")
                    a.get_by_title("Voice Call", exact=True).click()
                    b.get_by_text("Accept", exact=True).first.click()
                    a.get_by_label("End call").wait_for(state="hidden")
                    b.get_by_label("End call").wait_for(state="hidden")
                    print("Microphone denial cleared both screens")
                    b.goto("http://127.0.0.1:4198/messages")
                    b.wait_for_timeout(2000)
                base='http://127.0.0.1:4198'
                import io
                if os.getenv('TEST_DISCOVERY'):
                    for page in (a,c):
                        page.context.grant_permissions(['geolocation','camera','microphone'])
                        page.context.set_geolocation({'latitude':40.71,'longitude':-74.01})
                        page.get_by_title('Search',exact=True).first.click()
                        page.get_by_label('Scan QR Code',exact=True).first.click()
                    with a.expect_response(lambda r:r.url.endswith('/qr-follow')) as connection:
                        a.locator('button:has(img[alt=charlie])').last.click()
                    self.assertTrue(connection.value.json()['isFollowing'])
                    import qrcode,base64
                    png=io.BytesIO()
                    qrcode.make(base+'/eve').save(png,format='PNG')
                    c.evaluate('''async data=>{
                      const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
                      const canvas=document.createElement('canvas');
                      canvas.width=img.width;canvas.height=img.height;
                      setInterval(()=>canvas.getContext('2d').drawImage(img,0,0),100);
                      navigator.mediaDevices.getUserMedia=async()=>canvas.captureStream(10);
                    }''',base64.b64encode(png.getvalue()).decode())
                    with c.expect_response(lambda r:r.url.endswith('/qr-follow')) as scan:
                        c.get_by_text('Scan QR',exact=True).first.click()
                    self.assertTrue(scan.value.json()['isFollowing'])
                    print('Nearby discovery and camera QR passed')
                    a.goto(base+'/messages')
                if os.getenv('TEST_LOCAL_LOAD'):
                    import requests
                    from concurrent.futures import ThreadPoolExecutor
                    def check(i):
                        start=time.monotonic()
                        endpoint=['conversations','social/clips','files','notifications'][i%4]
                        res=requests.get(base+'/api/'+endpoint,headers={'Authorization':'Bearer '+tokens[pages[i%6]]},timeout=25)
                        return res.status_code,time.monotonic()-start
                    with ThreadPoolExecutor(12) as pool:
                        results=list(pool.map(check,range(240)))
                    print('Local load 240 requests, p95',round(sorted(t for _,t in results)[227],3),set(code for code,_ in results))
                    self.assertTrue(all(code==200 for code,_ in results))
                response = a.request.post('http://127.0.0.1:4198/api/conversations',
                    headers={'Authorization':'Bearer '+tokens[a]},
                    data={'name':'Team Room','type':'group','participants':['bob','charlie','dee','eve','frank']})
                self.assertEqual(response.status, 201)
                for kind in ([] if os.getenv('SKIP_GROUP') else ('Voice','Video')):
                    a.get_by_text('Team Room', exact=True).first.click()
                    a.get_by_title(kind+' Call',exact=True).click()
                    for page in pages[1:]:
                        with page.expect_response(lambda r:'/api/calls/' in r.url and r.request.method=='PUT') as answer:
                            page.get_by_text('Decline',exact=True).locator('..').get_by_text('Accept',exact=True).click()
                        self.assertEqual(answer.value.status,200)
                        page.get_by_text('Leave call',exact=True).wait_for()
                        if relay: page.wait_for_timeout(1800)
                    print('Waiting for',kind,'on six accounts')
                    for page in pages:
                        page.bring_to_front()
                        page.wait_for_function("() => window.peers.size===5 && [...window.peers].every(p=>p.connectionState==='connected')")
                        for attempt in range(50):
                            if page.evaluate("() => window.receiving(5)"):
                                break
                            page.wait_for_timeout(100)
                        else:
                            self.fail('No inbound audio on one or more group connections')
                        page.wait_for_function('''[...document.querySelectorAll('section audio')].filter(
                            a => a.srcObject && a.currentTime > .2 && !a.muted).length === 5''')
                        if kind == 'Video':
                            page.wait_for_function('''[...document.querySelectorAll('section video')].filter(
                                v => v.srcObject && v.videoWidth > 0).length === 6''')
                    a.bring_to_front()
                    a.get_by_role('button',name='Mute',exact=True).click()
                    a.get_by_role('button',name='Unmute',exact=True).click()
                    if kind == 'Voice':
                        a.get_by_text('Start camera',exact=True).click()
                        a.get_by_text('Stop camera',exact=True).wait_for()
                        for peer in pages[1:]:
                            peer.bring_to_front()
                            try:
                                peer.wait_for_function("Array.from(document.querySelectorAll('section video')).some(v=>v.videoWidth>0)")
                            except Exception:
                                print(peer.evaluate('''async()=>Promise.all([...window.peers].map(async p=>[p.events,p.iceConnectionState,p.signalingState,p.localDescription?.sdp.includes('typ relay'),p.remoteDescription?.sdp.includes('typ relay'),
                                  [...(await p.getStats()).values()].filter(t=>t.type==='inbound-rtp').map(s=>[s.kind,s.framesDecoded,s.bytesReceived])]))'''))
                                raise
                    a.get_by_text('Stop camera',exact=True).click()
                    for peer in pages[1:]:
                        peer.wait_for_function("document.querySelectorAll('section video').length === "+('5' if kind=='Video' else '0'))
                    print('Camera switching passed')
                    a.bring_to_front()
                    a.get_by_text('Share screen',exact=True).click()
                    a.get_by_text('Stop sharing',exact=True).wait_for()
                    for peer in pages[1:]:
                        peer.bring_to_front()
                        peer.wait_for_function("Array.from(document.querySelectorAll('section video')).filter(v=>v.videoWidth>0).length === "+('6' if kind=='Video' else '1'))
                    a.get_by_text('Stop sharing',exact=True).click()
                    for leaving in [*pages[3:],a]:
                        leaving.get_by_text('Leave call',exact=True).click()
                    for page in (b,c):
                        page.wait_for_function('''[...document.querySelectorAll('section audio')].filter(
                            a => a.srcObject && a.currentTime > .2).length === 1''')
                    c.get_by_text('Leave call',exact=True).click()
                    b.get_by_text('Leave call',exact=True).wait_for(state='hidden')
                    print('Six-way',kind,'media and independent departure passed')
                a.goto('http://127.0.0.1:4198/drive')
                import io, zipfile
                payload = b'compress this file' * 2000
                a.get_by_label('Upload compression').select_option('zip')
                with a.expect_response(lambda r: r.url.endswith('/files/upload')) as upload:
                    a.locator('input[type=file][multiple]').first.set_input_files({
                        'name':'sample.txt','mimeType':'text/plain','buffer':payload})
                item = upload.value.json()['file']
                self.assertLess(item['size'], len(payload))
                base = 'http://127.0.0.1:4198'
                self.assertEqual(b.request.get(base+'/uploads/'+item['filename']).status,404)
                self.assertEqual(a.request.get(base+item['url']).status,200)
                a.get_by_label('Share sample.txt.zip').click()
                a.get_by_text('Create link',exact=True).click()
                link = a.get_by_label('Download link').input_value()
                archive = b.request.get(link)
                self.assertEqual(archive.status,200)
                self.assertEqual(zipfile.ZipFile(io.BytesIO(archive.body())).read('sample.txt'),payload)
                a.get_by_text('Revoke link',exact=True).click()
                a.get_by_text('Link revoked',exact=True).wait_for()
                self.assertEqual(b.request.get(link).status,404)
                a.get_by_role('dialog',name='Expiring link').get_by_text('Close',exact=True).click()
                print('Compressed Drive upload, private storage, share and revoke passed')
                from PIL import Image
                bitmap = io.BytesIO()
                Image.new('RGB',(240,160),'purple').save(bitmap,'BMP')
                a.get_by_label('Upload compression').select_option('image')
                with a.expect_response(lambda r: r.url.endswith('/files/upload')) as image_upload:
                    a.locator('input[type=file][multiple]').first.set_input_files({
                        'name':'photo.bmp','mimeType':'image/bmp','buffer':bitmap.getvalue()})
                optimized = image_upload.value.json()['file']
                self.assertLess(optimized['size'],bitmap.tell())
                self.assertEqual(optimized['mimeType'],'image/webp')
                self.assertEqual(Image.open(io.BytesIO(a.request.get(base+optimized['url']).body())).size,(240,160))
                a.get_by_text('Audio', exact=True).first.click()
                a.get_by_title('Workspaces', exact=True).first.click()
                def submit(label, endpoint):
                    with a.expect_response(lambda r: r.url.endswith('/productivity/' + endpoint)) as result:
                        a.get_by_placeholder(label).first.locator('xpath=ancestor::form').locator('button[type=submit]').click()
                    self.assertEqual(result.value.status, 200)
                    return result.value.json()
                a.get_by_placeholder('Add new task').fill('TaskOne')
                a.locator('form select').last.select_option(value='bob')
                task = submit('Add new task', 'tasks')['task']
                self.assertEqual((task['assigneeId'],task['assigneeName'],task['dueDate']),('bob','bob',''))
                a.get_by_text('Calendar', exact=True).click()
                a.get_by_placeholder('Weekly Catch').fill('MeetingOne')
                submit('Weekly Catch','events')
                a.get_by_text('15:00', exact=False).first.wait_for()
                a.get_by_text('Automations', exact=True).click()
                a.get_by_placeholder('Rule Name').fill('Test rule')
                a.get_by_placeholder('Trigger Keyword').fill('KeywordOne')
                self.assertEqual(submit('Rule Name','workflows')['workflow']['triggerKeyword'],'KeywordOne')
                a.get_by_text('Shared Notes', exact=True).click()
                a.get_by_placeholder('Workspace Name').fill('Team')
                a.get_by_placeholder('Note Title').fill('NoteOne')
                a.get_by_placeholder('Write shared').fill('NoteBody')
                a.get_by_text('Save Note',exact=True).click()
                a.get_by_text('Team • Edited',exact=False).wait_for()
                a.once('dialog',lambda d:d.accept())
                with a.expect_response(lambda r: r.url.endswith('/productivity/notes')) as shared:
                    a.get_by_label('Share editing access').select_option(value='bob')
                self.assertEqual(shared.value.json()['note']['sharedWith'], ['bob'])
                b.get_by_title('Workspaces', exact=True).first.click()
                b.get_by_text('Shared Notes', exact=True).click()
                b.get_by_text('NoteOne',exact=True).first.click()
                a.get_by_placeholder('Write shared').fill('Team update')
                a.get_by_text('Saved',exact=True).first.wait_for()
                b.wait_for_function("Array.from(document.querySelectorAll('textarea')).some(e => e.value === 'Team update')")
                a.once('dialog',lambda d:d.accept())
                a.get_by_text('Delete note',exact=True).click()
                a.get_by_text('No documents yet',exact=False).wait_for()
                print('Drive, task assignment, calendar, rules and notes passed')
                for browser in browsers: browser.close()
        finally:
            server.should_exit = True
            thread.join(5)
