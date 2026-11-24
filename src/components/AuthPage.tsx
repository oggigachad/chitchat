import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  Heart,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  KeyRound,
  Copy,
  Mail,
  ExternalLink,
  Sparkles,
  Star,
} from 'lucide-react';
import { io } from 'socket.io-client';
import gsap from 'gsap';
import { supabase } from '../lib/supabase';

interface AuthPageProps {
  initialMode?: 'login' | 'signup' | 'recovery';
  initialNotice?: string | null;
  onSuccess: (authData: {
    user: any;
    accessToken: string;
    refreshToken: string;
    session: any;
  }) => void;
  onBackToLanding: () => void;
}

interface LiveOtpDispatch {
  email: string;
  otpCode: string;
  purpose: string;
  expiresAt: number;
  dispatchedAt: string;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));
const YEARS = Array.from({ length: 100 }, (_, i) => String(2026 - i));

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'login',
  initialNotice = null,
  onSuccess,
  onBackToLanding,
}) => {
  const [view, setView] = useState<'login' | 'signup' | 'forgot' | 'otp'>(
    initialMode === 'signup' ? 'signup' : initialMode === 'recovery' ? 'forgot' : 'login'
  );
  const [activePurpose, setActivePurpose] = useState<'login' | 'signup' | 'recovery'>(
    initialMode === 'signup' ? 'signup' : initialMode === 'recovery' ? 'recovery' : 'login'
  );

  const transitionAuthView = (nextView: 'login' | 'signup' | 'forgot') => {
    setError(null);
    setView(nextView);
    setActivePurpose(
      nextView === 'signup' ? 'signup' : nextView === 'forgot' ? 'recovery' : 'login'
    );
  };

  // Form fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [birthMonth, setBirthMonth] = useState('January');
  const [birthDay, setBirthDay] = useState('1');
  const [birthYear, setBirthYear] = useState('2000');

  // Magic link & OTP state
  const [directMagicLink, setDirectMagicLink] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState<string>('');
  const [otpTargetEmail, setOtpTargetEmail] = useState<string>('');
  const [showManualCode, setShowManualCode] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [liveOtpCode, setLiveOtpCode] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);

  // Username availability & suggestions
  const [usernameChecking, setUsernameChecking] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewCardRef = useRef<HTMLDivElement>(null);

  // GSAP Smooth Transition whenever view changes
  useEffect(() => {
    if (!viewCardRef.current) return;
    gsap.fromTo(
      viewCardRef.current,
      { opacity: 0, y: 22, scale: 0.985 },
      { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'power3.out' }
    );
  }, [view]);

  // GSAP floating animation for the left collage cards on login view
  useEffect(() => {
    if (view !== 'login' || !containerRef.current) return;
    const ctx = gsap.context(() => {
      gsap.to('.gsap-float-card-1', {
        y: -8,
        rotation: -7,
        duration: 2.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
      gsap.to('.gsap-float-card-2', {
        y: -10,
        duration: 3.2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        delay: 0.4,
      });
      gsap.to('.gsap-float-card-3', {
        y: -7,
        rotation: 8,
        duration: 2.6,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        delay: 0.8,
      });
    }, containerRef);
    return () => ctx.revert();
  }, [view]);

  // Listen for real-time OTP code from server
  useEffect(() => {
    const socket = io();
    socket.on('auth:otp_dispatched', (payload: LiveOtpDispatch) => {
      if (payload?.otpCode) {
        setLiveOtpCode(payload.otpCode);
      }
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  // Countdown timer
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  // Live username availability check & suggestions on Sign Up
  useEffect(() => {
    if (view !== 'signup') return;
    const clean = username.trim();
    if (clean.length < 3) {
      setUsernameChecking(false);
      setUsernameAvailable(null);
      setUsernameSuggestions([]);
      return;
    }
    let cancelled = false;
    setUsernameAvailable(null);
    const timer = setTimeout(async () => {
      if (cancelled) return;
      setUsernameChecking(true);
      try {
        const res = await fetch(`/api/users/check-username?username=${encodeURIComponent(clean)}`);
        const data = await res.json();
        if (!cancelled) {
          setUsernameAvailable(Boolean(data.available));
          setUsernameSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
        }
      } catch {
        if (!cancelled) {
          setUsernameAvailable(null);
        }
      } finally {
        if (!cancelled) setUsernameChecking(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      setUsernameChecking(false);
      clearTimeout(timer);
    };
  }, [username, view]);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setError('Please enter your mobile number, username, or email.');
      return;
    }

    if (!password) {
      requestOtpForPurpose('login');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Login failed. Please check credentials or sign in with verification code.');
      }
      onSuccess(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const requestOtpForPurpose = async (
    purpose: 'login' | 'signup' | 'recovery',
    e?: React.FormEvent
  ) => {
    if (e) e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const contactVal = identifier.trim();

      // Trigger Supabase email dispatch matching the configured template if email
      if (contactVal.includes('@')) {
        try {
          if (purpose === 'recovery') {
            await supabase.auth.resetPasswordForEmail(contactVal, {
              redirectTo: `${window.location.origin}/?purpose=recovery`,
            });
          } else {
            await supabase.auth.signInWithOtp({
              email: contactVal,
              options: {
                shouldCreateUser: purpose === 'signup',
              },
            });
          }
        } catch (sbErr) {
          // Supabase is supplemental; Django Celery background worker guarantees primary delivery
        }
      }

      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: contactVal,
          email: contactVal,
          purpose,
          username: purpose === 'signup' ? username.trim() : undefined,
          fullName: purpose === 'signup' ? fullName.trim() : undefined,
          password: purpose !== 'recovery' ? password : undefined,
          birthday:
            purpose === 'signup'
              ? `${birthMonth} ${birthDay}, ${birthYear}`
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setUsernameSuggestions(data.suggestions);
          setUsernameAvailable(false);
        }
        throw new Error(data.error || 'Could not send verification email.');
      }

      const resolvedEmail = data.email || contactVal;
      setOtpTargetEmail(resolvedEmail);

      // If user signed in passwordlessly via username/mobile and backend resolved their email, also trigger Supabase OTP
      if (!contactVal.includes('@') && resolvedEmail.includes('@')) {
        try {
          await supabase.auth.signInWithOtp({
            email: resolvedEmail,
            options: { shouldCreateUser: false },
          });
        } catch {
          // Django Celery worker handles primary delivery
        }
      }

      if (data.magicLink) {
        setDirectMagicLink(data.magicLink);
      } else if (data.magicToken) {
        setDirectMagicLink(`${window.location.origin}/?magic_token=${data.magicToken}`);
      }

      if (data.liveOtpDispatch?.otpCode) {
        setLiveOtpCode(data.liveOtpDispatch.otpCode);
        setVerificationCode(data.liveOtpDispatch.otpCode);
      } else {
        setVerificationCode('');
      }

      setActivePurpose(purpose);
      setOtpDigits(['', '', '', '', '', '']);
      const ttlSeconds = data.expiresAt
        ? Math.max(60, Math.round((new Date(data.expiresAt).getTime() - Date.now()) / 1000))
        : 600;
      setCountdown(ttlSeconds);
      setView('otp');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    const code = (overrideCode || verificationCode || otpDigits.join('')).trim();
    if (code.length < 6 || code.length > 8) {
      setError('Please enter the verification code sent to your email.');
      return;
    }

    if (activePurpose === 'recovery' && (!newPassword || newPassword.length < 6)) {
      setError('Please enter a new password (at least 6 characters).');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const contactVal = identifier.trim();
      const emailForSb = (otpTargetEmail || contactVal).trim();
      let supabaseUid: string | undefined;
      let supabaseToken: string | undefined;

      // Verify with Supabase if email
      if (emailForSb.includes('@')) {
        try {
          const { data: sbData } = await supabase.auth.verifyOtp({
            email: emailForSb,
            token: code,
            type: activePurpose === 'recovery' ? 'recovery' : 'email',
          });
          if (sbData?.session) {
            supabaseUid = sbData.session.user.id;
            supabaseToken = sbData.session.access_token;
          }
        } catch (sbErr) {
          // Continue to backend verification
        }
      }

      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: contactVal,
          email: contactVal,
          code,
          supabaseUid,
          supabaseToken,
          newPassword: activePurpose === 'recovery' ? newPassword : undefined,
          deviceName: 'ChitChat Web',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Verification failed. Please check your code.');
      }
      onSuccess(data);
    } catch (err: any) {
      setError(err.message || 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpDigitChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    if (clean.length >= 6) {
      const chars = clean.slice(0, 6).split('');
      setOtpDigits(chars);
      otpInputRefs.current[5]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = clean[clean.length - 1];
    setOtpDigits(next);

    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const autofillOtp = (code: string) => {
    const chars = code.slice(0, 6).split('');
    setOtpDigits(chars);
    handleVerifyOtp(undefined, code);
  };

  return (
    <div
      ref={containerRef}
      className="min-h-screen w-full bg-brand-dark text-white flex flex-col justify-between relative overflow-hidden select-none"
    >
      {/* Ambient Cosmic Purple Background Glow */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] rounded-full bg-brand-blue/15 blur-[140px]" />
        <div className="absolute bottom-0 right-1/4 w-[560px] h-[560px] rounded-full bg-[#312D7C]/40 blur-[150px]" />
      </div>

      {/* VIEW 1: SPLIT LOGIN VIEW (Matches Reference Image 1) */}
      {view === 'login' && (
        <div
          ref={viewCardRef}
          className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1280px] w-full mx-auto items-center"
        >
          {/* Left Hero Showcase Column */}
          <div className="hidden lg:flex lg:col-span-7 flex-col justify-between h-full py-12 px-12 border-r border-white/10">
            {/* Top-left ChitChat Logo */}
            <div className="flex items-center justify-between">
              <button
                onClick={onBackToLanding}
                className="flex items-center gap-2.5 group focus:outline-none"
              >
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#8F9EFF] via-[#A855F7] to-[#EC4899] p-[2px]">
                  <div className="w-full h-full bg-brand-dark rounded-[14px] flex items-center justify-center">
                    <svg
                      viewBox="0 0 256 256"
                      className="h-6 w-6 fill-white"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
                    </svg>
                  </div>
                </div>
              </button>
            </div>

            {/* Center Headline + Overlapping Story Collage */}
            <div className="flex flex-col items-center text-center my-auto space-y-10 px-4">
              <h1 className="text-4xl xl:text-[44px] leading-[1.18] font-medium tracking-tight text-white max-w-lg">
                See everyday moments from your{' '}
                <span className="bg-gradient-to-r from-[#FF7A00] via-[#FF0069] to-[#A855F7] bg-clip-text text-transparent font-semibold">
                  close friends
                </span>
                .
              </h1>

              {/* Overlapping Story Cards Collage (Matches Reference Image 1) */}
              <div className="relative w-[340px] h-[300px] flex items-center justify-center">
                {/* Left Tilted Card */}
                <div className="gsap-float-card-1 absolute left-4 top-6 w-36 h-56 rounded-3xl overflow-hidden border-2 border-white/20 shadow-2xl -rotate-6">
                  <img
                    src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=500&q=80"
                    alt="Story 1"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute -left-3 bottom-12 w-10 h-10 rounded-full bg-gradient-to-tr from-pink-500 to-rose-500 flex items-center justify-center shadow-lg">
                    <Heart className="w-5 h-5 fill-white text-white" />
                  </div>
                </div>

                {/* Right Tilted Card */}
                <div className="gsap-float-card-3 absolute right-4 top-6 w-36 h-56 rounded-3xl overflow-hidden border-2 border-white/20 shadow-2xl rotate-6">
                  <img
                    src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=500&q=80"
                    alt="Story 3"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute -right-2 top-8 px-2.5 py-1 rounded-full bg-emerald-500 text-white text-xs font-bold shadow-lg flex items-center gap-1">
                    <Star className="w-3 h-3 fill-white" />
                  </div>
                </div>

                {/* Center Main Story Card */}
                <div className="gsap-float-card-2 relative z-10 w-44 h-64 rounded-3xl overflow-hidden border-2 border-white/30 shadow-[0_25px_60px_rgba(0,0,0,0.65)]">
                  <img
                    src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=600&q=80"
                    alt="Main Story"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 inset-x-3 h-1 rounded-full bg-white/40 overflow-hidden">
                    <div className="w-2/3 h-full bg-white rounded-full" />
                  </div>
                  <div className="absolute -top-2 -left-3 px-2.5 py-1 rounded-full bg-[#231B42] border border-white/20 text-xs shadow-lg flex items-center gap-1 text-brand-blue">
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <div className="absolute bottom-3 inset-x-3 flex items-center gap-2">
                    <div className="flex-1 h-7 rounded-full border border-white/50 bg-black/30 backdrop-blur-sm" />
                    <Heart className="w-4 h-4 text-white" />
                  </div>
                </div>
              </div>
            </div>

            <div />
          </div>

          {/* Right Sign-In Column (Matches Reference Image 1) */}
          <div className="lg:col-span-5 w-full max-w-[460px] mx-auto px-6 sm:px-10 py-10">
            <div className="flex lg:hidden items-center justify-between mb-8">
              <button
                onClick={onBackToLanding}
                className="flex items-center gap-2 text-sm text-[#B6B8C3] hover:text-white"
              >
                <ChevronLeft className="w-5 h-5" /> Back
              </button>
              <span className="font-semibold text-white">ChitChat</span>
            </div>

            <h2 className="text-lg font-semibold text-white mb-5">
              Log into ChitChat
            </h2>

            {notice && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-start gap-2.5 text-amber-200 text-xs">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-start gap-2.5 text-red-200 text-xs">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={handlePasswordLogin}
              className="space-y-3.5"
            >
              <div>
                <input
                  type="text"
                  required
                  placeholder="Mobile number, username or email"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none transition-colors"
                />
              </div>

              <div>
                <input
                  type="password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-full bg-brand-blue hover:bg-[#9BA8FF] text-brand-dark font-semibold text-sm transition-all disabled:opacity-50 shadow-lg mt-1"
              >
                {loading ? 'Signing in...' : 'Log in'}
              </button>
            </form>

            <div className="text-center my-4">
              <button
                type="button"
                onClick={() => transitionAuthView('forgot')}
                className="text-xs font-medium text-white/85 hover:text-brand-blue transition-colors"
              >
                Forgot password?
              </button>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (!identifier.trim()) {
                    setError('Enter your email above to receive a verification code.');
                    return;
                  }
                  requestOtpForPurpose('login');
                }}
                className="w-full py-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4 text-brand-blue" />
                Sign In with Verification Code (No Password)
              </button>

              <button
                type="button"
                onClick={() => transitionAuthView('signup')}
                className="w-full py-3 rounded-full border border-brand-blue/60 hover:border-brand-blue text-brand-blue hover:bg-brand-blue/10 text-xs font-semibold transition-all"
              >
                Create new account
              </button>
            </div>

            <div className="mt-8 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#B6B8C3]">
              <svg
                viewBox="0 0 256 256"
                className="h-4 w-4 fill-brand-blue"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
              </svg>
              <span>ChitChat</span>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: FORGOT PASSWORD / FIND YOUR ACCOUNT (Matches Reference Image 2) */}
      {view === 'forgot' && (
        <div
          ref={viewCardRef}
          className="relative z-10 flex-1 flex flex-col justify-center max-w-[520px] w-full mx-auto px-6 py-12"
        >
          <button
            type="button"
            onClick={() => transitionAuthView('login')}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white mb-6 -ml-2 transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <h1 className="text-2xl font-bold text-white mb-2">
            Find your account
          </h1>
          <p className="text-xs text-[#B6B8C3] mb-6">
            Enter your mobile number, username or email.
          </p>

          {error && (
            <div className="mb-4 p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-start gap-2.5 text-red-200 text-xs">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => requestOtpForPurpose('recovery', e)}
            className="space-y-4"
          >
            <input
              type="text"
              required
              placeholder="Mobile number, username or email"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-4 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
            />

            <input
              type="password"
              required
              placeholder="New password (applied after code verification)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-4 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
            />

            <p className="text-[11px] text-[#B6B8C3]">
              You may receive notifications from us for security and login purposes.
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-brand-blue hover:bg-[#9BA8FF] text-brand-dark font-semibold text-sm transition-all shadow-lg"
            >
              {loading ? 'Sending code...' : 'Continue'}
            </button>
          </form>
        </div>
      )}

      {/* VIEW 3: SIGN UP VIEW (Matches Reference Image 3) */}
      {view === 'signup' && (
        <div
          ref={viewCardRef}
          className="relative z-10 flex-1 flex flex-col justify-center max-w-[540px] w-full mx-auto px-6 py-10"
        >
          <button
            type="button"
            onClick={() => transitionAuthView('login')}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white mb-4 -ml-2 transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="flex items-center gap-2 text-xs font-semibold text-brand-blue mb-2">
            <svg
              viewBox="0 0 256 256"
              className="h-4 w-4 fill-brand-blue"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
            </svg>
            <span>ChitChat</span>
          </div>

          <h1 className="text-2xl font-bold text-white mb-1.5">
            Get started on ChitChat
          </h1>
          <p className="text-xs text-[#B6B8C3] mb-6">
            Sign up to see photos, videos, and messages from your friends.
          </p>

          {error && (
            <div className="mb-4 p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-start gap-2.5 text-red-200 text-xs">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => requestOtpForPurpose('signup', e)}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                Mobile number or email
              </label>
              <input
                type="text"
                required
                placeholder="Mobile number or email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
              />
              <p className="text-[11px] text-[#B6B8C3] mt-1.5">
                You may receive notifications from us.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                Birthday
              </label>
              <div className="grid grid-cols-3 gap-3">
                <select
                  value={birthMonth}
                  onChange={(e) => setBirthMonth(e.target.value)}
                  className="bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-3.5 py-3.5 text-xs text-white focus:outline-none"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m} className="bg-brand-dark">
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={birthDay}
                  onChange={(e) => setBirthDay(e.target.value)}
                  className="bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-3.5 py-3.5 text-xs text-white focus:outline-none"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d} className="bg-brand-dark">
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  className="bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-3.5 py-3.5 text-xs text-white focus:outline-none"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y} className="bg-brand-dark">
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white mb-1.5">
                Name
              </label>
              <input
                type="text"
                required
                placeholder="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-white">
                  Username
                </label>
                {username.trim().length >= 3 && (
                  <span
                    className={`text-[11px] font-semibold ${usernameChecking
                      ? 'text-[#8E92B2]'
                      : usernameAvailable === true
                        ? 'text-emerald-400'
                        : usernameAvailable === false
                          ? 'text-rose-400'
                          : 'text-[#8E92B2]'
                      }`}
                  >
                    {usernameChecking
                      ? 'Checking...'
                      : usernameAvailable === true
                        ? 'Available'
                        : usernameAvailable === false
                          ? 'Username not available'
                          : ''}
                  </span>
                )}
              </div>
              <input
                type="text"
                required
                placeholder="Username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                className={`w-full bg-[#120F2D]/90 border rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none transition-colors ${usernameAvailable === false
                  ? 'border-rose-500/70 focus:border-rose-400'
                  : usernameAvailable === true
                    ? 'border-emerald-500/60 focus:border-emerald-400'
                    : 'border-white/20 focus:border-brand-blue'
                  }`}
              />
              {usernameAvailable === false && usernameSuggestions.length > 0 && (
                <div className="mt-2.5 p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                  <p className="text-[11px] font-semibold text-[#B6B8C3]">
                    Suggested available usernames:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {usernameSuggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => {
                          setUsername(sug);
                          setUsernameAvailable(true);
                          setUsernameSuggestions([]);
                          setError(null);
                        }}
                        className="px-3 py-1 rounded-full bg-brand-blue/15 hover:bg-brand-blue/30 border border-brand-blue/40 text-xs font-semibold text-brand-blue transition-colors"
                      >
                        @{sug}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-brand-blue hover:bg-[#9BA8FF] text-brand-dark font-semibold text-sm transition-all shadow-lg mt-2"
            >
              {loading ? 'Sending verification code...' : 'Submit'}
            </button>
          </form>
        </div>
      )}

      {/* VIEW 4: VERIFICATION CODE CONFIRMATION (MATCHES EMAIL OTP TEMPLATE) */}
      {view === 'otp' && (
        <div
          ref={viewCardRef}
          className="relative z-10 flex-1 flex flex-col justify-center max-w-[500px] w-full mx-auto px-6 py-10"
        >
          <button
            type="button"
            onClick={() =>
              transitionAuthView(
                activePurpose === 'signup'
                  ? 'signup'
                  : activePurpose === 'recovery'
                    ? 'forgot'
                    : 'login'
              )
            }
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white mb-4 -ml-2 transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <div className="text-center space-y-5">
            <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-3xl bg-brand-blue/15 border border-brand-blue/30 mx-auto flex items-center justify-center shadow-lg shadow-brand-blue/10">
              <Mail className="w-9 h-9 sm:w-10 sm:h-10 text-brand-blue" />
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {activePurpose === 'recovery' ? 'Reset your password' : 'Verify your email'}
              </h1>
              <p className="text-xs sm:text-sm text-[#B6B8C3] max-w-sm mx-auto">
                Enter the verification code sent to:
              </p>
              <div className="inline-block px-4 py-1.5 rounded-full bg-white/10 border border-white/15 text-brand-blue font-semibold text-xs sm:text-sm max-w-full truncate shadow-inner">
                {otpTargetEmail || identifier}
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-start gap-2.5 text-red-200 text-xs text-left">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={(e) => handleVerifyOtp(e)} className="space-y-4 pt-1">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#B6B8C3] uppercase tracking-wider">
                  Verification Code
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    autoFocus
                    placeholder="· · · · · · · ·"
                    value={verificationCode}
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '').slice(0, 8);
                      setVerificationCode(clean);
                      if (error) setError(null);
                    }}
                    className="w-full text-center text-2xl sm:text-3xl font-extrabold tracking-[8px] sm:tracking-[12px] bg-[#120F2D]/90 border border-brand-blue/40 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-brand-blue placeholder:text-[#8E92B2]/40 placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-brand-blue/30 transition-all shadow-inner font-mono"
                  />
                </div>
                <p className="text-[11px] text-[#8E92B2]">
                  Enter the 6 or 8-digit code from your email (e.g. 32053676)
                </p>
              </div>

              {activePurpose === 'recovery' && (
                <div className="space-y-1.5 text-left pt-1">
                  <label className="block text-xs font-semibold text-[#B6B8C3]">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="Enter your new password (min. 6 characters)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-[#120F2D]/90 border border-white/20 focus:border-brand-blue rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || verificationCode.trim().length < 6}
                className="w-full py-3.5 rounded-full bg-brand-blue hover:bg-[#9BA8FF] text-brand-dark font-semibold text-sm transition-all shadow-lg shadow-brand-blue/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : activePurpose === 'recovery' ? (
                  'Reset Password & Sign In'
                ) : (
                  'Verify Code & Sign In'
                )}
              </button>
            </form>

            <div className="space-y-2.5 pt-2">
              {directMagicLink && (
                <a
                  href={directMagicLink}
                  className="w-full py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-white/90 font-medium text-xs flex items-center justify-center gap-2 transition-all"
                >
                  <Sparkles className="w-3.5 h-3.5 text-brand-blue" />
                  Direct Sign-In Link (Instant Entry)
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  window.location.href = `mailto:${identifier.trim()}`;
                }}
                className="w-full py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-[#B6B8C3] hover:text-white flex items-center justify-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Email App
              </button>

              <div className="flex items-center justify-between text-xs text-[#B6B8C3] pt-2">
                <span>
                  {countdown > 0 ? (
                    <>
                      Resend code in{' '}
                      <strong className="text-brand-blue">
                        {Math.floor(countdown / 60)}:
                        {String(countdown % 60).padStart(2, '0')}
                      </strong>
                    </>
                  ) : (
                    "Didn't receive a code?"
                  )}
                </span>
                <button
                  type="button"
                  disabled={countdown > 0 || loading}
                  onClick={() => requestOtpForPurpose(activePurpose)}
                  className="flex items-center gap-1 text-brand-blue hover:underline font-semibold disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Resend code
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView(
                    activePurpose === 'signup'
                      ? 'signup'
                      : activePurpose === 'recovery'
                        ? 'forgot'
                        : 'login'
                  );
                }}
                className="w-full py-2 text-xs text-[#8E92B2] hover:text-white transition-colors"
              >
                Use a different email address
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer Links matching Reference Images */}
      <footer className="relative z-10 border-t border-white/10 py-5 px-6 text-center text-[11px] text-[#8E92B2] space-y-2">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <span>ChitChat</span>
          <span>About</span>
          <span>Blog</span>
          <span>Jobs</span>
          <span>Help</span>
          <span>Privacy</span>
          <span>Terms</span>
          <span>Locations</span>
          <span>ChitChat Lite</span>
          <span>Threads</span>
          <span>Verified</span>
        </div>
        <div>English · © 2026 ChitChat</div>
      </footer>
    </div>
  );
};
