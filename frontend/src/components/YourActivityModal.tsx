import React, { useState, useEffect } from 'react';
import {
  X,
  Heart,
  MessageSquare,
  Grid,
  History,
  Trash2,
  Archive,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import { showToast } from '../lib/toast';

interface YourActivityModalProps {
  token: string;
  currentUser: any;
  isOpen: boolean;
  onClose: () => void;
  onOpenPost?: (post: any) => void;
}

type ActivityTab = 'likes' | 'comments' | 'posts' | 'history';

export const YourActivityModal: React.FC<YourActivityModalProps> = ({
  token,
  currentUser,
  isOpen,
  onClose,
  onOpenPost,
}) => {
  const [activeTab, setActiveTab] = useState<ActivityTab>('likes');
  const [loading, setLoading] = useState(false);

  // Data states
  const [likedPosts, setLikedPosts] = useState<any[]>([]);
  const [userComments, setUserComments] = useState<any[]>([]);
  const [userPosts, setUserPosts] = useState<any[]>([]);
  const [auditHistory, setAuditHistory] = useState<any[]>([]);

  // Selection states
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    fetchActivityData();
    setSelectedIds([]);
    setSelectMode(false);
  }, [isOpen, activeTab]);

  const fetchActivityData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'likes' || activeTab === 'comments') {
        const res = await fetch('/api/users/activity/interactions', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok) {
          setLikedPosts(data.likes || []);
          setUserComments(data.comments || []);
        }
      } else if (activeTab === 'posts') {
        const res = await fetch(`/api/users/profile?username=${currentUser.username}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.posts) {
          setUserPosts(data.posts || []);
        }
      } else if (activeTab === 'history') {
        const res = await fetch('/api/users/activity/history', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok) {
          setAuditHistory(data.history || []);
        }
      }
    } catch {
      showToast('Failed to load activity details', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBatchUnlike = async () => {
    if (selectedIds.length === 0) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/users/activity/unlike-batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ postIds: selectedIds }),
      });
      if (res.ok) {
        showToast(`Unliked ${selectedIds.length} post(s)`, 'success');
        setLikedPosts((prev) => prev.filter((p) => !selectedIds.includes(p.id)));
        setSelectedIds([]);
        setSelectMode(false);
      }
    } catch {
      showToast('Failed to unlike posts', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleBatchDeleteComments = async () => {
    if (selectedIds.length === 0) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/users/activity/delete-comments-batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ commentIds: selectedIds }),
      });
      if (res.ok) {
        showToast(`Deleted ${selectedIds.length} comment(s)`, 'success');
        setUserComments((prev) => prev.filter((c) => !selectedIds.includes(c.id)));
        setSelectedIds([]);
        setSelectMode(false);
      }
    } catch {
      showToast('Failed to delete comments', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleArchivePost = async (postId: string) => {
    try {
      const res = await fetch(`/api/social/posts/${postId}/archive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'archive' }),
      });
      if (res.ok) {
        showToast('Post moved to Archive', 'info');
        setUserPosts((prev) => prev.filter((p) => p.id !== postId));
      }
    } catch {
      showToast('Failed to archive post', 'error');
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 select-none animate-in fade-in duration-200">
      <div className="relative z-10 w-full max-w-4xl bg-[#120D2F] border border-white/15 rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.9)] flex flex-col md:flex-row min-h-[600px] max-h-[85vh] text-white">
        {/* Left Navigation Menu (Matches Instagram Layout) */}
        <div className="w-full md:w-64 border-r border-white/10 bg-[#0C0824]/90 p-5 flex flex-col justify-between shrink-0">
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white">Your Activity</h2>
              <p className="text-[11px] text-[#8E92B2] mt-0.5 leading-relaxed">
                One place to review and manage all your ChitChat activity.
              </p>
            </div>

            {/* Section 1: Interactions */}
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E92B2] px-2">
                Interactions
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('likes');
                  setSelectMode(false);
                }}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${
                  activeTab === 'likes'
                    ? 'bg-white/10 text-white border border-white/10'
                    : 'text-[#B6B8C3] hover:bg-white/5 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Heart className={`w-4 h-4 ${activeTab === 'likes' ? 'text-rose-400 fill-rose-400' : 'text-white'}`} />
                  <span>Likes</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('comments');
                  setSelectMode(false);
                }}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${
                  activeTab === 'comments'
                    ? 'bg-white/10 text-white border border-white/10'
                    : 'text-[#B6B8C3] hover:bg-white/5 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-blue-400" />
                  <span>Comments</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              </button>
            </div>

            {/* Section 2: Photos and Videos */}
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E92B2] px-2">
                Photos & Videos
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('posts');
                  setSelectMode(false);
                }}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${
                  activeTab === 'posts'
                    ? 'bg-white/10 text-white border border-white/10'
                    : 'text-[#B6B8C3] hover:bg-white/5 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Grid className="w-4 h-4 text-purple-400" />
                  <span>Posts</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              </button>
            </div>

            {/* Section 3: Account History */}
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E92B2] px-2">
                Account History
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('history');
                  setSelectMode(false);
                }}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between text-xs font-semibold transition-colors ${
                  activeTab === 'history'
                    ? 'bg-white/10 text-white border border-white/10'
                    : 'text-[#B6B8C3] hover:bg-white/5 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <History className="w-4 h-4 text-emerald-400" />
                  <span>History & Security</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 opacity-50" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Content Panel */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#120D2F]">
          {/* Top Panel Bar */}
          <div className="h-14 px-6 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#17113E]">
            <h3 className="text-sm font-bold text-white capitalize">
              {activeTab === 'likes' && `Likes (${likedPosts.length})`}
              {activeTab === 'comments' && `Comments (${userComments.length})`}
              {activeTab === 'posts' && `Posts (${userPosts.length})`}
              {activeTab === 'history' && 'Account History'}
            </h3>

            <div className="flex items-center gap-3">
              {(activeTab === 'likes' || activeTab === 'comments') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(!selectMode);
                    setSelectedIds([]);
                  }}
                  className="text-xs font-semibold text-brand-blue hover:text-white transition-colors"
                >
                  {selectMode ? 'Cancel' : 'Select'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Action Header when in select mode */}
          {selectMode && (
            <div className="px-6 py-2.5 bg-brand-blue/15 border-b border-brand-blue/30 flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                {selectedIds.length} item(s) selected
              </span>
              <div className="flex gap-2">
                {activeTab === 'likes' && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0 || actionLoading}
                    onClick={handleBatchUnlike}
                    className="px-4 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs disabled:opacity-40 transition-colors"
                  >
                    Unlike ({selectedIds.length})
                  </button>
                )}
                {activeTab === 'comments' && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0 || actionLoading}
                    onClick={handleBatchDeleteComments}
                    className="px-4 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs disabled:opacity-40 transition-colors"
                  >
                    Delete ({selectedIds.length})
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Content Body */}
          <div className="flex-1 p-6 overflow-y-auto">
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#8E92B2]">
                <div className="w-6 h-6 rounded-full border-2 border-brand-blue/30 border-t-brand-blue animate-spin" />
                <span>Loading activity...</span>
              </div>
            ) : (
              <>
                {/* 1. LIKES VIEW */}
                {activeTab === 'likes' && (
                  likedPosts.length === 0 ? (
                    <div className="py-20 text-center space-y-2 text-xs text-[#8E92B2]">
                      <Heart className="w-10 h-10 text-white/20 mx-auto" />
                      <p className="font-semibold text-white">No liked posts</p>
                      <p>When you like photos or videos, they will appear here.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                      {likedPosts.map((post) => {
                        const isSelected = selectedIds.includes(post.id);
                        return (
                          <div
                            key={post.id}
                            onClick={() => {
                              if (selectMode) {
                                toggleSelect(post.id);
                              } else if (onOpenPost) {
                                onOpenPost(post);
                              }
                            }}
                            className={`group relative aspect-square rounded-2xl overflow-hidden bg-black/40 border transition-all cursor-pointer ${
                              isSelected ? 'border-brand-blue ring-2 ring-brand-blue' : 'border-white/10 hover:border-white/30'
                            }`}
                          >
                            <img
                              src={post.media_url || post.mediaUrl || post.thumbnail_url || post.thumbnailUrl || '/default_avatar.svg'}
                              alt=""
                              onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default_avatar.svg'; }}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            {selectMode && (
                              <div className="absolute top-2 right-2 z-10">
                                {isSelected ? (
                                  <CheckCircle2 className="w-5 h-5 text-brand-blue fill-white" />
                                ) : (
                                  <div className="w-5 h-5 rounded-full border-2 border-white/70 bg-black/40" />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {/* 2. COMMENTS VIEW */}
                {activeTab === 'comments' && (
                  userComments.length === 0 ? (
                    <div className="py-20 text-center space-y-2 text-xs text-[#8E92B2]">
                      <MessageSquare className="w-10 h-10 text-white/20 mx-auto" />
                      <p className="font-semibold text-white">No comments yet</p>
                      <p>Comments you post on ChitChat will be listed here.</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {userComments.map((comment) => {
                        const isSelected = selectedIds.includes(comment.id);
                        return (
                          <div
                            key={comment.id}
                            onClick={() => {
                              if (selectMode) toggleSelect(comment.id);
                            }}
                            className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between cursor-pointer ${
                              isSelected
                                ? 'bg-brand-blue/15 border-brand-blue/50'
                                : 'bg-white/5 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <div className="space-y-1 min-w-0 flex-1 pr-4">
                              <p className="text-xs font-medium text-white break-words">
                                &ldquo;{comment.text}&rdquo;
                              </p>
                              <div className="text-[10px] text-[#8E92B2]">
                                {new Date(comment.createdAt).toLocaleDateString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                                {comment.postCaption && ` • On: ${comment.postCaption.slice(0, 30)}...`}
                              </div>
                            </div>

                            {selectMode ? (
                              isSelected ? (
                                <CheckCircle2 className="w-5 h-5 text-brand-blue fill-white shrink-0" />
                              ) : (
                                <div className="w-5 h-5 rounded-full border-2 border-white/70 bg-black/40 shrink-0" />
                              )
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {/* 3. POSTS VIEW */}
                {activeTab === 'posts' && (
                  userPosts.length === 0 ? (
                    <div className="py-20 text-center space-y-2 text-xs text-[#8E92B2]">
                      <Grid className="w-10 h-10 text-white/20 mx-auto" />
                      <p className="font-semibold text-white">No posts shared yet</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                      {userPosts.map((post) => (
                        <div
                          key={post.id}
                          className="group relative aspect-square rounded-2xl overflow-hidden bg-black/40 border border-white/10 hover:border-white/30 transition-all cursor-pointer"
                        >
                          <img
                            src={post.media_url || post.mediaUrl || post.thumbnail_url || '/default_avatar.svg'}
                            alt=""
                            onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default_avatar.svg'; }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleArchivePost(post.id);
                              }}
                              className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors"
                              title="Archive Post"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* 4. HISTORY VIEW */}
                {activeTab === 'history' && (
                  auditHistory.length === 0 ? (
                    <div className="py-20 text-center space-y-2 text-xs text-[#8E92B2]">
                      <History className="w-10 h-10 text-white/20 mx-auto" />
                      <p className="font-semibold text-white">No history records</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {auditHistory.map((item) => (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-bold text-white capitalize">
                              {item.eventType.replace(/_/g, ' ').toLowerCase()}
                            </div>
                            <div className="text-[10px] text-[#8E92B2] mt-0.5">
                              IP: {item.ip || '127.0.0.1'} • {item.userAgent || 'Web browser'}
                            </div>
                          </div>
                          <span className="text-[10px] text-[#8E92B2]">
                            {new Date(item.timestamp).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

