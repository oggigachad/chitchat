import asyncio
from django.http import StreamingHttpResponse
import os
import mimetypes
from django.contrib import admin
from django.urls import path, include, re_path
from django.shortcuts import redirect
from django.http import FileResponse, HttpResponse
from chitchat_api.views import metrics_view
from chitchat_api.views.common import UPLOADS_DIR
from chitchat_api.admin_analytics import admin_analytics_view

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
DEFAULT_AVATAR_PATH = os.path.join(BASE_DIR, 'public', 'default_avatar.svg')
os.makedirs(UPLOADS_DIR, exist_ok=True)

MINIO_ENDPOINT = os.getenv('MINIO_PUBLIC_URL', f"http://{os.getenv('MINIO_ENDPOINT', '127.0.0.1')}:{os.getenv('MINIO_API_PORT', 9000)}")


def default_avatar_view(request):
    if os.path.exists(DEFAULT_AVATAR_PATH):
        return FileResponse(open(DEFAULT_AVATAR_PATH, 'rb'), content_type='image/svg+xml')
    return HttpResponse(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><rect width="120" height="120" fill="#241B4B" rx="60"/><circle cx="60" cy="46" r="22" fill="#8E92B2"/><path d="M26 102c0-18.778 15.222-34 34-34s34 15.222 34 34v6H26v-6z" fill="#8E92B2"/></svg>',
        content_type='image/svg+xml'
    )


async def stream_upload(filename):
    with open(filename, 'rb') as source:
        while chunk := await asyncio.to_thread(source.read, 65536):
            yield chunk


def media_redirect(request, path):
    if path.lower().startswith('drive-'):
        return HttpResponse(status=404)
    return serve_upload(request, path)


def serve_upload(request, path):
    """
    Serves uploaded media safely with strict canonical path-traversal prevention
    and sandboxed response headers so uploaded content cannot execute scripts.
    """
    safe_rel = os.path.basename(path or '')
    if not safe_rel or safe_rel in ('.', '..') or '/' in path or '\\' in path or '..' in path:
        return HttpResponse(status=404)

    real_uploads = os.path.realpath(UPLOADS_DIR)
    real_target = os.path.realpath(os.path.join(real_uploads, safe_rel))
    if not real_target.startswith(real_uploads + os.sep):
        return HttpResponse(status=404)

    if os.path.exists(real_target) and os.path.isfile(real_target):
        content_type, _ = mimetypes.guess_type(real_target)
        if content_type == 'image/svg+xml':
            content_type = 'application/octet-stream'
        if hasattr(request, 'scope'):
            resp = StreamingHttpResponse(stream_upload(real_target), content_type=content_type or 'application/octet-stream')
            resp['Content-Length'] = os.path.getsize(real_target)
        else:
            resp = FileResponse(open(real_target, 'rb'), content_type=content_type or 'application/octet-stream')
        resp['Content-Security-Policy'] = "sandbox"
        resp['X-Content-Type-Options'] = "nosniff"
        resp['Cache-Control'] = "public, max-age=86400, immutable"
        return resp

    try:
        from chitchat_api.infra import get_minio_client
        client = get_minio_client()
        bucket = os.getenv('MINIO_BUCKET', 'chitchat-media')
        if client:
            obj = client.get_object(bucket, safe_rel)
            try:
                data = obj.read()
            finally:
                obj.close()
                obj.release_conn()
            content_type, _ = mimetypes.guess_type(safe_rel)
            if content_type == 'image/svg+xml':
                content_type = 'application/octet-stream'
            resp = HttpResponse(data, content_type=content_type or 'application/octet-stream')
            resp['Content-Security-Policy'] = "sandbox"
            resp['X-Content-Type-Options'] = "nosniff"
            return resp
    except Exception:
        pass

    return HttpResponse(status=404)


def readiness(request):
    from django.db import connection
    from django.core.cache import cache
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
        cache.get('readiness')
    except Exception:
        return HttpResponse(status=503)
    return HttpResponse('ready')


urlpatterns = [
    path('readyz', readiness),
    path('admin/analytics/', admin_analytics_view, name='admin_analytics'),
    path('admin/', admin.site.urls),
    path('api/', include('chitchat_api.urls')),
    path('metrics', metrics_view, name='metrics'),
    path('default_avatar.svg', default_avatar_view, name='default_avatar'),
    path('uploads/default_avatar.svg', default_avatar_view, name='uploads_default_avatar'),
    re_path(r'^uploads/(?P<path>.*)$', media_redirect),
    re_path(r'^chitchat-media/(?P<path>.*)$', media_redirect),
]
