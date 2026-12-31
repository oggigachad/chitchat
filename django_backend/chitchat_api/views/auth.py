import os
import logging
from django.core.validators import validate_email
from django.core.exceptions import ValidationError
import uuid
import secrets
import bcrypt
import jwt
import requests
from datetime import timedelta
from django.utils import timezone
from django.core.cache import cache
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import ChitChatUser, UserSession, JWTAuthRecord, OTPVerification, AuditLog
from ..tasks import dispatch_email_otp
from ..infra import otp_generated_counter
from .common import (
    JWT_SECRET, REFRESH_SECRET, generate_key_bundle,
    get_authenticated_user, require_auth, record_audit,
    generate_username_suggestions, notify_login_event, extract_client_ip
)


def _cookie_name(uid):
    import hashlib
    return 'chat_refresh_' + hashlib.sha256(str(uid).encode()).hexdigest()[:24]


def _session_response(request, user, session, access, refresh):
    from django.conf import settings
    response = Response({'user': user.to_self_dict(), 'session': session.to_dict(),
                         'accessToken': access})
    response['Cache-Control'] = 'no-store'
    response.set_cookie(_cookie_name(user.pk), refresh, max_age=30*86400,
                        secure=not settings.DEBUG or request.is_secure(), httponly=True,
                        samesite='Strict', path='/api/auth/')
    return response


def _browser_request(request):
    # A custom header requires CORS preflight. Only same-origin browser calls may use cookies.
    return (request.headers.get('X-ChitChat-Session') == '1' and
            request.headers.get('Sec-Fetch-Site', 'same-origin') == 'same-origin')


@api_view(['POST'])
def end_browser_session(request):
    if not _browser_request(request):
        return Response(status=403)
    name = _cookie_name(request.data.get('userId'))
    token = request.COOKIES.get(name)
    if token:
        JWTAuthRecord.objects.filter(refresh_token=token).update(is_revoked=True)
        UserSession.objects.filter(refresh_token=token).delete()
    response = Response({'success': True})
    response.delete_cookie(name, path='/api/auth/', samesite='Strict')
    return response


def _rate_limit_exceeded(scope: str, key: str, max_hits: int, window_sec: int) -> bool:
    cache_key = f"rl:{scope}:{key}"
    try:
        if cache.add(cache_key, 1, timeout=window_sec):
            return False
        try:
            hits = cache.incr(cache_key)
        except ValueError:
            cache.set(cache_key, 1, timeout=window_sec)
            hits = 1
        return hits > max_hits
    except Exception:
        return False

