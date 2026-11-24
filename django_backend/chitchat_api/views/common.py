import os
import uuid
import secrets
import jwt
from datetime import datetime, timedelta
from django.utils import timezone
from rest_framework.response import Response

from ..models import (
    ChitChatUser, UserSession, JWTAuthRecord, AuditLog, Notification
)
from ..sio import emit_event_sync

JWT_SECRET = os.getenv('JWT_SECRET', 'chitchat_super_secret_jwt_key_2026')
REFRESH_SECRET = os.getenv('REFRESH_SECRET', 'chitchat_refresh_secret_key_2026')
UPLOADS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), 'uploads')
os.makedirs(UPLOADS_DIR, exist_ok=True)


def generate_key_bundle():
    identity_key = secrets.token_hex(32)
    signed_prekey = secrets.token_hex(32)
    chunks = [identity_key[i:i+4] for i in range(0, min(32, len(identity_key)), 4)]
    fingerprint = ' '.join(chunks).upper()
    return identity_key, signed_prekey, fingerprint


def get_authenticated_user(request):
    """
    Strict cryptographic token resolution supporting:
    - Standard Authorization header: Bearer <jwt> (case-insensitive)
    - HTTP_AUTHORIZATION header from ASGI/WSGI/Nginx reverse proxy
    - Secure session cookie: chitchat_token
    Cryptographically verified with HMAC-SHA256 signature against JWT_SECRET.
    Expired and invalid tokens are strictly rejected without permissive fallbacks.
    """
    auth_header = (
        request.headers.get('Authorization') or
        request.headers.get('authorization') or
        request.META.get('HTTP_AUTHORIZATION') or
        request.META.get('Authorization') or
        ''
    )

    token = None
    if auth_header and auth_header.startswith('Bearer '):
        parts = auth_header.split(' ')
        if len(parts) >= 2:
            candidate = parts[1].strip()
            if candidate and candidate not in ('undefined', 'null', 'None'):
                token = candidate

    if not token:
        cookie_token = request.COOKIES.get('chitchat_token') or request.COOKIES.get('access_token')
        if cookie_token and cookie_token not in ('undefined', 'null', 'None'):
            token = cookie_token.strip()

    if not token:
        return None, None

    # 1. Primary cryptographic verification via JWT_SECRET
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
        user_id = payload.get('userId')
        if user_id:
            user = ChitChatUser.objects.filter(id=user_id).first()
            if user:
                return user, payload.get('sessionId')
    except jwt.ExpiredSignatureError:
        return None, None
    except jwt.InvalidTokenError:
        return None, None
    except Exception:
        return None, None

    # 2. Match against active server-side session or JWTAuthRecord
    try:
        session_match = UserSession.objects.filter(jwt_token=token, is_revoked=False).select_related('user').first()
        if session_match and session_match.user:
            return session_match.user, session_match.id

        jwt_match = JWTAuthRecord.objects.filter(access_token=token, is_revoked=False).select_related('user').first()
        if jwt_match and jwt_match.user:
            return jwt_match.user, jwt_match.id
    except Exception:
        pass

    return None, None


def require_auth(view_func):
    def wrapper(request, *args, **kwargs):
        user, session_id = get_authenticated_user(request)
        if not user:
            return Response({'error': 'Unauthorized: Missing or invalid token'}, status=401)
        request.user_obj = user
        request.session_id = session_id
        return view_func(request, *args, **kwargs)
    return wrapper


def create_user_notification(user_id, n_type, title, body, priority='normal', actor_id=None, conv_id=None, link=None, metadata=None):
    if not user_id:
        return None
    user = ChitChatUser.objects.filter(id=user_id).first()
    if not user:
        return None
    # Security alerts always bypass pause/mute; normal notifications respect user mode
    is_security = n_type in ('SECURITY_ALERT', 'LOGIN_ALERT') or priority == 'high'
    if not is_security and getattr(user, 'notification_mode', 'active') != 'active':
        return None
    if not is_security and conv_id and conv_id in (user.muted_conversations or []):
        return None

    notif = Notification.objects.create(
        user_id=user_id,
        type=n_type,
        title=title,
        body=body,
        priority=priority,
        actor_id=actor_id,
        conversation_id=conv_id,
        link=link or '',
        metadata=metadata or {},
    )
    payload = notif.to_dict()
    emit_event_sync('notification:new', payload, room=f"user:{user_id}")
    return notif


