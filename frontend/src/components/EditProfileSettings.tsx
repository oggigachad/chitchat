import { sessionToken } from '../lib/session';
import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  User,
  Bell,
  Lock,
  Star,
  Ban,
  Radio,
  CheckCircle2,
  X,
  Camera,
  Shield,
  Activity,
  Sliders,
  Check,
  AlertCircle,
  Archive,
  Trash2,
  RotateCcw,
  Image as ImageIcon,
  Calendar,
  MapPin,
  Navigation,
} from 'lucide-react';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import { searchCities, detectCurrentCity, CityItem } from '../lib/cities';

interface EditProfileSettingsProps {
  token: string;
  currentUser: any;
  onUserUpdated: (user: any) => void;
  onClose: () => void;
}

type SettingsSubTab =
  | 'edit_profile'
  | 'notifications'
  | 'privacy'
  | 'close_friends'
  | 'blocked'
  | 'story_live'
  | 'archive';

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}> = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`w-12 h-6 rounded-full transition-colors duration-200 relative shrink-0 cursor-pointer focus:outline-none ${
      disabled ? 'opacity-40 cursor-not-allowed' : ''
    } ${checked ? 'bg-[#5051F9]' : 'bg-white/20'}`}
  >
    <div
      className={`w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200 ease-in-out absolute top-0.5 left-0.5 ${
        checked ? 'translate-x-6' : 'translate-x-0'
      }`}
    />
  </button>
);