@api_view(['POST'])
def request_otp(request):
    data = request.data
    raw_contact = (data.get('identifier') or data.get('email') or '').strip()
    if not raw_contact:
        return Response({'error': 'Please enter your mobile number, username, or email.'}, status=400)

    client_ip = extract_client_ip(request)
    clean = raw_contact.lower()
    if _rate_limit_exceeded('otp_req_ip', client_ip, 8, 300) or _rate_limit_exceeded('otp_req_id', clean, 4, 300):
        return Response({'error': 'Too many verification requests. Please wait a few minutes.'}, status=429)

    purpose = data.get('purpose', 'login')
    uname = (data.get('username') or '').strip()

    existing_user = None
    if purpose == 'signup':
        # Strict pre-validation for sign-up username: DO NOT send email if taken or invalid
        if not uname:
            return Response({'error': 'Please provide a username for your account.'}, status=400)
        if len(uname) < 3 or len(uname) > 30:
            return Response({
                'error': 'Username must be between 3 and 30 characters.',
                'suggestions': generate_username_suggestions(uname),
            }, status=400)
        import re
        if not re.match(r'^[a-zA-Z0-9._]+$', uname):
            return Response({
                'error': 'Username can only contain letters, numbers, periods, and underscores.',
                'suggestions': generate_username_suggestions(uname),
            }, status=400)
        if ChitChatUser.objects.filter(username__iexact=uname).exists():
            suggestions = generate_username_suggestions(uname)
            return Response({
                'error': f"The username '{uname}' is already taken. Try one of the suggested usernames below.",
                'suggestions': suggestions,
            }, status=400)
        if ChitChatUser.objects.filter(email__iexact=clean).exists():
            return Response({'error': 'An account with this email already exists. Please sign in.'}, status=400)
    elif purpose == 'login':
        existing_user = ChitChatUser.objects.filter(email__iexact=clean).first() or \
                        ChitChatUser.objects.filter(username__iexact=clean).first() or \
                        ChitChatUser.objects.filter(mobile__iexact=clean).first()
        if not existing_user:
            return Response({'error': 'Account not found. Please create an account first.'}, status=404)
        uname = existing_user.username
        notify_login_event(existing_user, 'login_attempt', 'Verification Code (Passwordless)', request)
    else:
        existing_user = ChitChatUser.objects.filter(email__iexact=clean).first() or \
                        ChitChatUser.objects.filter(username__iexact=clean).first()
        if existing_user:
            uname = existing_user.username

    target_email = (existing_user.email if (existing_user and existing_user.email and '@' in existing_user.email) else raw_contact)

    try:
        validate_email(target_email)
    except ValidationError:
        return Response({'error': 'A valid email address is required for verification.'}, status=400)

    # Generate real cryptographic 6-digit OTP
    code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = timezone.now() + timedelta(minutes=10)

    raw_pass = data.get('password') or ''
    hashed_pass = bcrypt.hashpw(raw_pass.encode('utf-8'), bcrypt.gensalt(10)).decode('utf-8') if raw_pass else ''
    magic_token = secrets.token_urlsafe(32)
    payload = {
        'contact': raw_contact,
        'email': target_email,
        'purpose': purpose,
        'username': uname or raw_contact.split('@')[0],
        'fullName': data.get('fullName') or uname or 'ChitChat User',
        'password_hash': hashed_pass,
        'birthday': data.get('birthday') or '',
        'magic_token': magic_token
    }

    OTPVerification.objects.update_or_create(
        identifier=clean,
        defaults={
            'code': code,
            'magic_token': magic_token,
            'purpose': purpose,
            'payload': payload,
            'attempts': 0,
            'expires_at': expires_at
        }
    )

    otp_generated_counter.labels(purpose=purpose).inc()

    # Only acknowledge a code once the mail backend accepts it.
    try:
        dispatch_email_otp(target_email, code, purpose, magic_token=magic_token, username=uname)
    except Exception as exc:
        OTPVerification.objects.filter(identifier=clean, magic_token=magic_token).delete()
        logging.getLogger(__name__).error('OTP delivery failed (%s)', type(exc).__name__)
        return Response({'error': 'Could not send the verification email. Please try again later.'}, status=503)

    return Response({
        'success': True,
        'identifier': raw_contact,
        'email': target_email,
        'message': f"A verification code has been dispatched to {target_email}.",
        'expiresAt': expires_at.isoformat(),
        'purpose': purpose
    })


