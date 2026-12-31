import React, { useState, useRef, useEffect } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import {
  X,
  ArrowLeft,
  Image as ImageIcon,
  Film,
  Smile,
  MapPin,
  Users,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Tag,
  Check,
} from 'lucide-react';
import { showToast } from '../lib/toast';

interface CreatePostModalProps {
  token: string;
  currentUser: any;
  users: any[];
  isOpen: boolean;
  onClose: () => void;
  onPostCreated: () => void;
}

export const INSTAGRAM_FILTERS = [
  { id: 'normal', name: 'Original', filter: 'none' },
  { id: 'clarendon', name: 'Clarendon', filter: 'contrast(1.2) saturate(1.25)' },
  { id: 'crema', name: 'Crema', filter: 'sepia(0.2) saturate(0.9) contrast(1.05)' },
  { id: 'gingham', name: 'Gingham', filter: 'brightness(1.05) hue-rotate(-10deg)' },
  { id: 'juno', name: 'Juno', filter: 'contrast(1.15) saturate(1.3) sepia(0.1)' },
  { id: 'lark', name: 'Lark', filter: 'contrast(0.9) brightness(1.1) saturate(1.1)' },
  { id: 'ludwig', name: 'Ludwig', filter: 'saturate(1.2) contrast(1.05)' },
  { id: 'moon', name: 'Moon', filter: 'grayscale(1) contrast(1.1) brightness(1.1)' },
  { id: 'aden', name: 'Aden', filter: 'hue-rotate(-20deg) contrast(0.9) saturate(0.85) brightness(1.2)' },
  { id: 'reyes', name: 'Reyes', filter: 'sepia(0.22) brightness(1.1) contrast(0.85) saturate(0.75)' },
  { id: 'slumber', name: 'Slumber', filter: 'saturate(0.66) brightness(1.05) sepia(0.2)' },
  { id: 'perpetua', name: 'Perpetua', filter: 'contrast(1.1) brightness(1.05) saturate(1.1)' },
];

