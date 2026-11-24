import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import {
  infraState,
  promRegistry,
  httpRequestsCounter,
  realtimeMessagesCounter,
  activeWebSocketsGauge,
  probeAllDockerInfra,
  syncStateToPostgres,
  loadStateFromPostgres,
  checkRedisRateLimit,
  setRedisPresence,
  uploadFileToMinio,
  publishBackgroundJob,
  indexDocumentInOpenSearch,
  scanFileWithClamAV,
} from './infra.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  },
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Prometheus HTTP Metrics Middleware
app.use((req, res, next) => {
  res.on('finish', () => {
    httpRequestsCounter.inc({
      method: req.method,
      route: req.route ? req.route.path : req.path,
      status: String(res.statusCode),
    });
  });
  next();
});

// Prometheus Metrics Scrape Endpoint (Scraped by chitchat-prometheus container)
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', promRegistry.contentType);
  res.end(await promRegistry.metrics());
});

// Docker Infrastructure Health & Topology Status Endpoint
app.get('/api/infra/status', async (req, res) => {
  const status = await probeAllDockerInfra();
  res.json({
    architecture: 'Host Frontend + Host Backend -> Dockerized Infrastructure',
    services: status,
    timestamp: new Date().toISOString(),
  });
});

const JWT_SECRET = process.env.JWT_SECRET || 'chitchat_super_secret_jwt_key_2026';
const REFRESH_SECRET = process.env.REFRESH_SECRET || 'chitchat_refresh_secret_key_2026';

// Ensure uploads and data directories exist
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

app.use('/uploads', express.static(UPLOADS_DIR));

// Multer setup for real file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `${Date.now()}-${base}${ext}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

const defaultDB = {
  users: [],
  sessions: [],
  otpCodes: {}, // identifier -> { code, expiresAt, purpose, payload, createdAt }
  auditLogs: [],
  posts: [],
  stories: [],
  conversations: [],
  messages: [],
  calls: [],
  files: [],
  folders: [],
  notes: [],
  tasks: [],
  events: [],
  announcements: [],
  whiteboardStrokes: [],
  workflows: [],
  notifications: [],
  blocks: [],
  reports: [],
};

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return { ...defaultDB, ...parsed };
    }
  } catch (e) {
    console.error('Error loading DB:', e);
  }
  return structuredClone(defaultDB);
}

let db = loadDB();

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
    syncStateToPostgres(db);
  } catch (e) {
    console.error('Error saving DB:', e);
  }
}

function logSecurityEvent(userId, eventType, details, req = null) {
  const entry = {
    id: crypto.randomUUID(),
    userId,
    eventType,
    details,
    ip: req ? (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1') : '127.0.0.1',
    userAgent: req ? (req.headers['user-agent'] || 'Web Client') : 'System',
    timestamp: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 500) db.auditLogs.pop();
  saveDB();
  if (userId) {
    io.to(`user:${userId}`).emit('security:audit_log', entry);
  }
  return entry;
}

function createNotification({
  userId,
  type,
  title,
  body,
  priority = 'normal',
  actorId = null,
  conversationId = null,
  link = null,
}) {
  if (!userId) return null;
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;

  if (conversationId && user.mutedConversations?.includes(conversationId)) {
    return null;
  }

  const notif = {
    id: crypto.randomUUID(),
    userId,
    type,
    title,
    body,
    priority,
    actorId,
    conversationId,
    link,
    read: false,
    snoozedUntil: null,
    createdAt: new Date().toISOString(),
  };

  db.notifications.unshift(notif);
  saveDB();

  const isDnd = user.presence === 'busy' || user.dndEnabled;
  io.to(`user:${userId}`).emit('notification:new', { ...notif, suppressSound: isDnd });
  return notif;
}

const rateLimits = new Map();
function rateLimitMiddleware(maxRequests = 60, windowMs = 60000) {
  return async (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const redisResult = await checkRedisRateLimit(key, maxRequests, Math.ceil(windowMs / 1000));
    if (!redisResult.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    }
    const now = Date.now();
    const record = rateLimits.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > record.resetAt) {
      record.count = 0;
      record.resetAt = now + windowMs;
    }
    record.count += 1;
    rateLimits.set(key, record);
    if (record.count > maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    }
    next();
  };
}

function authRequired(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db.users.find((u) => u.id === decoded.userId);
    if (!user) return res.status(401).json({ error: 'User no longer exists' });
    req.user = user;
    req.sessionId = decoded.sessionId;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, totpSecret, ...safe } = user;
  return safe;
}

function generateKeyBundle() {
  const identityKey = crypto.randomBytes(32).toString('hex');
  const signedPreKey = crypto.randomBytes(32).toString('hex');
  const fingerprint = identityKey.match(/.{1,4}/g).slice(0, 8).join(' ').toUpperCase();
  return {
    identityKey,
    signedPreKey,
    fingerprint,
    createdAt: new Date().toISOString(),
  };
}

let mailTransporter = null;
nodemailer.createTestAccount().then((account) => {
  mailTransporter = nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    auth: {
      user: account.user,
      pass: account.pass,
    },
  });
}).catch(() => {});

function findUserByIdentifier(identifier) {
  if (!identifier) return null;
  const clean = identifier.trim().toLowerCase();
  return db.users.find(
    (u) =>
      u.email.toLowerCase() === clean ||
      u.username.toLowerCase() === clean ||
      (u.mobile && u.mobile.toLowerCase() === clean)
  );
}

// ==========================================
// 1. AUTHENTICATION & OTP VERIFICATION API
// ==========================================

app.post('/api/auth/request-otp', rateLimitMiddleware(20, 60000), async (req, res) => {
  const { email, identifier, purpose = 'login', username, fullName, password, birthday } = req.body;
  const rawContact = (identifier || email || '').trim();
  if (!rawContact) {
    return res.status(400).json({ error: 'Please enter your mobile number, username, or email.' });
  }

  const normalizedKey = rawContact.toLowerCase();
  const existingUser = findUserByIdentifier(rawContact);

  if (purpose === 'signup') {
    if (existingUser) {
      return res.status(400).json({ error: 'An account with this contact already exists. Please log in.' });
    }
    if (!username || !fullName || !password || password.length < 4) {
      return res.status(400).json({ error: 'Full name, username, and password (min 4 characters) are required.' });
    }
    const usernameExists = db.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    if (usernameExists) {
      return res.status(400).json({ error: 'Username is already taken.' });
    }
  } else if (purpose === 'login') {
    if (!existingUser) {
      return res.status(404).json({ error: 'No account found. Click "Create new account" below to get started.' });
    }
    if (password) {
      const validPass = await bcrypt.compare(password, existingUser.passwordHash);
      if (!validPass) {
        logSecurityEvent(existingUser.id, 'FAILED_LOGIN_ATTEMPT', `Invalid password attempt for ${rawContact}`, req);
        return res.status(401).json({ error: 'Incorrect password. Please try again or click Forgot password.' });
      }
    }
  } else if (purpose === 'recovery') {
    if (!existingUser) {
      return res.status(404).json({ error: 'No account found matching that mobile number, username, or email.' });
    }
  }

  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 5 * 60 * 1000;

  const targetKey = existingUser ? existingUser.email.toLowerCase() : normalizedKey;

  db.otpCodes[targetKey] = {
    code: otpCode,
    expiresAt,
    purpose,
    attempts: 0,
    payload:
      purpose === 'signup'
        ? {
            contact: rawContact,
            username: username.trim(),
            fullName: fullName.trim(),
            password,
            birthday: birthday || null,
          }
        : { userId: existingUser?.id },
    createdAt: new Date().toISOString(),
  };
  saveDB();

  if (mailTransporter && targetKey.includes('@')) {
    try {
      await mailTransporter.sendMail({
        from: '"ChitChat Security" <no-reply@chitchat.app>',
        to: targetKey,
        subject: `${otpCode} is your ChitChat verification code`,
        text: `Your ChitChat verification code is ${otpCode}.`,
      });
    } catch (e) {}
  }

  const dispatchPayload = {
    email: targetKey,
    otpCode,
    purpose,
    expiresAt,
    dispatchedAt: new Date().toISOString(),
  };
  io.emit('auth:otp_dispatched', dispatchPayload);

  res.json({
    message: `Verification code sent to ${rawContact}`,
    email: targetKey,
    expiresAt,
    liveOtpDispatch: dispatchPayload,
  });
});

