import React, { useState, useEffect } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { EmojiGifPicker, isImageOrGifUrl } from './EmojiGifPicker';
import {
  X,
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  MoreHorizontal,
  Smile,
  CheckCircle2,
  Share2,
  Check,
} from 'lucide-react';

interface PostDetailModalProps {
  postId: string;
  token: string;
  currentUser: any;
  onClose: () => void;
  onNavigateUser?: (username: string) => void;
  onOpenDirectMessage?: (user: any) => void;
}

export const PostDetailModal: React.FC<PostDetailModalProps> = ({
  postId,
  token,
  currentUser,
  onClose,
  onNavigateUser,
  onOpenDirectMessage,
}) => {
  const [post, setPost] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLiked, setIsLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [comments, setComments] = useState<any[]>([]);
  const [replyTarget, setReplyTarget] = useState<{ id: string; username: string } | null>(null);
  const [commentEmojiOpen, setCommentEmojiOpen] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    const fetchPost = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/social/posts/${postId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.post) {
          setPost(data.post);
          setIsLiked((data.post.likes || []).includes(currentUser.id));
          setLikesCount((data.post.likes || []).length);
          setIsBookmarked((data.post.bookmarks || []).includes(currentUser.id));
          setComments(data.post.comments || []);
        }
      } catch (err) {
        console.error('Error fetching post:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchPost();
  }, [postId, token, currentUser.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleToggleLike = async () => {
    const nextState = !isLiked;
    setIsLiked(nextState);
    setLikesCount((prev) => prev + (nextState ? 1 : -1));

    try {
      await fetch(`/api/social/posts/${postId}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.error('[PostDetailModal] Failed to toggle like:', err);
    }
  };

  const handleToggleBookmark = async () => {
    setIsBookmarked((prev) => !prev);
    try {
      await fetch(`/api/social/posts/${postId}/bookmark`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.error('[PostDetailModal] Failed to toggle bookmark:', err);
    }
  };

  const submitCommentText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || submittingComment) return;

    setSubmittingComment(true);
    try {
      const res = await fetch(`/api/social/posts/${postId}/comment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: trimmed,
          parentId: replyTarget?.id || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.comment) {
        setComments((prev) =>
          prev.some((c) => c.id === data.comment.id) ? prev : [...prev, data.comment]
        );
        setCommentText('');
        setReplyTarget(null);
      }
    } catch (err) {
      console.error('Error adding comment:', err);
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCommentText(commentText);
  };

  const handleToggleCommentLike = async (commentId: string) => {
    try {
      const res = await fetch(`/api/social/comments/${commentId}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.likes)) {
        setComments((prev) =>
          prev.map((c) => (c.id === commentId ? { ...c, likes: data.likes } : c))
        );
      }
    } catch (err) {
      console.error('Error liking comment:', err);
    }
  };

  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareUsers, setShareUsers] = useState<any[]>([]);
  const [shareQuery, setShareQuery] = useState('');
  const [selectedShareIds, setSelectedShareIds] = useState<string[]>([]);
  const [shareNote, setShareNote] = useState('');
  const [sendingShare, setSendingShare] = useState(false);

  const openShareModal = async () => {
    setShareModalOpen(true);
    setShareQuery('');
    setSelectedShareIds([]);
    setShareNote('');
    if (shareUsers.length === 0) {
      try {
        const res = await fetch('/api/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.users)) {
          setShareUsers(data.users);
        }
      } catch (err) {
        console.error('Failed to load users for share:', err);
      }
    }
  };

  const toggleShareRecipient = (uid: string) => {
    setSelectedShareIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSendShareToSelected = async () => {
    if (!post || selectedShareIds.length === 0 || sendingShare) return;
    setSendingShare(true);
    try {
      const mediaUrl = post.media_url || (post.mediaUrls && post.mediaUrls[0]) || '';
      const isClip = Boolean(post.is_reel || post.isVideo || post.media_type === 'video' || mediaUrl.endsWith('.mp4'));
      for (const uid of selectedShareIds) {
        const convRes = await fetch('/api/conversations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ type: 'direct', participantIds: [uid] }),
        });
        const convData = await convRes.json();
        const convId = convData?.conversation?.id;
        if (!convRes.ok || !convId) continue;

        await fetch(`/api/conversations/${convId}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text: shareNote.trim(),
            type: isClip ? 'clip' : 'post',
            messageType: isClip ? 'clip' : 'post',
            mediaUrl,
            sharedPost: {
              id: post.id,
              postId: post.id,
              mediaUrl,
              caption: post.caption || '',
              isReel: isClip,
              authorUsername: post.author?.username || 'user',
              authorAvatar: post.author?.avatar || post.author?.avatarUrl || '',
            },
            attachments: [
              {
                type: isClip ? 'clip' : 'post',
                url: mediaUrl,
                postId: post.id,
                caption: post.caption || '',
                authorUsername: post.author?.username || 'user',
                authorAvatar: post.author?.avatar || post.author?.avatarUrl || '',
              },
            ],
          }),
        });
      }
      setShareModalOpen(false);
      setSelectedShareIds([]);
      setShareNote('');
    } catch (err) {
      console.error('Failed to share post:', err);
    } finally {
      setSendingShare(false);
    }
  };

  const handleCopyShareLink = () => {
    const shareUrl = `${window.location.origin}/p/${postId}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    });
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 animate-in fade-in duration-200">
      {/* Background Click to Close */}
      <div className="fixed inset-0" onClick={onClose} />

      {/* Close button top right */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-50 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white/80 hover:text-white transition-colors"
      >
        <X className="w-6 h-6" />
      </button>

      {/* Modal Dialog Card */}
      <div className="relative z-10 max-w-5xl w-full max-h-[92vh] bg-[#120E2E] border border-white/15 rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.9)] flex flex-col md:flex-row text-white">
        {loading ? (
          <div className="w-full h-96 flex items-center justify-center">
            <div className="w-10 h-10 rounded-full border-4 border-brand-blue/30 border-t-brand-blue animate-spin" />
          </div>
        ) : post ? (
          <>
            {/* Left: Media Viewport */}
            <div className="md:w-3/5 bg-black flex items-center justify-center overflow-hidden min-h-[320px] md:min-h-[580px] max-h-[92vh]">
              {post.mediaType === 'video' ? (
                <video
                  src={post.mediaUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-contain max-h-[92vh]"
                />
              ) : (
                <img
                  src={post.mediaUrl || post.mediaUrls?.[0]}
                  alt=""
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  className="w-full h-full object-contain max-h-[92vh]"
                />
              )}
            </div>

            {/* Right: Author Header, Comments & Action Bar */}
            <div className="md:w-2/5 flex flex-col justify-between bg-[#120E2E]/95 border-t md:border-t-0 md:border-l border-white/10 max-h-[92vh]">
              {/* Header */}
              <div className="p-4 border-b border-white/10 flex items-center justify-between shrink-0">
                <button
                  onClick={() => {
                    onClose();
                    if (onNavigateUser && post.author?.username) {
                      onNavigateUser(post.author.username);
                    }
                  }}
                  className="flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                >
                  <img
                    src={getSafeAvatar(post.author?.avatar || post.author?.avatar_url)}
                    alt=""
                    onError={onAvatarError}
                    className="w-9 h-9 rounded-full object-cover border border-white/20"
                  />
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-1">
                      {post.author?.username || 'member'}
                      {post.author?.isVerified && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 fill-sky-400" />
                      )}
                    </div>
                    {post.location && (
                      <div className="text-[10px] text-[#8E92B2]">{post.location}</div>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1 text-[#8E92B2]">
                  <button
                    onClick={handleCopyShareLink}
                    className="p-1.5 rounded-xl hover:bg-white/10 hover:text-white transition-colors"
                    title="Copy Link"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Comments Thread */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs scrollbar-none">
                {/* Caption as top message with clear border separating from comments */}
                {post.caption && (
                  <div className="flex items-start gap-3 pb-3.5 border-b border-white/15">
                    <img
                      src={getSafeAvatar(post.author?.avatar || post.author?.avatar_url)}
                      alt=""
                      onError={onAvatarError}
                      className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/15"
                    />
                    <div className="space-y-1">
                      <p className="leading-relaxed">
                        <span className="font-bold text-white mr-1.5">
                          {post.author?.username}
                        </span>
                        <span className="text-white/90">{post.caption}</span>
                      </p>
                      <div className="text-[10px] text-[#8E92B2]">
                        {new Date(post.createdAt || Date.now()).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                )}

                {/* Comments List with Likes & Nested Replies */}
                {(() => {
                  const topLevel = comments.filter((c) => !c.parentId);
                  const repliesByParent: Record<string, any[]> = {};
                  comments.forEach((c) => {
                    if (c.parentId) {
                      if (!repliesByParent[c.parentId]) repliesByParent[c.parentId] = [];
                      repliesByParent[c.parentId].push(c);
                    }
                  });
                  const renderItem = (c: any, isReply = false) => {
                    const cLikes = c.likes || [];
                    const cLiked = cLikes.includes(currentUser.id);
                    const uname = c.author?.username || c.username || 'user';
                    return (
                      <div key={c.id} className={isReply ? 'pl-8 border-l border-white/10 ml-3 mt-2.5' : ''}>
                        <div className="flex items-start gap-3">
                          <img
                            src={getSafeAvatar(c.author?.avatar || c.author?.avatar_url || c.avatar)}
                            alt=""
                            onError={onAvatarError}
                            className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/10"
                          />
                          <div className="space-y-1 flex-1 min-w-0">
                            <p className="leading-relaxed break-words">
                              <span
                                onClick={() => onNavigateUser?.(uname)}
                                className="font-bold text-white mr-1.5 hover:underline cursor-pointer"
                              >
                                {uname}
                              </span>
                              {!isImageOrGifUrl(c.text) && (
                                <span className="text-white/85">{c.text}</span>
                              )}
                            </p>
                            {isImageOrGifUrl(c.text) && (
                              <img
                                src={c.text.trim()}
                                alt="Comment GIF"
                                loading="lazy"
                                className="mt-1.5 max-w-[200px] max-h-[160px] rounded-xl object-cover border border-white/10"
                              />
                            )}
                            <div className="flex items-center gap-3 text-[10px] text-[#8E92B2]">
                              <span>
                                {new Date(c.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {cLikes.length > 0 && (
                                <span className="font-semibold text-white/75">
                                  {cLikes.length} {cLikes.length === 1 ? 'like' : 'likes'}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTarget({ id: isReply ? (c.parentId || c.id) : c.id, username: uname });
                                  setCommentText(`@${uname} `);
                                }}
                                className="font-semibold hover:text-white transition-colors"
                              >
                                Reply
                              </button>
                              {(String(c.author?.id || c.authorId) === String(currentUser.id) ||
                                String(post?.author?.id || post?.authorId) === String(currentUser.id)) && (
                                confirmDeleteCommentId === c.id ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const res = await fetch(`/api/social/comments/${c.id}`, {
                                            method: 'DELETE',
                                            headers: { Authorization: `Bearer ${token}` },
                                          });
                                          if (res.ok) {
                                            setComments((prev) => prev.filter((item) => item.id !== c.id && item.parentId !== c.id));
                                          }
                                        } catch (err) {
                                          console.error('Failed to delete comment:', err);
                                        } finally {
                                          setConfirmDeleteCommentId(null);
                                        }
                                      }}
                                      className="font-bold text-rose-500 hover:text-rose-400"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCommentId(null)}
                                      className="font-medium text-[#8E92B2] hover:text-white"
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCommentId(c.id)}
                                    className="font-semibold text-rose-400 hover:text-rose-300 transition-colors"
                                  >
                                    Delete
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleCommentLike(c.id)}
                            className="p-1 text-[#8E92B2] hover:text-rose-400 transition-colors shrink-0"
                            title={cLiked ? 'Unlike comment' : 'Like comment'}
                          >
                            <Heart className={`w-3.5 h-3.5 ${cLiked ? 'text-rose-500 fill-rose-500' : ''}`} />
                          </button>
                        </div>
                        {(repliesByParent[c.id] || []).map((r) => renderItem(r, true))}
                      </div>
                    );
                  };
                  return topLevel.map((c) => renderItem(c, false));
                })()}
              </div>

              {replyTarget && (
                <div className="px-4 py-1.5 bg-brand-blue/15 border-t border-brand-blue/25 flex items-center justify-between text-[11px] text-brand-blue">
                  <span>Replying to @{replyTarget.username}</span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    className="text-white/70 hover:text-white font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* Action Bar */}
              <div className="p-4 border-t border-white/10 space-y-3 shrink-0 bg-[#0E0B26]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={handleToggleLike}
                      className="hover:scale-110 transition-transform"
                    >
                      <Heart
                        className={`w-6 h-6 ${
                          isLiked
                            ? 'text-rose-500 fill-rose-500'
                            : 'text-white hover:text-rose-400'
                        }`}
                      />
                    </button>
                    <button
                      onClick={() => {
                        const input = document.getElementById('post-modal-comment-input');
                        input?.focus();
                      }}
                      className="hover:scale-110 transition-transform text-white"
                    >
                      <MessageCircle className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={openShareModal}
                      aria-label="Share post"
                      className="hover:scale-110 transition-transform text-white"
                    >
                      <Send className="w-5 h-5 -rotate-12" />
                    </button>
                  </div>

                  <button
                    onClick={handleToggleBookmark}
                    className="hover:scale-110 transition-transform text-white"
                  >
                    <Bookmark
                      className={`w-6 h-6 ${
                        isBookmarked ? 'text-brand-blue fill-brand-blue' : ''
                      }`}
                    />
                  </button>
                </div>

                <div className="text-xs font-bold text-white">
                  {likesCount.toLocaleString()} {likesCount === 1 ? 'like' : 'likes'}
                </div>

                {copiedLink && (
                  <div className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Post link copied to clipboard!
                  </div>
                )}

                {/* Comment Composer */}
                <form
                  onSubmit={handleAddComment}
                  className="relative flex items-center gap-2 pt-2 border-t border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => setCommentEmojiOpen((prev) => !prev)}
                    className="p-1 text-[#8E92B2] hover:text-white transition-colors shrink-0"
                    title="Add emoji"
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                  {commentEmojiOpen && (
                    <EmojiGifPicker
                      onSelectEmoji={(em) => {
                        setCommentText((prev) => prev + em);
                      }}
                      onSelectGif={(gifUrl) => {
                        setCommentEmojiOpen(false);
                        submitCommentText(gifUrl);
                      }}
                      onClose={() => setCommentEmojiOpen(false)}
                    />
                  )}
                  <input
                    id="post-modal-comment-input"
                    type="text"
                    placeholder="Add a comment..."
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    className="flex-1 bg-transparent text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!commentText.trim() || submittingComment}
                    className="text-xs font-bold text-brand-blue disabled:opacity-40 hover:opacity-90"
                  >
                    Post
                  </button>
                </form>
              </div>
            </div>
          </>
        ) : (
          <div className="p-12 text-center text-sm text-[#8E92B2]">
            Post not found or has been removed.
          </div>
        )}
      </div>

      {/* Share Post Modal (4-column connections grid) */}
      {shareModalOpen && post && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#140F35] border border-white/15 rounded-3xl shadow-2xl text-white overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <button
                type="button"
                aria-label="Close share modal"
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-sm font-bold">Share</h3>
              <div className="w-8" />
            </div>

            <div className="px-4 pt-3">
              <input
                type="text"
                value={shareQuery}
                onChange={(e) => setShareQuery(e.target.value)}
                placeholder="Search..."
                className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
              />
            </div>

            {(() => {
              const myFollowing = new Set((currentUser.following || []).map(String));
              const myFollowers = new Set((currentUser.followers || []).map(String));
              const q = shareQuery.trim().toLowerCase();
              const targets = shareUsers
                .filter(
                  (u) =>
                    String(u.id) !== String(currentUser.id) &&
                    (myFollowing.has(String(u.id)) || myFollowers.has(String(u.id))) &&
                    (!q ||
                      (u.username || '').toLowerCase().includes(q) ||
                      (u.fullName || '').toLowerCase().includes(q))
                )
                .sort((a, b) => {
                  const aM = myFollowing.has(String(a.id)) && myFollowers.has(String(a.id)) ? 1 : 0;
                  const bM = myFollowing.has(String(b.id)) && myFollowers.has(String(b.id)) ? 1 : 0;
                  return bM - aM;
                });
              if (targets.length === 0) {
                return (
                  <div className="py-10 px-6 text-center text-xs text-[#8E92B2]">
                    No matching followers or following found.
                  </div>
                );
              }
              return (
                <div className="max-h-72 overflow-y-auto no-scrollbar p-5 grid grid-cols-4 gap-4">
                  {targets.map((u) => {
                    const isSelected = selectedShareIds.includes(String(u.id));
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleShareRecipient(String(u.id))}
                        className="flex flex-col items-center gap-1.5 group"
                      >
                        <div className="relative">
                          <img
                            src={getSafeAvatar(u.avatar || u.avatarUrl)}
                            alt={u.username}
                            onError={onAvatarError}
                            className={`w-14 h-14 rounded-full object-cover border-2 transition-transform group-hover:scale-105 ${
                              isSelected ? 'border-blue-500' : 'border-white/15'
                            }`}
                          />
                          {isSelected && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center ring-2 ring-[#140F35]">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-white/90 truncate max-w-[76px] text-center">
                          {u.fullName || u.username}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {selectedShareIds.length > 0 ? (
              <div className="px-4 py-3.5 border-t border-white/10 space-y-2.5">
                <input
                  type="text"
                  value={shareNote}
                  onChange={(e) => setShareNote(e.target.value)}
                  placeholder="Write a message..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  disabled={sendingShare}
                  onClick={handleSendShareToSelected}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {sendingShare ? 'Sending...' : 'Send'}
                </button>
              </div>
            ) : (
              <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-around gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleCopyShareLink();
                    setShareModalOpen(false);
                  }}
                  className="flex flex-col items-center gap-1 text-[11px] text-[#B6B8C3] hover:text-white transition-colors"
                >
                  <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                    <Share2 className="w-4 h-4" />
                  </span>
                  <span>Copy link</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`${window.location.origin}/p/${postId}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center gap-1 text-[11px] text-[#B6B8C3] hover:text-white transition-colors"
                >
                  <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </span>
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`mailto:?subject=${encodeURIComponent('Check out this post on ChitChat')}&body=${encodeURIComponent(`${window.location.origin}/p/${postId}`)}`}
                  className="flex flex-col items-center gap-1 text-[11px] text-[#B6B8C3] hover:text-white transition-colors"
                >
                  <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                    <MessageCircle className="w-4 h-4" />
                  </span>
                  <span>Email</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
