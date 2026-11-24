# ChitChat Platform

**Jury & architecture guide: tested, explained, basic to advanced**

One real-time social, messaging, WebRTC calling, and team collaboration platform.

## **Repository:** [github.com/oggigachad/chitchat](https://github.com/oggigachad/chitchat)

Stack: Django REST Framework + Daphne ASGI + Socket.IO, PostgreSQL 16, Redis 7, MinIO (S3), RabbitMQ + Celery, Apache Kafka, OpenSearch, ClamAV, LiveKit / Coturn (WebRTC), React 18 + Vite + Tailwind CSS.

## What is inside

- [Part 0. The pitch and a 3-minute demo script](#part-0-the-pitch-and-a-3-minute-demo-script)
- [Part 1. What we built and verified](#part-1-what-we-built-and-verified)
- [Part 2. Core screens and capabilities](#part-2-core-screens-and-capabilities)
- [Part 3. Design diagrams drawn from the code](#part-3-design-diagrams-drawn-from-the-code)
- [Part 4. Jury questions and answers, from basic to advanced](#part-4-jury-questions-and-answers)
- [Part 5. Before-demo checklist and numbers to remember](#part-5-before-demo-checklist-and-numbers-to-remember)
- [Appendix. API routes & glossary](#appendix)
- [Running the project](#running-the-project)

---

## Part 0. The pitch and a 3-minute demo script

### 30-second pitch

> Modern communities and teams bounce between five different apps: one for social posts and short-form video, one for encrypted chat, one for video calls, one for cloud files, and another for Kanban boards and whiteboards. **ChitChat** unifies all five in one real-time platform. Users sign up with passwordless 6-digit OTP or magic links, share posts, 24-hour stories, and ChitClips reels, message over Socket.IO with message-request privacy gates, jump into peer-to-peer WebRTC audio/video calls with live filters and screen sharing, and collaborate on Kanban boards, shared notes, and live whiteboards—backed by PostgreSQL, Redis, MinIO, Kafka, OpenSearch, ClamAV, and Celery.

### 3-minute demo script

| Time | Show | Say |
| :--- | :--- | :--- |
| 0:00 | Landing & Auth | "ChitChat is a unified social, messaging, WebRTC calling, and workspace platform." |
| 0:20 | Sign-up / OTP & Onboarding | "Users verify via 6-digit OTP or magic link, pick Public or Private privacy, and set their location." |
| 0:45 | Social Feed, Stories & ChitClips | "Posts with filters, 24h stories with 60s video limit, Highlights, and vertical ChitClips reels." |
| 1:15 | Real-Time Chat & Message Requests | "Direct, Group, Community, and Secret chats with typing indicators, reactions, and follower-based request gates." |
| 1:45 | WebRTC Audio/Video Call Studio | "1-click audio/video calls from chat with live video filters, screen sharing, push-to-talk, and call logs in chat." |
| 2:15 | Workspaces & Cloud Drive | "Live Kanban boards, auto-saved shared docs, real-time whiteboard, and ClamAV-scanned MinIO cloud storage." |
| 2:45 | Close | "Event-driven architecture: Transactional Outbox → Kafka → OpenSearch, Redis Pub/Sub, and atomic PostgreSQL locks." |

---

## Part 1. What we built and verified

| `0` issues | `2083` modules | `18` state machines | `70+` endpoints |
| :---: | :---: | :---: | :---: |
| `manage.py check` clean | `tsc -b && vite build` clean | Audited & hardened in [IMPLICIT_STATE_MACHINES.md](IMPLICIT_STATE_MACHINES.md) | REST routes under `/api/` + Socket.IO ASGI |

### Verification summary

1. **Django System Check (`python django_backend/manage.py check`)**: 0 issues across all models, views, Celery tasks, and Socket.IO handlers.
2. **TypeScript + Vite Production Build (`tsc -b && vite build`)**: 2,083 modules transformed cleanly with route/component code-splitting (`Dashboard`, `CallStudio`, `MessagingView`, `UserProfile`, `ChitClips`, `ProductivityHub`, `CloudDrive`, `AirDropQRScanner`).
3. **State-Machine Hardening**: Audited 18 implicit state machines across auth, WebRTC calls, messaging, social graph, uploads, and outbox relay—fixing magic-link spinner traps, symmetric call hangup/decline propagation, Push-to-Talk WebRTC track sync, atomic `select_for_update()` follow/block transactions, ClamAV infected-file DB cleanup, and `skip_locked=True` Kafka outbox relaying.

---

## Part 2. Core screens and capabilities

- **Authentication & Security Center**: Password, passwordless 6-digit OTP, magic links, Supabase sync, multi-account switcher, active session revocation, and login IP/geolocation audit alerts.
- **Social Feed, Stories & ChitClips**: Image/video posts with Instagram-style CSS filters and adjustments, 24-hour stories (60s video cap), Story Highlights, Notes with Spotify/music links, saved collections, and vertical swipeable ChitClips reels.
- **Real-Time Messaging**: Direct, Group, Community (multi-channel), and Secret chats; message request inbox for non-followers; reply, edit, forward, pin, emoji reactions, file attachments, and `#task` conversion to Kanban.
- **WebRTC Call Studio**: Peer-to-peer audio and video calls via Coturn/STUN, incoming call banner with Accept/Decline (auto-logging missed/ended calls to chat), screen sharing (`replaceTrack`), live video filters (`Warm`, `Cool`, `B&W`, `Vintage`, `Vivid`), Push-to-Talk, and live reactions.
- **AirDrop Nearby & QR Scanner**: Real-time Socket.IO nearby radar, Web Bluetooth device discovery, and live camera QR scanning to follow users instantly.
- **Productivity Hub & Cloud Drive**: 4-column Kanban board, auto-saved live collaborative notes, real-time HTML5 whiteboard, calendar events, announcements, chat automations, and MinIO-backed Cloud Drive with ClamAV antivirus scanning.

---

## Part 3. Design diagrams drawn from the code

### System architecture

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

### End-to-end call & WebRTC signaling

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

## Part 4. Jury questions and answers

<details>
<summary>🟢 <b>Q1. What problem does ChitChat solve?</b></summary>

ChitChat combines social networking (feed, stories, reels), real-time messaging, WebRTC audio/video calling, cloud file sharing, and team productivity (Kanban, shared docs, whiteboard) into a single cohesive platform backed by production-grade infrastructure.
</details>

<details>
<summary>🟢 <b>Q2. Why use both Django REST Framework and Socket.IO?</b></summary>

Django REST Framework handles authenticated CRUD, PostgreSQL transactions, file uploads, and JWT validation, while Socket.IO (mounted on Daphne ASGI with Redis Pub/Sub) delivers sub-second real-time events: chat messages, typing indicators, presence, WebRTC SDP/ICE signaling, live whiteboard strokes, and AirDrop radar.
</details>

<details>
<summary>🟠 <b>Q3. How do you guarantee events reach Kafka and OpenSearch reliably?</b></summary>

`emit_event_sync` persists domain events into the `TransactionalOutbox` table in PostgreSQL. A Celery Beat task (`relay_transactional_outbox`) uses `transaction.atomic()` with `select_for_update(skip_locked=True)` to publish batches to Apache Kafka without duplicate delivery, and the Kafka consumer indexes documents into OpenSearch.
</details>

<details>
<summary>🟠 <b>Q4. How are uploaded files protected against malware?</b></summary>

`views/files.py` validates file extensions and size (50 MB max), runs a synchronous ClamAV `INSTREAM` scan (`scan_file_clamav`), stores clean files in MinIO/local storage, and dispatches an async Celery ClamAV verification (`async_clamav_scan`) that deletes both the disk file and `CloudFile` database record if an infection is found.
</details>

<details>
<summary>🟣 <b>Q5. How do you prevent race conditions in follow/block relationships?</b></summary>

`toggle_follow`, `block_user`, and `follow_request_action` execute inside `transaction.atomic()` with `select_for_update()` row locks on both `ChitChatUser` rows. Blocking atomically severs all `following`, `followers`, and `follow_requests` links so `Blocked`, `Following`, and `Pending` states remain mutually exclusive.
</details>

<details>
<summary>🟣 <b>Q6. How does WebRTC work behind NATs and Cloudflare Tunnels?</b></summary>

Vite proxies `/socket.io` with `ws: true` and `changeOrigin: true` so WebSocket signaling works over both `localhost` and `*.trycloudflare.com`. `views/calls.py` dynamically supplies STUN and Coturn TURN (`udp` + `tcp`) ICE server credentials from environment variables.
</details>

---

## Part 5. Before-demo checklist and numbers to remember

### Before-demo checklist

1. Start Docker infrastructure: `npm run infra:up`
2. Run database migrations: `npm run migrate`
3. Start backend, frontend, and Celery worker: `npm run dev`
4. Verify `/api/infra/status` shows PostgreSQL, Redis, MinIO, RabbitMQ, Kafka, OpenSearch, and ClamAV healthy.
5. Rotate default secrets in `.env` before exposing publicly.

### Numbers to remember

| Item | Value |
| :--- | :--- |
| Frontend bundle | 2,083 modules, TypeScript strict build (`tsc -b && vite build`) |
| Docker services | 7+ (PostgreSQL 16, Redis 7, MinIO, RabbitMQ, OpenSearch, Kafka, ClamAV, Coturn) |
| Max upload size | 50 MB (extension-allowlisted + ClamAV scanned) |
| Story video limit | 60 seconds max; 24-hour story TTL |
| State machines audited | 18 documented & hardened in `IMPLICIT_STATE_MACHINES.md` |

---

## Appendix

### A. Key API route groups

- **Auth & Sessions**: `/api/auth/login`, `/api/auth/request-otp`, `/api/auth/verify-otp`, `/api/auth/magic-login`, `/api/auth/supabase-sync`, `/api/auth/refresh`, `/api/auth/me`
- **Users & Social Graph**: `/api/users`, `/api/users/profile`, `/api/users/<id>/follow`, `/api/users/<id>/block`, `/api/users/<id>/report`, `/api/social/qr-follow`
- **Feed, Stories & Clips**: `/api/social/feed`, `/api/social/posts`, `/api/social/clips`, `/api/social/stories`, `/api/social/highlights`, `/api/social/notes`, `/api/social/collections`
- **Messaging**: `/api/conversations`, `/api/conversations/<id>/accept`, `/api/conversations/<id>/decline`, `/api/conversations/<id>/messages`, `/api/messages/<id>/convert-to-task`
- **Calls & WebRTC**: `/api/calls`, `/api/calls/<id>`
- **Files, Productivity & Notifications**: `/api/files/upload`, `/api/productivity/*`, `/api/notifications/*`, `/api/moderation/reports`, `/api/search`, `/api/infra/status`

### B. Glossary

| Term | Meaning |
| :--- | :--- |
| ASGI | Asynchronous Server Gateway Interface (Daphne) serving HTTP + Socket.IO |
| Transactional Outbox | Database table storing events atomically before Celery relays them to Kafka |
| `select_for_update(skip_locked=True)` | PostgreSQL row-level lock preventing concurrent workers from processing the same outbox rows |
| `replaceTrack` | WebRTC `RTCRtpSender` method used to swap camera video with screen-share video seamlessly |

---

## Running the project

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

### Project layout

```
src/                        React 18 + TypeScript + Tailwind frontend (components, lib)
django_backend/chitchat_api/ Django models, views/, sio.py (Socket.IO), tasks.py (Celery), infra.py
run_server.py               Daphne ASGI entrypoint (Django + Socket.IO)
run_celery.py               Celery worker entrypoint
run_celery_beat.py          Celery Beat scheduler (Transactional Outbox -> Kafka)
docker-compose.yml          PostgreSQL, Redis, MinIO, RabbitMQ, OpenSearch, Kafka, ClamAV
IMPLICIT_STATE_MACHINES.md  Full audit & hardening of 18 implicit state machines
```
