import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
const CreatePostModal = React.lazy(() => import('./CreatePostModal').then((m) => ({ default: m.CreatePostModal })));
import { CreateStoryModal } from './CreateStoryModal';
import { StoryViewerModal } from './StoryViewerModal';
import { HighlightModal } from './HighlightModal';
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
  const [createPostOpen, setCreatePostOpen] = useState(false);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [activeStoryViewer, setActiveStoryViewer] = useState<any | null>(null);
  const [activeStoryList, setActiveStoryList] = useState<any[]>([]);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [highlightModalStory, setHighlightModalStory] = useState<any | null>(null);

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
  const [sharePostTarget, setSharePostTarget] = useState<any | null>(null);
  const [sendingShareToId, setSendingShareToId] = useState<string | null>(null);
  const commentInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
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
      setCreatePostOpen(false);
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
      setCreateStoryOpen(false);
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

  const handleAddComment = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = commentInputs[postId];
    if (!text || !text.trim()) return;
    const replyTarget = replyTargetByPost[postId];
    const res = await fetch(`/api/social/posts/${postId}/comment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: text.trim(),
        parentId: replyTarget?.id || undefined,
      }),
    });
    if (res.ok) {
      setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      setReplyTargetByPost((prev) => ({ ...prev, [postId]: null }));
      onRefreshFeed();
    }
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
      const postUrl = `${window.location.origin}/p/${post.id}`;
      const msgRes = await fetch(`/api/conversations/${convData.conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: `Shared a post by @${post.author?.username || 'member'}: ${post.caption ? post.caption.slice(0, 80) + ' ' : ''}${postUrl}`,
          type: 'text',
          mediaUrl: post.mediaUrl || (post.mediaUrls && post.mediaUrls[0]) || '',
        }),
      });
      if (msgRes.ok) {
        showToast(`Post sent to @${targetUser.username}!`, 'success');
        setSharePostTarget(null);
      } else {
        showToast('Failed to send post', 'error');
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
                      setActiveStoryList(myStories);
                      setActiveStoryIndex(0);
                      setActiveStoryViewer(myStory);
                    } else {
                      setCreateStoryOpen(true);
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
                      setCreateStoryOpen(true);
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
                  setActiveStoryList(otherStories);
                  setActiveStoryIndex(startIdx >= 0 ? startIdx : 0);
                  setActiveStoryViewer(st);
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
              onClick={() => setCreatePostOpen(true)}
              className="flex-1 text-left text-sm text-[#B6B8C3] bg-white/5 hover:bg-white/10 border border-white/10 rounded-full px-4 py-2.5 transition-colors"
            >
              Share a photo or moment, {currentUser.fullName.split(' ')[0]}...
            </button>
          </div>
          <button
            onClick={() => setCreatePostOpen(true)}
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
                  onClick={() => setCreatePostOpen(true)}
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

                    <div className="flex items-center gap-2">
                      <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                      {post.authorId === currentUser.id ? (
                        <button
                          onClick={() => handleDeletePost(post.id)}
                          className="text-[#B6B8C3] hover:text-red-400 p-1"
                          title="Delete Post"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <MoreHorizontal className="w-5 h-5 text-[#B6B8C3]" />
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
                          onClick={() => setSharePostTarget(post)}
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
                                <span className="break-words">{c.text}</span>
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
                        <div className="absolute left-0 bottom-full mb-2 p-2 rounded-2xl bg-[#1A1542] border border-white/15 shadow-2xl flex flex-wrap gap-1.5 w-60 z-30">
                          {['😀', '😂', '😍', '🔥', '❤️', '👏', '🎉', '🙌', '✨', '💯', '😎', '🥳', '🤩', '🙏'].map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                setCommentInputs((prev) => ({
                                  ...prev,
                                  [post.id]: (prev[post.id] || '') + em,
                                }));
                                setEmojiPickerPostId(null);
                                commentInputRefs.current[post.id]?.focus();
                              }}
                              className="w-7 h-7 rounded-lg hover:bg-white/15 flex items-center justify-center text-base transition-transform hover:scale-110"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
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

      {/* Share Post Modal (Strictly Mutual Followers: Follow Me & I Follow Back) */}
      {sharePostTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-[#140F35] border border-white/15 rounded-3xl p-5 shadow-2xl text-white space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="text-base font-bold">Share Post</h3>
              <button
                onClick={() => setSharePostTarget(null)}
                className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const myFollowing = new Set((currentUser.following || []).map(String));
              const myFollowers = new Set((currentUser.followers || []).map(String));
              const mutuals = users.filter(
                (u) =>
                  String(u.id) !== String(currentUser.id) &&
                  myFollowing.has(String(u.id)) &&
                  myFollowers.has(String(u.id))
              );
              if (mutuals.length === 0) {
                return (
                  <div className="py-8 text-center text-xs text-[#8E92B2] space-y-1.5">
                    <p className="font-semibold text-white">No mutual followers yet</p>
                    <p>You can share posts directly with people who follow you and you follow back.</p>
                  </div>
                );
              }
              return (
                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {mutuals.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={getSafeAvatar(u.avatar || u.avatarUrl)}
                          alt={u.username}
                          onError={onAvatarError}
                          className="w-10 h-10 rounded-full object-cover border border-white/15"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">@{u.username}</div>
                          <div className="text-[11px] text-[#8E92B2] truncate">{u.fullName || u.username}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={sendingShareToId === u.id}
                        onClick={() => handleSharePostToUser(u, sharePostTarget)}
                        className="px-4 py-1.5 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-50"
                      >
                        {sendingShareToId === u.id ? 'Sending...' : 'Send'}
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}

            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}/p/${sharePostTarget.id}`);
                showToast('Post link copied!', 'success');
                setSharePostTarget(null);
              }}
              className="w-full py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
            >
              Copy Post Link
            </button>
          </div>
        </div>
      )}

      {/* Create Post Modal (Instagram 3-Step Flow: Upload -> Edit/Filters -> Caption/Details) */}
      <React.Suspense fallback={null}>
        <CreatePostModal
          isOpen={createPostOpen}
          onClose={() => setCreatePostOpen(false)}
          token={token}
          currentUser={currentUser}
          users={users}
          onPostCreated={() => {
            setCreatePostOpen(false);
            onRefreshFeed();
          }}
        />
      </React.Suspense>

      {/* Create Story Modal */}
      <CreateStoryModal
        token={token}
        currentUser={currentUser}
        isOpen={createStoryOpen}
        onClose={() => setCreateStoryOpen(false)}
        onStoryCreated={() => {
          onRefreshFeed();
        }}
      />

      {/* Story Fullscreen Viewer Modal */}
      <StoryViewerModal
        stories={activeStoryList}
        initialIndex={activeStoryIndex}
        isOpen={!!activeStoryViewer}
        onClose={() => setActiveStoryViewer(null)}
        onNavigateUser={(uname) => {
          setActiveStoryViewer(null);
          onNavigateUser?.(uname);
        }}
        currentUserId={currentUser?.id}
        currentUsername={currentUser?.username}
        token={token}
        onAddToHighlight={(st) => {
          setHighlightModalStory(st);
        }}
      />

      {/* Add To Highlight Modal */}
      {highlightModalStory && (
        <HighlightModal
          token={token}
          currentUser={currentUser}
          isOpen={!!highlightModalStory}
          onClose={() => setHighlightModalStory(null)}
          onHighlightSaved={() => {
            setHighlightModalStory(null);
            onRefreshFeed();
          }}
          initialHighlight={{
            title: highlightModalStory.caption || 'Highlight',
            coverUrl: highlightModalStory.mediaUrl,
            storyIds: [highlightModalStory.id],
          }}
        />
      )}
    </div>
  );
};
