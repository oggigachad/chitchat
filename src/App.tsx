import React, { useState, useEffect } from 'react';
const LandingPage = React.lazy(() => import('./components/LandingPage').then((m) => ({ default: m.LandingPage })));
const AuthPage = React.lazy(() => import('./components/AuthPage').then((m) => ({ default: m.AuthPage })));
const Dashboard = React.lazy(() => import('./components/Dashboard').then((m) => ({ default: m.Dashboard })));
const NewAccountSetupModal = React.lazy(() => import('./components/NewAccountSetupModal').then((m) => ({ default: m.NewAccountSetupModal })));
import { supabase } from './lib/supabase';
import { ToastPayload } from './lib/toast';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

interface SavedAccount {
  user: any;
  accessToken: string;
  refreshToken: string;
}

import { getSafeAvatar } from './lib/avatar';

export function App() {
  const [currentUser, setCurrentUser] = useState<any | null>(() => {
    try {
      const raw = localStorage.getItem('chitchat_current_user');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed) {
        parsed.avatar = getSafeAvatar(parsed.avatar || parsed.avatarUrl);
        parsed.avatarUrl = parsed.avatar;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [accessToken, setAccessToken] = useState<string>(() => {
    return localStorage.getItem('chitchat_access_token') || '';
  });

  const [refreshToken, setRefreshToken] = useState<string>(() => {
    return localStorage.getItem('chitchat_refresh_token') || '';
  });

  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>(() => {
    try {
      const raw = localStorage.getItem('chitchat_saved_accounts');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((a: any) => {
          if (a?.user) {
            a.user.avatar = getSafeAvatar(a.user.avatar || a.user.avatarUrl);
            a.user.avatarUrl = a.user.avatar;
          }
          return a;
        });
      }
      return [];
    } catch {
      return [];
    }
  });

  // Persistent session stage: If already signed in OR returning from Supabase magic link, enter dashboard!
  const [stage, setStage] = useState<'landing' | 'auth' | 'dashboard'>(() => {
    try {
      const hash = window.location.hash || '';
      const search = window.location.search || '';
      const path = window.location.pathname.toLowerCase();

      if (
        hash.includes('access_token=') ||
        hash.includes('type=magiclink') ||
        hash.includes('magic_token=') ||
        search.includes('code=') ||
        search.includes('type=magiclink') ||
        search.includes('magic_token=') ||
        search.includes('token=')
      ) {
        return 'dashboard';
      }
      if (hash.includes('error=') || search.includes('error=')) {
        return 'auth';
      }
      const rawUser = localStorage.getItem('chitchat_current_user');
      const rawToken = localStorage.getItem('chitchat_access_token');
      if (rawUser && rawToken) return 'dashboard';

      if (path === '/login' || path === '/signin' || path === '/signup' || path === '/register') {
        return 'auth';
      }
      if (path !== '/' && path !== '/landing') {
        return 'auth';
      }
    } catch {}
    return 'landing';
  });

  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup' | 'recovery'>(() => {
    const path = window.location.pathname.toLowerCase();
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    if (search.includes('recovery') || hash.includes('recovery') || path === '/forgot' || path === '/reset') {
      return 'recovery';
    }
    return path === '/signup' || path === '/register' ? 'signup' : 'login';
  });
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isSyncingMagicLink, setIsSyncingMagicLink] = useState(false);
  const [toasts, setToasts] = useState<ToastPayload[]>([]);

  useEffect(() => {
    const handleToastEvent = (e: Event) => {
      const customEvent = e as CustomEvent<ToastPayload>;
      if (!customEvent.detail) return;
      const newToast = customEvent.detail;
      setToasts((prev) => [...prev, newToast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== newToast.id));
      }, 3500);
    };

    window.addEventListener('chitchat:toast', handleToastEvent);
    return () => window.removeEventListener('chitchat:toast', handleToastEvent);
  }, []);

  // Synchronize authenticated session from Supabase with Django backend & PostgreSQL
  const syncSupabaseSessionWithBackend = async (
    email: string,
    uid: string,
    token: string,
    meta?: any
  ) => {
    try {
      setIsSyncingMagicLink(true);
      const res = await fetch('/api/auth/supabase-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          supabaseUid: uid,
          supabaseToken: token,
          username: meta?.username || email.split('@')[0],
          fullName: meta?.full_name || meta?.name || email.split('@')[0],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        // Clean URL params (remove hash & query)
        if (window.location.hash || window.location.search) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        handleAuthSuccess(data);
        return true;
      }
    } catch (err) {
      console.error('[Magic Link Sync Error]:', err);
    } finally {
      setIsSyncingMagicLink(false);
    }
    return false;
  };

  // Intercept Magic Link Callbacks & Restore Device Session on Mount
  useEffect(() => {
    const handleInitialAuth = async () => {
      const hash = window.location.hash || '';
      const search = window.location.search || '';

      // 0. Check for URL Error (e.g. otp_expired)
      if (hash.includes('error=') || search.includes('error=')) {
        const params = new URLSearchParams(
          hash.includes('error=')
            ? hash.startsWith('#') ? hash.substring(1) : hash
            : search.startsWith('?') ? search.substring(1) : search
        );
        const desc = params.get('error_description') || 'That sign-in link is invalid or has expired.';
        window.history.replaceState(null, '', window.location.pathname);
        setAuthNotice(`${desc.replace(/\+/g, ' ')} Please enter your email below to receive a fresh magic link.`);
        setStage('auth');
        return;
      }

      const searchParams = new URLSearchParams(search.startsWith('?') ? search.substring(1) : search);
      const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.substring(1) : hash);

      // Check for Password Recovery link in hash or search
      if (hash.includes('type=recovery') || searchParams.get('purpose') === 'recovery') {
        setAuthInitialMode('recovery');
        setStage('auth');
        return;
      }

      // 1. Check for ChitChat Direct Magic Token
      const directToken = searchParams.get('magic_token') || hashParams.get('magic_token') || searchParams.get('token');

      if (directToken) {
        setIsSyncingMagicLink(true);
        try {
          const res = await fetch(`/api/auth/magic-login?token=${encodeURIComponent(directToken)}`);
          if (res.ok) {
            const data = await res.json();
            window.history.replaceState(null, '', window.location.pathname);
            setIsSyncingMagicLink(false);
            handleAuthSuccess(data);
            return;
          }
        } catch (e) {
          console.error('Error verifying direct magic token:', e);
        }
        window.history.replaceState(null, '', window.location.pathname);
        setIsSyncingMagicLink(false);
        if (!localStorage.getItem('chitchat_access_token')) {
          setAuthNotice('That magic sign-in link is invalid or has expired. Please sign in or request a new code.');
          setStage('auth');
          return;
        }
      }

      // 2. Check URL Hash for Supabase Magiclink access_token
      if (hash.includes('access_token=')) {
        setIsSyncingMagicLink(true);
        const sbAccessToken = hashParams.get('access_token');
        if (sbAccessToken) {
          try {
            const { data: uData } = await supabase.auth.getUser(sbAccessToken);
            if (uData?.user?.email) {
              const success = await syncSupabaseSessionWithBackend(
                uData.user.email,
                uData.user.id,
                sbAccessToken,
                uData.user.user_metadata
              );
              if (success) return;
            }
          } catch (e) {
            console.error('Error fetching Supabase user from token in hash:', e);
          }
        }
        window.history.replaceState(null, '', window.location.pathname);
        setIsSyncingMagicLink(false);
        if (!localStorage.getItem('chitchat_access_token')) {
          setAuthNotice('Could not verify magic link session. Please sign in again.');
          setStage('auth');
          return;
        }
      }

      // 3. Check URL Search for Supabase PKCE Auth Code
      if (search.includes('code=')) {
        setIsSyncingMagicLink(true);
        const code = searchParams.get('code');
        if (code) {
          try {
            const { data: exData } = await supabase.auth.exchangeCodeForSession(code);
            if (exData?.session?.user?.email) {
              const success = await syncSupabaseSessionWithBackend(
                exData.session.user.email,
                exData.session.user.id,
                exData.session.access_token,
                exData.session.user.user_metadata
              );
              if (success) return;
            }
          } catch (e) {
            console.error('Error exchanging PKCE code:', e);
          }
        }
        window.history.replaceState(null, '', window.location.pathname);
        setIsSyncingMagicLink(false);
        if (!localStorage.getItem('chitchat_access_token')) {
          setAuthNotice('That verification link has expired or was already used. Please sign in.');
          setStage('auth');
          return;
        }
      }

      // 4. Check existing stored Django token (Device session persistence)
      const token = localStorage.getItem('chitchat_access_token');
      const rToken = localStorage.getItem('chitchat_refresh_token');

      if (token) {
        try {
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = await res.json();
            if (data.user) {
              setCurrentUser(data.user);
              localStorage.setItem('chitchat_current_user', JSON.stringify(data.user));
              setStage('dashboard');
              return;
            }
          } else if (res.status === 401) {
            let refreshed = false;
            if (rToken) {
              try {
                const refreshRes = await fetch('/api/auth/refresh', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ refreshToken: rToken }),
                });
                if (refreshRes.ok) {
                  const rData = await refreshRes.json();
                  if (rData.accessToken) {
                    setAccessToken(rData.accessToken);
                    localStorage.setItem('chitchat_access_token', rData.accessToken);
                    if (rData.refreshToken) {
                      setRefreshToken(rData.refreshToken);
                      localStorage.setItem('chitchat_refresh_token', rData.refreshToken);
                    }
                    if (rData.user) {
                      setCurrentUser(rData.user);
                      localStorage.setItem('chitchat_current_user', JSON.stringify(rData.user));
                    }
                    setStage('dashboard');
                    refreshed = true;
                    return;
                  }
                }
              } catch (reErr) {
                console.error('Token refresh attempt failed:', reErr);
              }
            }
            if (!refreshed) {
              // Expired or invalid token: clear stale credentials and show login
              localStorage.removeItem('chitchat_current_user');
              localStorage.removeItem('chitchat_access_token');
              localStorage.removeItem('chitchat_refresh_token');
              setCurrentUser(null);
              setAccessToken('');
              setRefreshToken('');
              setStage('auth');
              return;
            }
          }
        } catch {
          // If temporarily offline, stay in dashboard
          setStage('dashboard');
          return;
        }
      }

      // 4. Check active Supabase session
      try {
        const { data: sbSessionData } = await supabase.auth.getSession();
        if (sbSessionData?.session?.user?.email && !token) {
          await syncSupabaseSessionWithBackend(
            sbSessionData.session.user.email,
            sbSessionData.session.user.id,
            sbSessionData.session.access_token,
            sbSessionData.session.user.user_metadata
          );
        }
      } catch {}
    };

    handleInitialAuth();

    // 5. Purge dummy accounts from device localStorage against PostgreSQL
    const validateDeviceAccounts = async () => {
      try {
        const raw = localStorage.getItem('chitchat_saved_accounts');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed) || parsed.length === 0) return;

        const accountIds = parsed.map((a: any) => a.user?.id).filter(Boolean);
        const usernames = parsed.map((a: any) => a.user?.username).filter(Boolean);

        const res = await fetch('/api/auth/validate-saved-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountIds, usernames }),
        });
        const valData = await res.json();
        if (res.ok && Array.isArray(valData.validAccounts)) {
          const validMap = new Map();
          valData.validAccounts.forEach((va: any) => {
            if (va.user?.id) validMap.set(va.user.id, va.user);
            if (va.user?.username) validMap.set(va.user.username.toLowerCase(), va.user);
          });

          const cleaned = parsed
            .filter((a: any) => {
              if (currentUser && (a.user?.id === currentUser.id || a.user?.username?.toLowerCase() === currentUser.username?.toLowerCase())) {
                return true;
              }
              return validMap.has(a.user?.id) || validMap.has(a.user?.username?.toLowerCase());
            })
            .map((a: any) => {
              const fresh = validMap.get(a.user?.id) || validMap.get(a.user?.username?.toLowerCase()) || a.user;
              fresh.avatar = getSafeAvatar(fresh.avatar || fresh.avatarUrl);
              fresh.avatarUrl = fresh.avatar;
              return { ...a, user: fresh };
            });

          setSavedAccounts(cleaned);
          localStorage.setItem('chitchat_saved_accounts', JSON.stringify(cleaned));
        }
      } catch (err) {
        console.error('Account validation error:', err);
      }
    };
    validateDeviceAccounts();

    // 6. Browser popstate routing listener
    const handlePopState = () => {
      const path = window.location.pathname.toLowerCase();
      if (path === '/login' || path === '/signin' || path === '/signup' || path === '/register') {
        setAuthInitialMode(path === '/signup' || path === '/register' ? 'signup' : 'login');
        setStage('auth');
      } else if (path === '/' || path === '/landing') {
        const rawUser = localStorage.getItem('chitchat_current_user');
        const rawToken = localStorage.getItem('chitchat_access_token');
        setStage(rawUser && rawToken ? 'dashboard' : 'landing');
      }
    };
    window.addEventListener('popstate', handlePopState);

    // 7. Listen for Supabase onAuthStateChange (Magic link sign-in event)
    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === 'SIGNED_IN' && session?.user?.email) {
          const token = localStorage.getItem('chitchat_access_token');
          if (!token || !currentUser) {
            await syncSupabaseSessionWithBackend(
              session.user.email,
              session.user.id,
              session.access_token,
              session.user.user_metadata
            );
          }
        }
      }
    );

    return () => {
      window.removeEventListener('popstate', handlePopState);
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('chitchat_saved_accounts', JSON.stringify(savedAccounts));
    } catch {}
  }, [savedAccounts]);

  const handleEnterAuth = (mode: 'login' | 'signup' = 'login') => {
    setAuthInitialMode(mode);
    setStage('auth');
    const targetPath = mode === 'signup' ? '/signup' : '/login';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccess = (authData: {
    user: any;
    accessToken: string;
    refreshToken: string;
    session: any;
  }) => {
    setCurrentUser(authData.user);
    setAccessToken(authData.accessToken);
    setRefreshToken(authData.refreshToken);

    // Save active authentication tokens to persistent storage
    localStorage.setItem('chitchat_current_user', JSON.stringify(authData.user));
    localStorage.setItem('chitchat_access_token', authData.accessToken);
    localStorage.setItem('chitchat_refresh_token', authData.refreshToken);

    setSavedAccounts((prev) => {
      const filtered = prev.filter((a) => a.user.id !== authData.user.id);
      return [
        {
          user: authData.user,
          accessToken: authData.accessToken,
          refreshToken: authData.refreshToken,
        },
        ...filtered,
      ];
    });

    if (window.location.pathname === '/login' || window.location.pathname === '/signup') {
      window.history.replaceState(null, '', '/');
    }

    setStage('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSwitchAccount = async (account?: SavedAccount) => {
    if (account) {
      setCurrentUser(account.user);
      setAccessToken(account.accessToken);
      setRefreshToken(account.refreshToken);
      localStorage.setItem('chitchat_current_user', JSON.stringify(account.user));
      localStorage.setItem('chitchat_access_token', account.accessToken);
      localStorage.setItem('chitchat_refresh_token', account.refreshToken);
      setStage('dashboard');

      // Validate switched account session & refresh if expired
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${account.accessToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.user) handleUserUpdated(data.user);
        } else if (res.status === 401 && account.refreshToken) {
          const rRes = await fetch('/api/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: account.refreshToken }),
          });
          if (rRes.ok) {
            const rData = await rRes.json();
            if (rData.accessToken) {
              handleAuthSuccess({
                user: rData.user || account.user,
                accessToken: rData.accessToken,
                refreshToken: rData.refreshToken || account.refreshToken,
                session: rData.session || null,
              });
              return;
            }
          }
          handleRemoveSavedAccount(account.user?.id || account.user?.username || '');
          handleLogout();
          setAuthNotice('Saved session expired. Please sign in again.');
          setStage('auth');
        }
      } catch {
        // Offline tolerance
      }
    } else {
      setAuthInitialMode('login');
      setStage('auth');
      window.history.pushState(null, '', '/login');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('chitchat_current_user');
    localStorage.removeItem('chitchat_access_token');
    localStorage.removeItem('chitchat_refresh_token');
    supabase.auth.signOut().catch(() => {});
    setCurrentUser(null);
    setAccessToken('');
    setRefreshToken('');
    window.history.replaceState(null, '', '/');
    setStage('landing');
  };

  const handleUserUpdated = (updatedUser: any) => {
    setCurrentUser(updatedUser);
    localStorage.setItem('chitchat_current_user', JSON.stringify(updatedUser));
    setSavedAccounts((prev) =>
      prev.map((a) =>
        a.user.id === updatedUser.id ? { ...a, user: updatedUser } : a
      )
    );
  };

  const handleRemoveSavedAccount = (userIdOrUsername: string) => {
    setSavedAccounts((prev) => {
      const updated = prev.filter(
        (a) =>
          a.user?.id !== userIdOrUsername &&
          a.user?.username?.toLowerCase() !== userIdOrUsername.toLowerCase()
      );
      localStorage.setItem('chitchat_saved_accounts', JSON.stringify(updated));
      return updated;
    });
  };

  // Magic link token sync loading screen
  if (isSyncingMagicLink || (stage === 'dashboard' && (!currentUser || !accessToken))) {
    return (
      <div className="min-h-screen bg-brand-dark flex flex-col items-center justify-center text-white space-y-4 font-['Inter_Tight',sans-serif]">
        <div className="w-12 h-12 rounded-full border-4 border-brand-blue/20 border-t-brand-blue animate-spin" />
        <div className="text-center space-y-1">
          <p className="text-sm text-white font-semibold tracking-wide">
            Signing you into ChitChat...
          </p>
          <p className="text-xs text-[#8E92B2]">
            Verifying magic link &amp; loading your cosmic dashboard
          </p>
        </div>
      </div>
    );
  }

  const renderContent = () => {
    if (stage === 'landing') {
      return <LandingPage onEnterAuth={handleEnterAuth} />;
    }

    if (stage === 'auth') {
      return (
        <AuthPage
          initialMode={authInitialMode}
          initialNotice={authNotice}
          onSuccess={handleAuthSuccess}
          onBackToLanding={() => {
            setAuthNotice(null);
            setStage('landing');
            window.history.replaceState(null, '', '/');
          }}
        />
      );
    }

    if (stage === 'dashboard' && currentUser && accessToken) {
      return (
        <>
          <Dashboard
            token={accessToken}
            currentUser={currentUser}
            savedAccounts={savedAccounts}
            onSwitchAccount={handleSwitchAccount}
            onAddNewAccount={() => {
              setAuthInitialMode('login');
              setStage('auth');
            }}
            onLogout={handleLogout}
            onUserUpdated={handleUserUpdated}
            onRemoveSavedAccount={handleRemoveSavedAccount}
          />
          {currentUser.isOnboarded === false && (
            <NewAccountSetupModal
              currentUser={currentUser}
              token={accessToken}
              onComplete={handleUserUpdated}
            />
          )}
        </>
      );
    }

    return <LandingPage onEnterAuth={handleEnterAuth} />;
  };

  return (
    <>
      {toasts.length > 0 && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[999999] flex flex-col items-center gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-5 py-3 rounded-2xl backdrop-blur-2xl border shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-top-4 duration-200 ${
                t.type === 'success'
                  ? 'bg-[#121B33]/95 border-emerald-500/40 text-emerald-300'
                  : t.type === 'error'
                  ? 'bg-[#2A1020]/95 border-rose-500/40 text-rose-300'
                  : 'bg-[#151036]/95 border-brand-blue/40 text-white'
              }`}
            >
              {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
              {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
              {t.type === 'info' && <Info className="w-4 h-4 text-brand-blue shrink-0" />}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
      <React.Suspense
        fallback={
          <div className="min-h-screen bg-[#070514] flex items-center justify-center">
            <div className="w-9 h-9 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
          </div>
        }
      >
        {renderContent()}
      </React.Suspense>
    </>
  );
}

export default App;