def generate_username_suggestions(base_username: str, count: int = 5):
    """
    Generates available, clean username suggestions verified against PostgreSQL.
    """
    import re
    clean = re.sub(r'[^a-zA-Z0-9._]', '', (base_username or '').strip().lower())
    clean = re.sub(r'^[._]+|[._]+$', '', clean)
    if len(clean) < 3:
        clean = (clean or 'user') + 'app'
    base = clean[:20]

    year = str(datetime.utcnow().year)[2:]
    candidates = [
        f"{base}_{year}",
        f"{base}.{secrets.randbelow(90) + 10}",
        f"{base}_official",
        f"the_{base}",
        f"{base}{secrets.randbelow(900) + 100}",
        f"real.{base}",
        f"{base}_cc",
        f"{base}.{secrets.randbelow(900) + 100}",
        f"{base}_{secrets.randbelow(9000) + 1000}",
    ]

    existing = set(
        u.lower() for u in ChitChatUser.objects.filter(
            username__iregex=f'^({ "|".join(re.escape(c) for c in candidates) })$'
        ).values_list('username', flat=True)
    )

    suggestions = []
    for c in candidates:
        c_trim = c[:30]
        if c_trim.lower() not in existing and c_trim not in suggestions:
            suggestions.append(c_trim)
        if len(suggestions) >= count:
            break

    while len(suggestions) < count:
        extra = f"{base}_{secrets.randbelow(90000) + 10000}"[:30]
        if not ChitChatUser.objects.filter(username__iexact=extra).exists() and extra not in suggestions:
            suggestions.append(extra)

    return suggestions


_IP_GEO_CACHE = {}


def extract_client_ip(request):
    if not request:
        return '127.0.0.1'
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded:
        return x_forwarded.split(',')[0].strip()
    x_real = request.META.get('HTTP_X_REAL_IP')
    if x_real:
        return x_real.strip()
    return (request.META.get('REMOTE_ADDR') or '127.0.0.1').strip()


def resolve_ip_location(request):
    """
    Extracts exact client IP and resolves real-time geolocation (city, region, country, lat/lon)
    plus OpenStreetMap & Google Maps links. Cached in-memory by IP with short timeout.
    """
    import urllib.request
    import json
    import ipaddress

    raw_ip = extract_client_ip(request)
    is_private = False
    try:
        ip_obj = ipaddress.ip_address(raw_ip)
        is_private = ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_reserved
    except Exception:
        is_private = raw_ip in ('127.0.0.1', '::1', 'localhost')

    cache_key = '__local_egress__' if is_private else raw_ip
    cached = _IP_GEO_CACHE.get(cache_key)
    if cached and (datetime.utcnow().timestamp() - cached.get('_ts', 0) < 1800):
        res = dict(cached)
        res.pop('_ts', None)
        res['ip'] = cached.get('publicIp') or raw_ip
        res['clientIp'] = raw_ip
        return res

    geo = {
        'ip': raw_ip,
        'clientIp': raw_ip,
        'publicIp': raw_ip,
        'city': '',
        'region': '',
        'country': '',
        'location': 'Unknown Location',
        'lat': None,
        'lon': None,
        'isp': '',
        'mapUrl': '',
        'googleMapsUrl': '',
    }

    try:
        endpoint = (
            'http://ip-api.com/json/?fields=status,country,regionName,city,lat,lon,isp,query'
            if is_private
            else f'http://ip-api.com/json/{raw_ip}?fields=status,country,regionName,city,lat,lon,isp,query'
        )
        req = urllib.request.Request(endpoint, headers={'User-Agent': 'ChitChat-Security/1.0'})
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            payload = json.loads(resp.read().decode('utf-8'))
            if payload.get('status') == 'success':
                pub_ip = payload.get('query') or raw_ip
                city = payload.get('city') or ''
                region = payload.get('regionName') or ''
                country = payload.get('country') or ''
                lat = payload.get('lat')
                lon = payload.get('lon')
                parts = [p for p in (city, region, country) if p]
                loc_str = ', '.join(parts) if parts else 'Unknown Location'
                map_url = f"https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=13/{lat}/{lon}" if (lat is not None and lon is not None) else ''
                gmap_url = f"https://www.google.com/maps?q={lat},{lon}" if (lat is not None and lon is not None) else ''
                geo.update({
                    'ip': pub_ip,
                    'publicIp': pub_ip,
                    'city': city,
                    'region': region,
                    'country': country,
                    'location': loc_str,
                    'lat': lat,
                    'lon': lon,
                    'isp': payload.get('isp') or '',
                    'mapUrl': map_url,
                    'googleMapsUrl': gmap_url,
                })
                _IP_GEO_CACHE[cache_key] = {**geo, '_ts': datetime.utcnow().timestamp()}
    except Exception as e:
        print(f"[GEO-IP] Lookup skipped for {raw_ip}: {e}")

    return geo


