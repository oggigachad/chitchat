import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
const CreatePostModal = React.lazy(() => import('./CreatePostModal').then((m) => ({ default: m.CreatePostModal })));
import { CreateStoryModal } from './CreateStoryModal';
import { StoryViewerModal } from './StoryViewerModal';
import { HighlightModal } from './HighlightModal';
import { EmojiGifPicker, isImageOrGifUrl } from './EmojiGifPicker';
import {
  Plus,
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  MoreHorizontal,
  Star,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  MapPin,
  Trash2,
  X,
  CheckCircle2,
  Sparkles,
  Clapperboard,
  Smile,
  Volume2,
  VolumeX,
  Link2,
  Flag,
} from 'lucide-react';
import { showToast } from '../lib/toast';

interface SocialFeedProps {
  token: string;
  currentUser: any;
  posts: any[];
  stories: any[];
  users: any[];
  onRefreshFeed: () => void;
  onRefreshUsers: () => void;
  onOpenDirectMessage: (targetUser: any) => void;
  onSwitchAccount: () => void;
  onNavigateTab: (tab: any) => void;
  onOpenPost?: (post: any) => void;
  onNavigateUser?: (username: string) => void;
  onUserUpdated?: (user: any) => void;
}

export const SocialFeed: React.FC<SocialFeedProps> = ({
  token,
  currentUser,
  posts,
  stories,
  users,
  onRefreshFeed,
  onRefreshUsers,
  onOpenDirectMessage,
  onSwitchAccount,
  onNavigateTab,
  onOpenPost,
  onNavigateUser,
  onUserUpdated,
}) => {
type FeedOverlay =
  | { type: 'none' }
  | { type: 'create_post' }
  | { type: 'create_story' }
  | { type: 'story_viewer'; stories: any[]; initialIndex: number }
  | { type: 'highlight'; story: any }
  | { type: 'share_post'; post: any };

  const [overlay, setOverlay] = useState<FeedOverlay>({ type: 'none' });

  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyCaption, setStoryCaption] = useState('');

  const [carouselIdx, setCarouselIdx] = useState<Record<string, number>>({});
  const [replyTargetByPost, setReplyTargetByPost] = useState<Record<string, { id: string; username: string } | null>>({});
  const [emojiPickerPostId, setEmojiPickerPostId] = useState<string | null>(null);
  const [mutedPosts, setMutedPosts] = useState<Record<string, boolean>>({});
  const [sendingShareToId, setSendingShareToId] = useState<string | null>(null);
  const [openPostMenuId, setOpenPostMenuId] = useState<string | null>(null);
  const commentInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!openPostMenuId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPostMenuId(null);
    };
    const handleClickOutside = () => setOpenPostMenuId(null);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('click', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('click', handleClickOutside);
    };
  }, [openPostMenuId]);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [feedClips, setFeedClips] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/social/clips', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.clips && Array.isArray(data.clips)) {
          setFeedClips(data.clips);
        }
      })
      .catch(() => {});
  }, [token]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storyFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadFileToUrl = async (file: File | undefined, isStory = false) => {
    if (!file) return;
    setUploadingMedia(true);
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const data = await res.json();
    setUploadingMedia(false);
    if (res.ok && data.file) {
      if (isStory) {
        setStoryMediaUrl(data.file.url);
      } else {
        setMediaUrls((prev) => [...prev, data.file.url]);
      }
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalUrls = mediaUrlInput.trim()
      ? [...mediaUrls, mediaUrlInput.trim()]
      : mediaUrls;
    if (!caption.trim() && finalUrls.length === 0) return;

    const res = await fetch('/api/social/posts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        caption: caption.trim(),
        location: location.trim(),
        mediaUrls: finalUrls,
      }),
    });
    if (res.ok) {
      setCaption('');
      setLocation('');
      setMediaUrls([]);
      setMediaUrlInput('');
      setOverlay({ type: 'none' });
      onRefreshFeed();
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storyMediaUrl.trim()) return;
    const res = await fetch('/api/social/stories', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        mediaUrl: storyMediaUrl.trim(),
        caption: storyCaption.trim(),
      }),
    });
    if (res.ok) {
      setStoryMediaUrl('');
      setStoryCaption('');
      setOverlay({ type: 'none' });
      onRefreshFeed();
    }
  };

  const handleToggleLike = async (postId: string) => {
    await fetch(`/api/social/posts/${postId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefreshFeed();
  };

  const handleToggleBookmark = async (postId: string) => {
    await fetch(`/api/social/posts/${postId}/bookmark`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefreshFeed();
  };

  const submitComment = async (postId: string, rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const replyTarget = replyTargetByPost[postId];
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
    if (res.ok) {
      setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      setReplyTargetByPost((prev) => ({ ...prev, [postId]: null }));
      onRefreshFeed();
    }
  };

  const handleAddComment = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    await submitComment(postId, commentInputs[postId] || '');
  };

  const handleToggleCommentLike = async (commentId: string) => {
    await fetch(`/api/social/comments/${commentId}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefreshFeed();
  };

  const handleDeletePost = async (postId: string) => {
    await fetch(`/api/social/posts/${postId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    onRefreshFeed();
  };

  const handleSharePostToUser = async (targetUser: any, post: any) => {
    if (!targetUser?.id || !post?.id || sendingShareToId) return;
    setSendingShareToId(targetUser.id);
    try {
      const convRes = await fetch('/api/conversations', {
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
      const convData = await convRes.json().catch(() => ({}));
      if (!convRes.ok || !convData.conversation?.id) {
        showToast(convData.error || 'Could not start chat to share post', 'error');
        return;
      }
      const mediaUrl = post.mediaUrl || (post.mediaUrls && post.mediaUrls[0]) || '';
      const isClip = !!(
        post.isReel ||
        post.mediaType === 'video' ||
        (mediaUrl && /\.(mp4|webm|mov|ogg)$/i.test(mediaUrl))
      );
      const itemType = isClip ? 'clip' : 'post';
      const msgRes = await fetch(`/api/conversations/${convData.conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: `Shared a ${isClip ? 'ChitClip' : 'post'}`,
          type: itemType,
          messageType: itemType,
          mediaUrl,
          attachments: [
            {
              type: itemType,
              url: mediaUrl,
              postId: post.id,
              caption: post.caption || '',
              authorUsername: post.author?.username || 'member',
              authorAvatar: post.author?.avatarUrl || post.author?.avatar || post.author?.avatar_url || '',
            },
          ],
        }),
      });
      if (msgRes.ok) {
        showToast(`${isClip ? 'ChitClip' : 'Post'} sent to @${targetUser.username}!`, 'success');
        setOverlay({ type: 'none' });
      } else {
        const errData = await msgRes.json().catch(() => ({}));
        showToast(errData.error || 'Failed to send post', 'error');
      }
    } catch {
      showToast('Network error sharing post', 'error');
    } finally {
      setSendingShareToId(null);
    }
  };

  const handleFollowToggle = async (targetId: string) => {
    const res = await fetch(`/api/users/${targetId}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.me) {
      onUserUpdated?.(data.me);
    }
    onRefreshUsers();
    onRefreshFeed();
  };

  const otherUsers = users.filter((u) => u.id !== currentUser.id);

  const timeAgo = (iso: string) => {
    const diff = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 60) return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  };

  return (
    <div className="max-w-[1060px] mx-auto px-4 py-7 grid grid-cols-1 lg:grid-cols-12 gap-10">
      {/* Center Column: Stories Tray + Posts Feed */}
      <div className="lg:col-span-8 max-w-[630px] w-full mx-auto space-y-6">
        {/* Horizontal Stories Bar (No Scrollbar, Expand on Hover, Cosmic Glow) */}
        <div
          onWheel={(e) => {
            if (e.deltaY !== 0) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="relative flex items-center gap-5 overflow-x-auto py-3 px-2 scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden select-none"
        >
          {/* Current User Story / Add Story */}
          {(() => {
            const myStories = stories.filter(
              (s) => String(s.authorId) === String(currentUser.id) || String(s.author?.id) === String(currentUser.id)
            );
            const myStory = myStories[0] || null;
            return (
              <div className="flex flex-col items-center gap-2 shrink-0 group transition-all duration-300 ease-out hover:scale-110 hover:-translate-y-1 z-10">
                <div
                  onClick={() => {
                    if (myStory) {
                      setOverlay({ type: 'story_viewer', stories: myStories, initialIndex: 0 });
                    } else {
                      setOverlay({ type: 'create_story' });
                    }
                  }}
                  className={`relative p-[2.5px] rounded-full cursor-pointer transition-all duration-300 ${
                    myStory
                      ? 'bg-gradient-to-tr from-[#FF7A00] via-[#FF0069] to-[#8F9EFF] group-hover:shadow-[0_0_22px_rgba(255,0,105,0.7)] group-hover:p-[3.5px]'
                      : 'border-2 border-dashed border-white/30 group-hover:border-white/60 p-[2px]'
                  }`}
                >
                  <div className="bg-brand-dark p-[2px] rounded-full">
                    <img
                      src={getSafeAvatar(currentUser.avatar || currentUser.avatarUrl)}
                      alt={currentUser.username}
                      onError={onAvatarError}
                      className="w-16 h-16 sm:w-18 sm:h-18 rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOverlay({ type: 'create_story' });
                    }}
                    title="Add to your story"
                    className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-brand-blue text-brand-dark flex items-center justify-center border-2 border-brand-dark shadow hover:scale-125 transition-transform"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                  </button>
                </div>
                <span className="text-xs text-[#B6B8C3] group-hover:text-white font-medium truncate max-w-[80px] transition-colors">
                  Your story
                </span>
              </div>
            );
          })()}

          {/* Followed Accounts' Active Stories Only (Deduplicated per Author, Never Self) */}
          {(() => {
            const otherStories = stories.filter(
              (st) => String(st.authorId) !== String(currentUser.id) && String(st.author?.id) !== String(currentUser.id)
            );
            const seenAuthors = new Set<string>();
            const uniqueAuthorStories: any[] = [];
            for (const st of otherStories) {
              const aid = String(st.authorId || st.author?.id || '');
              if (aid && !seenAuthors.has(aid)) {
                seenAuthors.add(aid);
                uniqueAuthorStories.push(st);
              }
            }
            return uniqueAuthorStories.map((st) => {
              const startIdx = otherStories.findIndex((item) => item.id === st.id);
              return (
              <button
                key={st.id}
                onClick={() => {
                  setOverlay({
                    type: 'story_viewer',
                    stories: otherStories,
                    initialIndex: startIdx >= 0 ? startIdx : 0,
                  });
                }}
                className="flex flex-col items-center gap-2 shrink-0 focus:outline-none group transition-all duration-300 ease-out hover:scale-115 hover:-translate-y-1 z-10"
              >
                <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-[#FF7A00] via-[#FF0069] to-[#8F9EFF] group-hover:shadow-[0_0_24px_rgba(255,0,105,0.75)] group-hover:p-[3.5px] transition-all duration-300">
                  <div className="bg-brand-dark p-[2px] rounded-full">
                    <img
                      src={getSafeAvatar(st.author?.avatar || st.author?.avatar_url || currentUser.avatar)}
                      alt={st.author?.username}
                      onError={onAvatarError}
                      className="w-16 h-16 sm:w-18 sm:h-18 rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                </div>
                <span className="text-xs text-white/90 group-hover:text-white font-medium truncate max-w-[80px] transition-colors">
                  {st.author?.username || 'creator'}
                </span>
              </button>
              );
            });
          })()}
        </div>

        {/* Quick Post Composer Bar */}
        <div className="bg-[#151136]/80 backdrop-blur-xl border border-white/10 rounded-3xl p-4 flex items-center justify-between gap-3 shadow-xl">
          <div className="flex items-center gap-3 flex-1">
            <img
              src={getSafeAvatar(currentUser.avatar || currentUser.avatarUrl)}
              alt={currentUser.username}
              onError={onAvatarError}
              className="w-10 h-10 rounded-full object-cover border border-white/15"
            />
            <button
              onClick={() => setOverlay({ type: 'create_post' })}
              className="flex-1 text-left text-sm text-[#B6B8C3] bg-white/5 hover:bg-white/10 border border-white/10 rounded-full px-4 py-2.5 transition-colors"
            >
              Share a photo or moment, {currentUser.fullName.split(' ')[0]}...
            </button>
          </div>
          <button
            onClick={() => setOverlay({ type: 'create_post' })}
            className="px-4 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90 flex items-center gap-1.5 shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Post
          </button>
        </div>

        {/* ChitClips Reel Shelf on Home Feed */}
        {feedClips.length > 0 && (
          <div className="bg-[#151136]/80 backdrop-blur-xl border border-white/10 rounded-3xl p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Clapperboard className="w-4 h-4 text-brand-blue" />
                <span className="text-sm font-bold text-white tracking-wide">ChitClips</span>
              </div>
              <button
                onClick={() => onNavigateTab('clips')}
                className="text-xs font-semibold text-brand-blue hover:text-white transition-colors"
              >
                Watch all &rarr;
              </button>
            </div>
            <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {feedClips.map((clip) => {
                const clipMedia = clip.mediaUrl || clip.videoUrl || clip.media_url || '';
                return (
                  <div
                    key={clip.id}
                    onClick={() => {
                      window.history.pushState(null, '', `/chitclips/${clip.id}`);
                      onNavigateTab('clips');
                    }}
                    className="relative shrink-0 w-36 sm:w-40 aspect-[9/16] rounded-2xl overflow-hidden bg-black/60 border border-white/10 cursor-pointer group shadow-lg hover:shadow-2xl hover:scale-[1.03] transition-all"
                  >
                    <video
                      src={clipMedia}
                      className="w-full h-full object-cover"
                      muted
                      playsInline
                      loop
                      onMouseEnter={(e) => (e.currentTarget as HTMLVideoElement).play().catch(() => {})}
                      onMouseLeave={(e) => {
                        const v = e.currentTarget as HTMLVideoElement;
                        v.pause();
                        v.currentTime = 0;
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent flex flex-col justify-between p-2.5 text-white pointer-events-none">
                      <div className="self-end p-1 rounded-full bg-black/50 text-white">
                        <Clapperboard className="w-3 h-3" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-[11px] font-bold">
                          <img
                            src={getSafeAvatar(clip.author?.avatar || clip.author?.avatar_url)}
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
                        <div className="flex items-center gap-1 text-[10px] text-white/70 mt-1 font-semibold">
                          <Heart className="w-3 h-3 text-rose-500 fill-rose-500" />
                          <span>{(clip.likes || []).length}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Posts Feed (Strictly Other Accounts — Own Posts Live on Profile) */}
        {(() => {
          const feedPosts = posts.filter(
            (p) => String(p.authorId || p.author?.id || '') !== String(currentUser.id)
          );
          if (feedPosts.length === 0) {
            return (
              <div className="bg-[#151136]/75 backdrop-blur-xl border border-white/10 rounded-3xl p-12 text-center space-y-3 shadow-2xl">
                <h3 className="text-base font-bold text-white">
                  No posts in your feed yet
                </h3>
                <p className="text-xs text-[#B6B8C3] max-w-md mx-auto">
                  Follow people to see their posts and stories here in real time, or share a moment to your profile.
                </p>
                <button
                  onClick={() => setOverlay({ type: 'create_post' })}
                  className="px-6 py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
                >
                  Create Post
                </button>
              </div>
            );
          }
          return (
          <div className="space-y-6">
            {feedPosts.map((post) => {
              const isLiked = (post.likes || []).includes(currentUser.id);
              const isBookmarked = (post.bookmarks || []).includes(currentUser.id);
              const mediaList: string[] =
                post.mediaUrls && post.mediaUrls.length > 0
                  ? post.mediaUrls
                  : post.mediaUrl
                  ? [post.mediaUrl]
                  : [];
              const currentSlide = carouselIdx[post.id] || 0;

              return (
                <article
                  key={post.id}
                  className="bg-[#151136]/85 backdrop-blur-xl border border-white/10 rounded-3xl overflow-hidden shadow-2xl"
                >
                  {/* Post Author Header */}
                  <div className="flex items-center justify-between px-4 py-3.5">
                    <div
                      onClick={() => onNavigateUser && post.author?.username ? onNavigateUser(post.author.username) : onNavigateTab('profile')}
                      className="flex items-center gap-3 cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#FF7A00] via-[#FF0069] to-[#8F9EFF]">
                        <img
                          src={getSafeAvatar(post.author?.avatar || post.author?.avatar_url)}
                          alt={post.author?.username}
                          onError={onAvatarError}
                          className="w-8 h-8 rounded-full object-cover border border-brand-dark"
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-white">
                            {post.author?.username || 'member'}
                          </span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-brand-blue" />
                          <span className="text-xs text-[#B6B8C3]">
                            • {timeAgo(post.createdAt)}
                          </span>
                        </div>
                        {post.location && (
                          <div className="text-[11px] text-[#B6B8C3] flex items-center gap-0.5">
                            <MapPin className="w-3 h-3" /> {post.location}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 relative">
                      <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenPostMenuId((prev) => (prev === post.id ? null : post.id));
                        }}
                        className="p-1.5 rounded-full text-[#B6B8C3] hover:text-white hover:bg-white/10 transition-colors"
                        title="More options"
                        aria-haspopup="menu"
                        aria-expanded={openPostMenuId === post.id}
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>

                      {openPostMenuId === post.id && (
                        <div
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-9 z-40 w-44 rounded-2xl bg-[#18133E] border border-white/15 shadow-2xl py-1.5 text-xs text-white overflow-hidden"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              const url = `${window.location.origin}/p/${post.id}`;
                              navigator.clipboard.writeText(url);
                              showToast('Link copied to clipboard!', 'success');
                              setOpenPostMenuId(null);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                          >
                            <Link2 className="w-3.5 h-3.5 text-[#B6B8C3]" />
                            <span>Copy link</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              handleToggleBookmark(post.id);
                              showToast(isBookmarked ? 'Removed from saved' : 'Saved post', 'info');
                              setOpenPostMenuId(null);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-white/10 flex items-center gap-2.5 transition-colors"
                          >
                            <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'text-brand-blue fill-brand-blue' : 'text-[#B6B8C3]'}`} />
                            <span>{isBookmarked ? 'Unsave' : 'Save'}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={async () => {
                              setOpenPostMenuId(null);
                              try {
                                await fetch('/api/reports', {
                                  method: 'POST',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    Authorization: `Bearer ${token}`,
                                  },
                                  body: JSON.stringify({
                                    targetType: 'post',
                                    targetId: post.id,
                                    reason: 'Reported from feed',
                                  }),
                                });
                              } catch {}
                              showToast('Post reported. Thank you for helping keep ChitChat safe.', 'info');
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-amber-500/10 text-amber-400 flex items-center gap-2.5 transition-colors"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>Report</span>
                          </button>

                          {String(post.author?.id || post.authorId) === String(currentUser.id) && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenPostMenuId(null);
                                handleDeletePost(post.id);
                                showToast('Post deleted', 'success');
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-rose-500/15 text-rose-400 flex items-center gap-2.5 border-t border-white/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Post Media Carousel */}
                  {mediaList.length > 0 && (
                    <div
                      onClick={() => onOpenPost && onOpenPost(post)}
                      className="relative bg-black/60 aspect-square max-h-[540px] w-full flex items-center justify-center overflow-hidden cursor-pointer"
                    >
                      {post.isReel || post.mediaType === 'video' || (mediaList[currentSlide] && mediaList[currentSlide].match(/\.(mp4|webm|mov|ogg)$/i)) ? (
                        <div className="relative w-full h-full flex items-center justify-center">
                          <video
                            src={mediaList[currentSlide]}
                            controls
                            autoPlay
                            loop
                            muted={mutedPosts[post.id] ?? true}
                            playsInline
                            onClick={(e) => e.stopPropagation()}
                            className="w-full h-full object-contain bg-black"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMutedPosts((prev) => ({
                                ...prev,
                                [post.id]: !(prev[post.id] ?? true),
                              }));
                            }}
                            className="absolute bottom-3 right-3 p-2 rounded-full bg-black/70 hover:bg-black/90 text-white border border-white/15 shadow-lg transition-transform hover:scale-110 z-20"
                            title={(mutedPosts[post.id] ?? true) ? 'Unmute video' : 'Mute video'}
                          >
                            {(mutedPosts[post.id] ?? true) ? (
                              <VolumeX className="w-4 h-4" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <img
                          src={mediaList[currentSlide]}
                          alt=""
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                          className="w-full h-full object-cover"
                        />
                      )}

                      {mediaList.length > 1 && (
                        <>
                          <button
                            onClick={() =>
                              setCarouselIdx((prev) => ({
                                ...prev,
                                [post.id]: Math.max(0, currentSlide - 1),
                              }))
                            }
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-brand-dark/80 hover:bg-brand-dark text-white flex items-center justify-center shadow"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() =>
                              setCarouselIdx((prev) => ({
                                ...prev,
                                [post.id]: Math.min(mediaList.length - 1, currentSlide + 1),
                              }))
                            }
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-brand-dark/80 hover:bg-brand-dark text-white flex items-center justify-center shadow"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>

                          <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5 z-10 pointer-events-none">
                            {mediaList.map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-1.5 rounded-full transition-all duration-300 ${
                                  idx === currentSlide ? 'w-4 bg-white' : 'w-1.5 bg-white/50'
                                }`}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Action Bar */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <button
                          onClick={() => handleToggleLike(post.id)}
                          className="hover:scale-110 transition-transform"
                        >
                          <Heart
                            className={`w-6 h-6 ${
                              isLiked ? 'text-pink-500 fill-pink-500' : 'text-white'
                            }`}
                          />
                        </button>
                        <button
                          onClick={() => commentInputRefs.current[post.id]?.focus()}
                          className="hover:scale-110 transition-transform"
                          title="Comment"
                        >
                          <MessageCircle className="w-6 h-6 text-white" />
                        </button>
                        <button
                          onClick={() => setOverlay({ type: 'share_post', post })}
                          className="hover:scale-110 transition-transform"
                          title="Share Post to Mutual Followers"
                        >
                          <Send className="w-6 h-6 text-white" />
                        </button>
                      </div>

                      <button
                        onClick={() => handleToggleBookmark(post.id)}
                        className="hover:scale-110 transition-transform"
                      >
                        <Bookmark
                          className={`w-6 h-6 ${
                            isBookmarked ? 'text-brand-blue fill-brand-blue' : 'text-white'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="text-sm font-semibold text-white">
                      {(post.likes || []).length} likes
                    </div>

                    {post.caption && (
                      <div className="text-sm text-white/95 leading-relaxed pb-2.5 border-b border-white/15">
                        <span className="font-semibold mr-2 text-white">
                          {post.author?.username || 'member'}
                        </span>
                        {post.caption}
                      </div>
                    )}

                    {(post.comments || []).length > 0 && (() => {
                      const allComments = post.comments || [];
                      const topLevel = allComments.filter((c: any) => !c.parentId);
                      const repliesByParent: Record<string, any[]> = {};
                      allComments.forEach((c: any) => {
                        if (c.parentId) {
                          if (!repliesByParent[c.parentId]) repliesByParent[c.parentId] = [];
                          repliesByParent[c.parentId].push(c);
                        }
                      });
                      const renderCommentRow = (c: any, isReply = false) => {
                        const cLikes = c.likes || [];
                        const cLiked = cLikes.includes(currentUser.id);
                        return (
                          <div key={c.id} className={isReply ? 'pl-5 border-l border-white/15 ml-1.5 mt-1.5' : ''}>
                            <div className="flex items-start justify-between gap-2 text-xs text-white/90">
                              <div className="min-w-0 flex-1">
                                <span
                                  onClick={() => onNavigateUser?.(c.username)}
                                  className="font-semibold mr-1.5 text-white hover:underline cursor-pointer"
                                >
                                  {c.username}
                                </span>
                                {isImageOrGifUrl(c.text) ? (
                                  <img
                                    src={c.text.trim()}
                                    alt="Comment GIF"
                                    loading="lazy"
                                    className="mt-1.5 max-w-[200px] max-h-[160px] rounded-xl object-cover border border-white/10"
                                  />
                                ) : (
                                  <span className="break-words">{c.text}</span>
                                )}
                                <div className="flex items-center gap-3 mt-1 text-[10px] text-[#8E92B2]">
                                  {cLikes.length > 0 && (
                                    <span>{cLikes.length} {cLikes.length === 1 ? 'like' : 'likes'}</span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTargetByPost((prev) => ({
                                        ...prev,
                                        [post.id]: { id: isReply ? (c.parentId || c.id) : c.id, username: c.username },
                                      }));
                                      setCommentInputs((prev) => ({
                                        ...prev,
                                        [post.id]: `@${c.username} `,
                                      }));
                                      commentInputRefs.current[post.id]?.focus();
                                    }}
                                    className="font-semibold hover:text-white transition-colors"
                                  >
                                    Reply
                                  </button>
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
                            {(repliesByParent[c.id] || []).map((r: any) => renderCommentRow(r, true))}
                          </div>
                        );
                      };
                      return (
                        <div className="space-y-2 pt-1">
                          {topLevel.map((c: any) => renderCommentRow(c, false))}
                        </div>
                      );
                    })()}

                    {replyTargetByPost[post.id] && (
                      <div className="flex items-center justify-between text-[11px] text-brand-blue bg-brand-blue/10 border border-brand-blue/25 rounded-xl px-3 py-1.5">
                        <span>Replying to @{replyTargetByPost[post.id]?.username}</span>
                        <button
                          type="button"
                          onClick={() => setReplyTargetByPost((prev) => ({ ...prev, [post.id]: null }))}
                          className="text-white/70 hover:text-white font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => handleAddComment(post.id, e)}
                      className="relative pt-2.5 border-t border-white/10 flex items-center gap-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setEmojiPickerPostId((prev) => (prev === post.id ? null : post.id))
                        }
                        className="p-1 text-[#8E92B2] hover:text-white transition-colors shrink-0"
                        title="Add emoji"
                      >
                        <Smile className="w-4 h-4" />
                      </button>
                      {emojiPickerPostId === post.id && (
                        <EmojiGifPicker
                          onSelectEmoji={(em) => {
                            setCommentInputs((prev) => ({
                              ...prev,
                              [post.id]: (prev[post.id] || '') + em,
                            }));
                            commentInputRefs.current[post.id]?.focus();
                          }}
                          onSelectGif={(gifUrl) => {
                            setEmojiPickerPostId(null);
                            submitComment(post.id, gifUrl);
                          }}
                          onClose={() => setEmojiPickerPostId(null)}
                        />
                      )}
                      <input
                        ref={(el) => {
                          commentInputRefs.current[post.id] = el;
                        }}
                        type="text"
                        placeholder={
                          replyTargetByPost[post.id]
                            ? `Reply to @${replyTargetByPost[post.id]?.username}...`
                            : 'Add a comment...'
                        }
                        value={commentInputs[post.id] || ''}
                        onChange={(e) =>
                          setCommentInputs((prev) => ({
                            ...prev,
                            [post.id]: e.target.value,
                          }))
                        }
                        className="flex-1 bg-transparent text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!(commentInputs[post.id] || '').trim()}
                        className="text-xs font-semibold text-brand-blue hover:text-white disabled:opacity-40"
                      >
                        Post
                      </button>
                    </form>
                  </div>
                </article>
              );
            })}
          </div>
          );
        })()}
      </div>

      {/* Right Column: User Switcher + Suggested For You */}
      <div className="hidden lg:block lg:col-span-4 space-y-6 pt-2">
        <div className="flex items-center justify-between">
          <div
            onClick={() => onNavigateTab('profile')}
            className="flex items-center gap-3 cursor-pointer"
          >
            <img
              src={getSafeAvatar(currentUser.avatar || currentUser.avatarUrl)}
              alt={currentUser.username}
              onError={onAvatarError}
              className="w-11 h-11 rounded-full object-cover border border-brand-blue/40"
            />
            <div>
              <div className="text-sm font-semibold text-white leading-tight">
                {currentUser.username}
              </div>
              <div className="text-xs text-[#B6B8C3]">{currentUser.fullName}</div>
            </div>
          </div>
          <button
            onClick={onSwitchAccount}
            className="text-xs font-semibold text-brand-blue hover:text-white"
          >
            Switch
          </button>
        </div>

        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#B6B8C3]">
              Suggested for you
            </span>
            <button
              onClick={() => onNavigateTab('explore')}
              className="text-xs font-semibold text-white hover:text-brand-blue"
            >
              See all
            </button>
          </div>

          {otherUsers.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[#151136]/70 border border-white/10 text-xs text-[#B6B8C3] space-y-2">
              <p>
                Click <strong className="text-white">Switch</strong> above to add another account and test live messaging, calling, and following.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {otherUsers.slice(0, 6).map((u) => {
                const isFollowing = (currentUser.following || []).map(String).includes(String(u.id));
                const isPending = (u.followRequests || []).map(String).includes(String(currentUser.id));
                return (
                  <div key={u.id} className="flex items-center justify-between">
                    <div
                      onClick={() => onNavigateUser && u.username ? onNavigateUser(u.username) : onOpenDirectMessage(u)}
                      className="flex items-center gap-3 cursor-pointer hover:opacity-90"
                    >
                      <img
                        src={getSafeAvatar(u.avatar || u.avatarUrl)}
                        alt={u.username}
                        onError={onAvatarError}
                        className="w-9 h-9 rounded-full object-cover border border-white/15"
                      />
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {u.username}
                        </div>
                        <div className="text-[11px] text-[#B6B8C3] truncate max-w-[160px]">
                          {u.suggestionReason || (u.location ? `Near ${u.location}` : 'Recently joined ChitChat')}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleFollowToggle(u.id)}
                      className={`text-xs font-semibold ${
                        isFollowing || isPending
                          ? 'text-[#B6B8C3] hover:text-white'
                          : 'text-brand-blue hover:text-white'
                      }`}
                    >
                      {isFollowing ? 'Following' : isPending ? 'Requested' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-4 text-[11px] text-[#8E92B2] space-y-3 leading-relaxed">
          <div>
            About · Help · Press · API · Jobs · Privacy · Terms · Locations · Language
          </div>
          <div>© 2026 CHITCHAT BY BIASLOOP</div>
        </div>
      </div>

      {/* Share Post Modal (Instagram-style 4-column avatar grid for connections) */}
      {overlay.type === 'share_post' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setOverlay({ type: 'none' })}
        >
          <div
            className="w-full max-w-md bg-[#140F35] border border-white/15 rounded-3xl shadow-2xl text-white overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <button
                type="button"
                aria-label="Close share modal"
                onClick={() => setOverlay({ type: 'none' })}
                className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-sm font-bold">Share</h3>
              <div className="w-8" />
            </div>

            {(() => {
              const myFollowing = new Set((currentUser.following || []).map(String));
              const myFollowers = new Set((currentUser.followers || []).map(String));
              const shareTargets = users
                .filter(
                  (u) =>
                    String(u.id) !== String(currentUser.id) &&
                    (myFollowing.has(String(u.id)) || myFollowers.has(String(u.id)))
                )
                .sort((a, b) => {
                  const aMutual = myFollowing.has(String(a.id)) && myFollowers.has(String(a.id)) ? 1 : 0;
                  const bMutual = myFollowing.has(String(b.id)) && myFollowers.has(String(b.id)) ? 1 : 0;
                  return bMutual - aMutual;
                });
              if (shareTargets.length === 0) {
                return (
                  <div className="py-10 px-6 text-center text-xs text-[#8E92B2] space-y-1.5">
                    <p className="font-semibold text-white">No connections yet</p>
                    <p>Follow people or have them follow you to share posts directly.</p>
                  </div>
                );
              }
              return (
                <div className="max-h-72 overflow-y-auto no-scrollbar p-5 grid grid-cols-4 gap-4">
                  {shareTargets.map((u) => {
                    const isSending = sendingShareToId === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={isSending}
                        onClick={() => handleSharePostToUser(u, overlay.post)}
                        className="flex flex-col items-center gap-1.5 group disabled:opacity-50"
                      >
                        <div className="relative">
                          <img
                            src={getSafeAvatar(u.avatar || u.avatarUrl)}
                            alt={u.username}
                            onError={onAvatarError}
                            className="w-14 h-14 rounded-full object-cover border border-white/15 group-hover:scale-105 transition-transform"
                          />
                        </div>
                        <span className="text-[11px] font-medium text-white/90 truncate max-w-[76px] text-center">
                          {isSending ? 'Sending...' : u.fullName || u.username}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-around gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/p/${overlay.post.id}`);
                  showToast('Link copied!', 'success');
                  setOverlay({ type: 'none' });
                }}
                className="flex flex-col items-center gap-1 text-[11px] text-[#B6B8C3] hover:text-white transition-colors"
              >
                <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                  <Link2 className="w-4 h-4" />
                </span>
                <span>Copy link</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${window.location.origin}/p/${overlay.post.id}`)}`}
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
                href={`mailto:?subject=${encodeURIComponent('Check out this post on ChitChat')}&body=${encodeURIComponent(`${window.location.origin}/p/${overlay.post.id}`)}`}
                className="flex flex-col items-center gap-1 text-[11px] text-[#B6B8C3] hover:text-white transition-colors"
              >
                <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                  <MessageCircle className="w-4 h-4" />
                </span>
                <span>Email</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Create Post Modal (Instagram 3-Step Flow: Upload -> Edit/Filters -> Caption/Details) */}
      <React.Suspense fallback={null}>
        <CreatePostModal
          isOpen={overlay.type === 'create_post'}
          onClose={() => setOverlay({ type: 'none' })}
          token={token}
          currentUser={currentUser}
          users={users}
          onPostCreated={() => {
            setOverlay({ type: 'none' });
            onRefreshFeed();
          }}
        />
      </React.Suspense>

      {/* Create Story Modal */}
      <CreateStoryModal
        token={token}
        currentUser={currentUser}
        isOpen={overlay.type === 'create_story'}
        onClose={() => setOverlay({ type: 'none' })}
        onStoryCreated={() => {
          onRefreshFeed();
        }}
      />

      {/* Story Fullscreen Viewer Modal */}
      <StoryViewerModal
        stories={overlay.type === 'story_viewer' ? overlay.stories : []}
        initialIndex={overlay.type === 'story_viewer' ? overlay.initialIndex : 0}
        isOpen={overlay.type === 'story_viewer'}
        onClose={() => setOverlay({ type: 'none' })}
        onNavigateUser={(uname) => {
          setOverlay({ type: 'none' });
          onNavigateUser?.(uname);
        }}
        currentUserId={currentUser?.id}
        currentUsername={currentUser?.username}
        token={token}
        onAddToHighlight={(st) => {
          setOverlay({ type: 'highlight', story: st });
        }}
      />

      {/* Add To Highlight Modal */}
      {overlay.type === 'highlight' && (
        <HighlightModal
          token={token}
          currentUser={currentUser}
          isOpen={true}
          onClose={() => setOverlay({ type: 'none' })}
          onHighlightSaved={() => {
            setOverlay({ type: 'none' });
            onRefreshFeed();
          }}
          initialHighlight={{
            title: overlay.story.caption || 'Highlight',
            coverUrl: overlay.story.mediaUrl,
            storyIds: [overlay.story.id],
          }}
        />
      )}
    </div>
  );
};
