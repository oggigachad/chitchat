import os
import uuid
from datetime import datetime, timedelta
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from django.core import signing
from django.utils import timezone
from django.utils.http import content_disposition_header
from django.db import transaction
from rest_framework.decorators import api_view, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from ..models import CloudFile, CloudFolder
from ..infra import (
    scan_file_clamav, files_uploaded_counter,
    upload_bytes_to_minio, get_minio_client
)
from ..sio import emit_event_sync
from ..tasks import async_opensearch_index
from .common import require_auth


ALLOWED_EXTENSIONS = {
    '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp',
    '.mp4', '.mov', '.webm', '.m4v',
    '.pdf', '.txt', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.mp3', '.wav', '.ogg', '.m4a'
}
BLOCKED_MIME_TYPES = {
    'image/svg+xml', 'text/html', 'application/xhtml+xml',
    'application/javascript', 'text/javascript', 'application/x-executable',
}
MAGIC_SIGNATURES = {
    '.jpg': (b'\xff\xd8\xff',),
    '.jpeg': (b'\xff\xd8\xff',),
    '.png': (b'\x89PNG\r\n\x1a\n',),
    '.gif': (b'GIF87a', b'GIF89a'),
    '.bmp': (b'BM',),
    '.pdf': (b'%PDF-',),
    '.webm': (b'\x1a\x45\xdf\xa3',),
    '.ogg': (b'OggS',),
    '.wav': (b'RIFF',),
    '.webp': (b'RIFF',),
    '.docx': (b'PK\x03\x04',),
    '.xlsx': (b'PK\x03\x04',),
    '.pptx': (b'PK\x03\x04',),
}
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB


def _validate_magic_bytes(ext: str, content_type: str, head: bytes) -> bool:
    if (content_type or '').split(';')[0].strip().lower() in BLOCKED_MIME_TYPES:
        return False
    if not head or (ext == '.wav' and head[8:12] != b'WAVE'):
        return False
    sigs = MAGIC_SIGNATURES.get(ext)
    if sigs:
        if not any(head.startswith(sig) for sig in sigs):
            return False
        if ext == '.webp' and head[8:12] != b'WEBP':
            return False
    if ext in ('.mp4', '.mov', '.m4v', '.m4a'):
        if head[4:8] not in (b'ftyp', b'moov', b'mdat', b'wide', b'free'):
            return False
    return True


@api_view(['POST'])
@parser_classes([MultiPartParser, FormParser])
@require_auth
def upload_file(request):
    user = request.user_obj
    uploaded = request.FILES.get('file')
    if not uploaded:
        return Response({'error': 'No file uploaded'}, status=400)

    if uploaded.size > MAX_FILE_SIZE:
        return Response({'error': 'File exceeds maximum upload size of 50MB.'}, status=400)

    ext = os.path.splitext(uploaded.name)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return Response({
            'error': f'Unsupported file extension "{ext}". Allowed: images, videos, audio, and documents.'
        }, status=400)

    # Magic-byte / MIME validation & ClamAV Antivirus Scan
    file_bytes = uploaded.read()
    uploaded.seek(0)
    if not _validate_magic_bytes(ext, uploaded.content_type or '', file_bytes[:16]):
        return Response({'error': 'File content does not match its extension or uses a disallowed MIME type.'}, status=400)
    is_clean = scan_file_clamav(file_bytes)
    if not is_clean:
        return Response({'error': 'Malware detected or antivirus scanner unavailable. Upload rejected.'}, status=400)

    private = request.data.get('drive') == '1'
    compression = request.data.get('compression', 'none')
    original = uploaded.name
    mime = uploaded.content_type or 'application/octet-stream'
    if compression == 'zip' and private:
        buf = BytesIO()
        with ZipFile(buf, 'w', compression=ZIP_DEFLATED) as archive:
            archive.writestr(original, file_bytes)
        file_bytes = buf.getvalue()
        if len(file_bytes) > MAX_FILE_SIZE:
            return Response({'error':'Archive exceeds 50 MB.'}, status=400)
        original = original[:251] + '.zip'
        mime, ext = 'application/zip', '.zip'
    elif compression == 'image' and private:
        if ext in ('.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif'):
            from PIL import Image, ImageOps
            try:
                with Image.open(BytesIO(file_bytes)) as image:
                    if image.width * image.height > 20_000_000:
                        return Response({'error':'Choose original upload for images over 20 megapixels.'}, status=400)
                    if not getattr(image, 'is_animated', False):
                        buf = BytesIO()
                        ImageOps.exif_transpose(image).convert('RGBA').save(buf, 'WEBP', quality=82)
                        if buf.tell() < len(file_bytes):
                            file_bytes = buf.getvalue()
                            original = os.path.splitext(original)[0][:250] + '.webp'
                            mime, ext = 'image/webp', '.webp'
            except (OSError, ValueError, Image.DecompressionBombError):
                return Response({'error':'Unable to optimize this image.'}, status=400)
    elif compression != 'none':
        return Response({'error':'Unsupported compression option.'}, status=400)
    prefix = 'drive-' if private else ''
    safe_name = f"{prefix}{int(datetime.utcnow().timestamp())}-{uuid.uuid4().hex}{ext}"

    # A URL becomes usable on every worker only after the object write succeeds.
    try:
        upload_bytes_to_minio(file_bytes, safe_name, mime)
    except OSError:
        return Response({'error':'Storage unavailable. Please retry your upload.'}, status=503)
    file_url = f"/uploads/{safe_name}"

    folder_id = (request.data.get('folderId') or '').strip()
    if folder_id == 'root':
        folder_id = ''

    cloud_file = CloudFile.objects.create(
        id=str(uuid.uuid4()),
        original_name=original,
        filename=safe_name,
        url=file_url,
        size=len(file_bytes),
        mime_type=mime,
        folder_id=folder_id or None,
        uploaded_by=user.id
    )

    # Index into OpenSearch asynchronously via Celery (non-blocking if broker is unavailable)
    def _enqueue_index():
        try:
            async_opensearch_index.delay('chitchat-files', cloud_file.id, {
                'name': original,
                'url': file_url,
                'size': len(file_bytes),
                'uploaded_by': user.username
            })
        except Exception:
            pass
    import threading
    if not private:
        threading.Thread(target=_enqueue_index, daemon=True).start()

    files_uploaded_counter.labels(status='success').inc()
    emit_event_sync('files:updated', {}, room=f"user:{user.id}")
    return Response({'file': cloud_file.to_dict()})


