import os
import mimetypes
from django.contrib import admin
from django.urls import path, include, re_path
from django.shortcuts import redirect
from django.http import FileResponse, HttpResponse
from chitchat_api.views import metrics_view
from chitchat_api.admin_analytics import admin_analytics_view

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
UPLOADS_DIR = os.path.join(BASE_DIR, 'uploads')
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


def media_redirect(request, path):
    """
    Serves local files directly if present; otherwise streams from MinIO container
    so media works identically on both localhost and Cloudflare Tunnel (no 127.0.0.1 redirect).
    """
    local_file = os.path.join(UPLOADS_DIR, path)
    if os.path.exists(local_file) and os.path.isfile(local_file):
        content_type, _ = mimetypes.guess_type(local_file)
        return FileResponse(open(local_file, 'rb'), content_type=content_type or 'application/octet-stream')

    try:
        from chitchat_api.infra import get_minio_client
        client = get_minio_client()
        bucket = os.getenv('MINIO_BUCKET', 'chitchat-media')
        if client:
            obj = client.get_object(bucket, path)
            data = obj.read()
            obj.close()
            obj.release_conn()
            content_type, _ = mimetypes.guess_type(path)
            return HttpResponse(data, content_type=content_type or 'application/octet-stream')
    except Exception:
        pass

    return HttpResponse(status=404)


urlpatterns = [
    path('wecanseeyourname', admin_analytics_view, name='admin_analytics_custom_noslash'),
    path('wecanseeyourname/', admin_analytics_view, name='admin_analytics_custom'),
    path('admin/analytics/', admin_analytics_view, name='admin_analytics'),
    path('admin/', admin.site.urls),
    path('api/', include('chitchat_api.urls')),
    path('metrics', metrics_view, name='metrics'),
    path('default_avatar.svg', default_avatar_view, name='default_avatar'),
    path('uploads/default_avatar.svg', default_avatar_view, name='uploads_default_avatar'),
    re_path(r'^uploads/(?P<path>.*)$', media_redirect),
    re_path(r'^chitchat-media/(?P<path>.*)$', media_redirect),
]
