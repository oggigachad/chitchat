import os
import uuid
from datetime import datetime
from rest_framework.decorators import api_view, parser_classes
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response

from ..models import CloudFile, CloudFolder
from ..infra import (
    scan_file_clamav, files_uploaded_counter,
    upload_bytes_to_minio, index_opensearch
)
from ..sio import emit_event_sync
from ..tasks import async_clamav_scan
from .common import require_auth, UPLOADS_DIR


ALLOWED_EXTENSIONS = {
    '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp',
    '.mp4', '.mov', '.webm', '.m4v',
    '.pdf', '.txt', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.mp3', '.wav', '.ogg', '.m4a', '.svg'
}
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB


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

    # ClamAV Antivirus Scan
    file_bytes = uploaded.read()
    uploaded.seek(0)
    is_clean = scan_file_clamav(file_bytes)
    if not is_clean:
        return Response({'error': 'Malware detected by ClamAV. Upload rejected.'}, status=400)

    safe_name = f"{int(datetime.utcnow().timestamp())}-{uuid.uuid4().hex[:8]}{ext}"
    dest_path = os.path.join(UPLOADS_DIR, safe_name)

    with open(dest_path, 'wb+') as destination:
        for chunk in uploaded.chunks():
            destination.write(chunk)

    # Upload to MinIO S3 Object Storage Container (backed by /uploads/ canonical route)
    upload_bytes_to_minio(file_bytes, safe_name, uploaded.content_type or 'application/octet-stream')
    file_url = f"/uploads/{safe_name}"

    cloud_file = CloudFile.objects.create(
        id=str(uuid.uuid4()),
        original_name=uploaded.name,
        filename=safe_name,
        url=file_url,
        size=uploaded.size,
        mime_type=uploaded.content_type or 'application/octet-stream',
        uploaded_by=user.id
    )

    # Index into OpenSearch Container
    try:
        index_opensearch('chitchat-files', cloud_file.id, {
            'name': uploaded.name,
            'url': file_url,
            'size': uploaded.size,
            'uploaded_by': user.username
        })
    except Exception:
        pass

    # Asynchronous task dispatch via Celery / RabbitMQ
    try:
        async_clamav_scan.delay(dest_path)
    except Exception:
        pass

    files_uploaded_counter.labels(status='success').inc()
    emit_event_sync('files:updated', {}, room=f"user:{user.id}")
    return Response({'file': cloud_file.to_dict()})


@api_view(['GET'])
@require_auth
def get_files(request):
    user = request.user_obj
    files = [f.to_dict() for f in CloudFile.objects.filter(uploaded_by=user.id).order_by('-created_at')]
    folders = [f.to_dict() for f in CloudFolder.objects.filter(created_by=user.id).order_by('-created_at')]
    return Response({'files': files, 'folders': folders})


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
    file_obj.delete()
    emit_event_sync('files:updated', {}, room=f"user:{user.id}")
    return Response({'success': True})
