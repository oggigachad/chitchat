import { sessionToken } from '../lib/session';
import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import {
  Settings,
  Grid,
  Clapperboard,
  Bookmark,
  UserCheck,
  Plus,
  Camera,
  QrCode,
  CheckCircle2,
  Layers,
  Play,
  Heart,
  MessageCircle,
  X,
  Edit3,
  Lock,
  Music,
  ChevronLeft,
  Trash2,
  FolderPlus,
  MoreHorizontal,
  Ban,
  AlertTriangle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { HighlightModal } from './HighlightModal';
import { StoryViewerModal } from './StoryViewerModal';
import { CreateNoteModal } from './CreateNoteModal';
import { FollowersFollowingModal } from './FollowersFollowingModal';
import { showToast } from '../lib/toast';

interface UserProfileProps {
  token: string;
  currentUser: any;
  targetUsername?: string;
  users?: any[];
  posts?: any[];
  onOpenSettings: () => void;
  onOpenDirectMessage?: (user: any) => void;
  onOpenPostViewer?: (post: any) => void;
  onUserUpdated?: (user: any) => void;
  onNavigateUser?: (username: string) => void;
}

export const UserProfile: React.FC<UserProfileProps> = ({
  token,
  currentUser,
  targetUsername,
  users = [],
  posts = [],
  onOpenSettings,
  onOpenDirectMessage,
  onOpenPostViewer,
  onUserUpdated,
  onNavigateUser,
}) => {
  const [profileData, setProfileData] = useState<any>(null);
  const cleanTarget = (targetUsername || '').replace(/^@/, '').trim();
  const usernameToFetch = cleanTarget || currentUser.username;
  const isSelf = usernameToFetch.toLowerCase() === (currentUser.username || '').toLowerCase();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'posts' | 'chitclips' | 'saved' | 'tagged'>('posts');
  type RelationshipState = 'none' | 'following' | 'pending' | 'blocked';
  type ProfileOverlay =
    | { type: 'none' }
    | { type: 'qr' }
    | { type: 'user_menu' }
    | { type: 'highlight'; editing: any | null }
    | { type: 'story_viewer'; stories: any[] }
    | { type: 'note' }
    | { type: 'follow_list'; tab: 'followers' | 'following' }
    | { type: 'new_collection' }
    | { type: 'confirm_unfollow' };

  const [relationship, setRelationship] = useState<RelationshipState>('none');
  const [overlay, setOverlay] = useState<ProfileOverlay>({ type: 'none' });
  const [followersCount, setFollowersCount] = useState(0);
  const [highlights, setHighlights] = useState<any[]>([]);
  const [userNote, setUserNote] = useState<any | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savedPosts, setSavedPosts] = useState<any[]>([]);
  const [savedCollections, setSavedCollections] = useState<any[]>([]);
  const [savedAllPostsData, setSavedAllPostsData] = useState<any | null>(null);
  const [activeCollection, setActiveCollection] = useState<any | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadProfilePhoto = async (file?: File) => {
    if (!file) return;
    setUploadingPhoto(true);
    const formData = new FormData();
    formData.append('file', file);
    const effectiveToken = token || sessionToken() || '';
    try {
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${effectiveToken}` },
        body: formData,
      });
      const data = await res.json();
      if (res.ok && data.file?.url) {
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
          onUserUpdated?.(updateData.user);
          setProfileData((prev: any) => ({
            ...prev,
            avatar: data.file.url,
            avatarUrl: data.file.url,
          }));
          showToast('Profile photo updated successfully!', 'success');
        }
      } else {
        showToast(data.error || 'Photo upload failed', 'error');
      }
    } catch {
      showToast('Network error while uploading photo', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const [profileFailure, setProfileFailure] = useState('');
  const fetchProfile = async () => {
    setProfileFailure('');
    setLoading(true);
    const effectiveToken = token || sessionToken() || '';
    try {
      const res = await fetch(`/api/users/by-username/${usernameToFetch}`, {
        headers: { Authorization: `Bearer ${effectiveToken}` },
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setProfileData({
          ...data.user,
          posts: data.posts || [],
          postsCount: data.postsCount ?? (data.posts ? data.posts.length : 0),
          followingCount: data.followingCount ?? 0,
          isPrivate: data.isPrivate ?? false,
          hasActiveStory: data.hasActiveStory ?? false,
        });
        setRelationship(
          data.isBlocked
            ? 'blocked'
            : data.isFollowing
            ? 'following'
            : data.isPending
            ? 'pending'
            : 'none'
        );
        setFollowersCount(data.followersCount ?? 0);
        setUserNote(data.currentNote || data.user.currentNote || null);
      } else {
        setProfileFailure(res.status === 404 ? 'Profile not found' : 'Unable to load profile');
      }
    } catch {
      setProfileFailure('Unable to load profile');
    } finally {
      setLoading(false);
    }
  };

  const getAuthToken = () => token || sessionToken() || '';

  const fetchHighlights = async () => {
    try {
      const res = await fetch(`/api/social/highlights/${usernameToFetch}`, {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      const data = await res.json();
      if (res.ok && data.highlights) {
        setHighlights(data.highlights);
      }
    } catch {
      // fallback
    }
  };

  const fetchSavedPosts = async () => {
    try {
      const res = await fetch('/api/social/posts/saved', {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      const data = await res.json();
      if (res.ok) {
        setSavedPosts(data.posts || []);
      }
    } catch {
      // fallback
    }
  };

  const fetchSavedCollections = async () => {
    try {
      const res = await fetch('/api/social/collections', {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      const data = await res.json();
      if (res.ok) {
        setSavedCollections(data.collections || []);
        setSavedAllPostsData(data.allPosts || null);
      }
    } catch {
      // fallback
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCollectionName.trim();
    if (!name) return;
    try {
      const res = await fetch('/api/social/collections', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getAuthToken()}`,
        },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Collection created!', 'success');
        setNewCollectionName('');
        setOverlay({ type: 'none' });
        fetchSavedCollections();
      } else {
        showToast(data.error || 'Failed to create collection', 'error');
      }
    } catch {
      showToast('Error creating collection', 'error');
    }
  };

  const handleDeleteCollection = async (colId: string) => {
    try {
      const res = await fetch(`/api/social/collections/${colId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      if (res.ok) {
        showToast('Collection deleted', 'info');
        setActiveCollection(null);
        fetchSavedCollections();
      }
    } catch {
      showToast('Error deleting collection', 'error');
    }
  };

  useEffect(() => {
    // Instant 0ms pre-hydration from already-loaded users & posts in Dashboard memory
    const cachedUser = isSelf
      ? currentUser
      : users.find(
          (u) =>
            (u.username || '').toLowerCase() === usernameToFetch.toLowerCase() ||
            String(u.id) === usernameToFetch
        );
    if (cachedUser) {
      const cachedPosts = posts.filter(
        (p) =>
          String(p.authorId || p.author?.id || '') === String(cachedUser.id) ||
          (p.author?.username || '').toLowerCase() === (cachedUser.username || '').toLowerCase()
      );
      const myFollowing = (currentUser?.following || []).map(String);
      const targetReqs = (cachedUser.followRequests || []).map(String);
      const myBlocked = (currentUser?.blockedUsers || []).map(String);
      const isFol = myFollowing.includes(String(cachedUser.id));
      const isPriv = Boolean(cachedUser.isPrivate);
      setProfileData({
        ...cachedUser,
        posts: isPriv && !isSelf && !isFol ? [] : cachedPosts,
        postsCount: cachedPosts.length,
        followingCount: (cachedUser.following || []).length,
        isPrivate: isPriv,
      });
      setFollowersCount((cachedUser.followers || []).length);
      setRelationship(
        myBlocked.includes(String(cachedUser.id))
          ? 'blocked'
          : isFol
          ? 'following'
          : targetReqs.includes(String(currentUser?.id))
          ? 'pending'
          : 'none'
      );
      setUserNote(cachedUser.currentNote || null);
      setLoading(false);
    } else {
      setProfileData(null);
    }
    fetchProfile();
    fetchHighlights();
  }, [usernameToFetch]);

  useEffect(() => {
    if (activeTab === 'saved') {
      if (isSelf) {
        fetchSavedPosts();
        fetchSavedCollections();
      } else {
        setActiveTab('posts');
      }
    }
  }, [activeTab, isSelf]);

  const handleToggleFollow = async (confirmed = false) => {
    if (!profileData?.id) return;
    if (!confirmed && relationship === 'following' && profileData?.isPrivate) {
      setOverlay({ type: 'confirm_unfollow' });
      return;
    }
    const prevRelationship = relationship;
    const prevCount = followersCount;

    // Optimistic UI update
    if (prevRelationship === 'following') {
      setRelationship('none');
      setFollowersCount(Math.max(0, prevCount - 1));
    } else if (prevRelationship === 'pending') {
      setRelationship('none');
    } else if (profileData?.isPrivate) {
      setRelationship('pending');
    } else {
      setRelationship('following');
      setFollowersCount(prevCount + 1);
    }

    try {
      const res = await fetch(`/api/users/${profileData.id}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      const data = await res.json();
      if (res.ok) {
        setRelationship(
          data.isFollowing ? 'following' : data.isPending ? 'pending' : 'none'
        );
        setFollowersCount(data.followersCount ?? prevCount);
        if (data.me) {
          onUserUpdated?.(data.me);
        }
      } else {
        // Rollback on failure
        setRelationship(prevRelationship);
        setFollowersCount(prevCount);
        showToast(data.error || 'Failed to update follow status', 'error');
      }
    } catch {
      // Rollback on network error
      setRelationship(prevRelationship);
      setFollowersCount(prevCount);
      showToast('Network error while updating follow', 'error');
    }
  };

  const handleToggleBlock = async () => {
    if (!profileData?.id) return;
    try {
      const res = await fetch(`/api/users/${profileData.id}/block`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      const data = await res.json();
      if (res.ok) {
        setRelationship(data.blocked ? 'blocked' : 'none');
        if (data.me) {
          onUserUpdated?.(data.me);
        }
        setOverlay({ type: 'none' });
        showToast(data.blocked ? `Blocked @${user.username}` : `Unblocked @${user.username}`, 'info');
        fetchProfile();
      } else {
        showToast(data.error || 'Failed to update block status', 'error');
      }
    } catch {
      showToast('Network error while updating block status', 'error');
    }
  };

  if (profileFailure) return <section role="alert" className="p-8">
    <h1>{profileFailure}</h1><button onClick={fetchProfile}>Try again</button> · <a href="/">Home</a>
  </section>;

  const user =
    profileData ||
    (isSelf
      ? currentUser
      : {
          id: '',
          username: usernameToFetch,
          fullName: usernameToFetch,
          avatar: '/default_avatar.svg',
          avatarUrl: '/default_avatar.svg',
          bio: '',
          posts: [],
          followers: [],
          following: [],
          isPrivate: false,
        });
  const qrPayload = `${window.location.origin}/${user.username}`;
  const allPosts = user.posts || [];
  const clipPosts = allPosts.filter(
    (p: any) =>
      p.is_reel ||
      (p.mediaUrls && p.mediaUrls[0]?.endsWith('.mp4')) ||
      (p.caption && p.caption.toLowerCase().includes('clip'))
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 text-white select-none">
      {/* Top Profile Header (Matching Image 5) */}
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-8 sm:gap-16 pb-8 border-b border-white/10">
        {/* Avatar with Live Thought / Song Bubble */}
        <div className="relative group shrink-0">
          {/* Note Thought Bubble (Live Softcoded or "+ Note") */}
          {userNote ? (
            <button
              onClick={() => isSelf && setOverlay({ type: 'note' })}
              className="absolute -top-9 left-1/2 -translate-x-1/2 bg-[#211B4C]/95 hover:bg-[#28205C] border border-white/20 text-white text-[11px] font-medium px-3 py-1.5 rounded-2xl shadow-2xl flex items-center gap-2 z-10 whitespace-nowrap max-w-[210px] cursor-pointer transition-transform hover:scale-105"
              title={isSelf ? 'Click to edit your note' : ''}
            >
              {userNote.song_title || userNote.songTitle ? (
                <div className="flex items-center gap-1 text-[10px] text-brand-blue font-bold truncate max-w-[90px]">
                  <Music className="w-3 h-3 text-brand-blue animate-pulse" />
                  <span className="truncate">{userNote.song_title || userNote.songTitle}</span>
                </div>
              ) : null}
              <span className="truncate text-white/90">{userNote.text || '...'}</span>
              <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#211B4C] rotate-45 border-r border-b border-white/20" />
            </button>
          ) : isSelf ? (
            <button
              onClick={() => setOverlay({ type: 'note' })}
              className="absolute -top-7 left-1/2 -translate-x-1/2 bg-[#211B4C]/90 hover:bg-[#28205C] border border-white/20 text-white text-[10px] font-medium px-2.5 py-1 rounded-2xl shadow-xl flex items-center gap-1 z-10 whitespace-nowrap cursor-pointer hover:border-brand-blue transition-all"
              title="Add a thought or song"
            >
              <Plus className="w-3 h-3 text-brand-blue" />
              <span className="text-white/80">Note</span>
              <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#211B4C] rotate-45 border-r border-b border-white/20" />
            </button>
          ) : null}

          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleUploadProfilePhoto(e.target.files?.[0])}
          />
          <div
            onClick={() => isSelf && avatarInputRef.current?.click()}
            className={`p-1 rounded-full relative ${isSelf ? 'cursor-pointer' : ''} ${
              profileData?.hasActiveStory
                ? 'bg-gradient-to-tr from-[#FF7A00] via-[#FF0069] to-[#8F9EFF] shadow-[0_0_20px_rgba(255,0,105,0.4)]'
                : 'border-2 border-white/20'
            }`}
          >
            <img
              src={getSafeAvatar(user.avatar || user.avatarUrl || currentUser.avatar)}
              alt={user.username}
              onError={onAvatarError}
              className="w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover border-4 border-brand-dark shadow-2xl"
            />
            {isSelf && (
              <>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={(e) => {
                    e.stopPropagation();
                    avatarInputRef.current?.click();
                  }}
                  className="absolute inset-1 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-xs font-bold transition-all cursor-pointer backdrop-blur-[2px]"
                  title="Change profile photo"
                >
                  {uploadingPhoto ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Camera className="w-6 h-6 mb-1 text-white" />
                      <span>Change</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    avatarInputRef.current?.click();
                  }}
                  className="absolute bottom-1 right-1 p-2 rounded-full bg-[#5051F9] hover:bg-[#4041D9] text-white shadow-xl border-2 border-[#0B081E] transition-transform hover:scale-110 cursor-pointer"
                  title="Change profile photo"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* User Info Column */}
        <div className="flex-1 space-y-4 text-center sm:text-left">
          {/* Username & Action Buttons */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 sm:gap-4">
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
              {user.username}
              {user.isVerified && <CheckCircle2 className="w-5 h-5 text-sky-400 fill-sky-400" />}
              {user.isPrivate && (
                <span title="Private Account">
                  <Lock className="w-4 h-4 text-[#8E92B2]" />
                </span>
              )}
            </h1>

            {isSelf ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={onOpenSettings}
                  className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
                >
                  Edit Profile
                </button>
                <button
                  onClick={() => setActiveTab('saved')}
                  className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
                >
                  View archive
                </button>
                <button
                  onClick={() => setOverlay({ type: 'qr' })}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition-colors"
                  title="Show Follow QR Code"
                >
                  <QrCode className="w-4 h-4" />
                </button>
                <button
                  onClick={onOpenSettings}
                  className="p-2 rounded-xl hover:bg-white/10 text-white transition-colors"
                  title="Settings"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            ) : relationship === 'blocked' ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleToggleBlock}
                  className="px-5 py-1.5 rounded-xl text-xs font-bold bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/40 transition-all cursor-pointer"
                >
                  Unblock
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleToggleFollow(false)}
                  className={`px-5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    relationship === 'following'
                      ? 'bg-white/10 text-white hover:bg-white/15'
                      : relationship === 'pending'
                      ? 'bg-white/20 text-white/80 hover:bg-white/25 border border-white/20'
                      : 'bg-brand-blue text-brand-dark shadow'
                  }`}
                >
                  {relationship === 'following'
                    ? 'Following'
                    : relationship === 'pending'
                    ? 'Requested'
                    : 'Follow'}
                </button>
                <button
                  onClick={() => onOpenDirectMessage?.(user)}
                  className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  Message
                </button>
                <button
                  onClick={() => setOverlay({ type: 'qr' })}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer"
                  title="Show User QR"
                >
                  <QrCode className="w-4 h-4" />
                </button>
                <div className="relative">
                  <button
                    onClick={() =>
                      setOverlay((prev) =>
                        prev.type === 'user_menu' ? { type: 'none' } : { type: 'user_menu' }
                      )
                    }
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer"
                    title="More options"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {overlay.type === 'user_menu' && (
                    <div className="absolute right-0 top-full mt-2 w-48 bg-[#18133E] border border-white/15 rounded-2xl shadow-2xl py-1.5 z-30 animate-in fade-in zoom-in-95">
                      <button
                        onClick={handleToggleBlock}
                        className="w-full px-4 py-2 text-left text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Block @{user.username}</span>
                      </button>
                      <button
                        onClick={async () => {
                          setOverlay({ type: 'none' });
                          try {
                            await fetch(`/api/users/${user.id}/report`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken()}` },
                              body: JSON.stringify({ reason: 'Inappropriate profile or activity' }),
                            });
                            showToast('Report submitted for review', 'info');
                          } catch {
                            showToast('Error submitting report', 'error');
                          }
                        }}
                        className="w-full px-4 py-2 text-left text-xs text-[#B6B8C3] hover:text-white hover:bg-white/5 flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Report account</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Counts Row: Posts, Followers, Following (Clickable modals with privacy checks) */}
          <div className="flex items-center justify-center sm:justify-start gap-8 text-sm select-none">
            <span>
              <strong className="text-white font-bold">{allPosts.length}</strong>{' '}
              <span className="text-[#B6B8C3]">posts</span>
            </span>
            <button
              onClick={() => {
                setOverlay({ type: 'follow_list', tab: 'followers' });
              }}
              className="hover:opacity-80 transition-opacity cursor-pointer text-left"
            >
              <strong className="text-white font-bold">{followersCount.toLocaleString()}</strong>{' '}
              <span className="text-[#B6B8C3] hover:text-white">followers</span>
            </button>
            <button
              onClick={() => {
                setOverlay({ type: 'follow_list', tab: 'following' });
              }}
              className="hover:opacity-80 transition-opacity cursor-pointer text-left"
            >
              <strong className="text-white font-bold">
                {(profileData?.followingCount ?? 0).toLocaleString()}
              </strong>{' '}
              <span className="text-[#B6B8C3] hover:text-white">following</span>
            </button>
          </div>

          {/* Name & Bio */}
          <div className="text-xs leading-relaxed space-y-1">
            <div className="font-bold text-white text-sm">{user.fullName || user.username}</div>
            <div className="text-white/90 whitespace-pre-wrap">{user.bio || ''}</div>
          </div>
        </div>
      </div>

      {/* Story Highlights Bar & Posts Content OR Locked State for Private Account */}
      {profileData?.isPrivate && !isSelf && relationship !== 'following' ? (
        <div className="py-24 flex flex-col items-center justify-center text-center space-y-4">
          <div className="w-20 h-20 rounded-full border-2 border-white/20 flex items-center justify-center bg-white/5 shadow-2xl">
            <Lock className="w-9 h-9 text-white/80" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">This account is private</h3>
            <p className="text-xs text-[#8E92B2] mt-1 max-w-sm">
              Follow this account to see their photos, ChitClips, and highlights.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Story Highlights Bar (Matching Image 3) */}
          <div className="py-6 border-b border-white/10 flex items-center gap-6 overflow-x-auto scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* Real Highlights from Database */}
        {highlights.map((hl) => {
          const coverImg =
            hl.coverUrl ||
            hl.cover_url ||
            (hl.stories && hl.stories[0]?.mediaUrl) ||
            user.avatar;

          return (
            <div key={hl.id} className="relative group shrink-0 flex flex-col items-center gap-2">
              <button
                onClick={() => {
                  const sList =
                    hl.stories && hl.stories.length > 0
                      ? hl.stories
                      : [
                          {
                            id: hl.id,
                            author: { username: user.username, avatar: user.avatar },
                            mediaUrl: coverImg,
                            caption: hl.title,
                          },
                        ];
                  setOverlay({ type: 'story_viewer', stories: sList });
                }}
                className="flex flex-col items-center gap-2 focus:outline-none"
              >
                <div className="w-18 h-18 sm:w-20 sm:h-20 p-[2.5px] rounded-full border border-white/20 group-hover:border-brand-blue group-hover:shadow-[0_0_18px_rgba(77,103,255,0.5)] transition-all">
                  <div className="w-full h-full rounded-full overflow-hidden bg-brand-dark p-[2px]">
                    <img
                      src={coverImg}
                      alt={hl.title}
                      className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                </div>
                <span className="text-xs text-white/90 group-hover:text-white font-medium truncate max-w-[80px]">
                  {hl.title}
                </span>
              </button>

              {/* Edit Highlight Pencil on Hover (if isSelf) */}
              {isSelf && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setOverlay({ type: 'highlight', editing: hl });
                  }}
                  className="absolute -top-1 -right-1 p-1 rounded-full bg-black/80 hover:bg-brand-blue text-white opacity-0 group-hover:opacity-100 transition-opacity shadow border border-white/20"
                  title="Edit highlight"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {/* If Self: "+ New" Highlight button (Image 3) */}
        {isSelf && (
          <button
            onClick={() => {
              setOverlay({ type: 'highlight', editing: null });
            }}
            className="flex flex-col items-center gap-2 group focus:outline-none shrink-0"
          >
            <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-full border border-white/20 group-hover:border-white/40 flex items-center justify-center bg-white/5 transition-colors">
              <Plus className="w-7 h-7 text-white/60 group-hover:text-white" />
            </div>
            <span className="text-xs text-[#B6B8C3] font-medium">New</span>
          </button>
        )}
      </div>

      {/* Profile Tabs: Posts, ChitClips, Saved, Tagged (Matching Image 5) */}
      <div className="flex justify-center border-b border-white/10">
        <div className="flex gap-10 sm:gap-14 text-xs font-bold uppercase tracking-wider">
          <button
            onClick={() => setActiveTab('posts')}
            className={`py-3.5 flex items-center gap-2 border-t-2 transition-colors ${
              activeTab === 'posts'
                ? 'border-white text-white'
                : 'border-transparent text-[#8E92B2] hover:text-white'
            }`}
          >
            <Grid className="w-4 h-4" /> Posts
          </button>
          <button
            onClick={() => setActiveTab('chitclips')}
            className={`py-3.5 flex items-center gap-2 border-t-2 transition-colors ${
              activeTab === 'chitclips'
                ? 'border-white text-white'
                : 'border-transparent text-[#8E92B2] hover:text-white'
            }`}
          >
            <Clapperboard className="w-4 h-4" /> ChitClips
          </button>
          {isSelf && (
            <button
              onClick={() => setActiveTab('saved')}
              className={`py-3.5 flex items-center gap-2 border-t-2 transition-colors ${
                activeTab === 'saved'
                  ? 'border-white text-white'
                  : 'border-transparent text-[#8E92B2] hover:text-white'
              }`}
            >
              <Bookmark className="w-4 h-4" /> Saved
            </button>
          )}
          <button
            onClick={() => setActiveTab('tagged')}
            className={`py-3.5 flex items-center gap-2 border-t-2 transition-colors ${
              activeTab === 'tagged'
                ? 'border-white text-white'
                : 'border-transparent text-[#8E92B2] hover:text-white'
            }`}
          >
            <UserCheck className="w-4 h-4" /> Tagged
          </button>
        </div>
      </div>

      {/* Posts Grid - Matching Image 5 with tall aspect ratio, multiple-card badges, hover likes/comments */}
      {activeTab === 'posts' && (
        allPosts.length > 0 ? (
          <div className="grid grid-cols-3 gap-1 sm:gap-2 py-4">
            {allPosts.map((p: any) => {
              const mediaList = p.mediaUrls || (p.mediaUrl ? [p.mediaUrl] : (p.media_url ? [p.media_url] : []));
              const mainMedia = mediaList[0] || '';
              const isVideo = p.is_reel || mainMedia.endsWith('.mp4');
              const hasMultiple = mediaList.length > 1;

              return (
                <div
                  key={p.id}
                  onClick={() => onOpenPostViewer && onOpenPostViewer(p)}
                  className="relative aspect-[4/5] sm:aspect-square overflow-hidden bg-black/60 cursor-pointer group shadow-md"
                >
                  {isVideo ? (
                    <video
                      src={mainMedia}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      muted
                      playsInline
                    />
                  ) : (
                    <img
                      src={mainMedia}
                      alt={p.caption || 'Post image'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}

                  {/* Top-Right Badge: Multiple Images or Video (Matching Image 5) */}
                  <div className="absolute top-2.5 right-2.5 pointer-events-none drop-shadow">
                    {hasMultiple ? (
                      <Layers className="w-4 h-4 text-white drop-shadow-md" />
                    ) : isVideo ? (
                      <Play className="w-4 h-4 text-white fill-white drop-shadow-md" />
                    ) : null}
                  </div>

                  {/* Hover Overlay with Likes & Comments Count */}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs sm:text-sm font-bold gap-6">
                    <span className="flex items-center gap-1.5">
                      <Heart className="w-4 h-4 fill-white" /> {(p.likes || []).length}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4 fill-white" /> {(p.comments || []).length}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-20 flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-20 h-20 rounded-full border-2 border-white/30 flex items-center justify-center bg-white/5">
              <Camera className="w-10 h-10 text-white stroke-[1.5]" />
            </div>
            <div>
              <h3 className="text-2xl font-bold text-white tracking-tight">
                {isSelf ? 'Share photos' : 'No posts yet'}
              </h3>
              <p className="text-xs text-[#B6B8C3] mt-1.5 max-w-sm">
                {isSelf
                  ? 'When you share photos, they will appear on your profile.'
                  : `When @${user.username} shares photos or videos, they'll appear here.`}
              </p>
            </div>
          </div>
        )
      )}

      {/* ChitClips Tab View */}
      {activeTab === 'chitclips' && (
        clipPosts.length > 0 ? (
          <div className="grid grid-cols-3 gap-1 sm:gap-2 py-4">
            {clipPosts.map((p: any) => (
              <div
                key={p.id}
                onClick={() => onOpenPostViewer && onOpenPostViewer(p)}
                className="relative aspect-[9/16] overflow-hidden bg-black/60 cursor-pointer group shadow-md"
              >
                <video
                  src={p.mediaUrls?.[0] || p.mediaUrl}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  muted
                  playsInline
                />
                <div className="absolute top-2.5 right-2.5 pointer-events-none">
                  <Play className="w-4 h-4 text-white fill-white drop-shadow-md" />
                </div>
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-4">
                  <span className="flex items-center gap-1.5"><Heart className="w-4 h-4 fill-white" /> {(p.likes || []).length}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-16 text-center text-xs text-[#8E92B2]">
            No ChitClips shared yet.
          </div>
        )
      )}

      {/* Saved Tab - Visible ONLY to Account Owner (Instagram Layout) */}
      {activeTab === 'saved' && isSelf && (
        <div className="space-y-4 py-2">
          {/* Top Subheader */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            {activeCollection ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCollection(null)}
                  className="p-1 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
                  title="Back to Collections"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h3 className="text-sm font-bold text-white">{activeCollection.name}</h3>
              </div>
            ) : (
              <span className="text-xs text-[#8E92B2]">
                Only you can see what you&apos;ve saved
              </span>
            )}

            {!activeCollection ? (
              <button
                type="button"
                onClick={() => setOverlay({ type: 'new_collection' })}
                className="text-xs font-semibold text-brand-blue hover:text-white flex items-center gap-1 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>New Collection</span>
              </button>
            ) : (
              activeCollection.id !== 'all' && (
                <button
                  type="button"
                  onClick={() => handleDeleteCollection(activeCollection.id)}
                  className="text-xs font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete collection</span>
                </button>
              )
            )}
          </div>

          {/* VIEW A: Collections Gallery (Matches Instagram Web) */}
          {!activeCollection ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
              {/* Card 1: All Posts with 2x2 Collage */}
              <div
                onClick={() => setActiveCollection({ id: 'all', name: 'All Posts' })}
                className="group cursor-pointer space-y-2 select-none"
              >
                <div className="aspect-square rounded-2xl overflow-hidden bg-black/40 border border-white/10 group-hover:border-white/30 transition-all shadow-md relative">
                  {savedAllPostsData?.previewCovers && savedAllPostsData.previewCovers.length > 0 ? (
                    <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-0.5">
                      {[0, 1, 2, 3].map((idx) => {
                        const cover = savedAllPostsData.previewCovers[idx] || savedAllPostsData.previewCovers[0];
                        return (
                          <div key={idx} className="w-full h-full bg-white/5 overflow-hidden">
                            {cover && (
                              <img
                                src={cover}
                                alt=""
                                onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default_avatar.svg'; }}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#8E92B2]">
                      <Bookmark className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-bold text-white group-hover:text-brand-blue truncate">
                    All Posts
                  </div>
                  <div className="text-[10px] text-[#8E92B2]">
                    {savedAllPostsData?.count || savedPosts.length} saved
                  </div>
                </div>
              </div>

              {/* Cards 2..N: User Custom Collections */}
              {savedCollections.map((col) => (
                <div
                  key={col.id}
                  onClick={() => setActiveCollection(col)}
                  className="group cursor-pointer space-y-2 select-none"
                >
                  <div className="aspect-square rounded-2xl overflow-hidden bg-black/40 border border-white/10 group-hover:border-white/30 transition-all shadow-md relative">
                    {col.coverUrl ? (
                      <img
                        src={col.coverUrl}
                        alt={col.name}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default_avatar.svg'; }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#8E92B2] bg-white/[0.03]">
                        <FolderPlus className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white group-hover:text-brand-blue truncate">
                      {col.name}
                    </div>
                    <div className="text-[10px] text-[#8E92B2]">
                      {col.count || (col.postIds || []).length} items
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* VIEW B: Collection Detail Posts Grid */
            (() => {
              const displayPosts =
                activeCollection.id === 'all'
                  ? savedPosts
                  : savedPosts.filter((p) => (activeCollection.postIds || []).includes(p.id));

              if (displayPosts.length === 0) {
                return (
                  <div className="py-20 text-center space-y-2">
                    <div className="w-16 h-16 rounded-full border-2 border-white/20 flex items-center justify-center mx-auto text-[#8E92B2]">
                      <Bookmark className="w-7 h-7" />
                    </div>
                    <h4 className="text-sm font-bold text-white">No items in this collection</h4>
                    <p className="text-xs text-[#8E92B2] max-w-xs mx-auto">
                      Bookmark photos or ChitClips to add them to your saved collections.
                    </p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-3 gap-1 sm:gap-2">
                  {displayPosts.map((post: any) => {
                    const isVideo =
                      post.media_type === 'video' ||
                      post.is_reel ||
                      (post.mediaUrls?.[0] || post.mediaUrl || '').endsWith('.mp4');
                    const mediaUrl =
                      post.thumbnailUrl || (post.mediaUrls?.[0] || post.mediaUrl || '');

                    return (
                      <div
                        key={post.id}
                        onClick={() => onOpenPostViewer?.(post)}
                        className="relative group aspect-[4/5] bg-black/50 rounded-lg overflow-hidden cursor-pointer border border-white/10 shadow hover:shadow-2xl transition-all"
                      >
                        <img
                          src={mediaUrl || '/default_avatar.svg'}
                          alt={post.caption || 'Saved item'}
                          onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/default_avatar.svg'; }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        {isVideo && (
                          <div className="absolute top-2.5 right-2.5 p-1 rounded-full bg-black/60 text-white">
                            <Play className="w-3.5 h-3.5 fill-white" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-4 text-white text-xs font-bold transition-opacity">
                          <span className="flex items-center gap-1.5">
                            <Heart className="w-4 h-4 fill-white" /> {(post.likes || []).length}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <MessageCircle className="w-4 h-4 fill-white" /> {(post.comments || []).length}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* Modal: New Collection */}
      {overlay.type === 'new_collection' && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#140F35] border border-white/15 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-bold text-white">New collection</h3>
              <button
                type="button"
                onClick={() => setOverlay({ type: 'none' })}
                className="text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCollection} className="space-y-4">
              <input
                type="text"
                autoFocus
                placeholder="Collection name..."
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                className="w-full bg-[#1A1440] border border-white/15 rounded-2xl px-4 py-2.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOverlay({ type: 'none' })}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newCollectionName.trim()}
                  className="px-5 py-2 rounded-xl bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90 disabled:opacity-40 transition-colors shadow-md"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tagged Tab */}
      {activeTab === 'tagged' && (
        <div className="py-16 text-center text-xs text-[#8E92B2]">
          Photos and videos you&apos;re tagged in will appear here.
        </div>
      )}
        </>
      )}

      {/* Fullscreen Story Highlight Viewer Modal */}
      <StoryViewerModal
        stories={overlay.type === 'story_viewer' ? overlay.stories : []}
        isOpen={overlay.type === 'story_viewer'}
        onClose={() => setOverlay({ type: 'none' })}
        currentUserId={currentUser.id}
        currentUsername={currentUser.username}
        token={token}
      />

      {/* Highlight Creation & Cover Edit Modal */}
      {overlay.type === 'highlight' && (
        <HighlightModal
          token={token}
          currentUser={currentUser}
          isOpen={true}
          onClose={() => setOverlay({ type: 'none' })}
          onHighlightSaved={() => {
            fetchHighlights();
          }}
          initialHighlight={overlay.editing}
        />
      )}

      {/* QR Code Modal Card */}
      {overlay.type === 'qr' && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="bg-[#140F35] border border-white/20 rounded-[32px] p-6 max-w-sm w-full text-center space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-blue">
                Follow QR Card
              </span>
              <button
                onClick={() => setOverlay({ type: 'none' })}
                className="text-[#B6B8C3] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-white rounded-3xl mx-auto w-fit shadow-xl">
              <QRCodeSVG value={qrPayload} size={180} fgColor="#0C0826" />
            </div>

            <div>
              <h4 className="text-base font-bold text-white">@{user.username}</h4>
              <p className="text-[11px] text-[#B6B8C3] mt-1">
                Scan to view @{user.username}&apos;s profile on ChitChat.
              </p>
            </div>

            <button
              onClick={() => {
                navigator.clipboard?.writeText(qrPayload);
                showToast('Copied profile URL to clipboard!', 'success');
              }}
              className="w-full py-2.5 rounded-full bg-brand-blue text-brand-dark text-xs font-bold hover:opacity-90"
            >
              Copy Profile Link
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Note Modal */}
      {overlay.type === 'note' && (
        <CreateNoteModal
          token={token}
          currentUser={currentUser}
          isOpen={true}
          onClose={() => setOverlay({ type: 'none' })}
          initialNote={userNote}
          onNoteSaved={(updatedNote) => {
            setUserNote(updatedNote);
            setProfileData((prev: any) => ({
              ...prev,
              currentNote: updatedNote,
            }));
          }}
        />
      )}

      {/* Confirm Unfollow Private Account Modal */}
      {overlay.type === 'confirm_unfollow' && profileData && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOverlay({ type: 'none' })}
        >
          <div
            className="w-full max-w-xs bg-[#151136] border border-white/15 rounded-3xl overflow-hidden text-center shadow-2xl text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-3">
              <img
                src={getSafeAvatar(profileData.avatar || profileData.avatarUrl)}
                alt={profileData.username}
                onError={onAvatarError}
                className="w-16 h-16 rounded-full object-cover mx-auto border border-white/15"
              />
              <h3 className="text-sm font-bold">Unfollow @{profileData.username}?</h3>
              <p className="text-xs text-[#B6B8C3]">
                If you change your mind, you&apos;ll have to request to follow @{profileData.username} again.
              </p>
            </div>
            <div className="border-t border-white/10 flex flex-col">
              <button
                type="button"
                onClick={() => {
                  setOverlay({ type: 'none' });
                  handleToggleFollow(true);
                }}
                className="py-3 text-xs font-bold text-rose-500 hover:bg-white/5 border-b border-white/10"
              >
                Unfollow
              </button>
              <button
                type="button"
                onClick={() => setOverlay({ type: 'none' })}
                className="py-3 text-xs font-medium text-white/80 hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Followers & Following Modal with Suggestions & Private Gate (Requirement 6) */}
      {overlay.type === 'follow_list' && (
        <FollowersFollowingModal
          token={token}
          currentUser={currentUser}
          targetUser={user}
          initialTab={overlay.tab}
          isOpen={true}
          onClose={() => setOverlay({ type: 'none' })}
          onFollowChanged={(data) => {
            if (data?.me) {
              onUserUpdated?.(data.me);
            }
            fetchProfile();
          }}
          onNavigateProfile={(username) => {
            setOverlay({ type: 'none' });
            const clean = (username || '').replace(/^@/, '').trim();
            if (!clean) return;
            if (onNavigateUser) {
              onNavigateUser(clean);
            } else if (clean.toLowerCase() !== usernameToFetch.toLowerCase()) {
              window.history.pushState(null, '', `/${clean}`);
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
        />
      )}
    </div>
  );
};
