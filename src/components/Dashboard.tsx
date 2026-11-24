import React, { useState, useEffect, useRef } from 'react';
import {
  Home,
  Clapperboard,
  Send,
  Search,
  Heart,
  PlusSquare,
  Menu,
  LayoutGrid,
  Bell,
  Check,
  CheckCheck,
  MessageSquare,
  Clock,
  LogOut,
  X,
  Maximize2,
  Mic,
  Image as ImageIcon,
  Smile,
  Play,
  QrCode,
  Scan,
  Radio,
  Activity,
  Settings,
  ShieldCheck,
  User,
  ExternalLink,
  ArrowLeft,
  AlertCircle,
  Sun,
  Palette,
  SquarePen,
  ChevronLeft,
  CheckCircle2,
} from 'lucide-react';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { io, Socket } from 'socket.io-client';
import gsap from 'gsap';
import { SocialFeed } from './SocialFeed';
import { NotificationsDrawer } from './NotificationsDrawer';
import { MoreMenuPopover } from './MoreMenuPopover';

// Dynamic code-splitting for heavy tab views and modals to eliminate bundle warnings
const MessagingView = React.lazy(() => import('./MessagingView').then((m) => ({ default: m.MessagingView })));
const CallStudio = React.lazy(() => import('./CallStudio').then((m) => ({ default: m.CallStudio })));
const ProductivityHub = React.lazy(() => import('./ProductivityHub').then((m) => ({ default: m.ProductivityHub })));
const CloudDrive = React.lazy(() => import('./CloudDrive').then((m) => ({ default: m.CloudDrive })));
const ChitClips = React.lazy(() => import('./ChitClips').then((m) => ({ default: m.ChitClips })));
const UserProfile = React.lazy(() => import('./UserProfile').then((m) => ({ default: m.UserProfile })));
const EditProfileSettings = React.lazy(() => import('./EditProfileSettings').then((m) => ({ default: m.EditProfileSettings })));
const PostDetailModal = React.lazy(() => import('./PostDetailModal').then((m) => ({ default: m.PostDetailModal })));
const CreatePostModal = React.lazy(() => import('./CreatePostModal').then((m) => ({ default: m.CreatePostModal })));
const AirDropQRScanner = React.lazy(() => import('./AirDropQRScanner').then((m) => ({ default: m.AirDropQRScanner })));
const YourActivityModal = React.lazy(() => import('./YourActivityModal').then((m) => ({ default: m.YourActivityModal })));

const ViewLoader = () => (
  <div className="flex items-center justify-center p-12 min-h-[400px]">
    <div className="w-8 h-8 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
  </div>
);

