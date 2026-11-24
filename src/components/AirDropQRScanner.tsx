import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  CheckCircle2,
  X,
  Zap,
  QrCode,
  Bluetooth,
  Camera,
  UserPlus,
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import { showToast } from '../lib/toast';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';

interface AirDropModalProps {
  token: string;
  currentUser: any;
  users: any[];
  socket?: Socket | null;
  onClose: () => void;
  onFollowSuccess?: (targetUser: any) => void;
}

export const AirDropQRScanner: React.FC<AirDropModalProps> = ({
  token,
  currentUser,
  users,
  socket,
  onClose,
  onFollowSuccess,
}) => {
  const [mode, setMode] = useState<'airdrop' | 'qr'>('airdrop');
  const [connectingUser, setConnectingUser] = useState<any | null>(null);
  const [successUser, setSuccessUser] = useState<any | null>(null);
  const [radarUsers, setRadarUsers] = useState<any[]>([]);
  const [bluetoothScanning, setBluetoothScanning] = useState(false);
  const [bluetoothDeviceName, setBluetoothDeviceName] = useState<string | null>(null);

  // Camera QR Scanner state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const timersRef = useRef<number[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualHandle, setManualHandle] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  // Join real-time AirDrop Nearby radar room via Socket.IO / Redis
  useEffect(() => {
    if (!socket || !currentUser?.id) return;

    const handleNearbyList = (payload: { users: any[] }) => {
      if (Array.isArray(payload?.users)) {
        setRadarUsers(payload.users.filter((u) => String(u.id) !== String(currentUser.id)));
      }
    };

    socket.on('airdrop:nearby_list', handleNearbyList);
    socket.emit('airdrop:join', {
      id: currentUser.id,
      username: currentUser.username,
      fullName: currentUser.fullName,
      avatar: currentUser.avatar || currentUser.avatarUrl,
    });

    return () => {
      socket.emit('airdrop:leave');
      socket.off('airdrop:nearby_list', handleNearbyList);
    };
  }, [socket, currentUser?.id]);

  // Combine actively broadcasting AirDrop radar users + currently online users (never offline/self)
  const nearbyUsers = (() => {
    const seen = new Set<string>();
    const list: any[] = [];
    for (const u of radarUsers) {
      const uid = String(u.id);
      if (uid !== String(currentUser.id) && !seen.has(uid)) {
        seen.add(uid);
        list.push({ ...u, isAirDropBroadcasting: true });
      }
    }
    for (const u of users) {
      const uid = String(u.id);
      if (uid !== String(currentUser.id) && u.presence === 'online' && !seen.has(uid)) {
        seen.add(uid);
        list.push(u);
      }
    }
    return list.slice(0, 6);
  })();

  // Start / Stop live camera QR scanner when switching to 'qr' mode
  useEffect(() => {
    if (mode !== 'qr') {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let scanTimer: any = null;

    const startCamera = async () => {
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => { });
        }

        // Use native BarcodeDetector if available
        const BarcodeDetectorCtor = (window as any).BarcodeDetector;
        if (BarcodeDetectorCtor) {
          const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
          scanTimer = setInterval(async () => {
            if (!videoRef.current || videoRef.current.readyState < 2) return;
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                clearInterval(scanTimer);
                handleScannedValue(codes[0].rawValue);
              }
            } catch {
              // ignore single frame error
            }
          }, 450);
        }
      } catch {
        if (!cancelled) {
          setCameraError('Camera access denied or unavailable. Enter a username below to follow instantly.');
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (scanTimer) clearInterval(scanTimer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [mode]);

  const extractUsernameFromQr = (raw: string) => {
    const clean = raw.trim();
    try {
      if (clean.startsWith('http://') || clean.startsWith('https://')) {
        const url = new URL(clean);
        const seg = url.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
        if (seg) return seg.replace(/^@/, '');
      }
    } catch {
      // fall through
    }
    return clean.replace(/^@/, '');
  };

  const handleScannedValue = async (rawValue: string) => {
    const targetUsername = extractUsernameFromQr(rawValue);
    if (!targetUsername) return;
    if (targetUsername.toLowerCase() === (currentUser.username || '').toLowerCase()) {
      showToast('That is your own QR code.', 'info');
      return;
    }
    const matched = users.find((u) => (u.username || '').toLowerCase() === targetUsername.toLowerCase());
    await handleAirDropConnect(matched || { id: targetUsername, username: targetUsername, fullName: targetUsername });
  };

  const handleBluetoothScan = async () => {
    const bt = (navigator as any).bluetooth;
    if (!bt || !bt.requestDevice) {
      showToast('Web Bluetooth is not supported in this browser. Nearby radar is active over Wi-Fi/Socket.', 'info');
      return;
    }
    setBluetoothScanning(true);
    try {
      const device = await bt.requestDevice({ acceptAllDevices: true });
      if (device?.name) {
        setBluetoothDeviceName(device.name);
        showToast(`Paired nearby device: ${device.name}`, 'success');
      }
    } catch {
      // User cancelled Bluetooth picker
    } finally {
      setBluetoothScanning(false);
    }
  };

  const handleAirDropConnect = async (target: any) => {
    if (String(target.id) === String(currentUser.id) || (target.username || '').toLowerCase() === (currentUser.username || '').toLowerCase()) {
      showToast('You cannot follow yourself.', 'error');
      return;
    }
    setConnectingUser(target);
    try {
      const res = await fetch('/api/social/qr-follow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUsername: target.username }),
      });
      const data = await res.json();
      const t1 = window.setTimeout(() => {
        if (!mountedRef.current) return;
        setConnectingUser(null);
        if (res.ok) {
          setSuccessUser(target);
          onFollowSuccess?.(target);
          showToast(`Connected with @${target.username}!`, 'success');
          const t2 = window.setTimeout(() => {
            if (!mountedRef.current) return;
            setSuccessUser(null);
            onClose();
          }, 1200);
          timersRef.current.push(t2);
        } else {
          showToast(data.error || 'AirDrop follow could not be completed.', 'error');
        }
      }, 600);
      timersRef.current.push(t1);
    } catch {
      if (mountedRef.current) {
        setConnectingUser(null);
        showToast('AirDrop connection error.', 'error');
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-4 select-none animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-[#130E30]/95 border border-white/20 rounded-[36px] p-6 shadow-[0_25px_80px_rgba(0,0,0,0.9)] text-white overflow-hidden">
        {/* Radar Ambient Ripple Circles */}
        {mode === 'airdrop' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
            <div className="w-44 h-44 rounded-full border border-brand-blue/20 animate-ping duration-1000" />
            <div className="w-72 h-72 rounded-full border border-brand-blue/15 animate-pulse duration-700" />
            <div className="w-96 h-96 rounded-full border border-purple-500/10 animate-pulse duration-1000" />
            <div className="absolute w-64 h-64 bg-brand-blue/20 rounded-full blur-[100px]" />
          </div>
        )}

        {/* Top Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10 relative z-10">
          <div className="flex items-center gap-2">
            {mode === 'airdrop' ? (
              <Radio className="w-5 h-5 text-brand-blue animate-pulse" />
            ) : (
              <QrCode className="w-5 h-5 text-brand-blue" />
            )}
            <h3 className="text-base font-bold text-white tracking-tight">
              {mode === 'airdrop' ? 'AirDrop Nearby' : 'Scan QR Code'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-[#B6B8C3] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher: AirDrop Bluetooth Radar vs Live QR Camera */}
        <div className="relative z-10 grid grid-cols-2 gap-2 mt-4 p-1 rounded-2xl bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={() => setMode('airdrop')}
            className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${mode === 'airdrop'
              ? 'bg-brand-blue text-brand-dark shadow'
              : 'text-[#B6B8C3] hover:text-white'
              }`}
          >
            <Bluetooth className="w-3.5 h-3.5" />
            <span>AirDrop Nearby</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('qr')}
            className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${mode === 'qr'
              ? 'bg-brand-blue text-brand-dark shadow'
              : 'text-[#B6B8C3] hover:text-white'
              }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Scan QR</span>
          </button>
        </div>

        {mode === 'airdrop' ? (
          <>
            {/* Radar Center Status */}
            <div className="relative z-10 text-center py-4 space-y-2">
              <p className="text-xs text-[#B6B8C3]">
                {connectingUser
                  ? `Sending AirDrop follow to @${connectingUser.username}...`
                  : successUser
                    ? `Connected with @${successUser.username}!`
                    : bluetoothDeviceName
                      ? `Bluetooth device detected: ${bluetoothDeviceName}`
                      : 'Scanning for nearby active ChitChat users...'}
              </p>
              <button
                type="button"
                onClick={handleBluetoothScan}
                disabled={bluetoothScanning}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white transition-colors"
              >
                <Bluetooth className="w-3.5 h-3.5 text-brand-blue" />
                <span>{bluetoothScanning ? 'Scanning Bluetooth...' : 'Scan Bluetooth Devices'}</span>
              </button>
            </div>

            {/* Nearby Online / Broadcasting People */}
            {nearbyUsers.length === 0 ? (
              <div className="relative z-10 py-8 text-center space-y-1.5">
                <p className="text-xs font-semibold text-white">No nearby active users right now</p>
                <p className="text-[11px] text-[#8E92B2]">
                  Ask a friend nearby to open ChitChat AirDrop or switch to Scan QR.
                </p>
              </div>
            ) : (
              <div className="relative z-10 py-4 grid grid-cols-3 gap-y-6 gap-x-4">
                {nearbyUsers.map((u) => {
                  const isConnecting = connectingUser?.id === u.id;
                  const isSuccess = successUser?.id === u.id;

                  return (
                    <button
                      key={u.id}
                      onClick={() => handleAirDropConnect(u)}
                      disabled={isConnecting || !!connectingUser}
                      className="flex flex-col items-center gap-2 group focus:outline-none"
                    >
                      <div className="relative">
                        <div
                          className={`p-1 rounded-full transition-all duration-300 ${isSuccess
                            ? 'bg-emerald-400 ring-4 ring-emerald-400/30 scale-110 shadow-[0_0_25px_rgba(52,211,153,0.8)]'
                            : isConnecting
                              ? 'bg-brand-blue animate-spin ring-4 ring-brand-blue/30 scale-105'
                              : 'bg-gradient-to-tr from-[#312D7C] to-brand-blue group-hover:scale-110 group-hover:shadow-[0_0_20px_rgba(77,103,255,0.6)]'
                            }`}
                        >
                          <img
                            src={getSafeAvatar(u.avatar || u.avatarUrl)}
                            alt={u.username}
                            onError={onAvatarError}
                            className="w-16 h-16 rounded-full object-cover border-2 border-brand-dark"
                          />
                        </div>
                        <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#130E30]" />
                        {isSuccess && (
                          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center border-2 border-brand-dark shadow">
                            <CheckCircle2 className="w-4 h-4 text-white" />
                          </div>
                        )}
                        {isConnecting && (
                          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-brand-blue text-brand-dark flex items-center justify-center border-2 border-brand-dark animate-pulse shadow">
                            <Zap className="w-3.5 h-3.5 fill-current" />
                          </div>
                        )}
                      </div>
                      <div className="text-center max-w-[90px]">
                        <div className="text-xs font-bold text-white truncate group-hover:text-brand-blue transition-colors">
                          {u.fullName || u.username}
                        </div>
                        <div className="text-[10px] text-[#B6B8C3] truncate">
                          @{u.username}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* Live Camera QR Scanner View */
          <div className="relative z-10 py-4 space-y-4">
            <div className="relative w-full aspect-square max-h-64 rounded-2xl overflow-hidden bg-black border border-white/15 flex items-center justify-center">
              {cameraError ? (
                <div className="p-6 text-center text-xs text-[#B6B8C3] space-y-2">
                  <Camera className="w-8 h-8 text-brand-blue mx-auto opacity-70" />
                  <p>{cameraError}</p>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-6 border-2 border-brand-blue/80 rounded-2xl shadow-[0_0_30px_rgba(143,158,255,0.4)]" />
                </>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (manualHandle.trim()) {
                  handleScannedValue(manualHandle.trim());
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                placeholder="Or enter @username / profile link..."
                value={manualHandle}
                onChange={(e) => setManualHandle(e.target.value)}
                className="flex-1 bg-white/5 border border-white/15 focus:border-brand-blue rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!manualHandle.trim() || !!connectingUser}
                className="px-4 py-2.5 rounded-xl bg-brand-blue text-brand-dark text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Follow</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
