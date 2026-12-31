import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Paperclip,
  Smile,
  Lock,
  Pin,
  Reply,
  Forward,
  Edit3,
  Trash2,
  Check,
  Eye as ReceiptEye,
  Clock,
  Plus,
  Shield,
  VolumeX,
  Volume2,
  CheckSquare,
  Phone,
  Video,
  Search,
  Hash,
  KeyRound,
  Ban,
  Flag,
  ChevronDown,
  ChevronRight,
  Info,
  Mic,
  Image as ImageIcon,
  Heart,
  SquarePen,
  MoreVertical,
  Music,
  Play,
  X,
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import { CreateNoteModal } from './CreateNoteModal';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { safeHref } from '../lib/url';

interface MessagingViewProps {
  token: string;
  currentUser: any;
  socket: Socket | null;
  conversations: any[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  users: any[];
  onRefreshConversations: () => void;
  onStartCallFromChat: (conv: any, type: 'voice' | 'video') => void;
  onNavigateUser?: (username: string) => void;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥'];
const QUICK_STICKERS = [
  'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExbzh2b3h3N3ZkcXo2c2F3eG5iZ29scW5iZTFxZnB1bW56eWZpZSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9cw/LmNwrBhejkK9EFP504/giphy.gif',
  'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExNHJ6d2p4eXBqam53aW56eWZpZSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3o7abKhOpu0NwenH3O/giphy.gif',
];

export const MessagingView: React.FC<MessagingViewProps> = ({
  token,
  currentUser,
  socket,
  conversations,
  activeConversationId,
  onSelectConversation,
  users,
  onRefreshConversations,
  onStartCallFromChat,
  onNavigateUser,
}) => {
  const formatPresenceStatus = (u: any) => {
    if (!u) return '';
    if (u.presence === 'online') return 'Active now';
    if (!u.lastSeen) return 'Offline';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(u.lastSeen).getTime()) / 1000));
    if (diffSec < 60) return 'Active just now';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `Active ${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `Active ${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `Active ${days}d ago`;
  };

  const getOtherParticipant = (conv: any) => {
    if (!conv) return null;
    const otherId = (conv.participants || []).find((pid: string) => String(pid) !== String(currentUser.id));
    if (!otherId) return null;
    return (
      users.find((u) => String(u.id) === String(otherId)) ||
      (conv.participantUsers || []).find((u: any) => String(u.id) === String(otherId)) ||
      null
    );
  };

