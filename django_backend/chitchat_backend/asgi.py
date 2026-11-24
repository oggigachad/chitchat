import os
import django
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'chitchat_backend.settings')
django.setup()

django_http_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter
from chitchat_api.sio import sio
import socketio

# Protocol router for Channels HTTP and WebSockets
channels_app = ProtocolTypeRouter({
    "http": django_http_app,
})

# Top-level ASGI application: mounts Python Socket.IO server at /socket.io/
# and forwards all other requests to Django Channels
application = socketio.ASGIApp(sio, other_asgi_app=channels_app)
