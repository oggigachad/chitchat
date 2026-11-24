import React, { useState } from 'react';
import { X, Music, Sparkles, Trash2, Check, Volume2 } from 'lucide-react';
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
  const [musicUrlInput, setMusicUrlInput] = useState('');
  const [resolvingMusic, setResolvingMusic] = useState(false);
  const [musicResolveError, setMusicResolveError] = useState('');
  const [customSongTitle, setCustomSongTitle] = useState('');
  const [customSongArtist, setCustomSongArtist] = useState('');
  const [showCustomSong, setShowCustomSong] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleResolveMusicUrl = async (urlToResolve: string) => {
    const raw = urlToResolve.trim();
    if (!raw) return;
    setResolvingMusic(true);
    setMusicResolveError('');
    try {
      const res = await fetch(`/api/social/resolve-music?url=${encodeURIComponent(raw)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.provider) {
        setSelectedSong({
          title: data.title,
          artist: data.artist || (data.provider === 'spotify' ? 'Spotify Track' : data.provider === 'youtube' ? 'YouTube Music' : 'Apple Music'),
          url: data.originalUrl,
          provider: data.provider,
          thumbnail: data.thumbnail,
          embedUrl: data.embedUrl,
        });
        setMusicUrlInput('');
        showToast(`Resolved ${data.provider.toUpperCase()} track!`, 'success');
      } else {
        setMusicResolveError(data.error || 'Could not resolve music link');
      }
    } catch {
      setMusicResolveError('Network error while resolving track');
    } finally {
      setResolvingMusic(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!text.trim() && !selectedSong) return;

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
        showToast('Note updated successfully!', 'success');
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 select-none animate-in fade-in duration-200">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-[#130E30] border border-white/15 rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.95)] flex flex-col text-white">
        {/* Header */}
        <div className="h-14 border-b border-white/10 px-5 flex items-center justify-between shrink-0 bg-[#1A1440]">
          <h2 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-blue" />
            Share a note
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Avatar with Live Thought Bubble Preview */}
          <div className="flex flex-col items-center justify-center pt-2">
            <div className="relative group">
              {/* Floating Thought Bubble Preview */}
              <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-[#211B4C] border border-white/20 text-white text-[11px] font-medium px-3.5 py-1.5 rounded-2xl shadow-2xl flex flex-col items-center gap-0.5 z-10 whitespace-nowrap min-w-[120px] max-w-[240px]">
                {selectedSong && (
                  <div className="flex items-center gap-1.5 text-[10px] text-brand-blue font-bold">
                    <span className="flex items-center gap-0.5 animate-pulse">
                      <span className="w-0.5 h-2.5 bg-brand-blue rounded-full" />
                      <span className="w-0.5 h-3.5 bg-brand-blue rounded-full" />
                      <span className="w-0.5 h-2 bg-brand-blue rounded-full" />
                    </span>
                    <span className="truncate max-w-[150px]">
                      {selectedSong.title} • {selectedSong.artist}
                    </span>
                  </div>
                )}
                <span className="truncate max-w-[200px]">
                  {text.trim() || 'Share a thought...'}
                </span>
                <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#211B4C] rotate-45 border-r border-b border-white/20" />
              </div>

              {/* User Avatar */}
              <div className="p-1 rounded-full border-2 border-brand-blue/60 shadow-lg">
                <img
                  src={getSafeAvatar(currentUser?.avatar || currentUser?.avatarUrl)}
                  alt={currentUser?.username}
                  onError={onAvatarError}
                  className="w-20 h-20 rounded-full object-cover border-2 border-brand-dark"
                />
              </div>
            </div>
          </div>

          {/* Textarea */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-white">Your Thought (60 chars)</label>
            <input
              type="text"
              maxLength={60}
              placeholder="What's on your mind? (Visible for 24h)"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full bg-[#0D0A24] border border-white/10 rounded-2xl px-4 py-2.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
            />
            <div className="text-right text-[10px] text-[#8E92B2]">{text.length}/60</div>
          </div>

          {/* Attach Song / Music Section */}
          <div className="space-y-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Music className="w-4 h-4 text-brand-blue" />
                Add Song to Note
              </span>
              {selectedSong && (
                <button
                  type="button"
                  onClick={() => setSelectedSong(null)}
                  className="text-[11px] text-rose-400 hover:underline"
                >
                  Remove Song
                </button>
              )}
            </div>

            {selectedSong ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-brand-blue/15 border border-brand-blue/30 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectedSong.thumbnail ? (
                      <img src={selectedSong.thumbnail} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/20" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-brand-blue shrink-0 animate-pulse" />
                    )}
                    <div className="truncate">
                      <div className="font-bold text-white truncate">{selectedSong.title}</div>
                      <div className="text-[10px] text-[#B6B8C3] truncate">{selectedSong.artist}</div>
                    </div>
                  </div>
                  {selectedSong.provider ? (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-white/10 text-white shrink-0">
                      {selectedSong.provider}
                    </span>
                  ) : (
                    <Check className="w-4 h-4 text-brand-blue shrink-0 ml-2" />
                  )}
                </div>

                {selectedSong.embedUrl && (
                  <div className="rounded-xl overflow-hidden border border-white/10 bg-black/40">
                    <iframe
                      src={selectedSong.embedUrl}
                      title="Music Player"
                      width="100%"
                      height="80"
                      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                      loading="lazy"
                      sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                      className="border-0"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Spotify / YouTube / Apple Music Link Input */}
                <div className="space-y-1">
                  <div className="flex gap-2">
                    <input
                      type="url"
                      placeholder="Paste Spotify, YouTube, or Apple Music link..."
                      value={musicUrlInput}
                      onChange={(e) => setMusicUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleResolveMusicUrl(musicUrlInput);
                        }
                      }}
                      className="flex-1 bg-[#0D0A24] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                    />
                    <button
                      type="button"
                      disabled={resolvingMusic || !musicUrlInput.trim()}
                      onClick={() => handleResolveMusicUrl(musicUrlInput)}
                      className="px-3 py-2 rounded-xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-40 shrink-0"
                    >
                      {resolvingMusic ? 'Finding...' : 'Add Link'}
                    </button>
                  </div>
                  {musicResolveError && (
                    <p className="text-[11px] text-rose-400 font-medium pl-1">{musicResolveError}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowCustomSong(!showCustomSong)}
                  className="text-[11px] text-brand-blue hover:underline font-medium"
                >
                  {showCustomSong ? 'Hide custom song input' : '+ Enter custom song name & artist'}
                </button>

                {showCustomSong && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Song Title..."
                      value={customSongTitle}
                      onChange={(e) => setCustomSongTitle(e.target.value)}
                      className="flex-1 bg-[#0D0A24] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="text"
                      placeholder="Artist..."
                      value={customSongArtist}
                      onChange={(e) => setCustomSongArtist(e.target.value)}
                      className="flex-1 bg-[#0D0A24] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (customSongTitle.trim()) {
                          setSelectedSong({
                            title: customSongTitle.trim(),
                            artist: customSongArtist.trim() || 'Custom Song',
                          });
                          setCustomSongTitle('');
                          setCustomSongArtist('');
                          setShowCustomSong(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-brand-blue text-brand-dark text-xs font-bold"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-2">
            {initialNote && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting}
                className="px-4 py-2.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Delete Note
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || (!text.trim() && !selectedSong)}
              className="flex-1 py-3 rounded-full bg-brand-blue text-brand-dark font-bold text-xs hover:opacity-90 disabled:opacity-50 transition-all shadow-lg"
            >
              {submitting ? 'Sharing...' : 'Share Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

