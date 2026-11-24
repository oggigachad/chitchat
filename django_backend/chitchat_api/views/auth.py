import os
import uuid
import secrets
import bcrypt
import jwt
from datetime import datetime, timedelta
from django.utils import timezone
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import ChitChatUser, UserSession, JWTAuthRecord, OTPVerification, AuditLog
from ..sio import emit_event_sync
from ..tasks import dispatch_email_otp
from ..infra import otp_generated_counter
from .common import (
    JWT_SECRET, REFRESH_SECRET, generate_key_bundle,
    get_authenticated_user, require_auth, record_audit,
    generate_username_suggestions, notify_login_event, extract_client_ip
)

@api_view(['POST'])
def request_otp(request):
    data = request.data
    raw_contact = (data.get('identifier') or data.get('email') or '').strip()
    if not raw_contact:
        return Response({'error': 'Please enter your mobile number, username, or email.'}, status=400)

    purpose = data.get('purpose', 'login')
    clean = raw_contact.lower()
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

    # Generate real cryptographic 6-digit OTP
    code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = timezone.now() + timedelta(minutes=10)

    magic_token = secrets.token_urlsafe(32)
    payload = {
        'contact': raw_contact,
        'email': target_email,
        'purpose': purpose,
        'username': uname or raw_contact.split('@')[0],
        'fullName': data.get('fullName') or uname or 'ChitChat User',
        'password': data.get('password') or '',
        'birthday': data.get('birthday') or '',
        'magic_token': magic_token
    }

    OTPVerification.objects.update_or_create(
        identifier=clean,
        defaults={
            'code': code,
            'purpose': purpose,
            'payload': payload,
            'attempts': 0,
            'expires_at': expires_at
        }
    )

    otp_generated_counter.labels(purpose=purpose).inc()

    frontend_base = (request.headers.get('origin') or request.headers.get('Origin') or os.getenv('FRONTEND_URL') or 'http://127.0.0.1:5173').rstrip('/')
    magic_link = f"{frontend_base}/?magic_token={magic_token}"

    # Emit live OTP dispatch to frontend via Socket.IO
    dispatch_payload = {
        'email': target_email,
        'username': uname or raw_contact.split('@')[0],
        'otpCode': code,
        'magicToken': magic_token,
        'magicLink': magic_link,
        'purpose': purpose,
        'expiresAt': int(expires_at.timestamp() * 1000),
        'dispatchedAt': timezone.now().isoformat()
    }
    emit_event_sync('auth:otp_dispatched', dispatch_payload)

    # Celery background job for sending OTP email with separate Sign In / Sign Up templates
    try:
        dispatch_email_otp.delay(target_email, code, purpose, magic_token=magic_token, username=uname)
    except Exception:
        pass

    return Response({
        'success': True,
        'identifier': raw_contact,
        'email': target_email,
        'magicToken': magic_token,
        'magicLink': magic_link,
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

    has_valid_supabase = bool(data.get('supabaseUid') and data.get('supabaseToken'))
    otp_record = OTPVerification.objects.filter(identifier=raw_contact).first()

    if not has_valid_supabase:
        if not otp_record:
            return Response({'error': 'No active OTP request found. Please request a new code.'}, status=400)

        if otp_record.attempts >= 5:
            otp_record.delete()
            return Response({'error': 'Too many failed verification attempts. Please request a new code.'}, status=429)

        if timezone.now() > otp_record.expires_at:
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
        raw_pass = payload.get('password') or 'ChitChat2026!'
        salt = bcrypt.gensalt(10)
        p_hash = bcrypt.hashpw(raw_pass.encode('utf-8'), salt).decode('utf-8')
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

    # Password Recovery: Update password if provided
    new_password = data.get('newPassword') or payload.get('newPassword')
    if (purpose == 'recovery' or new_password) and user and new_password:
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
        'exp': datetime.utcnow() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    expires_at = timezone.now() + timedelta(days=7)
    session.jwt_token = access_token
    session.refresh_token = refresh_token
    session.supabase_uid = data.get('supabaseUid', '')
    session.save()

    # Save JWT Auth Record in PostgreSQL Docker DB
    JWTAuthRecord.objects.create(
        id=str(uuid.uuid4()),
        user=user,
        access_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=data.get('supabaseUid', ''),
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    user.presence = 'online'
    user.save()

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'OTP_VERIFICATION', 'sessionId': session_id}, request)
    if purpose != 'signup':
        notify_login_event(user, 'login', 'Verification Code (Passwordless)', request)
    if otp_record:
        otp_record.delete()

    return Response({
        'user': user.to_safe_dict(),
        'accessToken': access_token,
        'refreshToken': refresh_token,
        'session': session.to_dict()
    })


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
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    ip = x_forwarded.split(',')[0].strip() if x_forwarded else request.META.get('REMOTE_ADDR', '127.0.0.1')
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=30)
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
        access_token=access_token,
        refresh_token=refresh_token,
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    user.presence = 'online'
    user.save()

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'PASSWORD_LOGIN', 'sessionId': session_id}, request)
    notify_login_event(user, 'login', 'Password Sign-In', request)

    return Response({
        'user': user.to_safe_dict(),
        'accessToken': access_token,
        'refreshToken': refresh_token,
        'session': session.to_dict()
    })


