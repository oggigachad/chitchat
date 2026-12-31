import os
import socket
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent

# Load root .env file if present
load_dotenv(ROOT_DIR / '.env')

EMAIL_HOST = 'smtp.gmail.com'
EMAIL_PORT = 587
EMAIL_USE_TLS = True
EMAIL_TIMEOUT = 10
EMAIL_HOST_USER = os.getenv('GMAIL_ADDRESS', '').strip()
EMAIL_HOST_PASSWORD = ''.join(os.getenv('GMAIL_APP_PASSWORD', '').split())
DEFAULT_FROM_EMAIL = f'ChitChat <{EMAIL_HOST_USER}>'

_IS_PROD = os.getenv('APP_ENV', 'development').lower() == 'production'
DEBUG = os.getenv('DJANGO_DEBUG', 'False' if _IS_PROD else 'True').lower() in ('true', '1', 'yes')

SECRET_KEY = os.getenv('DJANGO_SECRET_KEY', '' if not DEBUG else 'django-insecure-chitchat-dev-only-key')
if not DEBUG and (len(SECRET_KEY) < 32 or SECRET_KEY.startswith('django-insecure')):
    raise RuntimeError('Production requires a strong DJANGO_SECRET_KEY (32+ chars).')

ALLOWED_HOSTS = [
    h.strip()
    for h in os.getenv('ALLOWED_HOSTS', 'localhost,127.0.0.1,0.0.0.0,chitchat-api,host.docker.internal').split(',')
    if h.strip()
]
if DEBUG and '*' not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.extend(['localhost', '127.0.0.1', 'testserver', '.trycloudflare.com'])

# Application definition
INSTALLED_APPS = [
    'daphne',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'corsheaders',
    'channels',
    'chitchat_api',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'chitchat_backend.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'chitchat_backend.wsgi.application'
ASGI_APPLICATION = 'chitchat_backend.asgi.application'

# Database Configuration: Strictly connect to configured PostgreSQL container (.env)
# Use 127.0.0.1 instead of 'localhost' on Windows to avoid 2-second IPv6 (::1) TCP fallback delay
_pg_host = os.getenv('POSTGRES_HOST', '127.0.0.1')
if _pg_host == 'localhost':
    _pg_host = '127.0.0.1'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.getenv('POSTGRES_DB', 'chitchat_db'),
        'USER': os.getenv('POSTGRES_USER', 'chitchat'),
        'PASSWORD': os.getenv('POSTGRES_PASSWORD', 'chitchat_secret_2026'),
        'HOST': _pg_host,
        'PORT': str(os.getenv('POSTGRES_PORT', '5432')),
        'CONN_MAX_AGE': 600,
    }
}

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Security & Hardening Headers (FinalRecon & Agent Security Standards)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
X_FRAME_OPTIONS = 'DENY'
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'
if not DEBUG:
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

# CORS Configuration (strict allowlist; no wildcard *.trycloudflare.com)
CORS_ALLOW_ALL_ORIGINS = False
_extra_origins = [
    o.strip().rstrip('/')
    for o in os.getenv('CORS_ALLOWED_ORIGINS', os.getenv('FRONTEND_URL', '')).split(',')
    if o.strip()
]
CORS_ALLOWED_ORIGINS = list(dict.fromkeys([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:4000',
    'http://127.0.0.1:4000',
    *_extra_origins,
]))
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = list(CORS_ALLOWED_ORIGINS)

# Django REST Framework
REST_FRAMEWORK = {
    'DEFAULT_PARSER_CLASSES': [
        'rest_framework.parsers.JSONParser',
        'rest_framework.parsers.FormParser',
        'rest_framework.parsers.MultiPartParser',
    ],
    'DEFAULT_RENDERER_CLASSES': [
        'rest_framework.renderers.JSONRenderer',
    ],
}

# Channels, Cache & Celery Configuration (declarative; zero import-time TCP blocking probes)
_redis_host = os.getenv('REDIS_HOST', '127.0.0.1')
if _redis_host == 'localhost':
    _redis_host = '127.0.0.1'
_redis_port = int(os.getenv('REDIS_PORT', 6379))
CHAT_REDIS_URL = os.getenv('REDIS_URL', f"redis://{_redis_host}:{_redis_port}/2")

if os.getenv('DISABLE_REDIS_CACHE', '').lower() in ('1', 'true', 'yes'):
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        }
    }
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.redis.RedisCache',
            'LOCATION': CHAT_REDIS_URL,
        }
    }

CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels_redis.core.RedisChannelLayer',
        'CONFIG': {
            'hosts': [(_redis_host, _redis_port)],
        },
    },
}

CELERY_BROKER_URL = os.getenv('CELERY_BROKER_URL') or os.getenv('RABBITMQ_URL') or f"redis://{_redis_host}:{_redis_port}/1"
CELERY_RESULT_BACKEND = f"redis://{_redis_host}:{_redis_port}/0"
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_BEAT_SCHEDULE = {
    'expire-shares-and-calls': {'task': 'tasks.expire_shares_and_calls', 'schedule': 60.0},
    'expire-socket-presence': {'task': 'tasks.expire_presence', 'schedule': 30.0},
    'relay-transactional-outbox-every-5s': {
        'task': 'tasks.relay_transactional_outbox',
        'schedule': 5.0,
    },
}

# Media & Uploads
MEDIA_URL = '/uploads/'
MEDIA_ROOT = ROOT_DIR / 'uploads'
os.makedirs(MEDIA_ROOT, exist_ok=True)
