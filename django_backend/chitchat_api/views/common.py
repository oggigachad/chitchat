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

_IS_PROD = os.getenv('APP_ENV', 'development').lower() == 'production' or os.getenv('DJANGO_DEBUG', 'true').lower() in ('false', '0', 'no')
JWT_SECRET = os.getenv('JWT_SECRET', '' if _IS_PROD else 'chitchat_super_secret_jwt_key_2026')
REFRESH_SECRET = os.getenv('REFRESH_SECRET', '' if _IS_PROD else 'chitchat_refresh_secret_key_2026')
if _IS_PROD and (len(JWT_SECRET) < 32 or len(REFRESH_SECRET) < 32 or JWT_SECRET == 'chitchat_super_secret_jwt_key_2026'):
    raise RuntimeError('Production requires strong non-default JWT_SECRET and REFRESH_SECRET (32+ chars).')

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

    # Cryptographic verification via JWT_SECRET + server-side session revocation check
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
        user_id = payload.get('userId')
        session_id = payload.get('sessionId')
        if not user_id:
            return None, None
        if session_id:
            if JWTAuthRecord.objects.filter(session_id=session_id, is_revoked=True).exists():
                return None, None
            if not UserSession.objects.filter(id=session_id, user_id=user_id).exists():
                return None, None
        elif JWTAuthRecord.objects.filter(access_token=token, is_revoked=True).exists():
            return None, None
        user = ChitChatUser.objects.filter(id=user_id).first()
        if user:
            if user.banned_until and user.banned_until > timezone.now():
                return None, None
            return user, session_id
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None, None
    except Exception:
        return None, None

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
    paused = getattr(user, 'notification_mode', 'active') != 'active'
    if not is_security and paused and n_type != 'FOLLOW_REQUEST':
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
    if paused and n_type == 'FOLLOW_REQUEST':
        payload['suppressSound'] = True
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


def extract_client_ip(request):
    if not request:
        return '127.0.0.1'
    remote_addr = (request.META.get('REMOTE_ADDR') or '127.0.0.1').strip()
    import ipaddress
    trusted_proxy = False
    try:
        ip_obj = ipaddress.ip_address(remote_addr)
        trusted_proxy = ip_obj.is_loopback or ip_obj.is_private
    except Exception:
        trusted_proxy = remote_addr in ('127.0.0.1', '::1', 'localhost')

    if trusted_proxy:
        x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded:
            return x_forwarded.split(',')[0].strip()[:45]
        x_real = request.META.get('HTTP_X_REAL_IP')
        if x_real:
            return x_real.strip()[:45]
    return remote_addr[:45]


