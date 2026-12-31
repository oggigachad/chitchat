import React, { useState, useEffect } from 'react';
import { X, Smile, Music, Users, Trash2 } from 'lucide-react';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';

interface CreateNoteModalProps {
  token: string;
  currentUser: any;
  isOpen: boolean;
  onClose: () => void;
  onNoteSaved: (note: any) => void;
  initialNote?: any;
}

const MOOD_PRESETS = [
  'Working',
  'Listening',
  'Coffee break',
  'Free to chat',
  'Out & about',
  'Do not disturb',
];

export const CreateNoteModal: React.FC<CreateNoteModalProps> = ({
  token,
  currentUser,
  isOpen,
  onClose,
  onNoteSaved,
  initialNote,
}) => {
  const [text, setText] = useState(initialNote?.text || '');
  const [selectedSong, setSelectedSong] = useState<{
    title: string;
    artist: string;
    url?: string;
    provider?: string;
    thumbnail?: string;
    embedUrl?: string;
  } | null>(
    initialNote?.songTitle
      ? {
          title: initialNote.songTitle,
          artist: initialNote.songArtist || '',
          url: initialNote.songUrl,
          provider: initialNote.musicProvider,
          thumbnail: initialNote.musicThumbnail,
          embedUrl: initialNote.musicEmbedUrl,
        }
      : null
  );
  const [activeTool, setActiveTool] = useState<'none' | 'mood' | 'music'>('none');
  const [songTitleInput, setSongTitleInput] = useState('');
  const [songArtistInput, setSongArtistInput] = useState('');
  const [musicUrlInput, setMusicUrlInput] = useState('');
  const [resolvingMusic, setResolvingMusic] = useState(false);
  const [musicResolveError, setMusicResolveError] = useState('');
  const [audience, setAudience] = useState<'mutuals' | 'close_friends'>('mutuals');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canShare = !submitting && (text.trim().length > 0 || Boolean(selectedSong));

  const handleResolveMusicUrl = async (urlToResolve: string) => {
    const raw = urlToResolve.trim();
    if (!raw) return;
    setResolvingMusic(true);
    setMusicResolveError('');
    try {
      const res = await fetch(
        `/api/social/resolve-music?url=${encodeURIComponent(raw)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await res.json();
      if (res.ok && data.provider) {
        setSelectedSong({
          title: data.title,
          artist: data.artist || '',
          url: data.originalUrl,
          provider: data.provider,
          thumbnail: data.thumbnail,
          embedUrl: data.embedUrl,
        });
        setMusicUrlInput('');
        setActiveTool('none');
        showToast('Song added to note', 'success');
      } else {
        setMusicResolveError(data.error || 'Could not resolve music link');
      }
    } catch {
      setMusicResolveError('Network error while resolving track');
    } finally {
      setResolvingMusic(false);
    }
  };

  const handleAddManualSong = () => {
    if (!songTitleInput.trim()) return;
    setSelectedSong({
      title: songTitleInput.trim(),
      artist: songArtistInput.trim(),
    });
    setSongTitleInput('');
    setSongArtistInput('');
    setActiveTool('none');
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canShare) return;

    setSubmitting(true);
    try {
      const payload = {
        text: text.trim().slice(0, 60),
        songTitle: selectedSong?.title || '',
        songArtist: selectedSong?.artist || '',
        songUrl: selectedSong?.url || '',
        musicProvider: selectedSong?.provider || '',
        musicThumbnail: selectedSong?.thumbnail || '',
        musicEmbedUrl: selectedSong?.embedUrl || '',
      };

      const res = await fetch('/api/social/notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        onNoteSaved(data.note);
        showToast('Note shared', 'success');
        onClose();
      } else {
        showToast('Failed to save note', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('An error occurred while saving your note', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/social/notes', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        onNoteSaved(null);
        showToast('Note removed', 'info');
        onClose();
      }
    } catch {
      showToast('Failed to delete note', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New note"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 select-none"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-[#111318] border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="h-14 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <h2 className="text-sm font-semibold text-white">New note</h2>

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={!canShare}
            className="text-sm font-semibold text-blue-500 hover:text-blue-400 disabled:opacity-45 disabled:cursor-not-allowed transition-colors px-1"
          >
            {submitting ? 'Sharing...' : 'Share'}
          </button>
        </div>

        {/* Center stage */}
        <form
          onSubmit={handleSubmit}
          className="px-6 pt-10 pb-6 flex flex-col items-center"
        >
          {/* Floating thought-bubble textarea */}
          <div className="w-full max-w-[260px] flex flex-col items-center">
            <div className="w-full bg-[#1E222B] border border-white/10 rounded-2xl px-4 py-3 shadow-lg">
              {selectedSong && (
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10 text-xs text-zinc-200">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Music className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate font-medium">
                      {selectedSong.title}
                      {selectedSong.artist ? ` - ${selectedSong.artist}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSong(null)}
                    aria-label="Remove song"
                    className="text-zinc-400 hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <textarea
                rows={2}
                maxLength={60}
                placeholder="Share a thought..."
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 text-center resize-none focus:outline-none leading-snug"
              />
            </div>

            {/* Bubble tail dots */}
            <div className="flex flex-col items-center -mt-1 mb-1.5 space-y-1">
              <div className="w-3 h-3 rounded-full bg-[#1E222B] border border-white/10" />
              <div className="w-1.5 h-1.5 rounded-full bg-[#1E222B] border border-white/10" />
            </div>
          </div>

          {/* User circular avatar */}
          <img
            src={getSafeAvatar(currentUser?.avatar || currentUser?.avatarUrl)}
            alt={currentUser?.username || 'Your avatar'}
            onError={onAvatarError}
            className="w-28 h-28 rounded-full object-cover border border-white/10"
          />

          {/* Character counter */}
          <div className="mt-2 text-[11px] text-zinc-500 tabular-nums">
            {text.length}/60
          </div>

          {/* Two circular icon buttons below avatar */}
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === 'mood' ? 'none' : 'mood')
              }
              aria-label="Quick status"
              className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${
                activeTool === 'mood'
                  ? 'bg-white text-[#111318] border-white'
                  : 'bg-[#1E222B] hover:bg-[#262B36] text-zinc-200 border-white/10'
              }`}
            >
              <Smile className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveTool(activeTool === 'music' ? 'none' : 'music')
              }
              aria-label="Add music"
              className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${
                activeTool === 'music' || selectedSong
                  ? 'bg-white text-[#111318] border-white'
                  : 'bg-[#1E222B] hover:bg-[#262B36] text-zinc-200 border-white/10'
              }`}
            >
              <Music className="w-5 h-5" />
            </button>
          </div>

          {/* Mood / quick status tray */}
          {activeTool === 'mood' && (
            <div className="mt-4 w-full flex flex-wrap justify-center gap-2">
              {MOOD_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setText(preset);
                    setActiveTool('none');
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#1E222B] hover:bg-[#262B36] border border-white/10 text-xs text-zinc-200 transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          {/* Optional song / artist input tray */}
          {activeTool === 'music' && (
            <div className="mt-4 w-full bg-[#181B22] border border-white/10 rounded-xl p-3 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="Paste a music link..."
                  value={musicUrlInput}
                  onChange={(e) => setMusicUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleResolveMusicUrl(musicUrlInput);
                    }
                  }}
                  className="flex-1 bg-[#111318] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
                <button
                  type="button"
                  disabled={resolvingMusic || !musicUrlInput.trim()}
                  onClick={() => handleResolveMusicUrl(musicUrlInput)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-45 shrink-0"
                >
                  {resolvingMusic ? 'Finding...' : 'Add'}
                </button>
              </div>
              {musicResolveError && (
                <p className="text-[11px] text-red-400">{musicResolveError}</p>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Song title"
                  value={songTitleInput}
                  onChange={(e) => setSongTitleInput(e.target.value)}
                  className="flex-1 bg-[#111318] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
                <input
                  type="text"
                  placeholder="Artist"
                  value={songArtistInput}
                  onChange={(e) => setSongArtistInput(e.target.value)}
                  className="flex-1 bg-[#111318] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
                <button
                  type="button"
                  disabled={!songTitleInput.trim()}
                  onClick={handleAddManualSong}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-45 shrink-0"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          {initialNote && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={submitting}
              className="mt-4 inline-flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete note</span>
            </button>
          )}
        </form>

        {/* Footer audience selector */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-center">
          <button
            type="button"
            onClick={() =>
              setAudience(audience === 'mutuals' ? 'close_friends' : 'mutuals')
            }
            className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>
              {audience === 'mutuals'
                ? 'Shared with followers that you follow back'
                : 'Shared with close friends'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
