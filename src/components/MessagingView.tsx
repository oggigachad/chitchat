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
  CheckCheck,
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
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import { CreateNoteModal } from './CreateNoteModal';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';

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

const QUICK_EMOJIS = ['Like', 'Love', 'Cheer', 'Fire'];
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
  const [replyTo, setReplyTo] = useState<any | null>(null);
  const [editingMsg, setEditingMsg] = useState<any | null>(null);
  const [showStickerTray, setShowStickerTray] = useState(false);
  const [inChatSearch, setInChatSearch] = useState('');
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
    } catch { }
  };

  useEffect(() => {
    fetchNotes();
  }, [token]);

  const allConversations = conversations || [];

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const activeConv =
    (allConversations.find((c) => c.id === activeConversationId) || allConversations[0] || null);

  useEffect(() => {
    if (!activeConversationId && allConversations.length > 0) {
      onSelectConversation(allConversations[0].id);
    }
  }, [allConversations, activeConversationId]);

  const fetchMessages = async (convId: string) => {
    const res = await fetch(`/api/conversations/${convId}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setMessages(data.messages || []);
    }
  };

  useEffect(() => {
    if (!activeConv) return;
    const cid = activeConv.id;
    setTypingUsers([]);
    setReplyTo(null);
    setEditingMsg(null);
    setMsgText('');
    fetchMessages(cid);
    socket?.emit('conversation:join', { conversationId: cid });
    return () => {
      socket?.emit('typing:stop', {
        conversationId: cid,
        userId: currentUser.id,
        username: currentUser.username,
      });
    };
  }, [activeConv?.id, token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (!socket || !activeConv) return;

    const handleNewMessage = (msg: any) => {
      if (msg.conversationId === activeConv.id) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
      }
      onRefreshConversations();
    };

    const handleUpdatedMessage = (msg: any) => {
      if (msg.conversationId === activeConv.id) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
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

    const handleRead = ({ conversationId, userId }: any) => {
      if (conversationId === activeConv.id) {
        setMessages((prev) =>
          prev.map((m) => ({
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

    if (editingMsg) {
      await fetch(`/api/messages/${editingMsg.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: textToSend }),
      });
      setEditingMsg(null);
      setMsgText('');
      return;
    }

    await fetch(`/api/conversations/${activeConv.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: textToSend,
        messageType: overrideType,
        attachments,
        replyToId: replyTo?.id || null,
        channel: selectedChannel,
      }),
    });

    setMsgText('');
    setReplyTo(null);
    setShowStickerTray(false);
    socket?.emit('typing:stop', {
      conversationId: activeConv.id,
      userId: currentUser.id,
      username: currentUser.username,
    });
  };

  const handleFileAttachment = async (file: File | undefined) => {
    if (!file || !activeConv) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('conversationId', activeConv.id);

    const res = await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const data = await res.json();
    if (res.ok && data.file) {
      await handleSendMessage(
        undefined,
        'file',
        [data.file],
        `Shared file: ${data.file.originalName}`
      );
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

  const handleUpdateConvSetting = async (payload: any) => {
    if (!activeConv) return;
    await fetch(`/api/conversations/${activeConv.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    onRefreshConversations();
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
    await fetch(`/api/users/${targetUserId}/block`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    showToast('User block status updated.', 'info');
  };

  const handleReportOtherUser = async (targetUserId: string) => {
    await fetch(`/api/users/${targetUserId}/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason: 'Reported from chat header' }),
    });
    showToast('Report submitted.', 'success');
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
    <div className="h-screen w-full flex bg-[#0D0A24] overflow-hidden text-white">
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

      {/* Right Main Chat Area */}
      {activeConv ? (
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
          <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#16113A]/60">
            <div
              onClick={openHeaderProfile}
              className={`flex items-center gap-3 ${headerOther?.username ? 'cursor-pointer group' : ''}`}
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
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white group-hover:text-brand-blue transition-colors">
                    {headerOther?.fullName || headerOther?.username || activeConv.name || 'Conversation'}
                  </h3>
                  {activeConv.e2eeEnabled && (
                    <span
                      title="Encrypted in transit (TLS 1.3) & protected at rest"
                      className="px-2.5 py-0.5 rounded-full bg-brand-blue/15 text-brand-blue border border-brand-blue/30 text-[10px] font-semibold flex items-center gap-1"
                    >
                      <Shield className="w-3 h-3" /> TLS 1.3 &amp; AES-256 Protected
                    </span>
                  )}
                  {activeConv.type !== 'direct' && activeConv.inviteCode && (
                    <span className="px-2 py-0.5 rounded bg-white/10 text-[#B6B8C3] text-[10px] font-mono">
                      Code: {activeConv.inviteCode}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#B6B8C3] flex items-center gap-1.5">
                  {headerOther ? (
                    <span className={headerOnline ? 'text-emerald-400 font-semibold' : 'text-[#B6B8C3]'}>
                      {headerPresence}
                    </span>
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

            <div className="flex items-center gap-2">
              <div className="relative hidden md:block">
                <Search className="w-3.5 h-3.5 text-[#B6B8C3] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search chat..."
                  value={inChatSearch}
                  onChange={(e) => setInChatSearch(e.target.value)}
                  className="bg-white/5 border border-white/15 rounded-full pl-8 pr-3 py-1 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue w-36"
                />
              </div>

              <select
                value={activeConv.retentionSeconds || 0}
                onChange={(e) =>
                  handleUpdateConvSetting({ retentionSeconds: Number(e.target.value) })
                }
                className="bg-[#18133E] border border-white/15 rounded-full px-2.5 py-1 text-xs text-white"
                title="Disappearing Message Timer"
              >
                <option value={0}>Keep Forever</option>
                <option value={60}>Expire: 1m</option>
                <option value={3600}>Expire: 1h</option>
                <option value={86400}>Expire: 24h</option>
              </select>

              <button
                onClick={() => handleUpdateConvSetting({ toggleMute: true })}
                className="p-2 rounded-full hover:bg-white/10 text-[#B6B8C3]"
                title="Mute / Unmute Notifications"
              >
                {(currentUser.mutedConversations || []).includes(activeConv.id) ? (
                  <VolumeX className="w-4 h-4 text-pink-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>

              <button
                disabled={activeConv.isRequest || activeConv.requestPendingForSender}
                onClick={() => onStartCallFromChat(activeConv, 'voice')}
                className="p-2 rounded-full hover:bg-white/10 text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title={activeConv.isRequest || activeConv.requestPendingForSender ? "Calls unavailable until request is accepted" : "Start Voice Call"}
              >
                <Phone className="w-4 h-4" />
              </button>

              <button
                disabled={activeConv.isRequest || activeConv.requestPendingForSender}
                onClick={() => onStartCallFromChat(activeConv, 'video')}
                className="p-2 rounded-full hover:bg-white/10 text-brand-blue disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title={activeConv.isRequest || activeConv.requestPendingForSender ? "Calls unavailable until request is accepted" : "Start Video Call"}
              >
                <Video className="w-4 h-4" />
              </button>

              <button
                onClick={() => handleDeleteConversation(activeConv.id)}
                className="p-2 rounded-full hover:bg-rose-500/20 text-[#B6B8C3] hover:text-rose-400 transition-colors"
                title="Delete Chat"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <button
                onClick={() => showToast(`Details for ${activeConv.name}: Encrypted channel, active encryption keys.`, 'info')}
                className="p-2 rounded-full hover:bg-white/10 text-white transition-colors"
                title="Conversation Info"
              >
                <Info className="w-4 h-4" />
              </button>

              {otherDirectUser && (
                <>
                  <button
                    onClick={() => handleBlockOtherUser(otherDirectUser.id)}
                    className="p-2 rounded-full hover:bg-red-500/20 text-[#B6B8C3] hover:text-red-400"
                    title="Block User"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleReportOtherUser(otherDirectUser.id)}
                    className="p-2 rounded-full hover:bg-amber-500/20 text-[#B6B8C3] hover:text-amber-400"
                    title="Report User"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </>
              )}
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

                        {msg.messageType === 'sticker' ? (
                          <img
                            src={msg.text}
                            alt="Sticker"
                            className="w-32 h-32 object-contain rounded-xl"
                          />
                        ) : (
                          <p className="text-sm leading-relaxed break-words">{msg.text}</p>
                        )}

                        {(msg.attachments || []).map((att: any) => (
                          <div
                            key={att.id}
                            className="pt-1 border-t border-white/10 flex flex-col gap-1"
                          >
                            {att.category === 'image' ? (
                              <img
                                src={att.url}
                                alt={att.originalName}
                                className="max-h-52 rounded-xl object-cover"
                              />
                            ) : (
                              <a
                                href={att.url}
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
                              <CheckCheck className="w-3.5 h-3.5 text-brand-blue" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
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
                            setEditingMsg(null);
                            setReplyTo(msg);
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
                                setReplyTo(null);
                                setEditingMsg(msg);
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

          {(replyTo || editingMsg) && (
            <div className="px-5 py-2 bg-[#1A143D] border-t border-white/10 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-brand-blue">
                  {editingMsg ? 'Editing Message: ' : `Replying to ${replyTo.senderName}: `}
                </span>
                <span className="text-white/80">
                  {(editingMsg || replyTo).text.slice(0, 70)}
                </span>
              </div>
              <button
                onClick={() => {
                  setReplyTo(null);
                  setEditingMsg(null);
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
          ) : activeConv.requestPendingForSender ? (
            <div className="p-4 bg-[#140F35] border-t border-white/10 text-center text-xs text-[#8E92B2]">
              Message request sent. You can send more messages once they accept your request.
            </div>
          ) : (
            <form
              onSubmit={(e) => handleSendMessage(e)}
              className="p-3.5 border-t border-white/10 flex items-center gap-2 bg-[#16113A]/70"
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => handleFileAttachment(e.target.files?.[0])}
              />

              {/* Emoji Smile */}
              <button
                type="button"
                onClick={() => setShowStickerTray(!showStickerTray)}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors"
                title="Emoji & Stickers"
              >
                <Smile className="w-5 h-5" />
              </button>

              {/* Text Input */}
              <input
                type="text"
                placeholder="Message..."
                value={msgText}
                onChange={(e) => handleTypingInput(e.target.value)}
                className="flex-1 bg-white/5 border border-white/15 rounded-full px-4 py-2.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
              />

              {/* Voice Mic Button */}
              <button
                type="button"
                onClick={() => {
                  showToast('Voice recording started... Speak now.', 'info');
                }}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors"
                title="Voice Note"
              >
                <Mic className="w-5 h-5" />
              </button>

              {/* Gallery Photo Attachment */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-white transition-colors"
                title="Attach Photo / Gallery"
              >
                <ImageIcon className="w-5 h-5" />
              </button>

              {/* Sticker / Heart quick action */}
              <button
                type="button"
                onClick={() => handleSendMessage(undefined, 'reaction', [], '❤️')}
                className="p-2 rounded-full hover:bg-white/10 text-white/80 hover:text-rose-400 transition-colors"
                title="Send Heart"
              >
                <Heart className="w-5 h-5 hover:fill-rose-400" />
              </button>

              {/* Send Button (when text exists) */}
              {msgText.trim().length > 0 && (
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 flex items-center gap-1.5 transition-all shadow-md animate-in fade-in duration-200"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              )}
            </form>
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