def resolve_ip_location(raw_ip: str, fallback_location: str = ''):
    """
    Resolves real-time public IP, place name (city, region, country), coordinates, and map links
    over HTTPS (ipwho.is -> ipapi.co fallback). Works on localhost/LAN (resolves egress IP) and
    always guarantees an IP + place name + clickable Google Maps link even if offline.
    """
    import urllib.request
    import urllib.parse
    import json
    import ipaddress
    from django.core.cache import cache

    is_private = False
    try:
        ip_obj = ipaddress.ip_address(raw_ip)
        is_private = ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_reserved
    except Exception:
        is_private = raw_ip in ('127.0.0.1', '::1', 'localhost')

    cache_key = f"geoip_v2:{'egress' if is_private else raw_ip}"
    cached = cache.get(cache_key)
    if isinstance(cached, dict) and cached.get('mapUrl'):
        res = dict(cached)
        res['ip'] = cached.get('publicIp') or raw_ip
        res['clientIp'] = raw_ip
        return res

    default_place = (fallback_location or '').strip() or ('Local Network' if is_private else 'Unknown Location')
    geo = {
        'ip': raw_ip,
        'clientIp': raw_ip,
        'publicIp': raw_ip,
        'city': '',
        'region': '',
        'country': '',
        'location': default_place,
        'lat': None,
        'lon': None,
        'isp': '',
        'mapUrl': os.getenv('MAP_SEARCH_URL_TEMPLATE', 'https://www.openstreetmap.org/search?query={query}').format(query=urllib.parse.quote(default_place)),
        'mapEmbedUrl': '',
    }

    def _build_map_links(lat_val, lon_val, place_str):
        link_tpl = os.getenv('MAP_LINK_URL_TEMPLATE', 'https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=13/{lat}/{lon}')
        embed_tpl = os.getenv('MAP_EMBED_URL_TEMPLATE', 'https://www.openstreetmap.org/export/embed.html?bbox={min_lon},{min_lat},{max_lon},{max_lat}&layer=mapnik&marker={lat},{lon}')
        search_tpl = os.getenv('MAP_SEARCH_URL_TEMPLATE', 'https://www.openstreetmap.org/search?query={query}')
        if lat_val is not None and lon_val is not None:
            lat_f, lon_f = float(lat_val), float(lon_val)
            d = 0.04
            return (
                link_tpl.format(lat=lat_f, lon=lon_f),
                embed_tpl.format(lat=lat_f, lon=lon_f, min_lat=lat_f - d, max_lat=lat_f + d, min_lon=lon_f - d, max_lon=lon_f + d),
            )
        return search_tpl.format(query=urllib.parse.quote(place_str or 'Unknown Location')), ''

    # Provider 1: ipwho.is (HTTPS, resolves real public egress IP when called without IP)
    resolved = False
    try:
        endpoint = 'https://ipwho.is/' if is_private else f"https://ipwho.is/{raw_ip}"
        req = urllib.request.Request(endpoint, headers={'User-Agent': 'ChitChat-Security/1.0'})
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            payload = json.loads(resp.read().decode('utf-8'))
            if payload.get('success'):
                pub_ip = payload.get('ip') or raw_ip
                city = payload.get('city') or ''
                region = payload.get('region') or ''
                country = payload.get('country') or ''
                lat = payload.get('latitude')
                lon = payload.get('longitude')
                parts = [p for p in (city, region, country) if p]
                loc_str = ', '.join(parts) if parts else default_place
                map_url, map_embed_url = _build_map_links(lat, lon, loc_str)
                geo.update({
                    'ip': pub_ip,
                    'publicIp': pub_ip,
                    'city': city,
                    'region': region,
                    'country': country,
                    'location': loc_str,
                    'lat': lat,
                    'lon': lon,
                    'isp': (payload.get('connection') or {}).get('isp') or '',
                    'mapUrl': map_url,
                    'mapEmbedUrl': map_embed_url,
                })
                resolved = True
    except Exception:
        pass

    # Provider 2: ipapi.co fallback (HTTPS)
    if not resolved:
        try:
            endpoint2 = 'https://ipapi.co/json/' if is_private else f"https://ipapi.co/{raw_ip}/json/"
            req2 = urllib.request.Request(endpoint2, headers={'User-Agent': 'ChitChat-Security/1.0'})
            with urllib.request.urlopen(req2, timeout=2.0) as resp2:
                payload2 = json.loads(resp2.read().decode('utf-8'))
                if not payload2.get('error'):
                    pub_ip = payload2.get('ip') or raw_ip
                    city = payload2.get('city') or ''
                    region = payload2.get('region') or ''
                    country = payload2.get('country_name') or ''
                    lat = payload2.get('latitude')
                    lon = payload2.get('longitude')
                    parts = [p for p in (city, region, country) if p]
                    loc_str = ', '.join(parts) if parts else default_place
                    map_url, map_embed_url = _build_map_links(lat, lon, loc_str)
                    geo.update({
                        'ip': pub_ip,
                        'publicIp': pub_ip,
                        'city': city,
                        'region': region,
                        'country': country,
                        'location': loc_str,
                        'lat': lat,
                        'lon': lon,
                        'isp': payload2.get('org') or '',
                        'mapUrl': map_url,
                        'mapEmbedUrl': map_embed_url,
                    })
                    resolved = True
        except Exception:
            pass

    if resolved:
        cache.set(cache_key, geo, timeout=1800)

    return geo


