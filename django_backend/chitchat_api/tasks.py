import os
import sys
from datetime import datetime

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'chitchat_backend.settings')
import django
from django.apps import apps
if not apps.ready:
    django.setup()

from celery import Celery
from django.core.mail import send_mail
from django.conf import settings

app = Celery('chitchat')
app.config_from_object('django.conf:settings', namespace='CELERY')
app.autodiscover_tasks()


@app.task(name='tasks.dispatch_email_otp')
def dispatch_email_otp(email: str, code: str, purpose: str, magic_token: str = '', username: str = '', details: dict = None):
    """
    Sends email notifications using Supabase-standard ChitChat templates:
    1. 'Verify your email' with 6-digit verification code token for sign-in/sign-up.
    2. 'Reset your password' with Confirmation URL button for password recovery.
    """
    uname = username or email.split('@')[0]
    base_url = os.getenv('FRONTEND_URL', getattr(settings, 'FRONTEND_URL', 'http://127.0.0.1:5173'))
    
    if purpose in ['recovery', 'reset', 'password_reset', 'reset_password']:
        subject = "Reset your password — ChitChat"
        confirmation_url = f"{base_url}/?magic_token={magic_token}&purpose=recovery" if magic_token else f"{base_url}/?code={code}&purpose=recovery"
        plain_message = f"""ChitChat.
BY BIASLOOP

Reset your password

We received a request to reset your ChitChat account password.
Your verification code is {code}. It expires in 10 minutes.

Or click the link below to securely create a new password:

{confirmation_url}

If you didn't request a password reset, you can safely ignore this email.
Your existing password will remain unchanged.

Secure conversations. Meaningful connections.
© 2026 BiasLoop. All rights reserved."""

        html_message = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Reset your password</title>
</head>
<body style="margin:0;padding:0;">
<div style="background:#f4f5f7;padding:40px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:auto;background:#ffffff;border-radius:16px;padding:40px 32px;border:1px solid #e8e8e8;">

    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="font-size:28px;font-weight:800;letter-spacing:-1px;color:#171717;margin:0;">
        ChitChat<span style="color:#635bff;">.</span>
      </h1>
      <p style="font-size:11px;letter-spacing:3px;color:#888;margin-top:8px;">
        BY BIASLOOP
      </p>
    </div>

    <h2 style="font-size:23px;color:#171717;text-align:center;margin-bottom:12px;">
      Reset your password
    </h2>

    <p style="font-size:14px;line-height:1.7;color:#666;text-align:center;">
      Your verification code is <strong>{code}</strong>. It expires in 10 minutes.
      Click the button below to securely create a new password.
    </p>

    <div style="text-align:center;margin:32px 0;">
      <a href="{confirmation_url}"
         style="display:inline-block;background:#635bff;color:#ffffff;text-decoration:none;padding:15px 32px;border-radius:9px;font-size:14px;font-weight:700;">
        Reset Password →
      </a>
    </div>

    <p style="font-size:12px;color:#888;text-align:center;line-height:1.7;">
      If you didn't request a password reset, you can safely ignore this email.
      Your existing password will remain unchanged.
    </p>

    <div style="border-top:1px solid #eeeeee;margin-top:32px;padding-top:22px;text-align:center;">
      <p style="font-size:11px;color:#999;margin:0;">
        Secure conversations. Meaningful connections.
      </p>
      <p style="font-size:11px;color:#aaa;margin-top:10px;">
        © 2026 BiasLoop. All rights reserved.
      </p>
    </div>

  </div>
</div>
</body>
</html>"""

    else:
        # Verify your email template (signup / login / verification)
        subject = "Verify your email — ChitChat"
        plain_message = f"""ChitChat.
BY BIASLOOP

Verify your email

Enter the following verification code to securely access your ChitChat account:

{code}

This code is valid for 10 minutes. Never share it with anyone.
If you didn't request this code, ignore this email.