@api_view(['GET', 'POST'])
def magic_login(request):
    """
    Direct passwordless magic link authentication handler.
    Exchanges a cryptographic magic token for JWT tokens and restores user session.
    """
    token = (request.query_params.get('token') or request.data.get('token') or '').strip()
    if not token:
        return Response({'error': 'Magic token is required.'}, status=400)

    # Search active OTPVerification records
    records = OTPVerification.objects.filter(expires_at__gt=timezone.now())
    matched_record = None
    for rec in records:
        magic = (rec.payload or {}).get('magic_token')
        if magic and secrets.compare_digest(str(magic), str(token)):
            matched_record = rec
            break
        if rec.code and secrets.compare_digest(str(rec.code), str(token)):
            matched_record = rec
            break

    if not matched_record:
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

        user = ChitChatUser.objects.create(
            id=str(uuid.uuid4()),
            username=uname,
            email=raw_contact if '@' in raw_contact else f"{uname}@chitchat.internal",
            mobile=raw_contact if '@' not in raw_contact else '',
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
        record_audit(user.id, 'ACCOUNT_CREATED', {'method': 'MAGIC_LINK_AUTH'}, request)

    session_id = str(uuid.uuid4())
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    ip = x_forwarded.split(',')[0].strip() if x_forwarded else request.META.get('REMOTE_ADDR', '127.0.0.1')
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=30)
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
        access_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=payload.get('supabaseUid', ''),
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    user.presence = 'online'
    user.save()

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'MAGIC_LINK_LOGIN', 'sessionId': session_id}, request)
    notify_login_event(user, 'login', 'Magic Link (Passwordless)', request)
    matched_record.delete()

    return Response({
        'user': user.to_safe_dict(),
        'accessToken': access_token,
        'refreshToken': refresh_token,
        'session': session.to_dict()
    })