@api_view(['GET'])
@require_auth
def get_files(request):
    user = request.user_obj
    files = [f.to_dict() for f in CloudFile.objects.filter(uploaded_by=user.id).order_by('-created_at')[:200]]
    folders = [f.to_dict() for f in CloudFolder.objects.filter(created_by=user.id).order_by('-created_at')[:200]]
    from django.db.models import Sum
    used = CloudFile.objects.filter(uploaded_by=user.id).aggregate(total=Sum('size'))['total'] or 0
    return Response({'files': files, 'folders': folders, 'storageUsedBytes': used})


@api_view(['POST'])
@require_auth
def create_folder(request):
    user = request.user_obj
    name = request.data.get('name', 'New Folder')
    folder = CloudFolder.objects.create(
        id=str(uuid.uuid4()),
        name=name,
        created_by=user.id
    )
    emit_event_sync('files:updated', {}, room=f"user:{user.id}")
    return Response({'folder': folder.to_dict()})


@api_view(['DELETE'])
@require_auth
def delete_file(request, file_id):
    user = request.user_obj
    file_obj = CloudFile.objects.filter(id=file_id).first()
    if not file_obj:
        return Response({'error': 'File not found'}, status=404)
    if str(file_obj.uploaded_by) != str(user.id):
        return Response({'error': 'Forbidden: You cannot delete another user\'s files'}, status=403)
    if file_obj.filename.startswith('drive-'):
        try:
            get_minio_client().remove_object(os.getenv('MINIO_BUCKET','chitchat-media'), file_obj.filename)
        except Exception:
            return Response({'error':'Storage unavailable. Please retry deletion.'}, status=503)
    file_obj.delete()
    emit_event_sync('files:updated', {}, room=f"user:{user.id}")
    return Response({'success': True})


@api_view(['POST', 'DELETE'])
@require_auth
@transaction.atomic
def share_file(request, file_id):
    item = CloudFile.objects.select_for_update().filter(pk=file_id, uploaded_by=request.user_obj.pk).first()
    if not item:
        return Response({'error':'File unavailable'}, status=404)
    result = {}
    if request.method == 'DELETE':
        item.share_token = item.share_expires = None
    else:
        minutes = request.data.get('minutes')
        if type(minutes) is not int or minutes not in (15, 60, 1440, 10080):
            return Response({'error':'Choose a supported lifetime'}, status=400)
        item.share_token = uuid.uuid4()
        item.share_expires = timezone.now() + timedelta(minutes=minutes)
        result = {'url':f'/api/shared/{item.share_token}', 'expires':item.share_expires.isoformat()}
    item.save(update_fields=['share_token','share_expires'])
    transaction.on_commit(lambda: emit_event_sync('files:updated', {}, room=f'user:{item.uploaded_by}'))
    return Response(result, headers={'Cache-Control':'private, no-store'})


def deliver(request, item, attachment):
    from chitchat_backend.urls import serve_upload
    if not item:
        return Response(status=404)
    response = serve_upload(request, item.filename)
    response['Cache-Control'] = 'private, no-store'
    response['Referrer-Policy'] = 'no-referrer'
    response['Content-Disposition'] = content_disposition_header(attachment, item.original_name)
    return response


@api_view(['GET'])
def preview_file(request, file_id):
    try:
        ticket = signing.loads(request.GET.get('ticket',''), salt='drive-preview', max_age=3600)
    except signing.BadSignature:
        return Response(status=403)
    if ticket != file_id:
        return Response(status=403)
    return deliver(request, CloudFile.objects.filter(pk=file_id).first(), False)


@api_view(['GET'])
def shared_file(request, token):
    item = CloudFile.objects.filter(share_token=token, share_expires__gt=timezone.now()).first()
    return deliver(request, item, True)