@api_view(['POST'])
def verify_otp(request):
    data = request.data
    raw_contact = (data.get('identifier') or data.get('email') or '').strip().lower()
    otp_code = str(data.get('otpCode') or data.get('code') or '').strip()

    if not raw_contact or not otp_code:
        return Response({'error': 'Contact identifier and verification code are required.'}, status=400)

    if _rate_limit_exceeded('otp_verify_ip', extract_client_ip(request), 15, 300):
        return Response({'error': 'Too many verification attempts. Please try again later.'}, status=429)

    otp_record = OTPVerification.objects.filter(identifier=raw_contact).first()
    if not otp_record:
        return Response({'error': 'No active OTP request found. Please request a new code.'}, status=400)

    if otp_record.attempts >= 5:
        otp_record.delete()
        return Response({'error': 'Too many failed verification attempts. Please request a new code.'}, status=429)

    if timezone.now() > otp_record.expires_at:
        otp_record.delete()
        return Response({'error': 'Verification code has expired. Please request a new code.'}, status=400)

    if not secrets.compare_digest(str(otp_record.code), str(otp_code)):
        otp_record.attempts += 1
        if otp_record.attempts >= 5:
            otp_record.delete()
            return Response({'error': 'Too many failed verification attempts. Please request a new code.'}, status=429)
        otp_record.save(update_fields=['attempts'])
        return Response({'error': f'Invalid verification code. ({5 - otp_record.attempts} attempts remaining)'}, status=400)

    purpose = otp_record.purpose if otp_record else (data.get('purpose') or 'login')
    payload = (otp_record.payload or {}) if otp_record else {}

    user = ChitChatUser.objects.filter(email__iexact=raw_contact).first() or \
           ChitChatUser.objects.filter(username__iexact=raw_contact).first() or \
           ChitChatUser.objects.filter(mobile__iexact=raw_contact).first()

    if purpose == 'signup':
        uname = (payload.get('username') or raw_contact.split('@')[0]).strip()
        fname = (payload.get('fullName') or uname).strip()
        stored_hash = payload.get('password_hash') or ''
        raw_pass = payload.get('password') or ''
        if stored_hash.startswith('$2b$') or stored_hash.startswith('$2a$'):
            p_hash = stored_hash
        elif raw_pass.startswith('$2b$') or raw_pass.startswith('$2a$'):
            p_hash = raw_pass
        else:
            p_hash = bcrypt.hashpw((raw_pass or 'ChitChat2026!').encode('utf-8'), bcrypt.gensalt(10)).decode('utf-8')
        ident_key, signed_pre, fingerprint = generate_key_bundle()

        # Generate unique username if taken
        base_uname = uname
        counter = 1
        while ChitChatUser.objects.filter(username__iexact=uname).exists():
            uname = f"{base_uname}{counter}"
            counter += 1

        user = ChitChatUser.objects.create(
            id=str(uuid.uuid4()),
            username=uname,
            email=raw_contact if '@' in raw_contact else f"{uname}@chitchat.internal",
            mobile=raw_contact if '@' not in raw_contact else '',
            full_name=fname,
            password_hash=p_hash,
            avatar_url='/default_avatar.svg',
            cover_url='',
            bio='',
            presence='online',
            is_verified=True,
            badges=['Member'],
            signal_identity_key=ident_key,
            signal_signed_prekey=signed_pre,
            signal_fingerprint=fingerprint,
            birthday=payload.get('birthday', ''),
            is_onboarded=False
        )
        record_audit(user.id, 'ACCOUNT_CREATED', {'method': 'OTP_SIGNUP'}, request)
    elif not user:
        return Response({'error': 'User not found.'}, status=404)

    # Password Recovery: Update password ONLY when purpose is explicitly 'recovery'
    new_password = data.get('newPassword') or payload.get('newPassword')
    if purpose == 'recovery' and user and new_password:
        salt = bcrypt.gensalt(10)
        user.password_hash = bcrypt.hashpw(new_password.encode('utf-8'), salt).decode('utf-8')
        user.save(update_fields=['password_hash'])
        record_audit(user.id, 'PASSWORD_RESET_SUCCESS', {'method': 'OTP_RECOVERY'}, request)

    # Create new session
    session_id = str(uuid.uuid4())
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    ip = x_forwarded.split(',')[0].strip() if x_forwarded else request.META.get('REMOTE_ADDR', '127.0.0.1')
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    session = UserSession.objects.create(
        id=session_id,
        user=user,
        device=f"Web ({ua[:30]}...)" if len(ua) > 30 else ua,
        ip=ip,
        user_agent=ua
    )

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    expires_at = timezone.now() + timedelta(days=7)
    session.jwt_token = access_token
    session.refresh_token = refresh_token
    session.supabase_uid = ''
    session.save()

    # Save JWT Auth Record in PostgreSQL Docker DB
    JWTAuthRecord.objects.create(
        id=str(uuid.uuid4()),
        user=user,
        session_id=session_id,
        access_token=access_token,
        refresh_token=refresh_token,
        supabase_uid='',
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    if user.presence not in ('busy', 'invisible'):
        user.presence = 'online'
        user.save(update_fields=['presence'])

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'OTP_VERIFICATION', 'sessionId': session_id}, request)
    if purpose != 'signup':
        notify_login_event(user, 'login', 'Verification Code (Passwordless)', request)
    if otp_record:
        otp_record.delete()

    return _session_response(request, user, session, access_token, refresh_token)


