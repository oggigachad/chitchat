# ChitChat — Corrected Product, Architecture & Security Specification

**Document status:** Proposed target architecture  
**Version:** 1.0  
**Last updated:** 11 November 2026  
**Scope:** ChitChat social networking platform, web-first with mobile clients planned  
**Implementation status:** This document specifies the target design. It does not certify that any control or feature is already implemented.

---

## 0. Important remediation before further development

1. **Rotate any credential that has appeared in source code, documentation, screenshots, logs, chat messages or commits.** The previously documented operations account password must be treated as compromised. Remove it from current files and, where practical, repository history. Do not reproduce credentials in documentation.
2. Remove the user-facing `/wecanseeyourname` operations command center and its embedded Django Admin route from the ChitChat product scope. ChitChat has a scoped moderator role, not a general platform-admin product experience.
3. Replace permissive identity fallbacks with strict token and session validation. Do not authenticate by trusting an unverified username, email, query-string token or arbitrary database lookup.
4. Decide whether messaging and attachments are genuinely end-to-end encrypted. Until a complete, maintained protocol implementation is shipped and independently reviewed, do not claim Signal Protocol or E2EE support.
5. Do not publish internal infrastructure ports to the public internet. Keep PostgreSQL, Redis, RabbitMQ, Kafka, MinIO administration, ClamAV, OpenSearch and Prometheus on private networks.
6. Add and operate the background workers that consume RabbitMQ queues. A broker does not execute Celery tasks by itself.

These are release blockers, not optional polish.

---

## 1. Product scope and boundaries

### 1.1 Product definition

ChitChat is a social networking and communication platform combining familiar social-feed, profile, short-video, story, messaging, community and live-interaction capabilities.

The platform includes:

- User profiles and social relationships.
- Public and private accounts.
- Posts, comments, reactions, reposts and saved collections.
- 24-hour stories and profile highlights.
- **ChitClips** vertical short-form video.
- User discovery and searchable public content.
- Direct and group messaging.
- Voice and video calls.
- Communities and community events.
- Live rooms and broadcasts, where enabled.
- User-controlled privacy, safety and account settings.
- A distinct moderator profile and a permission-scoped moderator workspace.

### 1.2 Explicitly out of scope

- AI-powered recommendations, AI assistants, AI moderation or AI-generated content features.
- A general platform-admin dashboard exposed as part of the social product.
- Moderator access to private messages or unrestricted user accounts.
- Moderator powers to change infrastructure, configuration, billing, global platform policy or arbitrary user roles.
- Unrelated file-management or task-management products unless they are separately approved product requirements.

For the initial release, discovery and ranking should use chronological ordering and transparent, non-AI rules. Examples include followed-account activity, user-selected interests, recency and community membership. Users must be able to select a Following/chronological view.

### 1.3 Moderator model

A moderator is a normal ChitChat account with additional, explicitly granted permissions for assigned communities or defined moderation queues.

Moderators may, within their assignment:

- Review reports about posts, comments, profiles or community content.
- Hide or remove content under documented community rules.
- Issue warnings or temporary community-level restrictions.
- Review moderation history and relevant appeals.
- Escalate a report to an authorized platform operator through a defined process.

Moderators may not:

- Read private direct messages or private call content.
- Browse private account content without a specific, authorized report context.
- Suspend arbitrary platform accounts globally.
- Change platform configuration or grant themselves permissions.
- Access raw search histories, authentication secrets or infrastructure dashboards.

Authorization must be checked by the backend on every relevant request. A moderator badge is a display element, **not** an authorization control.

### 1.4 ChitChat and BiasLoop naming

This specification defines ChitChat only. The relationship between BiasLoop and ChitChat has not been established in the supplied requirements. If BiasLoop is the company or parent brand, document that relationship separately. Do not imply that both names refer to the same deployed product without a confirmed product decision.

---

## 2. Functional feature specification

### 2.1 Social feed and posts

- Support text, image, carousel, video, poll and community posts, subject to product launch scope.
- Store post metadata and relationships in PostgreSQL; store binary media in object storage.
- Use cursor-based pagination and stable ordering. Do not load an unbounded feed or run expensive aggregate queries for every page request.
- Support reactions, comments, replies, reposts, bookmarks and audience selection.
- Enforce the post's audience at the API, search, cache and media-delivery layers.
- Use optimistic UI updates only where the client can reconcile a failed server response.
- The database is the source of truth. Redis may cache feed fragments or counters but must not be the only record of a reaction, comment or post.

Suggested feed modes:

- **Following:** chronological posts from accounts and communities the user follows or has joined.
- **For You:** deterministic, non-AI ranking using documented signals such as followed accounts, selected interests, recency and permitted community activity. Do not use private-message content or private search behavior as ranking input.

### 2.2 Stories and highlights

- Stories expire from normal story surfaces after 24 hours, calculated using server-side timestamps.
- Every story read must check its expiration and audience; a delayed cleanup job must not make expired content visible.
- A background task may archive or delete expired story records and media according to retention rules.
- Highlights are an explicit user-selected archive. Highlight access and audience must be checked independently from ordinary story expiry.
- Record views and reactions only where the viewer is authorized to access the story.