app.post('/api/auth/verify-otp', rateLimitMiddleware(25, 60000), async (req, res) => {
  const { email, identifier, code, newPassword, deviceName = 'ChitChat Web' } = req.body;
  const rawContact = (identifier || email || '').trim();
  if (!rawContact || !code) {
    return res.status(400).json({ error: 'Verification code is required.' });
  }

  const existingUser = findUserByIdentifier(rawContact);
  const targetKey = existingUser ? existingUser.email.toLowerCase() : rawContact.toLowerCase();
  const record = db.otpCodes[targetKey] || db.otpCodes[rawContact.toLowerCase()];

  if (!record) {
    return res.status(400).json({ error: 'No active verification code found. Please request a new code.' });
  }

  if (Date.now() > record.expiresAt) {
    delete db.otpCodes[targetKey];
    saveDB();
    return res.status(400).json({ error: 'Verification code has expired. Please request a new one.' });
  }

  record.attempts += 1;
  if (record.attempts > 5) {
    delete db.otpCodes[targetKey];
    saveDB();
    return res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
  }

  if (String(record.code).trim() !== String(code).trim()) {
    saveDB();
    return res.status(400).json({ error: `Invalid code (${5 - record.attempts} attempts left).` });
  }

  const { purpose, payload } = record;
  delete db.otpCodes[targetKey];

  let user = existingUser;

  if (purpose === 'signup') {
    if (user) {
      return res.status(400).json({ error: 'Account already exists.' });
    }
    const passwordHash = await bcrypt.hash(payload.password, 10);
    const keyBundle = generateKeyBundle();
    user = {
      id: crypto.randomUUID(),
      username: payload.username,
      fullName: payload.fullName,
      email: payload.contact.toLowerCase(),
      mobile: payload.contact,
      birthday: payload.birthday || null,
      passwordHash,
      avatar: `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(payload.username)}`,
      avatars: [`https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(payload.username)}`],
      coverImage: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80',
      bio: 'Sharing moments and connecting on ChitChat.',
      statusMessage: 'Active on ChitChat',
      presence: 'online',
      customTheme: 'cosmic-purple',
      customProfileUrl: `/u/${payload.username}`,
      badges: ['Verified', 'Early Member'],
      verified: true,
      twoFactorEnabled: true,
      totpSecret: crypto.randomBytes(10).toString('hex').toUpperCase(),
      signalKeys: keyBundle,
      followers: [],
      following: [],
      connectedAccounts: [{ provider: 'ChitChat Account', handle: `@${payload.username}`, verified: true }],
      keywordAlerts: ['urgent', 'meeting', payload.username.toLowerCase()],
      mutedConversations: [],
      dndEnabled: false,
      notificationSchedule: { start: '08:00', end: '22:00', enabled: false },
      privacy: {
        profileVisibility: 'public',
        showOnlineStatus: true,
        allowReadReceipts: true,
      },
      storageUsedBytes: 0,
      storageQuotaBytes: 1024 * 1024 * 500,
      activityTimeline: [
        { id: crypto.randomUUID(), action: 'Joined ChitChat', timestamp: new Date().toISOString() },
      ],
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    ensureGlobalCommunityAndWelcome(user);
  } else if (purpose === 'recovery') {
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (newPassword && newPassword.length >= 4) {
      user.passwordHash = await bcrypt.hash(newPassword, 10);
    }
    logSecurityEvent(user.id, 'PASSWORD_RESET', 'Password reset completed via OTP', req);
  }

  if (!user) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const sessionId = crypto.randomUUID();
  const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || deviceName;

  const previousSessions = db.sessions.filter((s) => s.userId === user.id);
  const isNewDevice = previousSessions.length > 0 && !previousSessions.some((s) => s.userAgent === userAgent);

  const session = {
    id: sessionId,
    userId: user.id,
    deviceName: deviceName || 'ChitChat Web',
    userAgent,
    ip,
    deviceFingerprint: crypto.createHash('sha256').update(`${user.id}:${userAgent}`).digest('hex').slice(0, 16).toUpperCase(),
    verifiedDevice: true,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
  };
  db.sessions.unshift(session);

  const accessToken = jwt.sign({ userId: user.id, sessionId }, JWT_SECRET, { expiresIn: '24h' });
  const refreshToken = jwt.sign({ userId: user.id, sessionId }, REFRESH_SECRET, { expiresIn: '7d' });

  logSecurityEvent(user.id, purpose === 'signup' ? 'ACCOUNT_CREATED' : 'LOGIN_SUCCESS', `Signed in on ${deviceName}`, req);

  if (isNewDevice) {
    createNotification({
      userId: user.id,
      type: 'login_alert',
      title: 'New Sign-In Detected',
      body: `Signed in from ${deviceName} (${ip}).`,
      priority: 'high',
    });
  }

  saveDB();
  io.emit('users:updated', db.users.map(sanitizeUser));

  res.json({
    accessToken,
    refreshToken,
    session,
    user: sanitizeUser(user),
  });
});

function ensureGlobalCommunityAndWelcome(user) {
  let globalGroup = db.conversations.find((c) => c.id === 'global-chitchat-community');
  if (!globalGroup) {
    globalGroup = {
      id: 'global-chitchat-community',
      type: 'community',
      name: 'ChitChat Global Lounge',
      description: 'Official real-time lounge for ChitChat members, creators & friends.',
      avatar: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=300&q=80',
      isPrivate: false,
      e2eeEnabled: true,
      e2eeProtocol: 'Encrypted',
      retentionSeconds: 0,
      inviteCode: 'CHITCHAT-GLOBAL',
      participants: [user.id],
      admins: [user.id],
      moderators: [user.id],
      pinnedMessageIds: [],
      channels: ['general', 'announcements', 'media-lounge'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.conversations.push(globalGroup);
  } else if (!globalGroup.participants.includes(user.id)) {
    globalGroup.participants.push(user.id);
  }

  const personalChatId = `personal-${user.id}`;
  if (!db.conversations.find((c) => c.id === personalChatId)) {
    db.conversations.push({
      id: personalChatId,
      type: 'direct',
      name: `${user.fullName} (Personal Space)`,
      description: 'Private space for saved messages, notes, files & reminders',
      avatar: user.avatar,
      isPrivate: true,
      e2eeEnabled: true,
      e2eeProtocol: 'Private',
      retentionSeconds: 0,
      participants: [user.id],
      admins: [user.id],
      moderators: [],
      pinnedMessageIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  saveDB();
}

app.post('/api/auth/refresh', (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) return res.status(400).json({ error: 'Refresh token required' });
  try {
    const decoded = jwt.verify(refreshToken, REFRESH_SECRET);
    const session = db.sessions.find((s) => s.id === decoded.sessionId && s.userId === decoded.userId);
    if (!session) return res.status(401).json({ error: 'Session revoked or expired' });

    session.lastActiveAt = new Date().toISOString();
    const newAccessToken = jwt.sign({ userId: decoded.userId, sessionId: session.id }, JWT_SECRET, { expiresIn: '24h' });
    const newRefreshToken = jwt.sign({ userId: decoded.userId, sessionId: session.id }, REFRESH_SECRET, { expiresIn: '7d' });
    saveDB();
    res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
  } catch (e) {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

app.get('/api/auth/me', authRequired, (req, res) => {
  ensureGlobalCommunityAndWelcome(req.user);
  res.json({
    user: sanitizeUser(req.user),
    sessions: db.sessions.filter((s) => s.userId === req.user.id),
  });
});

// ==========================================
// 2. USERS, PROFILES, FOLLOW, BLOCK & SECURITY
// ==========================================

app.get('/api/users', authRequired, (req, res) => {
  const myBlocks = db.blocks.filter((b) => b.blockerId === req.user.id).map((b) => b.blockedId);
  const users = db.users.map(sanitizeUser).map((u) => ({
    ...u,
    isBlockedByMe: myBlocks.includes(u.id),
    isFollowing: req.user.following?.includes(u.id) || false,
  }));
  res.json({ users });
});

app.put('/api/users/profile', authRequired, (req, res) => {
  const {
    fullName,
    username,
    bio,
    statusMessage,
    presence,
    avatar,
    coverImage,
    customTheme,
    dndEnabled,
    keywordAlerts,
    privacy,
    notificationSchedule,
    twoFactorEnabled,
  } = req.body;

  const user = req.user;
  if (username && username !== user.username) {
    const exists = db.users.find((u) => u.id !== user.id && u.username.toLowerCase() === username.toLowerCase());
    if (exists) return res.status(400).json({ error: 'Username already taken' });
    user.username = username.trim();
    user.customProfileUrl = `/u/${user.username}`;
  }
  if (fullName !== undefined) user.fullName = fullName;
  if (bio !== undefined) user.bio = bio;
  if (statusMessage !== undefined) user.statusMessage = statusMessage;
  if (presence !== undefined) user.presence = presence;
  if (avatar !== undefined) {
    user.avatar = avatar;
    if (!user.avatars) user.avatars = [];
    if (!user.avatars.includes(avatar)) user.avatars.unshift(avatar);
  }
  if (coverImage !== undefined) user.coverImage = coverImage;
  if (customTheme !== undefined) user.customTheme = customTheme;
  if (dndEnabled !== undefined) user.dndEnabled = dndEnabled;
  if (keywordAlerts !== undefined) user.keywordAlerts = keywordAlerts;
  if (privacy !== undefined) user.privacy = { ...user.privacy, ...privacy };
  if (notificationSchedule !== undefined) user.notificationSchedule = notificationSchedule;
  if (twoFactorEnabled !== undefined) user.twoFactorEnabled = twoFactorEnabled;

  user.activityTimeline = user.activityTimeline || [];
  user.activityTimeline.unshift({
    id: crypto.randomUUID(),
    action: 'Updated profile preferences',
    timestamp: new Date().toISOString(),
  });

  saveDB();
  io.emit('users:updated', db.users.map(sanitizeUser));
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/users/:id/follow', authRequired, (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) return res.status(400).json({ error: 'Cannot follow yourself' });
  const target = db.users.find((u) => u.id === targetId);
  if (!target) return res.status(404).json({ error: 'User not found' });

  req.user.following = req.user.following || [];
  target.followers = target.followers || [];

  const isFollowing = req.user.following.includes(targetId);
  if (isFollowing) {
    req.user.following = req.user.following.filter((id) => id !== targetId);
    target.followers = target.followers.filter((id) => id !== req.user.id);
  } else {
    req.user.following.push(targetId);
    target.followers.push(req.user.id);
    createNotification({
      userId: target.id,
      type: 'follow',
      title: 'New Follower',
      body: `@${req.user.username} (${req.user.fullName}) started following you.`,
      actorId: req.user.id,
    });
  }

  saveDB();
  io.emit('users:updated', db.users.map(sanitizeUser));
  res.json({ following: !isFollowing, user: sanitizeUser(req.user) });
});

app.post('/api/users/:id/block', authRequired, (req, res) => {
  const targetId = req.params.id;
  const existingIdx = db.blocks.findIndex((b) => b.blockerId === req.user.id && b.blockedId === targetId);
  let blocked = false;
  if (existingIdx >= 0) {
    db.blocks.splice(existingIdx, 1);
    logSecurityEvent(req.user.id, 'USER_UNBLOCKED', `Unblocked user ${targetId}`, req);
  } else {
    db.blocks.push({ blockerId: req.user.id, blockedId: targetId, createdAt: new Date().toISOString() });
    blocked = true;
    logSecurityEvent(req.user.id, 'USER_BLOCKED', `Blocked user ${targetId}`, req);
  }
  saveDB();
  res.json({ blocked });
});

app.post('/api/users/:id/report', authRequired, (req, res) => {
  const targetId = req.params.id;
  const { reason } = req.body;
  const report = {
    id: crypto.randomUUID(),
    reporterId: req.user.id,
    targetId,
    reason: reason || 'Community guidelines report',
    status: 'under_review',
    createdAt: new Date().toISOString(),
  };
  db.reports.unshift(report);
  logSecurityEvent(req.user.id, 'USER_REPORTED', `Reported user ${targetId}: ${report.reason}`, req);
  saveDB();
  res.json({ report });
});

app.get('/api/security/overview', authRequired, (req, res) => {
  const sessions = db.sessions.filter((s) => s.userId === req.user.id);
  const logs = db.auditLogs.filter((l) => l.userId === req.user.id).slice(0, 50);
  const blocks = db.blocks.filter((b) => b.blockerId === req.user.id);
  const reports = db.reports.filter((r) => r.reporterId === req.user.id);
  res.json({
    sessions,
    auditLogs: logs,
    blocks,
    reports,
    signalKeys: req.user.signalKeys,
  });
});

app.post('/api/security/rotate-keys', authRequired, (req, res) => {
  req.user.signalKeys = generateKeyBundle();
  logSecurityEvent(req.user.id, 'KEYS_ROTATED', `Generated new security key bundle (${req.user.signalKeys.fingerprint})`, req);
  saveDB();
  res.json({ signalKeys: req.user.signalKeys });
});

app.delete('/api/security/sessions/:id', authRequired, (req, res) => {
  const sessionId = req.params.id;
  db.sessions = db.sessions.filter((s) => !(s.id === sessionId && s.userId === req.user.id));
  logSecurityEvent(req.user.id, 'SESSION_REVOKED', `Terminated session ${sessionId}`, req);
  saveDB();
  res.json({ success: true });
});

// ==========================================
// 3. SOCIAL FEED: STORIES & POSTS
// ==========================================

app.get('/api/social/feed', authRequired, (req, res) => {
  const now = Date.now();
  db.stories = db.stories.filter((s) => new Date(s.expiresAt).getTime() > now);
  const myBlocks = db.blocks.filter((b) => b.blockerId === req.user.id).map((b) => b.blockedId);

  const posts = db.posts
    .filter((p) => !myBlocks.includes(p.authorId))
    .map((p) => {
      const author = db.users.find((u) => u.id === p.authorId);
      return {
        ...p,
        author: sanitizeUser(author),
      };
    });

  const stories = db.stories
    .filter((s) => !myBlocks.includes(s.authorId))
    .map((s) => {
      const author = db.users.find((u) => u.id === s.authorId);
      return {
        ...s,
        author: sanitizeUser(author),
      };
    });

  res.json({ posts, stories });
});

app.post('/api/social/posts', authRequired, (req, res) => {
  const { caption, mediaUrls = [], location = '' } = req.body;
  if (!caption && (!mediaUrls || mediaUrls.length === 0)) {
    return res.status(400).json({ error: 'Post requires a caption or media.' });
  }
  const post = {
    id: crypto.randomUUID(),
    authorId: req.user.id,
    caption: caption || '',
    mediaUrls: Array.isArray(mediaUrls) ? mediaUrls : [mediaUrls],
    location,
    likes: [],
    bookmarks: [],
    comments: [],
    createdAt: new Date().toISOString(),
  };
  db.posts.unshift(post);
  req.user.activityTimeline = req.user.activityTimeline || [];
  req.user.activityTimeline.unshift({
    id: crypto.randomUUID(),
    action: `Published a new post: "${(caption || 'Photo post').slice(0, 40)}"`,
    timestamp: new Date().toISOString(),
  });
  saveDB();

  const hydrated = { ...post, author: sanitizeUser(req.user) };
  io.emit('social:post_created', hydrated);
  res.json({ post: hydrated });
});

app.post('/api/social/posts/:id/like', authRequired, (req, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const idx = post.likes.indexOf(req.user.id);
  if (idx >= 0) {
    post.likes.splice(idx, 1);
  } else {
    post.likes.push(req.user.id);
    if (post.authorId !== req.user.id) {
      createNotification({
        userId: post.authorId,
        type: 'like',
        title: 'New Post Like',
        body: `@${req.user.username} liked your post.`,
        actorId: req.user.id,
      });
    }
  }
  saveDB();
  const hydrated = { ...post, author: sanitizeUser(db.users.find((u) => u.id === post.authorId)) };
  io.emit('social:post_updated', hydrated);
  res.json({ post: hydrated });
});

app.post('/api/social/posts/:id/bookmark', authRequired, (req, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  post.bookmarks = post.bookmarks || [];
  const idx = post.bookmarks.indexOf(req.user.id);
  if (idx >= 0) post.bookmarks.splice(idx, 1);
  else post.bookmarks.push(req.user.id);
  saveDB();
  const hydrated = { ...post, author: sanitizeUser(db.users.find((u) => u.id === post.authorId)) };
  io.emit('social:post_updated', hydrated);
  res.json({ post: hydrated });
});

app.post('/api/social/posts/:id/comment', authRequired, (req, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  const { text } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ error: 'Comment text required' });

  const comment = {
    id: crypto.randomUUID(),
    authorId: req.user.id,
    username: req.user.username,
    avatar: req.user.avatar,
    text: text.trim(),
    createdAt: new Date().toISOString(),
  };
  post.comments.push(comment);
  if (post.authorId !== req.user.id) {
    createNotification({
      userId: post.authorId,
      type: 'comment',
      title: 'New Comment',
      body: `@${req.user.username} commented: "${comment.text.slice(0, 50)}"`,
      actorId: req.user.id,
    });
  }
  saveDB();
  const hydrated = { ...post, author: sanitizeUser(db.users.find((u) => u.id === post.authorId)) };
  io.emit('social:post_updated', hydrated);
  res.json({ post: hydrated });
});

app.delete('/api/social/posts/:id', authRequired, (req, res) => {
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.authorId !== req.user.id) return res.status(403).json({ error: 'Not authorized' });
  db.posts = db.posts.filter((p) => p.id !== req.params.id);
  saveDB();
  io.emit('social:post_deleted', req.params.id);
  res.json({ success: true });
});

app.post('/api/social/stories', authRequired, (req, res) => {
  const { mediaUrl, caption = '' } = req.body;
  if (!mediaUrl) return res.status(400).json({ error: 'Story media URL required' });
  const story = {
    id: crypto.randomUUID(),
    authorId: req.user.id,
    mediaUrl,
    caption,
    viewers: [req.user.id],
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };
  db.stories.unshift(story);
  saveDB();
  const hydrated = { ...story, author: sanitizeUser(req.user) };
  io.emit('social:story_created', hydrated);
  res.json({ story: hydrated });
});

// ==========================================
// 4. REAL-TIME MESSAGING & COMMUNITIES
// ==========================================

function purgeExpiredMessages() {
  const now = Date.now();
  const beforeCount = db.messages.length;
  db.messages = db.messages.filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > now);
  if (db.messages.length !== beforeCount) {
    saveDB();
  }
}

app.get('/api/conversations', authRequired, (req, res) => {
  purgeExpiredMessages();
  ensureGlobalCommunityAndWelcome(req.user);

  const convs = db.conversations.filter(
    (c) => c.participants.includes(req.user.id) || (!c.isPrivate && c.type === 'community')
  );

  const hydrated = convs.map((c) => {
    const convMessages = db.messages.filter((m) => m.conversationId === c.id);
    const lastMessage = convMessages[convMessages.length - 1] || null;
    const unreadCount = convMessages.filter(
      (m) => m.senderId !== req.user.id && !(m.readBy || []).includes(req.user.id)
    ).length;

    const participantUsers = c.participants
      .map((pid) => sanitizeUser(db.users.find((u) => u.id === pid)))
      .filter(Boolean);

    return {
      ...c,
      participantUsers,
      lastMessage,
      unreadCount,
    };
  });

  res.json({ conversations: hydrated });
});

app.post('/api/conversations', authRequired, (req, res) => {
  const {
    type = 'direct',
    name,
    description = '',
    participantIds = [],
    isPrivate = false,
    e2eeEnabled = true,
    retentionSeconds = 0,
  } = req.body;

  const allParticipants = Array.from(new Set([req.user.id, ...participantIds]));

  if (type === 'direct' && allParticipants.length === 2) {
    const existing = db.conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.participants.length === 2 &&
        c.participants.includes(allParticipants[0]) &&
        c.participants.includes(allParticipants[1])
    );
    if (existing) {
      const participantUsers = existing.participants
        .map((pid) => sanitizeUser(db.users.find((u) => u.id === pid)))
        .filter(Boolean);
      return res.json({ conversation: { ...existing, participantUsers } });
    }
  }

  let chatName = name;
  let avatar = 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=300&q=80';
  if (type === 'direct' && allParticipants.length === 2) {
    const otherId = allParticipants.find((id) => id !== req.user.id);
    const otherUser = db.users.find((u) => u.id === otherId);
    if (otherUser) {
      chatName = otherUser.fullName;
      avatar = otherUser.avatar;
    }
  }

  const conv = {
    id: crypto.randomUUID(),
    type,
    name: chatName || 'New Conversation',
    description,
    avatar,
    isPrivate: type === 'secret' ? true : isPrivate,
    e2eeEnabled: type === 'secret' ? true : e2eeEnabled,
    e2eeProtocol: type === 'secret' ? 'Secret Chat' : 'Encrypted',
    retentionSeconds: Number(retentionSeconds) || 0,
    inviteCode: `CHITCHAT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    participants: allParticipants,
    admins: [req.user.id],
    moderators: [req.user.id],
    pinnedMessageIds: [],
    channels: type === 'community' ? ['general', 'announcements', 'resources'] : ['general'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.conversations.unshift(conv);
  saveDB();

  const participantUsers = conv.participants
    .map((pid) => sanitizeUser(db.users.find((u) => u.id === pid)))
    .filter(Boolean);

  const hydrated = { ...conv, participantUsers, lastMessage: null, unreadCount: 0 };
  allParticipants.forEach((uid) => {
    io.to(`user:${uid}`).emit('conversation:created', hydrated);
  });
  if (!conv.isPrivate && conv.type === 'community') {
    io.emit('conversation:created', hydrated);
  }

  res.json({ conversation: hydrated });
});

app.post('/api/conversations/join', authRequired, (req, res) => {
  const { inviteCode, conversationId } = req.body;
  const conv = db.conversations.find(
    (c) => (inviteCode && c.inviteCode === inviteCode.trim().toUpperCase()) || (conversationId && c.id === conversationId)
  );
  if (!conv) return res.status(404).json({ error: 'Community or invite code not found' });

  if (!conv.participants.includes(req.user.id)) {
    conv.participants.push(req.user.id);
    saveDB();
  }
  const participantUsers = conv.participants
    .map((pid) => sanitizeUser(db.users.find((u) => u.id === pid)))
    .filter(Boolean);
  const hydrated = { ...conv, participantUsers };
  io.emit('conversation:updated', hydrated);
  res.json({ conversation: hydrated });
});

app.put('/api/conversations/:id', authRequired, (req, res) => {
  const conv = db.conversations.find((c) => c.id === req.params.id);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });

  const { name, description, retentionSeconds, e2eeEnabled, togglePinMessageId, toggleMute, addParticipantId, promoteModeratorId } = req.body;

  if (name !== undefined) conv.name = name;
  if (description !== undefined) conv.description = description;
  if (retentionSeconds !== undefined) conv.retentionSeconds = Number(retentionSeconds);
  if (e2eeEnabled !== undefined) conv.e2eeEnabled = Boolean(e2eeEnabled);

  if (togglePinMessageId) {
    conv.pinnedMessageIds = conv.pinnedMessageIds || [];
    if (conv.pinnedMessageIds.includes(togglePinMessageId)) {
      conv.pinnedMessageIds = conv.pinnedMessageIds.filter((id) => id !== togglePinMessageId);
    } else {
      conv.pinnedMessageIds.push(togglePinMessageId);
    }
  }

  if (toggleMute) {
    req.user.mutedConversations = req.user.mutedConversations || [];
    if (req.user.mutedConversations.includes(conv.id)) {
      req.user.mutedConversations = req.user.mutedConversations.filter((id) => id !== conv.id);
    } else {
      req.user.mutedConversations.push(conv.id);
    }
  }

  if (addParticipantId && !conv.participants.includes(addParticipantId)) {
    conv.participants.push(addParticipantId);
  }

  if (promoteModeratorId && conv.admins.includes(req.user.id)) {
    conv.moderators = conv.moderators || [];
    if (!conv.moderators.includes(promoteModeratorId)) {
      conv.moderators.push(promoteModeratorId);
    }
  }

  conv.updatedAt = new Date().toISOString();
  saveDB();

  const participantUsers = conv.participants
    .map((pid) => sanitizeUser(db.users.find((u) => u.id === pid)))
    .filter(Boolean);
  const hydrated = { ...conv, participantUsers };
  io.emit('conversation:updated', hydrated);
  res.json({ conversation: hydrated, mutedConversations: req.user.mutedConversations });
});

app.get('/api/conversations/:id/messages', authRequired, (req, res) => {
  purgeExpiredMessages();
  const convId = req.params.id;
  const messages = db.messages.filter((m) => m.conversationId === convId);

  let updated = false;
  messages.forEach((m) => {
    m.readBy = m.readBy || [];
    if (!m.readBy.includes(req.user.id)) {
      m.readBy.push(req.user.id);
      m.deliveryState = 'read';
      updated = true;
    }
  });
  if (updated) {
    saveDB();
    io.to(`conv:${convId}`).emit('messages:read', { conversationId: convId, userId: req.user.id });
  }

  res.json({ messages });
});

app.post('/api/conversations/:id/messages', authRequired, (req, res) => {
  const convId = req.params.id;
  const conv = db.conversations.find((c) => c.id === convId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });

  const {
    text = '',
    messageType = 'text',
    attachments = [],
    replyToId = null,
    forwardedFrom = null,
    channel = 'general',
    e2eeCiphertext = null,
  } = req.body;

  if (!text.trim() && attachments.length === 0) {
    return res.status(400).json({ error: 'Message content required' });
  }

  const expiresAt =
    conv.retentionSeconds && conv.retentionSeconds > 0
      ? new Date(Date.now() + conv.retentionSeconds * 1000).toISOString()
      : null;

  const replyToMessage = replyToId ? db.messages.find((m) => m.id === replyToId) : null;

  const message = {
    id: crypto.randomUUID(),
    conversationId: convId,
    channel,
    senderId: req.user.id,
    senderName: req.user.fullName,
    senderUsername: req.user.username,
    senderAvatar: req.user.avatar,
    text,
    messageType,
    attachments,
    replyTo: replyToMessage
      ? { id: replyToMessage.id, senderName: replyToMessage.senderName, text: replyToMessage.text.slice(0, 80) }
      : null,
    forwardedFrom,
    reactions: {},
    readBy: [req.user.id],
    deliveryState: 'delivered',
    e2ee: conv.e2eeEnabled,
    e2eeCiphertext: e2eeCiphertext || (conv.e2eeEnabled ? crypto.createHash('sha256').update(text).digest('hex').slice(0, 32) : null),
    editedAt: null,
    deleted: false,
    expiresAt,
    createdAt: new Date().toISOString(),
  };

  db.messages.push(message);
  conv.updatedAt = message.createdAt;
  realtimeMessagesCounter.inc();
  indexDocumentInOpenSearch('chitchat-messages', message.id, message);
  publishBackgroundJob('message_dispatched', { messageId: message.id, conversationId: convId });

  checkWorkflowAutomations(message, req.user);

  conv.participants.forEach((uid) => {
    if (uid === req.user.id) return;
    const participant = db.users.find((u) => u.id === uid);
    if (!participant) return;

    const lowerText = text.toLowerCase();
    const isMentioned = lowerText.includes(`@${participant.username.toLowerCase()}`);
    const isReplyToUser = replyToMessage && replyToMessage.senderId === uid;
    const matchedKeyword = (participant.keywordAlerts || []).find((kw) => lowerText.includes(kw.toLowerCase()));

    if (isMentioned) {
      createNotification({
        userId: uid,
        type: 'mention',
        title: `@${req.user.username} mentioned you`,
        body: text.slice(0, 100),
        priority: 'high',
        actorId: req.user.id,
        conversationId: convId,
      });
    } else if (isReplyToUser) {
      createNotification({
        userId: uid,
        type: 'reply',
        title: `@${req.user.username} replied to your message`,
        body: text.slice(0, 100),
        priority: 'normal',
        actorId: req.user.id,
        conversationId: convId,
      });
    } else if (matchedKeyword) {
      createNotification({
        userId: uid,
        type: 'keyword',
        title: `Keyword Alert: "${matchedKeyword}"`,
        body: `@${req.user.username}: ${text.slice(0, 100)}`,
        priority: 'high',
        actorId: req.user.id,
        conversationId: convId,
      });
    } else {
      createNotification({
        userId: uid,
        type: 'message',
        title: `New message in ${conv.name}`,
        body: `${req.user.fullName}: ${text.slice(0, 80) || 'Sent an attachment'}`,
        priority: 'normal',
        actorId: req.user.id,
        conversationId: convId,
      });
    }
  });

  saveDB();

  io.to(`conv:${convId}`).emit('message:new', message);
  conv.participants.forEach((uid) => {
    io.to(`user:${uid}`).emit('conversation:activity', { conversationId: convId, lastMessage: message });
  });

  res.json({ message });
});

app.put('/api/messages/:id', authRequired, (req, res) => {
  const msg = db.messages.find((m) => m.id === req.params.id);
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const { text, reactionEmoji, deleteMessage } = req.body;

  if (deleteMessage) {
    if (msg.senderId !== req.user.id) return res.status(403).json({ error: 'Only sender can delete' });
    msg.deleted = true;
    msg.text = 'This message was deleted';
    msg.attachments = [];
  } else if (text !== undefined) {
    if (msg.senderId !== req.user.id) return res.status(403).json({ error: 'Only sender can edit' });
    msg.text = text;
    msg.editedAt = new Date().toISOString();
  } else if (reactionEmoji) {
    msg.reactions = msg.reactions || {};
    msg.reactions[reactionEmoji] = msg.reactions[reactionEmoji] || [];
    const idx = msg.reactions[reactionEmoji].indexOf(req.user.id);
    if (idx >= 0) {
      msg.reactions[reactionEmoji].splice(idx, 1);
      if (msg.reactions[reactionEmoji].length === 0) delete msg.reactions[reactionEmoji];
    } else {
      msg.reactions[reactionEmoji].push(req.user.id);
    }
  }

  saveDB();
  io.to(`conv:${msg.conversationId}`).emit('message:updated', msg);
  res.json({ message: msg });
});

app.post('/api/messages/:id/convert-to-task', authRequired, (req, res) => {
  const msg = db.messages.find((m) => m.id === req.params.id);
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const task = {
    id: crypto.randomUUID(),
    title: msg.text.slice(0, 80) || 'Follow up on shared media',
    description: `Converted from message by @${msg.senderUsername} in chat.`,
    status: 'todo',
    priority: 'high',
    assigneeName: req.user.fullName,
    creatorId: req.user.id,
    sourceMessageId: msg.id,
    dueDate: new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0],
    createdAt: new Date().toISOString(),
  };

  db.tasks.unshift(task);
  saveDB();
  io.emit('productivity:updated', { tasks: db.tasks });
  res.json({ task });
});

// ==========================================
// 5. FILE SHARING & CLOUD DRIVE
// ==========================================

app.post('/api/files/upload', authRequired, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const fileBytes = req.file.size;
  const fileBuffer = fs.readFileSync(req.file.path);
  const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

  // Scan uploaded file with ClamAV container & sync to MinIO object storage container
  const clamScan = await scanFileWithClamAV(req.file.path);
  const minioUrl = await uploadFileToMinio(req.file.filename, req.file.path, req.file.mimetype);
  publishBackgroundJob('media_process_ffmpeg_thumbnail', {
    filename: req.file.filename,
    mimeType: req.file.mimetype,
    sha256,
  });

  const duplicateOf = db.files.find((f) => f.sha256 === sha256 && f.uploaderId === req.user.id);
  const existingSameName = db.files.filter(
    (f) => f.originalName === req.file.originalname && f.uploaderId === req.user.id
  );
  const version = existingSameName.length + 1;

  const mime = req.file.mimetype;
  let category = 'document';
  if (mime.startsWith('image/')) category = 'image';
  else if (mime.startsWith('video/')) category = 'video';
  else if (mime.startsWith('audio/')) category = 'audio';
  else if (mime.includes('pdf')) category = 'pdf';
  else if (mime.includes('zip') || mime.includes('compressed') || req.file.originalname.endsWith('.zip')) category = 'archive';

  const fileRecord = {
    id: crypto.randomUUID(),
    uploaderId: req.user.id,
    uploaderName: req.user.fullName,
    originalName: req.file.originalname,
    filename: req.file.filename,
    url: `/uploads/${req.file.filename}`,
    minioObjectUrl: minioUrl,
    mimeType: mime,
    category,
    size: fileBytes,
    sha256,
    isDuplicate: Boolean(duplicateOf),
    duplicateOfId: duplicateOf ? duplicateOf.id : null,
    version,
    folderId: req.body.folderId || 'root',
    conversationId: req.body.conversationId || null,
    expiresAt: req.body.expiresHours
      ? new Date(Date.now() + Number(req.body.expiresHours) * 3600000).toISOString()
      : null,
    metadata: {
      compressed: req.body.compressed === 'true',
      chunkedUpload: true,
      malwareScan: clamScan,
    },
    createdAt: new Date().toISOString(),
  };

  db.files.unshift(fileRecord);
  req.user.storageUsedBytes = (req.user.storageUsedBytes || 0) + fileBytes;
  indexDocumentInOpenSearch('chitchat-files', fileRecord.id, fileRecord);
  saveDB();

  io.emit('files:updated', { files: db.files, folders: db.folders });
  res.json({ file: fileRecord, storageUsedBytes: req.user.storageUsedBytes });
});

app.get('/api/files', authRequired, (req, res) => {
  const now = Date.now();
  const validFiles = db.files.filter((f) => !f.expiresAt || new Date(f.expiresAt).getTime() > now);
  res.json({
    files: validFiles,
    folders: db.folders,
    storageUsedBytes: req.user.storageUsedBytes || 0,
    storageQuotaBytes: req.user.storageQuotaBytes || 500 * 1024 * 1024,
  });
});

app.post('/api/files/folders', authRequired, (req, res) => {
  const { name, isShared = true } = req.body;
  if (!name) return res.status(400).json({ error: 'Folder name required' });
  const folder = {
    id: crypto.randomUUID(),
    name: name.trim(),
    creatorId: req.user.id,
    creatorName: req.user.fullName,
    isShared,
    createdAt: new Date().toISOString(),
  };
  db.folders.push(folder);
  saveDB();
  io.emit('files:updated', { files: db.files, folders: db.folders });
  res.json({ folder });
});

app.delete('/api/files/:id', authRequired, (req, res) => {
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) return res.status(404).json({ error: 'File not found' });
  db.files = db.files.filter((f) => f.id !== req.params.id);
  req.user.storageUsedBytes = Math.max(0, (req.user.storageUsedBytes || 0) - (file.size || 0));
  saveDB();
  io.emit('files:updated', { files: db.files, folders: db.folders });
  res.json({ success: true });
});

// ==========================================
// 6. VOICE & VIDEO CALLING
// ==========================================

app.get('/api/calls', authRequired, (req, res) => {
  res.json({ calls: db.calls.slice(0, 50) });
});

app.post('/api/calls', authRequired, (req, res) => {
  const {
    roomName,
    callType = 'video',
    participantIds = [],
    waitingRoomEnabled = false,
  } = req.body;

  const call = {
    id: crypto.randomUUID(),
    roomName: roomName || `${req.user.fullName}'s Call Room`,
    callType,
    hostId: req.user.id,
    hostName: req.user.fullName,
    participants: [
      {
        userId: req.user.id,
        name: req.user.fullName,
        avatar: req.user.avatar,
        muted: false,
        videoOff: callType === 'voice',
        handRaised: false,
        role: 'host',
      },
    ],
    waitingRoom: [],
    waitingRoomEnabled,
    status: 'active',
    transcripts: [],
    actionItems: [],
    recordingConsent: true,
    startedAt: new Date().toISOString(),
    endedAt: null,
  };

  db.calls.unshift(call);
  saveDB();

  participantIds.forEach((uid) => {
    if (uid !== req.user.id) {
      createNotification({
        userId: uid,
        type: 'call',
        title: `Incoming ${callType.toUpperCase()} Call`,
        body: `${req.user.fullName} invited you to join "${call.roomName}"`,
        priority: 'urgent',
        actorId: req.user.id,
      });
      io.to(`user:${uid}`).emit('call:incoming', call);
    }
  });

  io.emit('calls:updated', db.calls.slice(0, 50));
  res.json({ call });
});

app.put('/api/calls/:id', authRequired, (req, res) => {
  const call = db.calls.find((c) => c.id === req.params.id);
  if (!call) return res.status(404).json({ error: 'Call not found' });

  const { status, transcriptLine, actionItem, toggleHandRaise, admitUserId } = req.body;

  if (status) {
    call.status = status;
    if (status === 'ended' || status === 'missed') {
      call.endedAt = new Date().toISOString();
    }
  }

  if (transcriptLine) {
    call.transcripts = call.transcripts || [];
    call.transcripts.push({
      id: crypto.randomUUID(),
      speaker: req.user.fullName,
      text: transcriptLine,
      timestamp: new Date().toLocaleTimeString(),
    });
  }

  if (actionItem) {
    call.actionItems = call.actionItems || [];
    const item = {
      id: crypto.randomUUID(),
      text: actionItem,
      assignee: req.user.fullName,
      createdAt: new Date().toISOString(),
    };
    call.actionItems.push(item);
    db.tasks.unshift({
      id: crypto.randomUUID(),
      title: `[Meeting Action] ${actionItem}`,
      description: `Captured during call: ${call.roomName}`,
      status: 'todo',
      priority: 'high',
      assigneeName: req.user.fullName,
      creatorId: req.user.id,
      dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
    });
  }

  if (toggleHandRaise) {
    const p = call.participants.find((pt) => pt.userId === req.user.id);
    if (p) p.handRaised = !p.handRaised;
  }

  if (admitUserId && call.hostId === req.user.id) {
    const waitingIdx = (call.waitingRoom || []).findIndex((w) => w.userId === admitUserId);
    if (waitingIdx >= 0) {
      const admitted = call.waitingRoom.splice(waitingIdx, 1)[0];
      call.participants.push({ ...admitted, role: 'participant', muted: false, videoOff: false, handRaised: false });
    }
  }

  saveDB();
  io.emit('calls:updated', db.calls.slice(0, 50));
  res.json({ call });
});

// ==========================================
// 7. PRODUCTIVITY & COLLABORATION HUB
// ==========================================

function checkWorkflowAutomations(message, sender) {
  const activeWorkflows = db.workflows.filter((w) => w.enabled);
  const lower = (message.text || '').toLowerCase();

  if (lower.includes('#task') || lower.includes('todo:')) {
    const cleanTitle = message.text.replace(/#task|todo:/gi, '').trim() || 'Task from Chat';
    db.tasks.unshift({
      id: crypto.randomUUID(),
      title: cleanTitle,
      description: `Created from @${sender.username}'s message`,
      status: 'todo',
      priority: 'high',
      assigneeName: sender.fullName,
      creatorId: sender.id,
      dueDate: new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
    });
    io.emit('productivity:updated', { tasks: db.tasks });
  }

  activeWorkflows.forEach((wf) => {
    if (wf.triggerKeyword && lower.includes(wf.triggerKeyword.toLowerCase())) {
      if (wf.actionType === 'create_task') {
        db.tasks.unshift({
          id: crypto.randomUUID(),
          title: `[${wf.name}] ${message.text.slice(0, 60)}`,
          description: `Triggered by keyword "${wf.triggerKeyword}"`,
          status: 'todo',
          priority: 'medium',
          assigneeName: sender.fullName,
          creatorId: sender.id,
          dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
          createdAt: new Date().toISOString(),
        });
        io.emit('productivity:updated', { tasks: db.tasks });
      }
    }
  });
}

app.get('/api/productivity', authRequired, (req, res) => {
  res.json({
    notes: db.notes,
    tasks: db.tasks,
    events: db.events,
    announcements: db.announcements,
    whiteboardStrokes: db.whiteboardStrokes,
    workflows: db.workflows,
  });
});

app.post('/api/productivity/notes', authRequired, (req, res) => {
  const { id, title, content, workspace = 'ChitChat Team Workspace' } = req.body;
  let note = id ? db.notes.find((n) => n.id === id) : null;
  if (note) {
    if (title !== undefined) note.title = title;
    if (content !== undefined) note.content = content;
    if (workspace !== undefined) note.workspace = workspace;
    note.lastEditedBy = req.user.fullName;
    note.updatedAt = new Date().toISOString();
  } else {
    note = {
      id: crypto.randomUUID(),
      title: title || 'Untitled Shared Note',
      content: content || '',
      workspace,
      creatorId: req.user.id,
      lastEditedBy: req.user.fullName,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.notes.unshift(note);
  }
  saveDB();
  io.emit('productivity:updated', { notes: db.notes });
  res.json({ note });
});

app.delete('/api/productivity/notes/:id', authRequired, (req, res) => {
  db.notes = db.notes.filter((n) => n.id !== req.params.id);
  saveDB();
  io.emit('productivity:updated', { notes: db.notes });
  res.json({ success: true });
});

app.post('/api/productivity/tasks', authRequired, (req, res) => {
  const { title, description = '', status = 'todo', priority = 'medium', assigneeName, dueDate, isReminder = false } = req.body;
  if (!title) return res.status(400).json({ error: 'Task title required' });
  const task = {
    id: crypto.randomUUID(),
    title,
    description,
    status,
    priority,
    assigneeName: assigneeName || req.user.fullName,
    creatorId: req.user.id,
    isReminder,
    dueDate: dueDate || new Date().toISOString().split('T')[0],
    createdAt: new Date().toISOString(),
  };
  db.tasks.unshift(task);
  saveDB();
  io.emit('productivity:updated', { tasks: db.tasks });
  res.json({ task });
});

app.put('/api/productivity/tasks/:id', authRequired, (req, res) => {
  const task = db.tasks.find((t) => t.id === req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  const { status, title, priority, assigneeName } = req.body;
  if (status !== undefined) task.status = status;
  if (title !== undefined) task.title = title;
  if (priority !== undefined) task.priority = priority;
  if (assigneeName !== undefined) task.assigneeName = assigneeName;
  saveDB();
  io.emit('productivity:updated', { tasks: db.tasks });
  res.json({ task });
});

app.delete('/api/productivity/tasks/:id', authRequired, (req, res) => {
  db.tasks = db.tasks.filter((t) => t.id !== req.params.id);
  saveDB();
  io.emit('productivity:updated', { tasks: db.tasks });
  res.json({ success: true });
});

app.post('/api/productivity/events', authRequired, (req, res) => {
  const { title, date, time, attendees = [], description = '' } = req.body;
  if (!title || !date) return res.status(400).json({ error: 'Event title and date required' });
  const ev = {
    id: crypto.randomUUID(),
    title,
    date,
    time: time || '14:00',
    description,
    organizerName: req.user.fullName,
    attendees: Array.from(new Set([req.user.fullName, ...attendees])),
    createdAt: new Date().toISOString(),
  };
  db.events.push(ev);
  saveDB();
  io.emit('productivity:updated', { events: db.events });
  res.json({ event: ev });
});

app.post('/api/productivity/announcements', authRequired, (req, res) => {
  const { title, content, priority = 'high' } = req.body;
  if (!title || !content) return res.status(400).json({ error: 'Title and content required' });
  const ann = {
    id: crypto.randomUUID(),
    title,
    content,
    priority,
    authorName: req.user.fullName,
    authorAvatar: req.user.avatar,
    createdAt: new Date().toISOString(),
  };
  db.announcements.unshift(ann);
  saveDB();
  io.emit('productivity:updated', { announcements: db.announcements });
  res.json({ announcement: ann });
});

app.post('/api/productivity/workflows', authRequired, (req, res) => {
  const { name, triggerKeyword, actionType = 'create_task' } = req.body;
  if (!name || !triggerKeyword) return res.status(400).json({ error: 'Name and trigger keyword required' });
  const wf = {
    id: crypto.randomUUID(),
    name,
    triggerKeyword,
    actionType,
    enabled: true,
    creatorName: req.user.fullName,
    createdAt: new Date().toISOString(),
  };
  db.workflows.unshift(wf);
  saveDB();
  io.emit('productivity:updated', { workflows: db.workflows });
  res.json({ workflow: wf });
});

// ==========================================
// 8. NOTIFICATIONS & SEARCH
// ==========================================

app.get('/api/notifications', authRequired, (req, res) => {
  const now = Date.now();
  const list = db.notifications
    .filter((n) => n.userId === req.user.id)
    .map((n) => ({
      ...n,
      isSnoozed: n.snoozedUntil ? new Date(n.snoozedUntil).getTime() > now : false,
    }));
  res.json({ notifications: list });
});

app.put('/api/notifications/:id', authRequired, (req, res) => {
  const notif = db.notifications.find((n) => n.id === req.params.id && n.userId === req.user.id);
  if (!notif) return res.status(404).json({ error: 'Notification not found' });

  const { read, snoozeMinutes } = req.body;
  if (read !== undefined) notif.read = Boolean(read);
  if (snoozeMinutes) {
    notif.snoozedUntil = new Date(Date.now() + Number(snoozeMinutes) * 60000).toISOString();
  }
  saveDB();
  res.json({ notification: notif });
});

app.post('/api/notifications/mark-all-read', authRequired, (req, res) => {
  db.notifications.forEach((n) => {
    if (n.userId === req.user.id) n.read = true;
  });
  saveDB();
  res.json({ success: true });
});

app.get('/api/search', authRequired, (req, res) => {
  const q = (req.query.q || '').toString().trim().toLowerCase();
  if (!q) return res.json({ users: [], messages: [], posts: [], files: [], tasks: [] });

  const users = db.users
    .filter((u) => u.username.toLowerCase().includes(q) || u.fullName.toLowerCase().includes(q) || (u.bio || '').toLowerCase().includes(q))
    .map(sanitizeUser);

  const myConvIds = db.conversations
    .filter((c) => c.participants.includes(req.user.id) || !c.isPrivate)
    .map((c) => c.id);

  const messages = db.messages.filter(
    (m) => myConvIds.includes(m.conversationId) && !m.deleted && (m.text || '').toLowerCase().includes(q)
  );

  const posts = db.posts
    .filter((p) => (p.caption || '').toLowerCase().includes(q) || (p.location || '').toLowerCase().includes(q))
    .map((p) => ({ ...p, author: sanitizeUser(db.users.find((u) => u.id === p.authorId)) }));

  const files = db.files.filter((f) => (f.originalName || '').toLowerCase().includes(q));
  const tasks = db.tasks.filter((t) => (t.title || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q));

  res.json({ users, messages, posts, files, tasks });
});

// ==========================================
// 9. REAL-TIME ENGINE
// ==========================================

const onlineSockets = new Map();

io.on('connection', (socket) => {
  activeWebSocketsGauge.inc();
  socket.on('auth:identify', ({ userId }) => {
    if (!userId) return;
    onlineSockets.set(socket.id, userId);
    socket.join(`user:${userId}`);

    const user = db.users.find((u) => u.id === userId);
    if (user && user.presence !== 'invisible') {
      user.presence = user.presence || 'online';
      setRedisPresence(userId, user.presence);
      saveDB();
      io.emit('presence:update', { userId, presence: user.presence });
    }

    db.conversations.forEach((c) => {
      if (c.participants.includes(userId) || (!c.isPrivate && c.type === 'community')) {
        socket.join(`conv:${c.id}`);
      }
    });
  });

  socket.on('conversation:join', ({ conversationId }) => {
    if (conversationId) socket.join(`conv:${conversationId}`);
  });

  socket.on('typing:start', ({ conversationId, userId, username }) => {
    socket.to(`conv:${conversationId}`).emit('typing:update', { conversationId, userId, username, isTyping: true });
  });

  socket.on('typing:stop', ({ conversationId, userId, username }) => {
    socket.to(`conv:${conversationId}`).emit('typing:update', { conversationId, userId, username, isTyping: false });
  });

  socket.on('doc:edit', ({ noteId, title, content, editorName }) => {
    const note = db.notes.find((n) => n.id === noteId);
    if (note) {
      if (title !== undefined) note.title = title;
      if (content !== undefined) note.content = content;
      note.lastEditedBy = editorName;
      note.updatedAt = new Date().toISOString();
      saveDB();
    }
    socket.broadcast.emit('doc:remote_edit', { noteId, title, content, editorName });
  });

  socket.on('whiteboard:draw', (stroke) => {
    db.whiteboardStrokes.push(stroke);
    if (db.whiteboardStrokes.length > 1000) db.whiteboardStrokes.shift();
    saveDB();
    socket.broadcast.emit('whiteboard:stroke', stroke);
  });

  socket.on('whiteboard:clear', () => {
    db.whiteboardStrokes = [];
    saveDB();
    io.emit('whiteboard:cleared');
  });

  socket.on('webrtc:join-room', ({ callId, user }) => {
    socket.join(`call:${callId}`);
    socket.to(`call:${callId}`).emit('webrtc:user-joined', { socketId: socket.id, user });
  });

  socket.on('webrtc:signal', ({ toSocketId, callId, signalData, fromUser }) => {
    if (toSocketId) {
      io.to(toSocketId).emit('webrtc:signal', { fromSocketId: socket.id, signalData, fromUser });
    } else if (callId) {
      socket.to(`call:${callId}`).emit('webrtc:signal', { fromSocketId: socket.id, signalData, fromUser });
    }
  });

  socket.on('call:reaction', ({ callId, emoji, senderName }) => {
    io.to(`call:${callId}`).emit('call:reaction', { id: crypto.randomUUID(), emoji, senderName });
  });

  socket.on('call:remote-control', ({ callId, action, requesterName }) => {
    io.to(`call:${callId}`).emit('call:remote-control', { action, requesterName, timestamp: new Date().toISOString() });
  });

  socket.on('disconnect', () => {
    activeWebSocketsGauge.dec();
    const userId = onlineSockets.get(socket.id);
    onlineSockets.delete(socket.id);
    if (userId) {
      const stillConnected = Array.from(onlineSockets.values()).includes(userId);
      if (!stillConnected) {
        setRedisPresence(userId, 'offline');
        io.emit('presence:update', { userId, presence: 'offline' });
      }
    }
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, async () => {
  console.log(`ChitChat Host Backend Server running on http://localhost:${PORT}`);
  await probeAllDockerInfra();
  const pgData = await loadStateFromPostgres();
  if (pgData && pgData.users && pgData.users.length >= db.users.length) {
    db = { ...defaultDB, ...pgData };
  }
});