Secure conversations. Meaningful connections.
© 2026 BiasLoop"""

        html_message = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Verify your email</title>
</head>
<body style="margin:0;padding:0;">
<div style="background:#f4f5f7;padding:40px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:auto;background:#fff;border:1px solid #eee;border-radius:16px;padding:40px 32px;">

    <div style="text-align:center;">
      <h1 style="font-size:28px;color:#171717;">
        ChitChat<span style="color:#635bff;">.</span>
      </h1>
      <p style="font-size:11px;letter-spacing:3px;color:#888;">BY BIASLOOP</p>
    </div>

    <h2 style="text-align:center;color:#171717;">Verify your email</h2>

    <p style="text-align:center;color:#666;font-size:14px;line-height:1.7;">
      Enter the following verification code to securely access your ChitChat account.
    </p>

    <div style="background:#f5f5ff;border:1px solid #e5e5ff;border-radius:12px;padding:22px;text-align:center;margin:28px 0;">
      <span style="font-size:32px;font-weight:800;letter-spacing:9px;color:#635bff;">
        {code}
      </span>
    </div>

    <p style="text-align:center;font-size:12px;color:#888;line-height:1.6;">
      This code is valid for 10 minutes. Never share it with anyone.
      If you didn't request this code, ignore this email.
    </p>

    <div style="border-top:1px solid #eee;margin-top:30px;padding-top:20px;text-align:center;">
      <p style="font-size:11px;color:#999;">
        Secure conversations. Meaningful connections.
      </p>
      <p style="font-size:11px;color:#aaa;">© 2026 BiasLoop</p>
    </div>

  </div>
</div>
</body>
</html>"""

    if settings.EMAIL_BACKEND == 'django.core.mail.backends.smtp.EmailBackend' and (
        not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD
    ):
        from django.core.exceptions import ImproperlyConfigured
        raise ImproperlyConfigured('Gmail sender or app password missing')
    if send_mail(subject, plain_message, settings.DEFAULT_FROM_EMAIL, [email],
                 html_message=html_message, fail_silently=False) != 1:
        raise RuntimeError('Mail backend did not accept the OTP')
    return {'status': 'sent'}


@app.task(name='tasks.dispatch_login_alert_email')
def dispatch_login_alert_email(
    email: str,
    username: str,
    event_type: str,
    method: str,
    ip: str,
    location: str,
    lat=None,
    lon=None,
    map_url: str = '',
    google_maps_url: str = '',
    device: str = '',
    timestamp: str = '',
):
    """
    Sends a ChitChat branded security alert email whenever someone logs in or
    attempts to log in, including exact IP address, location, device, and a map link.
    """
    is_attempt = event_type == 'login_attempt'
    subject = (
        "Security Alert: Sign-in attempt on your ChitChat account"
        if is_attempt
        else "Security Alert: New sign-in to your ChitChat account"
    )
    heading = "Sign-in attempt detected" if is_attempt else "New sign-in to your account"
    accent = "#e11d48" if is_attempt else "#635bff"
    intro = (
        f"Someone tried to sign in to your ChitChat account (@{username}) using {method}."
        if is_attempt
        else f"Your ChitChat account (@{username}) was just signed into using {method}."
    )
    coords_line = f"Coordinates: {lat}, {lon}" if (lat is not None and lon is not None) else ""
    primary_map_url = google_maps_url or map_url

    plain_message = (
        f"ChitChat Security Alert\n\n"
        f"{heading}\n"
        f"{intro}\n\n"
        f"Exact IP Address: {ip}\n"
        f"Location: {location}\n"
        f"{coords_line}\n"
        f"Device: {device}\n"
        f"Time: {timestamp}\n"
        f"{('View on Map: ' + primary_map_url) if primary_map_url else ''}\n\n"
        f"If this wasn't you, change your password and revoke active sessions immediately."
    )

    map_button_html = (
        f"""
        <div style="text-align:center;margin:24px 0;">
          <a href="{primary_map_url}"
             style="display:inline-block;background:{accent};color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:9px;font-size:14px;font-weight:700;">
            View Exact Location on Map &rarr;
          </a>
          {f'<p style="margin-top:10px;font-size:11px;color:#888;"><a href="{map_url}" style="color:#635bff;text-decoration:none;">Open in OpenStreetMap</a> &bull; {lat}, {lon}</p>' if (map_url and lat is not None and lon is not None) else ''}
        </div>
        """
        if primary_map_url
        else ""
    )

    html_message = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>{subject}</title>
