import {drag} from './drag';
import { GroupCall } from './GroupCall';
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

  type ActiveOverlay =
    | 'none'
    | 'more_menu'
    | 'notifications'
    | 'airdrop'
    | 'edit_profile'
    | 'create_post'
    | 'activity'
    | 'appearance'
    | 'report'
    | 'account_switcher'
    | 'floating_chat';

  type CallHandoffState =
    | { phase: 'idle' }
    | { phase: 'ringing'; call: any }
    | { phase: 'joining'; call: any };

  // Floating Bottom-Right Messages Dock (Real-time Contacts & Chat)
  const [floatingMsgText, setFloatingMsgText] = useState('');
  const [selectedFloatingUser, setSelectedFloatingUser] = useState<any | null>(null);
  const [floatingConvMessages, setFloatingConvMessages] = useState<any[]>([]);
  const [floatingSearch, setFloatingSearch] = useState('');
  const [callHandoff, setCallHandoff] = useState<CallHandoffState>({ phase: 'idle' });

  // Collapsible Sidebar & Popovers / Drawers State
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>('none');
  const [reportText, setReportText] = useState('');
  const [reportCategory, setReportCategory] = useState('bug');
  const [reportStatus, setReportStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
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
        setActiveOverlay('notifications');
      } else if (lower === '/accounts/edit' || lower === '/settings') {
        setActiveTab('settings');
      } else if (lower === '/drive' || lower === '/calls') {
        setActiveTab(lower === '/drive' ? 'drive' : 'messages');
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
    setActiveOverlay((prev) => (prev === 'floating_chat' ? prev : 'none'));
  };

  const navigateTo = (tab: typeof activeTab, customUrl?: string, username?: string) => {
    closeTransientOverlays();
    if (tab === 'notifications') {
      setActiveOverlay('notifications');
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
    const el = mainStageRef.current;
    if (!el) return;
    gsap.fromTo(
      el,
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }
    );
    return () => {
      gsap.killTweensOf(el);
    };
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
      if (res.ok) setUsers((data.users || []).sort((a:any,b:any)=>{
        const mutual=(u:any)=>(u.followers || []).filter((id:string)=>currentUser.following?.includes(id)).length;
        return mutual(b)-mutual(a);
      }));
    } catch (e) {
      console.error(e);
    }
  };

  const conversationRequest = useRef(0);
  const fetchConversations = async () => {
    const generation = ++conversationRequest.current;
    try {
      const res = await fetch('/api/conversations', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setConversations([...(data.conversations || []), ...(data.requests || [])]);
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
      if (!res.ok) throw new Error('Could not load calls');
      const data = await res.json();
      if (res.ok) setCalls(data.calls || []);
    } catch (e) {
      loadedTabsRef.current.delete('calls');
      showToast('Could not load calls. Reopen to retry.', 'error');
    }
  };

  const fetchProductivity = async () => {
    try {
      const res = await fetch('/api/productivity', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not load productivity');
      const data = await res.json();
      if (res.ok) setProductivity(data);
    } catch (e) {
      loadedTabsRef.current.delete('productivity');
      showToast('Could not load productivity. Reopen to retry.', 'error');
    }
  };

  const fetchFiles = async () => {
    try {
      const res = await fetch('/api/files', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not load drive');
      const data = await res.json();
      if (res.ok) setFilesData(data);
    } catch (e) {
      loadedTabsRef.current.delete('drive');
      showToast('Could not load drive. Reopen to retry.', 'error');
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setNotifications((data.notifications || []).filter((n:any)=>!/MESSAGE|CALL|VOICE/.test(n.type)));
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch('/api/security/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not load settings');
      const data = await res.json();
      if (res.ok && data.recentAuditLogs) {
        setAuditLogs(data.recentAuditLogs);
      }
    } catch (e) {
      loadedTabsRef.current.delete('settings');
      showToast('Could not load settings. Reopen to retry.', 'error');
    }
  };

  const loadedTabsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    loadedTabsRef.current.clear();
    fetchFeed();
    fetchUsers();
    fetchConversations();
    fetchNotifications();
  }, [token]);

  useEffect(() => {
    if (activeTab === 'calls' && !loadedTabsRef.current.has('calls')) {
      loadedTabsRef.current.add('calls');
      fetchCalls();
    } else if (activeTab === 'productivity' && !loadedTabsRef.current.has('productivity')) {
      loadedTabsRef.current.add('productivity');
      fetchProductivity();
    } else if (activeTab === 'drive') {
      fetchFiles();
      const refresh = setInterval(fetchFiles, 30 * 60 * 1000);
      return () => clearInterval(refresh);
    } else if (activeTab === 'settings' && !loadedTabsRef.current.has('settings')) {
      loadedTabsRef.current.add('settings');
      fetchAuditLogs();
    }
  }, [activeTab, token]);

  useEffect(() => {
    const s = io();
    setSocket(s);
    const heartbeat = window.setInterval(() => {
      if (s.connected) s.emit('presence:heartbeat');
    }, 30000);

    const identifySocket = () => {
      s.emit('auth:identify', { userId: currentUser.id, token });
    };
    s.on('connect', identifySocket);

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
    s.on('messages:read', ({userId})=>{if(userId===currentUser.id)void fetchConversations();});
    s.on('message:new', msg => {
      if (String(msg.senderId) !== String(currentUser.id)) void fetchConversations();
    });
    s.on('conversation:new', () => fetchConversations());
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
      if (!call?.id || String(call.hostId || call.host?.id) === String(currentUser.id)) return;
      setCallHandoff(prev => prev.phase === 'idle' ? { phase: 'ringing', call } : prev);
    });
    s.on('call:accepted', (call) => {
      if (!call?.id) return;
      setCallHandoff(prev => {
        if (prev.phase === 'idle' || prev.call.id !== call.id) return prev;
        // Another device answered. Only the accepting device starts media.
        return prev.phase === 'ringing' ? { phase: 'idle' } : call.isGroup ? prev : { phase: 'joining', call };
      });
    });
    s.on('call:ended', (endedCall: any) => {
      setCallHandoff((prev) =>
        (prev.phase === 'ringing' || prev.phase === 'joining') && (!endedCall?.id || String(prev.call?.id) === String(endedCall.id))
          ? { phase: 'idle' }
          : prev
      );
      fetchCalls();
    });
    s.on('productivity:updated', () => fetchProductivity());
    s.on('files:updated', () => fetchFiles());
    s.on('notification:new', (notif) => {
      if (/MESSAGE|CALL|VOICE/.test(notif.type)) { void fetchConversations(); return; }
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
      clearInterval(heartbeat);
      s.disconnect();
    };
  }, [currentUser.id, token]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults({ users: [], messages: [], posts: [], files: [], tasks: [] });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = await res.json();
        if (res.ok && !controller.signal.aborted) {
          setSearchResults(data);
        }
      } catch {
        // Aborted or network error
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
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
          const ids=data.messages.filter((m:any)=>m.senderId!==currentUser.id).map((m:any)=>m.id);
          if(ids.length)void fetch('/api/conversations/'+existingConv.id+'/read',{method:'POST',
            headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({ids})}).catch(()=>{});
        }
      } catch (err) {
        console.error('[Dashboard] Failed to load floating conversation messages:', err);
      }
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
      } catch (err) {
        console.error('[Dashboard] Failed to create floating conversation:', err);
      }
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
      } catch (err) {
        console.error('[Dashboard] Failed to send floating message:', err);
      }
    }
  };

  // Silently dismiss unanswered invitations after 30 seconds.
  useEffect(() => {
    if (callHandoff.phase !== 'ringing') return;
    const ringTimeout = setTimeout(() => {
      setCallHandoff((prev) => (prev.phase === 'ringing' ? { phase: 'idle' } : prev));
    }, 30000);
    return () => {

      clearTimeout(ringTimeout);

    };
  }, [callHandoff.phase]);

  const startingCall = useRef(false);
  const handleStartCallFromChat = async (conv: any, type: 'voice' | 'video') => {
    const cleanParticipantIds = (conv.participants || [])
      .map((p: any) => String(p?.id || p || '').trim())
      .filter(Boolean);
    if (startingCall.current || callHandoff.phase !== 'idle') return;
    startingCall.current = true;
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
        participantIds: cleanParticipantIds,
      }),
    }).catch(() => null).finally(() => { startingCall.current = false; });
    if (!res) return showToast('Unable to reach the call service', 'error');
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.call) {
      showToast(data.error || 'Could not start call', 'error');
      return;
    }
    void fetchCalls();
    setCallHandoff({ phase: 'joining', call: data.call });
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
                className="h-6 w-6 fill-current"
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
                const opening = activeOverlay !== 'notifications';
                setActiveOverlay(opening ? 'notifications' : 'none');
                if (opening && unreadNotifsCount > 0) {
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  handleMarkAllNotifsRead();
                }
              }}
              className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent relative ${
                activeOverlay === 'notifications'
                  ? 'text-white font-extrabold scale-[1.02]'
                  : 'text-[#A0A4B8] hover:text-white'
              }`}
              title="Notifications"
            >
              <div className="relative shrink-0">
                <Heart className={`w-6 h-6 transition-transform ${activeOverlay === 'notifications' ? 'stroke-[2.5] fill-white' : 'stroke-[1.8]'}`} />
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
              onClick={() => setActiveOverlay('create_post')}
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

        {/* Bottom Navigation: More Menu & Workspaces */}
        <div className="flex flex-col gap-2 pt-4 border-t border-white/10 relative">
          {/* More Menu */}
          <button
            onClick={() => setActiveOverlay((prev) => (prev === 'more_menu' ? 'none' : 'more_menu'))}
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

          <button
            onClick={() => navigateTo('productivity', '/workspaces')}
            className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl transition-all duration-200 bg-transparent hover:bg-transparent ${
              activeTab === 'productivity'
                ? 'text-white font-extrabold scale-[1.02]'
                : 'text-[#A0A4B8] hover:text-white'
            }`}
            title="Workspaces"
          >
            <LayoutGrid className={`w-6 h-6 shrink-0 ${activeTab === 'productivity' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
            <span
              className={`text-sm tracking-tight transition-all duration-200 whitespace-nowrap overflow-hidden ${
                isSidebarExpanded ? 'opacity-100 max-w-xs' : 'opacity-0 max-w-0 pointer-events-none'
              }`}
            >
              Workspaces
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Stage - Locked with dynamic margin so Navbar never scrolls & layout is responsive */}
      <main
        ref={mainStageRef}
        className={`relative z-10 flex-1 h-screen ${
          activeTab === 'messages' || activeTab === 'calls'
            ? 'overflow-hidden'
            : 'overflow-y-auto'
        } min-w-0 select-none transition-all duration-300 ${
          isSidebarExpanded ? 'ml-60' : 'ml-[74px]'
        }`}
      >
        {callHandoff.phase === 'ringing' && (
          <div
            style={{ backgroundColor: '#111B21', color: '#ffffff' }}
            className="fixed top-5 right-5 z-[10000] w-80 rounded-2xl border border-white/15 p-4 shadow-2xl flex flex-col gap-3.5 animate-in fade-in slide-in-from-top-3 duration-200"
          >
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <img
                  src={getSafeAvatar(callHandoff.call.hostAvatar || callHandoff.call.callerAvatar || callHandoff.call.host?.avatarUrl)}
                  onError={onAvatarError}
                  alt=""
                  className="w-12 h-12 rounded-full object-cover border border-white/20"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-[#111B21] animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">
                  {callHandoff.call.hostName || callHandoff.call.callerName || callHandoff.call.host?.fullName || callHandoff.call.host?.username || 'Incoming Call'}
                </p>
                <p className="text-xs text-white/70">
                  {callHandoff.call.isGroup ? 'Group' : 'ChitChat'} {(callHandoff.call.callType || callHandoff.call.type) === 'voice' ? 'voice' : 'video'} call...
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const declined = callHandoff.call;
                  setCallHandoff({ phase: 'idle' });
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
                  if (!declined.isGroup && declined?.conversationId) {
                    await fetch(`/api/conversations/${declined.conversationId}/messages`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({
                        text: `Missed ${(declined.callType || declined.type) === 'voice' ? 'audio' : 'video'} call`,
                      }),
                    }).catch(() => {});
                    fetchConversations();
                  }
                }}
                style={{ backgroundColor: '#DC2626', color: '#ffffff' }}
                className="py-2 rounded-full text-xs font-bold hover:opacity-90 transition-opacity"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={async () => {
                  const callToJoin = callHandoff.call;
                  const res = await fetch(`/api/calls/${callToJoin.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ status: 'active' }),
                  }).catch(() => null);
                  if (!res?.ok) {
                    showToast(res?.status === 409 ? 'Call already ended' : 'Could not answer call', 'error');
                    if (res?.status === 409) setCallHandoff({ phase: 'idle' });
                    return;
                  }
                  const answered = await res.json();
                  setCallHandoff({ phase: 'joining', call: { ...callToJoin, ...answered.call, status: 'active' } });
                  setActiveTab('calls');
                }}
                style={{ backgroundColor: '#16A34A', color: '#ffffff' }}
                className="py-2 rounded-full text-xs font-bold hover:opacity-90 transition-opacity"
              >
                Accept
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
            onSwitchAccount={() => setActiveOverlay('account_switcher')}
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
        {(activeTab === 'messages' || (activeTab === 'calls' && callHandoff.phase === 'idle')) && (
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

        {/* CALLS STUDIO (Full-screen overlay by default; auto-minimizes to PiP when switching sections) */}
        {callHandoff.phase === 'joining' && (
          <React.Suspense fallback={null}>
            {callHandoff.phase === 'joining' && callHandoff.call.isGroup ?
              <GroupCall key={callHandoff.call.id} call={callHandoff.call} me={String(currentUser.id)}
                socket={socket} token={token} onError={message => showToast(message, 'error')}
                onClose={() => { setCallHandoff({ phase: 'idle' }); setActiveTab('messages'); }} /> :
            <CallStudio
              token={token}
              currentUser={currentUser}
              socket={socket}
              calls={calls}
              users={users}
              onRefreshCalls={fetchCalls}
              initialActiveCall={callHandoff.phase === 'joining' ? callHandoff.call : null}
              onStarted={call => setCallHandoff({ phase: 'joining', call })}
              onError={message => showToast(message, 'error')}
              isBackgroundTab={activeTab !== 'calls'}
              onMaximize={() => setActiveTab('calls')}
              onCallEnded={() => {
                setCallHandoff({ phase: 'idle' });
                if (activeTab === 'calls') setActiveTab('messages');
              }}
            />}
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

        {/* EXPLORE VIEW */}
        {activeTab === 'explore' && (
          <div className="max-w-6xl mx-auto p-4 sm:p-6">
            {/* Top Centered Pill Search Bar + QR Scanner */}
            <div className="max-w-md mx-auto mb-6 relative">
              <div className="flex items-center gap-2.5">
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
                    className="w-full bg-white/[0.06] border border-white/10 focus:border-brand-blue/60 rounded-full pl-11 pr-10 py-2.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                      title="Clear search"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveOverlay('airdrop')}
                  aria-label="Scan QR Code"
                  title="Scan QR Code"
                  className="w-10 h-10 shrink-0 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/10 text-white flex items-center justify-center transition-colors"
                >
                  <QrCode className="w-5 h-5" />
                </button>
              </div>

              {/* Recent Searches */}
              {!searchQuery.trim() && recentSearches.length > 0 && (
                <div className="mt-3 p-3 rounded-2xl bg-[#161238]/90 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold text-[#8E92B2]">Recent</h3>
                    <button
                      onClick={clearAllRecentSearches}
                      className="text-xs font-semibold text-brand-blue hover:opacity-80 transition-opacity"
                    >
                      Clear All
                    </button>
                  </div>

                  <div className="divide-y divide-white/5">
                    {recentSearches.map((term) => (
                      <div
                        key={term}
                        className="flex items-center justify-between py-2 px-1.5 hover:bg-white/5 rounded-xl transition-colors group cursor-pointer"
                      >
                        <div
                          onClick={() => {
                            setSearchQuery(term);
                          }}
                          className="flex items-center gap-3 flex-1 min-w-0"
                        >
                          <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white shrink-0">
                            <Search className="w-3.5 h-3.5" />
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
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Results Panel (Caption & Comment Aware) */}
              {searchQuery.trim() && (
                <div className="mt-3 p-3 rounded-2xl bg-[#161238]/95 border border-white/10 shadow-2xl space-y-3 divide-y divide-white/10">
                  <div className="space-y-1">
                  {Array.from(
                    new Map(
                      [...(searchResults.users || []), ...users].map((u) => [String(u.id), u])
                    ).values()
                  )
                    .filter(
                      (u) =>
                        String(u.id) !== String(currentUser.id) &&
                        ((searchResults.users || []).some((su: any) => String(su.id) === String(u.id)) ||
                          (() => {
                            const q = searchQuery.toLowerCase();
                            if (
                              u.username?.toLowerCase().includes(q) ||
                              (u.fullName || '').toLowerCase().includes(q) ||
                              (u.bio || '').toLowerCase().includes(q)
                            ) {
                              return true;
                            }
                            return posts.some((p) => {
                              const authorId = p.author?.id || p.authorId;
                              if (String(authorId) !== String(u.id)) return false;
                              if ((p.caption || '').toLowerCase().includes(q)) return true;
                              return (p.comments || []).some((c: any) =>
                                (c.text || '').toLowerCase().includes(q)
                              );
                            });
                          })())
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
                          className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/10 cursor-pointer transition-colors group"
                        >
                          <img
                            src={getSafeAvatar(u.avatar || u.avatarUrl)}
                            alt={u.username}
                            onError={onAvatarError}
                            className="w-10 h-10 rounded-full object-cover border border-white/10 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-white group-hover:text-brand-blue truncate">
                                {u.username}
                              </span>
                              {u.isVerified && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 fill-blue-500 shrink-0" />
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
                  </div>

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
                        <div className="pt-3 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8E92B2] px-1">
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
                                  className="relative aspect-[9/16] rounded-xl overflow-hidden bg-black/60 border border-white/10 cursor-pointer group"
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
                                    <Play className="w-3 h-3 fill-white" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                  {users.filter((u) => {
                    if (u.id === currentUser.id) return false;
                    const q = searchQuery.toLowerCase();
                    if (
                      u.username?.toLowerCase().includes(q) ||
                      (u.fullName || '').toLowerCase().includes(q) ||
                      (u.bio || '').toLowerCase().includes(q)
                    ) {
                      return true;
                    }
                    return posts.some((p) => {
                      const authorId = p.author?.id || p.authorId;
                      if (String(authorId) !== String(u.id)) return false;
                      if ((p.caption || '').toLowerCase().includes(q)) return true;
                      return (p.comments || []).some((c: any) =>
                        (c.text || '').toLowerCase().includes(q)
                      );
                    });
                  }).length === 0 &&
                    posts.filter((p) => {
                      const q = searchQuery.toLowerCase();
                      return (
                        (p.caption || '').toLowerCase().includes(q) ||
                        (p.author?.username || '').toLowerCase().includes(q) ||
                        (p.comments || []).some((c: any) => (c.text || '').toLowerCase().includes(q))
                      );
                    }).length === 0 && (
                    <div className="py-6 text-center text-xs text-[#8E92B2]">
                      No accounts or reels found matching &ldquo;{searchQuery}&rdquo;.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Crisp Tight 4-Column Explore Media Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1">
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
                    className="relative group aspect-square overflow-hidden bg-black/60 cursor-pointer"
                  >
                    {isVideo ? (
                      <div className="w-full h-full relative">
                        <video
                          src={mediaUrl}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          muted
                          playsInline
                        />
                        <div className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-black/50 backdrop-blur-sm text-white">
                          <Play className="w-3 h-3 fill-white translate-x-0.5" />
                        </div>
                      </div>
                    ) : (
                      <img
                        src={mediaUrl}
                        alt={post.caption || 'Explore post'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    )}

                    {/* Subtle hover overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none flex flex-col justify-end p-2.5">
                      <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                        {post.caption}
                      </p>
                      <span className="text-[11px] text-white/75 mt-0.5">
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
        <div onPointerDown={drag} className="cursor-grab fixed bottom-5 right-6 z-40 font-['Inter_Tight',sans-serif]">
          {activeOverlay === 'floating_chat' ? (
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
                      setActiveOverlay('none');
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
                      setActiveOverlay('none');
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
                          setActiveOverlay('none');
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
                      setActiveOverlay('none');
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
          ) : activeTab !== 'calls' && callHandoff.phase !== 'joining' ? (
            /* Collapsed Pill Button (Image 5) */
            <button
              onClick={() => setActiveOverlay('floating_chat')}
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
          ) : null}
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
        {activeOverlay === 'create_post' && (
          <CreatePostModal
            isOpen={true}
            onClose={() => setActiveOverlay('none')}
            token={token}
            currentUser={currentUser}
            users={users}
            onPostCreated={() => {
              setActiveOverlay('none');
              fetchFeed();
            }}
          />
        )}

        {/* AirDrop QR Scanner Modal (iPhone-style radar animation & one-way follow) */}
        {activeOverlay === 'airdrop' && (
          <AirDropQRScanner
            token={token}
            currentUser={currentUser}
            users={users}
            socket={socket}
            onClose={() => setActiveOverlay('none')}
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
        isOpen={activeOverlay === 'notifications'}
        onClose={() => setActiveOverlay('none')}
        notifications={notifications}
        onNotificationsChange={setNotifications}
        onNavigateProfile={(username) => {
          setActiveOverlay('none');
          navigateTo('profile', `/${username}`, username);
        }}
        isSidebarExpanded={isSidebarExpanded}
      />

      {/* More Menu Popover (Instagram-style: Settings, Activity, Saved, Appearance, Report, Switch, Log out) */}
      <MoreMenuPopover
        isOpen={activeOverlay === 'more_menu'}
        onClose={() => setActiveOverlay('none')}
        onOpenSettings={() => {
          navigateTo('settings', '/settings');
        }}
        onOpenActivity={() => {
          setActiveOverlay('activity');
        }}
        onOpenSaved={() => {
          navigateTo('profile', `/${currentUser.username}`, currentUser.username);
        }}
        onSwitchAppearance={() => {
          setActiveOverlay('appearance');
        }}
        onReportProblem={() => {
          setActiveOverlay('report');
        }}
        onSwitchAccounts={() => {
          setActiveOverlay('account_switcher');
        }}
        onLogout={onLogout}
        currentTheme={themeName}
        onThemeChanged={(t) => {
          setThemeName(t);
          document.documentElement.setAttribute('data-theme', t);
          document.documentElement.classList.toggle('light', t === 'light');
        }}
      />

      {/* Edit Profile Settings Page / Modal (URL: /accounts/edit) */}
      <React.Suspense fallback={null}>
        {activeOverlay === 'edit_profile' && (
          <EditProfileSettings
            token={token}
            currentUser={currentUser}
            onUserUpdated={(u) => {
              onUserUpdated(u);
              fetchUsers();
            }}
            onClose={() => {
              setActiveOverlay('none');
              window.history.pushState(null, '', `/${currentUser.username}`);
            }}
          />
        )}
      </React.Suspense>

      {/* Your Activity Modal (Feature 2A.6) */}
      <React.Suspense fallback={null}>
        {activeOverlay === 'activity' && (
          <YourActivityModal
            token={token}
            currentUser={currentUser}
            isOpen={true}
            onClose={() => setActiveOverlay('none')}
            onOpenPost={(post) => {
              setActiveOverlay('none');
              setActivePostId(post.id);
            }}
          />
        )}
      </React.Suspense>

      {/* Multi-Account Switcher Modal */}
      {activeOverlay === 'account_switcher' && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#161238] border border-white/15 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold">Switch Accounts</h3>
              <button
                onClick={() => setActiveOverlay('none')}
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
                        setActiveOverlay('none');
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
                              setActiveOverlay('none');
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
                  setActiveOverlay('none');
                  onAddNewAccount();
                }}
                className="w-full py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-95"
              >
                + Log Into or Create Another Account
              </button>
              <button
                onClick={() => {
                  setActiveOverlay('none');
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
      {activeOverlay === 'appearance' && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
          <div className="bg-[#140F35] border border-white/15 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Sun className="w-5 h-5 text-brand-blue" />
                <h3 className="text-base font-bold">Switch Appearance</h3>
              </div>
              <button
                onClick={() => setActiveOverlay('none')}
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
                    document.documentElement.classList.toggle('light', th.id === 'light');
                    setActiveOverlay('none');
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
      {activeOverlay === 'report' && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
          <div className="bg-[#140F35] border border-white/15 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-brand-blue" />
                <h3 className="text-base font-bold">Report a Problem</h3>
              </div>
              <button
                onClick={() => {
                  setActiveOverlay('none');
                  setReportStatus('idle');
                  setReportText('');
                }}
                className="text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportStatus === 'success' ? (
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
                  if (!reportText.trim() || reportStatus === 'submitting') return;
                  setReportStatus('submitting');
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
                      setReportStatus('success');
                      setTimeout(() => {
                        setActiveOverlay('none');
                        setReportStatus('idle');
                        setReportText('');
                      }, 2500);
                    } else {
                      setReportStatus('error');
                      showToast('Failed to submit report. Please try again.', 'error');
                    }
                  } catch {
                    setReportStatus('error');
                    showToast('Network error while submitting report.', 'error');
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
                    onClick={() => {
                      setActiveOverlay('none');
                      setReportStatus('idle');
                    }}
                    className="px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!reportText.trim() || reportStatus === 'submitting'}
                    className="px-5 py-2 rounded-2xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-40 shadow-lg"
                  >
                    {reportStatus === 'submitting' ? 'Submitting...' : 'Send Report'}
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