### 2.3 ChitClips

- Provide a vertical, full-screen short-video player with swipe navigation, playback controls, captions where supplied, reactions, comments and sharing.
- Generate thumbnails and adaptive video renditions asynchronously.
- Use a CDN for delivery; avoid serving large video binaries through Django request workers.
- Track playback events with sampling and retention limits. Do not equate an autoplay impression with a meaningful view without a documented view definition.
- Make audio and autoplay behavior accessible and controllable by users.

### 2.4 Profiles and account privacy

Account visibility options:

- Public.
- Private.

Private-account requirements:

- Non-followers may see only the profile fields explicitly designated public and a follow-request action.
- Posts, reels, stories, follower lists and following lists must be protected by backend authorization, not only hidden by frontend UI.
- Follow requests have pending, approved and rejected/deleted states.
- Only the account owner or an approved follower may view protected follower/following lists, subject to the user's settings.
- Blocks and mutes must be enforced in feed, search, recommendations, messaging, notifications and media access.

### 2.5 Discovery and location

- Location is optional and user-controlled.
- Prefer a city or broad region selected by the user. Do not infer a home address or collect precise GPS location by default.
- Provide a setting to disable location-based discovery and a way to clear the selected location.
- Nearby discovery must not reveal a user's precise location or allow triangulation through repeated queries.
- Recently joined users can be surfaced using a time-bounded, deterministic rule, subject to privacy settings and anti-abuse limits.

### 2.6 Search

Initial search scope:

- User handles and public profile fields.
- Public posts and captions.
- Hashtags and public communities.

Search requirements:

- PostgreSQL full-text search and suitable indexes are the default starting point.
- Introduce OpenSearch only when measured search requirements justify operating it.
- Search must enforce account privacy, post audience, blocks, community membership, deletion and moderation state.
- Do not index private messages. If true E2EE is enabled, the server cannot index message plaintext.
- Search history must be private to the account owner, have a retention policy and support deletion/clear-all.
- Analytics should be aggregated or tightly access-controlled. Do not expose individual search histories to moderators.
- Do not promise “sub-10 ms” latency without a defined workload and benchmark. Track p50, p95 and p99 latency.

### 2.7 Messaging and calls

- Direct and group messages are persisted in PostgreSQL.
- Django Channels and Redis provide realtime delivery/presence/typing fan-out; Redis is not the durable message store.
- Message writes must be authorized against conversation membership and use idempotency keys or unique client message IDs to prevent duplicate sends on reconnect.
- Support delivery/read receipts, message edits/deletes and attachment metadata according to documented retention rules.
- Use LiveKit for realtime audio/video rooms. Treat signalling and media as separate network paths.
- WebRTC DTLS/SRTP protects transport hops. Do not label SFU-routed calls “end-to-end encrypted” unless a separate participant-to-participant media encryption design is implemented and verified.

### 2.8 Notifications

- Store notification records in PostgreSQL.
- Use Celery workers for asynchronous email and push dispatch.
- Integrate with APNs for Apple devices, FCM for Android and supported Web Push providers for browsers.
- Store device tokens securely, support token rotation/removal and respect per-category notification settings.
- Retry transient failures with bounded backoff and dead-letter handling.

### 2.9 Multi-account switching

- The account switcher may remember a user's opted-in accounts on that device.
- It must not store plaintext passwords or long-lived bearer tokens in `localStorage`.
- Web sessions should use secure, HttpOnly, SameSite cookies where cookie authentication is selected.
- Native mobile sessions should use Keychain/Keystore-backed secure storage.
- Each saved account/session must be independently revocable.
- Removing an account from the switcher removes its local session/token and cached private data from that device; it does not delete the server account.
- Backend validation must use an authenticated API. The browser must never connect directly to PostgreSQL.

---

## 3. Recommended application architecture

### 3.1 Architecture style

Start with a **modular Django monolith** rather than claiming to operate 12 business microservices. Keep domains separated in Django apps/modules with clear service boundaries and data ownership. Split a domain into a separately deployed service only when scale, team ownership, isolation or release cadence justifies it.

Infrastructure dependencies such as PostgreSQL, Redis, RabbitMQ, MinIO and Nginx are not business microservices.

### 3.2 High-level architecture diagram

```mermaid
flowchart TB
    subgraph Clients[Client applications]
        Web[React + Vite web client]
        Mobile[Native mobile client - planned]
    end

    Edge[CDN / WAF / TLS / Nginx]
    App[Daphne ASGI + Django REST Framework + Channels]

    subgraph Data[Private data services]
        PG[(PostgreSQL - source of truth)]
        Redis[(Redis - cache, presence, Channels)]
        MQ[(RabbitMQ - task broker)]
        Object[(MinIO or S3 - private object storage)]
    end

    subgraph Workers[Background processing]
        Celery[Celery workers]
        Media[Media processing workers - FFmpeg / image tools]
        Scanner[ClamAV scanner]
    end

    subgraph Realtime[Realtime media]
        LK[LiveKit SFU]
        TURN[TURN service - Coturn or configured LiveKit TURN]
    end

    subgraph Ops[Private observability]
        Prom[Prometheus and exporters]
        Graf[Grafana - authenticated operator access]
        Logs[Centralized logs and traces]
    end

    Web --> Edge
    Mobile --> Edge
    Edge --> App
    Edge --> LK
    App <--> PG
    App <--> Redis
    App --> MQ
    App --> Object
    MQ --> Celery
    Celery --> Media
    Media <--> Object
    Media --> Scanner
    App <--> LK
    LK <--> TURN
    Prom --> App
    Prom --> PG
    Prom --> Redis
    Prom --> MQ
    Prom --> LK
    Graf --> Prom
    App --> Logs
    Celery --> Logs
```

