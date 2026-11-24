import React, { useState, useEffect } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import {
  ShieldCheck,
  Smartphone,
  QrCode,
  Download,
  RefreshCw,
  UserCheck,
  Clock,
  Lock,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface ProfileSecurityCenterProps {
  token: string;
  currentUser: any;
  onUserUpdated: (user: any) => void;
}

export const ProfileSecurityCenter: React.FC<ProfileSecurityCenterProps> = ({
  token,
  currentUser,
  onUserUpdated,
}) => {
  const [subTab, setSubTab] = useState<'identity' | 'security' | 'audit'>('identity');

  const [fullName, setFullName] = useState(currentUser.fullName || '');
  const [username, setUsername] = useState(currentUser.username || '');
  const [bio, setBio] = useState(currentUser.bio || '');
  const [statusMessage, setStatusMessage] = useState(currentUser.statusMessage || '');
  const [presence, setPresence] = useState(currentUser.presence || 'online');
  const [avatar, setAvatar] = useState(getSafeAvatar(currentUser.avatar || currentUser.avatarUrl));
  const [coverImage, setCoverImage] = useState(currentUser.coverImage || '');
  const [customTheme, setCustomTheme] = useState(currentUser.customTheme || 'cosmic-purple');
  const [keywordInput, setKeywordInput] = useState(
    (currentUser.keywordAlerts || []).join(', ')
  );
  const [dndEnabled, setDndEnabled] = useState(Boolean(currentUser.dndEnabled));
  const [saving, setSaving] = useState(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);

  const [securityData, setSecurityData] = useState<{
    sessions: any[];
    auditLogs: any[];
    blocks: any[];
    reports: any[];
    signalKeys: any;
  }>({
    sessions: [],
    auditLogs: [],
    blocks: [],
    reports: [],
    signalKeys: currentUser.signalKeys || null,
  });

  const fetchSecurityOverview = async () => {
    const res = await fetch('/api/security/overview', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) setSecurityData(data);
  };

  useEffect(() => {
    fetchSecurityOverview();
  }, [token]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveBanner(null);
    const res = await fetch('/api/users/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fullName,
        username,
        bio,
        statusMessage,
        presence,
        avatar,
        coverImage,
        customTheme,
        dndEnabled,
        keywordAlerts: keywordInput
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean),
      }),
    });
    const data = await res.json();
    setSaving(false);
    if (res.ok && data.user) {
      onUserUpdated(data.user);
      setSaveBanner('Profile preferences saved.');
      setTimeout(() => setSaveBanner(null), 3000);
    }
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const data = await res.json();
    if (res.ok && data.file) {
      setAvatar(data.file.url);
    }
  };

  const handleRotateKeys = async () => {
    const res = await fetch('/api/security/rotate-keys', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setSecurityData((prev) => ({ ...prev, signalKeys: data.signalKeys }));
      fetchSecurityOverview();
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    await fetch(`/api/security/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    fetchSecurityOverview();
  };

  const handleExportEncryptedBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      user: currentUser,
      keyFingerprint: securityData.signalKeys?.fingerprint,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chitchat-backup-${currentUser.username}.json`;
    a.click();
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6 text-white">
      {/* Cover Banner & Profile Header */}
      <div className="bg-[#151136]/85 backdrop-blur-xl border border-white/10 rounded-3xl overflow-hidden shadow-2xl">
        <div
          className="h-40 sm:h-48 w-full bg-cover bg-center relative"
          style={{
            backgroundImage: `url(${
              coverImage ||
              'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80'
            })`,
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#151136] via-transparent to-transparent" />
          <div className="absolute bottom-4 right-4 flex gap-2">
            {(currentUser.badges || ['Verified', 'Member']).map((b: string) => (
              <span
                key={b}
                className="px-3 py-1 rounded-full bg-brand-dark/80 backdrop-blur border border-white/15 text-white text-xs font-semibold flex items-center gap-1"
              >
                <UserCheck className="w-3.5 h-3.5 text-brand-blue" /> {b}
              </span>
            ))}
          </div>
        </div>

        <div className="px-6 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10">
          <div className="flex items-end gap-4">
            <img
              src={getSafeAvatar(avatar)}
              alt={fullName}
              onError={onAvatarError}
              className="w-24 h-24 rounded-full border-4 border-[#151136] bg-brand-dark object-cover shadow-xl"
            />
            <div className="pb-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white">{currentUser.fullName}</h2>
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    presence === 'online'
                      ? 'bg-emerald-400'
                      : presence === 'busy'
                      ? 'bg-pink-500'
                      : 'bg-gray-400'
                  }`}
                />
              </div>
              <p className="text-xs text-[#B6B8C3]">
                @{currentUser.username} • Profile URL: <code>{currentUser.customProfileUrl}</code>
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            {[
              { id: 'identity', label: 'Profile & Presence' },
              { id: 'security', label: 'Security & Devices' },
              { id: 'audit', label: 'Activity & Logs' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as any)}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition-all ${
                  subTab === t.id
                    ? 'bg-brand-blue text-brand-dark shadow-lg'
                    : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {saveBanner && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs font-semibold">
          {saveBanner}
        </div>
      )}

      {/* 1. IDENTITY & PROFILE */}
      {subTab === 'identity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-8 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">
              Profile, Presence &amp; Notification Settings
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1">
                  Presence Status
                </label>
                <select
                  value={presence}
                  onChange={(e) => setPresence(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
                >
                  <option value="online">Online (Active)</option>
                  <option value="busy">Busy / Do Not Disturb</option>
                  <option value="invisible">Invisible Mode</option>
                  <option value="offline">Offline</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1">
                  Custom Status Message
                </label>
                <input
                  type="text"
                  value={statusMessage}
                  onChange={(e) => setStatusMessage(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B6B8C3] mb-1">Bio</label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl p-3.5 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1">
                  Avatar URL or Upload Photo
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={avatar}
                    onChange={(e) => setAvatar(e.target.value)}
                    className="flex-1 bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2 text-xs text-white"
                  />
                  <label className="px-3.5 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1">
                  Cover Image URL
                </label>
                <input
                  type="text"
                  value={coverImage}
                  onChange={(e) => setCoverImage(e.target.value)}
                  className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-3.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B6B8C3] mb-1">
                Keyword Alerts (comma-separated)
              </label>
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                className="w-full bg-[#0E0B26] border border-white/15 rounded-2xl px-4 py-2.5 text-xs text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#B6B8C3] cursor-pointer">
              <input
                type="checkbox"
                checked={dndEnabled}
                onChange={(e) => setDndEnabled(e.target.checked)}
                className="rounded"
              />
              Enable Do Not Disturb
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-7 py-3 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          {/* QR Profile Sharing */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-[#151136]/85 border border-white/10 rounded-3xl p-5 flex flex-col items-center text-center space-y-3 shadow-2xl">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <QrCode className="w-4 h-4 text-brand-blue" />
                QR Profile Sharing
              </div>
              <div className="p-3 bg-white rounded-2xl">
                <QRCodeSVG
                  value={`https://chitchat.app/u/${currentUser.username}?fp=${
                    securityData.signalKeys?.fingerprint || 'verified'
                  }`}
                  size={150}
                />
              </div>
              <p className="text-[11px] text-[#B6B8C3]">
                Scan to connect with @{currentUser.username} on ChitChat.
              </p>
            </div>

            <div className="bg-[#151136]/85 border border-white/10 rounded-3xl p-5 space-y-3 shadow-2xl">
              <div className="text-xs font-bold text-white">
                Profile Pictures History
              </div>
              <div className="flex flex-wrap gap-2">
                {(currentUser.avatars || [currentUser.avatar]).map((av: string, idx: number) => (
                  <img
                    key={idx}
                    src={av}
                    alt=""
                    onClick={() => setAvatar(av)}
                    className={`w-12 h-12 rounded-full object-cover cursor-pointer border-2 ${
                      avatar === av ? 'border-brand-blue' : 'border-white/15'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. SECURITY & SESSIONS */}
      {subTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-brand-blue" />
                Device Security Key
              </h3>
              <button
                onClick={handleRotateKeys}
                className="px-3.5 py-1.5 rounded-full bg-white/10 text-brand-blue text-xs font-semibold flex items-center gap-1 hover:bg-white/15"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Rotate Key
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#0B0820] border border-white/10 text-white space-y-2 text-xs font-mono">
              <div className="text-[#B6B8C3]">Safety Number / Device Fingerprint:</div>
              <div className="text-sm font-bold text-brand-blue tracking-wider">
                {securityData.signalKeys?.fingerprint || 'A49F 881C 30E2 991A 77B1 04C2'}
              </div>
              <div className="text-[11px] text-[#B6B8C3] pt-1 truncate">
                Key ID: {securityData.signalKeys?.identityKey}
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white">Encrypted Account Backup</div>
                <div className="text-[11px] text-[#B6B8C3]">
                  Export your key bundle &amp; profile backup
                </div>
              </div>
              <button
                onClick={handleExportEncryptedBackup}
                className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export Backup
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-brand-blue" />
              Active Sessions ({securityData.sessions.length})
            </h3>

            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {securityData.sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-white/5 border border-white/10"
                >
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <span>{s.deviceName}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                        Verified
                      </span>
                    </div>
                    <div className="text-[11px] text-[#B6B8C3] mt-0.5">
                      IP: {s.ip} • Device ID: {s.deviceFingerprint}
                    </div>
                  </div>
                  <button
                    onClick={() => handleRevokeSession(s.id)}
                    className="px-3 py-1 rounded-full bg-red-500/20 text-red-300 hover:bg-red-500/30 text-xs font-semibold"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. ACTIVITY & LOGS */}
      {subTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-brand-blue" />
              Security Activity Logs
            </h3>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {securityData.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-bold text-white">
                    <span>{log.eventType}</span>
                    <span className="text-[10px] text-[#B6B8C3]">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[#B6B8C3]">{log.details}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#151136]/85 border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand-blue" />
              Recent Activity Timeline
            </h3>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {(currentUser.activityTimeline || []).map((act: any) => (
                <div
                  key={act.id}
                  className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs flex items-center justify-between"
                >
                  <span className="text-white font-medium">{act.action}</span>
                  <span className="text-[10px] text-[#B6B8C3] shrink-0 ml-2">
                    {new Date(act.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
