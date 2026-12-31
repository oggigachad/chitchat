import { sessionToken } from '../lib/session';
import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Heart,
  Send,
  Volume2,
  VolumeX,
  Play,
  Pause,
  MoreHorizontal,
  CheckCircle2,
  Bookmark,
} from 'lucide-react';
import { showToast } from '../lib/toast';

export interface StoryItem {
  id: string;
  authorId?: string;
  author?: {
    id: string;
    username: string;
    fullName?: string;
    avatar?: string;
    isVerified?: boolean;
  };
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'text';
  caption?: string;
  textContent?: string;
  bgGradient?: string;
  textColor?: string;
  createdAt?: string;
  expiresAt?: string;
}

interface StoryViewerModalProps {
  stories: StoryItem[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
  onNavigateUser?: (username: string) => void;
  onAddToHighlight?: (story: StoryItem) => void;
  currentUserId?: string;
  currentUsername?: string;
  token?: string;
}

export const StoryViewerModal: React.FC<StoryViewerModalProps> = ({
  stories,
  initialIndex = 0,
  isOpen,
  onClose,
  onNavigateUser,
  onAddToHighlight,
  currentUserId,
  currentUsername,
  token,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [liked, setLiked] = useState(false);
  const [heartAnim, setHeartAnim] = useState(false);
  const getAuthToken = () => token || sessionToken() || '';

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setCurrentIndex(initialIndex);
    setProgress(0);
  }, [initialIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const currentStory = stories[currentIndex];
  const [viewers,setViewers]=useState<{username:string;full_name:string}[]>([]);
  useEffect(()=>{
    setViewers([]);
    if(!isOpen || !currentStory?.id)return;
    const controller=new AbortController();
    void fetch('/api/social/stories/'+currentStory.id+'/view',{method:'POST',signal:controller.signal,
      headers:{Authorization:'Bearer '+getAuthToken()}}).then(r=>r.json()).then(data=>{
        if(!controller.signal.aborted)setViewers(data.viewers || []);
      }).catch(()=>{});
    return ()=>controller.abort();
  },[isOpen,currentStory?.id]);

  useEffect(() => {
    if (!currentStory) return;
    const likesArr: string[] = Array.isArray((currentStory as any).likes) ? (currentStory as any).likes : [];
    setLiked(Boolean(currentUserId && likesArr.map(String).includes(String(currentUserId))));
  }, [currentStory?.id, (currentStory as any)?.likes?.length, currentUserId]);

  const isVideoStory = Boolean(
    currentStory &&
      (currentStory.mediaType === 'video' ||
        (currentStory.mediaUrl && /\.(mp4|webm|mov)(\?|$)/i.test(currentStory.mediaUrl)))
  );

  // Auto-progress timer ONLY for image/text stories (5 seconds); videos play in full up to 60s
  useEffect(() => {
    if (!isOpen || isPaused || !currentStory || isVideoStory) return;

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          handleNextStory();
          return 0;
        }
        return prev + 2; // updates every 100ms -> 50 steps = 5 seconds
      });
    }, 100);

    return () => clearInterval(interval);
  }, [isOpen, isPaused, currentIndex, stories.length, currentStory, isVideoStory]);

  useEffect(() => {
    if (!videoRef.current || !isVideoStory) return;
    if (isPaused) {
      videoRef.current.pause();
    } else {
      videoRef.current.play().catch(() => {});
    }
  }, [isPaused, currentIndex, isVideoStory]);

  if (!isOpen || !currentStory) return null;

  const handleNextStory = () => {
    if (currentIndex < stories.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setProgress(0);
    } else {
      onClose();
    }
  };

  const handlePrevStory = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setProgress(0);
    }
  };

  const timeAgo = (iso?: string) => {
    if (!iso) return 'just now';
    const diff = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 60) return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  };

  const handleSendLike = async () => {
    const nextLiked = !liked;
    setLiked(nextLiked);
    if (nextLiked) {
      setHeartAnim(true);
      setTimeout(() => setHeartAnim(false), 1000);
    }
    if (currentStory?.id) {
      try {
        const res = await fetch(`/api/social/stories/${currentStory.id}/like`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${getAuthToken()}` },
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && typeof data.isLiked === 'boolean') {
          setLiked(data.isLiked);
        }
      } catch {
        // non-blocking
      }
    }
  };

  const handleSendReply = async () => {
    const text = replyText.trim();
    if (!text || sendingReply || !currentStory?.id) return;
    setSendingReply(true);
    try {
      const res = await fetch(`/api/social/stories/${currentStory.id}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAuthToken()}`,
        },
        body: JSON.stringify({ text }),
      });
      if (res.ok) {
        showToast(`Replied to ${currentStory.author?.username || 'story'}`, 'success');
        setReplyText('');
        setIsPaused(false);
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Could not send story reply', 'error');
      }
    } catch {
      showToast('Network error sending story reply', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-2 sm:p-4 select-none animate-in fade-in duration-200">
      {/* Background click to close */}
      <div className="fixed inset-0" onClick={onClose} />

      {/* Outside Left / Prev Navigation Arrow */}
      {currentIndex > 0 && (
        <button
          onClick={handlePrevStory}
          className="absolute left-4 sm:left-12 z-50 p-3 rounded-full bg-black/50 hover:bg-black/80 text-white/80 hover:text-white transition-all transform hover:scale-110 shadow-2xl"
          title="Previous story"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      {/* Outside Right / Next Navigation Arrow */}
      {currentIndex < stories.length - 1 && (
        <button
          onClick={handleNextStory}
          className="absolute right-4 sm:right-12 z-50 p-3 rounded-full bg-black/50 hover:bg-black/80 text-white/80 hover:text-white transition-all transform hover:scale-110 shadow-2xl"
          title="Next story"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}

      {/* Top-Right Global Close Button */}
      <button
        onClick={onClose}
        className="absolute top-5 right-5 z-50 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white/80 hover:text-white transition-colors"
        title="Close"
      >
        <X className="w-6 h-6" />
      </button>

      {/* Vertical 9:16 Story Card (Matching Instagram Desktop Exactly) */}
      <div className="relative z-10 w-full max-w-[420px] aspect-[9/16] max-h-[92vh] bg-[#110D2C] rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.95)] border border-white/20 flex flex-col justify-between">
        {/* Story Media / Content */}
        {isVideoStory ? (
          <video
            ref={videoRef}
            src={currentStory.mediaUrl}
            autoPlay
            playsInline
            muted={isMuted}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              const maxDur = Math.min(v.duration || 60, 60);
              if (maxDur > 0) {
                const pct = Math.min(100, (v.currentTime / maxDur) * 100);
                setProgress(pct);
                if (v.currentTime >= 60) {
                  handleNextStory();
                }
              }
            }}
            onEnded={handleNextStory}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : currentStory.mediaType === 'text' || (!currentStory.mediaUrl && currentStory.textContent) ? (
          <div
            style={{
              background:
                currentStory.bgGradient ||
                'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            }}
            className="absolute inset-0 flex items-center justify-center p-8 text-center"
          >
            <p
              style={{ color: currentStory.textColor || '#FFFFFF' }}
              className="text-2xl sm:text-3xl font-extrabold leading-snug drop-shadow-lg max-w-sm whitespace-pre-wrap"
            >
              {currentStory.textContent || currentStory.caption}
            </p>
          </div>
        ) : (
          <img
            src={currentStory.mediaUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {/* Click zones for mobile / mouse tapping left/right */}
        <div className="absolute inset-0 flex z-10">
          <div
            onClick={handlePrevStory}
            className="w-1/3 h-full cursor-pointer"
            title="Previous"
          />
          <div
            onClick={() => setIsPaused(!isPaused)}
            className="w-1/3 h-full cursor-pointer"
            title={isPaused ? 'Resume' : 'Pause'}
          />
          <div
            onClick={handleNextStory}
            className="w-1/3 h-full cursor-pointer"
            title="Next"
          />
        </div>

        {/* Heart Burst Reaction Animation */}
        {heartAnim && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 animate-in zoom-in-50 fade-out duration-1000">
            <Heart className="w-24 h-24 fill-rose-500 text-rose-500 drop-shadow-[0_0_30px_rgba(244,63,94,0.9)] animate-bounce" />
          </div>
        )}

        {/* Top Header Overlay: Segmented Bars & Author Info */}
        <div className="relative z-20 p-4 space-y-3 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-auto">
          {/* Segmented Progress Bars (Matching Instagram) */}
          <div className="flex gap-1.5 items-center">
            {stories.map((s, idx) => {
              const isPassed = idx < currentIndex;
              const isCurrent = idx === currentIndex;
              return (
                <div
                  key={s.id || idx}
                  className="flex-1 h-1 bg-white/30 rounded-full overflow-hidden"
                >
                  <div
                    style={{
                      width: isPassed ? '100%' : isCurrent ? `${progress}%` : '0%',
                    }}
                    className="h-full bg-white transition-all duration-100 ease-linear"
                  />
                </div>
              );
            })}
          </div>

          {/* Author Header */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => {
                onClose();
                if (onNavigateUser && currentStory.author?.username) {
                  onNavigateUser(currentStory.author.username);
                }
              }}
              className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity"
            >
              <img
                src={getSafeAvatar(currentStory.author?.avatar)}
                alt=""
                onError={onAvatarError}
                className="w-8 h-8 rounded-full object-cover border border-white"
              />
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-white drop-shadow">
                    {currentStory.author?.username || 'member'}
                  </span>
                  {currentStory.author?.isVerified && (
                    <CheckCircle2 className="w-3 h-3 text-sky-400 fill-sky-400" />
                  )}
                  <span className="text-[11px] text-white/70">
                    • {timeAgo(currentStory.createdAt)}
                  </span>
                </div>
              </div>
            </button>

            {/* Controls: Play/Pause, Sound, Close */}
            <div className="flex items-center gap-2 text-white">
              <button
                onClick={() => setIsPaused(!isPaused)}
                className="p-1 hover:text-sky-300 transition-colors"
                title={isPaused ? 'Play' : 'Pause'}
              >
                {isPaused ? <Play className="w-4 h-4 fill-white" /> : <Pause className="w-4 h-4" />}
              </button>
              {currentStory.mediaType === 'video' && (
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="p-1 hover:text-sky-300 transition-colors"
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              <button
                onClick={onClose}
                className="p-1 hover:text-rose-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Overlay: Caption & Interactive Reply Composer (Reply/Like/Share/Save hidden on your own story) */}
        {(() => {
          const isOwnStory =
            Boolean(currentUserId && String(currentStory.authorId || currentStory.author?.id || '') === String(currentUserId)) ||
            Boolean(currentUsername && (currentStory.author?.username || '').toLowerCase() === currentUsername.toLowerCase());
          const storyLikesCount = Array.isArray((currentStory as any).likes) ? (currentStory as any).likes.length : 0;



          return (
            <div className="relative z-20 p-4 space-y-3 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-auto">
              {isOwnStory && <details onClick={e=>e.stopPropagation()} onToggle={e=>setIsPaused(e.currentTarget.open)} className="text-white text-sm">
                <summary className="cursor-pointer">Viewed by {viewers.length}</summary>
                <div className="max-h-44 overflow-auto">{viewers.map(v=><p key={v.username}>{v.full_name} @{v.username}</p>)}</div>
              </details>}
              {/* Caption (if exists on photo/video) */}
              {currentStory.caption && currentStory.mediaType !== 'text' && (
                <div className="text-center">
                  <span className="inline-block px-3.5 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-medium border border-white/10 shadow-lg">
                    {currentStory.caption}
                  </span>
                </div>
              )}

              {isOwnStory ? (
                storyLikesCount > 0 ? (
                  <div className="text-center text-xs text-white/80 font-semibold">
                    {storyLikesCount} {storyLikesCount === 1 ? 'like' : 'likes'}
                  </div>
                ) : null
              ) : (
                /* Reply composer matching Instagram Stories (Only for OTHER users' stories) */
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    placeholder={`Reply to ${currentStory.author?.username || 'story'}...`}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onFocus={() => setIsPaused(true)}
                    onBlur={() => {
                      if (!replyText.trim() && !sendingReply) {
                        setIsPaused(false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && replyText.trim()) {
                        e.preventDefault();
                        handleSendReply();
                      }
                    }}
                    className="flex-1 bg-white/10 border border-white/20 rounded-full px-4 py-2 text-xs text-white placeholder:text-white/60 focus:outline-none focus:border-brand-blue backdrop-blur-md"
                  />

                  <button
                    onClick={handleSendLike}
                    className="p-1 hover:scale-125 transition-transform"
                    title="Like story"
                  >
                    <Heart
                      className={`w-6 h-6 ${
                        liked ? 'text-rose-500 fill-rose-500' : 'text-white'
                      }`}
                    />
                  </button>

                  {replyText.trim() && (
                    <button
                      onClick={handleSendReply}
                      disabled={sendingReply}
                      className="p-1 text-white hover:text-sky-300 transition-colors hover:scale-110 disabled:opacity-50"
                      title="Send reply"
                    >
                      <Send className="w-5 h-5 -rotate-12" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