### 3.3 Frontend

**Development stack:** React 18, Vite, TypeScript, Tailwind CSS and the selected component library.

**Production deployment:** run the Vite production build and serve the generated static assets through Nginx or a CDN. Do not expose the Vite development server as the production web frontend.

Frontend responsibilities:

- Responsive desktop and mobile-web experiences.
- Client-side routing and accessible navigation.
- API calls through the versioned backend API.
- WebSocket connections for permitted realtime events.
- Upload progress, retry and resumable-upload UX where supported.
- Secure session handling; never put long-lived tokens in URLs or browser local storage.

### 3.4 Backend

- Django 5 and Django REST Framework for API endpoints.
- Daphne as the ASGI server.
- Django Channels for WebSockets.
- Redis channel layer for cross-process WebSocket fan-out.
- PostgreSQL as the authoritative transactional database.
- Celery for asynchronous jobs through RabbitMQ.

Run multiple Daphne instances behind the edge gateway when required. Configure worker counts, request timeouts, graceful shutdown and readiness checks based on load tests.

### 3.5 Domain modules

Suggested Django modules/apps:

- `accounts`: users, credentials, sessions, devices, account recovery.
- `profiles`: profiles, privacy settings, profile media.
- `social_graph`: follows, follow requests, friendships if supported, blocks and mutes.
- `feed`: posts, comments, reactions, reposts, polls and feed queries.
- `stories`: stories, views, reactions, expiry and highlights.
- `clips`: short videos, audio references, renditions and playback events.
- `messaging`: conversations, members, messages, receipts and attachments.
- `communities`: communities, memberships, rules, channels and events.
- `live`: LiveKit room metadata, participants and broadcast lifecycle.
- `notifications`: in-app notifications and push-delivery state.
- `search`: public search and private user-owned search history.
- `moderation`: reports, assignments, actions, appeals and audit history.
- `media`: upload sessions, object metadata, scanning and processing state.

### 3.6 Data ownership

- PostgreSQL owns users, relationships, content metadata, permissions, conversations, moderation records and notification records.
- Object storage owns image, audio, video and attachment bytes.
- Redis owns ephemeral cache, presence and channel-layer state. Do not rely on Redis as the only copy of durable business data.
- RabbitMQ owns queued task delivery until consumers acknowledge tasks; it is not the source of truth for application records.
- Search indexes are derived data and must be rebuildable from authorized source records.

---

## 4. Deployment inventory

The deployment should be documented by **runtime component and replica count**, not by an arbitrary claim that the whole platform consists of exactly 12 containers. A Celery worker may have multiple replicas, while several infrastructure components may be optional in development.

| Component | Purpose | Initial deployment | Public exposure |
|---|---|---|---|
| Nginx / edge gateway | HTTPS termination or trusted reverse proxy, routing, request limits | Required | Public HTTPS only |
| React production assets | Static web application | Required | Via CDN/edge only |
| Daphne / Django | REST API and WebSockets | Required | Behind Nginx/load balancer |
| PostgreSQL | Primary relational database | Required | Private network only |
| Redis | Channels, cache and presence | Required | Private network only |
| RabbitMQ | Celery broker | Required if Celery is used | Private network only |
| Celery workers | OTP/email/push and other background tasks | Required for queued tasks | No public port |
| Media worker | Image/video processing and transcoding | Required for media processing | No public port |
| MinIO or managed S3 | Object storage | Required | Private API; controlled signed access |
| ClamAV | Malware scanning for server-readable files | Required if server-side scanning is part of the upload policy | Private network only |
| LiveKit | SFU for calls and realtime rooms | Required when calls/live launch | Configured signalling and media ports only |
| TURN / Coturn | Relay for clients unable to establish direct media paths | Required when configured for deployment | Only configured TURN ports/ranges |
| Prometheus | Metrics collection | Recommended | Private monitoring network |
| Grafana | Dashboards | Recommended | Authenticated operator access only |
| Log/trace collector | Centralized logs and traces | Recommended | Private monitoring network |
| Celery Beat | Periodic job scheduling | Optional; one active scheduler per schedule domain | No public port |

### 4.1 Deferred components

Do not add these to the initial production footprint unless a measured requirement exists:

- **OpenSearch:** add when PostgreSQL search cannot meet required relevance, filtering or latency targets.
- **Kafka:** add when durable event replay, high-volume event streams or independently scaled consumers justify the operational cost.
- **LiveKit Ingress:** add for RTMP/WHIP or other external broadcast sources when needed.
- **LiveKit Egress:** add for server-side recording, HLS output or stream forwarding when needed. Recording and E2EE requirements must be reconciled first.
- **Kubernetes:** not required for the first release. Docker Compose or a managed container platform may be adequate for a small deployment, provided it has tested backups and recovery. Reassess when orchestration or availability needs justify it.

