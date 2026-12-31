import React, { useState, useEffect } from 'react';
import { X, Lock } from 'lucide-react';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';

interface FollowersFollowingModalProps {
  token: string;
  currentUser: any;
  targetUser: any;
  initialTab: 'followers' | 'following';
  isOpen: boolean;
  onClose: () => void;
  onNavigateProfile: (username: string) => void;
  onFollowChanged?: (data: any) => void;
}

export const FollowersFollowingModal: React.FC<FollowersFollowingModalProps> = ({
  token,
  currentUser,
  targetUser,
  initialTab,
  isOpen,
  onClose,
  onNavigateProfile,
  onFollowChanged,
}) => {
  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [canView, setCanView] = useState(true);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const fetchData = async (tab: 'followers' | 'following') => {
    setLoading(true);
    try {
      const endpoint =
        tab === 'followers'
          ? `/api/users/${targetUser.id}/followers`
          : `/api/users/${targetUser.id}/following`;

      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();

      if (res.status === 403 || data.canView === false) {
        setCanView(false);
        setUsersList([]);
        setSuggestions([]);
      } else if (res.ok) {
        setCanView(true);
        const rawUsers = data.users || [];
        const rawSuggestions = (data.suggestions || []).filter(
          (u: any) =>
            String(u.id) !== String(currentUser?.id) &&
            (u.username || '').toLowerCase() !== (currentUser?.username || '').toLowerCase()
        );
        setUsersList(rawUsers);
        setSuggestions(rawSuggestions);

        // Initialize following map for listed users
        const map: Record<string, boolean> = {};
        const myFollowing = (currentUser?.following || []).map(String);
        rawUsers.forEach((u: any) => {
          map[u.id] = myFollowing.includes(String(u.id));
        });
        rawSuggestions.forEach((u: any) => {
          map[u.id] = myFollowing.includes(String(u.id));
        });
        setFollowingMap(map);
      }
    } catch {
      setCanView(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && targetUser?.id) {
      fetchData(activeTab);
    }
  }, [isOpen, activeTab, targetUser?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleToggleFollow = async (userId: string) => {
    const currentState = !!followingMap[userId];
    setFollowingMap((prev) => ({ ...prev, [userId]: !currentState }));

    try {
      const res = await fetch(`/api/users/${userId}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFollowingMap((prev) => ({ ...prev, [userId]: Boolean(data.isFollowing) }));
        onFollowChanged?.(data);
      } else {
        setFollowingMap((prev) => ({ ...prev, [userId]: currentState }));
        showToast(data.error || 'Action failed', 'error');
      }
    } catch {
      setFollowingMap((prev) => ({ ...prev, [userId]: currentState }));
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-[#110D2C] border border-white/15 rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] text-white overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header Tabs */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 pt-3">
          <div className="flex gap-6">
            <button
              onClick={() => setActiveTab('followers')}
              className={`pb-3 text-sm font-bold border-b-2 transition-all ${
                activeTab === 'followers'
                  ? 'border-brand-blue text-white'
                  : 'border-transparent text-[#8E92B2] hover:text-white'
              }`}
            >
              Followers
            </button>
            <button
              onClick={() => setActiveTab('following')}
              className={`pb-3 text-sm font-bold border-b-2 transition-all ${
                activeTab === 'following'
                  ? 'border-brand-blue text-white'
                  : 'border-transparent text-[#8E92B2] hover:text-white'
              }`}
            >
              Following
            </button>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors -mt-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6 scrollbar-none">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3">
              <span className="w-7 h-7 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-[#8E92B2]">Loading list...</span>
            </div>
          ) : !canView ? (
            /* Private Account Gate (Requirement 6) */
            <div className="py-16 flex flex-col items-center justify-center text-center px-4 space-y-3">
              <div className="w-14 h-14 rounded-full bg-white/5 border border-white/15 flex items-center justify-center text-brand-blue">
                <Lock className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-white">This account is private</h4>
              <p className="text-xs text-[#8E92B2] max-w-xs">
                Follow @{targetUser?.username} to see their followers and following lists.
              </p>
            </div>
          ) : (
            <>
              {/* Listed Users */}
              {usersList.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#8E92B2]">
                  {activeTab === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {usersList.map((u) => {
                    const isSelf =
                      String(u.id) === String(currentUser?.id) ||
                      (u.username || '').toLowerCase() === (currentUser?.username || '').toLowerCase();
                    const isFollowing = !!followingMap[u.id];

                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 p-2 rounded-2xl hover:bg-white/5 transition-colors"
                      >
                        <div
                          onClick={() => {
                            onClose();
                            onNavigateProfile(u.username);
                          }}
                          className="flex items-center gap-3 cursor-pointer min-w-0 flex-1"
                        >
                          <img
                            src={getSafeAvatar(u.avatar || u.avatarUrl)}
                            alt={u.username}
                            onError={onAvatarError}
                            className="w-11 h-11 rounded-full object-cover border border-white/10 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {u.username}
                            </div>
                            <div className="text-[11px] text-[#B6B8C3] truncate">
                              {u.fullName || u.username}
                            </div>
                          </div>
                        </div>

                        {!isSelf && (
                          <button
                            onClick={() => handleToggleFollow(u.id)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                              isFollowing
                                ? 'bg-white/10 text-white hover:bg-white/15'
                                : 'bg-brand-blue text-brand-dark hover:bg-[#9BA8FF] shadow'
                            }`}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Suggestions Below Lists (Requirement 6) */}
              {suggestions.length > 0 && (
                <div className="pt-5 border-t border-white/10">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#8E92B2] mb-3 px-1">
                    <span>Suggested for you</span>
                  </div>

                  <div className="space-y-3">
                    {suggestions.map((u) => {
                      const isFollowing = !!followingMap[u.id];
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-3 p-2 rounded-2xl hover:bg-white/5 transition-colors"
                        >
                          <div
                            onClick={() => {
                              onClose();
                              onNavigateProfile(u.username);
                            }}
                            className="flex items-center gap-3 cursor-pointer min-w-0 flex-1"
                          >
                            <img
                              src={getSafeAvatar(u.avatar || u.avatarUrl)}
                              alt={u.username}
                              onError={onAvatarError}
                              className="w-10 h-10 rounded-full object-cover border border-white/10 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {u.username}
                              </div>
                              <div className="text-[11px] text-[#8E92B2] truncate">
                                {u.fullName || 'Suggested member'}
                              </div>
                            </div>
                          </div>

                          <button
                            onClick={() => handleToggleFollow(u.id)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                              isFollowing
                                ? 'bg-white/10 text-white'
                                : 'bg-brand-blue text-brand-dark hover:bg-[#9BA8FF] shadow'
                            }`}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