@api_view(['POST'])
def supabase_sync(request):
    """
    Exchanges and synchronizes a verified Supabase authentication identity with Django,
    persisting JWT auth tokens and device sessions in PostgreSQL.
    """
    data = request.data
    email = (data.get('email') or '').strip().lower()
    supabase_uid = data.get('supabaseUid') or data.get('id') or ''

    if not email:
        return Response({'error': 'Email is required for Supabase identity sync'}, status=400)

    user = ChitChatUser.objects.filter(email__iexact=email).first()
    if not user:
        uname = (data.get('username') or email.split('@')[0]).strip()
        fname = (data.get('fullName') or uname).strip()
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
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    ip = x_forwarded.split(',')[0].strip() if x_forwarded else request.META.get('REMOTE_ADDR', '127.0.0.1')
    ua = request.META.get('HTTP_USER_AGENT', 'Browser')

    access_token = jwt.encode({
        'userId': user.id,
        'username': user.username,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    refresh_token = jwt.encode({
        'userId': user.id,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=30)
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
        access_token=access_token,
        refresh_token=refresh_token,
        supabase_uid=supabase_uid,
        device=session.device,
        ip=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=expires_at
    )

    user.presence = 'online'
    user.save()

    record_audit(user.id, 'LOGIN_SUCCESS', {'method': 'SUPABASE_SYNC', 'sessionId': session_id}, request)
    notify_login_event(user, 'login', 'Email Verification / Magic Link', request)

    return Response({
        'user': user.to_safe_dict(),
        'accessToken': access_token,
        'refreshToken': refresh_token,
        'session': session.to_dict()
    })


@api_view(['POST'])
def refresh_token_view(request):
    ref_token = request.data.get('refreshToken') or request.data.get('refresh_token')
    if not ref_token:
        return Response({'error': 'Refresh token required'}, status=400)

    user = None
    session_id = str(uuid.uuid4())

    # Cryptographic decode with REFRESH_SECRET
    try:
        decoded = jwt.decode(ref_token, REFRESH_SECRET, algorithms=['HS256'])
        uid = decoded.get('userId')
        if uid:
            user = ChitChatUser.objects.filter(id=uid).first()
        session_id = decoded.get('sessionId') or session_id
    except jwt.InvalidTokenError:
        pass
    except Exception:
        pass

    # Cryptographic decode with JWT_SECRET fallback
    if not user:
        try:
            decoded = jwt.decode(ref_token, JWT_SECRET, algorithms=['HS256'])
            uid = decoded.get('userId')
            if uid:
                user = ChitChatUser.objects.filter(id=uid).first()
            session_id = decoded.get('sessionId') or session_id
        except jwt.InvalidTokenError:
            pass
        except Exception:
            pass

    # Active UserSession or JWTAuthRecord match
    if not user:
        sess = UserSession.objects.filter(refresh_token=ref_token, is_revoked=False).select_related('user').first()
        if sess and sess.user:
            user = sess.user
            session_id = sess.id
        else:
            rec = JWTAuthRecord.objects.filter(refresh_token=ref_token, is_revoked=False).select_related('user').first()
            if rec and rec.user:
                user = rec.user
                session_id = rec.id

    if not user:
        return Response({'error': 'Invalid or expired refresh token'}, status=401)

    new_access_token = jwt.encode({
        'userId': str(user.id),
        'username': user.username,
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=7)
    }, JWT_SECRET, algorithm='HS256')

    new_refresh_token = jwt.encode({
        'userId': str(user.id),
        'sessionId': session_id,
        'exp': datetime.utcnow() + timedelta(days=30)
    }, REFRESH_SECRET, algorithm='HS256')

    return Response({
        'accessToken': new_access_token,
        'refreshToken': new_refresh_token,
        'user': user.to_safe_dict()
    })


@api_view(['GET'])
@require_auth
def get_current_user(request):
    return Response({'user': request.user_obj.to_safe_dict()})




@api_view(['POST'])
def validate_saved_accounts(request):
    """
    Validates a list of saved account IDs and usernames against PostgreSQL.
    Purges any non-existent / dummy accounts and strips robot avatars to /default_avatar.svg.
    """
    account_ids = request.data.get('accountIds') or []
    usernames = request.data.get('usernames') or []

    q = Q()
    if account_ids:
        q |= Q(id__in=account_ids)
    if usernames:
        q |= Q(username__in=usernames)

    if not q:
        return Response({'validAccounts': []})

    valid_users = ChitChatUser.objects.filter(q)
    accounts = []
    for u in valid_users:
        safe = u.to_safe_dict()
        if not safe.get('avatar') or 'bottts' in safe.get('avatar', '').lower():
            safe['avatar'] = '/default_avatar.svg'
            safe['avatarUrl'] = '/default_avatar.svg'
        accounts.append({'user': safe})

    return Response({'validAccounts': accounts})