</head>
<body style="margin:0;padding:0;">
<div style="background:#f4f5f7;padding:40px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:auto;background:#ffffff;border-radius:16px;padding:40px 32px;border:1px solid #e8e8e8;">

    <div style="text-align:center;margin-bottom:24px;">
      <h1 style="font-size:28px;font-weight:800;letter-spacing:-1px;color:#171717;margin:0;">
        ChitChat<span style="color:#635bff;">.</span>
      </h1>
      <p style="font-size:11px;letter-spacing:3px;color:#888;margin-top:6px;">BY BIASLOOP</p>
    </div>

    <h2 style="font-size:22px;color:{accent};text-align:center;margin-bottom:10px;">
      {heading}
    </h2>

    <p style="font-size:14px;line-height:1.7;color:#555;text-align:center;">
      {intro}
    </p>

    <div style="background:#f8f9fc;border:1px solid #e5e7eb;border-radius:12px;padding:18px 20px;margin:24px 0;font-size:13px;color:#222;line-height:1.8;">
      <div><strong>Exact IP Address:</strong> <span style="font-family:monospace;color:{accent};">{ip}</span></div>
      <div><strong>Location:</strong> {location}</div>
      {f'<div><strong>Coordinates:</strong> {lat}, {lon}</div>' if (lat is not None and lon is not None) else ''}
      <div><strong>Method:</strong> {method}</div>
      <div><strong>Device:</strong> {device or 'Web Browser'}</div>
      <div><strong>Time (UTC):</strong> {timestamp}</div>
    </div>

    {map_button_html}

    <p style="font-size:12px;color:#888;text-align:center;line-height:1.7;">
      If this was you, no action is needed. If you do not recognize this activity,
      please reset your password and revoke active sessions in ChitChat Security Settings.
    </p>

    <div style="border-top:1px solid #eeeeee;margin-top:28px;padding-top:18px;text-align:center;">
      <p style="font-size:11px;color:#999;margin:0;">Secure conversations. Meaningful connections.</p>
      <p style="font-size:11px;color:#aaa;margin-top:8px;">&copy; 2026 BiasLoop</p>
    </div>

  </div>
