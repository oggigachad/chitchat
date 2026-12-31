import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Check,
  Image as ImageIcon,
  Upload,
  Sparkles,
  Trash2,
  Layers,
  ChevronRight,
  Camera,
} from 'lucide-react';
import { showToast } from '../lib/toast';

interface HighlightModalProps {
  token: string;
  currentUser: any;
  isOpen: boolean;
  onClose: () => void;
  onHighlightSaved: () => void;
  initialHighlight?: {
    id?: string;
    title?: string;
    cover_url?: string;
    coverUrl?: string;
    story_ids?: string[];
    storyIds?: string[];
  } | null;
}

export const HighlightModal: React.FC<HighlightModalProps> = ({
  token,
  currentUser,
  isOpen,
  onClose,
  onHighlightSaved,
  initialHighlight,
}) => {
  const [title, setTitle] = useState(initialHighlight?.title || '');
  const [coverUrl, setCoverUrl] = useState(
    initialHighlight?.coverUrl || initialHighlight?.cover_url || ''
  );
  const [selectedStoryIds, setSelectedStoryIds] = useState<string[]>(
    initialHighlight?.storyIds || initialHighlight?.story_ids || []
  );
  const [archivedStories, setArchivedStories] = useState<any[]>([]);
  const [loadingStories, setLoadingStories] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialHighlight) {
      setTitle(initialHighlight.title || '');
      setCoverUrl(initialHighlight.coverUrl || initialHighlight.cover_url || '');
      setSelectedStoryIds(initialHighlight.storyIds || initialHighlight.story_ids || []);
    } else {
      setTitle('');
      setCoverUrl('');
      setSelectedStoryIds([]);
    }
  }, [initialHighlight, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Fetch past archived stories from API
  useEffect(() => {
    if (!isOpen) return;
    const fetchArchive = async () => {
      setLoadingStories(true);
      try {
        const res = await fetch('/api/social/stories/available-for-highlights', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.stories) {
          setArchivedStories(data.stories);
          // If no cover set yet, pick first story's media
          if (!coverUrl && data.stories.length > 0) {
            setCoverUrl(data.stories[0].mediaUrl || data.stories[0].media_url);
          }
        }
      } catch (err) {
        console.error('Failed to load story archive', err);
      } finally {
        setLoadingStories(false);
      }
    };
    fetchArchive();
  }, [isOpen, token]);

  if (!isOpen) return null;

  const toggleSelectStory = (story: any) => {
    const sId = story.id;
    if (selectedStoryIds.includes(sId)) {
      setSelectedStoryIds((prev) => prev.filter((id) => id !== sId));
    } else {
      setSelectedStoryIds((prev) => [...prev, sId]);
      if (!coverUrl) {
        setCoverUrl(story.mediaUrl || story.media_url);
      }
    }
  };

  const handleUploadCover = async (file?: File) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.file?.url) {
        setCoverUrl(data.file.url);
        showToast('Cover photo uploaded successfully!', 'success');
      } else {
        showToast(data.error || 'Cover upload failed', 'error');
      }
    } catch {
      showToast('Network error while uploading cover', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const finalTitle = title.trim() || 'Highlight';
    setSaving(true);

    try {
      if (initialHighlight?.id) {
        // Edit existing highlight
        const res = await fetch(`/api/social/highlights/edit/${initialHighlight.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: finalTitle,
            coverUrl: coverUrl.trim(),
            storyIds: selectedStoryIds,
          }),
        });
        if (res.ok) {
          showToast('Highlight updated successfully!', 'success');
          onHighlightSaved();
          onClose();
        } else {
          showToast('Could not update highlight', 'error');
        }
      } else {
        // Create new highlight
        const res = await fetch('/api/social/highlights', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: finalTitle,
            coverUrl: coverUrl.trim() || currentUser.avatar || '/default_avatar.svg',
            storyIds: selectedStoryIds,
          }),
        });
        if (res.ok) {
          showToast('New highlight created!', 'success');
          onHighlightSaved();
          onClose();
        } else {
          showToast('Failed to create highlight', 'error');
        }
      }
    } catch (err) {
      console.error(err);
      showToast('Failed to save highlight', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialHighlight?.id) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/social/highlights/edit/${initialHighlight.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        showToast('Highlight deleted', 'info');
        onHighlightSaved();
        onClose();
      } else {
        showToast('Could not delete highlight', 'error');
      }
    } catch {
      showToast('Delete failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 select-none animate-in fade-in duration-200">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-lg bg-[#140F35] border border-white/15 rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.95)] flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="h-14 border-b border-white/10 px-5 flex items-center justify-between shrink-0 bg-[#181340]">
          <h2 className="text-base font-bold text-white tracking-wide">
            {initialHighlight?.id ? 'Edit Highlight' : 'New Highlight'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Cover & Title Section */}
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-white/[0.03] border border-white/10">
            {/* Circular Cover with Edit Overlay */}
            <div className="relative group shrink-0">
              <div className="w-20 h-20 rounded-full p-[2px] bg-gradient-to-tr from-[#FF7A00] via-[#FF0069] to-[#8F9EFF] shadow-lg">
                <img
                  src={
                    coverUrl ||
                    currentUser.avatar ||
                    '/default_avatar.svg'
                  }
                  alt="Cover Thumbnail"
                  className="w-full h-full rounded-full object-cover border-2 border-brand-dark"
                />
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadCover(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-[10px] font-bold text-white transition-opacity cursor-pointer"
              >
                <Upload className="w-4 h-4 mb-0.5" />
                Change
              </button>
            </div>

            {/* Title & Cover URL input */}
            <div className="flex-1 w-full space-y-2">
              <div>
                <label className="block text-xs font-semibold text-white mb-1">
                  Highlight Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vibes, Moments, Travel"
                  value={title}
                  onChange={(e) => setTitle(e.target.value.replace(/[\u{10000}-\u{10ffff}\u{2600}-\u{27bf}\u{2300}-\u{23ff}\u{2b50}\u{2b55}\u{200d}\u{fe0f}]/gu, ''))}
                  className="w-full bg-[#0D0A24] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] text-brand-blue hover:underline flex items-center gap-1 font-semibold"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Upload Cover Photo
                </button>
                <span className="text-white/20 text-xs">•</span>
                <button
                  type="button"
                  onClick={() => setShowCoverPicker(!showCoverPicker)}
                  className="text-[11px] text-[#8E92B2] hover:text-white flex items-center gap-1 font-medium"
                >
                  <ImageIcon className="w-3 h-3" />
                  {showCoverPicker ? 'Hide Custom Cover URL' : 'Paste Cover URL'}
                </button>
              </div>

              {showCoverPicker && (
                <input
                  type="url"
                  placeholder="https://... cover thumbnail image url"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  className="w-full mt-1.5 bg-[#0D0A24] border border-white/10 rounded-xl px-3.5 py-1.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                />
              )}
            </div>
          </div>

          {/* Archived Stories Selector */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-brand-blue" />
                Select Stories from Archive
              </label>
              <span className="text-[11px] text-[#8E92B2]">
                {selectedStoryIds.length} selected
              </span>
            </div>

            {loadingStories ? (
              <div className="py-8 text-center text-xs text-[#8E92B2]">
                Loading your story archive...
              </div>
            ) : archivedStories.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-3">
                <p className="text-xs text-white font-semibold">
                  No past stories found in your archive yet.
                </p>
                <p className="text-[11px] text-[#8E92B2]">
                  You can still create this highlight right now by choosing a cover photo above and clicking Done!
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Select Highlight Cover Image
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 max-h-60 overflow-y-auto p-1 scrollbar-none">
                {archivedStories.map((story) => {
                  const isSelected = selectedStoryIds.includes(story.id);
                  const isText = story.mediaType === 'text' || (!story.mediaUrl && story.textContent);

                  return (
                    <div
                      key={story.id}
                      onClick={() => toggleSelectStory(story)}
                      className={`relative aspect-[9/16] rounded-xl overflow-hidden cursor-pointer border-2 transition-all group ${
                        isSelected
                          ? 'border-brand-blue shadow-[0_0_12px_rgba(77,103,255,0.7)]'
                          : 'border-white/10 opacity-70 hover:opacity-100'
                      }`}
                    >
                      {isText ? (
                        <div
                          style={{
                            background:
                              story.bgGradient ||
                              'linear-gradient(135deg, #FF512F 0%, #DD2476 100%)',
                          }}
                          className="w-full h-full flex items-center justify-center p-2 text-center text-[10px] font-bold text-white"
                        >
                          {story.textContent || story.caption}
                        </div>
                      ) : (
                        <img
                          src={story.mediaUrl}
                          alt=""
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      )}

                      {/* Selection Checkmark */}
                      <div
                        className={`absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                          isSelected
                            ? 'bg-brand-blue text-brand-dark shadow'
                            : 'bg-black/50 border border-white/40 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-3 border-t border-white/10">
            {initialHighlight?.id && (
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-2.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 rounded-full bg-brand-blue text-brand-dark font-bold text-xs hover:opacity-90 disabled:opacity-50 transition-all shadow-lg"
            >
              {saving ? 'Saving...' : initialHighlight?.id ? 'Save Changes' : 'Done'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