@api_view(['POST'])
def login_view(request):
    """
    Direct login with username/email and password.
    """
    data = request.data
    raw_identifier = (data.get('identifier') or data.get('username') or data.get('email') or '').strip().lower()
    raw_password = data.get('password', '')

    if not raw_identifier:
        return Response({'error': 'Please enter your mobile number, username or email.'}, status=400)

    if _rate_limit_exceeded('pwd_login_ip', extract_client_ip(request), 12, 300) or _rate_limit_exceeded('pwd_login_id', raw_identifier, 8, 300):
        return Response({'error': 'Too many sign-in attempts. Please wait 5 minutes.'}, status=429)

    user = ChitChatUser.objects.filter(email__iexact=raw_identifier).first() or \
           ChitChatUser.objects.filter(username__iexact=raw_identifier).first() or \
           ChitChatUser.objects.filter(mobile__iexact=raw_identifier).first()

    if not user:
        return Response({'error': 'Account not found. Please check your username/email or sign up.'}, status=404)

    if not raw_password:
        return Response({'error': 'Password is required, or use Verification Code sign-in.'}, status=400)

    try:
        password_ok = bcrypt.checkpw(raw_password.encode('utf-8'), user.password_hash.encode('utf-8'))
    except Exception:
        password_ok = False

    if not password_ok:
        record_audit(user.id, 'LOGIN_FAILED', {'method': 'PASSWORD_LOGIN'}, request)
        notify_login_event(user, 'login_attempt', 'Password Sign-In (Wrong Password)', request)
        return Response({'error': 'Incorrect password. Try again or sign in with verification code.'}, status=401)

    session_id = str(uuid.uuid4())
    ip = extract_client_ip(request)
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    expires_at = timezone.now() + timedelta(days=7)
    session = UserSession.objects.create(
        id=session_id,
        user=user,
        jwt_token=access_token,
        refresh_token=refresh_token,
        device=f"Web ({ua[:30]}...)" if len(ua) > 30 else ua,
        ip=ip,
        user_agent=ua
    )

    JWTAuthRecord.objects.create(
        id=str(uuid.uuid4()),
        user=user,
        session_id=session_id,
        access_token=access_token,
        refresh_token=refresh_token,
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    if user.presence not in ('busy', 'invisible'):
        user.presence = 'online'
        user.save(update_fields=['presence'])

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'PASSWORD_LOGIN', 'sessionId': session_id}, request)
    notify_login_event(user, 'login', 'Password Sign-In', request)

    return _session_response(request, user, session, access_token, refresh_token)


@api_view(['POST'])
def magic_login(request):
    """
    Direct passwordless magic link authentication handler (POST-only to prevent
    link-scanner consumption and URL/Referer token leakage).
    Strictly validates 256-bit magic_token via indexed lookup (never 6-digit OTPs).
    """
    if _rate_limit_exceeded('magic_login_ip', extract_client_ip(request), 10, 300):
        return Response({'error': 'Too many attempts. Please wait a few minutes.'}, status=429)

    token = (request.data.get('token') or '').strip()
    if not token or len(token) < 24:
        return Response({'error': 'Invalid or expired magic link. Please request a fresh link.'}, status=400)

    matched_record = OTPVerification.objects.filter(
        magic_token=token,
        expires_at__gt=timezone.now(),
    ).first()

    if not matched_record or not secrets.compare_digest(str(matched_record.magic_token), str(token)):
        return Response({'error': 'Invalid or expired magic link. Please request a fresh link.'}, status=400)

    raw_contact = matched_record.identifier
    payload = matched_record.payload or {}
    purpose = matched_record.purpose

    user = ChitChatUser.objects.filter(email__iexact=raw_contact).first() or \
           ChitChatUser.objects.filter(username__iexact=raw_contact).first() or \
           ChitChatUser.objects.filter(mobile__iexact=raw_contact).first()

    if not user:
        uname = (payload.get('username') or raw_contact.split('@')[0]).strip()
        fname = (payload.get('fullName') or uname).strip()
        ident_key, signed_pre, fingerprint = generate_key_bundle()

        base_uname = uname
        counter = 1
        while ChitChatUser.objects.filter(username__iexact=uname).exists():
            uname = f"{base_uname}{counter}"
            counter += 1

        stored_hash = payload.get('password_hash') or payload.get('password') or ''
        if stored_hash.startswith('$2b$') or stored_hash.startswith('$2a$'):
            p_hash = stored_hash
        elif stored_hash:
            p_hash = bcrypt.hashpw(stored_hash.encode('utf-8'), bcrypt.gensalt(10)).decode('utf-8')
        else:
            p_hash = bcrypt.hashpw(secrets.token_bytes(16), bcrypt.gensalt()).decode()

        user = ChitChatUser.objects.create(
            id=str(uuid.uuid4()),
            username=uname,
            email=raw_contact if '@' in raw_contact else f"{uname}@chitchat.internal",
            mobile=raw_contact if '@' not in raw_contact else '',
            full_name=fname,
            password_hash=p_hash,
            avatar_url='/default_avatar.svg',
            cover_url='',
            bio='',
            presence='online',
            is_verified=True,
            badges=['Member'],
            signal_identity_key=ident_key,
            signal_signed_prekey=signed_pre,
            signal_fingerprint=fingerprint,
            is_onboarded=False
        )
        record_audit(user.id, 'ACCOUNT_CREATED', {'method': 'MAGIC_LINK_AUTH'}, request)

    session_id = str(uuid.uuid4())
    ip = extract_client_ip(request)
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    expires_at = timezone.now() + timedelta(days=7)
    session = UserSession.objects.create(
        id=session_id,
        user=user,
        jwt_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=payload.get('supabaseUid', ''),
        device=f"Web ({ua[:30]}...)" if len(ua) > 30 else ua,
        ip=ip,
        user_agent=ua
    )

    JWTAuthRecord.objects.create(
        id=str(uuid.uuid4()),
        user=user,
        session_id=session_id,
        access_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=payload.get('supabaseUid', ''),
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    if user.presence not in ('busy', 'invisible'):
        user.presence = 'online'
        user.save(update_fields=['presence'])

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'MAGIC_LINK_LOGIN', 'sessionId': session_id}, request)
    notify_login_event(user, 'login', 'Magic Link (Passwordless)', request)
    matched_record.delete()

    return _session_response(request, user, session, access_token, refresh_token)


