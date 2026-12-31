import { sessionToken } from '../lib/session';
import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ChevronRight,
  Check,
  Heart,
  UserPlus,
  Users,
  MessageCircle,
  MoreHorizontal,
  Bell,
  BellOff,
  PauseCircle,
  Sparkles,
  Trash2,
  ShieldAlert,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { safeHref } from '../lib/url';

interface NotificationsDrawerProps {
  token: string;
  currentUser: any;
  isOpen: boolean;
  onClose: () => void;
  notifications?: any[];
  onNotificationsChange?: React.Dispatch<React.SetStateAction<any[]>>;
  onNavigateProfile?: (username: string) => void;
  isSidebarExpanded?: boolean;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  token,
  currentUser,
  isOpen,
  onClose,
  notifications: externalNotifications,
  onNotificationsChange,
  onNavigateProfile,
  isSidebarExpanded = false,
}) => {
  const [filter, setFilter] = useState<'all' | 'security' | 'people' | 'comments' | 'follows'>('all');
  const [localNotifications, setLocalNotifications] = useState<any[]>([]);
  const notifications = externalNotifications ?? localNotifications;
  const setNotifications: React.Dispatch<React.SetStateAction<any[]>> = (updater) => {
    if (onNotificationsChange) {
      onNotificationsChange(updater);
    } else {
      setLocalNotifications(updater);
    }
  };
  const [followingMap, setFollowingMap] = useState<Record<string, 'following' | 'pending' | 'none' | 'updating'>>({});
  useEffect(() => { setFollowingMap({}); }, [currentUser.id, isOpen]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationMode, setNotificationMode] = useState<string>(
    currentUser?.notificationMode || 'active'
  );

  const menuRef = useRef<HTMLDivElement | null>(null);
  const getAuthToken = () => token || sessionToken() || '';

  const fetchNotifications = async () => {
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      const data = await res.json();
      if (res.ok) {
        setNotifications(data.notifications || []);
      }
    } catch {
      // fallback
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchNotifications();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuOpen]);

  if (!isOpen) return null;

  const handleUpdateNotificationMode = async (mode: 'active' | 'paused' | 'stopped') => {
    try {
      const res = await fetch('/api/users/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAuthToken()}`,
        },
        body: JSON.stringify({ notificationMode: mode }),
      });
      if (res.ok) {
        setNotificationMode(mode);
        setMenuOpen(false);
        const msg =
          mode === 'active'
            ? 'Notifications activated'
            : mode === 'paused'
            ? 'Notifications paused'
            : 'Notifications stopped';
        showToast(msg, 'success');
      }
    } catch {
      showToast('Could not update notification settings', 'error');
    }
  };

  const handleFollowRequestAction = async (notifId: string, action: 'confirm' | 'delete') => {
    try {
      const res = await fetch(`/api/notifications/follow-request/${notifId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAuthToken()}`,
        },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notifId
              ? {
                  ...n,
                  metadata: {
                    ...(n.metadata || {}),
                    action_needed: false,
                    status: action === 'confirm' ? 'confirmed' : 'deleted',
                  },
                }
              : n
          )
        );
      } else {
        if (res.status === 404 || res.status === 409) {
          setNotifications(prev => prev.filter(n => n.id !== notifId));
        }
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Could not update follow request', 'error');
      }
    } catch {
      showToast('Action failed', 'error');
    }
  };

  const handleToggleFollowing = async (id: string, state: string) => {
    if (state === 'updating') return;
    setFollowingMap(prev => ({...prev, [id]:'updating'}));
    try {
      const response = await fetch('/api/users/' + encodeURIComponent(id) + '/follow', {
        method:'POST', headers:{Authorization:'Bearer ' + getAuthToken(), 'Content-Type':'application/json'},
        body: JSON.stringify({following:state === 'none'})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setFollowingMap(prev => ({...prev, [id]:data.isFollowing ? 'following' : data.isPending ? 'pending' : 'none'}));
    } catch {
      setFollowingMap(prev => { const copy = {...prev}; delete copy[id]; return copy; });
      showToast('Could not update follow status','error');
    }
  };

  const handleDeleteNotification = async (notifId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const effectiveToken = getAuthToken();
    try {
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      await fetch(`/api/notifications/${notifId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${effectiveToken}` },
      });
      showToast('Notification deleted', 'info');
    } catch {
      showToast('Failed to delete notification', 'error');
    }
  };

  const handleClearAllNotifications = async () => {
    const effectiveToken = getAuthToken();
    try {
      setNotifications([]);
      setMenuOpen(false);
      await fetch('/api/notifications/clear-all', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${effectiveToken}` },
      });
      showToast('All notifications cleared', 'success');
    } catch {
      showToast('Failed to clear notifications', 'error');
    }
  };

  // Group notifications
  const pendingRequests = notifications.filter(
    (n) => n.type === 'FOLLOW_REQUEST' && n.metadata?.action_needed !== false && !['confirmed', 'deleted'].includes(n.metadata?.status)
  );

  const period=(n:any)=>{
    const when=new Date(n.createdAt || n.timestamp);
    const now=new Date();
    if(+now-+when<604800000)return 'This week';
    return when.getFullYear()===now.getFullYear() && when.getMonth()===now.getMonth()?'This month':'Earlier';
  };
  const filteredNotifs = notifications.filter((n) => {
    if (filter === 'people') return (currentUser.following || []).map(String).includes(String(n.actorId));
    if (filter === 'security') return n.type === 'SECURITY_ALERT' || n.type === 'LOGIN_ALERT';
    if (filter === 'comments') return n.type === 'COMMENT';
    if (filter === 'follows') return n.type === 'FOLLOW' || n.type === 'FOLLOW_REQUEST';
    return true;
  });

  return (
    <div
      className={`fixed inset-y-0 z-50 w-full sm:w-[540px] max-w-full bg-[#0E0A24]/98 backdrop-blur-2xl border-r border-white/10 shadow-[20px_0_60px_rgba(0,0,0,0.8)] flex flex-col text-white transition-all duration-300 animate-in slide-in-from-left ${
        isSidebarExpanded ? 'left-0 sm:left-60' : 'left-0 sm:left-[74px]'
      }`}
    >
      {/* Top Header with 3-Dot Settings Menu */}
      <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between relative">
        <div className="flex items-center gap-2.5">
          <h2 className="text-3xl font-bold tracking-tight text-white">Notifications</h2>
          {notificationMode !== 'active' && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {notificationMode === 'paused' ? 'Paused' : 'Stopped'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* 3-Dot Options Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
              title="Notification Settings"
              aria-label="Notification settings"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-[#1A143E] border border-white/15 shadow-[0_16px_40px_rgba(0,0,0,0.8)] py-2 z-50 text-xs animate-in fade-in zoom-in-95 duration-150">
                <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8E92B2]">
                  Notification Settings
                </div>

                <button
                  onClick={() => handleUpdateNotificationMode('active')}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/10 transition-colors text-white"
                >
                  <div className="flex items-center gap-2.5">
                    <Bell className="w-4 h-4 text-emerald-400" />
                    <span>Activate notifications</span>
                  </div>
                  {notificationMode === 'active' && (
                    <Check className="w-4 h-4 text-brand-blue" />
                  )}
                </button>

                <button
                  onClick={() => handleUpdateNotificationMode('paused')}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/10 transition-colors text-white"
                >
                  <div className="flex items-center gap-2.5">
                    <PauseCircle className="w-4 h-4 text-amber-400" />
                    <span>Pause all notifications</span>
                  </div>
                  {notificationMode === 'paused' && (
                    <Check className="w-4 h-4 text-brand-blue" />
                  )}
                </button>

                <button
                  onClick={() => handleUpdateNotificationMode('stopped')}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/10 transition-colors text-white"
                >
                  <div className="flex items-center gap-2.5">
                    <BellOff className="w-4 h-4 text-rose-400" />
                    <span>Stop all notifications</span>
                  </div>
                  {notificationMode === 'stopped' && (
                    <Check className="w-4 h-4 text-brand-blue" />
                  )}
                </button>

                <div className="my-1 border-t border-white/10" />

                <button
                  onClick={handleClearAllNotifications}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear all notifications</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
            aria-label="Close notifications"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="px-4 py-3 flex items-center gap-2 overflow-x-auto scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-white/5">
        {[
          { id: 'all', label: 'All' },
          { id: 'security', label: 'Security' },
          { id: 'people', label: 'People you follow' },
          { id: 'comments', label: 'Comments' },
          { id: 'follows', label: 'Follows' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id as any)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
              filter === f.id
                ? 'bg-white text-brand-dark shadow'
                : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Notifications Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-6 scrollbar-none">
        {/* Pending Follow Requests Header Card */}
        {pendingRequests.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {pendingRequests.slice(0, 2).map((req, i) => (
                  <img
                    key={req.id || i}
                    src={getSafeAvatar(req.metadata?.actor_avatar)}
                    alt=""
                    onError={onAvatarError}
                    className="w-8 h-8 rounded-full object-cover border-2 border-[#0E0A24]"
                  />
                ))}
              </div>
              <div>
                <h4 className="text-xs font-bold text-white">Follow requests</h4>
                <p className="text-[11px] text-[#B6B8C3]">
                  {pendingRequests[0]?.metadata?.actor_username || 'Someone'}
                  {pendingRequests.length > 1 && ` + ${pendingRequests.length - 1} others`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-brand-blue">
              <span className="w-2 h-2 rounded-full bg-brand-blue" />
              <ChevronRight className="w-4 h-4 text-[#8E92B2]" />
            </div>
          </div>
        )}

        {/* Section: Activity List */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#8E92B2] mb-3 px-1">
            Activity
          </h3>

          {filteredNotifs.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8E92B2]">
              No notifications yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifs.map((n,index) => {
                const heading=(!index || period(n)!==period(filteredNotifs[index-1]))?<h3 className="pt-5 pb-2 border-t border-current/10 text-lg font-bold">{period(n)}</h3>:null;
                const meta = n.metadata || {};
                const isSecurityAlert = n.type === 'SECURITY_ALERT' || n.type === 'LOGIN_ALERT';
                if (isSecurityAlert) {
                  const isAttempt = meta.event === 'login_attempt';
                  const hasCoords = typeof meta.lat === 'number' && typeof meta.lon === 'number';
                  const delta = 0.04;
                  const bbox = hasCoords
                    ? `${meta.lon - delta},${meta.lat - delta},${meta.lon + delta},${meta.lat + delta}`
                    : '';
                  const osmEmbedUrl = hasCoords
                    ? (meta.mapEmbedUrl || '')
                    : '';
                  const openMapHref = meta.googleMapsUrl || meta.mapUrl || n.link || '';

                  return (
                    <div
                      key={n.id}
                      className={`group p-3.5 rounded-2xl border space-y-2.5 transition-colors ${
                        isAttempt
                          ? 'bg-rose-500/10 border-rose-500/30'
                          : 'bg-brand-blue/10 border-brand-blue/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isAttempt ? 'bg-rose-500/20 text-rose-400' : 'bg-brand-blue/20 text-brand-blue'
                            }`}
                          >
                            <ShieldAlert className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white flex items-center gap-1.5">
                              <span>{n.title || (isAttempt ? 'Login Attempt Detected' : 'New Sign-In')}</span>
                            </div>
                            <p className="text-[11px] text-[#C8CAD8] leading-relaxed mt-0.5">
                              {n.body}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteNotification(n.id, e)}
                          className="p-1.5 rounded-lg text-[#8E92B2] hover:text-rose-400 hover:bg-rose-500/10 transition-all shrink-0"
                          title="Delete notification"
                          aria-label="Delete notification"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        {meta.ip && (
                          <span className="px-2 py-0.5 rounded-full bg-black/40 border border-white/10 font-mono text-white">
                            IP: {meta.ip}
                          </span>
                        )}
                        {meta.location && (
                          <span className="px-2 py-0.5 rounded-full bg-black/40 border border-white/10 text-[#C8CAD8] inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-brand-blue" />
                            {meta.location}
                          </span>
                        )}
                        {meta.method && (
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#B6B8C3]">
                            {meta.method}
                          </span>
                        )}
                      </div>

                      {hasCoords && (
                        <div className="rounded-xl overflow-hidden border border-white/15 bg-black/40">
                          <iframe
                            title={`Login map ${meta.ip || ''}`}
                            src={osmEmbedUrl}
                            className="w-full h-36 border-0"
                            loading="lazy"
                            referrerPolicy="no-referrer-when-downgrade"
                          />
                        </div>
                      )}

                      {openMapHref && (
                        <a
                          href={safeHref(openMapHref)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand-blue hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open exact location on map</span>
                        </a>
                      )}
                    </div>
                  );
                }

                const isFollowReq = n.type === 'FOLLOW_REQUEST' && meta.action_needed !== false;
                const actorUsername = n.actor?.username || meta.actor_username || n.title?.split(' ')?.[0]?.replace('@', '') || 'creator';
                const actorId = String(n.actorId || n.actor?.id || actorUsername);
                const follow = followingMap[actorId] ?? ((currentUser.following || []).map(String).includes(actorId)
                  ? 'following' : n.followPending ? 'pending' : 'none');
                const isFollowing = follow === 'following';
                const avatar = n.actor?.avatar || meta.actor_avatar || '/default_avatar.svg';

                return (
                  <div
                    key={n.id}
                  >{heading}<div className="group flex items-center justify-between gap-3 py-2 rounded-xl hover:bg-white/5">
                    {/* Left: Avatar + Body */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        onClick={() => onNavigateProfile?.(actorUsername)}
                        className="relative cursor-pointer shrink-0"
                      >
                        <img
                          src={getSafeAvatar(avatar)}
                          alt=""
                          onError={onAvatarError}
                          className="w-11 h-11 rounded-full object-cover border border-white/10"
                        />
                        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#1A143E] border border-white/20 flex items-center justify-center">
                          {n.type === 'LIKE' ? (
                            <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />
                          ) : n.type === 'COMMENT' ? (
                            <MessageCircle className="w-3 h-3 text-brand-blue" />
                          ) : (
                            <UserPlus className="w-3 h-3 text-purple-400" />
                          )}
                        </span>
                      </div>

                      <div className="text-xs leading-snug">
                        <span
                          onClick={() => onNavigateProfile?.(actorUsername)}
                          className="font-bold text-white hover:underline cursor-pointer"
                        >
                          {actorUsername}
                        </span>{' '}
                        <span className="text-[#B6B8C3]">{n.body || n.title}</span> <time className="opacity-70">{new Date(n.createdAt || n.timestamp).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</time>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="shrink-0 flex items-center gap-2">
                      {isFollowReq && meta.status !== 'confirmed' && meta.status !== 'deleted' ? (
                        <>
                          <button
                            onClick={() => handleFollowRequestAction(n.id, 'confirm')}
                            className="px-3 py-1.5 rounded-xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 shadow"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => handleFollowRequestAction(n.id, 'delete')}
                            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                          >
                            Delete
                          </button>
                        </>
                      ) : meta.status === 'confirmed' ? (
                        <span className="text-[11px] text-emerald-400 font-semibold px-2">
                          Confirmed
                        </span>
                      ) : n.type === 'FOLLOW' ? (
                        <button
                          disabled={follow === 'updating'} onClick={() => handleToggleFollowing(actorId, follow)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                            isFollowing
                              ? 'bg-white/10 text-white hover:bg-white/15'
                              : 'bg-brand-blue text-brand-dark shadow'
                          }`}
                        >
                          {isFollowing ? 'Following' : follow === 'pending' ? 'Requested' : follow === 'updating' ? 'Saving…' : 'Follow'}
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={(e) => handleDeleteNotification(n.id, e)}
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[#8E92B2] hover:text-rose-400 hover:bg-rose-500/10 transition-all"
                        title="Delete notification"
                        aria-label="Delete notification"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