  const handleDeleteConversation = async (convId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`/api/conversations/${convId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        if (activeConversationId === convId) {
          onSelectConversation('');
        }
        onRefreshConversations();
        showToast('Chat deleted', 'success');
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || 'Could not delete chat', 'error');
      }
    } catch {
      showToast('Network error deleting chat', 'error');
    }
  };
  const [messages, setMessages] = useState<any[]>([]);
  const [msgText, setMsgText] = useState('');
  const [selectedChannel, setSelectedChannel] = useState('general');
  const [composerMode, setComposerMode] = useState<
    { mode: 'compose' } | { mode: 'reply'; target: any } | { mode: 'edit'; message: any }
  >({ mode: 'compose' });
  const [showStickerTray, setShowStickerTray] = useState(false);
  const [inChatSearch, setInChatSearch] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [localConvOverrides, setLocalConvOverrides] = useState<Record<string, any>>({});
  const [requestLimitConvIds, setRequestLimitConvIds] = useState<Record<string, boolean>>({});
  const [typingUsers, setTypingUsers] = useState<string[]>([]);

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatType, setNewChatType] = useState<'direct' | 'group' | 'community' | 'secret'>('direct');
  const [newChatName, setNewChatName] = useState('');
  const [newChatParticipants, setNewChatParticipants] = useState<string[]>([]);
  const [newChatRetention] = useState(0);
  const [joinInviteCode, setJoinInviteCode] = useState('');

  // Top Notes Tray state - Live Realtime from DB
  const [leftSearchText, setLeftSearchText] = useState('');
  const [inboxTab, setInboxTab] = useState<'primary' | 'requests'>('primary');
  const [handlingRequest, setHandlingRequest] = useState(false);
  const [myNote, setMyNote] = useState<any | null>(null);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [notesList, setNotesList] = useState<any[]>([]);

  const handleAcceptRequest = async (convId: string) => {
    setHandlingRequest(true);
    try {
      const res = await fetch(`/api/conversations/${convId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setInboxTab('primary');
        showToast('Message request accepted!', 'success');
        onRefreshConversations();
      } else {
        showToast(data.error || 'Failed to accept request', 'error');
      }
    } catch {
      showToast('Network error while accepting request', 'error');
    } finally {
      setHandlingRequest(false);
    }
  };

  const handleDeclineRequest = async (convId: string) => {
    setHandlingRequest(true);
    try {
      const res = await fetch(`/api/conversations/${convId}/decline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        showToast('Message request declined', 'info');
        onSelectConversation('');
        onRefreshConversations();
      } else {
        showToast('Failed to decline request', 'error');
      }
    } catch {
      showToast('Network error while declining request', 'error');
    } finally {
      setHandlingRequest(false);
    }
  };

  const fetchNotes = async () => {
    try {
      const res = await fetch('/api/social/notes', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.notes) {
        setNotesList(data.notes.filter((n: any) => n.authorId !== currentUser.id));
        const myN = data.notes.find((n: any) => n.authorId === currentUser.id);
        setMyNote(myN || null);
      }
    } catch (err) {
      console.error('[MessagingView] Failed to fetch notes:', err);
    }
  };

  useEffect(() => {
    fetchNotes();
  }, [token]);

  const allConversations = conversations || [];

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const baseActiveConv =
    allConversations.find((c) => c.id === activeConversationId) || allConversations[0] || null;
  const activeConv = baseActiveConv
    ? { ...baseActiveConv, ...(localConvOverrides[baseActiveConv.id] || {}) }
    : null;

  useEffect(() => {
    if (!activeConversationId && allConversations.length > 0) {
      onSelectConversation(allConversations[0].id);
    }
  }, [allConversations, activeConversationId]);

  const currentChat = useRef(activeConv?.id);
  useEffect(() => {
    currentChat.current = activeConv?.id;
    return () => { currentChat.current = null; };
  }, [activeConv?.id]);
  const sending = useRef(new Set<string>());
  const pendingSend = useRef(new Map<string, {key:string; id:string}>());
  const historyVersion = useRef(0);
  const textLocked = activeConv?.requestPendingForSender &&
    (requestLimitConvIds[activeConv.id] || activeConv.remainingRequestMessages === 0);

  const fetchMessages = async (convId: string) => {
    const generation = ++historyVersion.current;
    const res = await fetch(`/api/conversations/${convId}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error('Could not load messages');
    if (generation === historyVersion.current && currentChat.current === convId) {
      setMessages(prev => {
        const result = new Map((data.messages || []).map((m:any) => [m.id, m] as const));
        for (const m of prev) if (m.conversationId === convId && !result.has(m.id)) result.set(m.id,m);
        return Array.from(result.values());
      });
    }
  };

  useEffect(() => {
    if (!activeConv) return;
    const cid = activeConv.id;
    setTypingUsers([]);
    setComposerMode({ mode: 'compose' });
    setMsgText('');
    setMessages([]);
    fetchMessages(cid).catch(() => showToast('Could not load messages', 'error'));
    return () => {
      socket?.emit('typing:stop', {
        conversationId: cid,
        userId: currentUser.id,
        username: currentUser.username,
      });
    };
  }, [activeConv?.id, token]);

  useEffect(() => {
    const cid = activeConv?.id;
    const mark = () => {
      if(!cid || document.hidden)return;
      const ids=messages.filter(m=>m.conversationId===cid && m.senderId!==currentUser.id).slice(-100).map(m=>m.id);
      if(ids.length) void fetch('/api/conversations/'+cid+'/read',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({ids})}).catch(()=>{});
    };
    mark();
    document.addEventListener('visibilitychange',mark);
    return ()=>document.removeEventListener('visibilitychange',mark);
  },[activeConv?.id,messages[messages.length-1]?.id,token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  useEffect(() => {
    if (!socket || !activeConv) return;

    const join = () => socket.emit('conversation:join', { conversationId: activeConv.id });
    if (socket.connected) join();
    socket.on('auth:ready', join);
    const handleNewMessage = (msg: any) => {
      if (msg.conversationId === activeConv.id) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      }
    };

    const handleUpdatedMessage = (msg: any) => {
      if (msg.conversationId === activeConv.id) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? (m.status==='read' && msg.status==='delivered' ? {...msg,status:'read',deliveryState:'read'}:msg) : m)));
      }
    };

    const handleTyping = ({ conversationId, username, isTyping }: any) => {
      if (conversationId !== activeConv.id || username === currentUser.username) return;
      setTypingUsers((prev) =>
        isTyping
          ? Array.from(new Set([...prev, username]))
          : prev.filter((u) => u !== username)
      );
    };

    const handleRead = ({ conversationId, userId, ids }: any) => {
      if (conversationId === activeConv.id) {
        setMessages((prev) =>
          prev.map((m) => !ids?.includes(m.id) ? m : ({
            ...m,
            readBy: Array.from(new Set([...(m.readBy || []), userId])),
            status: 'read',
            deliveryState: 'read',
          }))
        );
      }
    };

    socket.on('message:new', handleNewMessage);
    socket.on('message:updated', handleUpdatedMessage);
    socket.on('typing:update', handleTyping);
    socket.on('messages:read', handleRead);

    return () => {
      socket.emit('room:leave', {room:'conv:' + activeConv.id});
      socket.off('auth:ready', join);
      socket.off('message:new', handleNewMessage);
      socket.off('message:updated', handleUpdatedMessage);
      socket.off('typing:update', handleTyping);
      socket.off('messages:read', handleRead);
    };
  }, [socket, activeConv?.id, currentUser.username]);

  const handleTypingInput = (val: string) => {
    setMsgText(val);
    if (!activeConv || !socket) return;
    socket.emit(val.trim() ? 'typing:start' : 'typing:stop', {
      conversationId: activeConv.id,
      userId: currentUser.id,
      username: currentUser.username,
    });
  };

  const handleSendMessage = async (
    e?: React.FormEvent,
    overrideType: string = 'text',
    attachments: any[] = [],
    overrideText?: string
  ) => {
    if (e) e.preventDefault();
    if (!activeConv) return;

    const textToSend = overrideText !== undefined ? overrideText : msgText;
    if (!textToSend.trim() && attachments.length === 0) return;

    const cid = activeConv.id;
    if (sending.current.has(cid)) return;
    sending.current.add(cid);
    try {
      if (composerMode.mode === 'edit') {
        const response = await fetch(`/api/messages/${composerMode.message.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: textToSend }),
        });
        const data = await response.json();
        if (!response.ok || !data.message) throw new Error(data.error || 'Edit failed');
        if (currentChat.current !== cid) return;
        setMessages(prev => prev.map(m => m.id === data.message.id ? data.message : m));
      } else {

        const key = JSON.stringify([textToSend, overrideType, attachments, composerMode, selectedChannel]);
        const prior = pendingSend.current.get(cid);
        const id = prior?.key === key ? prior.id :
          Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
        pendingSend.current.set(cid, {key,id});
        const sendRes = await fetch(`/api/conversations/${activeConv.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            clientId: id,
            text: textToSend,
            messageType: overrideType,
            attachments,
            replyToId: composerMode.mode === 'reply' ? composerMode.target.id : null,
            channel: selectedChannel,
          }),
        });

        const data = await sendRes.json();
        if (!sendRes.ok || !data.message) {
          if (data.code === 'MESSAGE_REQUEST_LIMIT') {
            setRequestLimitConvIds(prev => ({ ...prev, [cid]: true }));
          }
          throw new Error(data.error || 'Message could not be sent');
        }
        pendingSend.current.delete(cid);
        if (currentChat.current !== cid) return;
        setMessages(prev => prev.some(m => m.id === data.message.id) ? prev : [...prev, data.message]);
        onRefreshConversations();
      }
      if (overrideText === undefined) setMsgText(prev => prev === textToSend ? '' : prev);
      setComposerMode({ mode: 'compose' });
      setShowStickerTray(false);
      socket?.emit('typing:stop', {
        conversationId: activeConv.id,
        userId: currentUser.id,
        username: currentUser.username,
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Message could not be sent', 'error');
    } finally {
      sending.current.delete(cid);
    }
  };

  const handleFileAttachment = async (file: File | undefined) => {
    if (!file || !activeConv) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('conversationId', activeConv.id);

    try {
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.file) throw new Error(data.error || 'Upload failed');
      if (currentChat.current !== activeConv.id) return;
      await handleSendMessage(undefined, 'file', [data.file],
        file.type.startsWith('audio/') ? 'Voice note' : `Shared file: ${data.file.originalName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    }
  };

  const recorder = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  useEffect(() => {
    setRecording(false);
    return () => {
      const active = recorder.current;
      recorder.current = null;
      if (active) {
        active.onstop = null;
        if (active.state !== 'inactive') active.stop();
        active.stream.getTracks().forEach(t => t.stop());
      }
    };
  }, [activeConv?.id]);

  const toggleVoiceNote = async () => {
    if (recorder.current) {
      if (recorder.current.state === 'recording') recorder.current.stop();
      return;
    }
    if (!activeConv || !window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      showToast('Voice recording is unavailable in this browser', 'error');
      return;
    }
    let stream: MediaStream | undefined;
    try {
      const mimeType = ['audio/webm', 'audio/ogg', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (currentChat.current !== activeConv.id || recorder.current) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      const capture = new MediaRecorder(stream, { mimeType });
      const parts: Blob[] = [];
      capture.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      capture.onstop = () => {
        capture.stream.getTracks().forEach(t => t.stop());
        recorder.current = null;
        setRecording(false);
        if (!parts.length) return showToast('No audio recorded', 'error');
        const ext = mimeType === 'audio/mp4' ? 'm4a' : mimeType.split('/')[1];
        void handleFileAttachment(new File(parts, `voice-${Date.now()}.${ext}`, { type: mimeType }));
      };
      capture.start();
      recorder.current = capture;
      setRecording(true);
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      showToast('Could not record. Check microphone permission.', 'error');
    }
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    await fetch(`/api/messages/${messageId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reactionEmoji: emoji }),
    });
  };

  const handleDeleteMessage = async (messageId: string) => {
    await fetch(`/api/messages/${messageId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ deleteMessage: true }),
    });
  };

  const handleForwardMessage = async (msg: any) => {
    if (!activeConv) return;
    await fetch(`/api/conversations/${activeConv.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: msg.text,
        messageType: msg.messageType,
        attachments: msg.attachments || [],
        forwardedFrom: msg.senderName,
      }),
    });
  };

  const handleConvertToTask = async (messageId: string) => {
    await fetch(`/api/messages/${messageId}/convert-to-task`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    showToast('Message added to Team Tasks.', 'success');
  };

  const handleUpdateConvSetting = async (payload: any, toastMessage?: string) => {
    if (!activeConv) return;
    const convId = activeConv.id;
    try {
      const res = await fetch(`/api/conversations/${convId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.conversation) {
          setLocalConvOverrides((prev) => ({
            ...prev,
            [convId]: { ...(prev[convId] || {}), ...data.conversation },
          }));
        }
        onRefreshConversations();
        if ('retentionSeconds' in payload || 'disappearingMode' in payload) {
          fetchMessages(convId);
        }
        if (toastMessage) {
          showToast(toastMessage, 'success');
        }
      } else {
        showToast(data.error || 'Could not update chat settings.', 'error');
      }
    } catch {
      showToast('Network error updating chat settings.', 'error');
    }
  };

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newChatType !== 'community' && newChatParticipants.length === 0) {
      showToast('Please select at least one person to start a chat.', 'error');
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
          type: newChatType,
          name: newChatName || undefined,
          participantIds: newChatParticipants,
          retentionSeconds: newChatRetention,
          e2eeEnabled: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.conversation) {
        setNewChatOpen(false);
        setNewChatName('');
        setNewChatParticipants([]);
        await onRefreshConversations();
        onSelectConversation(data.conversation.id);
        showToast(newChatType === 'direct' ? 'Chat started!' : 'Group created!', 'success');
      } else {
        showToast(data.error || 'Could not start conversation.', 'error');
      }
    } catch {
      showToast('Network error starting conversation.', 'error');
    }
  };

  const handleJoinInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInviteCode.trim()) return;
    const res = await fetch('/api/conversations/join', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ inviteCode: joinInviteCode.trim() }),
    });
    const data = await res.json();
    if (res.ok && data.conversation) {
      setJoinInviteCode('');
      setNewChatOpen(false);
      onRefreshConversations();
      onSelectConversation(data.conversation.id);
    }
  };

  const handleBlockOtherUser = async (targetUserId: string) => {
    try {
      const res = await fetch(`/api/users/${targetUserId}/block`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDetailsOpen(false);
        onRefreshConversations();
        showToast(data.blocked ? 'User blocked.' : 'User unblocked.', 'info');
      } else {
        showToast(data.error || 'Could not update block status.', 'error');
      }
    } catch {
      showToast('Network error updating block status.', 'error');
    }
  };

  const handleReportOtherUser = async (targetUserId: string) => {
    try {
      const res = await fetch(`/api/users/${targetUserId}/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: 'Reported from chat details' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDetailsOpen(false);
        showToast(data.message || 'Report submitted.', 'success');
      } else {
        showToast(data.error || 'Could not submit report.', 'error');
      }
    } catch {
      showToast('Network error submitting report.', 'error');
    }
  };

  const visibleMessages = messages.filter((m) => {
    if (
      activeConv?.channels &&
      activeConv.channels.length > 1 &&
      m.channel &&
      m.channel !== selectedChannel
    ) {
      return false;
    }
    if (
      inChatSearch.trim() &&
      !(m.text || '').toLowerCase().includes(inChatSearch.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const pinnedMessages = messages.filter((m) =>
    (activeConv?.pinnedMessageIds || []).includes(m.id)
  );

  const otherDirectUser =
    activeConv?.type === 'direct'
      ? (activeConv.participantUsers || []).find((u: any) => u.id !== currentUser?.id)
      : null;

  return (
    <div className="h-full max-h-screen w-full flex bg-[#0D0A24] overflow-hidden text-white">
      {/* Left Sidebar: Conversations & Notes Tray */}
      <div className="w-80 sm:w-88 border-r border-white/10 flex flex-col bg-[#0D0A24] shrink-0">
        {/* Top Header: Username with dropdown + New message icon (Matches Image 4) */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity">
            <h2 className="text-base font-bold text-white tracking-tight">{currentUser?.username || 'Messages'}</h2>
            <ChevronDown className="w-4 h-4 text-[#B6B8C3]" />
          </div>
          <button
            onClick={() => setNewChatOpen(true)}
            className="p-2 rounded-xl hover:bg-white/10 text-white transition-colors"
            title="New Conversation"
          >
            <SquarePen className="w-5 h-5" />
          </button>
        </div>

        {/* Search Bar (Matches Image 4) */}
        <div className="px-4 pt-3 pb-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8E92B2] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search"
              value={leftSearchText}
              onChange={(e) => setLeftSearchText(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-2xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
            />
          </div>
        </div>

        {/* Top Notes Tray with Thought Bubbles (Matches Image 4) */}
        <div className="px-3 py-3 border-b border-white/10 overflow-x-auto scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-start gap-4 min-w-max pb-1">
            {/* User's Note */}
            <div
              onClick={() => setNoteModalOpen(true)}
              className="flex flex-col items-center gap-1.5 group cursor-pointer"
            >
              <div className="bg-[#1E1848] hover:bg-[#28205C] border border-white/20 text-[10px] font-medium text-[#BEC7FF] px-2.5 py-1 rounded-2xl shadow-lg max-w-[120px] text-center truncate relative transition-all group-hover:scale-105">
                {myNote ? (
                  <span className="truncate flex items-center gap-1 justify-center">
                    {myNote.songTitle && <Music className="w-2.5 h-2.5 text-brand-blue shrink-0 animate-pulse" />}
                    <span className="truncate">{myNote.songTitle ? `${myNote.songTitle} · ` : ''}{myNote.text || '...'}</span>
                  </span>
                ) : (
                  <span>Share a thought...</span>
                )}
                <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#1E1848] rotate-45 border-r border-b border-white/20" />
              </div>
              <div className="relative mt-0.5">
                <img
                  src={getSafeAvatar(currentUser?.avatar || currentUser?.avatarUrl)}
                  alt="You"
                  onError={onAvatarError}
                  className="w-14 h-14 rounded-full object-cover border-2 border-white/20 group-hover:scale-105 transition-transform"
                />
                <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-brand-blue text-brand-dark flex items-center justify-center border border-brand-dark text-xs font-bold shadow">
                  +
                </span>
              </div>
              <span className="text-[11px] text-[#B6B8C3] group-hover:text-white truncate max-w-[70px]">
                Your note
              </span>
            </div>

            {/* Friends Notes with Real Thought Bubbles & Songs */}
            {notesList.map((n) => {
              const bubbleText = n.songTitle
                ? `${n.songTitle} ${n.text ? `· ${n.text}` : ''}`
                : n.text || '';
              return (
                <div key={n.id} className="flex flex-col items-center gap-1.5 group cursor-pointer">
                  <div className="bg-[#1E1848] hover:bg-[#28205C] border border-white/20 text-[10px] font-medium text-white/90 px-2.5 py-1 rounded-2xl shadow-lg max-w-[125px] text-center truncate relative transition-all group-hover:scale-105">
                    {bubbleText}
                    <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#1E1848] rotate-45 border-r border-b border-white/20" />
                  </div>
                  <div className="mt-0.5">
                    <img
                      src={getSafeAvatar(n.author?.avatar)}
                      alt={n.author?.username}
                      onError={onAvatarError}
                      className="w-14 h-14 rounded-full object-cover border-2 border-white/20 group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <span className="text-[11px] text-white/80 group-hover:text-white truncate max-w-[75px]">
                    {n.author?.username || 'creator'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Messages Header Tab & Requests */}
        <div className="px-4 py-2.5 flex items-center justify-between text-xs font-semibold border-b border-white/5">
          <button
            type="button"
            onClick={() => setInboxTab('primary')}
            className={`font-bold transition-colors pb-1 border-b-2 ${inboxTab === 'primary' ? 'text-white border-brand-blue' : 'text-[#8E92B2] border-transparent hover:text-white'
              }`}
          >
            Messages
          </button>
          <button
            type="button"
            onClick={() => setInboxTab('requests')}
            className={`font-semibold transition-colors pb-1 border-b-2 flex items-center gap-1.5 ${inboxTab === 'requests' ? 'text-white border-brand-blue' : 'text-brand-blue border-transparent hover:text-white'
              }`}
          >
            <span>Requests</span>
            {allConversations.filter((c) => c.isRequest).length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-blue-500 text-white text-[10px] font-bold">
                {allConversations.filter((c) => c.isRequest).length}
              </span>
            )}
          </button>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/5 scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(() => {
            const list = allConversations
              .filter((c) => (inboxTab === 'requests' ? c.isRequest : !c.isRequest))
              .filter((c) =>
                leftSearchText.trim()
                  ? c.name.toLowerCase().includes(leftSearchText.toLowerCase())
                  : true
              );

            if (list.length === 0) {
              return (
                <div className="p-8 text-center space-y-2 text-xs text-[#8E92B2]">
                  {inboxTab === 'primary' ? (
                    <>
                      <p className="font-semibold text-white">No messages yet</p>
                      <p>Start a conversation to begin chatting.</p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-white">No message requests</p>
                      <p>When someone you don't follow messages you, their request appears here.</p>
                    </>
                  )}
                </div>
              );
            }

            return list.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              const otherUser = conv.type === 'direct' ? getOtherParticipant(conv) : null;
              const isOnline = otherUser?.presence === 'online';
              const presenceText = otherUser ? formatPresenceStatus(otherUser) : '';
              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    onSelectConversation(conv.id);
                    const targetUrl = `/direct/t/${conv.id}`;
                    if (window.location.pathname !== targetUrl) {
                      window.history.pushState(null, '', targetUrl);
                    }
                  }}
                  className={`group w-full p-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${isSelected ? 'bg-[#251E54]/90' : 'hover:bg-white/5'
                    }`}
                >
                  <div className="relative shrink-0">
                    <img
                      src={getSafeAvatar(otherUser?.avatar || otherUser?.avatarUrl || conv.avatar)}
                      alt={conv.name}
                      onError={onAvatarError}
                      className="w-12 h-12 rounded-full object-cover border border-white/15"
                    />
                    {isOnline && (
                      <span
                        title="Active now"
                        className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#120D2D]"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        {otherUser?.fullName || otherUser?.username || conv.name || 'Conversation'}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-xs text-[#B6B8C3] truncate mt-0.5">
                      {conv.lastMessage
                        ? `${conv.lastMessage.senderName}: ${conv.lastMessage.text}`
                        : presenceText || conv.description || 'Tap to start chatting'}
                    </div>
                  </div>

                  {conv.unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-pink-500 text-white text-[11px] font-bold">
                      {conv.unreadCount}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={(e) => handleDeleteConversation(conv.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-[#8E92B2] hover:text-rose-400 hover:bg-rose-500/10 transition-all shrink-0"
                    title="Delete chat"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* Right Main Chat Area + Optional Details Drawer */}
      {activeConv ? (
        <div className="flex-1 flex min-w-0 bg-transparent overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 bg-transparent">
          {/* Chat Header */}
          {(() => {
            const headerOther = activeConv.type === 'direct' ? getOtherParticipant(activeConv) : null;
            const headerOnline = headerOther?.presence === 'online';
            const headerPresence = headerOther ? formatPresenceStatus(headerOther) : '';
            const openHeaderProfile = () => {
              if (headerOther?.username && onNavigateUser) {
                onNavigateUser(headerOther.username);
              }
            };
            return (
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#16113A]/60">
            <div
              onClick={openHeaderProfile}
              className={`flex items-center gap-3 min-w-0 ${headerOther?.username ? 'cursor-pointer group' : ''}`}
              title={headerOther?.username ? `View @${headerOther.username}'s profile` : undefined}
            >
              <div className="relative shrink-0">
                <img
                  src={getSafeAvatar(headerOther?.avatar || headerOther?.avatarUrl || activeConv.avatar)}
                  alt={activeConv.name}
                  onError={onAvatarError}
                  className="w-10 h-10 rounded-full object-cover border border-white/15 group-hover:ring-2 group-hover:ring-brand-blue transition-all"
                />
                {headerOnline && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#16113A]" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white group-hover:text-brand-blue transition-colors truncate">
                  {headerOther?.fullName || headerOther?.username || activeConv.name || 'Conversation'}
                </h3>
                <div className="text-[11px] text-[#B6B8C3] flex items-center gap-1.5 truncate">
                  {headerOther ? (
                    <>
                      {headerOther.username && (
                        <span className="text-[#8E92B2]">@{headerOther.username}</span>
                      )}
                      {headerPresence && (
                        <span className={headerOnline ? 'text-emerald-400 font-semibold' : 'text-[#B6B8C3]'}>
                          • {headerPresence}
                        </span>
                      )}
                    </>
                  ) : (
                    <span>{(activeConv.participantUsers || []).length} member(s)</span>
                  )}
                  {typingUsers.length > 0 && (
                    <span className="text-brand-blue font-semibold ml-1">
                      • {typingUsers.join(', ')} typing...
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                disabled={!['direct', 'group'].includes(activeConv.type) || activeConv.isRequest || activeConv.requestPendingForSender}
                onClick={() => onStartCallFromChat(activeConv, 'voice')}
                className="p-2.5 rounded-full hover:bg-white/10 text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title={!['direct', 'group'].includes(activeConv.type) ? 'Calls are available in direct and group chats' : activeConv.isRequest || activeConv.requestPendingForSender ? "Calls unavailable until request is accepted" : "Voice Call"}
              >
                <Phone className="w-5 h-5" />
              </button>

              <button
                disabled={!['direct', 'group'].includes(activeConv.type) || activeConv.isRequest || activeConv.requestPendingForSender}
                onClick={() => onStartCallFromChat(activeConv, 'video')}
                className="p-2.5 rounded-full hover:bg-white/10 text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title={!['direct', 'group'].includes(activeConv.type) ? 'Calls are available in direct and group chats' : activeConv.isRequest || activeConv.requestPendingForSender ? "Calls unavailable until request is accepted" : "Video Call"}
              >
                <Video className="w-5 h-5" />
              </button>

              <button
                onClick={() => setDetailsOpen((prev) => !prev)}
                className={`p-2.5 rounded-full transition-colors ${
                  detailsOpen ? 'bg-white/15 text-brand-blue' : 'hover:bg-white/10 text-white'
                }`}
                title="Conversation Details"
                aria-expanded={detailsOpen}
              >
                <Info className="w-5 h-5" />
              </button>
            </div>
          </div>
            );
          })()}

          {/* Community Channels Bar */}
          {activeConv.channels && activeConv.channels.length > 1 && (
            <div className="px-5 py-2 bg-[#0F0B29] border-b border-white/10 flex items-center gap-2">
              {activeConv.channels.map((ch: string) => (
                <button
                  key={ch}
                  onClick={() => setSelectedChannel(ch)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1 ${selectedChannel === ch
                    ? 'bg-brand-blue text-brand-dark'
                    : 'text-[#B6B8C3] hover:bg-white/10'
                    }`}
                >
                  <Hash className="w-3 h-3" /> {ch}
                </button>
              ))}
            </div>
          )}

          {/* Pinned Messages Banner */}
          {pinnedMessages.length > 0 && (
            <div className="px-5 py-2 bg-brand-blue/15 border-b border-brand-blue/30 flex items-center justify-between text-xs text-white">
              <div className="flex items-center gap-2 truncate">
                <Pin className="w-3.5 h-3.5 text-brand-blue shrink-0" />
                <span className="font-semibold">Pinned:</span>
                <span className="truncate">
                  {pinnedMessages[pinnedMessages.length - 1].text}
                </span>
              </div>
              <span className="text-[10px] font-semibold text-brand-blue">
                {pinnedMessages.length} pinned
              </span>
            </div>
          )}

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {visibleMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-[#B6B8C3] space-y-2">
                <KeyRound className="w-8 h-8 text-brand-blue" />
                <div className="text-sm font-semibold text-white">
                  Start the Conversation
                </div>
                <p className="text-xs max-w-sm">
                  Send a message, photo, file, or sticker, or type <code>#task</code> to add a task to your team board.
                </p>
              </div>
            ) : (
              visibleMessages.map((msg) => {
                const isMine = msg.senderId === currentUser.id;
                const isPinned = (activeConv.pinnedMessageIds || []).includes(msg.id);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'
                      } group`}
                  >
                    <div className="flex items-end gap-2 max-w-[78%]">
                      {!isMine && (
                        <img
                          src={getSafeAvatar(msg.senderAvatar || currentUser?.avatar)}
                          alt=""
                          onError={onAvatarError}
                          className="w-7 h-7 rounded-full object-cover mb-1 shrink-0"
                        />
                      )}

                      <div
                        className={`rounded-2xl px-4 py-2.5 space-y-1.5 shadow-lg ${isMine
                          ? 'bg-gradient-to-r from-[#3F3796] to-[#5B52C7] text-white rounded-br-sm'
                          : 'bg-[#1F1947] border border-white/10 text-white rounded-bl-sm'
                          }`}
                      >
                        {!isMine && (
                          <div className="text-[11px] font-bold text-brand-blue">
                            {msg.senderName} (@{msg.senderUsername})
                          </div>
                        )}

                        {msg.forwardedFrom && (
                          <div className="text-[10px] opacity-75 italic flex items-center gap-1">
                            <Forward className="w-3 h-3" /> Forwarded from {msg.forwardedFrom}
                          </div>
                        )}

                        {msg.replyTo && (
                          <div className="text-xs p-2 rounded-lg border-l-2 bg-black/25 border-brand-blue text-white/90">
                            <div className="font-semibold text-[10px] text-brand-blue">
                              {msg.replyTo.senderName}
                            </div>
                            <div className="truncate">{msg.replyTo.text}</div>
                          </div>
                        )}

                        {(() => {
                          const sharedAtt = (msg.attachments || []).find(
                            (a: any) => ['post','clip','shared_post'].includes(a?.type)
                          );
                          const sharedCard =
                            msg.sharedPost ||
                            (sharedAtt?.type === 'shared_post' ? {...sharedAtt,...sharedAtt.sharedPost,type:sharedAtt.isReel?'clip':'post'}:sharedAtt) ||
                            ((msg.messageType === 'post' || msg.messageType === 'clip' || msg.type === 'post' || msg.type === 'clip') &&
                            msg.mediaUrl
                              ? {
                                  type: msg.messageType === 'clip' || msg.type === 'clip' ? 'clip' : 'post',
                                  url: msg.mediaUrl,
                                  postId: msg.postId,
                                  caption: msg.caption,
                                  authorUsername: msg.authorUsername,
                                  authorAvatar: msg.authorAvatar,
                                }
                              : null);

                          if (sharedCard) {
                            const isClip = sharedCard.type === 'clip' || /\.(mp4|webm|mov|ogg)$/i.test(sharedCard.url || '');
                            const targetPath = sharedCard.postId
                              ? isClip
                                ? `/chitclips/${sharedCard.postId}`
                                : `/p/${sharedCard.postId}`
                              : null;

                            return (
                              <div
                                onClick={() => {
                                  if (targetPath) {
                                    window.history.pushState(null, '', targetPath);
                                    window.dispatchEvent(new PopStateEvent('popstate'));
                                  }
                                }}
                                className="relative w-56 sm:w-[250px] rounded-3xl overflow-hidden bg-[#120E2D] border border-white/15 cursor-pointer group/card shadow-xl hover:border-brand-blue/50 transition-all"
                              >
                                <div className="absolute inset-x-0 top-0 z-10 px-4 py-4 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent text-white">
                                  <img
                                    src={getSafeAvatar(sharedCard.authorAvatar)}
                                    alt={sharedCard.authorUsername || 'creator'}
                                    onError={onAvatarError}
                                    className="w-6 h-6 rounded-full object-cover border border-white/20"
                                  />
                                  <span
                                    onClick={(e) => {
                                      if (sharedCard.authorUsername && onNavigateUser) {
                                        e.stopPropagation();
                                        onNavigateUser(sharedCard.authorUsername);
                                      }
                                    }}
                                    className="text-xs font-bold text-white truncate hover:underline"
                                  >
                                    @{sharedCard.authorUsername || 'member'}
                                  </span>
                                </div>

                                <div className={`relative w-full ${isClip ? 'aspect-[9/16]' : 'aspect-square'} bg-black overflow-hidden`}>
                                  {isClip && /\.(mp4|webm|mov|ogg)$/i.test(sharedCard.url || '') ? (
                                    <video
                                      src={sharedCard.url}
                                      muted
                                      playsInline
                                      preload="metadata"
                                      className="w-full h-full object-cover group-hover/card:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <img
                                      src={sharedCard.url || sharedCard.mediaUrl}
                                      alt={sharedCard.caption || 'Shared media'}
                                      className="w-full h-full object-cover group-hover/card:scale-105 transition-transform duration-300"
                                    />
                                  )}
                                  {isClip && (
                                    <div className="absolute bottom-2.5 left-2.5 px-2 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/20 flex items-center gap-1 text-[10px] font-semibold text-white">
                                      <Play className="w-3 h-3 fill-white" />
                                      <span>ChitClip</span>
                                    </div>
                                  )}
                                </div>

                                {!isClip && sharedCard.caption && (
                                  <div className="px-3 py-2 text-xs text-white/85 line-clamp-2">
                                    {sharedCard.caption}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          if (msg.messageType === 'sticker') {
                            return (
                              <img
                                src={msg.text}
                                alt="Sticker"
                                className="w-32 h-32 object-contain rounded-xl"
                              />
                            );
                          }

                          return <p className="text-sm leading-relaxed break-words">{msg.text}</p>;
                        })()}

                        {(msg.attachments || [])
                          .filter((att: any) => !['post','clip','shared_post'].includes(att?.type))
                          .map((att: any, idx: number) => (
                          <div
                            key={att.id || idx}
                            className="pt-1 border-t border-white/10 flex flex-col gap-1"
                          >
                            {att.mimeType?.startsWith('audio/') ? (
                              <audio controls preload="metadata" src={safeHref(att.url)} className="max-w-full" />
                            ) : att.category === 'image' || att.mimeType?.startsWith('image/') ? (
                              <img
                                src={att.url}
                                alt={att.originalName}
                                className="max-h-52 rounded-xl object-cover"
                              />
                            ) : (
                              <a
                                href={safeHref(att.url)}
                                download={att.originalName}
                                className="text-xs underline font-semibold text-brand-blue flex items-center gap-1"
                              >
                                <Paperclip className="w-3 h-3 shrink-0" />
                                <span>{att.originalName}</span>
                              </a>
                            )}
                          </div>
                        ))}

                        <div className="flex items-center justify-end gap-1.5 text-[10px] opacity-75 pt-0.5">
                          {msg.e2ee && <Lock className="w-2.5 h-2.5" />}
                          {msg.editedAt && <span>(edited)</span>}
                          {msg.expiresAt && <Clock className="w-2.5 h-2.5 text-amber-400" />}
                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isMine &&
                            (msg.status === 'read' ||
                            msg.deliveryState === 'read' ||
                            (msg.readBy && msg.readBy.length > 1) ? (
                              <span title="Read" className="flex text-brand-blue"><ReceiptEye size={14}/><ReceiptEye size={14}/></span>
                            ) : msg.status === 'delivered' || msg.deliveryState === 'delivered' ? (
                              <span title="Delivered"><ReceiptEye className="w-3.5 h-3.5 opacity-70" /></span>
                            ) : (
                              <span title="Sent"><span className="sr-only">Sent</span></span>
                            ))}
                        </div>
                      </div>
                    </div>

                    {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {Object.entries(msg.reactions).map(([emoji, uids]: any) => (
                          <button
                            key={emoji}
                            onClick={() => handleReaction(msg.id, emoji)}
                            className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs flex items-center gap-1"
                          >
                            <span>{emoji}</span>
                            <span className="text-[10px] font-semibold text-white">
                              {uids.length}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {!msg.deleted && (
                      <div className="hidden group-hover:flex items-center gap-1 mt-1 bg-[#1B1540] border border-white/15 rounded-full px-2.5 py-1 shadow-lg text-[#B6B8C3]">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            onClick={() => handleReaction(msg.id, em)}
                            className="hover:scale-125 transition-transform text-xs px-0.5"
                          >
                            {em}
                          </button>
                        ))}
                        <button
                          onClick={() => {
                            setComposerMode({ mode: 'reply', target: msg });
                          }}
                          className="p-1 hover:text-white"
                          title="Reply"
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => handleForwardMessage(msg)}
                          className="p-1 hover:text-white"
                          title="Forward"
                        >
                          <Forward className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() =>
                            handleUpdateConvSetting({ togglePinMessageId: msg.id })
                          }
                          className={`p-1 ${isPinned ? 'text-brand-blue' : 'hover:text-white'
                            }`}
                          title="Pin Message"
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => handleConvertToTask(msg.id)}
                          className="p-1 hover:text-brand-blue"
                          title="Convert to Task"
                        >
                          <CheckSquare className="w-3 h-3" />
                        </button>
                        {isMine && (
                          <>
                            <button
                              onClick={() => {
                                setComposerMode({ mode: 'edit', message: msg });
                                setMsgText(msg.text);
                              }}
                              className="p-1 hover:text-white"
                              title="Edit"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="p-1 hover:text-red-400"
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {composerMode.mode !== 'compose' && (
            <div className="px-5 py-2 bg-[#1A143D] border-t border-white/10 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-brand-blue">
                  {composerMode.mode === 'edit'
                    ? 'Editing Message: '
                    : `Replying to ${composerMode.target.senderName}: `}
                </span>
                <span className="text-white/80">
                  {(composerMode.mode === 'edit'
                    ? composerMode.message.text
                    : composerMode.target.text
                  ).slice(0, 70)}
                </span>
              </div>
              <button
                onClick={() => {
                  setComposerMode({ mode: 'compose' });
                  setMsgText('');
                }}
                className="text-[#B6B8C3] hover:text-white font-semibold"
              >
                Cancel
              </button>
            </div>
          )}

          {showStickerTray && (
            <div className="px-5 py-3 bg-[#1A143D] border-t border-white/10 flex items-center gap-4">
              {QUICK_STICKERS.map((url, idx) => (
                <img
                  key={idx}
                  src={url}
                  alt="Sticker"
                  onClick={() => handleSendMessage(undefined, 'sticker', [], url)}
                  className="w-16 h-16 rounded-xl object-cover cursor-pointer hover:scale-105 transition-transform border border-white/15"
                />
              ))}
            </div>
          )}

          {/* Message Composer or Request Action Bar */}
          {activeConv.isRequest ? (
            <div className="p-4 bg-[#140F35] border-t border-white/10 text-center space-y-3">
              <p className="text-xs text-[#8E92B2]">
                Do you want to let <strong className="text-white">@{otherDirectUser?.username || activeConv.name}</strong> send you messages? They won&apos;t know you&apos;ve seen this message until you accept.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={handlingRequest}
                  onClick={() => handleDeclineRequest(activeConv.id)}
                  className="px-5 py-2 rounded-xl bg-white/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 text-xs font-semibold transition-colors disabled:opacity-40"
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={handlingRequest}
                  onClick={() => handleAcceptRequest(activeConv.id)}
                  className="px-5 py-2 rounded-xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 shadow-md transition-transform hover:scale-105 disabled:opacity-40"
                >
                  Accept
                </button>
              </div>
            </div>
          ) : (
            <div className="border-t border-white/10 bg-[#16113A]/70">
              {textLocked && (
                <div className="px-4 py-2.5 bg-[#140F35] border-b border-white/10 text-center text-xs text-[#B6B8C3]">
                  You can&apos;t send more messages until they follow you back or accept your request.
                </div>
              )}
            <form
              onSubmit={(e) => handleSendMessage(e)}
              className="p-3.5 flex items-center gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                disabled={!!(activeConv.requestPendingForSender)}
                onChange={(e) => handleFileAttachment(e.target.files?.[0])}
              />

              {/* Emoji Smile */}
              <button
                type="button"
                disabled={!!(activeConv.requestPendingForSender)}
                onClick={() => setShowStickerTray(!showStickerTray)}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                title="Emoji & Stickers"
              >
                <Smile className="w-5 h-5" />
              </button>

              {/* Text Input */}
              <input
                type="text"
                disabled={!!(textLocked)}
                placeholder={
                  textLocked
                    ? 'Messaging disabled until request is accepted'
                    : 'Message...'
                }
                value={msgText}
                onChange={(e) => handleTypingInput(e.target.value)}
                className="flex-1 bg-white/5 border border-white/15 rounded-full px-4 py-2.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue disabled:opacity-45 disabled:cursor-not-allowed"
              />

              {/* Voice Mic Button */}
              <button
                type="button"
                disabled={!!(activeConv.requestPendingForSender)}
                onClick={toggleVoiceNote}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                title={recording ? 'Stop and send voice note' : 'Voice Note'}
              >
                {recording ? <span className="text-red-400">Stop &amp; send</span> : <Mic className="w-5 h-5" />}
              </button>

              {/* Gallery Photo Attachment */}
              <button
                type="button"
                disabled={!!(activeConv.requestPendingForSender)}
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                title="Attach Photo / Gallery"
              >
                <ImageIcon className="w-5 h-5" />
              </button>

              {/* Sticker / Heart quick action */}
              <button
                type="button"
                disabled={!!(activeConv.requestPendingForSender)}
                onClick={() => handleSendMessage(undefined, 'reaction', [], '❤️')}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-rose-400 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                title="Send Heart"
              >
                <Heart className="w-5 h-5 hover:fill-rose-400" />
              </button>

              {/* Send Button (when text exists) */}
              {msgText.trim().length > 0 && !textLocked && (
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 flex items-center gap-1.5 transition-all shadow-md animate-in fade-in duration-200"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              )}
            </form>
            </div>
          )}
        </div>

        {/* Collapsible Right-Side Details Drawer (Instagram DM Details style) */}
        {detailsOpen && (
          <aside className="w-72 sm:w-80 border-l border-white/10 bg-[#120D2D] flex flex-col shrink-0 overflow-y-auto">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Details</h3>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
                title="Close Details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-5 flex-1">
              {/* Mute messages toggle */}
              <div className="flex items-center justify-between py-1">
                <div className="flex items-center gap-2.5">
                  {(currentUser.mutedConversations || []).includes(activeConv.id) ? (
                    <VolumeX className="w-4 h-4 text-pink-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#B6B8C3]" />
                  )}
                  <span className="text-xs font-semibold text-white">Mute messages</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={(currentUser.mutedConversations || []).includes(activeConv.id)}
                  onClick={() => handleUpdateConvSetting({ toggleMute: true })}
                  className={`w-10 h-5 rounded-full transition-colors relative ${
                    (currentUser.mutedConversations || []).includes(activeConv.id)
                      ? 'bg-brand-blue'
                      : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow transition-transform absolute top-0.5 left-0.5 ${
                      (currentUser.mutedConversations || []).includes(activeConv.id)
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Disappearing messages / Keep Forever */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#8E92B2]">
                  Disappearing messages
                </label>
                <select
                  value={
                    activeConv.disappearingMode && activeConv.disappearingMode !== 'off'
                      ? activeConv.disappearingMode
                      : activeConv.retentionSeconds === 60
                      ? '1m'
                      : activeConv.retentionSeconds === 3600
                      ? '1h'
                      : activeConv.retentionSeconds === 86400
                      ? '24h'
                      : activeConv.retentionSeconds === 604800
                      ? '7d'
                      : 'off'
                  }
                  onChange={(e) => {
                    const mode = e.target.value;
                    const modeToSecs: Record<string, number> = {
                      off: 0,
                      '1m': 60,
                      '1h': 3600,
                      '24h': 86400,
                      '7d': 604800,
                      after_seen: 0,
                    };
                    const modeLabels: Record<string, string> = {
                      off: 'Keep Forever',
                      '1m': '1 minute',
                      '1h': '1 hour',
                      '24h': '24 hours',
                      '7d': '7 days',
                      after_seen: 'After Seen',
                    };
                    handleUpdateConvSetting(
                      { disappearingMode: mode, retentionSeconds: modeToSecs[mode] ?? 0 },
                      `Disappearing messages set to ${modeLabels[mode] || mode}.`
                    );
                  }}
                  className="w-full bg-[#18133E] border border-white/15 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-blue"
                >
                  <option value="off">Keep Forever</option>
                  <option value="1m">Expire: 1m</option>
                  <option value="1h">Expire: 1h</option>
                  <option value="24h">Expire: 24h</option>
                  <option value="7d">Expire: 7d</option>
                  <option value="after_seen">After Seen</option>
                </select>
              </div>

              {/* Search in chat */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#8E92B2]">
                  Search in chat
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8E92B2] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search messages..."
                    value={inChatSearch}
                    onChange={(e) => setInChatSearch(e.target.value)}
                    className="w-full bg-white/5 border border-white/15 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                  />
                </div>
              </div>

              {/* Members */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#8E92B2]">
                  Members
                </h4>
                <div className="space-y-2">
                  {(activeConv.participantUsers && activeConv.participantUsers.length > 0
                    ? activeConv.participantUsers
                    : otherDirectUser
                    ? [otherDirectUser]
                    : []
                  ).map((member: any) => (
                    <div
                      key={member.id || member.username}
                      onClick={() => member.username && onNavigateUser?.(member.username)}
                      className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-white/5 cursor-pointer transition-colors"
                    >
                      <img
                        src={getSafeAvatar(member.avatar || member.avatarUrl)}
                        alt={member.username}
                        onError={onAvatarError}
                        className="w-9 h-9 rounded-full object-cover border border-white/15"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {member.fullName || member.username}
                        </div>
                        <div className="text-[11px] text-[#8E92B2] truncate">
                          @{member.username}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Danger Actions */}
            <div className="p-4 border-t border-white/10 space-y-1">
              {otherDirectUser && (
                <>
                  <button
                    type="button"
                    onClick={() => handleReportOtherUser(otherDirectUser.id)}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-amber-400 hover:bg-amber-500/10 flex items-center gap-2.5 transition-colors"
                  >
                    <Flag className="w-4 h-4" />
                    <span>Report</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlockOtherUser(otherDirectUser.id)}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5 transition-colors"
                  >
                    <Ban className="w-4 h-4" />
                    <span>Block</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  handleDeleteConversation(activeConv.id);
                }}
                className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete chat</span>
              </button>
            </div>
          </aside>
        )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-transparent select-none animate-in fade-in duration-300">
          <div className="w-24 h-24 rounded-full border-2 border-white/20 flex items-center justify-center mb-4 bg-white/[0.02] shadow-inner">
            <Send className="w-10 h-10 text-white stroke-[1.5] -translate-y-0.5 translate-x-0.5" />
          </div>
          <h2 className="text-xl font-bold text-white mb-1.5 tracking-tight">Your messages</h2>
          <p className="text-xs text-[#8E92B2] max-w-sm mb-6 leading-relaxed">
            Send private photos and messages to a friend or group.
          </p>
          <button
            onClick={() => setNewChatOpen(true)}
            className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 shadow-lg transition-transform hover:scale-105"
          >
            Send message
          </button>
        </div>
      )}

      {/* Modal: Create Direct / Group / Community / Secret Chat */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#161238] border border-white/15 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold">
                New Conversation or Community
              </h3>
              <button
                onClick={() => setNewChatOpen(false)}
                className="text-[#B6B8C3] hover:text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleCreateConversation} className="space-y-4">
              <div className="grid grid-cols-4 gap-1.5 text-xs">
                {(['direct', 'group', 'community', 'secret'] as const).map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => setNewChatType(t)}
                    className={`py-2 rounded-xl font-semibold capitalize border ${newChatType === t
                      ? 'bg-brand-blue text-brand-dark border-brand-blue'
                      : 'bg-white/5 text-[#B6B8C3] border-white/10'
                      }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {newChatType !== 'direct' && (
                <input
                  type="text"
                  required
                  placeholder="Group / Community Name"
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  className="w-full bg-[#0F0C29] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-[#8E92B2]"
                />
              )}

              <div>
                <label className="block text-xs font-semibold text-[#B6B8C3] mb-1.5">
                  Select Members
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {(() => {
                    const followingSet = new Set((currentUser.following || []).map(String));
                    const followedUsers = users.filter(
                      (u) => String(u.id) !== String(currentUser.id) && followingSet.has(String(u.id))
                    );
                    if (followedUsers.length === 0) {
                      return (
                        <p className="text-xs text-[#8E92B2] py-2">
                          Follow people first to start a chat or group with them.
                        </p>
                      );
                    }
                    return followedUsers.map((u) => {
                      const sel = newChatParticipants.includes(u.id);
                      return (
                        <button
                          type="button"
                          key={u.id}
                          onClick={() =>
                            setNewChatParticipants((prev) =>
                              sel ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                            )
                          }
                          className={`px-3 py-1 rounded-full text-xs border flex items-center gap-1.5 ${sel
                            ? 'bg-brand-blue text-brand-dark border-brand-blue font-semibold'
                            : 'bg-white/5 text-white border-white/15'
                            }`}
                        >
                          <img src={getSafeAvatar(u.avatar || u.avatarUrl)} onError={onAvatarError} alt="" className="w-4 h-4 rounded-full" />
                          <span>{u.username}</span>
                        </button>
                      );
                    });
                  })()}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
              >
                Start Chat
              </button>
            </form>

            <form onSubmit={handleJoinInvite} className="pt-4 border-t border-white/10 flex gap-2">
              <input
                type="text"
                placeholder="Or enter Invite Code (e.g. CHITCHAT-GLOBAL)"
                value={joinInviteCode}
                onChange={(e) => setJoinInviteCode(e.target.value)}
                className="flex-1 bg-[#0F0C29] border border-white/15 rounded-2xl px-3.5 py-2 text-xs text-white placeholder:text-[#8E92B2]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold"
              >
                Join
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Create / Edit Note Modal (With music/songs & live 24h thought bubble) */}
      {noteModalOpen && (
        <CreateNoteModal
          token={token}
          currentUser={currentUser}
          isOpen={noteModalOpen}
          onClose={() => setNoteModalOpen(false)}
          initialNote={myNote}
          onNoteSaved={(savedNote) => {
            setMyNote(savedNote);
            fetchNotes();
          }}
        />
      )}
    </div>
  );
};
