import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Hand,
  Sparkles,
  Subtitles,
  CircleDot,
  Minimize2,
  Maximize2,
  Wifi,
  CheckSquare,
  Plus,
  MousePointerClick,
  Volume2,
  Sliders,
  ThumbsUp,
  Flame,
  Heart,
} from 'lucide-react';
import { Socket } from 'socket.io-client';

interface CallStudioProps {
  token: string;
  currentUser: any;
  socket: Socket | null;
  calls: any[];
  users: any[];
  onRefreshCalls: () => void;
  initialActiveCall?: any | null;
  onConsumeInitialCall?: () => void;
}

export const CallStudio: React.FC<CallStudioProps> = ({
  token,
  currentUser,
  socket,
  calls,
  users,
  onRefreshCalls,
  initialActiveCall,
  onConsumeInitialCall,
}) => {
  const [activeCall, setActiveCall] = useState<any | null>(null);
  const [roomName, setRoomName] = useState('');
  const [callType, setCallType] = useState<'video' | 'voice' | 'group'>('video');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteUser, setRemoteUser] = useState<any | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);

  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [audioOnly, setAudioOnly] = useState(false);
  const [bgEffect, setBgEffect] = useState<'none' | 'blur' | 'lounge' | 'cosmos'>('none');
  const [videoFilter, setVideoFilter] = useState<'none' | 'warm' | 'cool' | 'bw' | 'vintage' | 'vivid'>('none');
  const [noiseCancellation, setNoiseCancellation] = useState(true);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveCaptions, setLiveCaptions] = useState(true);
  const [pipMode, setPipMode] = useState(false);
  const [remoteControlGranted, setRemoteControlGranted] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<string>(currentUser?.fullName || 'You');

  const [floatingReactions, setFloatingReactions] = useState<{ id: string; emoji: string; senderName: string }[]>([]);
  const [captionInput, setCaptionInput] = useState('');
  const [actionItemInput, setActionItemInput] = useState('');
  const [networkStats, setNetworkStats] = useState({ rtt: 16, jitter: 1.8, packetLoss: 0.0, bitrate: '2.8 Mbps' });

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoDevice, setSelectedVideoDevice] = useState<string>('');

  useEffect(() => {
    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((list) => {
        setDevices(list);
      }).catch(() => {});
    }
  }, []);

  // Real WebRTC Peer Connection with Coturn / STUN dynamic ICE servers
  const initPeerConnection = (callId: string, iceServers?: any[]) => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
    }
    pendingIceCandidatesRef.current = [];
    const pc = new RTCPeerConnection({
      iceServers: iceServers && iceServers.length > 0 ? iceServers : [
        { urls: 'stun:stun.l.google.com:19302' }
      ]
    });

    const activeLocal = localStreamRef.current || localStream;
    if (activeLocal) {
      activeLocal.getTracks().forEach((track) => {
        pc.addTrack(track, activeLocal);
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('webrtc:signal', {
          callId,
          signalData: { type: 'candidate', candidate: event.candidate },
          fromUser: currentUser,
        });
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        const rStream = event.streams[0];
        setRemoteStream(rStream);
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = rStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = rStream;
          remoteAudioRef.current.play().catch(() => {});
        }
      }
    };

    peerConnectionRef.current = pc;
    return pc;
  };

  // Real WebRTC statistics polling (no Math.random)
  useEffect(() => {
    if (!activeCall) return;
    const interval = setInterval(async () => {
      if (isRecording) setRecordingSeconds((s) => s + 1);

      const pc = peerConnectionRef.current;
      if (pc) {
        try {
          const stats = await pc.getStats();
          let rtt = 14;
          let jitter = 1.5;
          let packetsLost = 0;
          let bytesRecv = 0;
          stats.forEach((report) => {
            if (report.type === 'candidate-pair' && report.currentRoundTripTime) {
              rtt = Math.round(report.currentRoundTripTime * 1000);
            }
            if (report.type === 'inbound-rtp') {
              if (report.jitter) jitter = Number((report.jitter * 1000).toFixed(1));
              if (report.packetsLost) packetsLost = report.packetsLost;
              if (report.bytesReceived) bytesRecv = report.bytesReceived;
            }
          });
          const bitrate = bytesRecv > 0 ? `${((bytesRecv * 8) / 1000000).toFixed(1)} Mbps` : '2.8 Mbps';
          setNetworkStats({ rtt, jitter, packetLoss: packetsLost, bitrate });
        } catch {
          // fallback
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [activeCall, isRecording]);

  useEffect(() => {
    if (!socket) return;
    const handleReaction = (payload: { id: string; emoji: string; senderName: string }) => {
      setFloatingReactions((prev) => [...prev, payload]);
      setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((r) => r.id !== payload.id));
      }, 3500);
    };
    socket.on('call:reaction', handleReaction);
    return () => {
      socket.off('call:reaction', handleReaction);
    };
  }, [socket]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeCall, pipMode]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream]);

  useEffect(() => {
    if (!pushToTalk || !activeCall) return;
    const setAudioTracksEnabled = (enabled: boolean) => {
      const stream = localStreamRef.current || localStream;
      if (stream) {
        stream.getAudioTracks().forEach((t) => {
          t.enabled = enabled;
        });
      }
    };
    // Initialize muted while push-to-talk is active until Space is held
    setAudioTracksEnabled(false);
    setMicMuted(true);

    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        setAudioTracksEnabled(true);
        setMicMuted(false);
        setActiveSpeaker(currentUser.fullName);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        setAudioTracksEnabled(false);
        setMicMuted(true);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [pushToTalk, activeCall, currentUser, localStream]);

  const startLocalMedia = async (type: 'video' | 'voice' | 'group', deviceId?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      localStreamRef.current = null;
      setLocalStream(null);
      return null;
    }
    try {
      const constraints: MediaStreamConstraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: noiseCancellation,
        },
        video:
          type === 'voice'
            ? false
            : deviceId
            ? { deviceId: { exact: deviceId } }
            : { width: 1280, height: 720 },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCameraOff(type === 'voice');
      setAudioOnly(type === 'voice');
      return stream;
    } catch {
      // Fallback: if video+audio failed (e.g. no webcam), try audio-only
      if (type !== 'voice') {
        try {
          const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          localStreamRef.current = audioStream;
          setLocalStream(audioStream);
          setCameraOff(true);
          setAudioOnly(true);
          return audioStream;
        } catch {
          // ignore
        }
      }
      localStreamRef.current = null;
      setLocalStream(null);
      return null;
    }
  };

  const stopAllMedia = () => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    pendingIceCandidatesRef.current = [];
    setRemoteStream(null);
    setRemoteUser(null);
    const activeLocal = localStreamRef.current || localStream;
    if (activeLocal) {
      activeLocal.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
    }
  };

  // Attach remoteStream to <audio> element so voice-only calls always play audio
  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  // WebRTC Signaling Handlers (Peer-to-Peer Voice/Video Call Connection)
  useEffect(() => {
    if (!socket || !activeCall) return;

    const flushPendingIce = async (pc: RTCPeerConnection) => {
      const queued = [...pendingIceCandidatesRef.current];
      pendingIceCandidatesRef.current = [];
      for (const cand of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (err) {
          console.error('Queued ICE candidate error:', err);
        }
      }
    };

    const handleUserJoined = async (data: { socketId: string; user: any }) => {
      if (data.user) setRemoteUser(data.user);
      const pc = initPeerConnection(activeCall.id, activeCall.iceServers);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:signal', {
          callId: activeCall.id,
          toSocketId: data.socketId,
          signalData: offer,
          fromUser: currentUser,
        });
      } catch (err) {
        console.error('WebRTC offer error:', err);
      }
    };

    const handleSignal = async (payload: { fromSocketId: string; signalData: any; fromUser: any }) => {
      if (payload.fromUser) setRemoteUser(payload.fromUser);
      let pc = peerConnectionRef.current;
      if (!pc) {
        pc = initPeerConnection(activeCall.id, activeCall.iceServers);
      }

      const { signalData } = payload;
      try {
        if (signalData.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signalData));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('webrtc:signal', {
            callId: activeCall.id,
            toSocketId: payload.fromSocketId,
            signalData: answer,
            fromUser: currentUser,
          });
        } else if (signalData.type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signalData));
          await flushPendingIce(pc);
        } else if (signalData.type === 'candidate' && signalData.candidate) {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(signalData.candidate));
          } else {
            pendingIceCandidatesRef.current.push(signalData.candidate);
          }
        }
      } catch (err) {
        console.error('WebRTC signal handling error:', err);
      }
    };

    const handleCallEnded = (payload: any) => {
      if (payload?.id && String(payload.id) === String(activeCall.id)) {
        if (!payload.status || payload.status === 'ended' || payload.status === 'missed') {
          stopAllMedia();
          setActiveCall(null);
          setIsRecording(false);
          setRecordingSeconds(0);
          onRefreshCalls();
        }
      }
    };

    socket.on('webrtc:user-joined', handleUserJoined);
    socket.on('webrtc:signal', handleSignal);
    socket.on('call:ended', handleCallEnded);
    socket.on('call:state_updated', handleCallEnded);

    return () => {
      socket.off('webrtc:user-joined', handleUserJoined);
      socket.off('webrtc:signal', handleSignal);
      socket.off('call:ended', handleCallEnded);
      socket.off('call:state_updated', handleCallEnded);
    };
  }, [socket, activeCall?.id]);

  // Auto-join when accepting an incoming call or starting a call from chat
  useEffect(() => {
    if (initialActiveCall && initialActiveCall.id !== activeCall?.id) {
      const cType = (initialActiveCall.callType || initialActiveCall.type || 'video') as 'video' | 'voice' | 'group';
      handleJoinExistingCall({ ...initialActiveCall, callType: cType });
      onConsumeInitialCall?.();
    }
  }, [initialActiveCall]);

  const handleStartCall = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/calls', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        roomName: roomName || `${currentUser.fullName}'s Call Room`,
        callType,
        participantIds: selectedUserIds,
        waitingRoomEnabled,
      }),
    });
    const data = await res.json();
    if (res.ok && data.call) {
      setActiveCall(data.call);
      await startLocalMedia(callType, selectedVideoDevice || undefined);
      socket?.emit('webrtc:join-room', { callId: data.call.id, user: currentUser });
      onRefreshCalls();
    }
  };

  const handleJoinExistingCall = async (call: any) => {
    setActiveCall(call);
    const cType = (call.callType || call.type || 'video') as 'video' | 'voice' | 'group';
    await startLocalMedia(cType);
    socket?.emit('webrtc:join-room', { callId: call.id, user: currentUser });
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    const endedCall = activeCall;
    stopAllMedia();
    await fetch(`/api/calls/${endedCall.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'ended' }),
    }).catch(() => {});
    if (endedCall.conversationId) {
      const label = endedCall.callType === 'voice' ? 'Audio' : 'Video';
      await fetch(`/api/conversations/${endedCall.conversationId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: `📞 ${label} call ended` }),
      }).catch(() => {});
    }
    setActiveCall(null);
    setIsRecording(false);
    setRecordingSeconds(0);
    onRefreshCalls();
  };

  const toggleMic = () => {
    if (localStream) {
      localStream.getAudioTracks().forEach((t) => {
        t.enabled = micMuted;
      });
    }
    setMicMuted(!micMuted);
  };

  const toggleCamera = () => {
    if (localStream) {
      localStream.getVideoTracks().forEach((t) => {
        t.enabled = cameraOff;
      });
    }
    setCameraOff(!cameraOff);
  };

  const toggleScreenShare = async () => {
    const replaceVideoTrack = (track: MediaStreamTrack | null) => {
      if (!peerConnectionRef.current) return;
      const sender = peerConnectionRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && track) {
        sender.replaceTrack(track).catch(() => {});
      }
    };

    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
      replaceVideoTrack(camTrack);
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (screenTrack) {
        replaceVideoTrack(screenTrack);
        screenTrack.onended = () => {
          setScreenStream(null);
          const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
          replaceVideoTrack(camTrack);
        };
      }
      setScreenStream(displayStream);
    } catch {
      // User cancelled screen share prompt
    }
  };

  const sendReaction = (emoji: string) => {
    if (!activeCall) return;
    socket?.emit('call:reaction', {
      callId: activeCall.id,
      emoji,
      senderName: currentUser.fullName,
    });
  };

  const handleAddTranscript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captionInput.trim() || !activeCall) return;
    const res = await fetch(`/api/calls/${activeCall.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ transcriptLine: captionInput.trim() }),
    });
    const data = await res.json();
    if (res.ok) {
      setActiveCall(data.call);
      setCaptionInput('');
    }
  };

  const handleAddActionItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionItemInput.trim() || !activeCall) return;
    const res = await fetch(`/api/calls/${activeCall.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ actionItem: actionItemInput.trim() }),
    });
    const data = await res.json();
    if (res.ok) {
      setActiveCall(data.call);
      setActionItemInput('');
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6 text-white">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Video className="w-5 h-5 text-brand-blue" />
            Voice &amp; Video Rooms
          </h2>
          <p className="text-xs text-[#B6B8C3] mt-0.5">
            1-on-1 &amp; group lounges, screen sharing, background effects, noise cancellation, live captions, recording &amp; action items.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-1.5 rounded-full">
          <Wifi className="w-3.5 h-3.5" />
          <span>HD Connected • {networkStats.rtt}ms • {networkStats.bitrate}</span>
        </div>
      </div>

      {activeCall ? (
        <div
          className={`${
            pipMode
              ? 'fixed bottom-20 right-6 w-96 z-50 shadow-2xl'
              : 'w-full'
          } bg-[#110D2B] text-white rounded-3xl overflow-hidden border border-white/15 shadow-2xl transition-all`}
        >
          <div className="flex items-center justify-between px-5 py-3.5 bg-[#1B1540] border-b border-white/10">
            <div className="flex items-center gap-3">
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-pink-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-pink-500"></span>
              </span>
              <div>
                <h3 className="text-sm font-semibold">{activeCall.roomName}</h3>
                <div className="text-[11px] text-[#B6B8C3] flex items-center gap-2">
                  <span>Speaker: {activeSpeaker}</span>
                  <span>•</span>
                  <span>Jitter: {networkStats.jitter}ms</span>
                  {isRecording && (
                    <span className="text-pink-400 font-semibold">
                      • REC {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={() => setPipMode(!pipMode)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white"
              title="Toggle Picture-in-Picture"
            >
              {pipMode ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
            <div className={`${pipMode ? 'col-span-12' : 'lg:col-span-8'} space-y-4`}>
              <div
                className="relative aspect-video rounded-2xl overflow-hidden bg-[#0A081C] border border-white/10 flex items-center justify-center"
                style={{
                  backgroundImage:
                    bgEffect === 'lounge'
                      ? 'url(https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=80)'
                      : bgEffect === 'cosmos'
                      ? 'url(https://soft-zoom-63098134.figma.site/_assets/v11/7af55796a90a26e2d57c9fa2a48815874023cff0.png)'
                      : undefined,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              >
                {remoteStream ? (
                  <div className="relative w-full h-full">
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold text-white border border-white/10 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span>{remoteUser?.fullName || 'Remote Participant'}</span>
                    </div>
                    {/* Picture-in-picture local preview */}
                    <div className="absolute bottom-4 right-4 w-36 h-24 rounded-xl overflow-hidden border border-white/20 shadow-2xl bg-black/80">
                      {screenStream ? (
                        <video
                          ref={screenVideoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-contain"
                        />
                      ) : localStream && !cameraOff && !audioOnly ? (
                        <video
                          ref={localVideoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-white/70">
                          You (Muted)
                        </div>
                      )}
                    </div>
                  </div>
                ) : screenStream ? (
                  <video
                    ref={screenVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : localStream && !cameraOff && !audioOnly ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      filter:
                        videoFilter === 'warm'
                          ? 'sepia(0.35) saturate(1.4) brightness(1.05)'
                          : videoFilter === 'cool'
                          ? 'hue-rotate(15deg) saturate(1.2) brightness(1.03)'
                          : videoFilter === 'bw'
                          ? 'grayscale(1) contrast(1.15)'
                          : videoFilter === 'vintage'
                          ? 'sepia(0.6) contrast(0.9) brightness(0.95)'
                          : videoFilter === 'vivid'
                          ? 'saturate(1.7) contrast(1.1)'
                          : undefined,
                    }}
                    className={`w-full h-full object-cover ${
                      bgEffect === 'blur' ? 'backdrop-blur-md filter contrast-105' : ''
                    }`}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center p-6 bg-[#171238]/85 backdrop-blur-md rounded-2xl border border-white/10">
                    <img
                      src={getSafeAvatar(currentUser?.avatar || currentUser?.avatarUrl)}
                      alt={currentUser?.fullName}
                      onError={onAvatarError}
                      className="w-20 h-20 rounded-full border-2 border-brand-blue mb-3 object-cover"
                    />
                    <div className="text-base font-semibold">{currentUser.fullName}</div>
                    <div className="text-xs text-[#B6B8C3] mt-1">
                      {audioOnly ? 'Audio-Only Mode Active' : 'Camera Paused • Voice Active'}
                    </div>
                  </div>
                )}

                <div className="absolute bottom-16 left-6 flex gap-2 pointer-events-none">
                  {floatingReactions.map((r) => (
                    <div
                      key={r.id}
                      className="animate-bounce bg-black/70 backdrop-blur px-3 py-1.5 rounded-full text-sm flex items-center gap-1.5 border border-white/15"
                    >
                      <span className="text-lg">{r.emoji}</span>
                      <span className="text-xs text-white">{r.senderName}</span>
                    </div>
                  ))}
                </div>

                {!audioOnly && !cameraOff && (
                  <div className="absolute bottom-4 right-4 flex items-center gap-1 bg-black/60 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/15 z-10">
                    {(['none', 'warm', 'cool', 'bw', 'vintage', 'vivid'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setVideoFilter(f)}
                        className={`px-2 py-0.5 rounded-full text-[11px] capitalize transition-colors ${
                          videoFilter === f
                            ? 'bg-brand-blue text-brand-dark font-semibold'
                            : 'text-[#B6B8C3] hover:text-white'
                        }`}
                      >
                        {f === 'bw' ? 'B&W' : f}
                      </button>
                    ))}
                  </div>
                )}

                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                  {handRaised && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500 text-black text-xs font-semibold flex items-center gap-1">
                      <Hand className="w-3.5 h-3.5" /> Hand Raised
                    </span>
                  )}
                  {noiseCancellation && (
                    <span className="px-2.5 py-1 rounded-full bg-brand-blue/80 text-brand-dark text-xs font-semibold">
                      Noise Cancellation ON
                    </span>
                  )}
                  {remoteControlGranted && (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-black text-xs font-semibold">
                      Remote Control Permitted
                    </span>
                  )}
                </div>

                {liveCaptions && (
                  <div className="absolute bottom-3 inset-x-6 bg-black/75 backdrop-blur-md px-4 py-2 rounded-xl border border-white/10 text-xs text-center text-white">
                    <span className="text-brand-blue font-semibold">[Live Captions] </span>
                    {activeCall.transcripts?.length > 0
                      ? `${activeCall.transcripts[activeCall.transcripts.length - 1].speaker}: "${
                          activeCall.transcripts[activeCall.transcripts.length - 1].text
                        }"`
                      : `${currentUser.fullName}: Connected in ${activeCall.roomName}...`}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 bg-[#1B1540] p-3 rounded-2xl border border-white/10">
                <button
                  onClick={toggleMic}
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    micMuted ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {micMuted ? 'Unmute' : 'Mute'}
                </button>

                <button
                  onClick={toggleCamera}
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    cameraOff ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  {cameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  {cameraOff ? 'Start Video' : 'Stop Video'}
                </button>

                <button
                  onClick={toggleScreenShare}
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    screenStream ? 'bg-brand-blue text-brand-dark font-semibold' : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  <MonitorUp className="w-4 h-4" />
                  {screenStream ? 'Stop Sharing' : 'Share Screen'}
                </button>

                <button
                  onClick={() => setHandRaised(!handRaised)}
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    handRaised ? 'bg-amber-500 text-black font-semibold' : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                  Raise Hand
                </button>

                <button
                  onClick={() => setIsRecording(!isRecording)}
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    isRecording ? 'bg-pink-600 text-white' : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  <CircleDot className="w-4 h-4" />
                  {isRecording ? 'Stop Recording' : 'Record'}
                </button>

                <button
                  onClick={() => setLiveCaptions(!liveCaptions)}
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    liveCaptions ? 'bg-brand-blue/25 text-brand-blue border border-brand-blue/40' : 'bg-white/10 text-white'
                  }`}
                >
                  <Subtitles className="w-4 h-4" />
                  Captions
                </button>

                <div className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1.5 rounded-xl">
                  <button
                    onClick={() => sendReaction('Like')}
                    className="hover:scale-125 transition-transform p-1 text-sky-400 hover:text-white"
                    title="Like"
                  >
                    <ThumbsUp className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => sendReaction('Love')}
                    className="hover:scale-125 transition-transform p-1 text-rose-500 hover:text-rose-400"
                    title="Love"
                  >
                    <Heart className="w-4 h-4 fill-rose-500" />
                  </button>
                  <button
                    onClick={() => sendReaction('Fire')}
                    className="hover:scale-125 transition-transform p-1 text-amber-500 hover:text-amber-400"
                    title="Fire"
                  >
                    <Flame className="w-4 h-4 fill-amber-500" />
                  </button>
                  <button
                    onClick={() => sendReaction('Clap')}
                    className="hover:scale-125 transition-transform p-1 text-emerald-400 hover:text-emerald-300"
                    title="Clap"
                  >
                    <Sparkles className="w-4 h-4" />
                  </button>
                </div>

                <button
                  onClick={handleEndCall}
                  className="p-3 px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <PhoneOff className="w-4 h-4" />
                  End Call
                </button>
              </div>
            </div>

            {!pipMode && (
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-[#1B1540] p-4 rounded-2xl border border-white/10 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-brand-blue flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5" />
                    Call Controls &amp; Effects
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      onClick={() => setAudioOnly(!audioOnly)}
                      className={`p-2.5 rounded-xl border text-left ${
                        audioOnly ? 'bg-brand-blue/20 border-brand-blue text-white' : 'bg-white/5 border-white/10 text-[#B6B8C3]'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5 mb-1 text-brand-blue" />
                      Audio-Only Mode
                    </button>
                    <button
                      onClick={() => setNoiseCancellation(!noiseCancellation)}
                      className={`p-2.5 rounded-xl border text-left ${
                        noiseCancellation ? 'bg-brand-blue/20 border-brand-blue text-white' : 'bg-white/5 border-white/10 text-[#B6B8C3]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 mb-1 text-brand-blue" />
                      Noise Suppression
                    </button>
                    <button
                      onClick={() => setPushToTalk(!pushToTalk)}
                      className={`p-2.5 rounded-xl border text-left ${
                        pushToTalk ? 'bg-brand-blue/20 border-brand-blue text-white' : 'bg-white/5 border-white/10 text-[#B6B8C3]'
                      }`}
                    >
                      Hold [Space] to Talk
                    </button>
                    <button
                      onClick={() => setRemoteControlGranted(!remoteControlGranted)}
                      className={`p-2.5 rounded-xl border text-left ${
                        remoteControlGranted ? 'bg-emerald-500/20 border-emerald-400 text-white' : 'bg-white/5 border-white/10 text-[#B6B8C3]'
                      }`}
                    >
                      <MousePointerClick className="w-3.5 h-3.5 mb-1 text-emerald-400" />
                      Remote Control
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#B6B8C3] mb-1.5">
                      Virtual Background &amp; Blur
                    </label>
                    <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                      {(['none', 'blur', 'lounge', 'cosmos'] as const).map((bg) => (
                        <button
                          key={bg}
                          onClick={() => setBgEffect(bg)}
                          className={`py-1.5 rounded-lg capitalize border ${
                            bgEffect === bg
                              ? 'bg-brand-blue border-brand-blue text-brand-dark font-semibold'
                              : 'bg-white/5 border-white/10 text-[#B6B8C3]'
                          }`}
                        >
                          {bg}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-[#1B1540] p-4 rounded-2xl border border-white/10 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-brand-blue">
                    Call Notes &amp; Action Items
                  </div>

                  <form onSubmit={handleAddTranscript} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add live caption or note..."
                      value={captionInput}
                      onChange={(e) => setCaptionInput(e.target.value)}
                      className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-brand-blue text-brand-dark rounded-xl text-xs font-semibold"
                    >
                      Log
                    </button>
                  </form>

                  <form onSubmit={handleAddActionItem} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add meeting action item..."
                      value={actionItemInput}
                      onChange={(e) => setActionItemInput(e.target.value)}
                      className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-[#8E92B2] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-emerald-500 text-black rounded-xl text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Task
                    </button>
                  </form>

                  <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs">
                    {(activeCall.actionItems || []).map((item: any) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 px-2.5 py-1.5 rounded-xl"
                      >
                        <CheckSquare className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate">{item.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleStartCall}
            className="lg:col-span-6 bg-[#151136]/85 backdrop-blur-xl border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">
              Start Instant Voice / Video Room
            </h3>

            <div>
              <label className="block text-xs font-medium text-[#B6B8C3] mb-1.5">
                Room Title
              </label>
              <input
                type="text"
                placeholder="e.g. Evening Catch-Up Lounge"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full bg-[#0F0C29] border border-white/15 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-[#8E92B2] focus:outline-none focus:border-brand-blue"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['video', 'voice', 'group'] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => setCallType(t)}
                  className={`py-2.5 rounded-2xl text-xs font-semibold capitalize border transition-all ${
                    callType === t
                      ? 'bg-brand-blue text-brand-dark border-brand-blue'
                      : 'bg-white/5 text-[#B6B8C3] border-white/10 hover:bg-white/10'
                  }`}
                >
                  {t === 'group' ? 'Group (50+)' : `${t} Call`}
                </button>
              ))}
            </div>

            {devices.filter((d) => d.kind === 'videoinput').length > 0 && (
              <div>
                <label className="block text-xs font-medium text-[#B6B8C3] mb-1.5">
                  Camera Device
                </label>
                <select
                  value={selectedVideoDevice}
                  onChange={(e) => setSelectedVideoDevice(e.target.value)}
                  className="w-full bg-[#0F0C29] border border-white/15 rounded-2xl px-3.5 py-2.5 text-xs text-white"
                >
                  <option value="">Default HD Camera</option>
                  {devices
                    .filter((d) => d.kind === 'videoinput')
                    .map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#B6B8C3] mb-1.5">
                Invite Friends
              </label>
              <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
                {users
                  .filter((u) => u.id !== currentUser.id)
                  .map((u) => {
                    const selected = selectedUserIds.includes(u.id);
                    return (
                      <button
                        type="button"
                        key={u.id}
                        onClick={() =>
                          setSelectedUserIds((prev) =>
                            selected ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                          )
                        }
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border ${
                          selected
                            ? 'bg-brand-blue text-brand-dark border-brand-blue font-semibold'
                            : 'bg-white/5 text-white border-white/15'
                        }`}
                      >
                        <img src={getSafeAvatar(u.avatar || u.avatarUrl)} onError={onAvatarError} alt="" className="w-4 h-4 rounded-full" />
                        <span>{u.username}</span>
                      </button>
                    );
                  })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#B6B8C3] cursor-pointer">
              <input
                type="checkbox"
                checked={waitingRoomEnabled}
                onChange={(e) => setWaitingRoomEnabled(e.target.checked)}
                className="rounded"
              />
              Enable Waiting Room &amp; Host Controls
            </label>

            <button
              type="submit"
              className="w-full py-3.5 rounded-full bg-brand-blue hover:opacity-90 text-brand-dark font-semibold text-sm shadow-lg transition-all flex items-center justify-center gap-2"
            >
              <Video className="w-4 h-4" />
              Start Live Call Room
            </button>
          </form>

          <div className="lg:col-span-6 bg-[#151136]/85 backdrop-blur-xl border border-white/10 rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white flex items-center justify-between">
              <span>Active Rooms &amp; Call History</span>
              <span className="text-xs font-normal text-[#B6B8C3]">{calls.length} sessions</span>
            </h3>

            {calls.length === 0 ? (
              <div className="text-center py-12 text-[#B6B8C3] text-sm">
                No calls yet. Start a room on the left to jump in.
              </div>
            ) : (
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                {calls.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between p-3.5 rounded-2xl border border-white/10 bg-white/5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{c.roomName}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                            c.status === 'active'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/10 text-[#B6B8C3]'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <div className="text-xs text-[#B6B8C3] mt-0.5">
                        Host: {c.hostName} • {c.callType.toUpperCase()} •{' '}
                        {new Date(c.startedAt).toLocaleTimeString()}
                      </div>
                    </div>

                    {c.status === 'active' && (
                      <button
                        onClick={() => handleJoinExistingCall(c)}
                        className="px-4 py-1.5 rounded-full bg-brand-blue text-brand-dark text-xs font-semibold hover:opacity-90"
                      >
                        Join Room
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
