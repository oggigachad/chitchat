import os
import socket
import json
import io
import urllib.request
import redis
import minio
from prometheus_client import Counter, Gauge, CollectorRegistry, generate_latest, CONTENT_TYPE_LATEST

# Prometheus Metrics
prom_registry = CollectorRegistry()

http_requests_counter = Counter(
    'chitchat_http_requests_total',
    'Total HTTP requests processed by Django backend',
    ['method', 'endpoint', 'status'],
    registry=prom_registry
)

realtime_messages_counter = Counter(
    'chitchat_messages_processed_total',
    'Total chat and community messages dispatched',
    ['type'],
    registry=prom_registry
)

active_websockets_gauge = Gauge(
    'chitchat_active_websocket_connections',
    'Number of active WebSocket & Socket.IO connections',
    registry=prom_registry
)

otp_generated_counter = Counter(
    'chitchat_otp_generated_total',
    'Total OTP verification codes generated',
    ['purpose'],
    registry=prom_registry
)

files_uploaded_counter = Counter(
    'chitchat_files_uploaded_total',
    'Total files uploaded to cloud storage',
    ['status'],
    registry=prom_registry
)


def tcp_ping(host: str, port: int, timeout: float = 1.0) -> bool:
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(timeout)
        result = sock.connect_ex((host, port))
        sock.close()
        return result == 0
    except Exception:
        return False


def get_redis_client():
    redis_host = os.getenv('REDIS_HOST', 'localhost')
    redis_port = int(os.getenv('REDIS_PORT', 6379))
    try:
        r = redis.Redis(host=redis_host, port=redis_port, socket_timeout=1)
        r.ping()
        return r
    except Exception:
        return None


def minio_address() -> tuple[str, int]:
    from urllib.parse import urlsplit

    endpoint = os.getenv('MINIO_ENDPOINT', 'localhost')
    parsed = urlsplit('//' + endpoint)
    port = parsed.port or int(os.getenv('MINIO_API_PORT', os.getenv('MINIO_PORT', '9000')))
    return parsed.hostname or 'localhost', port


def probe_all_docker_infra():
    """
    Probes infrastructure services concurrently (max 0.5s total) with a 15-second Redis/memory cache,
    returning only sanitized boolean health status (never internal hosts, ports, or bucket names).
    """
    from concurrent.futures import ThreadPoolExecutor
    from django.core.cache import cache

    cached = cache.get('infra:probe_status_v2')
    if isinstance(cached, dict):
        return cached

    targets = {
        'postgres': (os.getenv('POSTGRES_HOST', '127.0.0.1'), int(os.getenv('POSTGRES_PORT', 5432))),
        'redis': (os.getenv('REDIS_HOST', '127.0.0.1'), int(os.getenv('REDIS_PORT', 6379))),
        'minio': minio_address(),
        'rabbitmq': (os.getenv('RABBITMQ_HOST', '127.0.0.1'), int(os.getenv('RABBITMQ_PORT', 5672))),
        'opensearch': (os.getenv('OPENSEARCH_HOST', '127.0.0.1'), int(os.getenv('OPENSEARCH_PORT', 9200))),
        'kafka': (os.getenv('KAFKA_HOST', '127.0.0.1'), int(os.getenv('KAFKA_PORT', 9094))),
        'livekit': (os.getenv('LIVEKIT_HOST', '127.0.0.1'), int(os.getenv('LIVEKIT_PORT', 7880))),
        'coturn': (os.getenv('COTURN_HOST', '127.0.0.1'), int(os.getenv('COTURN_PORT', 3478))),
        'clamav': (os.getenv('CLAMAV_HOST', '127.0.0.1'), int(os.getenv('CLAMAV_PORT', 3310))),
    }

    status = {}
    with ThreadPoolExecutor(max_workers=len(targets)) as pool:
        futures = {
            name: pool.submit(tcp_ping, '127.0.0.1' if host == 'localhost' else host, port, 0.5)
            for name, (host, port) in targets.items()
        }
        for name, fut in futures.items():
            try:
                status[name] = {'connected': bool(fut.result(timeout=0.6))}
            except Exception:
                status[name] = {'connected': False}

    status['prometheus'] = {'enabled': True}
    cache.set('infra:probe_status_v2', status, timeout=15)
    return status


