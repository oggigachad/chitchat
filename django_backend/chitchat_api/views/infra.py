from django.utils import timezone
from django.http import HttpResponse
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..infra import (
    probe_all_docker_infra, prom_registry,
    generate_latest, CONTENT_TYPE_LATEST
)


@api_view(['GET'])
def infra_status(request):
    """
    Returns real-time connection status matrix of all 12 Docker infrastructure containers.
    """
    services = probe_all_docker_infra()
    return Response({
        'architecture': 'Host Frontend + Host Django Backend -> Dockerized Infrastructure',
        'framework': 'Django 5 + Django REST Framework + Django Channels + Celery',
        'services': services,
        'timestamp': timezone.now().isoformat()
    })


def metrics_view(request):
    """
    Prometheus metrics scraping endpoint.
    """
    data = generate_latest(prom_registry)
    return HttpResponse(data, content_type=CONTENT_TYPE_LATEST)