### 4.2 Image and release management

- Pin tested image versions or immutable digests. Do not use `latest` in production.
- Maintain a dependency and image vulnerability review process.
- Use separate development, staging and production configuration.
- Store secrets outside source control and outside the image.
- Apply schema migrations through a controlled release step.
- Use health checks and graceful shutdown for application and worker processes.

---

## 5. Network and port plan

Only the edge and explicitly required realtime media paths should be reachable from the public internet. Exact firewall rules must match the chosen LiveKit and TURN configuration and deployment topology.

| Port / range | Service | Exposure rule |
|---|---|---|
| 80/TCP | HTTP redirect or certificate issuance | Public only if required; redirect to HTTPS |
| 443/TCP | HTTPS and secure WebSocket entry | Public |
| 7880/TCP | LiveKit API/WebSocket signalling | Behind a TLS-capable load balancer/reverse proxy; do not expose an unprotected internal listener |
| 7881/TCP | LiveKit WebRTC TCP fallback | Public only when configured and required |
| 50000–60000/UDP | LiveKit WebRTC media default range | Public UDP range when using the default configuration; configure firewall and instance networking accordingly |
| 7882/UDP | Optional LiveKit UDP mux | Public only if configured; when used, it replaces the default UDP range behavior as documented by LiveKit |
| 3478/UDP | TURN/UDP or STUN, depending on selected TURN setup | Public only when enabled |
| 5349/TCP | Optional TURN/TLS default listener | Public only when configured; validate certificate and load-balancer topology |
| 5432/TCP | PostgreSQL | Private network only |
| 6379/TCP | Redis | Private network only |
| 5672/TCP | RabbitMQ AMQP | Private network only |
| 15672/TCP | RabbitMQ management UI | Private operator access only, preferably VPN/SSH tunnel |
| 9092/TCP and other Kafka listeners | Kafka, if added | Private network only |
| 9000/TCP | MinIO S3 API | Private network or controlled gateway only |
| 9001/TCP | MinIO console | Private operator access only |
| 9200/TCP | OpenSearch, if added | Private network only |
| 3310/TCP | ClamAV daemon | Private network only |
| 9090/TCP | Prometheus | Private monitoring network only |
| 3000/TCP | Grafana container listener | Private/authenticated operator access only |

**Important:** LiveKit's documented self-hosted defaults include API/WebSocket port 7880, TCP fallback 7881, UDP media range 50000–60000, optional UDP mux 7882, and optional TURN listeners. Confirm the actual settings in the deployed LiveKit configuration and firewall before release. See the references at the end of this document.

Do not publish database, Redis, broker, search, scanner, object-storage administration or monitoring ports to `0.0.0.0` without a strict, documented reason and network control.

---

## 6. Authentication and authorization

### 6.1 One authoritative identity model

Use one authoritative identity system for ChitChat. If Django is the identity provider, it issues and validates its own sessions/tokens. If an external identity provider is deliberately adopted, validate its tokens through a separate, explicit provider configuration.

Do not combine multiple token sources using a permissive “try user ID, then username, then email, then session” identity fallback.

### 6.2 JWT validation, if JWT is used

Validate all of the following before using claims:

- Cryptographic signature using an explicitly allowed algorithm.
- Issuer (`iss`).
- Audience (`aud`).
- Expiry (`exp`) and not-before (`nbf`) where present.
- Token type and intended use (access versus refresh).
- Key identifier (`kid`) against a trusted key set, where applicable.
- Revocation/session state where the chosen design requires it.

Use a stable immutable account identifier as the subject. Do not authenticate based on an unverified `username` or `email` claim. Reject invalid or ambiguous credentials rather than silently trying weaker alternatives.

Never place access or refresh tokens in query strings. URLs may be captured in browser history, access logs, analytics, screenshots and referrer data.

### 6.3 Session and token lifecycle

Recommended baseline, to be tuned by threat model and product requirements:

- Short-lived access credentials, for example 5–15 minutes if JWT access tokens are used.
- Longer-lived refresh credentials with rotation on every successful refresh.
- Detect refresh-token reuse and revoke the affected token family/session.
- Store session/device records server-side with creation time, last activity, device metadata and revocation status.
- Support logout from the current device and logout from all devices.
- Revoke sessions after password reset, account recovery or suspected compromise.
- Require step-up authentication for sensitive account/security changes.

For browser clients, prefer secure, HttpOnly, SameSite cookies with CSRF protection when using cookie-based authentication. For native mobile clients, use platform secure storage such as Keychain/Keystore. Do not store long-lived bearer tokens in `localStorage`.

### 6.4 Password security

- Passwords are **hashed**, not encrypted.
- Prefer Argon2id for new password hashes, using parameters benchmarked for the production environment.
- If bcrypt must be retained for compatibility, configure an appropriate cost, account for its input-length limitation and provide a migration path.
- Use unique salts through the password-hashing library.
- Rate-limit login, password reset, OTP and account-recovery endpoints.
- Use generic authentication error messages where needed to reduce account enumeration.
- Never log passwords, OTPs, reset tokens or full authentication headers.

