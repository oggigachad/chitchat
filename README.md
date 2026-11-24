<div align="center">

<h1 style="border-bottom: none">
    <b><a href="https://github.com/oggigachad/chitchat">ChitChat</a></b><br />
    Connect, Chat, Call and Collaborate All at Once
    <br>
</h1>
<p align="center">
  A real-time social, encrypted messaging, WebRTC calling, and team collaboration platform. <br />
  One unified workspace for communities, creators, and teams.
</p>

<br/>

<div align="center">
    <a href="https://github.com/oggigachad/chitchat">Repository</a> |
    <a href="#features">Features</a> |
    <a href="#system-architecture">Architecture</a> |
    <a href="#self-host">Self-Host</a> |
    <a href="IMPLICIT_STATE_MACHINES.md">State Machines</a>
</div>
<br/>

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Django](https://img.shields.io/badge/Django-REST%20%2B%20Daphne-092E20?style=flat-square&logo=django&logoColor=white)](https://www.djangoproject.com/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-010101?style=flat-square&logo=socket.io&logoColor=white)](https://socket.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)

</div>

<br />
<div align="center">
<em>Social feeds, real-time chat, WebRTC calls, cloud drive, and team workspaces — hyper-merged in ChitChat.</em>
</div>
<br />

## What is ChitChat

[ChitChat](https://github.com/oggigachad/chitchat) is an all-in-one social, messaging, and collaboration platform. Instead of juggling separate apps for social posts, short-form video reels, encrypted DMs, audio/video calls, cloud storage, and Kanban/whiteboard workspaces, ChitChat brings them together into a single real-time web application backed by PostgreSQL, Redis, MinIO, Kafka, OpenSearch, and ClamAV.

## Features

**Social Feed, 24h Stories & ChitClips Reels**

- Share photo and video posts with Instagram-style CSS filters, adjustments, locations, and collaborator tags.
- Post 24-hour Stories (with a 60-second video limit), organize permanent Story Highlights, post music-backed Notes, and swipe through vertical ChitClips reels.

**Real-Time Messaging & Privacy Gates**

- Direct, Group, Community (multi-channel), and Secret chats powered by Socket.IO and Redis Pub/Sub.
- Follower-based Message Request inbox for non-followers, typing indicators, emoji reactions, replies, edits, forwarding, pinned messages, and 1-click `#task` conversion to the Kanban board.

**WebRTC Audio & Video Call Studio**

- Peer-to-peer audio and video calls with Coturn/STUN NAT traversal, incoming call Accept/Decline banners, and automatic missed/ended call logs in chat.
- Live video filters (`Warm`, `Cool`, `B&W`, `Vintage`, `Vivid`), screen sharing (`replaceTrack`), Push-to-Talk (`Space`), and floating reactions.

**AirDrop Nearby Radar & Live QR Scanner**

- Discover nearby active ChitChat users in real time over Socket.IO radar or Web Bluetooth, or scan a profile QR code with your camera to follow instantly.

**Workspaces & ClamAV-Protected Cloud Drive**

- 4-column Kanban task boards, auto-saved live collaborative notes, real-time HTML5 whiteboard, group calendar, announcements, and chat keyword automations.
- MinIO S3-compatible Cloud Drive with 50 MB uploads, extension allowlisting, and synchronous + asynchronous Celery ClamAV antivirus scanning.

---

## System Architecture

```mermaid
flowchart LR
  subgraph CLIENT["BROWSER / PWA"]
    UI["React 18 + Vite + Tailwind<br/>Code-split views, Socket.IO client,<br/>WebRTC PeerConnection"]
  end

  subgraph BACKEND["DJANGO + DAPHNE ASGI"]
    API["Django REST Framework<br/>70+ endpoints under /api/<br/>JWT Auth + Rate Limits"]
    SIO["Socket.IO AsyncServer<br/>Presence, Typing, WebRTC Signaling,<br/>Whiteboard, AirDrop Radar"]
    CEL["Celery Worker + Beat<br/>OTP Emails, ClamAV Scan,<br/>Outbox -> Kafka Relay"]
  end

  subgraph INFRA["DOCKER INFRASTRUCTURE"]
    PG[("PostgreSQL 16<br/>Primary DB + TransactionalOutbox")]
    RD[("Redis 7<br/>Socket.IO Pub/Sub + Celery Broker")]
    MN[("MinIO S3<br/>Media & Cloud Files")]
    KF[("Apache Kafka<br/>Event Streaming")]
    OS[("OpenSearch<br/>Full-Text Search")]
    AV[("ClamAV<br/>Antivirus Scanner")]
    RT[("Coturn / LiveKit<br/>STUN / TURN WebRTC")]
  end

  UI -- "HTTPS REST + WebSocket" --> API
  UI -- "Socket.IO" --> SIO
  UI -. "P2P Media" .-> RT
  API --> PG
  API --> MN
  API --> AV
  SIO <--> RD
  CEL --> PG
  CEL --> KF
  CEL --> OS
  CEL --> AV
```

### End-to-End Call & WebRTC Signaling

```mermaid
sequenceDiagram
  participant A as Caller
  participant API as Django + Socket.IO
  participant B as Callee
  A->>API: POST /api/calls (conversationId, participantIds)
  API-->>B: Socket 'call:incoming' + Notification
  alt Callee Declines
    B->>API: PUT /api/calls/:id {status: 'missed'}
    API-->>A: Socket 'call:ended'
    B->>API: POST /conversations/:id/messages ("Missed call")
  else Callee Accepts
    B->>API: Socket 'webrtc:join-room'
    API-->>A: Socket 'webrtc:user-joined'
    A->>B: SDP Offer -> SDP Answer -> ICE Candidates
    Note over A,B: P2P Audio/Video + Screen Share (replaceTrack) + Filters
    A->>API: PUT /api/calls/:id {status: 'ended'}
    API-->>B: Socket 'call:ended'
  end
```

---

## Upstreams & Tech Stack

- [React](https://react.dev/) & [Vite](https://vite.dev/) — Frontend UI and fast bundling with route/component code-splitting
- [Tailwind CSS](https://tailwindcss.com/) & [Lucide Icons](https://lucide.dev/) — Utility-first styling and iconography
- [Django REST Framework](https://www.django-rest-framework.org/) & [Daphne](https://github.com/django/daphne) — REST API and ASGI WebSocket server
- [python-socketio](https://python-socketio.readthedocs.io/) — Real-time events, presence, and WebRTC signaling
- [PostgreSQL](https://www.postgresql.org/), [Redis](https://redis.io/), [MinIO](https://min.io/), [RabbitMQ](https://www.rabbitmq.com/), [Celery](https://docs.celeryq.dev/), [Apache Kafka](https://kafka.apache.org/), [OpenSearch](https://opensearch.org/), [ClamAV](https://www.clamav.net/)

---

## Self-Host

### Prerequisites
- Docker Desktop
- Python 3.11+
- Node.js 20+

```bash
# 1. Start infrastructure (PostgreSQL, Redis, MinIO, RabbitMQ, OpenSearch, Kafka, ClamAV)
npm run infra:up

# 2. Configure environment
cp .env.example .env

# 3. Install dependencies & run migrations
npm install
pip install -r django_backend/requirements.txt
npm run migrate

# 4. Run Server + Vite Client + Celery Worker concurrently
npm run dev
```

### Project Layout

```text
src/                        React 18 + TypeScript + Tailwind frontend (components, lib)
django_backend/chitchat_api/ Django models, views/, sio.py (Socket.IO), tasks.py (Celery), infra.py
run_server.py               Daphne ASGI entrypoint (Django + Socket.IO)
run_celery.py               Celery worker entrypoint
run_celery_beat.py          Celery Beat scheduler (Transactional Outbox -> Kafka)
docker-compose.yml          PostgreSQL, Redis, MinIO, RabbitMQ, OpenSearch, Kafka, ClamAV
IMPLICIT_STATE_MACHINES.md  Audit & hardening of 18 implicit state machines
```
