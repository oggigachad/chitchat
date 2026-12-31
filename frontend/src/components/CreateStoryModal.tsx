import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Image as ImageIcon,
  Type,
  Sparkles,
  Palette,
  Check,
  Upload,
  Smile,
  ArrowLeft,
} from 'lucide-react';
import { showToast } from '../lib/toast';

interface CreateStoryModalProps {
  token: string;
  currentUser: any;
  isOpen: boolean;
  onClose: () => void;
  onStoryCreated: () => void;
}

const GRADIENT_PRESETS = [
  { id: 'sunset', label: 'Sunset Glow', value: 'linear-gradient(135deg, #FF512F 0%, #DD2476 100%)' },
  { id: 'insta', label: 'Neon Berry', value: 'linear-gradient(135deg, #833ab4 0%, #fd1d1d 50%, #fcb045 100%)' },
  { id: 'cosmic', label: 'Deep Cosmic', value: 'linear-gradient(135deg, #240b36 0%, #c31432 100%)' },
  { id: 'ocean', label: 'Ocean Breeze', value: 'linear-gradient(135deg, #2E3192 0%, #1BFFFF 100%)' },
  { id: 'emerald', label: 'Emerald Aurora', value: 'linear-gradient(135deg, #0575E6 0%, #00F260 100%)' },
  { id: 'midnight', label: 'Midnight', value: 'linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%)' },
];

