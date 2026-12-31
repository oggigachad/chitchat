import ipaddress
import os
from django.utils import timezone
from django.http import HttpResponse
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..infra import (
    probe_all_docker_infra, prom_registry,
    generate_latest, CONTENT_TYPE_LATEST
)
from .common import require_auth


@api_view(['GET'])
@require_auth
def infra_status(request):
    """
    Returns cached health status of infrastructure services to authenticated users
    without leaking internal hostnames, ports, or credentials.
    """
    from django.core.cache import cache
    services = dict(probe_all_docker_infra())
    services['outbox'] = {'lastRun': cache.get('outbox:worker:last_run')}
    return Response({
        'services': services,
        'timestamp': timezone.now().isoformat()
    })


def metrics_view(request):
    """
    Prometheus metrics scraping endpoint — requires METRICS_TOKEN bearer auth or Django staff auth.
    """
    import secrets
    expected_token = os.getenv('METRICS_TOKEN', '').strip()
    auth = request.headers.get('Authorization', '')
    allowed = False

    if expected_token and auth.startswith('Bearer '):
        allowed = secrets.compare_digest(auth[7:].strip(), expected_token)
    elif getattr(request, 'user', None) and request.user.is_authenticated and request.user.is_staff:
        allowed = True
    elif not expected_token and os.getenv('APP_ENV', 'development').lower() != 'production':
        remote_addr = (request.META.get('REMOTE_ADDR') or '').strip()
        try:
            allowed = ipaddress.ip_address(remote_addr).is_loopback
        except Exception:
            allowed = remote_addr in ('127.0.0.1', '::1')

    if not allowed:
        return HttpResponse(status=403)

    data = generate_latest(prom_registry)
    return HttpResponse(data, content_type=CONTENT_TYPE_LATEST)
