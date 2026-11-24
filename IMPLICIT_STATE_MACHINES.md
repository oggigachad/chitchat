# Implicit State Machines in ChitChat

An **implicit state machine** exists whenever application behavior transitions between distinct operational modes using ad-hoc combinations of booleans, nullable variables, strings, timers, and database flags rather than an explicit finite state machine (FSM) reducer or enforced state transition table.

This document catalogs all **18 implicit state machines** identified across the ChitChat React/TypeScript frontend (`src/`) and Django/Socket.IO/Celery backend (`django_backend/chitchat_api/`), grouped into 5 architectural domains, along with their underlying state variables, transitions, Mermaid diagrams, and **impossible-state / desync risks**.

---

## Summary Index

| # | State Machine | Layer | Primary Files | Backing Variables / Columns |
| :--- | :--- | :--- | :--- | :--- |
| 1 | [App Boot, Auth Stage & Session Hydration](#1-app-boot-auth-stage--session-hydration) | Frontend | `src/App.tsx` | `stage`, `isSyncingMagicLink`, `currentUser`, `accessToken`, `isOnboarded` |
| 2 | [Multi-Flow Authentication & OTP Verification](#2-multi-flow-authentication--otp-verification) | Full-Stack | `src/components/AuthPage.tsx`, `views/auth.py`, `models.py` | `view`, `activePurpose`, `loading`, `countdown`, `OTPVerification.attempts` |
| 3 | [Username Availability Debounce Sub-Machine](#3-username-availability-debounce-sub-machine) | Frontend | `src/components/AuthPage.tsx` | `username`, `usernameChecking`, `usernameAvailable`, `usernameSuggestions` |
| 4 | [New Account Onboarding Setup](#4-new-account-onboarding-setup) | Frontend | `src/components/NewAccountSetupModal.tsx` | `uploading`, `detectingLoc`, `locFocused`, `submitting`, `isOnboarded` |
| 5 | [End-to-End Call Lifecycle & WebRTC Signaling](#5-end-to-end-call-lifecycle--webrtc-signaling) | Full-Stack | `Dashboard.tsx`, `CallStudio.tsx`, `views/calls.py`, `sio.py` | `incomingCallBanner`, `pendingJoinCall`, `activeCall`, `localStream`, `remoteStream`, `screenStream`, `CallSession.status` |
| 6 | [In-Call Media & Push-to-Talk Controls](#6-in-call-media--push-to-talk-controls) | Frontend | `src/components/CallStudio.tsx` | `micMuted`, `cameraOff`, `audioOnly`, `pushToTalk`, `isRecording`, `screenStream` |
| 7 | [Conversation Privacy & Message Request Gate](#7-conversation-privacy--message-request-gate) | Full-Stack | `MessagingView.tsx`, `views/messaging.py`, `models.py` | `Conversation.status`, `request_recipient_id`, `inboxTab`, `handlingRequest` |
| 8 | [Message Composer & Delivery Lifecycle](#8-message-composer--delivery-lifecycle) | Full-Stack | `MessagingView.tsx`, `models.py` | `msgText`, `editingMsg`, `replyTo`, `typingUsers`, `Message.status`, `deleted` |
| 9 | [User Presence & Socket Session Tracking](#9-user-presence--socket-session-tracking) | Full-Stack | `sio.py`, `models.py`, `MessagingView.tsx` | `ChitChatUser.presence`, `last_seen`, `online_sockets`, `user_sockets` |
| 10 | [Social Graph & Account Privacy Relationship](#10-social-graph--account-privacy-relationship) | Full-Stack | `UserProfile.tsx`, `views/users.py`, `models.py` | `is_private`, `followers`, `following`, `follow_requests`, `blocked_users` |
| 11 | [Post Creation Multi-Step Wizard](#11-post-creation-multi-step-wizard) | Frontend | `src/components/CreatePostModal.tsx` | `isOpen`, `step`, `mediaType`, `activeEditTab`, `isDragging`, `submitting`, `showDiscardDialog` |
| 12 | [Story Entity TTL & Viewer Playback](#12-story-entity-ttl--viewer-playback) | Full-Stack | `StoryViewerModal.tsx`, `CreateStoryModal.tsx`, `models.py` | `expires_at`, `is_archived`, `currentIndex`, `progress`, `isPaused`, `isVideoStory` |
| 13 | [ChitClips (Reels) Vertical Feed Player](#13-chitclips-reels-vertical-feed-player) | Frontend | `src/components/ChitClips.tsx` | `loading`, `currentIndex`, `isPlaying`, `videoLoadError`, `commentsOpen` |
| 14 | [AirDrop Nearby Radar & Live QR Scanner](#14-airdrop-nearby-radar--live-qr-scanner) | Full-Stack | `AirDropQRScanner.tsx`, `sio.py` | `mode`, `bluetoothScanning`, `connectingUser`, `successUser`, `cameraError` |
| 15 | [Dashboard URL Router & Modal Multiplexer](#15-dashboard-url-router--modal-multiplexer) | Frontend | `src/components/Dashboard.tsx` | `activeTab`, `activePostId`, `targetProfileUsername`, + 9 modal booleans |
| 16 | [Productivity Workspace: Kanban, Docs & Whiteboard](#16-productivity-workspace-kanban-docs--whiteboard) | Full-Stack | `ProductivityHub.tsx`, `models.py`, `sio.py` | `ProductivityTask.status`, `activeNoteId`, `drawing`, `lastPosRef` |
| 17 | [Notification Delivery, Snooze & Moderation Queue](#17-notification-delivery-snooze--moderation-queue) | Full-Stack | `Dashboard.tsx`, `views/moderation.py`, `models.py` | `Notification.read`, `snoozed_until`, `notification_mode`, `UserReport.status` |
| 18 | [File Upload Scan & Transactional Outbox Relay](#18-file-upload-scan--transactional-outbox-relay) | Backend | `CloudDrive.tsx`, `infra.py`, `tasks.py`, `models.py` | `uploading`, `uploadProgress`, ClamAV file state, `TransactionalOutbox.processed` |

---

## Domain 1: Authentication, Session & Onboarding

### 1. App Boot, Auth Stage & Session Hydration
- **Location**: `src/App.tsx` (lines 19–591)
- **Backing Variables**:
  - `stage`: `'landing' | 'auth' | 'dashboard'`
  - `isSyncingMagicLink`: `boolean`
  - `currentUser`: `object | null` (hydrated from `localStorage` & `/api/auth/me`)
  - `accessToken` / `refreshToken`: `string`
  - `currentUser.isOnboarded`: `boolean`

```mermaid
stateDiagram-v2
    [*] --> Landing : No token & root URL
    [*] --> Auth : /login, /signup, or ?error=
    [*] --> MagicLinkSyncing : ?magic_token=, #access_token=, or ?code=
    [*] --> ValidatingToken : Stored accessToken in localStorage

    Landing --> Auth : handleEnterAuth()
    Auth --> Landing : onBackToLanding()
    Auth --> DashboardOnboarding : onSuccess (isOnboarded == false)
    Auth --> DashboardReady : onSuccess (isOnboarded == true)

    MagicLinkSyncing --> DashboardOnboarding : Token exchange OK (new user)
    MagicLinkSyncing --> DashboardReady : Token exchange OK (existing user)
    MagicLinkSyncing --> StuckLoadingScreen : Magic link fetch fails!

    ValidatingToken --> DashboardReady : GET /api/auth/me 200 OK
    ValidatingToken --> RefreshingToken : HTTP 401 & refreshToken exists
    ValidatingToken --> DashboardOffline : Network error (offline fallback)
    RefreshingToken --> DashboardReady : POST /api/auth/refresh 200 OK
    RefreshingToken --> Auth : Refresh failed -> clear storage

    DashboardOnboarding --> DashboardReady : NewAccountSetupModal onComplete()
    DashboardReady --> Landing : handleLogout()
```

- **Implicit Pitfalls / Impossible States**:
  - **Infinite Loading Trap (`StuckLoadingScreen`)**: In `App.tsx#L196-L256`, when `directToken`, `#access_token=`, or `?code=` is present, `setStage('dashboard')` is called *before* the network verification succeeds. If `/api/auth/magic-login` returns non-200 or throws, `isSyncingMagicLink` becomes `false`, `stage` stays `'dashboard'`, and `currentUser` remains `null`—permanently triggering the guard `stage === 'dashboard' && (!currentUser || !accessToken)` at line 527 (`"Signing you into ChitChat..."`).
  - **Account Switcher Bypass**: `handleSwitchAccount` (`App.tsx#L476-L485`) sets `stage = 'dashboard'` directly using cached `SavedAccount` tokens without running the 401->refresh validation flow used on initial mount.

---

### 2. Multi-Flow Authentication & OTP Verification
- **Location**: `src/components/AuthPage.tsx` (lines 63–390) & `django_backend/chitchat_api/views/auth.py` (lines 22–281)
- **Backing Variables**:
  - Frontend: `view` (`'login' | 'signup' | 'forgot' | 'magiclink' | 'otp'`), `activePurpose` (`'login' | 'signup' | 'recovery'`), `loading` (`boolean`), `countdown` (`0..300`), `error` (`string | null`)
  - Backend (`OTPVerification`): row existence, `attempts` (`0..5`), `expires_at` (`now + 10m`)

```mermaid
stateDiagram-v2
    [*] --> LoginForm
    LoginForm --> SubmittingPassword : Submit with password
    SubmittingPassword --> Authenticated : POST /api/auth/login 200
    SubmittingPassword --> LoginForm : 401/400 Error

    LoginForm --> RequestingOTP : Submit without password / "Sign In with Code"
    LoginForm --> SignupForm : "Create new account"
    LoginForm --> ForgotForm : "Forgot password?"

    SignupForm --> RequestingOTP : Submit signup details (purpose='signup')
    ForgotForm --> RequestingOTP : Submit identifier + newPassword (purpose='recovery')

    RequestingOTP --> AwaitingOTP : POST /api/auth/request-otp 200 (countdown=300, attempts=0)
    RequestingOTP --> LoginForm : Error (from login)
    RequestingOTP --> SignupForm : Username taken / validation error

    AwaitingOTP --> VerifyingOTP : Submit 6-digit code
    VerifyingOTP --> AwaitingOTP : Invalid code (attempts < 5)
    VerifyingOTP --> OTPLockedOrExpired : attempts >= 5 (HTTP 429, row deleted) or >10m
    OTPLockedOrExpired --> RequestingOTP : Resend code
    VerifyingOTP --> Authenticated : Code valid -> JWT issued & OTP row deleted
```

- **Implicit Pitfalls / Impossible States**:
  - **Dead Union Member**: `'magiclink'` is part of `view`'s TypeScript type (`AuthPage.tsx#L63`), but `setView('magiclink')` is never called anywhere in the file.
  - **Frontend vs. Backend Timer Drift**: Frontend `countdown` initializes to `300` seconds (5 minutes) at `AuthPage.tsx#L319`, whereas backend `expires_at` is `10` minutes (`auth.py#L75`).
  - **Cross-View Purpose Coupling**: `view` and `activePurpose` are separate `useState` hooks; navigating back from `'otp'` or `'forgot'` to `'login'` updates `view` without resetting `activePurpose` until the next OTP request completes.

---

### 3. Username Availability Debounce Sub-Machine
- **Location**: `src/components/AuthPage.tsx` (lines 91–94, 168–198, 281–285)
- **Backing Variables**: `username`, `usernameChecking` (`boolean`), `usernameAvailable` (`boolean | null`), `usernameSuggestions` (`string[]`)
- **States**:
  1. `TooShort` (`username.trim().length < 3` -> `usernameAvailable = null`)
  2. `Debouncing` (300ms `setTimeout` pending, `usernameChecking = true`)
  3. `Available` (`usernameChecking = false`, `usernameAvailable = true`)
  4. `TakenWithSuggestions` (`usernameChecking = false`, `usernameAvailable = false`, `usernameSuggestions` populated)
  5. `UnknownError` (network failure -> `usernameChecking = false`, `usernameAvailable = null`)
- **Implicit Pitfall**: Setting `setUsernameChecking(true)` immediately before the 300ms debounce timer (`AuthPage.tsx#L177`) displays a checking state even while the user is still actively typing characters.

---

### 4. New Account Onboarding Setup
- **Location**: `src/components/NewAccountSetupModal.tsx` (lines 18–140)
- **Backing Variables**: `uploading`, `detectingLoc`, `locFocused`, `submitting`, `isPrivate`, `error`
- **States**: Orthogonal concurrent sub-machines for **Avatar Upload** (`Idle -> Uploading -> Uploaded | UploadError`), **City Detection** (`Idle -> GeolocationDetecting -> DropdownSuggestionsOpen | Selected`), and **Profile Save** (`Editing -> Submitting -> Onboarded`).
- **Implicit Pitfall**: The submit button (`disabled={submitting}` at line 391) does **not** check `uploading`. A user can select a photo and click `"Complete Profile Setup"` while `uploading === true`, saving `/default_avatar.svg` before `/api/files/upload` resolves.

---

## Domain 2: Real-Time Calling, WebRTC & Media

### 5. End-to-End Call Lifecycle & WebRTC Signaling
- **Location**: `src/components/Dashboard.tsx` (`#L135-L136`, `#L504-L506`, `#L682-L702`, `#L999-L1055`), `src/components/CallStudio.tsx` (`#L49-L498`), `django_backend/chitchat_api/views/calls.py` (`#L64-L134`), `sio.py` (`#L235-L257`)
- **Backing Variables**:
  - Dashboard: `incomingCallBanner`, `pendingJoinCall`, `activeTab`
  - CallStudio: `activeCall`, `localStream`, `remoteStream`, `screenStream`, `peerConnectionRef`, `pendingIceCandidatesRef`
  - Backend: `CallSession.status` (`'active' | 'ended' | 'missed'`)

```mermaid
stateDiagram-v2
    [*] --> IdleLobby

    IdleLobby --> OutgoingInit : POST /api/calls (Host)
    IdleLobby --> IncomingBanner : Socket 'call:incoming' (Callee)

    IncomingBanner --> IdleLobby : Decline (posts Missed Call to chat)
    IncomingBanner --> JoiningMedia : Accept (pendingJoinCall -> CallStudio)
    OutgoingInit --> JoiningMedia : setActiveCall + startLocalMedia

    JoiningMedia --> WaitingInRoom : Camera+Mic acquired -> emit 'webrtc:join-room'
    JoiningMedia --> WaitingInRoomAudioFallback : Webcam failed -> Audio-only fallback

    WaitingInRoom --> OfferCreated : Host receives 'webrtc:user-joined' -> send Offer
    WaitingInRoom --> AnswerCreated : Callee receives Offer -> flush ICE queue -> send Answer

    OfferCreated --> ConnectedP2P : Receive Answer -> flush pendingIceCandidatesRef -> ontrack
    AnswerCreated --> ConnectedP2P : pc.ontrack fires (remoteStream set)

    ConnectedP2P --> ScreenSharingP2P : toggleScreenShare() -> sender.replaceTrack(screen)
    ScreenSharingP2P --> ConnectedP2P : Stop share / track.onended -> sender.replaceTrack(cam)

    WaitingInRoom --> Ended : handleEndCall() -> PUT /api/calls/:id {status:'ended'}
    ConnectedP2P --> Ended : handleEndCall() -> PUT /api/calls/:id {status:'ended'}
    Ended --> IdleLobby : stopAllMedia() + setActiveCall(null)
```

- **Implicit Pitfalls / Impossible States**:
  - **Asymmetric Decline / Orphaned Active Call**: When the callee clicks **Decline** on `incomingCallBanner` (`Dashboard.tsx#L1030-L1049`), it clears the local banner and posts `"📞 Missed call"` in chat, **without** calling `PUT /api/calls/:id` (`status: 'missed'`) or emitting a hangup event. The caller remains stuck in `WaitingInRoom` with `CallSession.status === 'active'`.
  - **Unpropagated Remote Hangup**: In `CallStudio.tsx`, `handleEndCall` sends `PUT /api/calls/:id` (`calls.py#L133` emits `call:state_updated`), **not** a listener in `CallStudio.tsx` that tears down the peer's `activeCall`. When one user ends the call, the other user's `CallStudio` stays open with a frozen/stopped `remoteStream`.

---

### 6. In-Call Media & Push-to-Talk Controls
- **Location**: `src/components/CallStudio.tsx` (lines 67–78, 205–224, 444–509, 615–680)
- **Backing Variables**: `micMuted`, `cameraOff`, `audioOnly`, `pushToTalk`, `screenStream`, `isRecording`, `videoFilter`
- **Implicit Pitfalls**:
  - **Push-to-Talk Desync**: The `Space` key listener (`CallStudio.tsx#L207-L216`) calls `setMicMuted(false)` / `setMicMuted(true)` React state, **without** mutating `localStream.getAudioTracks().forEach(t => t.enabled = ...)` (unlike `toggleMic` at line 445). Thus, Push-to-Talk updates the UI badge while leaving the actual WebRTC audio track unchanged!
  - **Overlapping Video Visibility Flags**: Rendering chooses between `remoteStream`, `screenStream`, `localStream && !cameraOff && !audioOnly`, and the avatar fallback (`CallStudio.tsx#L615-L660`), meaning if `remoteStream` is active, starting `screenStream` locally hides the local screen preview behind `remoteStream`.

---

## Domain 3: Messaging, Conversations & Presence

### 7. Conversation Privacy & Message Request Gate
- **Location**: `django_backend/chitchat_api/models.py` (`#L321-L360`), `views/messaging.py` (`#L60-L185`), `src/components/MessagingView.tsx` (`#L137-L183`, `#L1195-L1225`)
- **Backing Variables**:
  - Backend: `Conversation.status` (`'active' | 'pending_request' | 'declined'`), `request_recipient_id`
  - Derived DTO flags: `isRequest`, `requestPendingForSender`
  - Frontend: `inboxTab` (`'primary' | 'requests'`), `handlingRequest` (`boolean`)

```mermaid
stateDiagram-v2
    [*] --> EvaluatingPrivacy : POST /api/conversations (direct)
    EvaluatingPrivacy --> BlockedRejected : Blocked by either user (HTTP 403)
    EvaluatingPrivacy --> ActiveChat : Recipient follows sender
    EvaluatingPrivacy --> PendingRequest : Recipient does NOT follow sender

    state PendingRequest {
        [*] --> SenderWaiting : Viewer == Initiator (composer locked)
        [*] --> RecipientReviewing : Viewer == Recipient (in Requests tab)
    }

    PendingRequest --> ActiveChat : Recipient POST /accept (status='active')
    PendingRequest --> DeclinedDeleted : Recipient POST /decline
```

- **Implicit Pitfall**: `Conversation.status = 'pending_request'` is evaluated only at conversation creation time (`messaging.py#L94-L97`). If the recipient later follows the sender via their profile, the conversation remains stuck in `pending_request` until manually accepted.

---

### 8. Message Composer & Delivery Lifecycle
- **Location**: `src/components/MessagingView.tsx` (`#L120-L126`, `#L264-L392`) & `django_backend/chitchat_api/models.py` (`#L363-L407`)
- **Backing Variables**:
  - Composer state: `msgText`, `editingMsg` (`object | null`), `replyTo` (`object | null`), `showStickerTray` (`boolean`), `typingUsers` (`string[]`)
  - Message persistence: `Message.status` (`'sent' | 'delivered' | 'read'`), `Message.deleted` (`boolean`), `Message.pinned` (`boolean`), frontend `deliveryState`
- **States**:
  - **Composer**: `Idle` -> `TypingNew` (`typing:start` emitted) | `ReplyingToMessage` (`replyTo != null`) | `EditingExistingMessage` (`editingMsg != null`) -> `Sending` -> `Idle` (`typing:stop` emitted).
  - **Message Entity**: `Sent` -> `Delivered` -> `Read` -> `SoftDeleted` (`deleted = true`).
- **Implicit Pitfalls**:
  - **Simultaneous Edit + Reply**: `editingMsg` and `replyTo` are independent nullable variables (`MessagingView.tsx#L122-L123`). Clicking *Reply* on message A and *Edit* on message B activates both states at once; submitting runs the `if (editingMsg)` branch (`#L311-L323`), leaving `replyTo` dangling on screen!
  - **Typing Indicator Leak**: `typing:start` is emitted when `msgText` is non-empty (`#L292`), but if the user switches `activeConversationId` before clearing the input or sending, `typing:stop` is never emitted to the previous room.
  - **Property Name Split**: Backend serializes `Message.status` (`'sent' | 'delivered' | 'read'`), whereas the Socket.IO `messages:read` handler in `MessagingView.tsx#L270` writes `deliveryState: 'read'`.

---

### 9. User Presence & Socket Session Tracking
- **Location**: `django_backend/chitchat_api/sio.py` (`#L34-L143`), `models.py` (`#L17-L18`), `MessagingView.tsx` (`#L73-L85`)
- **Backing Variables**:
  - In-memory (`sio.py`): `online_sockets` (`sid -> user_id`), `user_sockets` (`user_id -> set(sid)`)
  - Database (`ChitChatUser`): `presence` (`'online' | 'offline' | 'busy' | 'invisible'`), `last_seen` (`DateTime`)
- **Transitions**:
  - `SocketConnect` -> `auth:identify` -> adds `sid` to `user_sockets[uid]`, sets DB `presence = 'online'`
  - `SocketDisconnect` -> removes `sid` from `user_sockets[uid]`; **only when `set` becomes empty** does it transition DB `presence = 'offline'` and update `last_seen`.
- **Implicit Pitfalls**:
  - **Custom Presence Overwrite**: Although `ChitChatUser.presence` supports `'busy'` and `'invisible'` (`models.py#L17`), `auth_identify` (`sio.py#L140`) unconditionally resets `presence` to `'online'` on every page reload or new tab!
  - **Multi-Worker / Restart Ghosting**: `online_sockets` and `user_sockets` are Python process-local dicts (`sio.py#L34-L35`). If the ASGI server restarts while users are connected, `disconnect` never runs, leaving those users permanently `'online'` in PostgreSQL until they reconnect and disconnect.

---

## Domain 4: Social Graph, Content Creation & Playback

### 10. Social Graph & Account Privacy Relationship
- **Location**: `django_backend/chitchat_api/views/users.py` (`#L51-L69`, `#L286-L380`), `src/components/UserProfile.tsx` (`#L67-L69`, `#L334-L380`)
- **Backing Variables**:
  - Backend (`ChitChatUser`): `is_private` (`boolean`), JSON lists `followers`, `following`, `follow_requests`, `blocked_users`, plus `UserBlock` table
  - Frontend (`UserProfile.tsx`): `isFollowing` (`boolean`), `isPending` (`boolean`), `isBlocked` (`boolean`)

```mermaid
stateDiagram-v2
    [*] --> NotFollowingPublic : target.is_private == false
    [*] --> NotFollowingPrivate : target.is_private == true

    NotFollowingPublic --> Following : POST /follow or /qr-follow
    NotFollowingPrivate --> FollowRequested : POST /follow (added to target.follow_requests)
    NotFollowingPrivate --> Following : POST /qr-follow (QR bypasses request?) or Request Approved

    FollowRequested --> NotFollowingPrivate : POST /follow again (cancel) or Declined
    FollowRequested --> Following : Target approves OR Target switches Private -> Public!

    Following --> MutualFriends : Target also follows Viewer (unlocks Post Share & Direct Chat)
    Following --> NotFollowingPublic : POST /follow (unfollow, if public)
    Following --> NotFollowingPrivate : POST /follow (unfollow, if private)

    NotFollowingPublic --> Blocked : POST /block
    NotFollowingPrivate --> Blocked : POST /block
    Following --> Blocked : POST /block
    Blocked --> NotFollowingPublic : POST /block (unblock)
```

- **Implicit Pitfalls**:
  - **Denormalized JSON Array Drift**: Relationship state is duplicated across `viewer.following`, `target.followers`, `target.follow_requests`, `viewer.blocked_users`, and `UserBlock` rows without database-level transactions (`transaction.atomic()`) or row locks (`select_for_update()`). Concurrent requests can create one-way half-follows (`viewer.id in target.followers` while `target.id not in viewer.following`).
  - **Boolean Soup in `UserProfile.tsx`**: Three booleans (`isFollowing`, `isPending`, `isBlocked`) represent 4 mutually exclusive states (`2³ = 8` combinations, 4 of which are invalid).

---

### 11. Post Creation Multi-Step Wizard
- **Location**: `src/components/CreatePostModal.tsx` (lines 51–241)
- **Backing Variables**: `isOpen`, `step` (`'upload' | 'edit' | 'details'`), `mediaType` (`'image' | 'video'`), `activeEditTab` (`'filters' | 'adjustments'`), `isDragging`, `submitting`, `showDiscardDialog`

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> UploadStep : isOpen = true

    state UploadStep {
        [*] --> DropzoneIdle
        DropzoneIdle --> DraggingOver : onDragOver
        DraggingOver --> DropzoneIdle : onDragLeave
    }

    UploadStep --> EditStep : Image selected (mediaType='image')
    UploadStep --> DetailsStep : Video selected (mediaType='video', skips Edit!)

    state EditStep {
        [*] --> FiltersTab
        FiltersTab --> AdjustmentsTab : activeEditTab='adjustments'
        AdjustmentsTab --> FiltersTab : activeEditTab='filters'
    }

    EditStep --> UploadStep : Back arrow
    EditStep --> DetailsStep : "Next"

    DetailsStep --> EditStep : Back arrow (if image)
    DetailsStep --> UploadStep : Back arrow (if video)
    DetailsStep --> UploadingFiles : "Share" (submitting=true)

    UploadingFiles --> CreatingPost : POST /api/files/upload 200
    UploadingFiles --> DetailsStep : Upload error / blob: guard
    CreatingPost --> Closed : POST /api/social/posts 201 -> resetAndClose()

    UploadStep --> DiscardPrompt : Close clicked while dirty
    EditStep --> DiscardPrompt : Backdrop / Close clicked
    DetailsStep --> DiscardPrompt : Backdrop / Close clicked
    DiscardPrompt --> Closed : Confirm Discard -> resetAndClose()
```

- **Implicit Pitfall**: Backing up from `EditStep` to `UploadStep` (`setStep('upload')` at line 269) leaves the previously selected `mediaFile` and `mediaPreview` populated; clicking `X` on the `UploadStep` then unexpectedly triggers `showDiscardDialog` even though the user appears to be on an empty upload screen.

---

### 12. Story Entity TTL & Viewer Playback
- **Location**: `django_backend/chitchat_api/models.py` (`#L261-L293`), `src/components/CreateStoryModal.tsx`, `src/components/StoryViewerModal.tsx` (`#L62-L256`)
- **Backing Variables**:
  - Entity (`Story`): `expires_at` (24h window), `is_archived` (`boolean`), `Highlight.story_ids`
  - Viewer (`StoryViewerModal`): `isOpen`, `currentIndex`, `progress` (`0..100`), `isPaused`, `isMuted`, `sendingReply`, derived `isVideoStory`
- **States**:
  - **Story Entity**: `ValidatingDuration` (client rejects video `> 60s`) -> `ActiveInTray` (`now < expires_at && !is_archived`) -> `ExpiredHidden` (`now >= expires_at`) | `Archived` (`is_archived = true`) | `PersistedInHighlight` (referenced by `Highlight.story_ids` even after 24h expiry).
  - **Story Viewer**:
    - `ImageOrTextPlaying`: `setInterval` ticks `+2%` every `100ms` (5 seconds total) -> `handleNextStory()`.
    - `VideoPlaying`: `<video onTimeUpdate>` drives `progress` up to `min(duration, 60s)`; `onEnded` or `currentTime >= 60` -> `handleNextStory()`.
    - `Paused`: `isPaused = true` halts interval or calls `videoRef.current.pause()`.
- **Implicit Pitfall**: Typing a story reply does not automatically set `isPaused = true` on input focus (`StoryViewerModal.tsx#L185` only sets `setIsPaused(false)` *after* sending), so the 5-second timer can advance to the next person's story mid-sentence unless the user manually pauses first!

---

### 13. ChitClips (Reels) Vertical Feed Player
- **Location**: `src/components/ChitClips.tsx` (lines 35–185, 300–400)
- **Backing Variables**: `loading`, `clips`, `currentIndex`, `isPlaying`, `isMuted`, `videoLoadError`, `commentsOpen`, `captionExpanded`, `showHeartBurst`
- **States**: `LoadingFeed` -> `EmptyFeed` | `PlayingActiveClip` <-> `PausedClip` | `StreamErrorOverlay` (`videoLoadError = true`), with `CommentsModalLock` (`commentsOpen = true` disables keyboard/wheel clip navigation).
- **Implicit Pitfall**: `handleAddComment` (`ChitClips.tsx#L284-L295`) has a `catch` fallback that appends a synthetic local comment (`id: "c_..."`) on network failure, creating a phantom comment state that does not exist in PostgreSQL and cannot be liked or replied to.

---

### 14. AirDrop Nearby Radar & Live QR Scanner
- **Location**: `src/components/AirDropQRScanner.tsx` (`#L33-L236`) & `django_backend/chitchat_api/sio.py` (`#L145-L164`)
- **Backing Variables**: `mode` (`'airdrop' | 'qr'`), `bluetoothScanning`, `connectingUser`, `successUser`, `cameraError`, Socket room `airdrop:radar`
- **States**:
  - **`mode === 'airdrop'`**: `BroadcastingRadar` (`airdrop:join`) -> `BluetoothDevicePicker` (`bluetoothScanning`) -> `SendingFollow` (`connectingUser != null`) -> `ConnectedCelebration` (`successUser != null` -> auto-closes modal after 1200ms).
  - **`mode === 'qr'`**: `StartingCamera` -> `BarcodeDetectingLoop` (`setInterval` 450ms) | `CameraFallbackManualInput` (`cameraError != null`) -> `SendingFollow`.
- **Implicit Pitfall**: `handleAirDropConnect` uses nested `setTimeout`s (`600ms` then `1200ms` at lines 218–231) without cleanup on unmount; closing the modal early fires state updates on an unmounted component.

---

## Domain 5: Navigation, Productivity, Moderation & Infrastructure

### 15. Dashboard URL Router & Modal Multiplexer
- **Location**: `src/components/Dashboard.tsx` (lines 87–286)
- **Backing Variables**:
  - Primary view: `activeTab` (`'feed' | 'clips' | 'messages' | 'calls' | 'productivity' | 'drive' | 'notifications' | 'explore' | 'profile' | 'settings'`)
  - Route parameters: `activePostId`, `activeConversationId`, `targetProfileUsername`
  - 9 independent boolean overlays: `notificationsDrawerOpen`, `moreMenuOpen`, `airDropOpen`, `editProfileOpen`, `createPostOpen`, `activityModalOpen`, `appearanceModalOpen`, `reportModalOpen`, `floatingChatOpen`
- **Implicit Pitfalls**:
  - **Unbounded Overlay Stacking**: Because overlays are 9 separate booleans (`2⁹ = 512` combinations) instead of an exclusive `activeOverlay: OverlayType | null`, opening `/p/:postId` from `notificationsDrawerOpen` while `floatingChatOpen` and `incomingCallBanner` are active renders 4 overlapping layers simultaneously.
  - **Unused Tab Value**: `'notifications'` is in `activeTab`'s union (`Dashboard.tsx#L88`), yet visiting `/notifications` (`#L221-L222`) opens `notificationsDrawerOpen = true` instead of switching `activeTab`.

---

### 16. Productivity Workspace: Kanban, Docs & Whiteboard
- **Location**: `src/components/ProductivityHub.tsx` (`#L41-L266`), `django_backend/chitchat_api/models.py` (`#L508-L533`), `sio.py` (`#L219-L233`)
- **Sub-Machines**:
  1. **Kanban Task Status** (`ProductivityTask.status`): `'todo' <-> 'in_progress' <-> 'review' <-> 'done'` (unrestricted all-to-all transitions via card buttons or `#task` chat conversion).
  2. **Collaborative Shared Notes**: `NewUnsavedDraft` (`activeNoteId == null`, local-only edits) -> `SavedLiveSyncedDoc` (`activeNoteId != null`, keystrokes emit `doc:edit` -> `doc:remote_edit` to all connected clients, **without** auto-persisting to PostgreSQL until `"Save"` is clicked!).
  3. **Interactive Whiteboard Pointer**: `Idle` -> `DrawingStroke` (`drawing = true`, `lastPosRef = {x, y}`, emits `whiteboard:draw` per mouse/touch move) -> `Idle` (`onMouseUp` / `onMouseLeave`).

---

### 17. Notification Delivery, Snooze & Moderation Queue
- **Location**: `django_backend/chitchat_api/models.py` (`#L610-L672`), `Dashboard.tsx` (`#L704-L722`), `views/moderation.py` (`#L70-L116`)
- **Sub-Machines**:
  1. **Notification Lifecycle**:
     - User gate (`ChitChatUser.notification_mode`): `'active'` | `'paused'` (suppresses sound/push) | `'stopped'` (drops notifications).
     - Item state: `Unread` (`read=False, snoozed_until=None`) -> `Snoozed` (`PUT /api/notifications/:id` sets `read=True` and `snoozed_until=now + N min`) -> `Read` (`read=True`) -> `Deleted`.
     - *Pitfall*: Because snoozing sets `read: true` (`Dashboard.tsx#L711`), once `snoozed_until` passes, no background job flips `read` back to `false` or re-emits `notification:new`—so a snoozed notification silently becomes an already-read notification!
  2. **Moderation Report Lifecycle** (`UserReport.status`):
     - `'pending'` -> `'resolved'` (on `resolve`, `hide_content`, `warn_user`) | `'dismissed'` (on `dismiss`).
     - *Pitfall*: `take_moderation_action` (`moderation.py#L96`) has no guard checking `report.status == 'pending'`, allowing already-dismissed reports to be re-transitioned to `'resolved'` repeatedly.

---

### 18. File Upload Scan & Transactional Outbox Relay
- **Location**: `src/components/CloudDrive.tsx` (`#L42-L78`), `django_backend/chitchat_api/infra.py` (`#L135-L228`), `tasks.py` (`#L315-L412`), `models.py` (`#L716-L726`)
- **Sub-Machines**:
  1. **Cloud File Upload & Malware Quarantine**:
     - Frontend: `Idle (0%)` -> `UploadingBatch (15%..99%)` -> `CompletedResetting (100% -> 500ms timeout -> 0%)`.
     - Backend storage: `SyncClamAVCheck` -> `MinIOBucketStored` (`/chitchat-media/...`) | `LocalUploadsFallback` (`/uploads/...`) -> `AsyncClamAVScan` (`tasks.async_clamav_scan`).
     - *Pitfall*: If `async_clamav_scan` (`tasks.py#L340-L345`) detects malware asynchronously, it calls `os.remove(file_path)` on disk **without** deleting or marking the `CloudFile` row in PostgreSQL, leaving a `DanglingInfectedRecord` pointing to a 404 URL.
  2. **Transactional Outbox Relay (`TransactionalOutbox`)**:
     - `Pending` (`processed = False, processed_at = None`) -> `RelayingBatch` (`relay_transactional_outbox` selects up to 50 rows) -> `PublishedToKafka` (`processed = True, processed_at = now`) -> `OpenSearchIndexed`.
     - *Pitfall*: `tasks.py#L383` queries `TransactionalOutbox.objects.filter(processed=False)[:50]` outside `transaction.atomic()` without `select_for_update(skip_locked=True)`. Concurrent Celery Beat/Worker runs can read the same `Pending` rows and publish duplicate events to Kafka.

---

## Key Recommendations for Hardening

1. **Replace Boolean Flag Clusters with Discriminated Unions (`useReducer` / TypeScript ADTs)**:
   - Especially in `App.tsx` (`stage` + `isSyncingMagicLink` + `currentUser`), `MessagingView.tsx` (`composerMode: { type: 'new' } | { type: 'reply', target } | { type: 'edit', target }`), `UserProfile.tsx` (`relationship: 'none' | 'requested' | 'following' | 'blocked'`), and `Dashboard.tsx` (`activeModal`).
2. **Close Terminal State Loops in Real-Time Flows**:
   - Emit call hangup/decline events (`call:ended` / `call:declined`) over Socket.IO and update `CallSession.status` when either party declines or hangs up.
   - Fix Push-to-Talk in `CallStudio.tsx` so keydown/keyup toggles `AudioTrack.enabled` alongside `micMuted`.
3. **Add Atomic Row Locks on Backend State Transitions**:
   - Wrap `toggle_follow` (`views/users.py`) and `relay_transactional_outbox` (`tasks.py`) in `transaction.atomic()` with `select_for_update()` so concurrent requests cannot create asymmetric social graphs or duplicate Kafka events.