export const EditProfileSettings: React.FC<EditProfileSettingsProps> = ({
  token,
  currentUser,
  onUserUpdated,
  onClose,
}) => {
  const [selectedSubTab, setSelectedSubTab] = useState<SettingsSubTab>('edit_profile');
  const [searchSidebar, setSearchSidebar] = useState('');

  // Form State for Edit Profile (NO emojis!)
  const [fullName, setFullName] = useState(currentUser.fullName || currentUser.full_name || '');
  const [username, setUsername] = useState(currentUser.username || '');
  const [website, setWebsite] = useState(currentUser.website || '');
  const [location, setLocation] = useState(currentUser.location || '');
  const [birthday, setBirthday] = useState(currentUser.birthday || '');
  const [locSuggestions, setLocSuggestions] = useState<CityItem[]>([]);
  const [locFocused, setLocFocused] = useState<boolean>(false);
  const [detectingLoc, setDetectingLoc] = useState<boolean>(false);
  const [bio, setBio] = useState(currentUser.bio ? currentUser.bio.replace(/[\u{10000}-\u{10ffff}\u{2600}-\u{27bf}\u{2300}-\u{23ff}\u{2b50}\u{2b55}\u{200d}\u{fe0f}]/gu, '').trim() : '');
  const [isPrivate, setIsPrivate] = useState<boolean>(currentUser.isPrivate ?? currentUser.is_private ?? false);
  const [gender, setGender] = useState('Prefer not to say');
  const [avatarUrl, setAvatarUrl] = useState(getSafeAvatar(currentUser.avatar || currentUser.avatarUrl));
  const [showThreadsBadge, setShowThreadsBadge] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);

  const locRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (currentUser) {
      setFullName(currentUser.fullName || currentUser.username || '');
      setUsername(currentUser.username || '');
      setLocation(currentUser.location || '');
      setBirthday(currentUser.birthday || '');
      setBio(currentUser.bio ? currentUser.bio.replace(/[\u{10000}-\u{10ffff}\u{2600}-\u{27bf}\u{2300}-\u{23ff}\u{2b50}\u{2b55}\u{200d}\u{fe0f}]/gu, '').trim() : '');
      setIsPrivate(currentUser.isPrivate ?? currentUser.is_private ?? false);
      setAvatarUrl(getSafeAvatar(currentUser.avatar || currentUser.avatarUrl));
    }
  }, [currentUser]);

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

  // Notification Toggles State
  const [pauseAllNotifications, setPauseAllNotifications] = useState(false);
  const [postNotifications, setPostNotifications] = useState(true);
  const [followNotifications, setFollowNotifications] = useState(true);
  const [messageNotifications, setMessageNotifications] = useState(true);

  // Privacy & Activity State
  const [activityStatus, setActivityStatus] = useState(true);

  // Story & Live State
  const [saveToArchive, setSaveToArchive] = useState(true);
  const [allowSharing, setAllowSharing] = useState(true);
  const [repliesPolicy, setRepliesPolicy] = useState<'everyone' | 'following' | 'off'>('everyone');

  // Archive State
  const [archiveType, setArchiveType] = useState<'stories' | 'posts'>('stories');
  const [archivedStories, setArchivedStories] = useState<any[]>([]);
  const [archivedPosts, setArchivedPosts] = useState<any[]>([]);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [selectedArchiveItem, setSelectedArchiveItem] = useState<any | null>(null);

  // Blocked & Close Friends State
  const [blockedUsers, setBlockedUsers] = useState<any[]>(currentUser.blockedUsers || currentUser.blocked_users || []);
  const [closeFriends, setCloseFriends] = useState<string[]>([]);
  const [friendSearch, setFriendSearch] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const getAuthToken = () => token || sessionToken() || '';

  const fetchArchiveData = async (type: 'stories' | 'posts') => {
    const effectiveToken = getAuthToken();
    if (!effectiveToken) return;
    setLoadingArchive(true);
    try {
      if (type === 'stories') {
        const res = await fetch('/api/archive/stories', {
          headers: { Authorization: `Bearer ${effectiveToken}` },
        });
        const data = await res.json();
        if (res.ok) {
          setArchivedStories(data.stories || []);
        }
      } else {
        const res = await fetch('/api/archive/posts', {
          headers: { Authorization: `Bearer ${effectiveToken}` },
        });
        const data = await res.json();
        if (res.ok) {
          setArchivedPosts(data.posts || []);
        }
      }
    } catch {
      // quiet fallback
    } finally {
      setLoadingArchive(false);
    }
  };

  useEffect(() => {
    if (selectedSubTab === 'archive') {
      fetchArchiveData(archiveType);
    }
  }, [selectedSubTab, archiveType]);

  const handleUnarchivePost = async (postId: string) => {
    const effectiveToken = getAuthToken();
    try {
      const res = await fetch(`/api/social/posts/${postId}/archive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${effectiveToken}`,
        },
        body: JSON.stringify({ action: 'unarchive' }),
      });
      if (res.ok) {
        setArchivedPosts((prev) => prev.filter((p) => p.id !== postId));
        setSelectedArchiveItem(null);
        showToast('Post restored to your profile', 'success');
      } else {
        showToast('Failed to unarchive post', 'error');
      }
    } catch {
      showToast('Network error while unarchiving post', 'error');
    }
  };

  const [pendingDelete, setPendingDelete] = useState<{ type: 'post' | 'story'; id: string } | null>(null);

  const executeDeletePost = async (postId: string) => {
    const effectiveToken = getAuthToken();
    try {
      const res = await fetch(`/api/social/posts/${postId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${effectiveToken}` },
      });
      if (res.ok) {
        setArchivedPosts((prev) => prev.filter((p) => p.id !== postId));
        setSelectedArchiveItem(null);
        showToast('Post permanently deleted', 'success');
      } else {
        showToast('Failed to delete post', 'error');
      }
    } catch {
      showToast('Network error while deleting post', 'error');
    }
  };

  const executeDeleteStory = async (storyId: string) => {
    const effectiveToken = getAuthToken();
    try {
      const res = await fetch(`/api/social/stories/${storyId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${effectiveToken}` },
      });
      if (res.ok) {
        setArchivedStories((prev) => prev.filter((s) => s.id !== storyId));
        setSelectedArchiveItem(null);
        showToast('Story deleted from archive', 'success');
      } else {
        showToast('Failed to delete story', 'error');
      }
    } catch {
      showToast('Network error while deleting story', 'error');
    }
  };

  const handleDeletePost = (postId: string) => {
    setPendingDelete({ type: 'post', id: postId });
  };

  const handleDeleteStory = (storyId: string) => {
    setPendingDelete({ type: 'story', id: storyId });
  };

  // Avatar upload directly to MinIO container & save to profile
  const handleAvatarChange = async (file?: File) => {
    if (!file) return;
    const effectiveToken = getAuthToken();
    setUploadingAvatar(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${effectiveToken}` },
        body: formData,
      });
      const data = await res.json();
      if (res.ok && data.file?.url) {
        setAvatarUrl(data.file.url);
        // Automatically save to profile in DB
        const updateRes = await fetch('/api/users/profile', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${effectiveToken}`,
          },
          body: JSON.stringify({ avatarUrl: data.file.url }),
        });
        const updateData = await updateRes.json();
        if (updateRes.ok && updateData.user) {
          onUserUpdated(updateData.user);
          showToast('Profile photo updated successfully!', 'success');
        }
      } else {
        showToast(data.error || 'Failed to upload photo', 'error');
      }
    } catch {
      showToast('Network error while uploading photo', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setUsernameError('');

    const effectiveToken = getAuthToken();
    if (!effectiveToken) {
      showToast('Authentication session missing. Please sign in again.', 'error');
      setSaving(false);
      return;
    }

    const cleanBio = bio.replace(/[\u{10000}-\u{10ffff}\u{2600}-\u{27bf}\u{2300}-\u{23ff}\u{2b50}\u{2b55}\u{200d}\u{fe0f}]/gu, '').trim();

    // Check username availability if changed
    if (username.toLowerCase() !== currentUser.username.toLowerCase()) {
      try {
        const checkRes = await fetch(`/api/users/check-username?username=${encodeURIComponent(username.trim())}`);
        const checkData = await checkRes.json();
        if (!checkData.available) {
          setUsernameError('This username is already taken. Try one of the suggestions below:');
          setUsernameSuggestions(Array.isArray(checkData.suggestions) ? checkData.suggestions : []);
          setSaving(false);
          return;
        }
        setUsernameSuggestions([]);
      } catch {
        // proceed
      }
    }

    try {
      const res = await fetch('/api/users/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${effectiveToken}`,
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim(),
          bio: cleanBio,
          location: location.trim(),
          birthday: birthday.trim(),
          avatarUrl,
          isPrivate,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onUserUpdated(data.user);
        showToast('Profile updated successfully!', 'success');
      } else {
        showToast(data.error || 'Failed to update profile', 'error');
      }
    } catch {
      showToast('Network error while saving profile. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePrivate = async (newVal: boolean) => {
    setIsPrivate(newVal);
    const effectiveToken = getAuthToken();
    if (!effectiveToken) {
      showToast('Authentication session missing. Please sign in again.', 'error');
      setIsPrivate(!newVal);
      return;
    }

    try {
      const res = await fetch('/api/users/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${effectiveToken}`,
        },
        body: JSON.stringify({ isPrivate: newVal }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onUserUpdated(data.user);
        showToast(`Account is now ${newVal ? 'Private' : 'Public'}`, 'success');
      } else {
        setIsPrivate(!newVal);
        showToast(data.error || 'Failed to update privacy status', 'error');
      }
    } catch {
      setIsPrivate(!newVal);
      showToast('Could not sync privacy preference', 'error');
    }
  };

  const menuItems = [
    { id: 'edit_profile' as const, label: 'Edit Profile', icon: User, section: 'How you use ChitChat' },
    { id: 'notifications' as const, label: 'Notifications', icon: Bell, section: 'How you use ChitChat' },
    { id: 'archive' as const, label: 'Archive', icon: Archive, section: 'How you use ChitChat' },
    { id: 'privacy' as const, label: 'Account privacy', icon: Lock, section: 'Who can see your content' },
    { id: 'close_friends' as const, label: 'Close Friends', icon: Star, section: 'Who can see your content' },
    { id: 'blocked' as const, label: 'Blocked', icon: Ban, section: 'Who can see your content' },
    { id: 'story_live' as const, label: 'Story, live and location', icon: Radio, section: 'Who can see your content' },
  ];

  const filteredMenuItems = menuItems.filter((item) =>
    item.label.toLowerCase().includes(searchSidebar.toLowerCase())
  );

  return (
    <div className="w-full h-full min-h-[calc(100vh-2.5rem)] bg-[#110D2C]/95 backdrop-blur-2xl border border-white/10 rounded-3xl overflow-hidden shadow-2xl flex flex-col md:flex-row text-white">
      {/* Left Settings Sub-Sidebar (Matching Screenshot) */}
      <div className="w-full md:w-64 border-r border-white/10 bg-[#0C0824]/80 p-5 space-y-6 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight text-white">Settings</h2>
          <button
            onClick={onClose}
            className="md:hidden p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#8E92B2] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search"
            value={searchSidebar}
            onChange={(e) => setSearchSidebar(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-2xl pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
          />
        </div>

        {/* Menu Groups */}
        <div className="space-y-5 text-xs">
          {/* Your Account */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-[#8E92B2]">Your account</span>
            <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1 cursor-pointer hover:bg-white/10 transition-colors">
              <div className="font-bold text-white flex items-center gap-1.5">
                <span className="text-brand-blue font-mono text-sm">∞</span> biasloop Account
              </div>
              <p className="text-[10px] text-[#8E92B2] leading-relaxed">
                Password, security, personal details, cross-profile experiences, ad preferences
              </p>
            </div>
          </div>

          {/* Group 1: How you use ChitChat */}
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-[#8E92B2]">How you use ChitChat</span>
            <button type="button" title="Drive" className="block p-3 font-semibold hover:bg-white/10 rounded-xl" onClick={()=>{
              history.pushState({},'', '/drive'); window.dispatchEvent(new PopStateEvent('popstate'));
            }}>Cloud Drive</button>
            {filteredMenuItems
              .filter((m) => m.section === 'How you use ChitChat')
              .map((item) => {
                const Icon = item.icon;
                const active = selectedSubTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedSubTab(item.id)}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left font-semibold transition-colors ${
                      active
                        ? 'bg-white/10 text-white border border-white/10 shadow-sm'
                        : 'text-[#B6B8C3] hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-white" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>

          {/* Group 2: Who can see your content */}
          <div className="space-y-1">
            <span className="text-[11px] font-semibold text-[#8E92B2]">Who can see your content</span>
            {filteredMenuItems
              .filter((m) => m.section === 'Who can see your content')
              .map((item) => {
                const Icon = item.icon;
                const active = selectedSubTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedSubTab(item.id)}
                    className={`w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      active
                        ? 'bg-white/10 text-white font-semibold border border-white/10 shadow-sm'
                        : 'text-[#B6B8C3] hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Right Content Panel - Full Space Utilization */}
      <div className="flex-1 p-6 sm:p-10 overflow-y-auto">
        {/* SUBTAB 1: EDIT PROFILE */}
        {selectedSubTab === 'edit_profile' && (
          <div className="w-full max-w-4xl mx-auto space-y-7 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-xl font-bold text-white">Edit Profile</h2>
              <button
                onClick={onClose}
                className="hidden md:block p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Profile Photo Card */}
            <div className="p-4 rounded-3xl bg-white/5 border border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="relative group">
                  <img
                    src={getSafeAvatar(avatarUrl)}
                    alt={username}
                    onError={onAvatarError}
                    className="w-14 h-14 rounded-full object-cover border-2 border-white/20"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-white" />
                  </div>
                </div>
                <div>
                  <div className="text-sm font-bold text-white">{username}</div>
                  <div className="text-xs text-[#B6B8C3]">{fullName || username}</div>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleAvatarChange(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-2xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-50 transition-all shadow-md flex items-center gap-1.5"
              >
                {uploadingAvatar ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-brand-dark border-t-transparent rounded-full animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  'Change photo'
                )}
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-6">
              {/* Full Name */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#B6B8C3]">Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-[#18133E] border border-white/15 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                />
              </div>

              {/* Username Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#B6B8C3]">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (usernameError) setUsernameError('');
                    if (usernameSuggestions.length) setUsernameSuggestions([]);
                  }}
                  className="w-full bg-[#18133E] border border-white/15 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                />
                {usernameError && <p className="text-xs text-rose-400 font-semibold">{usernameError}</p>}
                {usernameSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {usernameSuggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => {
                          setUsername(sug);
                          setUsernameError('');
                          setUsernameSuggestions([]);
                        }}
                        className="px-3 py-1 rounded-full bg-brand-blue/15 hover:bg-brand-blue/30 border border-brand-blue/40 text-xs font-semibold text-brand-blue transition-colors"
                      >
                        @{sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Date of Birth — Calendar Date Picker */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#B6B8C3] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-brand-blue" />
                  <span>Date of Birth</span>
                </label>
                <input
                  type="date"
                  max={new Date().toISOString().split('T')[0]}
                  min="1920-01-01"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  className="w-full bg-[#18133E] border border-white/15 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-brand-blue [color-scheme:dark] cursor-pointer"
                />
                <p className="text-[11px] text-[#8E92B2] leading-relaxed">
                  Used for account recovery and personalized celebrations.
                </p>
              </div>

              {/* Website */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#B6B8C3]">Website</label>
                <input
                  type="text"
                  placeholder="Website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full bg-[#18133E] border border-white/15 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
                />
                <p className="text-[11px] text-[#8E92B2] leading-relaxed">
                  Editing your links is only available on mobile. Visit the ChitChat app and edit your profile to change the websites in your bio.
                </p>
              </div>

              {/* Location — Google Maps Style Search Bar */}
              <div ref={locRef} className="space-y-1.5 relative">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#B6B8C3] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-brand-blue" />
                    <span>Location / City (where you live)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleDetectLocation}
                    disabled={detectingLoc}
                    className="text-[11px] text-brand-blue hover:underline flex items-center gap-1 font-semibold disabled:opacity-50"
                  >
                    <Navigation className={`w-3 h-3 ${detectingLoc ? 'animate-spin' : ''}`} />
                    <span>{detectingLoc ? 'Detecting...' : 'Detect location'}</span>
                  </button>
                </div>

                <div className="relative flex items-center bg-[#18133E] border border-white/15 focus-within:border-brand-blue focus-within:ring-2 focus-within:ring-brand-blue/20 rounded-2xl transition-all">
                  <Search className="w-4 h-4 text-brand-blue ml-4 shrink-0" />
                  <input
                    type="text"
                    placeholder="Search city, district, or country (like Google Maps)..."
                    value={location}
                    onFocus={() => setLocFocused(true)}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      setLocFocused(true);
                    }}
                    className="w-full bg-transparent px-3 py-3 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
                  />
                  {location && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocation('');
                        setLocSuggestions(searchCities(''));
                      }}
                      className="p-1 mr-3 rounded-full hover:bg-white/10 text-[#8E92B2] hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Autocomplete Dropdown */}
                {locFocused && locSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#120F2E] border border-white/15 rounded-2xl shadow-2xl z-50 overflow-hidden divide-y divide-white/5 animate-in fade-in duration-150">
                    <div className="px-3.5 py-1.5 bg-white/5 text-[10px] font-bold uppercase tracking-wider text-[#8E92B2] flex items-center justify-between">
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
                        className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-white/10 transition-colors text-xs text-white"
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

                <p className="text-[11px] text-[#8E92B2] leading-relaxed">
                  Used for location-based suggestions and nearby discovery.
                </p>
              </div>

              {/* Bio with counter (NO EMOJIS) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#B6B8C3]">Bio</label>
                  <span className="text-[11px] text-[#8E92B2]">{bio.length} / 150</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={150}
                  value={bio}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/[\u{10000}-\u{10ffff}\u{2600}-\u{27bf}\u{2300}-\u{23ff}\u{2b50}\u{2b55}\u{200d}\u{fe0f}]/gu, '');
                    setBio(clean);
                  }}
                  placeholder="Share a short bio..."
                  className="w-full bg-[#18133E] border border-white/15 rounded-2xl p-4 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue leading-relaxed resize-none"
                />
              </div>

              {/* Gender Dropdown */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#B6B8C3]">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full bg-[#18133E] border border-white/15 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-brand-blue"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Custom">Custom</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>

              {/* Private Account Toggle */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="space-y-0.5 pr-4">
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <Lock className="w-4 h-4 text-brand-blue" />
                    <span>Private Account</span>
                  </div>
                  <div className="text-[11px] text-[#8E92B2] leading-relaxed">
                    When your account is private, only followers you approve can see your photos, ChitClips, and profile details.
                  </div>
                </div>
                <ToggleSwitch checked={isPrivate} onChange={handleTogglePrivate} />
              </div>

              {/* Show Threads badge Toggle (Matches Image 1) */}
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="space-y-0.5 pr-4">
                  <div className="text-sm font-semibold text-white">Show Threads badge</div>
                  <div className="text-[11px] text-[#8E92B2]">Display your connected threads handle on profile</div>
                </div>
                <ToggleSwitch
                  checked={showThreadsBadge}
                  onChange={(val) => {
                    setShowThreadsBadge(val);
                    showToast(`Threads badge ${val ? 'enabled' : 'disabled'}`, 'info');
                  }}
                />
              </div>

              {/* Submit Button */}
              <div className="pt-2 flex items-center gap-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-8 py-3 rounded-2xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-40 shadow-lg transition-all"
                >
                  {saving ? 'Saving...' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* SUBTAB 2: NOTIFICATIONS */}
        {selectedSubTab === 'notifications' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-xl font-bold text-white">Notifications</h2>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-white">Pause all</div>
                  <div className="text-xs text-[#8E92B2]">Temporarily pause all push and in-app notifications</div>
                </div>
                <ToggleSwitch
                  checked={pauseAllNotifications}
                  onChange={(val) => {
                    setPauseAllNotifications(val);
                    showToast(`Notifications ${val ? 'paused' : 'active'}`, 'info');
                  }}
                />
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-white">Posts, stories and comments</div>
                  <div className="text-xs text-[#8E92B2]">Receive alerts when people interact with your posts</div>
                </div>
                <ToggleSwitch
                  checked={postNotifications}
                  onChange={(val) => {
                    setPostNotifications(val);
                    showToast('Post notifications updated', 'info');
                  }}
                />
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-white">Following and followers</div>
                  <div className="text-xs text-[#8E92B2]">Alerts when someone follows you or accepts a request</div>
                </div>
                <ToggleSwitch
                  checked={followNotifications}
                  onChange={(val) => {
                    setFollowNotifications(val);
                    showToast('Follow notifications updated', 'info');
                  }}
                />
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-white">Direct Messages & Calls</div>
                  <div className="text-xs text-[#8E92B2]">Alerts for new messages and incoming voice/video calls</div>
                </div>
                <ToggleSwitch
                  checked={messageNotifications}
                  onChange={(val) => {
                    setMessageNotifications(val);
                    showToast('Direct message notifications updated', 'info');
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* SUBTAB 7: ARCHIVE */}
        {selectedSubTab === 'archive' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-brand-blue" />
                <h2 className="text-xl font-bold text-white">Archive</h2>
              </div>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segment Toggle */}
            <div className="flex items-center gap-2 p-1 bg-white/5 border border-white/10 rounded-2xl">
              <button
                type="button"
                onClick={() => setArchiveType('stories')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  archiveType === 'stories'
                    ? 'bg-brand-blue text-brand-dark shadow-md'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                <span>Stories Archive</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {archivedStories.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setArchiveType('posts')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  archiveType === 'posts'
                    ? 'bg-brand-blue text-brand-dark shadow-md'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                <span>Posts Archive</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {archivedPosts.length}
                </span>
              </button>
            </div>

            <p className="text-[11px] text-[#8E92B2]">
              {archiveType === 'stories'
                ? 'Only you can see the stories in your archive once they expire after 24 hours.'
                : 'Posts you archive are visible only to you and hidden from your profile and followers.'}
            </p>

            {loadingArchive ? (
              <div className="grid grid-cols-3 gap-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="aspect-[4/5] rounded-2xl bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : archiveType === 'stories' ? (
              archivedStories.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                  <Archive className="w-8 h-8 text-brand-blue mx-auto opacity-60" />
                  <p className="text-xs font-semibold text-white">No archived stories</p>
                  <p className="text-[11px] text-[#8E92B2]">
                    When your stories expire, they will be safely preserved here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {archivedStories.map((story) => {
                    const storyDate = new Date(story.createdAt || story.created_at || Date.now());
                    const dateLabel = storyDate.toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    });
                    return (
                      <div
                        key={story.id}
                        onClick={() => setSelectedArchiveItem({ type: 'story', data: story })}
                        className="group relative aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 bg-black/40 cursor-pointer hover:border-brand-blue/50 transition-all shadow-md"
                      >
                        {story.mediaUrl ? (
                          story.mediaType === 'video' ? (
                            <video
                              src={story.mediaUrl}
                              className="w-full h-full object-cover"
                              muted
                              playsInline
                            />
                          ) : (
                            <img
                              src={story.mediaUrl}
                              alt="Story"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )
                        ) : (
                          <div
                            className="w-full h-full p-4 flex items-center justify-center text-center text-xs font-semibold"
                            style={{
                              background: story.bgGradient || 'linear-gradient(135deg, #5051F9, #DF49A6)',
                              color: story.textColor || '#FFFFFF',
                            }}
                          >
                            <span className="line-clamp-4">{story.textContent || 'Story'}</span>
                          </div>
                        )}

                        {/* Date Chip */}
                        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-bold text-white flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-brand-blue" />
                          <span>{dateLabel}</span>
                        </div>

                        {/* Hover Overlay */}
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteStory(story.id);
                            }}
                            className="p-2 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white transition-colors"
                            title="Delete permanently"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : archivedPosts.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                <Archive className="w-8 h-8 text-brand-blue mx-auto opacity-60" />
                <p className="text-xs font-semibold text-white">No archived posts</p>
                <p className="text-[11px] text-[#8E92B2]">
                  Posts you choose to archive will appear here, invisible to others until restored.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {archivedPosts.map((post) => {
                  const media = post.mediaUrls?.[0] || post.media_urls?.[0] || post.thumbnailUrl || '';
                  return (
                    <div
                      key={post.id}
                      className="group relative aspect-square rounded-2xl overflow-hidden border border-white/10 bg-black/40 shadow-md"
                    >
                      {media ? (
                        post.isVideo ? (
                          <video src={media} className="w-full h-full object-cover" muted playsInline />
                        ) : (
                          <img
                            src={media}
                            alt="Archived Post"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )
                      ) : (
                        <div className="w-full h-full p-4 bg-white/5 flex items-center justify-center text-center text-xs text-white">
                          <span className="line-clamp-3">{post.caption || 'Archived Post'}</span>
                        </div>
                      )}

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-3">
                        <button
                          type="button"
                          onClick={() => handleUnarchivePost(post.id)}
                          className="w-full py-1.5 px-3 rounded-xl bg-brand-blue hover:bg-brand-blue/90 text-brand-dark font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Show on profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post.id)}
                          className="w-full py-1.5 px-3 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Selected Archive Item Modal Preview */}
        {selectedArchiveItem && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
            onClick={() => setSelectedArchiveItem(null)}
          >
            <div
              className="relative max-w-sm w-full bg-[#110D2C] border border-white/20 rounded-3xl overflow-hidden shadow-2xl space-y-4 p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Archived Story
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedArchiveItem(null)}
                  className="p-1 rounded-full hover:bg-white/10 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="aspect-[9/16] rounded-2xl overflow-hidden bg-black/60 border border-white/10 flex items-center justify-center">
                {selectedArchiveItem.data.mediaUrl ? (
                  selectedArchiveItem.data.mediaType === 'video' ? (
                    <video
                      src={selectedArchiveItem.data.mediaUrl}
                      controls
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={selectedArchiveItem.data.mediaUrl}
                      alt="Story"
                      className="w-full h-full object-cover"
                    />
                  )
                ) : (
                  <div
                    className="w-full h-full p-6 flex items-center justify-center text-center font-semibold text-sm"
                    style={{
                      background:
                        selectedArchiveItem.data.bgGradient ||
                        'linear-gradient(135deg, #5051F9, #DF49A6)',
                      color: selectedArchiveItem.data.textColor || '#FFFFFF',
                    }}
                  >
                    {selectedArchiveItem.data.textContent}
                  </div>
                )}
              </div>

              {selectedArchiveItem.data.caption && (
                <p className="text-xs text-white/90 px-1">{selectedArchiveItem.data.caption}</p>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => handleDeleteStory(selectedArchiveItem.data.id)}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Story</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedArchiveItem(null)}
                  className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

{/* SUBTAB 3: ACCOUNT PRIVACY */}
        {selectedSubTab === 'privacy' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-xl font-bold text-white">Account Privacy</h2>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="space-y-1 pr-4">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <Lock className="w-4 h-4 text-brand-blue" />
                    Private Account
                  </div>
                  <p className="text-xs text-[#8E92B2] leading-relaxed">
                    When your account is private, only people you approve can see your photos and videos. Your existing followers won't be affected.
                  </p>
                </div>
                <ToggleSwitch checked={isPrivate} onChange={handleTogglePrivate} />
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="space-y-1 pr-4">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <Activity className="w-4 h-4 text-brand-blue" />
                    Activity Status
                  </div>
                  <p className="text-xs text-[#8E92B2] leading-relaxed">
                    Allow accounts you follow and anyone you message to see when you were last active on ChitChat.
                  </p>
                </div>
                <ToggleSwitch
                  checked={activityStatus}
                  onChange={(val) => {
                    setActivityStatus(val);
                    showToast(`Activity status ${val ? 'shown' : 'hidden'}`, 'info');
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* SUBTAB 7: ARCHIVE */}
        {selectedSubTab === 'archive' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-brand-blue" />
                <h2 className="text-xl font-bold text-white">Archive</h2>
              </div>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segment Toggle */}
            <div className="flex items-center gap-2 p-1 bg-white/5 border border-white/10 rounded-2xl">
              <button
                type="button"
                onClick={() => setArchiveType('stories')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  archiveType === 'stories'
                    ? 'bg-brand-blue text-brand-dark shadow-md'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                <span>Stories Archive</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {archivedStories.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setArchiveType('posts')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  archiveType === 'posts'
                    ? 'bg-brand-blue text-brand-dark shadow-md'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                <span>Posts Archive</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {archivedPosts.length}
                </span>
              </button>
            </div>

            <p className="text-[11px] text-[#8E92B2]">
              {archiveType === 'stories'
                ? 'Only you can see the stories in your archive once they expire after 24 hours.'
                : 'Posts you archive are visible only to you and hidden from your profile and followers.'}
            </p>

            {loadingArchive ? (
              <div className="grid grid-cols-3 gap-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="aspect-[4/5] rounded-2xl bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : archiveType === 'stories' ? (
              archivedStories.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                  <Archive className="w-8 h-8 text-brand-blue mx-auto opacity-60" />
                  <p className="text-xs font-semibold text-white">No archived stories</p>
                  <p className="text-[11px] text-[#8E92B2]">
                    When your stories expire, they will be safely preserved here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {archivedStories.map((story) => {
                    const storyDate = new Date(story.createdAt || story.created_at || Date.now());
                    const dateLabel = storyDate.toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    });
                    return (
                      <div
                        key={story.id}
                        onClick={() => setSelectedArchiveItem({ type: 'story', data: story })}
                        className="group relative aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 bg-black/40 cursor-pointer hover:border-brand-blue/50 transition-all shadow-md"
                      >
                        {story.mediaUrl ? (
                          story.mediaType === 'video' ? (
                            <video
                              src={story.mediaUrl}
                              className="w-full h-full object-cover"
                              muted
                              playsInline
                            />
                          ) : (
                            <img
                              src={story.mediaUrl}
                              alt="Story"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )
                        ) : (
                          <div
                            className="w-full h-full p-4 flex items-center justify-center text-center text-xs font-semibold"
                            style={{
                              background: story.bgGradient || 'linear-gradient(135deg, #5051F9, #DF49A6)',
                              color: story.textColor || '#FFFFFF',
                            }}
                          >
                            <span className="line-clamp-4">{story.textContent || 'Story'}</span>
                          </div>
                        )}

                        {/* Date Chip */}
                        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-bold text-white flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-brand-blue" />
                          <span>{dateLabel}</span>
                        </div>

                        {/* Hover Overlay */}
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteStory(story.id);
                            }}
                            className="p-2 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white transition-colors"
                            title="Delete permanently"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : archivedPosts.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                <Archive className="w-8 h-8 text-brand-blue mx-auto opacity-60" />
                <p className="text-xs font-semibold text-white">No archived posts</p>
                <p className="text-[11px] text-[#8E92B2]">
                  Posts you choose to archive will appear here, invisible to others until restored.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {archivedPosts.map((post) => {
                  const media = post.mediaUrls?.[0] || post.media_urls?.[0] || post.thumbnailUrl || '';
                  return (
                    <div
                      key={post.id}
                      className="group relative aspect-square rounded-2xl overflow-hidden border border-white/10 bg-black/40 shadow-md"
                    >
                      {media ? (
                        post.isVideo ? (
                          <video src={media} className="w-full h-full object-cover" muted playsInline />
                        ) : (
                          <img
                            src={media}
                            alt="Archived Post"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )
                      ) : (
                        <div className="w-full h-full p-4 bg-white/5 flex items-center justify-center text-center text-xs text-white">
                          <span className="line-clamp-3">{post.caption || 'Archived Post'}</span>
                        </div>
                      )}

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-3">
                        <button
                          type="button"
                          onClick={() => handleUnarchivePost(post.id)}
                          className="w-full py-1.5 px-3 rounded-xl bg-brand-blue hover:bg-brand-blue/90 text-brand-dark font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Show on profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post.id)}
                          className="w-full py-1.5 px-3 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Selected Archive Item Modal Preview */}
        {selectedArchiveItem && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
            onClick={() => setSelectedArchiveItem(null)}
          >
            <div
              className="relative max-w-sm w-full bg-[#110D2C] border border-white/20 rounded-3xl overflow-hidden shadow-2xl space-y-4 p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Archived Story
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedArchiveItem(null)}
                  className="p-1 rounded-full hover:bg-white/10 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="aspect-[9/16] rounded-2xl overflow-hidden bg-black/60 border border-white/10 flex items-center justify-center">
                {selectedArchiveItem.data.mediaUrl ? (
                  selectedArchiveItem.data.mediaType === 'video' ? (
                    <video
                      src={selectedArchiveItem.data.mediaUrl}
                      controls
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={selectedArchiveItem.data.mediaUrl}
                      alt="Story"
                      className="w-full h-full object-cover"
                    />
                  )
                ) : (
                  <div
                    className="w-full h-full p-6 flex items-center justify-center text-center font-semibold text-sm"
                    style={{
                      background:
                        selectedArchiveItem.data.bgGradient ||
                        'linear-gradient(135deg, #5051F9, #DF49A6)',
                      color: selectedArchiveItem.data.textColor || '#FFFFFF',
                    }}
                  >
                    {selectedArchiveItem.data.textContent}
                  </div>
                )}
              </div>

              {selectedArchiveItem.data.caption && (
                <p className="text-xs text-white/90 px-1">{selectedArchiveItem.data.caption}</p>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => handleDeleteStory(selectedArchiveItem.data.id)}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Story</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedArchiveItem(null)}
                  className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

{/* SUBTAB 4: CLOSE FRIENDS */}
        {selectedSubTab === 'close_friends' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Star className="w-5 h-5 text-emerald-400" />
                Close Friends
              </h2>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#8E92B2] leading-relaxed">
              We don't send notifications when you edit your Close Friends list. Only users on this list can see your close friends stories and moments.
            </p>

            <div className="relative">
              <Search className="w-4 h-4 text-[#8E92B2] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search followers..."
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
                className="w-full bg-[#18133E] border border-white/15 rounded-2xl pl-9 pr-4 py-2.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
              />
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400">
                <Star className="w-5 h-5" />
              </div>
              <p className="text-xs text-white font-semibold">Your Close Friends list is ready</p>
              <p className="text-[11px] text-[#8E92B2]">
                Share exclusive stories that only members on this list can view.
              </p>
            </div>
          </div>
        )}

        {/* SUBTAB 5: BLOCKED */}
        {selectedSubTab === 'blocked' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Ban className="w-5 h-5 text-rose-400" />
                Blocked Accounts
              </h2>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {blockedUsers.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                <Shield className="w-8 h-8 text-brand-blue mx-auto opacity-70" />
                <p className="text-xs font-semibold text-white">No blocked accounts</p>
                <p className="text-[11px] text-[#8E92B2]">
                  You have not blocked any accounts yet. Blocked accounts won't be able to message you or see your profile.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {blockedUsers.map((u: any, idx: number) => (
                  <div key={idx} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-white">@{u.username || u}</span>
                    <button
                      onClick={() => {
                        setBlockedUsers((prev) => prev.filter((_, i) => i !== idx));
                        showToast(`Unblocked @${u.username || u}`, 'success');
                      }}
                      className="px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBTAB 6: STORY, LIVE AND LOCATION */}
        {selectedSubTab === 'story_live' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Radio className="w-5 h-5 text-brand-blue" />
                Story, Live and Location
              </h2>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-white">Save story to archive</div>
                  <div className="text-xs text-[#8E92B2]">Automatically save your stories so you can highlight them later</div>
                </div>
                <ToggleSwitch
                  checked={saveToArchive}
                  onChange={async (val) => {
                    setSaveToArchive(val);
                    try {
                      await fetch('/api/users/profile', {
                        method: 'PUT',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${getAuthToken()}`,
                        },
                        body: JSON.stringify({ saveStoryToArchive: val }),
                      });
                      showToast(`Story archive ${val ? 'enabled' : 'disabled'}`, 'success');
                    } catch {
                      showToast(`Story archive ${val ? 'enabled' : 'disabled'}`, 'info');
                    }
                  }}
                />
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-white">Allow sharing to story</div>
                  <div className="text-xs text-[#8E92B2]">Let other people share your posts to their stories</div>
                </div>
                <ToggleSwitch
                  checked={allowSharing}
                  onChange={async (val) => {
                    setAllowSharing(val);
                    try {
                      await fetch('/api/users/profile', {
                        method: 'PUT',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${getAuthToken()}`,
                        },
                        body: JSON.stringify({ allowSharingToStory: val }),
                      });
                      showToast(`Sharing ${val ? 'allowed' : 'restricted'}`, 'success');
                    } catch {
                      showToast(`Sharing ${val ? 'allowed' : 'restricted'}`, 'info');
                    }
                  }}
                />
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="text-sm font-bold text-white">Allow message replies to stories</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['everyone', 'following', 'off'] as const).map((opt) => (
                    <button
                      key={opt}
                      onClick={async () => {
                        setRepliesPolicy(opt);
                        try {
                          await fetch('/api/users/profile', {
                            method: 'PUT',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${getAuthToken()}`,
                            },
                            body: JSON.stringify({ storyRepliesPolicy: opt }),
                          });
                          showToast(`Story replies set to ${opt}`, 'success');
                        } catch {
                          showToast(`Story replies set to ${opt}`, 'info');
                        }
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold capitalize border transition-all ${
                        repliesPolicy === opt
                          ? 'bg-brand-blue text-brand-dark border-brand-blue'
                          : 'bg-white/5 text-[#B6B8C3] border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUBTAB 7: ARCHIVE */}
        {selectedSubTab === 'archive' && (
          <div className="w-full max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-brand-blue" />
                <h2 className="text-xl font-bold text-white">Archive</h2>
              </div>
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Segment Toggle */}
            <div className="flex items-center gap-2 p-1 bg-white/5 border border-white/10 rounded-2xl">
              <button
                type="button"
                onClick={() => setArchiveType('stories')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  archiveType === 'stories'
                    ? 'bg-brand-blue text-brand-dark shadow-md'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                <span>Stories Archive</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {archivedStories.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setArchiveType('posts')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
                  archiveType === 'posts'
                    ? 'bg-brand-blue text-brand-dark shadow-md'
                    : 'text-[#B6B8C3] hover:text-white'
                }`}
              >
                <span>Posts Archive</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/20">
                  {archivedPosts.length}
                </span>
              </button>
            </div>

            <p className="text-[11px] text-[#8E92B2]">
              {archiveType === 'stories'
                ? 'Only you can see the stories in your archive once they expire after 24 hours.'
                : 'Posts you archive are visible only to you and hidden from your profile and followers.'}
            </p>

            {loadingArchive ? (
              <div className="grid grid-cols-3 gap-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="aspect-[4/5] rounded-2xl bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : archiveType === 'stories' ? (
              archivedStories.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                  <Archive className="w-8 h-8 text-brand-blue mx-auto opacity-60" />
                  <p className="text-xs font-semibold text-white">No archived stories</p>
                  <p className="text-[11px] text-[#8E92B2]">
                    When your stories expire, they will be safely preserved here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {archivedStories.map((story) => {
                    const storyDate = new Date(story.createdAt || story.created_at || Date.now());
                    const dateLabel = storyDate.toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    });
                    return (
                      <div
                        key={story.id}
                        onClick={() => setSelectedArchiveItem({ type: 'story', data: story })}
                        className="group relative aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 bg-black/40 cursor-pointer hover:border-brand-blue/50 transition-all shadow-md"
                      >
                        {story.mediaUrl ? (
                          story.mediaType === 'video' ? (
                            <video
                              src={story.mediaUrl}
                              className="w-full h-full object-cover"
                              muted
                              playsInline
                            />
                          ) : (
                            <img
                              src={story.mediaUrl}
                              alt="Story"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          )
                        ) : (
                          <div
                            className="w-full h-full p-4 flex items-center justify-center text-center text-xs font-semibold"
                            style={{
                              background: story.bgGradient || 'linear-gradient(135deg, #5051F9, #DF49A6)',
                              color: story.textColor || '#FFFFFF',
                            }}
                          >
                            <span className="line-clamp-4">{story.textContent || 'Story'}</span>
                          </div>
                        )}

                        {/* Date Chip */}
                        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-bold text-white flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-brand-blue" />
                          <span>{dateLabel}</span>
                        </div>

                        {/* Hover Overlay */}
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteStory(story.id);
                            }}
                            className="p-2 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white transition-colors"
                            title="Delete permanently"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : archivedPosts.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
                <Archive className="w-8 h-8 text-brand-blue mx-auto opacity-60" />
                <p className="text-xs font-semibold text-white">No archived posts</p>
                <p className="text-[11px] text-[#8E92B2]">
                  Posts you choose to archive will appear here, invisible to others until restored.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {archivedPosts.map((post) => {
                  const media = post.mediaUrls?.[0] || post.media_urls?.[0] || post.thumbnailUrl || '';
                  return (
                    <div
                      key={post.id}
                      className="group relative aspect-square rounded-2xl overflow-hidden border border-white/10 bg-black/40 shadow-md"
                    >
                      {media ? (
                        post.isVideo ? (
                          <video src={media} className="w-full h-full object-cover" muted playsInline />
                        ) : (
                          <img
                            src={media}
                            alt="Archived Post"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )
                      ) : (
                        <div className="w-full h-full p-4 bg-white/5 flex items-center justify-center text-center text-xs text-white">
                          <span className="line-clamp-3">{post.caption || 'Archived Post'}</span>
                        </div>
                      )}

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-3">
                        <button
                          type="button"
                          onClick={() => handleUnarchivePost(post.id)}
                          className="w-full py-1.5 px-3 rounded-xl bg-brand-blue hover:bg-brand-blue/90 text-brand-dark font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Show on profile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post.id)}
                          className="w-full py-1.5 px-3 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Selected Archive Item Modal Preview */}
        {selectedArchiveItem && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
            onClick={() => setSelectedArchiveItem(null)}
          >
            <div
              className="relative max-w-sm w-full bg-[#110D2C] border border-white/20 rounded-3xl overflow-hidden shadow-2xl space-y-4 p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Archived Story
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedArchiveItem(null)}
                  className="p-1 rounded-full hover:bg-white/10 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="aspect-[9/16] rounded-2xl overflow-hidden bg-black/60 border border-white/10 flex items-center justify-center">
                {selectedArchiveItem.data.mediaUrl ? (
                  selectedArchiveItem.data.mediaType === 'video' ? (
                    <video
                      src={selectedArchiveItem.data.mediaUrl}
                      controls
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={selectedArchiveItem.data.mediaUrl}
                      alt="Story"
                      className="w-full h-full object-cover"
                    />
                  )
                ) : (
                  <div
                    className="w-full h-full p-6 flex items-center justify-center text-center font-semibold text-sm"
                    style={{
                      background:
                        selectedArchiveItem.data.bgGradient ||
                        'linear-gradient(135deg, #5051F9, #DF49A6)',
                      color: selectedArchiveItem.data.textColor || '#FFFFFF',
                    }}
                  >
                    {selectedArchiveItem.data.textContent}
                  </div>
                )}
              </div>

              {selectedArchiveItem.data.caption && (
                <p className="text-xs text-white/90 px-1">{selectedArchiveItem.data.caption}</p>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => handleDeleteStory(selectedArchiveItem.data.id)}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Story</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedArchiveItem(null)}
                  className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {pendingDelete && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPendingDelete(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#151136] border border-white/15 p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="text-sm font-bold text-white">
                Permanently delete this {pendingDelete.type}?
              </h4>
              <p className="text-xs text-[#B6B8C3]">
                This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = pendingDelete;
                    setPendingDelete(null);
                    if (target.type === 'post') {
                      executeDeletePost(target.id);
                    } else {
                      executeDeleteStory(target.id);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