def scan_file_clamav(file_bytes: bytes) -> bool:
    """
    Scans file bytes using ClamAV INSTREAM protocol on port 3310.
    Returns True if clean or scanner unavailable; False if infected.
    """
    host = os.getenv('CLAMAV_HOST', 'localhost')
    port = int(os.getenv('CLAMAV_PORT', 3310))
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(2.0)
        sock.connect((host, port))
        sock.sendall(b'zINSTREAM\0')
        chunk_size = 2048
        for i in range(0, len(file_bytes), chunk_size):
            chunk = file_bytes[i:i+chunk_size]
            sock.sendall(len(chunk).to_bytes(4, 'big') + chunk)
        sock.sendall((0).to_bytes(4, 'big'))
        response = sock.recv(1024).decode('utf-8', errors='ignore')
        sock.close()
        if 'FOUND' in response:
            return False
        return True
    except Exception:
        # Fail closed in production when ClamAV is unreachable; allow in local dev
        if os.getenv('APP_ENV', 'development').lower() == 'production':
            return False
        return True


def get_minio_client():
    """
    Initializes and returns a MinIO client connected to docker minio container.
    """
    host, port = minio_address()
    endpoint = f"[{host}]:{port}" if ":" in host else f"{host}:{port}"
    access_key = os.getenv('MINIO_ROOT_USER', 'chitchat_minio')
    secret_key = os.getenv('MINIO_ROOT_PASSWORD', 'chitchat_minio_secret_2026')
    try:
        import urllib3
        client = minio.Minio(
            endpoint,
            access_key=access_key,
            secret_key=secret_key,
            secure=False,
            http_client=urllib3.PoolManager(timeout=urllib3.Timeout(connect=2, read=15), retries=False)
        )
        return client
    except Exception as e:
        print(f"[MinIO] Failed to initialize client: {e}")
        return None


def upload_bytes_to_minio(file_bytes: bytes, filename: str, content_type: str = 'application/octet-stream') -> str:
    """
    Back up the local upload to MinIO and return its Django URL.
    Refuse to publish unconfirmed writes.
    """
    client = get_minio_client()
    bucket_name = os.getenv('MINIO_BUCKET', 'chitchat-media')
    if not client:
        raise OSError('Object storage unavailable')

    try:
        if not client.bucket_exists(bucket_name):
            client.make_bucket(bucket_name)
        stream = io.BytesIO(file_bytes)
        client.put_object(
            bucket_name=bucket_name,
            object_name=filename,
            data=stream,
            length=len(file_bytes),
            content_type=content_type
        )
        return f"/uploads/{filename}"
    except Exception as e:
        raise OSError('Object storage write failed') from e


def index_opensearch(index_name: str, doc_id: str, doc_body: dict):
    """
    Indexes document into OpenSearch container at http://localhost:9200.
    """
    try:
        os_url = os.getenv('OPENSEARCH_URL', f"http://{os.getenv('OPENSEARCH_HOST', 'localhost')}:{os.getenv('OPENSEARCH_PORT', 9200)}").rstrip('/')
        url = f"{os_url}/{index_name}/_doc/{doc_id}"
        data = json.dumps(doc_body).encode('utf-8')
        req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json'}, method='PUT')
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            return resp.status in (200, 201)
    except Exception as e:
        print(f"[OpenSearch] Index error: {e}")
        return False


def publish_kafka_event(topic: str, key: str, payload: dict):
    """
    Enqueues domain event into PostgreSQL TransactionalOutbox for batched, reliable
    Celery Beat relay to Apache Kafka (zero per-event thread or TCP producer spawning).
    """
    try:
        from .models import TransactionalOutbox
        clean_payload = json.loads(json.dumps(payload, default=str)) if isinstance(payload, (dict, list)) else {}
        TransactionalOutbox.objects.create(
            topic=topic or 'chitchat-social-events',
            key=str(key or 'sys')[:255],
            payload=clean_payload,
        )
    except Exception:
        import logging
        logging.getLogger(__name__).exception('Could not persist Kafka event for %s', topic)
        raise