### 6.5 Django production settings

At minimum, review and test:

- `DEBUG = False` in production.
- Unique `SECRET_KEY` loaded from a secret store/environment, never committed.
- Explicit `ALLOWED_HOSTS`.
- Correct `CSRF_TRUSTED_ORIGINS`.
- HTTPS enforcement at the trusted proxy or Django layer.
- Secure session and CSRF cookie flags.
- HSTS after confirming the HTTPS deployment.
- Correct trusted-proxy configuration; trust forwarded headers only from known proxies.
- CORS allowlist limited to actual application origins.
- `python manage.py check --deploy` against production settings.

### 6.6 Authorization model

Apply authorization at the backend service and data-query layer. Frontend route guards are for user experience only.

Suggested roles:

- `user`: normal social account.
- `moderator`: normal user plus assignment-scoped moderation permissions.
- `operator`: trusted infrastructure/operations role, outside the consumer product and not represented as an ordinary public moderator badge.

Use explicit permission checks and community assignment records. Avoid broad Boolean flags such as `is_admin` as a substitute for domain-level authorization.

---

## 7. E2EE and communication privacy decision

This section is a required product and engineering decision. The presence of a 32-byte identity key, signed prekey and fingerprint is not, by itself, a complete Signal Protocol implementation.

### 7.1 Safe launch rule

Do not advertise E2EE until all required protocol and lifecycle behavior has been implemented using a maintained, reviewed cryptographic implementation and independently tested.

If the first release uses server-readable messages, describe it accurately as encrypted in transit and protected at rest according to the selected storage design. Do not call it E2EE.

### 7.2 If true E2EE is required

The design must specify and test:

- Per-device identity and session keys.
- A supported asynchronous session-establishment protocol and prekey lifecycle.
- One-time prekey replenishment and protection against replay/downgrade.
- Device linking, revocation and key-change behavior.
- Group-message key distribution and membership changes.
- Safety-number/fingerprint verification and key-change warnings.
- Encrypted attachment key wrapping and recovery behavior.
- Backup/recovery behavior that does not silently give the server plaintext access.
- Protocol versioning and secure migration.
- Security review and interoperability tests.

Private keys should be generated and stored on clients using platform-appropriate secure storage. The backend may distribute public key material and store encrypted payloads, but must not receive users' plaintext private identity keys.

### 7.3 Consequences for search, scanning and moderation

With genuine E2EE, the server cannot index message plaintext or inspect encrypted attachment contents. Therefore:

- Do not index E2EE message content in OpenSearch.
- Do not promise server-side malware scanning of ciphertext as if it were the original file.
- A client may perform local checks before encryption, but that is not equivalent to trusted server-side scanning.
- Report flows must be explicit: a user may voluntarily submit selected decrypted message content as part of a report, with clear consent and limited access. This must not create routine moderator access to private conversations.
- Server-side backups must preserve ciphertext and required metadata without claiming they can restore plaintext without the user's keys.

### 7.4 WebRTC calls

DTLS/SRTP provides encrypted WebRTC transport. When a LiveKit SFU is used, that transport protection alone does not establish participant-to-participant media E2EE. If call E2EE is a requirement, specify a separate media encryption layer supported by the selected clients and SFU setup. Define recording, transcription, moderation and screen-sharing behavior before enabling them.

---

## 8. Media upload, scanning and delivery

### 8.1 Upload pipeline

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Django API
    participant S as Private staging storage
    participant Q as RabbitMQ
    participant W as Media worker
    participant AV as ClamAV
    participant DB as PostgreSQL
    participant CDN as CDN / media delivery

    C->>API: Request upload session
    API->>DB: Create pending media record
    API-->>C: Short-lived upload authorization
    C->>S: Upload to quarantine/staging
    C->>API: Complete upload
    API->>Q: Enqueue validation/scan/process task
    Q->>W: Deliver task
    W->>W: Validate size, signature, MIME and decode
    W->>AV: Scan server-readable file
    AV-->>W: Scan result
    W->>S: Generate safe renditions and thumbnails
    W->>DB: Mark approved or rejected
    API-->>C: Return processing state
    CDN-->>C: Serve approved media only