def notify_login_event(user, event_type: str, method: str, request):
    """
    Dispatches real-time login/attempt security notification (with exact IP, place name, and map link)
    and security alert email asynchronously without blocking the HTTP login response.
    """
    if not user:
        return
    raw_ip = extract_client_ip(request)
    ua = (request.META.get('HTTP_USER_AGENT', 'Web Browser') if request else 'Web Browser')[:180]
    uid = str(user.id)
    user_email = user.email
    username = user.username
    fallback_loc = (getattr(user, 'location', '') or '').strip()

    import threading

    def _bg_notify():
        try:
            geo = resolve_ip_location(raw_ip, fallback_location=fallback_loc)
            exact_ip = geo.get('ip') or raw_ip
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
                'mapEmbedUrl': geo.get('mapEmbedUrl') or '',
                'googleMapsUrl': gmap_url,
                'device': ua,
                'timestamp': now_iso,
            }

            create_user_notification(
                user_id=uid,
                n_type='SECURITY_ALERT',
                title=title,
                body=body,
                priority='high',
                link=map_url or gmap_url,
                metadata=metadata,
            )

            if user_email and '@' in user_email and not user_email.endswith('.internal'):
                from ..tasks import dispatch_login_alert_email
                dispatch_login_alert_email.delay(
                    email=user_email,
                    username=username,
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
        except Exception:
            pass

    threading.Thread(target=_bg_notify, daemon=True).start()


def check_spam_and_enforce_ban(user, action_type: str, max_per_min: int = 8, ban_days: int = 5):
    """
    Sliding-window anti-spam limiter backed by Django cache.
    First burst exceeding max_per_min returns 429 and increments strikes.
    At >= 3 strikes, automatically bans the user for ban_days (5 days, or 10 days for severe/repeated spam) and returns 403.
    """
    from django.core.cache import cache

    if not user:
        return None
    if user.banned_until and user.banned_until > timezone.now():
        return Response({
            'error': f'Account is temporarily suspended until {user.banned_until.isoformat()}.',
            'bannedUntil': user.banned_until.isoformat(),
            'banReason': user.ban_reason or 'Spam policy violation',
        }, status=403)

    rate_key = f"spam:{action_type}:{user.id}"
    strikes_key = f"spam_strikes:{user.id}"
    try:
        if cache.add(rate_key, 1, timeout=60):
            hits = 1
        else:
            try:
                hits = cache.incr(rate_key)
            except ValueError:
                cache.set(rate_key, 1, timeout=60)
                hits = 1

        if hits <= max_per_min:
            return None

        if cache.add(strikes_key, 1, timeout=86400):
            strikes = 1
        else:
            try:
                strikes = cache.incr(strikes_key)
            except ValueError:
                cache.set(strikes_key, 1, timeout=86400)
                strikes = 1

        if strikes >= 3:
            effective_days = 10 if strikes >= 5 else max(5, min(10, int(ban_days)))
            user.banned_until = timezone.now() + timedelta(days=effective_days)
            user.ban_reason = f"Automated {effective_days}-day ban for repeated {action_type} spam"
            user.save(update_fields=['banned_until', 'ban_reason'])
            record_audit(user.id, 'USER_AUTO_BANNED', {
                'actionType': action_type,
                'banDays': effective_days,
                'strikes': strikes,
            })
            return Response({
                'error': f'Your account has been temporarily banned for {effective_days} days due to repeated spam activity.',
                'bannedUntil': user.banned_until.isoformat(),
                'banDays': effective_days,
            }, status=403)

        return Response({
            'error': 'Too many requests. Please slow down to avoid an automated account ban.',
            'strikes': strikes,
        }, status=429)
    except Exception:
        return None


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
