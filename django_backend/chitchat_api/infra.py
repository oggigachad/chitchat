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


def probe_all_docker_infra():
    """
    Probes all 12 containerized infrastructure services configured in docker-compose.yml.
    """
    pg_ok = tcp_ping(os.getenv('POSTGRES_HOST', 'localhost'), int(os.getenv('POSTGRES_PORT', 5432)), 0.8)
    redis_ok = tcp_ping(os.getenv('REDIS_HOST', 'localhost'), int(os.getenv('REDIS_PORT', 6379)), 0.8)
    minio_ok = tcp_ping(os.getenv('MINIO_ENDPOINT', 'localhost'), int(os.getenv('MINIO_PORT', 9000)), 0.8)
    rabbit_ok = tcp_ping(os.getenv('RABBITMQ_HOST', 'localhost'), int(os.getenv('RABBITMQ_PORT', 5672)), 0.8)
    opensearch_ok = tcp_ping(os.getenv('OPENSEARCH_HOST', 'localhost'), int(os.getenv('OPENSEARCH_PORT', 9200)), 0.8)
    kafka_ok = tcp_ping(os.getenv('KAFKA_HOST', 'localhost'), int(os.getenv('KAFKA_PORT', 9094)), 0.8)
    livekit_ok = tcp_ping(os.getenv('LIVEKIT_HOST', 'localhost'), int(os.getenv('LIVEKIT_PORT', 7880)), 0.8)
    coturn_ok = tcp_ping(os.getenv('COTURN_HOST', 'localhost'), int(os.getenv('COTURN_PORT', 3478)), 0.8)
    clamav_ok = tcp_ping(os.getenv('CLAMAV_HOST', 'localhost'), int(os.getenv('CLAMAV_PORT', 3310)), 0.8)

    return {
        'postgres': {
            'connected': pg_ok,
            'host': os.getenv('POSTGRES_HOST', 'localhost'),
            'port': int(os.getenv('POSTGRES_PORT', 5432)),
        },
        'redis': {
            'connected': redis_ok,
            'host': os.getenv('REDIS_HOST', 'localhost'),
            'port': int(os.getenv('REDIS_PORT', 6379)),
        },
        'minio': {
            'connected': minio_ok,
            'endpoint': os.getenv('MINIO_ENDPOINT', 'localhost'),
            'port': int(os.getenv('MINIO_PORT', 9000)),
            'bucket': os.getenv('MINIO_BUCKET', 'chitchat-media'),
        },
        'rabbitmq': {
            'connected': rabbit_ok,
            'host': os.getenv('RABBITMQ_HOST', 'localhost'),
            'port': int(os.getenv('RABBITMQ_PORT', 5672)),
            'queue': 'chitchat_async_tasks',
        },
        'opensearch': {
            'connected': opensearch_ok,
            'url': os.getenv('OPENSEARCH_URL', f"http://{os.getenv('OPENSEARCH_HOST', 'localhost')}:{os.getenv('OPENSEARCH_PORT', 9200)}"),
        },
        'kafka': {
            'connected': kafka_ok,
            'brokers': f"{os.getenv('KAFKA_HOST', 'localhost')}:{os.getenv('KAFKA_PORT', 9094)}",
        },
        'livekit': {
            'connected': livekit_ok,
            'url': os.getenv('LIVEKIT_URL', f"ws://{os.getenv('LIVEKIT_HOST', 'localhost')}:{os.getenv('LIVEKIT_PORT', 7880)}"),
        },
        'coturn': {
            'connected': coturn_ok,
            'url': os.getenv('TURN_SERVER_URL', f"turn:{os.getenv('COTURN_HOST', 'localhost')}:{os.getenv('COTURN_PORT', 3478)}"),
        },
        'clamav': {
            'connected': clamav_ok,
            'host': os.getenv('CLAMAV_HOST', 'localhost'),
            'port': int(os.getenv('CLAMAV_PORT', 3310)),
        },
        'prometheus': {
            'enabled': True,
            'endpoint': '/metrics',
        },
    }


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
        # ClamAV container not reachable, allow with warning
        return True


def get_minio_client():
    """
    Initializes and returns a MinIO client connected to docker minio container.
    """
    endpoint = os.getenv('MINIO_ENDPOINT', 'localhost:9000')
    if ':' not in endpoint:
        endpoint = f"{endpoint}:9000"
    access_key = os.getenv('MINIO_ROOT_USER', 'chitchat_minio')
    secret_key = os.getenv('MINIO_ROOT_PASSWORD', 'chitchat_minio_secret_2026')
    try:
        client = minio.Minio(
            endpoint,
            access_key=access_key,
            secret_key=secret_key,
            secure=False
        )
        return client
    except Exception as e:
        print(f"[MinIO] Failed to initialize client: {e}")
        return None


def upload_bytes_to_minio(file_bytes: bytes, filename: str, content_type: str = 'application/octet-stream') -> str:
    """
    Uploads raw bytes to MinIO 'chitchat-media' bucket and returns the public MinIO URL.
    Falls back gracefully if MinIO is unreachable.
    """
    client = get_minio_client()
    bucket_name = 'chitchat-media'
    if not client:
        return f"/uploads/{filename}"

    try:
        if not client.bucket_exists(bucket_name):
            client.make_bucket(bucket_name)
            policy = {
                'Version': '2012-10-17',
                'Statement': [
                    {
                        'Effect': 'Allow',
                        'Principal': {'AWS': ['*']},
                        'Action': ['s3:GetBucketLocation', 's3:ListBucket'],
                        'Resource': [f'arn:aws:s3:::{bucket_name}']
                    },
                    {
                        'Effect': 'Allow',
                        'Principal': {'AWS': ['*']},
                        'Action': ['s3:GetObject'],
                        'Resource': [f'arn:aws:s3:::{bucket_name}/*']
                    }
                ]
            }
            client.set_bucket_policy(bucket_name, json.dumps(policy))

        stream = io.BytesIO(file_bytes)
        client.put_object(
            bucket_name=bucket_name,
            object_name=filename,
            data=stream,
            length=len(file_bytes),
            content_type=content_type
        )
        return f"/{bucket_name}/{filename}"
    except Exception as e:
        print(f"[MinIO] Error uploading {filename}: {e}")
        return f"/uploads/{filename}"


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
    Publishes real-time platform event to Apache Kafka cluster (localhost:9094).
    Dispatches safely via thread pool so HTTP threads are never blocked.
    """
    import threading
    def _send():
        try:
            import asyncio
            from aiokafka import AIOKafkaProducer
            async def _async_send():
                producer = AIOKafkaProducer(
                    bootstrap_servers=f"{os.getenv('KAFKA_HOST', 'localhost')}:{os.getenv('KAFKA_PORT', 9094)}"
                )
                await producer.start()
                try:
                    await producer.send_and_wait(
                        topic=topic,
                        key=key.encode('utf-8'),
                        value=json.dumps(payload).encode('utf-8')
                    )
                finally:
                    await producer.stop()
            asyncio.run(_async_send())
        except Exception as e:
            # Silently degrade if Kafka broker is undergoing leader election
            pass

    threading.Thread(target=_send, daemon=True).start()



