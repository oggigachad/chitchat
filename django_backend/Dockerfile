FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app/django_backend
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home chat && mkdir -p uploads /app/uploads && chown chat uploads /app/uploads
COPY chitchat_api ./chitchat_api
COPY chitchat_backend ./chitchat_backend
COPY manage.py .
USER chat
CMD ["daphne","-b","0.0.0.0","-p","4000","chitchat_backend.asgi:application"]