@api_view(['POST'])
def supabase_sync(request):
    """
    Cryptographically verifies a Supabase access token against Supabase Auth (/auth/v1/user)
    before issuing a ChitChat session. Never trusts client-supplied email or UID.
    """
    if _rate_limit_exceeded('sb_sync_ip', extract_client_ip(request), 12, 300):
        return Response({'error': 'Too many authentication attempts.'}, status=429)

    data = request.data
    sb_token = (data.get('supabaseToken') or '').strip()
    if not sb_token:
        return Response({'error': 'Supabase access token is required.'}, status=401)

    sb_url = (
        os.getenv('SUPABASE_URL') or
        os.getenv('VITE_SUPABASE_URL') or
        ''
    ).strip().rstrip('/')
    sb_key = (
        os.getenv('SUPABASE_ANON_KEY') or
        os.getenv('SUPABASE_KEY') or
        os.getenv('VITE_SUPABASE_ANON_KEY') or
        os.getenv('VITE_SUPABASE_PUBLISHABLE_KEY') or
        ''
    ).strip()

    if not sb_url or not sb_key:
        return Response({'error': 'Supabase verification is not configured on this server.'}, status=503)

    try:
        sb_resp = requests.get(
            f"{sb_url}/auth/v1/user",
            headers={
                'Authorization': f'Bearer {sb_token}',
                'apikey': sb_key,
            },
            timeout=4.0,
        )
    except Exception:
        return Response({'error': 'Unable to verify Supabase token right now.'}, status=502)

    if sb_resp.status_code != 200:
        return Response({'error': 'Invalid or expired Supabase session token.'}, status=401)

    verified = sb_resp.json() if sb_resp.content else {}
    email = (verified.get('email') or '').strip().lower()
    supabase_uid = str(verified.get('id') or '').strip()
    if not email or not supabase_uid:
        return Response({'error': 'Verified Supabase user has no email.'}, status=401)

    user = ChitChatUser.objects.filter(email__iexact=email).first()
    if not user:
        meta = verified.get('user_metadata') or {}
        uname = (meta.get('username') or data.get('username') or email.split('@')[0]).strip()
        fname = (meta.get('full_name') or meta.get('name') or data.get('fullName') or uname).strip()
        ident_key, signed_pre, fingerprint = generate_key_bundle()

        base_uname = uname
        counter = 1
        while ChitChatUser.objects.filter(username__iexact=uname).exists():
            uname = f"{base_uname}{counter}"
            counter += 1

        user = ChitChatUser.objects.create(
            id=str(uuid.uuid4()),
            username=uname,
            email=email,
            full_name=fname,
            password_hash=bcrypt.hashpw(secrets.token_bytes(16), bcrypt.gensalt()).decode(),
            avatar_url='/default_avatar.svg',
            cover_url='',
            bio='',
            presence='online',
            is_verified=True,
            badges=['Member'],
            signal_identity_key=ident_key,
            signal_signed_prekey=signed_pre,
            signal_fingerprint=fingerprint,
            is_onboarded=False
        )
        record_audit(user.id, 'ACCOUNT_CREATED', {'method': 'SUPABASE_AUTH', 'supabaseUid': supabase_uid}, request)

    session_id = str(uuid.uuid4())
    ip = extract_client_ip(request)
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': timezone.now() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    expires_at = timezone.now() + timedelta(days=7)
    session = UserSession.objects.create(
        id=session_id,
        user=user,
        jwt_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=supabase_uid,
        device=f"Web ({ua[:30]}...)" if len(ua) > 30 else ua,
        ip=ip,
        user_agent=ua
    )

    JWTAuthRecord.objects.create(
        id=str(uuid.uuid4()),
        user=user,
        session_id=session_id,
        access_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=supabase_uid,
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    if user.presence not in ('busy', 'invisible'):
        user.presence = 'online'
        user.save(update_fields=['presence'])

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'SUPABASE_SYNC', 'sessionId': session_id}, request)
    notify_login_event(user, 'login', 'Email Verification / Magic Link', request)

    return _session_response(request, user, session, access_token, refresh_token)


