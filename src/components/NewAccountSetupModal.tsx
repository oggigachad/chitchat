import React, { useState, useRef, useEffect } from 'react';
import { Camera, Lock, Globe, Check, Sparkles, AlertCircle, MapPin, Calendar, Search, Navigation, X } from 'lucide-react';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { searchCities, detectCurrentCity, CityItem } from '../lib/cities';

interface NewAccountSetupModalProps {
  currentUser: any;
  token: string;
  onComplete: (updatedUser: any) => void;
}

export const NewAccountSetupModal: React.FC<NewAccountSetupModalProps> = ({
  currentUser,
  token,
  onComplete,
}) => {
  const [isPrivate, setIsPrivate] = useState<boolean>(false);
  const [avatarUrl, setAvatarUrl] = useState<string>(
    getSafeAvatar(currentUser?.avatar || currentUser?.avatarUrl)
  );
  const [bio, setBio] = useState<string>('');
  const [fullName, setFullName] = useState<string>(currentUser?.fullName || currentUser?.username || '');
  const [birthday, setBirthday] = useState<string>(currentUser?.birthday || '');
  const [location, setLocation] = useState<string>(currentUser?.location || '');
  const [locSuggestions, setLocSuggestions] = useState<CityItem[]>([]);
  const [locFocused, setLocFocused] = useState<boolean>(false);
  const [detectingLoc, setDetectingLoc] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const locRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (locFocused) {
      setLocSuggestions(searchCities(location));
    }
  }, [location, locFocused]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (locRef.current && !locRef.current.contains(e.target as Node)) {
        setLocFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleDetectLocation = async () => {
    setDetectingLoc(true);
    try {
      const city = await detectCurrentCity();
      setLocation(city);
      setLocFocused(false);
      showToast(`Detected location: ${city}`, 'success');
    } catch {
      showToast('Could not detect location. Please type your city.', 'error');
    } finally {
      setDetectingLoc(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (JPG, PNG, WebP).');
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload photo.');
      }

      const uploadedUrl = data.file?.url || data.url;
      setAvatarUrl(uploadedUrl);
      showToast('Profile photo uploaded', 'success');
    } catch (err: any) {
      setError(err.message || 'Error uploading photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/users/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: fullName.trim() || currentUser?.username,
          avatarUrl: avatarUrl || '/default_avatar.svg',
          bio: bio.trim(), // optional, no default
          birthday: birthday.trim(),
          location: location.trim(),
          isPrivate,
          isOnboarded: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save profile setup.');
      }

      showToast('Profile setup complete', 'success');
      onComplete(data.user);
    } catch (err: any) {
      setError(err.message || 'Failed to complete profile setup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto animate-in fade-in duration-300">
      <div className="relative w-full max-w-lg bg-[#110D2C] border border-white/15 rounded-3xl p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.9)] text-white my-8">
        {/* Header */}
        <div className="text-center space-y-2 mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-blue/15 border border-brand-blue/30 text-brand-blue text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Welcome to ChitChat</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight">Set up your profile</h2>
          <p className="text-xs text-[#B6B8C3] max-w-sm mx-auto">
            Choose how you appear to others on ChitChat. You can adjust all of this later in Settings.
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-start gap-2.5 text-rose-200 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Profile Photo Picker */}
          <div className="flex flex-col items-center gap-3">
            <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
              <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-brand-blue/60 p-0.5 bg-black/40 shadow-xl transition-all group-hover:border-brand-blue">
                <img
                  src={getSafeAvatar(avatarUrl)}
                  alt="Profile"
                  onError={onAvatarError}
                  className="w-full h-full rounded-full object-cover"
                />
              </div>
              <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Camera className="w-6 h-6 text-white" />
              </div>
              {uploading && (
                <div className="absolute inset-0 rounded-full bg-black/70 flex items-center justify-center">
                  <span className="w-5 h-5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="text-xs font-semibold text-brand-blue hover:text-[#9BA8FF] transition-colors"
            >
              {uploading ? 'Uploading to cloud storage...' : 'Change profile photo'}
            </button>
          </div>

          {/* Account Type: Public vs Private */}
          <div>
            <label className="block text-xs font-semibold text-white mb-2">
              Account Privacy
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsPrivate(false)}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  !isPrivate
                    ? 'border-brand-blue bg-brand-blue/15 shadow-[0_0_20px_rgba(121,134,203,0.25)]'
                    : 'border-white/10 bg-white/5 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Globe className="w-4 h-4 text-brand-blue" />
                    <span>Public</span>
                  </div>
                  {!isPrivate && <Check className="w-4 h-4 text-brand-blue" />}
                </div>
                <p className="text-[11px] text-[#B6B8C3] leading-snug">
                  Anyone can view your photos, clips, and followers.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIsPrivate(true)}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  isPrivate
                    ? 'border-brand-blue bg-brand-blue/15 shadow-[0_0_20px_rgba(121,134,203,0.25)]'
                    : 'border-white/10 bg-white/5 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Lock className="w-4 h-4 text-brand-blue" />
                    <span>Private</span>
                  </div>
                  {isPrivate && <Check className="w-4 h-4 text-brand-blue" />}
                </div>
                <p className="text-[11px] text-[#B6B8C3] leading-snug">
                  Only approved followers can view your content.
                </p>
              </button>
            </div>
          </div>

          {/* Full Name */}
          <div>
            <label className="block text-xs font-semibold text-white mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              placeholder="Your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full bg-[#18133C] border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
            />
          </div>

          {/* Bio (Optional, no default hardcoding) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-white">
                Bio <span className="text-[#8E92B2] font-normal">(optional)</span>
              </label>
              <span className="text-[11px] text-[#8E92B2]">{bio.length}/150</span>
            </div>
            <textarea
              rows={3}
              maxLength={150}
              placeholder="Write a bio to tell others about yourself..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full bg-[#18133C] border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3 text-xs sm:text-sm text-white placeholder:text-[#8E92B2] focus:outline-none resize-none"
            />
          </div>

          {/* Date of Birth — Interactive Calendar Date Picker */}
          <div>
            <label className="block text-xs font-semibold text-white mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-brand-blue" />
              <span>Date of Birth</span>
            </label>
            <div className="relative">
              <input
                type="date"
                max={new Date().toISOString().split('T')[0]}
                min="1920-01-01"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                className="w-full bg-[#18133C] border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3 text-xs sm:text-sm text-white focus:outline-none [color-scheme:dark] cursor-pointer"
              />
            </div>
            <p className="text-[11px] text-[#8E92B2] mt-1">
              Select your birth date on the calendar. Used for account recovery and safety.
            </p>
          </div>

          {/* Location / City (Where you live) — Google Maps Style Search Bar */}
          <div ref={locRef} className="relative">
            <label className="block text-xs font-semibold text-white mb-1.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brand-blue" />
                <span>Location / City (where you live)</span>
              </div>
              <button
                type="button"
                onClick={handleDetectLocation}
                disabled={detectingLoc}
                className="text-[11px] text-brand-blue hover:underline flex items-center gap-1 font-semibold disabled:opacity-50"
              >
                <Navigation className={`w-3 h-3 ${detectingLoc ? 'animate-spin' : ''}`} />
                <span>{detectingLoc ? 'Detecting...' : 'Detect location'}</span>
              </button>
            </label>

            {/* Google Maps Style Search Input Container */}
            <div className="relative flex items-center bg-[#18133C] border border-white/20 focus-within:border-brand-blue focus-within:ring-2 focus-within:ring-brand-blue/20 rounded-2xl shadow-inner transition-all">
              <Search className="w-4 h-4 text-brand-blue ml-3.5 shrink-0" />
              <input
                type="text"
                placeholder="Search city, district, or country (like Google Maps)..."
                value={location}
                onFocus={() => setLocFocused(true)}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setLocFocused(true);
                }}
                className="w-full bg-transparent px-3 py-3 text-xs sm:text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
              />
              {location && (
                <button
                  type="button"
                  onClick={() => {
                    setLocation('');
                    setLocSuggestions(searchCities(''));
                  }}
                  className="p-1 mr-2.5 rounded-full hover:bg-white/10 text-[#8E92B2] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Google Maps Autocomplete Suggestions Dropdown */}
            {locFocused && locSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#120F2E] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden divide-y divide-white/5 animate-in fade-in duration-150">
                <div className="px-3 py-1.5 bg-white/5 text-[10px] font-bold uppercase tracking-wider text-[#8E92B2] flex items-center justify-between">
                  <span>Suggested Locations</span>
                  <span className="text-brand-blue">Google Maps Index</span>
                </div>
                {locSuggestions.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setLocation(item.label);
                      setLocFocused(false);
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left hover:bg-white/10 transition-colors text-xs text-white"
                  >
                    <div className="w-7 h-7 rounded-xl bg-brand-blue/15 border border-brand-blue/30 flex items-center justify-center shrink-0">
                      <MapPin className="w-3.5 h-3.5 text-brand-blue" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white truncate">{item.city}</div>
                      <div className="text-[11px] text-[#8E92B2] truncate">
                        {item.region}, {item.country}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <p className="text-[11px] text-[#8E92B2] mt-1">
              ChitChat connects you with people in your area and local highlights.
            </p>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting || uploading}
            className="w-full py-3.5 rounded-full bg-brand-blue hover:bg-[#9BA8FF] text-brand-dark font-semibold text-sm transition-all shadow-lg mt-4 disabled:opacity-50"
          >
            {uploading
              ? 'Waiting for photo upload...'
              : submitting
              ? 'Saving Profile...'
              : 'Complete Profile Setup'}
          </button>
        </form>
      </div>
    </div>
  );
};

