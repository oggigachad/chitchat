<p align="center">
  <a href="https://biasloop.in">
    <img src="docs/logo.svg" alt="ChitChat Logo" width="84" height="84" />
  </a>
</p>

<h1 align="center">ChitChat</h1>

<p align="center">
  <strong>by <a href="https://biasloop.in">biasloop.in</a></strong>
</p>

<div align="center">

  [![Website](https://img.shields.io/badge/by-biasloop.in-8F9EFF?style=for-the-badge)](https://biasloop.in)
  [![Frontend](https://img.shields.io/badge/Frontend-React%2018%20%2B%20TypeScript-61DAFB?style=for-the-badge&logo=react&logoColor=black)](frontend/)
  [![Backend](https://img.shields.io/badge/Backend-Django%205%20%2B%20ASGI-092E20?style=for-the-badge&logo=django&logoColor=white)](django_backend/)
  [![Realtime](https://img.shields.io/badge/Realtime-Socket.IO%20%2B%20WebRTC-10B981?style=for-the-badge)](django_backend/chitchat_api/sio.py)
  [![Infra](https://img.shields.io/badge/Infra-Docker%20Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)](docker-compose.yml)

</div>

---

<p align="center">
  <strong>Social media, reimagined.</strong><br/>
  Real-time messaging, short-form ChitClips, 24-hour status notes, voice &amp; video calls with screen share, AirDrop QR sharing, and personal cloud drive — built open-source for real human connection.
</p>

## Table of Contents

- [Why We Made ChitChat Open Source](#why-open-source)
- [Screenshots](#screenshots)
- [Core Features](#features)
- [System Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Scalability & Capacity](#scalability)
- [Security & Privacy](#security)
- [Project Structure](#structure)
- [Quick Start](#getting-started)
- [Available Commands](#commands)
- [Contributing & Community](#contributing)

---

## Why We Made ChitChat Open Source <a name="why-open-source"></a>

Most social platforms today are closed boxes driven by opaque algorithms, noisy feeds, and locked-in ecosystems.

We created **ChitChat** at **[biasloop.in](https://biasloop.in)** and opened it up because we wanted to **build genuine connections** — both between people who use the app and with developers, designers, and creators around the world who want to shape a better social platform together.

- **Built for real connections**: Mutual-follow privacy, distraction-free direct messaging, live voice & video calls, and 24-hour thought notes.
- **Open & transparent**: Explore the full frontend, Django 5 ASGI backend, real-time Socket.IO signaling, and scalable data models.
- **Community-driven**: Fork it, self-host it, report bugs, suggest features, or open a pull request to help build the future of social communication.

---

## Screenshots <a name="screenshots"></a>

### Landing & Overview
![ChitChat Landing Page](docs/screenshots/landing.png)

### Real-Time Messaging, Notes & Inline Post Sharing
![ChitChat Direct Messaging](docs/screenshots/messaging.jpg)

| Social Spaces & ChitClips | Call Studio & Cloud Workspace |
| :---: | :---: |
| ![ChitChat Spaces](docs/screenshots/spaces.png) | ![ChitChat Call Studio](docs/screenshots/call-studio.png) |

### Authentication & Privacy-First Sign-In
![ChitChat Sign In](docs/screenshots/auth.png)

---

## Core Features <a name="features"></a>

- **Direct & Group Messaging**: Real-time Socket.IO chat with sent (`✓`) & delivered (`✓✓`) ticks, emoji & GIF picker, inline post/ChitClip sharing, and per-chat disappearing messages.
- **Mutual-Follow Privacy**: Only mutually following users can freely call or message each other. Non-mutual accounts are limited to a single message request.
- **Call Studio (Voice, Video & Screen Share)**: Full-screen 1-on-1 and small-group WebRTC calls with screen sharing, floating emoji reactions, invite-to-call, calling/ringing state detection, and 30-second auto-timeout.
- **ChitClips, Feed & Smart Search**: Photo/video posts, vertical short-form ChitClips, 24-hour thought notes with music, comments, likes, bookmarks, and interest-ranked search.
- **AirDrop QR & Cloud Drive**: Instant QR profile/file sharing with nearby device discovery (`<= 5 km` via Redis-backed presence) and personal cloud storage.
- **Security Alerts & Themes**: Real-time login notifications with IP/location details, anti-spam rate limiting, report/block controls, and Dark/Light mode.

---

## System Architecture <a name="architecture"></a>

```mermaid
flowchart LR
    Client["React 18 + Vite SPA (frontend/)"] -->|REST / HTTPS| ASGI["Daphne ASGI Server (Django 5 + DRF)"]
    Client <-->|WebSocket / Socket.IO| SIO["Async Socket.IO Server (sio.py)"]
    Client <-->|WebRTC P2P Media| Peer["Remote Peer"]

    ASGI --> PG["PostgreSQL 16 (Primary DB)"]
    ASGI --> Redis["Redis 7 (Cache, Presence, Pub/Sub)"]
    ASGI --> MinIO["MinIO / S3 (Media & Cloud Drive)"]
    ASGI --> Celery["Celery Worker & Beat (Async Tasks)"]

    SIO <--> Redis
    Celery <--> Redis
    Celery --> PG
```

**How it works under the hood:**
1. **API & Proxy Layer**: Vite (`frontend/vite.config.ts`) proxies `/api`, `/uploads`, `/chitchat-media`, `/admin`, and `/socket.io` to the Daphne ASGI server (`127.0.0.1:4000`).
2. **Real-Time Engine (`sio.py`)**: Handles presence heartbeats, chat delivery ticks, WebRTC signaling (`call:offer`, `call:answer`, `call:ice`), and AirDrop discovery. Uses `AsyncRedisManager` for multi-worker pub/sub when Redis is reachable, with automatic single-node fallback.
3. **Indexed Social Graph (`models.py`)**: PostgreSQL stores users, posts, messages, notifications, `UserBlock`, and indexed `UserFollow` edges (`UniqueConstraint(follower, following)` + composite indexes) for fast pagination.
4. **Sandboxed Media Pipeline (`urls.py`)**: UUID filenames with canonical `os.path.realpath` traversal guards, `Content-Security-Policy: sandbox`, `X-Content-Type-Options: nosniff`, and `Cache-Control: public, max-age=86400, immutable`.

---

## Tech Stack <a name="tech-stack"></a>

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript 5.6, Vite 6, Tailwind CSS 3, Framer Motion, GSAP, Lucide Icons, `socket.io-client`, `jsqr`, `qrcode.react` |
| **Backend** | Python 3.13, Django 5, Django REST Framework, Daphne (ASGI), `python-socketio` |
| **Database** | PostgreSQL 16 (relational schema + indexed `UserFollow` & `UserBlock` edges) |
| **Cache & Pub/Sub** | Redis 7 (presence leases, Socket.IO pub/sub, AirDrop nearby hash, Celery broker) |
| **Async Workers** | Celery + Celery Beat |
| **Media & Storage** | MinIO / S3-compatible object storage with sandboxed local fallback |
| **Real-Time Calling** | WebRTC (peer-to-peer audio/video + `getDisplayMedia` screen share) |
| **Infrastructure** | Docker Compose, FFmpeg |

---

## Scalability & Capacity <a name="scalability"></a>

Estimated capacity targets by deployment topology (assuming ~10–15% concurrent active users on standard 2–4 vCPU nodes):

| Deployment Tier | Topology | Registered Users | Concurrent Online Users | Next Scaling Step |
| :--- | :--- | :--- | :--- | :--- |
| **Local / Dev** | 1× Daphne, 1× Postgres, single-node Socket.IO | up to **500** | **20–50** | Enable Redis + Docker |
| **Starter Production** | 1× Daphne (4 workers), Postgres 16, Redis 7, MinIO | **5,000–25,000** | **500–2,000** | Add PgBouncer connection pooling |
| **Horizontally Scaled** | N× Daphne + Redis `AsyncRedisManager`, PgBouncer, CDN + S3 | **100,000–500,000** | **10,000–50,000** | Add SFU (LiveKit/mediasoup) for >6-peer calls |
| **Large Scale** | Kubernetes autoscaling, Read Replicas, SFU, Kafka | **1M+** | **100,000+** | Cross-region Redis & DB sharding |

---

## Security & Privacy <a name="security"></a>

- **Upload Hardening**: Canonical path-traversal prevention, SVG forced to `application/octet-stream`, `Content-Security-Policy: sandbox`, and `X-Content-Type-Options: nosniff`.
- **Consent-First Messaging**: Mutual-follow gating for calls and unlimited DMs; non-mutual senders are capped at 1 message request.
- **Anti-Spam & Abuse Protection**: Automated rate limiting, progressive temporary bans, and instant block/report flows.

---

## Project Structure <a name="structure"></a>

```text
chitchat/
├── frontend/                  # React 18 + TypeScript + Vite SPA
│   ├── src/                   # Components, hooks, utilities, styles
│   ├── public/                # Static assets & landing media
│   ├── index.html             # Entry HTML ("ChitChat by biasloop.in")
│   ├── vite.config.ts         # Vite dev/preview proxy & chunking
│   ├── tailwind.config.js     # Tailwind design tokens
│   ├── postcss.config.js      # PostCSS pipeline
│   └── tsconfig.json          # TypeScript config
├── django_backend/            # Django 5 + Daphne ASGI + Celery
│   ├── chitchat_backend/      # Settings, ASGI, URLs, WSGI
│   ├── chitchat_api/          # Models, views, migrations, sio.py
│   └── manage.py              # Django CLI
├── docs/                      # Brand logo & README screenshots
├── infra/                     # Infrastructure configs
├── docker-compose.yml         # Local PostgreSQL, Redis, MinIO stack
├── run_server.py              # Daphne ASGI launcher (port 4000)
├── run_celery.py              # Celery worker launcher
├── run_celery_beat.py         # Celery Beat scheduler launcher
└── package.json               # Root scripts & frontend dependencies
```

---

## Quick Start <a name="getting-started"></a>

```bash
# 1. Clone the repository
git clone https://github.com/oggigachad/chitchat.git
cd chitchat

# 2. Install frontend dependencies & configure environment
npm install
cp .env.example .env

# 3. Start PostgreSQL, Redis & MinIO, then migrate & seed
npm run infra:up
npm run migrate
npm run seed

# 4. Run the full stack (Backend + Frontend + Celery Worker & Beat)
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend / Socket.IO:** `http://localhost:4000`

---

## Available Commands <a name="commands"></a>

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Django ASGI server, Vite frontend, Celery worker, and Beat concurrently |
| `npm run client` | Start Vite frontend (`frontend/vite.config.ts`) on port `5173` |
| `npm run server` | Start Daphne ASGI backend on port `4000` |
| `npm run build` | Type-check (`frontend/tsconfig.json`) and build production bundle to `dist/` |
| `npm run preview` | Serve production bundle on port `4173` with API proxy |
| `npm run migrate` | Apply Django database migrations |
| `npm run seed` | Seed sample data |
| `npm run infra:up` | Start Docker Compose services |
| `npm run infra:down` | Stop Docker Compose services |

---

## Contributing & Community <a name="contributing"></a>

Built with care by **[biasloop.in](https://biasloop.in)**.

Contributions, bug reports, and ideas are always welcome — star the repo, open an [issue](https://github.com/oggigachad/chitchat/issues), or submit a pull request to help shape ChitChat together.