@api_view(['POST'])
def refresh_token_view(request):
    ref_token = (request.data.get('refreshToken') or request.data.get('refresh_token') or '').strip()
    if not ref_token:
        if not _browser_request(request):
            return Response(status=403)
        ref_token = request.COOKIES.get(_cookie_name(request.data.get('userId')))
        if not ref_token:
            return Response({'error': 'Sign in again'}, status=401)

    if JWTAuthRecord.objects.filter(refresh_token=ref_token, is_revoked=True).exists():
        return Response({'error': 'Session has been revoked'}, status=401)

    try:
        decoded = jwt.decode(ref_token, REFRESH_SECRET, algorithms=['HS256'])
    except jwt.InvalidTokenError:
        return Response({'error': 'Invalid or expired refresh token'}, status=401)

    uid = decoded.get('userId')
    session_id = decoded.get('sessionId')
    if not uid or not session_id:
        return Response({'error': 'Malformed refresh token'}, status=401)

    session = UserSession.objects.filter(id=session_id, user_id=uid, refresh_token=ref_token).select_related('user').first()
    if not session or not session.user:
        return Response({'error': 'Session expired or revoked'}, status=401)

    user = session.user
    new_access_token = jwt.encode({
        'userId': str(user.id),
        'username': user.username,
        'sessionId': str(session.id),
        'exp': timezone.now() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    new_refresh_token = jwt.encode({
        'userId': str(user.id),
        'sessionId': str(session.id),
        'exp': timezone.now() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    session.jwt_token = new_access_token
    session.refresh_token = new_refresh_token
    session.save(update_fields=['jwt_token', 'refresh_token', 'last_active'])

    JWTAuthRecord.objects.filter(refresh_token=ref_token, is_revoked=False).update(
        access_token=new_access_token,
        refresh_token=new_refresh_token,
        expires_at=timezone.now() + timedelta(days=7),
    )

    return _session_response(request, user, session, new_access_token, new_refresh_token)


@api_view(['GET'])
@require_auth
def get_current_user(request):
    return Response({'user': request.user_obj.to_self_dict()})


@api_view(['POST'])
def validate_saved_accounts(request):
    """
    Validates saved account IDs and usernames against PostgreSQL, returning ONLY minimal public display fields.
    """
    if _rate_limit_exceeded('val_saved_ip', extract_client_ip(request), 20, 60):
        return Response({'error': 'Too many requests'}, status=429)

    account_ids = (request.data.get('accountIds') or [])[:15]
    usernames = (request.data.get('usernames') or [])[:15]

    q = Q()
    if account_ids:
        q |= Q(id__in=account_ids)
    if usernames:
        q |= Q(username__in=usernames)

    if not q:
        return Response({'validAccounts': []})

    valid_users = ChitChatUser.objects.filter(q)[:15]
    accounts = []
    for u in valid_users:
        pub = u.to_safe_dict()
        accounts.append({
            'user': {
                'id': pub['id'],
                'username': pub['username'],
                'fullName': pub['fullName'],
                'avatar': pub['avatar'],
                'avatarUrl': pub['avatarUrl'],
                'isVerified': pub['isVerified'],
            }
        })

    return Response({'validAccounts': accounts})