interface DashboardProps {
  token: string;
  currentUser: any;
  savedAccounts: { user: any; accessToken: string; refreshToken: string }[];
  onSwitchAccount: (account?: { user: any; accessToken: string; refreshToken: string }) => void;
  onAddNewAccount: () => void;
  onLogout: () => void;
  onUserUpdated: (user: any) => void;
  onRemoveSavedAccount?: (userId: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  token,
  currentUser,
  savedAccounts,
  onSwitchAccount,
  onAddNewAccount,
  onLogout,
  onUserUpdated,
  onRemoveSavedAccount,
}) => {
  const [activeTab, setActiveTab] = useState<
    'feed' | 'clips' | 'messages' | 'calls' | 'productivity' | 'drive' | 'notifications' | 'explore' | 'profile' | 'settings'
  >('feed');

  const [socket, setSocket] = useState<Socket | null>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [calls, setCalls] = useState<any[]>([]);
  const [productivity, setProductivity] = useState<any>({
    notes: [],
    tasks: [],
    events: [],
    announcements: [],
    whiteboardStrokes: [],
    workflows: [],
  });
  const [filesData, setFilesData] = useState<any>({
    files: [],
    folders: [],
    storageUsedBytes: 0,
    storageQuotaBytes: 524288000,
  });
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifFilter, setNotifFilter] = useState<'all' | 'priority' | 'mentions'>('all');

  // Active Post Viewer Modal
  const [activePostId, setActivePostId] = useState<string | null>(null);

  // Global Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>({
    users: [],
    messages: [],
    posts: [],
    files: [],
    tasks: [],
  });

  // Floating Bottom-Right Messages Dock (Real-time Contacts & Chat)
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const [floatingMsgText, setFloatingMsgText] = useState('');
  const [selectedFloatingUser, setSelectedFloatingUser] = useState<any | null>(null);
  const [floatingConvMessages, setFloatingConvMessages] = useState<any[]>([]);
  const [floatingSearch, setFloatingSearch] = useState('');
  const [accountSwitcherOpen, setAccountSwitcherOpen] = useState(false);
  const [incomingCallBanner, setIncomingCallBanner] = useState<any | null>(null);
  const [pendingJoinCall, setPendingJoinCall] = useState<any | null>(null);

  // Collapsible Sidebar & Popovers / Drawers State
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [airDropOpen, setAirDropOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [createPostOpen, setCreatePostOpen] = useState(false);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [appearanceModalOpen, setAppearanceModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportCategory, setReportCategory] = useState('bug');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [themeName, setThemeName] = useState(() => localStorage.getItem('chitchat_theme') || 'obsidian');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [targetProfileUsername, setTargetProfileUsername] = useState<string>(currentUser.username);

  // Recent Searches state (Image 3: Recent with Clear All)
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('chitchat_recent_searches');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const saveRecentSearch = (term: string) => {
    if (!term.trim()) return;
    setRecentSearches((prev) => {
      const filtered = prev.filter((t) => t.toLowerCase() !== term.trim().toLowerCase());
      const next = [term.trim(), ...filtered].slice(0, 10);
      localStorage.setItem('chitchat_recent_searches', JSON.stringify(next));
      return next;
    });
  };

  const removeRecentSearch = (term: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((t) => t !== term);
      localStorage.setItem('chitchat_recent_searches', JSON.stringify(next));
      return next;
    });
  };

  const clearAllRecentSearches = () => {
    setRecentSearches([]);
    localStorage.removeItem('chitchat_recent_searches');
  };

  // Real-time URL Routing: Every page, every user, and every post has its own unique real URL
  useEffect(() => {
    const handleUrlSync = () => {
      const pathname = window.location.pathname;
      const lower = pathname.toLowerCase();

      // /p/:postId
      const postMatch = pathname.match(/^\/p\/([a-zA-Z0-9_-]+)/);
      if (postMatch) {
        setActivePostId(postMatch[1]);
        return;
      } else {
        setActivePostId(null);
      }

      if (
        lower === '/chitclips' ||
        lower.startsWith('/chitclips/') ||
        lower === '/clips' ||
        lower === '/reels' ||
        lower.startsWith('/reels/') ||
        lower.startsWith('/clips/')
      ) {
        setActiveTab('clips');
      } else if (lower.startsWith('/direct') || lower === '/messages') {
        setActiveTab('messages');
        const convMatch = pathname.match(/^\/direct\/t\/([a-zA-Z0-9_-]+)/);
        if (convMatch) {
          setActiveConversationId(convMatch[1]);
        }
      } else if (lower === '/explore' || lower === '/search') {
        setActiveTab('explore');
      } else if (lower === '/notifications') {
        setNotificationsDrawerOpen(true);
      } else if (lower === '/accounts/edit' || lower === '/settings') {
        setActiveTab('settings');
      } else if (lower === '/workspaces' || lower === '/productivity') {
        setActiveTab('productivity');
      } else if (lower === '/' || lower === '/home') {
        setActiveTab('feed');
      } else if (pathname.length > 1) {
        const username = pathname.slice(1).replace(/^\/+|\/+$/g, '').replace(/^@/, '');
        if (
          username &&
          ![
            'calls',
            'drive',
            'p',
            'reels',
            'clips',
            'chitclips',
            'direct',
            'explore',
            'settings',
            'notifications',
            'workspaces',
          ].includes(username.toLowerCase())
        ) {
          setTargetProfileUsername(username);
          setActiveTab('profile');
        }
      }
    };

    handleUrlSync();
    window.addEventListener('popstate', handleUrlSync);
    return () => window.removeEventListener('popstate', handleUrlSync);
  }, [currentUser.username]);

  const closeTransientOverlays = () => {
    setMoreMenuOpen(false);
    setNotificationsDrawerOpen(false);
    setAirDropOpen(false);
    setEditProfileOpen(false);
    setCreatePostOpen(false);
    setActivityModalOpen(false);
    setAppearanceModalOpen(false);
    setReportModalOpen(false);
    setAccountSwitcherOpen(false);
  };

  const navigateTo = (tab: typeof activeTab, customUrl?: string, username?: string) => {
    closeTransientOverlays();
    if (tab === 'notifications') {
      setNotificationsDrawerOpen(true);
      return;
    }
    const cleanUser = username ? username.replace(/^@/, '').trim() : undefined;
    if (cleanUser) {
      setTargetProfileUsername(cleanUser);
    } else if (tab === 'profile' && !customUrl) {
      setTargetProfileUsername(currentUser.username);
    }
    setActiveTab(tab);
    const targetUrl =
      customUrl ||
      (tab === 'feed'
        ? '/'
        : tab === 'clips'
        ? '/chitclips'
        : tab === 'messages'
        ? '/direct'
        : tab === 'explore'
        ? '/explore'
        : tab === 'profile'
        ? `/${cleanUser || currentUser.username}`
        : tab === 'productivity'
        ? '/workspaces'
        : tab === 'settings'
        ? '/settings'
        : `/${tab}`);
    if (window.location.pathname !== targetUrl) {
      window.history.pushState(null, '', targetUrl);
    }
  };

  const mainStageRef = useRef<HTMLElement>(null);

  // Smooth GSAP transition when switching tabs
  useEffect(() => {
    if (!mainStageRef.current) return;
    gsap.fromTo(
      mainStageRef.current,
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }
    );
  }, [activeTab]);

  const fetchFeed = async () => {
    try {
      const res = await fetch('/api/social/feed', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setPosts(data.posts || []);
        setStories(data.stories || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setUsers(data.users || []);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchConversations = async () => {
    try {
      const res = await fetch('/api/conversations', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setConversations(data.conversations || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchCalls = async () => {
    try {
      const res = await fetch('/api/calls', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setCalls(data.calls || []);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchProductivity = async () => {
    try {
      const res = await fetch('/api/productivity', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setProductivity(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchFiles = async () => {
    try {
      const res = await fetch('/api/files', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setFilesData(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setNotifications(data.notifications || []);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch('/api/security/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.recentAuditLogs) {
        setAuditLogs(data.recentAuditLogs);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchFeed();
    fetchUsers();
    fetchConversations();
    fetchCalls();
    fetchProductivity();
    fetchFiles();
    fetchNotifications();
    fetchAuditLogs();
  }, [token]);

  useEffect(() => {
    const s = io();
    setSocket(s);

    s.emit('auth:identify', { userId: currentUser.id, token });

    s.on('users:updated', () => fetchUsers());
    s.on('user:updated', (updatedUser: any) => {
      if (updatedUser?.id) {
        if (String(updatedUser.id) === String(currentUser.id)) {
          onUserUpdated(updatedUser);
        }
        setUsers((prev) =>
          prev.map((u) => (String(u.id) === String(updatedUser.id) ? updatedUser : u))
        );
      }
    });
    s.on('social:post_created', () => fetchFeed());
    s.on('social:post_updated', (updatedPost: any) => {
      if (updatedPost?.id) {
        setPosts((prev) => prev.map((p) => (p.id === updatedPost.id ? updatedPost : p)));
      } else {
        fetchFeed();
      }
    });
    s.on('post:like_update', (payload: { postId: string; likes: string[] }) => {
      if (payload?.postId && Array.isArray(payload.likes)) {
        setPosts((prev) =>
          prev.map((p) => (p.id === payload.postId ? { ...p, likes: payload.likes } : p))
        );
      }
    });
    s.on('post:comment_new', (payload: { postId: string; comment: any }) => {
      if (payload?.postId && payload?.comment) {
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id !== payload.postId) return p;
            const existing = p.comments || [];
            if (existing.some((c: any) => c.id === payload.comment.id)) return p;
            return { ...p, comments: [...existing, payload.comment] };
          })
        );
      }
    });
    s.on('social:post_deleted', (payload: any) => {
      if (payload?.postId) {
        setPosts((prev) => prev.filter((p) => p.id !== payload.postId));
      } else {
        fetchFeed();
      }
    });
    s.on('social:story_created', () => fetchFeed());
    s.on('story:new', () => fetchFeed());
    s.on('story:deleted', (payload: any) => {
      if (payload?.storyId) {
        setStories((prev) => prev.filter((st) => st.id !== payload.storyId));
      } else {
        fetchFeed();
      }
    });
    s.on('story:like_update', (payload: { storyId: string; likes: string[] }) => {
      if (payload?.storyId && Array.isArray(payload.likes)) {
        setStories((prev) =>
          prev.map((st) => (st.id === payload.storyId ? { ...st, likes: payload.likes } : st))
        );
      }
    });
    s.on('conversation:created', () => fetchConversations());
    s.on('conversation:updated', () => fetchConversations());
    s.on('conversation:activity', () => fetchConversations());
    s.on('conversation:deleted', (payload: { conversationId: string }) => {
      if (payload?.conversationId) {
        setConversations((prev) => prev.filter((c) => c.id !== payload.conversationId));
        setActiveConversationId((prev) => (prev === payload.conversationId ? null : prev));
      } else {
        fetchConversations();
      }
    });
    s.on('presence:update', (payload: { userId: string; presence: string; lastSeen?: string }) => {
      if (payload?.userId) {
        setUsers((prev) =>
          prev.map((u) =>
            String(u.id) === String(payload.userId)
              ? { ...u, presence: payload.presence, lastSeen: payload.lastSeen || u.lastSeen }
              : u
          )
        );
      }
    });
    s.on('calls:updated', () => fetchCalls());
    s.on('call:incoming', (call) => {
      setIncomingCallBanner(call);
    });
    s.on('call:ended', (endedCall: any) => {
      setIncomingCallBanner((prev: any) =>
        prev && (!endedCall?.id || String(prev.id) === String(endedCall.id)) ? null : prev
      );
      fetchCalls();
    });
    s.on('productivity:updated', () => fetchProductivity());
    s.on('files:updated', () => fetchFiles());
    s.on('notification:new', (notif) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === notif.id)) return prev;
        return [notif, ...prev];
      });
      if (
        !notif.suppressSound &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification(notif.title, { body: notif.body });
      }
    });
    s.on('notification:deleted', (payload: { id: string }) => {
      if (payload?.id) {
        setNotifications((prev) => prev.filter((n) => n.id !== payload.id));
      }
    });
    s.on('notification:cleared', () => {
      setNotifications([]);
    });
    s.on('notification:read_all', () => {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    });
    s.on('notification:updated', (updated: any) => {
      if (updated?.id) {
        setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      }
    });

    return () => {
      s.disconnect();
    };
  }, [currentUser.id, token]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults({ users: [], messages: [], posts: [], files: [], tasks: [] });
      return;
    }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setSearchResults(data);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, token]);

  const handleOpenDirectMessage = async (targetUser: any) => {
    if (!targetUser?.id) {
      navigateTo('messages', '/direct');
      return;
    }
    try {
      const res = await fetch('/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          type: 'direct',
          participantIds: [targetUser.id],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.conversation) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === data.conversation.id);
          return exists ? prev : [data.conversation, ...prev];
        });
        setActiveConversationId(data.conversation.id);
        navigateTo('messages', `/direct/t/${data.conversation.id}`);
        fetchConversations();
      } else {
        showToast(data.error || 'Could not open chat', 'error');
        navigateTo('messages', '/direct');
      }
    } catch (e) {
      console.error(e);
      showToast('Network error opening chat', 'error');
      navigateTo('messages', '/direct');
    }
  };

  const formatShortTime = (iso?: string | number) => {
    if (!iso) return '';
    const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return `${diffSec}s`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d`;
    const weeks = Math.floor(days / 7);
    return `${weeks}w`;
  };

  const selectFloatingContact = async (targetUser: any) => {
    setSelectedFloatingUser(targetUser);
    const existingConv = conversations.find(
      (c) =>
        (c.type === 'direct' && (c.participants || []).includes(targetUser.id)) ||
        c.id === targetUser.id
    );
    if (existingConv) {
      try {
        const res = await fetch(`/api/conversations/${existingConv.id}/messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.messages) {
          setFloatingConvMessages(data.messages);
        }
      } catch {}
    } else {
      setFloatingConvMessages([]);
    }
  };

  const handleSendFloatingMessage = async (customText?: string) => {
    const textToSend = (customText || floatingMsgText).trim();
    if (!textToSend || !selectedFloatingUser) return;
    setFloatingMsgText('');

    let conv = conversations.find(
      (c) => c.type === 'direct' && c.participants?.includes(selectedFloatingUser.id)
    );

    if (!conv) {
      try {
        const resConv = await fetch('/api/conversations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: selectedFloatingUser.fullName || selectedFloatingUser.username,
            type: 'direct',
            participants: [selectedFloatingUser.id],
          }),
        });
        const convData = await resConv.json();
        if (convData.conversation) {
          conv = convData.conversation;
          setConversations((prev) => [conv, ...prev]);
        }
      } catch {}
    }

    if (conv) {
      try {
        const res = await fetch(`/api/conversations/${conv.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: textToSend }),
        });
        const data = await res.json();
        if (res.ok && data.message) {
          setFloatingConvMessages((prev) => [...prev, data.message]);
          fetchConversations();
        }
      } catch {}
    }
  };

  const handleStartCallFromChat = async (conv: any, type: 'voice' | 'video') => {
    const res = await fetch('/api/calls', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        conversationId: conv.id,
        roomName: `${conv.name || 'Direct Call'} (${type.toUpperCase()})`,
        callType: type,
        participantIds: conv.participants || [],
      }),
    });
    const data = await res.json().catch(() => ({}));
    await fetchCalls();
    if (res.ok && data.call) {
      setPendingJoinCall(data.call);
    }
    setActiveTab('calls');
  };

  const handleSnoozeNotification = async (id: string, minutes: number) => {
    const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    await fetch(`/api/notifications/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ snoozeMinutes: minutes, snoozedUntil, read: false }),
    });
    fetchNotifications();
  };

  const handleMarkAllNotifsRead = async () => {
    await fetch('/api/notifications/mark-all-read', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    fetchNotifications();
  };

  const requestBrowserPushPermission = () => {
    if ('Notification' in window) {
      Notification.requestPermission();
    }
  };

  const totalUnreadMessages = conversations.reduce(
    (sum, c) => sum + (c.unreadCount || 0),
    0
  );
  const unreadNotifsCount = notifications.filter((n) => !n.read && !n.isSnoozed).length;

  const filteredNotifications = notifications.filter((n) => {
    if (n.isSnoozed) return false;
    if (notifFilter === 'priority') return n.priority === 'high' || n.priority === 'urgent';
    if (notifFilter === 'mentions') return n.type === 'mention' || n.type === 'reply' || n.type === 'keyword';
    return true;
  });

  return (
    <div className="h-screen w-screen overflow-hidden bg-brand-dark text-white flex relative select-none">
      {/* Subtle Cosmic Ambient Background */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-40 left-1/3 w-[560px] h-[560px] rounded-full bg-[#312D7C]/30 blur-[150px]" />
        <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] rounded-full bg-brand-blue/10 blur-[150px]" />
      </div>

      {/* Left Navigation Bar - Locked & Fixed to viewport (never moves on scroll, collapsed by default, expands on hover) */}
      <aside
        onMouseEnter={() => setIsSidebarExpanded(true)}
        onMouseLeave={() => setIsSidebarExpanded(false)}
        className={`fixed top-0 left-0 bottom-0 h-screen border-r border-white/10 flex flex-col justify-between py-6 px-3 z-40 bg-[#0D0B24]/95 backdrop-blur-2xl transition-all duration-300 ease-in-out ${
          isSidebarExpanded ? 'w-60 shadow-[8px_0_30px_rgba(0,0,0,0.6)]' : 'w-[74px]'
        }`}
      >
        {/* Top Brand Logo - Completely Transparent, No Hover Box/Cylinder */}
        <div className="flex flex-col gap-6">
          <button
            onClick={() => navigateTo('feed', '/')}
            className="flex items-center gap-3.5 px-3 py-2 rounded-2xl bg-transparent hover:bg-transparent border-0 outline-none self-start transition-opacity hover:opacity-85 cursor-pointer"
            title="ChitChat"
          >
            <div className="p-1 bg-transparent text-white">
              <svg
                viewBox="0 0 256 256"
                className="h-6 w-6 fill-white"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
              </svg>
            </div>
            <span
              className={`text-xl font-bold tracking-tight text-white transition-all duration-200 whitespace-nowrap overflow-hidden ${
                isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
              }`}
            >
              ChitChat
            </span>
          </button>

          {/* Navigation Items (Home, Reels, Messages, Search, Notifications, Create, Profile) - Transparent with No Cylinders */}
          <nav className="flex flex-col gap-2">
            {/* Home */}
            <button
              onClick={() => navigateTo('feed', '/')}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent ${
                activeTab === 'feed'
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="Home"
            >
              <Home className={`w-6 h-6 shrink-0 transition-transform ${activeTab === 'feed' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span
                className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                Home
              </span>
            </button>

            {/* ChitClips */}
            <button
              onClick={() => navigateTo('clips', '/chitclips')}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent ${
                activeTab === 'clips'
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="ChitClips"
            >
              <Clapperboard className={`w-6 h-6 shrink-0 transition-transform ${activeTab === 'clips' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span
                className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                ChitClips
              </span>
            </button>

            {/* Messages */}
            <button
              onClick={() => navigateTo('messages', '/direct')}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent relative ${
                activeTab === 'messages'
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="Messages"
            >
              <div className="relative shrink-0">
                <Send className={`w-6 h-6 transition-transform ${activeTab === 'messages' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {totalUnreadMessages > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow animate-in fade-in">
                    {totalUnreadMessages}
                  </span>
                )}
              </div>
              <span
                className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                Messages
              </span>
            </button>

            {/* Search */}
            <button
              onClick={() => navigateTo('explore', '/explore')}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent ${
                activeTab === 'explore'
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="Search"
            >
              <Search className={`w-6 h-6 shrink-0 transition-transform ${activeTab === 'explore' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span
                className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                Search
              </span>
            </button>

            {/* Notifications */}
            <button
              onClick={() => {
                const opening = !notificationsDrawerOpen;
                setNotificationsDrawerOpen(opening);
                if (opening && unreadNotifsCount > 0) {
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  handleMarkAllNotifsRead();
                }
              }}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent relative ${
                notificationsDrawerOpen
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="Notifications"
            >
              <div className="relative shrink-0">
                <Heart className={`w-6 h-6 transition-transform ${notificationsDrawerOpen ? 'stroke-[2.5] fill-white' : 'stroke-[1.8]'}`} />
                {unreadNotifsCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadNotifsCount}
                  </span>
                )}
              </div>
              <span
                className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                Notifications
              </span>
            </button>

            {/* Create */}
            <button
              onClick={() => setCreatePostOpen(true)}
              className="flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent text-[#A0A4B8] hover:text-white"
              title="Create"
            >
              <PlusSquare className="w-6 h-6 shrink-0 stroke-[1.8]" />
              <span
                className={`text-sm font-medium transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                Create
              </span>
            </button>

            {/* Profile */}
            <button
              onClick={() => navigateTo('profile', `/${currentUser.username}`, currentUser.username)}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent ${
                activeTab === 'profile' && targetProfileUsername === currentUser.username
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="Profile"
            >
              <img
                src={getSafeAvatar(currentUser.avatar || currentUser.avatarUrl)}
                alt={currentUser.username}
                onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default_avatar.svg'; }}
                className={`w-6 h-6 rounded-full object-cover shrink-0 border ${
                  activeTab === 'profile' ? 'border-white ring-2 ring-white/50' : 'border-white/20'
                }`}
              />
              <span
                className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                  isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
                }`}
              >
                Profile
              </span>
            </button>
          </nav>
        </div>

        {/* Bottom Navigation: More Menu & Also from biasloop */}
        <div className="flex flex-col gap-2 pt-4 border-t border-white/10 relative">
          {/* More Menu */}
          <button
            onClick={() => setMoreMenuOpen(!moreMenuOpen)}
            className="flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent text-[#A0A4B8] hover:text-white"
            title="More"
          >
            <Menu className="w-6 h-6 shrink-0 stroke-[1.8]" />
            <span
              className={`text-sm font-medium transition-all duration-200 whitespace-nowrap overflow-hidden ${
                isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
              }`}
            >
              More
            </span>
          </button>

          {/* Also from biasloop */}
          <button
            onClick={() => navigateTo('productivity', '/workspaces')}
            className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent ${
              activeTab === 'productivity'
                ? 'text-white font-extrabold scale-[1.02]'
                : 'text-[#A0A4B8] hover:text-white'
            }`}
            title="Also from biasloop"
          >
            <LayoutGrid className={`w-6 h-6 shrink-0 ${activeTab === 'productivity' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
            <span
              className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
              }`}
            >
              Also from biasloop
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Stage - Locked with dynamic margin so Navbar never scrolls & layout is responsive */}
      <main
        ref={mainStageRef}
        className={`relative z-10 flex-1 h-screen overflow-y-auto min-w-0 select-none transition-all duration-300 ${
          isSidebarExpanded ? 'ml-60' : 'ml-[74px]'
        }`}
      >
        {incomingCallBanner && (
          <div className="bg-[#161332] border-b border-white/10 text-white px-6 py-3 flex items-center justify-between shadow-lg sticky top-0 z-30">
            <div className="flex items-center gap-3 text-sm font-semibold">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <img
                src={getSafeAvatar(incomingCallBanner.hostAvatar || incomingCallBanner.callerAvatar)}
                onError={onAvatarError}
                alt=""
                className="w-8 h-8 rounded-full object-cover border border-white/20"
              />
              <div>
                <p className="text-xs text-[#B6B8C3] font-normal">
                  Incoming {incomingCallBanner.callType === 'voice' ? 'Audio' : 'Video'} Call
                </p>
                <p className="text-sm font-bold text-white">
                  {incomingCallBanner.hostName || incomingCallBanner.callerName || 'Someone'} is calling you
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const callToJoin = incomingCallBanner;
                  setIncomingCallBanner(null);
                  setPendingJoinCall(callToJoin);
                  setActiveTab('calls');
                }}
                className="px-4 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold transition-colors"
              >
                Accept
              </button>
              <button
                onClick={async () => {
                  const declined = incomingCallBanner;
                  setIncomingCallBanner(null);
                  if (declined?.id) {
                    await fetch(`/api/calls/${declined.id}`, {
                      method: 'PUT',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({ status: 'missed' }),
                    }).catch(() => {});
                  }
                  if (declined?.conversationId) {
                    await fetch(`/api/conversations/${declined.conversationId}/messages`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({
                        text: `📞 Missed ${declined.callType === 'voice' ? 'audio' : 'video'} call`,
                      }),
                    }).catch(() => {});
                    fetchConversations();
                  }
                }}
                className="px-4 py-1.5 rounded-full bg-rose-500/80 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {/* DYNAMICALLY LOADED TAB VIEWS */}
        <React.Suspense fallback={<ViewLoader />}>
          {/* FEED TAB */}
          {activeTab === 'feed' && (
          <SocialFeed
            token={token}
            currentUser={currentUser}
            posts={posts}
            stories={stories}
            users={users}
            onRefreshFeed={fetchFeed}
            onRefreshUsers={fetchUsers}
            onOpenDirectMessage={handleOpenDirectMessage}
            onSwitchAccount={() => setAccountSwitcherOpen(true)}
            onNavigateTab={setActiveTab}
            onOpenPost={(post) => {
              setActivePostId(post.id);
              window.history.pushState(null, '', `/p/${post.id}`);
            }}
            onNavigateUser={(userHandle) => {
              navigateTo('profile', `/${userHandle}`, userHandle);
            }}
            onUserUpdated={onUserUpdated}
          />
        )}

        {/* CHITCLIPS / REELS TAB */}
        {activeTab === 'clips' && (
          <ChitClips
            token={token}
            currentUser={currentUser}
            onOpenDirectMessage={handleOpenDirectMessage}
            onNavigateUser={(userHandle) => {
              navigateTo('profile', `/${userHandle}`, userHandle);
            }}
          />
        )}

        {/* MESSAGING VIEW */}
        {activeTab === 'messages' && (
          <MessagingView
            token={token}
            currentUser={currentUser}
            socket={socket}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={(cid) => {
              setActiveConversationId(cid);
              window.history.pushState(null, '', `/direct/t/${cid}`);
            }}
            users={users}
            onRefreshConversations={fetchConversations}
            onStartCallFromChat={handleStartCallFromChat}
            onNavigateUser={(username) => navigateTo('profile', `/${username}`, username)}
          />
        )}

        {/* CALLS STUDIO */}
        {activeTab === 'calls' && (
          <React.Suspense fallback={<div className="p-8 text-center text-[#8E92B2] text-sm">Loading Call Studio...</div>}>
            <CallStudio
              token={token}
              currentUser={currentUser}
              socket={socket}
              calls={calls}
              users={users}
              onRefreshCalls={fetchCalls}
              initialActiveCall={pendingJoinCall}
              onConsumeInitialCall={() => setPendingJoinCall(null)}
            />
          </React.Suspense>
        )}

        {/* WORKSPACES / PRODUCTIVITY HUB */}
        {activeTab === 'productivity' && (
          <ProductivityHub
            token={token}
            currentUser={currentUser}
            socket={socket}
            productivity={productivity}
            users={users}
            onRefresh={fetchProductivity}
          />
        )}

        {/* CLOUD DRIVE */}
        {activeTab === 'drive' && (
          <CloudDrive
            token={token}
            filesData={filesData}
            onRefresh={fetchFiles}
          />
        )}

        {/* USER PROFILE TAB */}
        {activeTab === 'profile' && (
          <UserProfile
            token={token}
            currentUser={currentUser}
            targetUsername={targetProfileUsername}
            users={users}
            posts={posts}
            onOpenSettings={() => navigateTo('settings', '/settings')}
            onOpenDirectMessage={handleOpenDirectMessage}
            onOpenPostViewer={(post) => {
              setActivePostId(post.id);
              window.history.pushState(null, '', `/p/${post.id}`);
            }}
            onUserUpdated={onUserUpdated}
            onNavigateUser={(userHandle) => {
              navigateTo('profile', `/${userHandle}`, userHandle);
            }}
          />
        )}

        {/* SETTINGS FULL MENU VIEW (URL: /settings) */}
        {activeTab === 'settings' && (
          <div className="w-full h-full p-2 sm:p-6 animate-in fade-in duration-200">
            <EditProfileSettings
              token={token}
              currentUser={currentUser}
              onUserUpdated={(u) => {
                onUserUpdated(u);
                fetchUsers();
              }}
              onClose={() => navigateTo('profile', `/${currentUser.username}`, currentUser.username)}
            />
          </div>
        )}

        {/* NOTIFICATIONS TAB */}
        {activeTab === 'notifications' && (
          <div className="max-w-4xl mx-auto p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Bell className="w-5 h-5 text-brand-blue" />
                  Notifications
                </h2>
                <p className="text-xs text-[#B6B8C3]">
                  Activity alerts, mentions, replies, calls, and custom keyword triggers.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={requestBrowserPushPermission}
                  className="px-4 py-2 rounded-full bg-white/10 text-brand-blue text-xs font-semibold hover:bg-white/15"
                >
                  Enable Push Alerts
                </button>
                <button
                  onClick={handleMarkAllNotifsRead}
                  className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold flex items-center gap-1.5"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              {[
                { id: 'all', label: 'All Activity' },
                { id: 'priority', label: 'Priority Alerts' },
                { id: 'mentions', label: 'Mentions & Replies' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setNotifFilter(f.id as any)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    notifFilter === f.id
                      ? 'bg-brand-blue text-brand-dark'
                      : 'bg-white/5 text-[#B6B8C3] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {filteredNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
                    n.read
                      ? 'bg-[#141033]/70 border-white/10'
                      : 'bg-[#221B54]/80 border-brand-blue/40'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{n.title}</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-brand-blue/20 text-brand-blue">
                        {n.type}
                      </span>
                    </div>
                    <p className="text-xs text-[#B6B8C3]">{n.body}</p>
                    <div className="text-[10px] text-white/40">
                      {new Date(n.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <button
                    onClick={() => handleSnoozeNotification(n.id, 30)}
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1 shrink-0"
                  >
                    <Clock className="w-3.5 h-3.5 text-brand-blue" /> Snooze 30m
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* EXPLORE VIEW - Exact Search & Grid Matching Images 2 & 3 */}
        {activeTab === 'explore' && (
          <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
            {/* Top Search Bar (Matches Images 2 & 3) */}
            <div className="max-w-2xl mx-auto space-y-4">
              <div className="flex items-center gap-3">
                {/* Back Arrow Button */}
                <button
                  onClick={() => {
                    if (searchQuery) {
                      setSearchQuery('');
                    } else {
                      navigateTo('feed', '/');
                    }
                  }}
                  className="p-2 rounded-full hover:bg-white/10 text-white transition-colors shrink-0"
                  title="Back"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>

                {/* Pill Search Input */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#8E92B2] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim()) {
                        saveRecentSearch(searchQuery.trim());
                      }
                    }}
                    className="w-full bg-[#18133C] sm:bg-white/10 border border-white/15 focus:border-brand-blue rounded-full pl-11 pr-10 py-2.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none transition-all shadow-inner"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center transition-colors"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>

              </div>

              {/* View 1: Recent Searches with Clear All (Image 3) */}
              {!searchQuery.trim() && recentSearches.length > 0 && (
                <div className="pt-2 px-1 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white tracking-tight">Recent</h3>
                    <button
                      onClick={clearAllRecentSearches}
                      className="text-xs font-semibold text-blue-400 hover:text-blue-300 transition-colors"
                    >
                      Clear All
                    </button>
                  </div>

                  <div className="space-y-1">
                    {recentSearches.map((term) => (
                      <div
                        key={term}
                        className="flex items-center justify-between py-2 px-1 hover:bg-white/5 rounded-2xl transition-colors group cursor-pointer"
                      >
                        <div
                          onClick={() => {
                            setSearchQuery(term);
                          }}
                          className="flex items-center gap-3.5 flex-1 min-w-0"
                        >
                          <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-white shrink-0 group-hover:bg-white/15 transition-colors">
                            <Search className="w-4 h-4" />
                          </div>
                          <span className="text-sm text-white font-medium truncate">
                            {term}
                          </span>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeRecentSearch(term);
                          }}
                          className="p-1.5 rounded-full hover:bg-white/10 text-[#8E92B2] hover:text-white transition-colors"
                          title="Remove search"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* View 2: Query Results (Image 2) */}
              {searchQuery.trim() && (
                <div className="pt-2 px-1 space-y-2">
                  {users
                    .filter(
                      (u) =>
                        u.id !== currentUser.id &&
                        (u.username?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (u.fullName || '').toLowerCase().includes(searchQuery.toLowerCase()))
                    )
                    .map((u) => {
                      const followerCnt = (u.followers || []).length;
                      return (
                        <div
                          key={u.id}
                          onClick={() => {
                            saveRecentSearch(u.username);
                            fetch('/api/social/search-event', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                              },
                              body: JSON.stringify({
                                targetUserId: u.id,
                                targetUsername: u.username,
                                category: 'user',
                                query: searchQuery,
                              }),
                            }).catch(() => {});
                            navigateTo('profile', `/${u.username}`, u.username);
                          }}
                          className="flex items-center gap-3.5 p-2 rounded-2xl hover:bg-white/10 cursor-pointer transition-colors group"
                        >
                          <img
                            src={getSafeAvatar(u.avatar || u.avatarUrl)}
                            alt={u.username}
                            onError={onAvatarError}
                            className="w-12 h-12 rounded-full object-cover border border-white/10 shrink-0 group-hover:scale-105 transition-transform"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-bold text-white group-hover:text-brand-blue truncate">
                                {u.username}
                              </span>
                              {u.isVerified && (
                                <CheckCircle2 className="w-4 h-4 text-blue-500 fill-blue-500 shrink-0" />
                              )}
                            </div>
                            <div className="text-xs text-[#8E92B2] truncate">
                              {(() => {
                                const myFollowing = currentUser?.following || [];
                                const uFollowers = u.followers || [];
                                const mutual = uFollowers.filter((fId: string) => myFollowing.includes(fId));
                                if (mutual.length > 0) {
                                  const mutualUser = users.find((x) => x.id === mutual[0]);
                                  const mName = mutualUser?.username || 'user';
                                  const extra = mutual.length - 1;
                                  return `${u.fullName || u.username} · Followed by ${mName}${extra > 0 ? ` + ${extra} more` : ''}`;
                                }
                                return `${u.fullName || u.username}${followerCnt > 0 ? ` · ${followerCnt.toLocaleString()} followers` : ''}`;
                              })()}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Matching Reels / ChitClips in the same search section */}
                    {(() => {
                      const matchingClips = posts.filter((p) => {
                        const isClip =
                          p.is_reel ||
                          p.isVideo ||
                          p.media_type === 'video' ||
                          (p.media_url || '').endsWith('.mp4');
                        if (!isClip) return false;
                        const q = searchQuery.toLowerCase();
                        return (
                          (p.caption || '').toLowerCase().includes(q) ||
                          (p.author?.username || '').toLowerCase().includes(q) ||
                          (p.author?.fullName || '').toLowerCase().includes(q)
                        );
                      });

                      if (matchingClips.length === 0) return null;

                      return (
                        <div className="pt-4 border-t border-white/10 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#8E92B2] px-1">
                            <Clapperboard className="w-3.5 h-3.5 text-brand-blue" />
                            <span>Reels &amp; ChitClips</span>
                            <span className="text-[10px] text-white/50">({matchingClips.length})</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {matchingClips.slice(0, 6).map((clip) => {
                              const mediaUrl =
                                clip.media_url ||
                                (clip.mediaUrls && clip.mediaUrls[0]) ||
                                '';
                              return (
                                <div
                                  key={clip.id}
                                  onClick={() => {
                                    saveRecentSearch(clip.caption?.slice(0, 20) || 'Reel');
                                    setActiveTab('clips');
                                    window.history.pushState(null, '', `/chitclips/${clip.id}`);
                                  }}
                                  className="relative aspect-[9/16] rounded-2xl overflow-hidden bg-black/60 border border-white/10 cursor-pointer group shadow-md hover:shadow-2xl hover:scale-[1.02] transition-all"
                                >
                                  <video
                                    src={mediaUrl}
                                    className="w-full h-full object-cover"
                                    muted
                                    playsInline
                                  />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-2 text-white">
                                    <div className="flex items-center gap-1.5 text-[10px] font-bold truncate">
                                      <img
                                        src={getSafeAvatar(clip.author?.avatar || clip.author?.avatarUrl)}
                                        alt=""
                                        onError={onAvatarError}
                                        className="w-4 h-4 rounded-full object-cover border border-white/30"
                                      />
                                      <span className="truncate">@{clip.author?.username}</span>
                                    </div>
                                    {clip.caption && (
                                      <p className="text-[10px] text-white/80 line-clamp-1 mt-0.5 font-normal">
                                        {clip.caption}
                                      </p>
                                    )}
                                  </div>
                                  <div className="absolute top-2 right-2 p-1 rounded-full bg-black/60 text-white">
                                    <Clapperboard className="w-3 h-3" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                  {users.filter(
                    (u) =>
                      u.id !== currentUser.id &&
                      (u.username?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                        (u.fullName || '').toLowerCase().includes(searchQuery.toLowerCase()))
                  ).length === 0 &&
                    posts.filter((p) => {
                      const isClip =
                        p.is_reel ||
                        p.isVideo ||
                        p.media_type === 'video' ||
                        (p.media_url || '').endsWith('.mp4');
                      if (!isClip) return false;
                      const q = searchQuery.toLowerCase();
                      return (
                        (p.caption || '').toLowerCase().includes(q) ||
                        (p.author?.username || '').toLowerCase().includes(q)
                      );
                    }).length === 0 && (
                    <div className="py-8 text-center text-xs text-[#8E92B2]">
                      No accounts or reels found matching &ldquo;{searchQuery}&rdquo;.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Instagram-Style Explore Grid (3-Column, Real Database Media, Exact Spacing) */}
            <div className="grid grid-cols-3 gap-1 sm:gap-2 md:gap-3">
              {posts.map((post, idx) => {
                const mediaUrl =
                  post.media_url ||
                  (post.mediaUrls && post.mediaUrls[0]) ||
                  (post.media && post.media[0]) ||
                  '';
                const isVideo =
                  mediaUrl.endsWith('.mp4') ||
                  post.is_reel ||
                  post.caption?.toLowerCase().includes('clip') ||
                  post.caption?.toLowerCase().includes('reel');

                return (
                  <div
                    key={post.id || idx}
                    onClick={() => {
                      setActivePostId(post.id);
                      window.history.pushState(null, '', `/p/${post.id}`);
                    }}
                    className="relative group aspect-square rounded-xl overflow-hidden bg-black/60 border border-white/10 cursor-pointer shadow-md hover:shadow-2xl transition-all duration-300"
                  >
                    {isVideo ? (
                      <div className="w-full h-full relative">
                        <video
                          src={mediaUrl}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          muted
                          playsInline
                        />
                        <div className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 backdrop-blur-md text-white shadow">
                          <Play className="w-3.5 h-3.5 fill-white translate-x-0.5" />
                        </div>
                      </div>
                    ) : (
                      <img
                        src={mediaUrl}
                        alt={post.caption || 'Explore post'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    )}

                    {/* Dark gradient shadow */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none flex flex-col justify-end p-3">
                      <p className="text-xs font-bold text-white line-clamp-2 leading-snug drop-shadow">
                        {post.caption}
                      </p>
                      <span className="text-[11px] text-brand-blue font-medium mt-1">
                        @{post.author?.username || post.author_name || 'member'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </React.Suspense>
      </main>

      {/* Floating Bottom-Right Messages Window / Dock (Matches Image 1) */}
      {activeTab !== 'messages' && (
        <div className="fixed bottom-5 right-6 z-40 font-['Inter_Tight',sans-serif]">
          {floatingChatOpen ? (
            <div className="w-[330px] sm:w-[350px] h-[500px] max-h-[calc(100vh-100px)] bg-white text-slate-900 border border-slate-200/90 rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.35)] overflow-hidden flex flex-col animate-in slide-in-from-bottom-5 duration-300 relative">
              {/* Header */}
              <div className="px-4 py-3.5 bg-white border-b border-slate-100 flex items-center justify-between">
                {selectedFloatingUser ? (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      onClick={() => {
                        setSelectedFloatingUser(null);
                        setFloatingConvMessages([]);
                      }}
                      className="p-1 rounded-full hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors"
                      title="Back to conversations"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <img
                      src={getSafeAvatar(selectedFloatingUser.avatar || selectedFloatingUser.avatarUrl)}
                      alt=""
                      onError={onAvatarError}
                      className="w-8 h-8 rounded-full object-cover border border-slate-200"
                    />
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-slate-900 truncate">
                        {selectedFloatingUser.fullName || selectedFloatingUser.username}
                      </h4>
                      <span className="text-[10px] text-emerald-500 font-medium">Online</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 tracking-tight">Messages</h3>
                    {totalUnreadMessages > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                        {totalUnreadMessages}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-1.5 text-slate-500">
                  <button
                    onClick={() => {
                      setFloatingChatOpen(false);
                      if (selectedFloatingUser) {
                        handleOpenDirectMessage(selectedFloatingUser);
                      } else {
                        navigateTo('messages', '/direct');
                      }
                    }}
                    className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-600 hover:text-slate-900 transition-colors"
                    title="Expand Full Messenger"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      setFloatingChatOpen(false);
                      setSelectedFloatingUser(null);
                    }}
                    className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-600 hover:text-slate-900 transition-colors"
                    title="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Body: Either Active Thread or Conversation List (Exact Image 1) */}
              {selectedFloatingUser ? (
                <>
                  {/* Chat Messages */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-none text-xs bg-slate-50/50">
                    <div className="text-center text-[10px] text-slate-400 font-medium my-1">
                      Direct chat with @{selectedFloatingUser.username}
                    </div>

                    {floatingConvMessages.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-400">
                        No messages yet. Say hello!
                      </div>
                    ) : (
                      floatingConvMessages.map((m: any) => {
                        const isMine = m.sender_id === currentUser.id || m.senderId === currentUser.id;
                        return (
                          <div
                            key={m.id}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} gap-1`}
                          >
                            <div
                              className={`px-3.5 py-2 rounded-2xl text-xs max-w-[80%] shadow-sm ${
                                isMine
                                  ? 'bg-blue-600 text-white font-medium rounded-tr-sm'
                                  : 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm'
                              }`}
                            >
                              {m.text}
                            </div>
                            <span className="text-[9px] text-slate-400 px-1">
                              {new Date(m.created_at || m.createdAt || Date.now()).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Composer */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendFloatingMessage();
                    }}
                    className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Message..."
                      value={floatingMsgText}
                      onChange={(e) => setFloatingMsgText(e.target.value)}
                      className="flex-1 bg-slate-100 border border-slate-200 rounded-full px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => handleSendFloatingMessage('❤️')}
                      className="p-1.5 text-rose-500 hover:scale-110 transition-transform"
                      title="Send Heart"
                    >
                      <Heart className="w-4 h-4 fill-rose-500" />
                    </button>
                    <button
                      type="submit"
                      disabled={!floatingMsgText.trim()}
                      className="p-2 rounded-full bg-blue-600 text-white hover:opacity-90 disabled:opacity-30 transition-opacity"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </>
              ) : (
                /* Conversation List - Real Active Chats Only */
                <div className="flex-1 overflow-y-auto flex flex-col p-2 space-y-0.5 scrollbar-none divide-y divide-slate-100">
                  {conversations.length === 0 ? (
                    <div className="py-14 px-4 text-center space-y-3">
                      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                        <Send className="w-5 h-5 -rotate-12" />
                      </div>
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-slate-800">No messages yet</div>
                        <p className="text-[11px] text-slate-400 max-w-[200px] mx-auto">
                          Start a conversation with your friends and connections.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFloatingChatOpen(false);
                          navigateTo('messages', '/direct');
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors shadow-sm"
                      >
                        Send a message
                      </button>
                    </div>
                  ) : (
                    conversations.map((conv) => {
                      const otherParticipant = (conv.participantUsers || []).find((p: any) => p.id !== currentUser.id) ||
                        users.find((u) => (conv.participants || []).includes(u.id) && u.id !== currentUser.id);
                      const convName = conv.name || otherParticipant?.fullName || otherParticipant?.username || 'Chat';
                      const convAvatar = conv.avatar || otherParticipant?.avatar || otherParticipant?.avatarUrl;
                      const lastMsg = conv.lastMessage;
                      let snippet = conv.last_msg || 'Tap to chat';
                      let timeStr = '';
                      if (lastMsg) {
                        timeStr = formatShortTime(lastMsg.createdAt || lastMsg.created_at);
                        if (lastMsg.attachments && lastMsg.attachments.length > 0) {
                          const sender = lastMsg.senderId === currentUser.id ? 'You' : (lastMsg.senderName || 'Someone');
                          snippet = `${sender} sent an attachment.`;
                        } else if (lastMsg.text) {
                          const prefix = lastMsg.senderId === currentUser.id ? 'You: ' : '';
                          snippet = `${prefix}${lastMsg.text}`;
                        }
                      }
                      const hasUnread = (conv.unreadCount || 0) > 0;

                      return (
                        <div
                          key={conv.id}
                          onClick={() => {
                            selectFloatingContact({
                              id: conv.id,
                              username: convName,
                              fullName: convName,
                              avatar: convAvatar,
                            });
                          }}
                          className="p-3 hover:bg-slate-50 rounded-xl flex items-center justify-between cursor-pointer transition-colors group"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <img
                              src={getSafeAvatar(convAvatar)}
                              alt=""
                              onError={onAvatarError}
                              className="w-11 h-11 rounded-full object-cover shrink-0 border border-slate-200"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                {convName}
                              </div>
                              <div className="text-xs text-slate-500 truncate mt-0.5">
                                {snippet}{timeStr ? ` · ${timeStr}` : ''}
                              </div>
                            </div>
                          </div>

                          {hasUnread && (
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0 ml-2 shadow-sm" />
                          )}
                        </div>
                      );
                    })
                  )}

                  {/* Floating Compose Pencil Button at Bottom Right (Image 1) */}
                  <button
                    onClick={() => {
                      setFloatingChatOpen(false);
                      navigateTo('messages', '/direct');
                    }}
                    className="absolute bottom-4 right-4 w-11 h-11 rounded-2xl bg-white border border-slate-200/90 shadow-[0_6px_20px_rgba(0,0,0,0.15)] flex items-center justify-center text-slate-800 hover:bg-slate-50 transition-all hover:scale-105 z-10"
                    title="New message"
                  >
                    <SquarePen className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Collapsed Pill Button (Image 5) */
            <button
              onClick={() => setFloatingChatOpen(true)}
              className="flex items-center gap-3 bg-white text-slate-900 hover:bg-slate-50 border border-slate-200/90 rounded-full px-4 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.4)] transition-transform hover:scale-[1.03] select-none"
            >
              {totalUnreadMessages > 0 && (
                <div className="relative">
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow">
                    {totalUnreadMessages}
                  </span>
                </div>
              )}
              <span className="text-sm font-bold text-slate-900 pr-1">Messages</span>
              {(() => {
                // Only show avatars of people I messaged last (conversations) or people I follow — never random users
                const seenIds = new Set<string>();
                const pillAvatars: { id: string; avatar: string }[] = [];

                for (const c of conversations) {
                  if (pillAvatars.length >= 3) break;
                  const otherId = (c.participants || []).find((pid: string) => String(pid) !== String(currentUser.id));
                  if (otherId && !seenIds.has(String(otherId))) {
                    const matched = users.find((u) => String(u.id) === String(otherId));
                    seenIds.add(String(otherId));
                    pillAvatars.push({
                      id: String(otherId),
                      avatar: matched?.avatar || matched?.avatarUrl || c.avatar || '',
                    });
                  }
                }

                const followingIds = new Set((currentUser.following || []).map(String));
                if (pillAvatars.length < 3 && followingIds.size > 0) {
                  for (const u of users) {
                    if (pillAvatars.length >= 3) break;
                    const uid = String(u.id);
                    if (uid !== String(currentUser.id) && followingIds.has(uid) && !seenIds.has(uid)) {
                      seenIds.add(uid);
                      pillAvatars.push({ id: uid, avatar: u.avatar || u.avatarUrl || '' });
                    }
                  }
                }

                if (pillAvatars.length === 0) return null;
                return (
                  <div className="flex -space-x-2 items-center">
                    {pillAvatars.map((item) => (
                      <img
                        key={item.id}
                        src={getSafeAvatar(item.avatar)}
                        alt=""
                        onError={onAvatarError}
                        className="w-6 h-6 rounded-full object-cover border-2 border-white shadow-sm"
                      />
                    ))}
                  </div>
                );
              })()}
            </button>
          )}
        </div>
      )}

      {/* Post Detail Modal (Unique URL: /p/:postId) */}
      <React.Suspense fallback={null}>
        {activePostId && (
          <PostDetailModal
            postId={activePostId}
            token={token}
            currentUser={currentUser}
            onClose={() => {
              setActivePostId(null);
              window.history.pushState(
                null,
                '',
                activeTab === 'feed'
                  ? '/'
                  : activeTab === 'profile'
                  ? `/${targetProfileUsername}`
                  : `/${activeTab}`
              );
            }}
            onNavigateUser={(userHandle) => {
              setActivePostId(null);
              navigateTo('profile', `/${userHandle}`, userHandle);
            }}
            onOpenDirectMessage={(u) => {
              setActivePostId(null);
              handleOpenDirectMessage(u);
            }}
          />
        )}

        {/* Create Post Modal (Instagram 3-Step Flow: Upload -> Edit/Filters -> Caption/Details) */}
        {createPostOpen && (
          <CreatePostModal
            isOpen={createPostOpen}
            onClose={() => setCreatePostOpen(false)}
            token={token}
            currentUser={currentUser}
            users={users}
            onPostCreated={() => {
              setCreatePostOpen(false);
              fetchFeed();
            }}
          />
        )}

        {/* AirDrop QR Scanner Modal (iPhone-style radar animation & one-way follow) */}
        {airDropOpen && (
          <AirDropQRScanner
            token={token}
            currentUser={currentUser}
            users={users}
            socket={socket}
            onClose={() => setAirDropOpen(false)}
            onFollowSuccess={() => {
              fetchFeed();
              fetchUsers();
            }}
          />
        )}
      </React.Suspense>

      {/* Notifications Drawer (Flyout with dynamic responsive offset) */}
      <NotificationsDrawer
        token={token}
        currentUser={currentUser}
        isOpen={notificationsDrawerOpen}
        onClose={() => setNotificationsDrawerOpen(false)}
        notifications={notifications}
        onNotificationsChange={setNotifications}
        onNavigateProfile={(username) => {
          setNotificationsDrawerOpen(false);
          navigateTo('profile', `/${username}`, username);
        }}
        isSidebarExpanded={isSidebarExpanded}
      />

      {/* More Menu Popover (Instagram-style: Settings, Activity, Saved, Appearance, Report, Switch, Log out) */}
      <MoreMenuPopover
        isOpen={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        onOpenSettings={() => {
          navigateTo('settings', '/settings');
        }}
        onOpenActivity={() => {
          setActivityModalOpen(true);
        }}
        onOpenSaved={() => {
          navigateTo('profile', `/${currentUser.username}`, currentUser.username);
        }}
        onSwitchAppearance={() => {
          setAppearanceModalOpen(true);
        }}
        onReportProblem={() => {
          setReportModalOpen(true);
        }}
        onSwitchAccounts={() => {
          setAccountSwitcherOpen(true);
        }}
        onLogout={onLogout}
      />

      {/* Edit Profile Settings Page / Modal (URL: /accounts/edit) */}
      <React.Suspense fallback={null}>
        {editProfileOpen && (
          <EditProfileSettings
            token={token}
            currentUser={currentUser}
            onUserUpdated={(u) => {
              onUserUpdated(u);
              fetchUsers();
            }}
            onClose={() => {
              setEditProfileOpen(false);
              window.history.pushState(null, '', `/${currentUser.username}`);
            }}
          />
        )}
      </React.Suspense>

      {/* Your Activity Modal (Feature 2A.6) */}
      <React.Suspense fallback={null}>
        {activityModalOpen && (
          <YourActivityModal
            token={token}
            currentUser={currentUser}
            isOpen={activityModalOpen}
            onClose={() => setActivityModalOpen(false)}
            onOpenPost={(post) => {
              setActivityModalOpen(false);
              setActivePostId(post.id);
            }}
          />
        )}
      </React.Suspense>

      {/* Multi-Account Switcher Modal */}
      {accountSwitcherOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#161238] border border-white/15 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold">Switch Accounts</h3>
              <button
                onClick={() => setAccountSwitcherOpen(false)}
                className="text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {savedAccounts.map((acc) => {
                const isCurrent =
                  acc.user.id === currentUser.id ||
                  (acc.user.username &&
                    currentUser.username &&
                    acc.user.username.toLowerCase() === currentUser.username.toLowerCase());
                const avatar = getSafeAvatar(acc.user.avatar || acc.user.avatarUrl);
                return (
                  <div
                    key={acc.user.id || acc.user.username}
                    className={`w-full p-3 rounded-2xl border flex items-center justify-between ${
                      isCurrent
                        ? 'bg-brand-blue/15 border-brand-blue/50'
                        : 'bg-white/5 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <div
                      onClick={() => {
                        onSwitchAccount(acc);
                        setAccountSwitcherOpen(false);
                      }}
                      className="flex items-center gap-3 cursor-pointer flex-1 min-w-0"
                    >
                      <img
                        src={avatar}
                        alt=""
                        onError={onAvatarError}
                        className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/10"
                      />
                      <div className="text-left min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {acc.user.username}
                        </div>
                        <div className="text-[11px] text-[#B6B8C3] truncate">
                          {acc.user.fullName || acc.user.username}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isCurrent ? (
                        <span className="text-[10px] font-bold text-brand-blue uppercase px-2 py-0.5 rounded-full bg-brand-blue/20">
                          Active
                        </span>
                      ) : (
                        <>
                          <button
                            onClick={() => {
                              onSwitchAccount(acc);
                              setAccountSwitcherOpen(false);
                            }}
                            className="text-xs text-brand-blue hover:text-white font-semibold px-2 py-1 rounded-lg hover:bg-white/5 transition-colors"
                          >
                            Switch
                          </button>
                          {onRemoveSavedAccount && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveSavedAccount(acc.user.id || acc.user.username);
                              }}
                              className="text-[#8E92B2] hover:text-rose-400 p-1 rounded-lg hover:bg-white/10 transition-colors"
                              title="Remove account from device"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 space-y-2 border-t border-white/10">
              <button
                onClick={() => {
                  setAccountSwitcherOpen(false);
                  onAddNewAccount();
                }}
                className="w-full py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-95"
              >
                + Log Into or Create Another Account
              </button>
              <button
                onClick={() => {
                  setAccountSwitcherOpen(false);
                  onLogout();
                }}
                className="w-full py-2.5 rounded-full bg-red-500/15 text-red-300 text-xs font-semibold hover:bg-red-500/25 flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Switch Appearance Modal */}
      {appearanceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
          <div className="bg-[#140F35] border border-white/15 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Sun className="w-5 h-5 text-brand-blue" />
                <h3 className="text-base font-bold">Switch Appearance</h3>
              </div>
              <button
                onClick={() => setAppearanceModalOpen(false)}
                className="text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {[
                { id: 'obsidian', label: 'Obsidian Purple (Cosmic)', desc: 'ChitChat signature deep purple gradient' },
                { id: 'midnight', label: 'Midnight OLED', desc: 'Ultra deep pure black for OLED displays' },
                { id: 'deepspace', label: 'Deep Space Blue', desc: 'Sleek galactic navy aesthetic' },
              ].map((th) => (
                <button
                  key={th.id}
                  onClick={() => {
                    setThemeName(th.id);
                    localStorage.setItem('chitchat_theme', th.id);
                    document.documentElement.setAttribute('data-theme', th.id);
                    setAppearanceModalOpen(false);
                  }}
                  className={`w-full p-3 rounded-2xl border text-left flex flex-col gap-0.5 transition-colors ${
                    themeName === th.id
                      ? 'bg-brand-blue/20 border-brand-blue text-white'
                      : 'bg-white/5 border-white/10 hover:bg-white/10 text-white/90'
                  }`}
                >
                  <span className="text-xs font-bold">{th.label}</span>
                  <span className="text-[11px] text-[#8E92B2]">{th.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Report a Problem Modal (Real backend endpoint /api/reports) */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
          <div className="bg-[#140F35] border border-white/15 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-brand-blue" />
                <h3 className="text-base font-bold">Report a Problem</h3>
              </div>
              <button
                onClick={() => {
                  setReportModalOpen(false);
                  setReportSuccess(false);
                  setReportText('');
                }}
                className="text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportSuccess ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto text-xl">
                  <Check className="w-6 h-6 text-emerald-400" />
                </div>
                <h4 className="text-sm font-bold text-white">Thank you for your report!</h4>
                <p className="text-xs text-[#8E92B2]">
                  Our engineering team will review the issue and release a patch shortly.
                </p>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!reportText.trim() || reportSubmitting) return;
                  setReportSubmitting(true);
                  try {
                    const res = await fetch('/api/reports', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({
                        issue: reportText.trim(),
                        category: reportCategory,
                      }),
                    });
                    if (res.ok) {
                      setReportSuccess(true);
                      setTimeout(() => {
                        setReportModalOpen(false);
                        setReportSuccess(false);
                        setReportText('');
                      }, 2500);
                    } else {
                      showToast('Failed to submit report. Please try again.', 'error');
                    }
                  } catch {
                    showToast('Network error while submitting report.', 'error');
                  } finally {
                    setReportSubmitting(false);
                  }
                }}
                className="space-y-4"
              >
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#B6B8C3]">Issue Category</label>
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                    className="w-full bg-[#18133E] border border-white/15 rounded-2xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-brand-blue"
                  >
                    <option value="bug">Bug or Technical Glitch</option>
                    <option value="media">Photo / Reel Loading Issue</option>
                    <option value="messaging">Direct Message or Calling Issue</option>
                    <option value="spam">Spam or Abuse</option>
                    <option value="suggestion">Feature Suggestion</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#B6B8C3]">Describe what went wrong</label>
                  <textarea
                    rows={4}
                    placeholder="Briefly explain what happened or what's not working..."
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                    className="w-full bg-[#18133E] border border-white/15 rounded-2xl p-3 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue resize-none"
                    autoFocus
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(false)}
                    className="px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!reportText.trim() || reportSubmitting}
                    className="px-5 py-2 rounded-2xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-40 shadow-lg"
                  >
                    {reportSubmitting ? 'Submitting...' : 'Send Report'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
