import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { showToast } from '../lib/toast';
import {
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  Volume2,
  VolumeX,
  Play,
  CheckCircle2,
  Music,
  Send,
  MoreHorizontal,
  ChevronUp,
  ChevronDown,
  X,
} from 'lucide-react';

interface ChitClipsProps {
  token: string;
  currentUser: any;
  initialClipId?: string;
  onOpenDirectMessage?: (user: any) => void;
  onNavigateUser?: (username: string) => void;
}

export const ChitClips: React.FC<ChitClipsProps> = ({
  token,
  currentUser,
  initialClipId,
  onOpenDirectMessage,
  onNavigateUser,
}) => {
  const [clips, setClips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likeCountMap, setLikeCountMap] = useState<Record<string, number>>({});
  const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [clipComments, setClipComments] = useState<Record<string, any[]>>({});
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [shareToast, setShareToast] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareUsers, setShareUsers] = useState<any[]>([]);
  const [sendingShareToId, setSendingShareToId] = useState<string | null>(null);
  const [videoLoadError, setVideoLoadError] = useState(false);

  useEffect(() => {
    setVideoLoadError(false);
    setIsPlaying(true);
  }, [currentIndex]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastWheelTime = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const clickTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clickTapTimerRef.current) window.clearTimeout(clickTapTimerRef.current);
    };
  }, []);

  // Fetch real clips from PostgreSQL
  useEffect(() => {
    const fetchClips = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/social/clips', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.clips && data.clips.length > 0) {
          setClips(data.clips);
          const initialLikes: Record<string, boolean> = {};
          const initialCounts: Record<string, number> = {};
          const initialComments: Record<string, any[]> = {};

          data.clips.forEach((c: any) => {
            initialLikes[c.id] = (c.likes || []).includes(currentUser.id);
            initialCounts[c.id] = (c.likes || []).length;
            initialComments[c.id] = c.comments || [];
          });

          setLikedMap(initialLikes);
          setLikeCountMap(initialCounts);
          setClipComments(initialComments);

          if (initialClipId) {
            const foundIdx = data.clips.findIndex((c: any) => c.id === initialClipId);
            if (foundIdx !== -1) setCurrentIndex(foundIdx);
          }
        }
      } catch (err) {
        console.error('Error fetching reels:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchClips();
  }, [token, currentUser.id, initialClipId]);

  const currentClip = clips[currentIndex] || null;

  // Sync unique ChitClip URL
  useEffect(() => {
    if (currentClip) {
      const targetUrl = `/chitclips/${currentClip.id}`;
      if (window.location.pathname !== targetUrl && !window.location.pathname.startsWith('/p/')) {
        window.history.replaceState(null, '', targetUrl);
      }
    }
  }, [currentClip]);

  const isLiked = currentClip ? !!likedMap[currentClip.id] : false;
  const isSaved = currentClip ? !!savedMap[currentClip.id] : false;
  const isFollowing = currentClip?.author ? !!followingMap[currentClip.author.username] : false;
  const likesCount = currentClip ? likeCountMap[currentClip.id] || (currentClip.likes || []).length : 0;

  // Keyboard and Wheel navigation (Allows smooth vertical scrolling)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (commentsOpen) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevClip();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextClip();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (commentsOpen) return;
      const delta = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      if (Math.abs(delta) < 6) return;
      const now = Date.now();
      if (now - lastWheelTime.current < 320) return;
      if (delta > 0) {
        lastWheelTime.current = now;
        handleNextClip();
      } else {
        lastWheelTime.current = now;
        handlePrevClip();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [currentIndex, commentsOpen, clips.length]);

  // Video autoplay & reset on clip change
  useEffect(() => {
    setCaptionExpanded(false);
    setShowHeartBurst(false);
    setVideoLoadError(false);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  }, [currentIndex]);

  const handlePrevClip = () => {
    if (clips.length === 0) return;
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : clips.length - 1));
  };

  const handleNextClip = () => {
    if (clips.length === 0) return;
    setCurrentIndex((prev) => (prev < clips.length - 1 ? prev + 1 : 0));
  };

  const togglePlayPause = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const handleToggleLike = async () => {
    if (!currentClip) return;
    const nextState = !isLiked;
    setLikedMap((prev) => ({ ...prev, [currentClip.id]: nextState }));
    setLikeCountMap((prev) => ({
      ...prev,
      [currentClip.id]: (prev[currentClip.id] || likesCount) + (nextState ? 1 : -1),
    }));
    if (nextState) {
      triggerHeartAnimation();
    }
    try {
      await fetch(`/api/social/posts/${currentClip.id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.error('[ChitClips] Failed to toggle clip like:', err);
    }
  };

  const handleSingleTapVideo = () => {
    if (clickTapTimerRef.current) {
      window.clearTimeout(clickTapTimerRef.current);
      clickTapTimerRef.current = null;
      return;
    }
    clickTapTimerRef.current = window.setTimeout(() => {
      clickTapTimerRef.current = null;
      togglePlayPause();
    }, 220);
  };

  const handleDoubleTapVideo = () => {
    if (clickTapTimerRef.current) {
      window.clearTimeout(clickTapTimerRef.current);
      clickTapTimerRef.current = null;
    }
    if (!currentClip) return;
    if (!isLiked) {
      setLikedMap((prev) => ({ ...prev, [currentClip.id]: true }));
      setLikeCountMap((prev) => ({
        ...prev,
        [currentClip.id]: (prev[currentClip.id] || likesCount) + 1,
      }));
      fetch(`/api/social/posts/${currentClip.id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    triggerHeartAnimation();
  };

  const triggerHeartAnimation = () => {
    setShowHeartBurst(true);
    setTimeout(() => setShowHeartBurst(false), 900);
  };

  const handleToggleSave = () => {
    if (!currentClip) return;
    setSavedMap((prev) => ({ ...prev, [currentClip.id]: !prev[currentClip.id] }));
    fetch(`/api/social/posts/${currentClip.id}/bookmark`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  };

  const handleToggleFollow = async () => {
    if (!currentClip?.author) return;
    const authorHandle = currentClip.author.username;
    const target = currentClip.author.id || authorHandle;
    try {
      const res = await fetch(`/api/users/${target}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setFollowingMap((prev) => ({ ...prev, [authorHandle]: !!data.isFollowing }));
      }
    } catch {
      setFollowingMap((prev) => ({ ...prev, [authorHandle]: !prev[authorHandle] }));
    }
  };

  const handleCopyShareLink = () => {
    if (!currentClip) return;
    const shareUrl = `${window.location.origin}/chitclips/${currentClip.id}`;
    navigator.clipboard.writeText(shareUrl);
    setShareToast(true);
    setTimeout(() => setShareToast(false), 2400);
  };

  const handleOpenShareModal = async () => {
    setShareModalOpen(true);
    if (shareUsers.length === 0) {
      try {
        const res = await fetch('/api/users', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.users)) {
          setShareUsers(data.users.filter((u: any) => String(u.id) !== String(currentUser.id)));
        }
      } catch {}
    }
  };

  const handleShareClipToUser = async (targetUser: any) => {
    if (!currentClip || !targetUser?.id || sendingShareToId) return;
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
        showToast(convData.error || 'Could not start chat to share clip', 'error');
        return;
      }
      const mediaUrl = currentClip.mediaUrl || currentClip.videoUrl || currentClip.thumbnailUrl || '';
      const msgRes = await fetch(`/api/conversations/${convData.conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: 'Shared a ChitClip',
          type: 'clip',
          messageType: 'clip',
          mediaUrl,
          attachments: [
            {
              type: 'clip',
              url: mediaUrl,
              postId: currentClip.id,
              caption: currentClip.caption || '',
              authorUsername: currentClip.author?.username || 'creator',
              authorAvatar: currentClip.author?.avatarUrl || currentClip.author?.avatar || currentClip.author?.avatar_url || '',
            },
          ],
        }),
      });
      if (msgRes.ok) {
        showToast(`ChitClip sent to @${targetUser.username}!`, 'success');
        setShareModalOpen(false);
      } else {
        const errData = await msgRes.json().catch(() => ({}));
        showToast(errData.error || 'Failed to send ChitClip', 'error');
      }
    } catch {
      showToast('Network error sharing ChitClip', 'error');
    } finally {
      setSendingShareToId(null);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !currentClip) return;
    const newText = commentText.trim();
    setCommentText('');

    try {
      const res = await fetch(`/api/social/posts/${currentClip.id}/comment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: newText }),
      });
      const data = await res.json();
      if (res.ok && data.comment) {
        setClipComments((prev) => ({
          ...prev,
          [currentClip.id]: [data.comment, ...(prev[currentClip.id] || [])],
        }));
      } else {
        showToast(data.error || 'Could not post comment.', 'error');
      }
    } catch {
      showToast('Network error while posting comment.', 'error');
    }
  };

  const currentComments = currentClip ? clipComments[currentClip.id] || [] : [];

  if (loading) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-brand-blue/30 border-t-brand-blue animate-spin" />
      </div>
    );
  }

  if (!currentClip) {
    return (
      <div className="w-full h-full flex items-center justify-center text-sm text-[#8E92B2]">
        No video clips found.
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center select-none overflow-hidden py-2">
      {/* Toast Notification */}
      {shareToast && (
        <div className="fixed top-20 z-50 px-5 py-2.5 rounded-full bg-white text-slate-900 font-semibold text-xs shadow-2xl flex items-center gap-2 animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          Reel link copied to clipboard!
        </div>
      )}

      {/* Main Container: Video Card + Right Action Bar */}
      <div className="relative flex items-center justify-center gap-4 max-w-full">
        {/* 9:16 Video Player Card */}
        <div
          onDoubleClick={handleDoubleTapVideo}
          onTouchStart={(e) => { touchStartY.current = e.touches[0].clientY; }}
          onTouchEnd={(e) => {
            const diffY = touchStartY.current - e.changedTouches[0].clientY;
            if (diffY > 50) handleNextClip();
            else if (diffY < -50) handlePrevClip();
          }}
          className="relative w-[340px] sm:w-[380px] md:w-[410px] aspect-[9/16] max-h-[82vh] bg-black rounded-3xl overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.8)] border border-white/15 flex items-center justify-center group"
        >
          {/* HTML5 Video or Image */}
          {currentClip?.mediaType === 'image' || (currentClip?.mediaUrl || '').match(/\.(png|jpe?g|webp|gif)$/i) ? (
            <img
              src={currentClip.mediaUrl || currentClip.thumbnailUrl}
              alt={currentClip.caption || ''}
              className="w-full h-full object-cover select-none"
              onError={() => setVideoLoadError(true)}
            />
          ) : (
            <video
              ref={videoRef}
              src={currentClip.mediaUrl || currentClip.videoUrl}
              loop
              playsInline
              muted={isMuted}
              autoPlay
              onClick={handleSingleTapVideo}
              onError={() => setVideoLoadError(true)}
              className="w-full h-full object-cover cursor-pointer"
            />
          )}

          {/* Video Stream Load Error Overlay */}
          {videoLoadError && (
            <div className="absolute inset-0 bg-gradient-to-b from-[#1C1748] to-[#0D0A24] flex flex-col items-center justify-center p-6 text-center space-y-3 z-10">
              <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center text-white/80">
                <Play className="w-8 h-8 text-brand-blue" />
              </div>
              <p className="text-sm font-semibold text-white">Video preview unavailable</p>
              <p className="text-xs text-[#8E92B2]">The media stream could not be loaded.</p>
              {clips.length > 1 && (
                <button
                  onClick={handleNextClip}
                  className="px-4 py-1.5 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90"
                >
                  Next Clip
                </button>
              )}
            </div>
          )}

          {/* Play / Pause Overlay Flash Icon */}
          {!isPlaying && (
            <div
              onClick={togglePlayPause}
              className="absolute inset-0 bg-black/30 flex items-center justify-center cursor-pointer pointer-events-auto"
            >
              <div className="p-4 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white shadow-2xl">
                <Play className="w-10 h-10 fill-white translate-x-0.5" />
              </div>
            </div>
          )}

          {/* Animated Heart Burst on double-click or like */}
          {showHeartBurst && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
              <div className="animate-ping duration-700">
                <Heart className="w-28 h-28 text-rose-500 fill-rose-500 drop-shadow-[0_0_35px_rgba(244,63,94,0.9)]" />
              </div>
            </div>
          )}

          {/* Sound Mute/Unmute Floating Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsMuted((prev) => !prev);
            }}
            className="absolute bottom-5 right-4 z-20 p-2.5 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-white border border-white/20 transition-all hover:scale-110 shadow-lg"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-white/80" /> : <Volume2 className="w-4 h-4 text-white" />}
          </button>

          {/* Bottom Dark Gradient Shadow for text readability */}
          <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-none z-10" />

          {/* Creator Info & Caption Overlay (Bottom Left) */}
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 z-20 flex flex-col justify-end space-y-3 pointer-events-auto text-left">
            {/* Creator Row */}
            <div className="flex items-center gap-2.5">
              <div
                onClick={() => {
                  if (onNavigateUser && currentClip.author?.username) {
                    onNavigateUser(currentClip.author.username);
                  } else if (onOpenDirectMessage) {
                    onOpenDirectMessage(currentClip.author);
                  }
                }}
                className="cursor-pointer hover:opacity-90 flex items-center gap-2"
              >
                <img
                  src={getSafeAvatar(
                    currentClip.author?.avatar ||
                    currentClip.author?.avatar_url ||
                    currentUser?.avatar
                  )}
                  alt={currentClip.author?.username}
                  onError={onAvatarError}
                  className="w-10 h-10 rounded-full object-cover border border-white/30 shadow-md"
                />
                <span className="text-sm font-bold text-white hover:underline flex items-center gap-1">
                  {currentClip.author?.username || 'creator'}
                  {currentClip.author?.is_verified && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 fill-sky-400" />
                  )}
                </span>
              </div>

              <span className="text-white/40 text-xs">•</span>

              <button
                onClick={handleToggleFollow}
                className={`text-xs font-semibold px-3 py-1 rounded-full border transition-all ${
                  isFollowing
                    ? 'bg-white/10 text-white/90 border-white/20'
                    : 'bg-brand-blue/20 hover:bg-brand-blue/30 text-brand-blue border-brand-blue/40'
                }`}
              >
                {isFollowing ? 'Following' : 'Follow'}
              </button>
            </div>

            {/* Audio Track Tag */}
            <div className="flex items-center gap-2 text-xs text-white/90 font-medium">
              <Music className="w-3.5 h-3.5 text-brand-blue shrink-0 animate-pulse" />
              <span className="truncate max-w-[240px] text-white/80">
                {currentClip.audioTrack || `${currentClip.author?.username || 'original'} • original audio`}
              </span>
            </div>

            {/* Caption & Expandable ...more */}
            <div className="text-xs text-white/95 leading-relaxed pr-10">
              <span className={captionExpanded ? 'block' : 'line-clamp-2'}>
                {currentClip.caption}
              </span>
              {currentClip.caption && currentClip.caption.length > 70 && (
                <button
                  onClick={() => setCaptionExpanded(!captionExpanded)}
                  className="text-white/60 hover:text-white font-semibold text-[11px] mt-0.5"
                >
                  {captionExpanded ? 'show less' : '...more'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Floating Action Buttons Bar (Matches Image 2 & 7) */}
        <div className="flex flex-col items-center gap-5 text-white pl-2">
          {/* Like Button */}
          <div className="flex flex-col items-center gap-1">
            <button
              onClick={handleToggleLike}
              className="p-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white transition-all hover:scale-115 active:scale-95 shadow-lg group"
              title="Like"
            >
              <Heart
                className={`w-6 h-6 transition-colors ${
                  isLiked
                    ? 'text-rose-500 fill-rose-500'
                    : 'text-white group-hover:text-rose-400'
                }`}
              />
            </button>
            <span className="text-xs font-semibold text-white/90">
              {likesCount >= 1000 ? `${(likesCount / 1000).toFixed(1)}k` : likesCount}
            </span>
          </div>

          {/* Comments Button */}
          <div className="flex flex-col items-center gap-1">
            <button
              onClick={() => setCommentsOpen(true)}
              className="p-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white transition-all hover:scale-115 active:scale-95 shadow-lg"
              title="Comments"
            >
              <MessageCircle className="w-6 h-6" />
            </button>
            <span className="text-xs font-semibold text-white/90">
              {currentComments.length}
            </span>
          </div>

          {/* Share Button */}
          <button
            onClick={handleOpenShareModal}
            className="p-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white transition-all hover:scale-115 active:scale-95 shadow-lg"
            title="Share Reel"
          >
            <Send className="w-6 h-6 -rotate-12" />
          </button>

          {/* Vertical Navigation Arrows (Up / Down) */}
          <div className="flex flex-col gap-1.5 py-1">
            <button
              onClick={handlePrevClip}
              className="p-2 rounded-full bg-white/10 hover:bg-white/25 backdrop-blur-md text-white transition-all hover:scale-110 active:scale-95 border border-white/10"
              title="Previous Reel (Up Arrow)"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              onClick={handleNextClip}
              className="p-2 rounded-full bg-white/10 hover:bg-white/25 backdrop-blur-md text-white transition-all hover:scale-110 active:scale-95 border border-white/10"
              title="Next Reel (Down Arrow)"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          {/* Save / Bookmark Button */}
          <button
            onClick={handleToggleSave}
            className="p-3 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white transition-all hover:scale-115 active:scale-95 shadow-lg"
            title="Save"
          >
            <Bookmark className={`w-6 h-6 ${isSaved ? 'text-brand-blue fill-brand-blue' : 'text-white'}`} />
          </button>

          {/* More Options Button */}
          <button
            onClick={() => setOptionsOpen(true)}
            className="p-2.5 rounded-full hover:bg-white/15 text-white/80 hover:text-white transition-all"
            title="More Options"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Slide-over Comments Panel */}
      {commentsOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-[#130E30]/95 backdrop-blur-2xl border-l border-white/15 shadow-2xl flex flex-col animate-in slide-in-from-right duration-300 text-white">
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
            <h3 className="text-sm font-bold">Comments</h3>
            <button onClick={() => setCommentsOpen(false)} className="p-1 hover:bg-white/10 rounded-full">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs scrollbar-none">
            {currentComments.length === 0 ? (
              <div className="text-center py-12 text-[#8E92B2]">
                No comments yet. Start the conversation!
              </div>
            ) : (
              currentComments.map((c: any) => (
                <div key={c.id} className="flex items-start gap-3">
                  <img
                    src={
                      c.author?.avatar ||
                      c.author?.avatar_url ||
                      '/default_avatar.svg'
                    }
                    alt=""
                    className="w-8 h-8 rounded-full object-cover border border-white/20"
                  />
                  <div className="space-y-1 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">{c.author?.username || c.user || 'user'}</span>
                      <span className="text-[10px] text-[#8E92B2]">{new Date(c.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <p className="text-white/90 leading-relaxed">{c.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddComment} className="p-4 border-t border-white/10 flex items-center gap-2 bg-[#1A143E]">
            <input
              type="text"
              placeholder="Add a comment..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
            />
            <button
              type="submit"
              disabled={!commentText.trim()}
              className="px-4 py-2 rounded-full bg-brand-blue text-brand-dark text-xs font-bold disabled:opacity-40"
            >
              Post
            </button>
          </form>
        </div>
      )}

      {/* Share ChitClip Modal (Send as Card in DM or Copy Link) */}
      {shareModalOpen && currentClip && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18133E] border border-white/15 rounded-3xl max-w-sm w-full p-5 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-bold">Share ChitClip</h3>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {shareUsers.length === 0 ? (
                <p className="text-xs text-[#8E92B2] text-center py-4">No users available to share with.</p>
              ) : (
                shareUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-2xl hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={getSafeAvatar(u.avatar || u.avatarUrl)}
                        alt={u.username}
                        onError={onAvatarError}
                        className="w-9 h-9 rounded-full object-cover border border-white/15"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {u.fullName || u.username}
                        </div>
                        <div className="text-[11px] text-[#8E92B2] truncate">@{u.username}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={sendingShareToId === u.id}
                      onClick={() => handleShareClipToUser(u)}
                      className="px-3.5 py-1.5 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-40 shrink-0"
                    >
                      {sendingShareToId === u.id ? 'Sending...' : 'Send'}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  handleCopyShareLink();
                  setShareModalOpen(false);
                }}
                className="w-full py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
              >
                Copy Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Options Dialog Modal */}
      {optionsOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#18133E] border border-white/15 rounded-3xl max-w-xs w-full overflow-hidden text-center text-xs divide-y divide-white/10 text-white shadow-2xl">
            <button onClick={() => { handleCopyShareLink(); setOptionsOpen(false); }} className="w-full py-3.5 hover:bg-white/10 font-semibold">Copy Link</button>
            <button onClick={() => setOptionsOpen(false)} className="w-full py-3.5 hover:bg-white/10 text-[#8E92B2]">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
};