def notify_login_event(user, event_type: str, method: str, request):
    """
    Sends both an in-app real-time notification (with exact IP, location, and map coordinates)
    AND a branded security alert email whenever someone logs in or attempts to log in.
    """
    if not user:
        return
    try:
        geo = resolve_ip_location(request)
        ua = (request.META.get('HTTP_USER_AGENT', 'Web Browser') if request else 'Web Browser')[:180]
        exact_ip = geo.get('ip') or extract_client_ip(request)
        location_str = geo.get('location') or 'Unknown Location'
        map_url = geo.get('mapUrl') or ''
        gmap_url = geo.get('googleMapsUrl') or ''
        now_iso = timezone.now().isoformat()

        if event_type == 'login_attempt':
            title = 'Login Attempt Detected'
            body = f"Someone tried to sign in to your account ({method}) from {location_str} • IP: {exact_ip}"
        else:
            title = 'New Sign-In to Your Account'
            body = f"Signed in ({method}) from {location_str} • IP: {exact_ip}"

        metadata = {
            'event': event_type,
            'method': method,
            'ip': exact_ip,
            'clientIp': geo.get('clientIp') or exact_ip,
            'location': location_str,
            'city': geo.get('city', ''),
            'region': geo.get('region', ''),
            'country': geo.get('country', ''),
            'lat': geo.get('lat'),
            'lon': geo.get('lon'),
            'isp': geo.get('isp', ''),
            'mapUrl': map_url,
            'googleMapsUrl': gmap_url,
            'device': ua,
            'timestamp': now_iso,
        }

        create_user_notification(
            user_id=user.id,
            n_type='SECURITY_ALERT',
            title=title,
            body=body,
            priority='high',
            link=map_url or gmap_url,
            metadata=metadata,
        )

        # Dispatch email alert asynchronously via Celery
        if user.email and '@' in user.email and not user.email.endswith('.internal'):
            try:
                from ..tasks import dispatch_login_alert_email
                dispatch_login_alert_email.delay(
                    email=user.email,
                    username=user.username,
                    event_type=event_type,
                    method=method,
                    ip=exact_ip,
                    location=location_str,
                    lat=geo.get('lat'),
                    lon=geo.get('lon'),
                    map_url=map_url,
                    google_maps_url=gmap_url,
                    device=ua,
                    timestamp=now_iso,
                )
            except Exception as mail_err:
                print(f"[LOGIN-ALERT] Could not enqueue email task: {mail_err}")
    except Exception as err:
        print(f"[LOGIN-ALERT] Warning: failed to notify login event: {err}")


def record_audit(actor_id: str, action: str, details: dict = None, request=None):
    ip = '127.0.0.1'
    ua = 'Web Client'
    if request:
        ip = request.META.get('HTTP_X_FORWARDED_FOR', request.META.get('REMOTE_ADDR', '127.0.0.1'))
        if ',' in ip:
            ip = ip.split(',')[0].strip()
        ua = request.META.get('HTTP_USER_AGENT', 'Web Client')
    try:
        AuditLog.objects.create(
            id=str(uuid.uuid4()),
            user_id=actor_id or 'system',
            event_type=action,
            ip=ip[:45],
            user_agent=ua[:255],
            details=details or {}
        )
    except Exception as e:
        print(f"[AUDIT] Warning: failed to record audit log: {e}")