```

### 8.2 Required controls

- Require authentication and resource-level authorization before issuing an upload session.
- Use random server-generated object keys; never use the raw client filename as the storage key.
- Set per-user and per-content-type size limits.
- Validate allowed extensions, declared MIME type and actual file signature/content.
- Decode/re-encode supported images and generate controlled video renditions.
- Store uploads in a private quarantine/staging area until processing succeeds.
- Run ClamAV for server-readable files if that is part of the product's threat model; set size/time/resource limits and define behavior when the scanner is unavailable.
- Never execute or render uploaded files as application code.
- Serve private media through short-lived signed URLs or an authorization-aware media gateway.
- Apply lifecycle policies to incomplete uploads, rejected files, temporary files and deleted content.
- Record processing status, errors, retries and timestamps.

### 8.3 E2EE attachment exception

If an attachment is encrypted on the sender's device before upload, the server receives ciphertext and cannot run normal content-based ClamAV scanning. Choose a clearly documented E2EE attachment path or a server-readable scanning path; do not claim both simultaneously for the same encrypted payload.

### 8.4 Object storage

Use MinIO or a managed S3-compatible service. Define:

- Private buckets by default.
- Separate prefixes/buckets for quarantine, approved media, avatars, posts, stories, clips, attachments and generated renditions.
- Access policies and service identities scoped to the minimum required buckets/actions.
- Versioning/replication or another backup strategy appropriate to the storage platform.
- Lifecycle and deletion rules.
- Encryption at rest according to the chosen storage service.

---

## 9. Realtime, WebSockets and LiveKit

### 9.1 Django Channels

Use WebSockets for events that benefit from realtime delivery, such as:

- New message notifications.
- Typing and presence indicators.
- Message delivery/read state.
- Follow requests and selected social notifications.
- Community activity updates.
- Live-room metadata and reactions.

Every WebSocket connection must authenticate and authorize access to each group/channel. Do not trust a client-supplied user ID or room ID without checking membership. Apply message-size limits, origin checks, rate limits and reconnect/backoff behavior.

Redis Channels is a fan-out layer, not durable event storage. Persist messages and important notifications before broadcasting them.

### 9.2 LiveKit

- Use a TLS-capable load balancer/reverse proxy for the API/WebSocket signalling path.
- Configure public IP advertisement and firewall rules for the deployed network.
- Enable the required WebRTC UDP range and TCP fallback, or explicitly configure UDP mux.
- Configure TURN credentials and relay ranges if TURN is used.
- Keep LiveKit API secrets in a secret manager/environment, never in frontend code.
- Issue short-lived room access tokens scoped to the specific identity, room and permissions.
- Separate call-room metadata and authorization in Django from media transport handled by LiveKit.
- Add Ingress/Egress only for the actual broadcast/recording requirements.

Do not assume that publishing only port 7880 and Coturn port 3478 is a complete WebRTC deployment.

---

## 10. Background jobs and reliable event handling

### 10.1 RabbitMQ and Celery responsibilities

Use RabbitMQ/Celery for:

- Email OTP and transactional email delivery.
- Push-notification delivery.
- Image/video processing orchestration.
- Malware-scanning jobs for server-readable uploads.
- Story expiration/archive jobs.
- Cleanup of abandoned uploads and expired temporary objects.
- Non-critical aggregate counter updates and analytics processing.

Deploy and monitor actual Celery worker processes. Use a scheduler such as Celery Beat only where periodic jobs are required, and avoid multiple uncoordinated schedulers for the same job domain.

### 10.2 Task reliability

- Make tasks idempotent; duplicate delivery must not duplicate user-visible effects.
- Configure bounded retries with exponential backoff and jitter where appropriate.
- Use dead-letter handling or a documented failed-task workflow.
- Set timeouts and resource limits for media jobs.
- Monitor queue depth, task age, retries, failures and worker availability.
- Keep critical business state in PostgreSQL, not only in the broker.

### 10.3 Database/event consistency

If a database transaction must result in an event being published, use a transactional outbox pattern or another explicitly reliable mechanism. Do not assume that writing to PostgreSQL and publishing to Kafka/RabbitMQ as two unrelated operations will always succeed together.

Kafka is deferred in the initial design. If introduced later, define event schemas and versions, partitions, ordering expectations, retention, consumer offsets, replay, replication and failure recovery.

---

## 11. Data model and integrity

Use UUIDs or another non-enumerable public identifier where appropriate. Apply foreign keys, unique constraints, check constraints, indexes and transaction boundaries deliberately.

Suggested domain entities (not a final migration script):

| Domain | Example entities |
|---|---|
| Accounts | `User`, `Profile`, `UserSession`, `Device`, `PasswordReset`, `ExternalIdentity` |
| Social graph | `Follow`, `FollowRequest`, `Block`, `Mute`, `CloseFriend` |
| Posts | `Post`, `PostMedia`, `Comment`, `Reaction`, `Repost`, `Bookmark`, `Poll`, `Hashtag` |
| Stories | `Story`, `StoryMedia`, `StoryView`, `StoryReaction`, `Highlight`, `HighlightItem` |
| Clips | `Clip`, `ClipMedia`, `ClipAudio`, `ClipRendition`, `ClipView` |
| Messaging | `Conversation`, `ConversationMember`, `Message`, `MessageAttachment`, `MessageReceipt`, `MessageReaction` |
| Communities | `Community`, `CommunityMember`, `CommunityRule`, `CommunityChannel`, `CommunityEvent` |
| Live | `LiveRoom`, `LiveParticipant`, `LiveSession`, `LiveRecording` where supported |
| Notifications | `Notification`, `PushDevice`, `NotificationPreference`, `DeliveryAttempt` |
| Media | `UploadSession`, `MediaAsset`, `MediaProcessingJob`, `MediaScanResult` |
| Moderation | `Report`, `ModeratorAssignment`, `ModerationAction`, `Appeal`, `ModerationAuditLog` |
| Search/analytics | `SearchHistory` (user-owned and deletable), privacy-minimized aggregate events |

Do not store binary media in PostgreSQL. Store object references and metadata. Do not include private-message plaintext in general search or analytics tables.

Use cursor pagination for high-volume timelines and message history. Index common filter/order combinations and validate query plans with realistic data volumes.

---

## 12. Moderation and audit design

### 12.1 Report lifecycle

Suggested states:

`submitted -> queued -> assigned -> under_review -> actioned | dismissed -> appealed (optional) -> resolved`

A report should include:

- Reporter and target references, with privacy-preserving access controls.
- Report category and user-provided explanation.
- Relevant content reference and a minimal evidence snapshot where legally and technically appropriate.
- Assigned moderator/community scope.
- State transitions, decisions, timestamps and reason codes.
- Appeal outcome where available.

### 12.2 Authorization checks

For every moderation action, verify:

- The actor is an active moderator.
- The actor has a current assignment for the relevant community or queue.
- The target content belongs to that scope or is otherwise explicitly authorized for review.
- The requested action is permitted for that role and state.
- The action is recorded in an append-only or tamper-evident audit history.

Moderation interfaces must not expose private messages, raw authentication logs, IP histories or unrestricted user search. Any exceptional escalation must be a separate, documented operator process with limited access and audit records.

### 12.3 Operational administration

Infrastructure and deployment administration is not a ChitChat user feature. Restrict it to authorized operators through a private network, VPN or equivalent strong access boundary, MFA and separate operator identities. Do not place database credentials or an operations password in the frontend, public routes, documentation or source repository.

---

## 13. Observability, backups and recovery

### 13.1 Metrics

Prometheus must have an actual collection path for each monitored service. Use native metrics endpoints or suitable exporters for the host, Nginx, Django, PostgreSQL, Redis, RabbitMQ, LiveKit and any optional Kafka/OpenSearch/MinIO components.

Track at least:

- API request rate, errors and p50/p95/p99 latency.
- WebSocket connections, disconnects and send failures.
- Database connections, slow queries, locks and replication/backup health where applicable.
- Redis memory, evictions and availability.
- RabbitMQ queue depth, oldest message age, unacked messages and consumer health.
- Celery task duration, retries and failures.
- Upload failures, malware scan failures and media-processing duration.
- LiveKit room/participant counts, connection failures and media quality indicators where available.
- Host CPU, memory, disk capacity, network bandwidth and container restarts.

A TCP socket probe proves only that a port accepted a connection. Use application-level health checks for readiness and dependency checks.

### 13.2 Logs and traces

- Emit structured logs with request/correlation IDs.
- Redact credentials, access tokens, OTPs, message bodies and sensitive personal data.
- Centralize logs with access control and retention limits.
- Add distributed tracing across API requests, database operations and background jobs where practical.
- Alert on actionable conditions rather than merely displaying a green container matrix.

### 13.3 Backup and recovery

Define and test:

- PostgreSQL automated backups and point-in-time recovery.
- Object-storage backup, replication or versioning strategy.
- Encryption and access controls for backups.
- Redis recovery expectations; ephemeral presence/cache state may be rebuilt.
- RabbitMQ recovery expectations; durable jobs must be configured appropriately, but business truth remains in PostgreSQL.
- Recovery time objective (RTO) and recovery point objective (RPO).
- Regular restore drills in an isolated environment.
- Documented incident, credential-rotation and disaster-recovery procedures.

A backup is not verified until restoration has been tested.

---

## 14. Deployment environments and configuration

Maintain separate development, staging and production environments.

### Development

- Local Docker Compose may expose selected services on `127.0.0.1` for developer access.
- Use synthetic/test accounts and non-production secrets.
- Vite development server is acceptable only for local development.

### Staging

- Production-like routing, cookie, TLS, storage and worker configuration.
- Test migrations, uploads, scanning, WebSockets, TURN connectivity and backup restoration.
- Use non-production data or properly anonymized data.

### Production

- Public exposure limited to approved edge and realtime media ports.
- Secrets supplied through a secret manager or protected runtime environment.
- `DEBUG=False`, strict host/origin configuration and secure cookies.
- Pinned images and controlled upgrade windows.
- Automated backups and monitoring alerts.
- Separate operator access; no admin command center exposed to social users.

### Configuration values (names only)

Examples of configuration keys that must be provisioned securely:

```dotenv
DJANGO_SECRET_KEY=
DATABASE_URL=
REDIS_URL=
CELERY_BROKER_URL=
OBJECT_STORAGE_ENDPOINT=
OBJECT_STORAGE_BUCKET=
OBJECT_STORAGE_ACCESS_KEY=
OBJECT_STORAGE_SECRET_KEY=
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
EMAIL_PROVIDER_CREDENTIAL=
PUSH_PROVIDER_CREDENTIAL=
```

The values must be injected at runtime from a secret store or protected environment. Never commit populated `.env` files.

---

## 15. Release gates and acceptance checklist

### P0 — Before any public launch

- [ ] All previously exposed passwords, keys and tokens are rotated.
- [ ] No credentials are present in Markdown, source files, frontend bundles, logs or Git history that remains accessible.
- [ ] Production ports are reviewed; databases, brokers, caches, scanners, object-storage consoles and monitoring are private.
- [ ] Authentication rejects invalid tokens and does not fall back to unverified username/email/query-token identity.
- [ ] Access and refresh token lifecycles, rotation, reuse detection and revocation are tested.
- [ ] Web sessions use secure cookie settings and CSRF protection where applicable; mobile secrets use secure platform storage.
- [ ] Private-account and post-audience rules are enforced by backend APIs and media delivery.
- [ ] Moderator permissions are assignment-scoped and tested against unauthorized communities and private messages.
- [ ] The E2EE product claim matches the actual shipped protocol. If not implemented, remove the E2EE claim.
- [ ] Media uploads remain private until authorization, validation and required processing complete.
- [ ] LiveKit/TURN firewall and external connectivity are tested from real mobile and restrictive networks.
- [ ] PostgreSQL and object-storage recovery have been tested.
- [ ] Django production security checks have been run and reviewed.

### P1 — Before broad growth

- [ ] Celery workers, retries, dead-letter handling and queue alerts are operational.
- [ ] Media workers have resource/time limits and handle duplicate jobs safely.
- [ ] Feed, search and message-history queries use cursor pagination and tested indexes.
- [ ] Search and discovery respect blocks, privacy, moderation and community membership.
- [ ] Push delivery works for the target platforms with token rotation and user preferences.
- [ ] Monitoring includes application-level health, not only port checks.
- [ ] Rate limits cover login, OTP, messaging, comments, reactions, follow requests, search and uploads.
- [ ] Audit logs are access-controlled and do not contain secrets or message bodies.

### P2 — Scale-up criteria

- [ ] OpenSearch is introduced only after search benchmarks justify it.
- [ ] Kafka is introduced only after event throughput/replay/consumer needs justify it.
- [ ] Read replicas, multiple application replicas and multi-zone deployment follow measured capacity and availability needs.
- [ ] LiveKit Ingress/Egress and broadcast distribution are sized for expected audience/concurrency.
- [ ] RTO/RPO, capacity and load-test targets are reviewed as usage grows.

---

## 16. Implementation sequence

1. **Security baseline:** rotate exposed credentials, remove admin route from product scope, implement strict identity validation, secure sessions, role checks and private network boundaries.
2. **Core social data:** accounts, profiles, social graph, posts, feed, privacy and authorization tests.
3. **Media pipeline:** upload sessions, quarantine, scanning for server-readable files, image/video processing, private object storage and CDN delivery.
4. **Realtime messaging:** durable message persistence, Channels/Redis events, idempotency, conversation membership checks and notification records.
5. **Stories and ChitClips:** expiry, highlights, renditions, playback and access control.
6. **Communities and moderation:** community memberships, reports, scoped assignments, actions, appeals and audit history.
7. **Calls and live:** LiveKit, TURN, firewall validation, room permissions and any required Ingress/Egress.
8. **Mobile and push:** secure mobile sessions, device registration, APNs/FCM and deep links.
9. **Scale and operations:** load tests, backups, restore drills, tracing, alerts and measured introduction of optional infrastructure.

---

## 17. Authoritative implementation references

The following references support selected implementation details. Verify the current documentation and configuration for the exact versions deployed.

1. **LiveKit self-hosting ports and firewall:** https://docs.livekit.io/transport/self-hosting/ports-firewall/  
   Documents the API/WebSocket, ICE UDP/TCP, optional UDP mux and TURN port requirements.
2. **LiveKit deployment configuration:** https://docs.livekit.io/transport/self-hosting/deployment/  
   Documents production configuration, Redis use, external IP configuration and deployment considerations.
3. **Django deployment checklist:** https://docs.djangoproject.com/en/dev/howto/deployment/checklist/  
   Covers production settings, secrets, HTTPS, host validation and `check --deploy`.
4. **OWASP Password Storage Cheat Sheet:** https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html  
   Covers password hashing choices and secure password-storage practices.
5. **OWASP Session Management Cheat Sheet:** https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html  
   Covers session lifecycle, cookies and session protection.
6. **OWASP File Upload Cheat Sheet:** https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html  
   Covers file validation, upload handling and storage protections.
7. **Docker port publishing:** https://docs.docker.com/engine/network/port-publishing/  
   Explains host-interface binding and published-port exposure behavior.
8. **Signal Protocol specifications:** https://signal.org/docs/  
   Protocol specifications should be used with a maintained implementation and a complete device/key lifecycle design; a few key fields do not constitute an E2EE system.

---

## 18. Final architecture decision

The recommended initial ChitChat deployment is a **Django modular monolith supported by PostgreSQL, Redis, RabbitMQ/Celery, private object storage, media workers and LiveKit/TURN when realtime calls are enabled**. Nginx/CDN provides the edge; Prometheus/Grafana and centralized logs provide observability.

Keep Kafka and OpenSearch optional until measurable requirements justify them. Keep infrastructure administration separate from the social product. Give moderators only assignment-scoped permissions. Treat privacy enforcement, authentication, media access and recovery as backend responsibilities.

This is the corrected target specification. Implementation claims should be marked complete only after code review, configuration review and tests demonstrate the behavior.