</div>
</body>
</html>"""

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'ChitChat Security <noreply@chitchat.biasloop.internal>')
    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=from_email,
            recipient_list=[email],
            html_message=html_message,
            fail_silently=False,
        )
        print(f"[CELERY WORKER] Security alert email dispatched to {email} ({event_type} from {ip} / {location})")
    except Exception as e:
        print(f"[CELERY WORKER] Security alert email fallback for {email} ({e}):\n{plain_message}")

    return {'email': email, 'event_type': event_type, 'ip': ip, 'location': location, 'status': 'sent'}


@app.task(name='tasks.async_clamav_scan')
def async_clamav_scan(file_path: str):
    """
    Asynchronously scans uploaded file using ClamAV container via INSTREAM protocol.
    """
    import socket, struct
    host = os.getenv('CLAMAV_HOST', 'localhost')
    port = int(os.getenv('CLAMAV_PORT', 3310))
    clean = True
    try:
        if os.path.exists(file_path):
            with open(file_path, 'rb') as f:
                data = f.read()
            s = socket.socket()
            s.settimeout(5.0)
            s.connect((host, port))
            s.sendall(b'zINSTREAM\0')
            chunk_size = 2048
            for i in range(0, len(data), chunk_size):
                chunk = data[i:i+chunk_size]
                s.sendall(struct.pack('>I', len(chunk)) + chunk)
            s.sendall(struct.pack('>I', 0))
            resp = s.recv(1024)
            s.close()
            clean = b'OK' in resp
            if not clean:
                print(f"[CELERY WORKER] ClamAV MALWARE DETECTED in {file_path}: {resp}")
                try:
                    os.remove(file_path)
                except Exception:
                    pass
                try:
                    from .models import CloudFile
                    from .sio import emit_event_sync
                    fname = os.path.basename(file_path)
                    infected_records = list(CloudFile.objects.filter(filename=fname))
                    affected_users = {str(cf.uploaded_by) for cf in infected_records if cf.uploaded_by}
                    CloudFile.objects.filter(filename=fname).delete()
                    for uid in affected_users:
                        emit_event_sync('files:updated', {}, room=f"user:{uid}")
                except Exception:
                    pass
            else:
                print(f"[CELERY WORKER] ClamAV malware scan completed clean for {file_path}")
    except Exception as e:
        print(f"[CELERY WORKER] ClamAV scan check warning ({e}) for {file_path}")
    return {'file': file_path, 'clean': clean}


@app.task(name='tasks.async_opensearch_index')
def async_opensearch_index(index_name: str, doc_id: str, body: dict):
    """
    Asynchronously indexes message or post in OpenSearch container.
    """
    import requests
    host = os.getenv('OPENSEARCH_HOST', 'localhost')
    port = int(os.getenv('OPENSEARCH_PORT', 9200))
    url = f"http://{host}:{port}/{index_name}/_doc/{doc_id}"
    try:
        resp = requests.put(url, json=body, timeout=3.0)
        print(f"[CELERY WORKER] OpenSearch indexing completed for {index_name}/{doc_id}: HTTP {resp.status_code}")
        return {'index': index_name, 'id': doc_id, 'indexed': resp.status_code in [200, 201]}
    except Exception as e:
        print(f"[CELERY WORKER] OpenSearch indexing failed for {index_name}/{doc_id}: {e}")
        return {'index': index_name, 'id': doc_id, 'indexed': False, 'error': str(e)}


@app.task(name='tasks.relay_transactional_outbox')
def relay_transactional_outbox():
    """
    Periodic task: reads unprocessed records from TransactionalOutbox in PostgreSQL
    and publishes them to Kafka topic 'chitchat-social-events'.
    """
    import asyncio
    import json
    from django.db import transaction
    from django.utils import timezone
    from .models import OutboxStatus, TransactionalOutbox
    from aiokafka import AIOKafkaProducer

    from django.core.cache import cache
    cache.set('outbox:worker:last_run', timezone.now().isoformat(), 60)
    bootstrap_servers = os.getenv('KAFKA_BOOTSTRAP_SERVERS') or os.getenv('KAFKA_BROKERS', 'localhost:9094')

    with transaction.atomic():
        pending = list(
            TransactionalOutbox.objects.select_for_update(skip_locked=True)
            .filter(processed=False, status=OutboxStatus.PENDING)
            .order_by('created_at')[:50]
        )
        if not pending:
            return {'relayed': 0}

        sent_ids = []

        async def _send_batch():
            producer = AIOKafkaProducer(bootstrap_servers=bootstrap_servers)
            try:
                await producer.start()
                for item in pending:
                    topic = item.topic or 'chitchat-social-events'
                    key = (item.key or '').encode('utf-8')
                    val = json.dumps(item.payload).encode('utf-8')
                    await producer.send_and_wait(topic, val, key=key)
                    sent_ids.append(item.id)
            finally:
                await producer.stop()

        result = {}
        try:
            asyncio.run(_send_batch())
        except Exception as exc:
            result['error'] = str(exc)
            print(f"[CELERY BEAT] Warning during Kafka outbox relay: {exc}")

        # QuerySet.update bypasses save(). Persist every acknowledged event,
        # including those sent before a later message failed.
        if sent_ids:
            TransactionalOutbox.objects.filter(id__in=sent_ids).update(
                status=OutboxStatus.PROCESSED, processed=True, processed_at=timezone.now()
            )
        return {**result, 'relayed': len(sent_ids)}


@app.task(name='tasks.expire_presence')
def expire_presence():
    import time
    from datetime import timedelta
    import redis
    from .models import ChitChatUser
    from django.utils import timezone
    client = redis.Redis.from_url(settings.CHAT_REDIS_URL, decode_responses=True, socket_timeout=2)
    now = int(time.time())
    for uid in client.zrangebyscore('presence:expiry', '-inf', now, start=0, num=500):
        # Claim only the exact expired member. A concurrent heartbeat renews its score.
        claimed = client.eval("""
            local score = redis.call('ZSCORE', KEYS[1], ARGV[1])
            if score and tonumber(score) <= tonumber(ARGV[2]) then
                return redis.call('ZREM', KEYS[1], ARGV[1])
            end
            return 0
        """, 1, 'presence:expiry', uid, now)
        if claimed:
            ChitChatUser.objects.filter(pk=uid, presence='online',
                last_seen__lt=timezone.now()-timedelta(seconds=90)).update(
                    presence='offline', last_seen=timezone.now())


@app.task(name='tasks.expire_shares_and_calls')
def expire_shares_and_calls():
    from datetime import timedelta
    from django.db import transaction
    from django.utils import timezone
    from .models import CloudFile, CallSession
    from .sio import emit_event_sync

    now = timezone.now()
    CloudFile.objects.filter(share_expires__lte=now).update(share_token=None, share_expires=None)
    # A room with no remaining browser cannot send a final heartbeat.
    with transaction.atomic():
        sessions = CallSession.objects.select_for_update(skip_locked=True).filter(
            ended_at=None, started_at__lt=now-timedelta(seconds=60),
            status__in=['active','ringing'], participants__contains=[{'callState':'joined'}])
        for call in sessions:
            if any(p['callState'] == 'joined' and now.timestamp() - p.get('seen',0) < 60
                   for p in call.participants):
                continue
            call.ended_at = now
            call.duration = int((now-call.started_at).total_seconds())
            call.status = 'missed' if call.status == 'ringing' else 'ended'
            call.save()
            emit_event_sync('call:ended', call.to_dict(), room=[f"user:{p['id']}" for p in call.participants])