export const CreateStoryModal: React.FC<CreateStoryModalProps> = ({
  token,
  currentUser,
  isOpen,
  onClose,
  onStoryCreated,
}) => {
  const [mode, setMode] = useState<'media' | 'text'>('media');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string>('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [caption, setCaption] = useState('');
  
  // Text Story State
  const [textContent, setTextContent] = useState('');
  const [selectedGradient, setSelectedGradient] = useState(GRADIENT_PRESETS[0].value);
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [fontStyle, setFontStyle] = useState<'modern' | 'bold' | 'serif' | 'mono'>('bold');

  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (mediaPreview && mediaPreview.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(mediaPreview);
        } catch (err) {
          console.error('[CreateStoryModal] Failed to revoke object URL:', err);
        }
      }
    };
  }, [mediaPreview]);

  if (!isOpen) return null;

  const handleSelectFile = (file?: File) => {
    if (!file) return;
    if (mediaPreview && mediaPreview.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(mediaPreview);
      } catch (err) {
        console.error('[CreateStoryModal] Failed to revoke object URL:', err);
      }
    }
    const url = URL.createObjectURL(file);
    if (file.type.startsWith('video')) {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => {
        if (probe.duration && probe.duration > 60) {
          URL.revokeObjectURL(url);
          showToast('Story videos are limited to 1 minute (60 seconds) max.', 'error');
          return;
        }
        setMediaFile(file);
        setMediaPreview(url);
        setMediaType('video');
      };
      probe.onerror = () => {
        setMediaFile(file);
        setMediaPreview(url);
        setMediaType('video');
      };
      probe.src = url;
      return;
    }
    setMediaFile(file);
    setMediaPreview(url);
    setMediaType('image');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleSelectFile(e.dataTransfer.files[0]);
    }
  };

  const resetAndClose = () => {
    setMode('media');
    setMediaFile(null);
    setMediaPreview('');
    setCaption('');
    setTextContent('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setUploading(true);

    try {
      let finalMediaUrl = mediaPreview;

      if (mode === 'media' && mediaFile) {
        const fd = new FormData();
        fd.append('file', mediaFile);
        const upRes = await fetch('/api/files/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        const upData = await upRes.json();
        if (upRes.ok && upData.file?.url) {
          finalMediaUrl = upData.file.url;
        }
      }

      const payload = {
        mediaUrl: mode === 'media' ? finalMediaUrl : '',
        mediaType: mode === 'text' ? 'text' : mediaType,
        caption: caption.trim(),
        textContent: mode === 'text' ? textContent.trim() : '',
        bgGradient: mode === 'text' ? selectedGradient : '',
        textColor: mode === 'text' ? textColor : '#FFFFFF',
      };

      const res = await fetch('/api/social/stories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast('Story published successfully!', 'success');
        onStoryCreated();
        resetAndClose();
      } else {
        showToast('Failed to publish story.', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('An error occurred while publishing story.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div role="dialog" aria-label="Add to story" aria-modal="true" className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 select-none animate-in fade-in duration-200">
      <div className="fixed inset-0" onClick={resetAndClose} />

      <div className="relative z-10 w-full max-w-xl bg-[#140F35] border border-white/15 rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.95)] flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="h-14 border-b border-white/10 px-5 flex items-center justify-between shrink-0 bg-[#181340]">
          <h2 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-blue" />
            Add to Story
          </h2>
          <button
            aria-label="Close story"
            onClick={resetAndClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection: Media Story vs Text Story */}
        <div className="flex border-b border-white/10 bg-[#100C2E] px-4 py-2 gap-2">
          <button
            type="button"
            onClick={() => setMode('media')}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              mode === 'media'
                ? 'bg-brand-blue text-brand-dark shadow'
                : 'text-[#B6B8C3] hover:text-white hover:bg-white/5'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Photo or Video
          </button>
          <button
            type="button"
            onClick={() => setMode('text')}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              mode === 'text'
                ? 'bg-brand-blue text-brand-dark shadow'
                : 'text-[#B6B8C3] hover:text-white hover:bg-white/5'
            }`}
          >
            <Type className="w-4 h-4" />
            Text Story
          </button>
        </div>

        {/* Main Content Area */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {mode === 'media' ? (
            <div className="space-y-4">
              {/* Media Upload Box */}
              {!mediaPreview ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-3xl p-8 flex flex-col items-center justify-center text-center transition-all ${
                    isDragging
                      ? 'border-brand-blue bg-brand-blue/10'
                      : 'border-white/15 bg-white/[0.02] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-3">
                    <Upload className="w-8 h-8 text-brand-blue" />
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-1">
                    Drag photos and videos here
                  </h3>
                  <p className="text-xs text-[#8E92B2] mb-4">
                    Supports high-res PNG, JPG, MP4 up to 60s
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => handleSelectFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 py-2.5 rounded-full bg-brand-blue text-brand-dark font-semibold text-xs hover:opacity-90 transition-opacity"
                  >
                    Select from computer
                  </button>
                </div>
              ) : (
                <div className="relative rounded-2xl overflow-hidden aspect-[9/16] max-h-80 mx-auto bg-black border border-white/20">
                  {mediaType === 'video' ? (
                    <video
                      src={mediaPreview}
                      controls
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={mediaPreview}
                      alt="Story Preview"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMediaFile(null);
                      setMediaPreview('');
                    }}
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/90"
                    title="Change media"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Caption */}
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1.5">
                  Story Caption (optional)
                </label>
                <input
                  type="text"
                  placeholder="Add a thought or sticker note..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full bg-[#0D0A24] border border-white/10 rounded-2xl px-4 py-2.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Text Story Preview Canvas */}
              <div
                style={{ background: selectedGradient }}
                className="relative rounded-3xl aspect-[9/16] max-h-80 mx-auto flex items-center justify-center p-6 text-center shadow-xl border border-white/20"
              >
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Tap to type your story..."
                  style={{ color: textColor }}
                  rows={4}
                  className={`w-full bg-transparent resize-none border-none outline-none text-center text-xl sm:text-2xl drop-shadow-md placeholder:text-white/60 ${
                    fontStyle === 'bold'
                      ? 'font-extrabold'
                      : fontStyle === 'serif'
                      ? 'font-serif'
                      : fontStyle === 'mono'
                      ? 'font-mono'
                      : 'font-normal'
                  }`}
                />
              </div>

              {/* Gradient Selector */}
              <div>
                <label className="block text-xs font-semibold text-white mb-2">
                  Background Gradient
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {GRADIENT_PRESETS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGradient(g.value)}
                      style={{ background: g.value }}
                      className={`h-9 rounded-xl border-2 transition-all ${
                        selectedGradient === g.value
                          ? 'border-white scale-105 shadow-[0_0_12px_rgba(255,255,255,0.6)]'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      title={g.label}
                    />
                  ))}
                </div>
              </div>

              {/* Text Color & Font Selector */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#B6B8C3] font-medium mr-1">Color:</span>
                  {['#FFFFFF', '#000000', '#FDE047', '#4ADE80', '#F43F5E', '#38BDF8'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTextColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${
                        textColor === c ? 'border-white scale-110 shadow' : 'border-black/30'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  {(['bold', 'modern', 'serif', 'mono'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFontStyle(f)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase transition-all ${
                        fontStyle === f
                          ? 'bg-white text-brand-dark'
                          : 'bg-white/10 text-white/70 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={uploading || (mode === 'media' && !mediaPreview) || (mode === 'text' && !textContent.trim())}
              className="w-full py-3 rounded-full bg-brand-blue text-brand-dark font-bold text-xs hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg"
            >
              {uploading ? 'Publishing...' : 'Share to Story'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