export const CreatePostModal: React.FC<CreatePostModalProps> = ({
  token,
  currentUser,
  users,
  isOpen,
  onClose,
  onPostCreated,
}) => {
  // Step 1: 'upload' -> Step 2: 'edit' -> Step 3: 'details'
  const [step, setStep] = useState<'upload' | 'edit' | 'details'>('upload');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string>('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);

  // Edit Step state (Filters & Adjustments)
  const [activeEditTab, setActiveEditTab] = useState<'filters' | 'adjustments'>('filters');
  const [selectedFilter, setSelectedFilter] = useState<string>('none');
  const [adjustments, setAdjustments] = useState({
    brightness: 100,
    contrast: 100,
    saturation: 100,
    temperature: 0,
    fade: 0,
    vignette: 0,
  });

  // Details Step state
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [collaborators, setCollaborators] = useState<string[]>([]);
  const [collabSearch, setCollabSearch] = useState('');
  const [showCollabPicker, setShowCollabPicker] = useState(false);
  const [aiLabel, setAiLabel] = useState(false);
  const [taggedPeople, setTaggedPeople] = useState<{ x: number; y: number; username: string }[]>([]);
  const [captionEmojiOpen, setCaptionEmojiOpen] = useState(false);
  const [showTagPrompt, setShowTagPrompt] = useState(true);
  const [shareToOpen, setShareToOpen] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Discard Dialog state
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const revokeIfBlob = (url?: string) => {
    if (url && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch (err) {
        console.error('[CreatePostModal] Failed to revoke object URL:', err);
      }
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => () => revokeIfBlob(mediaPreview), [mediaPreview]);
  useEffect(() => () => revokeIfBlob(coverPreview), [coverPreview]);

  const handleSelectCover = (file?: File) => {
    if (!file) return;
    revokeIfBlob(coverPreview);
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  if (!isOpen) return null;

  // Handle file selection
  const handleSelectFile = (file?: File) => {
    if (!file) return;
    revokeIfBlob(mediaPreview);
    setMediaFile(file);
    const objectUrl = URL.createObjectURL(file);
    setMediaPreview(objectUrl);
    const isVid = file.type.startsWith('video');
    setMediaType(isVid ? 'video' : 'image');
    setStep(isVid ? 'details' : 'edit');
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleSelectFile(e.dataTransfer.files[0]);
    }
  };

  // Close / Discard handling
  const handleAttemptClose = () => {
    if (mediaFile || mediaPreview || caption.trim()) {
      setShowDiscardDialog(true);
    } else {
      resetAndClose();
    }
  };

  const resetAndClose = () => {
    revokeIfBlob(mediaPreview);
    revokeIfBlob(coverPreview);
    setStep('upload');
    setMediaFile(null);
    setMediaPreview('');
    setCoverFile(null);
    setCoverPreview('');
    setSelectedFilter('none');
    setAdjustments({
      brightness: 100,
      contrast: 100,
      saturation: 100,
      temperature: 0,
      fade: 0,
      vignette: 0,
    });
    setCaption('');
    setLocation('');
    setCollaborators([]);
    setTaggedPeople([]);
    setShowDiscardDialog(false);
    onClose();
  };

  // Upload and Share
  const handleSharePost = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      let uploadedUrl = mediaPreview;

      // Upload file to backend MinIO / local storage
      if (mediaFile) {
        const formData = new FormData();
        formData.append('file', mediaFile);
        const uploadRes = await fetch('/api/files/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const uploadData = await uploadRes.json().catch(() => ({}));
        if (!uploadRes.ok || !uploadData.file?.url) {
          showToast(uploadData.error || 'Failed to upload image/video. Please try again.', 'error');
          setSubmitting(false);
          return;
        }
        uploadedUrl = uploadData.file.url;
      }

      if (uploadedUrl && uploadedUrl.startsWith('blob:')) {
        showToast('Media upload did not complete. Please select the file again.', 'error');
        setSubmitting(false);
        return;
      }

      let uploadedCoverUrl = coverPreview;
      if (coverFile) {
        const coverFormData = new FormData();
        coverFormData.append('file', coverFile);
        const cRes = await fetch('/api/files/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: coverFormData,
        });
        const cData = await cRes.json();
        if (cRes.ok && cData.file?.url) {
          uploadedCoverUrl = cData.file.url;
        }
      }

      // Create Social Post
      const res = await fetch('/api/social/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          caption: caption.trim(),
          location: location.trim(),
          mediaUrls: [uploadedUrl],
          mediaUrl: uploadedUrl,
          mediaType: mediaType,
          is_reel: mediaType === 'video',
          thumbnail_url: uploadedCoverUrl,
          cover_thumbnail: uploadedCoverUrl,
          collaborators,
          is_ai_generated: aiLabel,
          filter: selectedFilter,
          tagged_people: taggedPeople,
        }),
      });

      if (res.ok) {
        showToast('Post shared successfully!', 'success');
        onPostCreated();
        resetAndClose();
      } else {
        showToast('Could not share post. Please try again.', 'error');
      }
    } catch (err) {
      console.error(err);
      showToast('An error occurred while sharing.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const getFilterStyle = () => {
    return {
      filter: `${selectedFilter !== 'none' ? selectedFilter : ''} brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturation}%) hue-rotate(${adjustments.temperature}deg)`,
      opacity: (100 - adjustments.fade * 0.4) / 100,
    };
  };

  return (
    <div role="dialog" aria-label="Create post" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200 select-none">
      {/* Background click to discard / close */}
      <div className="fixed inset-0" onClick={handleAttemptClose} />

      {/* Main Instagram Dialog Container */}
      <div
        className={`relative z-10 bg-[#161238] border border-white/15 rounded-3xl overflow-hidden shadow-[0_25px_80px_rgba(0,0,0,0.9)] flex flex-col text-white transition-all duration-300 ${
          step === 'upload'
            ? 'w-full max-w-lg min-h-[460px] sm:min-h-[520px]'
            : 'w-full max-w-4xl min-h-[540px] max-h-[92vh]'
        }`}
      >
        {/* Header Bar */}
        <div className="h-12 border-b border-white/10 px-4 flex items-center justify-between bg-[#191440] shrink-0">
          {/* Left: Back Arrow or Empty */}
          <div>
            {step === 'edit' && (
              <button
                onClick={() => {
                  setMediaFile(null);
                  setMediaPreview('');
                  setStep('upload');
                }}
                className="p-1 text-white hover:text-brand-blue transition-colors"
                title="Back to upload"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            {step === 'details' && (
              <button
                onClick={() => {
                  if (mediaType === 'video') {
                    setMediaFile(null);
                    setMediaPreview('');
                    setCoverFile(null);
                    setCoverPreview('');
                    setStep('upload');
                  } else {
                    setStep('edit');
                  }
                }}
                className="p-1 text-white hover:text-brand-blue transition-colors"
                title="Back to edit"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Center Title */}
          <h2 className="text-sm sm:text-base font-bold text-white tracking-wide">
            {step === 'upload' && 'Create new post'}
            {step === 'edit' && 'Edit'}
            {step === 'details' && 'Create new post'}
          </h2>

          {/* Right Action: Next / Share / Close */}
          <div>
            {step === 'upload' && (
              <button
                onClick={handleAttemptClose}
                className="text-[#B6B8C3] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            )}
            {step === 'edit' && (
              <button
                onClick={() => setStep('details')}
                className="text-xs sm:text-sm font-bold text-sky-400 hover:text-sky-300 transition-colors"
              >
                Next
              </button>
            )}
            {step === 'details' && (
              <button
                onClick={handleSharePost}
                disabled={submitting}
                className="text-xs sm:text-sm font-bold text-sky-400 hover:text-sky-300 disabled:opacity-40 transition-colors"
              >
                {submitting ? 'Sharing...' : 'Share'}
              </button>
            )}
          </div>
        </div>

        {/* STEP 1: Upload (Matching Image 2) */}
        {step === 'upload' && (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex-1 flex flex-col items-center justify-center p-8 text-center space-y-5 transition-colors ${
              isDragging ? 'bg-brand-blue/10 border-2 border-dashed border-brand-blue' : ''
            }`}
          >
            {/* Outline Media Icon (Photo + Video) */}
            <div className="relative w-28 h-24 flex items-center justify-center">
              <div className="w-16 h-16 rounded-2xl border-2 border-white/80 flex items-center justify-center -rotate-6 transform">
                <ImageIcon className="w-8 h-8 text-white/90" />
              </div>
              <div className="absolute right-3 top-2 w-16 h-16 rounded-2xl border-2 border-white/80 bg-[#161238] flex items-center justify-center rotate-6 shadow-xl">
                <Film className="w-8 h-8 text-white/90" />
              </div>
            </div>

            <h3 className="text-xl font-bold text-white tracking-tight">
              Drag photos and videos here
            </h3>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => handleSelectFile(e.target.files?.[0])}
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-6 py-2.5 rounded-xl bg-[#3851E0] hover:bg-[#2e43be] text-white text-xs sm:text-sm font-bold transition-transform hover:scale-105 shadow-lg shadow-[#3851E0]/30"
            >
              Select from computer
            </button>
          </div>
        )}

        {/* STEP 2: Edit with Filters & Adjustments (Matching Image 3) */}
        {step === 'edit' && (
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
            {/* Left: Filtered Image Preview */}
            <div className="md:w-3/5 bg-black flex items-center justify-center overflow-hidden relative select-none min-h-[300px] md:min-h-[500px]">
              <img
                src={mediaPreview}
                alt="Post Preview"
                style={getFilterStyle()}
                className="w-full h-full object-contain max-h-[70vh] transition-all duration-200"
              />
              {adjustments.vignette > 0 && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(circle, transparent ${100 - adjustments.vignette}%, rgba(0,0,0,${adjustments.vignette / 100}))`,
                  }}
                />
              )}
            </div>

            {/* Right: Filters & Adjustments Tabs */}
            <div className="md:w-2/5 flex flex-col bg-[#140F33] border-t md:border-t-0 md:border-l border-white/10">
              {/* Tab Selector */}
              <div className="flex border-b border-white/10">
                <button
                  onClick={() => setActiveEditTab('filters')}
                  className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider text-center transition-colors border-b-2 ${
                    activeEditTab === 'filters'
                      ? 'border-white text-white'
                      : 'border-transparent text-[#8E92B2] hover:text-white'
                  }`}
                >
                  Filters
                </button>
                <button
                  onClick={() => setActiveEditTab('adjustments')}
                  className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider text-center transition-colors border-b-2 ${
                    activeEditTab === 'adjustments'
                      ? 'border-white text-white'
                      : 'border-transparent text-[#8E92B2] hover:text-white'
                  }`}
                >
                  Adjustments
                </button>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-4 scrollbar-none">
                {activeEditTab === 'filters' ? (
                  <div className="grid grid-cols-3 gap-3">
                    {INSTAGRAM_FILTERS.map((f) => {
                      const isSelected = selectedFilter === f.filter;
                      return (
                        <button
                          key={f.id}
                          onClick={() => setSelectedFilter(f.filter)}
                          className={`flex flex-col items-center gap-1.5 p-1 rounded-xl transition-all ${
                            isSelected ? 'bg-white/15 ring-2 ring-brand-blue' : 'hover:bg-white/5'
                          }`}
                        >
                          <div className="w-16 h-16 rounded-lg overflow-hidden bg-black/60 border border-white/15">
                            <img
                              src={mediaPreview}
                              alt={f.name}
                              style={{ filter: f.filter }}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <span
                            className={`text-[11px] font-medium ${
                              isSelected ? 'text-sky-400 font-bold' : 'text-[#B6B8C3]'
                            }`}
                          >
                            {f.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-4 py-2">
                    {/* Brightness */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#B6B8C3]">
                        <span>Brightness</span>
                        <span>{adjustments.brightness}%</span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="150"
                        value={adjustments.brightness}
                        onChange={(e) =>
                          setAdjustments({ ...adjustments, brightness: Number(e.target.value) })
                        }
                        className="w-full accent-brand-blue h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Contrast */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#B6B8C3]">
                        <span>Contrast</span>
                        <span>{adjustments.contrast}%</span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="150"
                        value={adjustments.contrast}
                        onChange={(e) =>
                          setAdjustments({ ...adjustments, contrast: Number(e.target.value) })
                        }
                        className="w-full accent-brand-blue h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Saturation */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#B6B8C3]">
                        <span>Saturation</span>
                        <span>{adjustments.saturation}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="200"
                        value={adjustments.saturation}
                        onChange={(e) =>
                          setAdjustments({ ...adjustments, saturation: Number(e.target.value) })
                        }
                        className="w-full accent-brand-blue h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Temperature */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#B6B8C3]">
                        <span>Temperature</span>
                        <span>{adjustments.temperature}°</span>
                      </div>
                      <input
                        type="range"
                        min="-90"
                        max="90"
                        value={adjustments.temperature}
                        onChange={(e) =>
                          setAdjustments({ ...adjustments, temperature: Number(e.target.value) })
                        }
                        className="w-full accent-brand-blue h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Fade */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#B6B8C3]">
                        <span>Fade</span>
                        <span>{adjustments.fade}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={adjustments.fade}
                        onChange={(e) =>
                          setAdjustments({ ...adjustments, fade: Number(e.target.value) })
                        }
                        className="w-full accent-brand-blue h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>

                    {/* Vignette */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#B6B8C3]">
                        <span>Vignette</span>
                        <span>{adjustments.vignette}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={adjustments.vignette}
                        onChange={(e) =>
                          setAdjustments({ ...adjustments, vignette: Number(e.target.value) })
                        }
                        className="w-full accent-brand-blue h-1.5 bg-white/10 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Details & Caption (Matching Image 4) */}
        {step === 'details' && (
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
            {/* Left: Preview with "Click photo to tag people" */}
            <div className="md:w-3/5 bg-black flex items-center justify-center overflow-hidden relative select-none min-h-[300px] md:min-h-[500px]">
              {mediaType === 'video' ? (
                <video
                  src={mediaPreview}
                  controls
                  autoPlay
                  loop
                  className="w-full h-full object-contain max-h-[70vh]"
                />
              ) : (
                <div
                  className="relative cursor-crosshair w-full h-full flex items-center justify-center"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = ((e.clientX - rect.left) / rect.width) * 100;
                    const y = ((e.clientY - rect.top) / rect.height) * 100;
                    setTaggedPeople([...taggedPeople, { x, y, username: currentUser.username }]);
                  }}
                >
                  <img
                    src={mediaPreview}
                    alt="Post"
                    style={getFilterStyle()}
                    className="w-full h-full object-contain max-h-[70vh]"
                  />

                  {/* Click photo to tag people pill */}
                  {showTagPrompt && (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-black/75 backdrop-blur-md border border-white/20 text-white text-xs px-3.5 py-1.5 rounded-full flex items-center gap-1.5 shadow-xl">
                      <Tag className="w-3.5 h-3.5 text-brand-blue" />
                      <span>Click photo to tag people</span>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setShowTagPrompt(false);
                        }}
                        className="ml-1 text-white/60 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Render placed tags */}
                  {taggedPeople.map((tp, idx) => (
                    <div
                      key={idx}
                      style={{ left: `${tp.x}%`, top: `${tp.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 bg-black/85 text-white text-[10px] font-bold px-2 py-1 rounded-md border border-white/30 shadow-lg flex items-center gap-1"
                    >
                      <span>@{tp.username}</span>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setTaggedPeople(taggedPeople.filter((_, i) => i !== idx));
                        }}
                        className="text-white/60 hover:text-white"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right: Caption, Location, Collaborators, AI Label */}
            <div className="md:w-2/5 flex flex-col bg-[#140F33] border-t md:border-t-0 md:border-l border-white/10 overflow-y-auto scrollbar-none divide-y divide-white/10 text-xs">
              {/* Author Row */}
              <div className="p-4 flex items-center gap-3">
                <img
                  src={getSafeAvatar(currentUser?.avatar || currentUser?.avatarUrl)}
                  alt={currentUser?.username}
                  onError={onAvatarError}
                  className="w-8 h-8 rounded-full object-cover border border-white/20"
                />
                <span className="font-bold text-white text-sm">{currentUser.username}</span>
              </div>

              {/* Caption Textarea with Emoji & Character Counter */}
              <div className="p-4 space-y-2">
                <textarea
                  rows={4}
                  maxLength={2200}
                  placeholder="Add a caption..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full bg-transparent text-white placeholder:text-[#8E92B2] focus:outline-none resize-none text-sm leading-relaxed"
                />
                <div className="relative flex items-center justify-between text-[#8E92B2] pt-1">
                  <button
                    type="button"
                    onClick={() => setCaptionEmojiOpen((prev) => !prev)}
                    className="p-1 hover:text-white transition-colors"
                    title="Add emoji"
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                  {captionEmojiOpen && (
                    <div className="absolute left-0 bottom-full mb-2 p-2 rounded-2xl bg-[#1A1542] border border-white/15 shadow-2xl flex flex-wrap gap-1.5 w-60 z-30">
                      {['😀', '😂', '😍', '🔥', '❤️', '👏', '🎉', '🙌', '✨', '💯', '😎', '🥳', '🤩', '🙏'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setCaption((prev) => prev + em);
                            setCaptionEmojiOpen(false);
                          }}
                          className="w-7 h-7 rounded-lg hover:bg-white/15 flex items-center justify-center text-base transition-transform hover:scale-110"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                  <span className="text-[11px] font-mono">{caption.length}/2,200</span>
                </div>
              </div>

              {/* Add Location */}
              <div className="p-3.5 flex items-center justify-between gap-2">
                <input
                  type="text"
                  placeholder="Add location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="bg-transparent text-white placeholder:text-[#8E92B2] focus:outline-none flex-1 text-xs"
                />
                <MapPin className="w-4 h-4 text-[#8E92B2] shrink-0" />
              </div>

              {/* Cover Photo / Thumbnail Picker for ChitClips / Video Reels */}
              {mediaType === 'video' && (
                <div className="p-3.5 space-y-2.5 bg-white/[0.02]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white flex items-center gap-1.5 text-xs">
                      <Film className="w-4 h-4 text-brand-blue" />
                      ChitClip Cover Thumbnail
                    </span>
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white text-[11px] font-semibold transition-colors"
                    >
                      {coverPreview ? 'Change Cover' : 'Select Cover'}
                    </button>
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleSelectCover(e.target.files?.[0])}
                    />
                  </div>
                  {coverPreview ? (
                    <div className="relative w-16 h-20 rounded-xl overflow-hidden border border-white/20">
                      <img src={coverPreview} alt="Cover preview" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => {
                          setCoverFile(null);
                          setCoverPreview('');
                        }}
                        className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-black"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#8E92B2]">
                      Upload a custom photo cover for your ChitClip.
                    </p>
                  )}
                </div>
              )}

              {/* Add Collaborators */}
              <div className="p-3.5 space-y-2">
                <div
                  onClick={() => setShowCollabPicker(!showCollabPicker)}
                  className="flex items-center justify-between cursor-pointer"
                >
                  <span className="text-[#8E92B2] hover:text-white transition-colors">
                    {collaborators.length > 0
                      ? `Collaborators (${collaborators.join(', ')})`
                      : 'Add collaborators'}
                  </span>
                  <Users className="w-4 h-4 text-[#8E92B2] shrink-0" />
                </div>

                {showCollabPicker && (
                  <div className="pt-2 space-y-2">
                    <input
                      type="text"
                      placeholder="Search users..."
                      value={collabSearch}
                      onChange={(e) => setCollabSearch(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
                    />
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {users
                        .filter(
                          (u) =>
                            u.username.toLowerCase().includes(collabSearch.toLowerCase()) &&
                            u.id !== currentUser.id
                        )
                        .slice(0, 5)
                        .map((u) => {
                          const isPicked = collaborators.includes(u.username);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => {
                                if (isPicked) {
                                  setCollaborators(collaborators.filter((c) => c !== u.username));
                                } else {
                                  setCollaborators([...collaborators, u.username]);
                                }
                              }}
                              className="w-full p-2 rounded-xl hover:bg-white/10 flex items-center justify-between text-left"
                            >
                              <div className="flex items-center gap-2">
                                <img
                                  src={getSafeAvatar(u.avatar || u.avatarUrl)}
                                  alt=""
                                  onError={onAvatarError}
                                  className="w-6 h-6 rounded-full object-cover"
                                />
                                <span className="font-medium text-white">@{u.username}</span>
                              </div>
                              {isPicked && <Check className="w-4 h-4 text-brand-blue" />}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>

              {/* Add AI Label Toggle (Matching Image 4) */}
              <div className="p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Add AI label</span>
                  <button
                    type="button"
                    onClick={() => setAiLabel(!aiLabel)}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                      aiLabel ? 'bg-sky-500' : 'bg-white/20'
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        aiLabel ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-[10px] text-[#8E92B2] leading-relaxed">
                  This label is required for realistic photos and videos made with AI. People will
                  see it on your content.{' '}
                  <span className="text-sky-400 cursor-pointer">Learn more</span>
                </p>
              </div>

              {/* Share to Accordion (Matching Image 4) */}
              <div className="p-4">
                <button
                  type="button"
                  onClick={() => setShareToOpen(!shareToOpen)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-white"
                >
                  <span>Share to</span>
                  {shareToOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {shareToOpen && (
                  <div className="pt-2.5 text-[11px] text-[#8E92B2]">
                    ChitChat & biasloop Cosmic Feed
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Discard Post Confirmation Dialog ("close means discard the post") */}
      {showDiscardDialog && (
        <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1C1645] border border-white/20 rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <h3 className="text-lg font-bold text-white">Discard post?</h3>
            <p className="text-xs text-[#B6B8C3] leading-relaxed">
              If you leave, your edits won't be saved.
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <button
                onClick={resetAndClose}
                className="w-full py-2.5 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 font-bold text-xs transition-colors"
              >
                Discard
              </button>
              <button
                onClick={() => setShowDiscardDialog(false)}
                className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

