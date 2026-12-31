import {drag} from './drag';
import React, { useState, useEffect, useRef } from 'react';
import { getSafeAvatar, onAvatarError } from '../lib/avatar';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Lock,
  UserPlus,
  X,
  Smile,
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
  onStarted: (call: any) => void;
  onError: (message: string) => void;
  isBackgroundTab?: boolean;
  onMaximize?: () => void;
  onCallEnded?: () => void;
}

export const CallStudio: React.FC<CallStudioProps> = ({
  token,
  currentUser,
  socket,
  calls,
  users,
  onRefreshCalls,
  initialActiveCall,
  onStarted,
  onError,
  isBackgroundTab = false,
  onMaximize,
  onCallEnded,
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
  const displayRef = useRef<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteUser, setRemoteUser] = useState<any | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);

  // Explicit call lifecycle status tied cleanly to activeCall
  const [callStatus, setCallStatus] = useState<'idle' | 'calling' | 'negotiating' | 'connected'>('idle');
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);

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
      }).catch(() => { });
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

    const remoteMediaStream = new MediaStream();
    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((t) => {
          if (!remoteMediaStream.getTracks().some((et) => et.id === t.id)) {
            remoteMediaStream.addTrack(t);
          }
        });
      } else if (event.track) {
        if (!remoteMediaStream.getTracks().some((et) => et.id === event.track.id)) {
          remoteMediaStream.addTrack(event.track);
        }
      }
      // Always pass a new MediaStream wrapper so React re-renders when video/screen tracks arrive
      const freshStream = new MediaStream(remoteMediaStream.getTracks());
      setRemoteStream(freshStream);

      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = freshStream;
        remoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = freshStream;
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (peerConnectionRef.current !== pc) return;
      if (pc.connectionState === 'connected') setCallStatus('connected');
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') setCallStatus('negotiating');
    };
    setCallStatus('negotiating');
    peerConnectionRef.current = pc;
    return pc;
  };

  // Call duration timer starts ONLY once callStatus is 'connected'
  useEffect(() => {
    if (!activeCall || callStatus !== 'connected') return;
    const interval = setInterval(() => {
      setCallDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeCall, callStatus]);

  useEffect(() => {
    if (!socket) return;
    const handleReaction = (payload: { id: string; emoji: string; senderName: string }) => {
      setFloatingReactions((prev) => [...prev, payload]);
      setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((r) => r.id !== payload.id));
      }, 3500);
    };
    socket.on('call:reaction', handleReaction);
    const otherParticipant = (activeCall?.participants || []).find(
    (p: any) => String(p?.id || p) !== String(currentUser?.id)
  );
  const peerObj = remoteUser || (typeof otherParticipant === 'object' ? otherParticipant : users.find((u) => String(u.id) === String(otherParticipant)));
  const peerDisplayName = peerObj?.fullName || peerObj?.username || activeCall?.roomName || 'Call';
  const peerAvatar = getSafeAvatar(peerObj?.avatar || peerObj?.avatarUrl);
  const hasRemoteVideo = Boolean(remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));
  const formatDuration = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return () => {
      socket.off('call:reaction', handleReaction);
    };
  }, [socket]);

  useEffect(() => {
    if (localVideoRef.current && localStream && localVideoRef.current.srcObject !== localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream, activeCall, pipMode, cameraOff, audioOnly, screenStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream && remoteVideoRef.current.srcObject !== remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [remoteStream, activeCall, pipMode, callStatus]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [screenStream, activeCall, pipMode]);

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
    const otherParticipant = (activeCall?.participants || []).find(
    (p: any) => String(p?.id || p) !== String(currentUser?.id)
  );
  const peerObj = remoteUser || (typeof otherParticipant === 'object' ? otherParticipant : users.find((u) => String(u.id) === String(otherParticipant)));
  const peerDisplayName = peerObj?.fullName || peerObj?.username || activeCall?.roomName || 'Call';
  const peerAvatar = getSafeAvatar(peerObj?.avatar || peerObj?.avatarUrl);
  const hasRemoteVideo = Boolean(remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));
  const formatDuration = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [pushToTalk, activeCall, currentUser, localStream]);

  const mediaGeneration = useRef(0);
  useEffect(() => () => {
    mediaGeneration.current++;
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    displayRef.current?.getTracks().forEach(track => track.stop());
    peerConnectionRef.current?.close();
  }, []);

  const startLocalMedia = async (callId: string, type: 'video' | 'voice' | 'group', deviceId?: string) => {
    const generation = ++mediaGeneration.current;
    let stream: MediaStream;
    try {
      const audio = { echoCancellation: true, noiseSuppression: noiseCancellation };
      const video = deviceId ? { deviceId: { exact: deviceId } } : { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio, video: type === 'voice' ? false : video });
      } catch (error) {
        if (type === 'voice' || generation !== mediaGeneration.current) throw error;
        stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
      }
    } catch {
      if (generation !== mediaGeneration.current) return;
      onError('Could not access the microphone. Check permissions and try again.');
      setActiveCall(null);
      setCallStatus('idle');
      onCallEnded?.();
      await fetch(`/api/calls/${callId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'ended' }),
      }).catch(() => {});
      return;
    }
    if (generation !== mediaGeneration.current) {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    localStreamRef.current = stream;
    setLocalStream(stream);
    const audioOnly = stream.getVideoTracks().length === 0;
    setCameraOff(audioOnly);
    setAudioOnly(audioOnly);
  };

  const stopAllMedia = () => {
    mediaGeneration.current++;
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    pendingIceCandidatesRef.current = [];
    setRemoteStream(null);
    setRemoteUser(null);
    setCallStatus('idle');
    setCallDurationSeconds(0);
    const activeLocal = localStreamRef.current || localStream;
    if (activeLocal) {
      activeLocal.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setLocalStream(null);
    }
    if (displayRef.current) {
      displayRef.current.getTracks().forEach((t) => t.stop());
      displayRef.current = null;
      setScreenStream(null);
    }
  };

  // Attach remoteStream to <audio> element so voice-only calls always play audio
  useEffect(() => {
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play().catch(() => { });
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

    const handleUserJoined = async (data: { callId?: string; socketId: string; user: any }) => {
      if (data.callId && data.callId !== activeCall.id) return;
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

    const handleSignal = async (payload: { callId?: string; fromSocketId: string; signalData: any; fromUser: any }) => {
      if (payload.callId && payload.callId !== activeCall.id) return;
      if (payload.fromUser) setRemoteUser(payload.fromUser);
      let pc = peerConnectionRef.current;
      if (!pc) {
        pc = initPeerConnection(activeCall.id, activeCall.iceServers);
      }

      const { signalData } = payload;
      try {
        if (signalData.type === 'offer') {
          const isPolite = String(currentUser?.id || '') < String(payload.fromUser?.id || '');
          const offerCollision = pc.signalingState !== 'stable';
          if (offerCollision && !isPolite) {
            // Impolite peer ignores colliding offer; polite peer will accept ours
            return;
          }

          if (offerCollision) {
            await pc.setLocalDescription({ type: 'rollback' } as any).catch(() => {});
          }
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
          onCallEnded?.();
        }
      }
    };

    const handleRejoinRoom = () => {
      if (localStreamRef.current) socket.emit('webrtc:join-room', { callId: activeCall.id, user: currentUser });
    };

    socket.on('auth:ready', handleRejoinRoom);
    socket.on('webrtc:user-joined', handleUserJoined);
    socket.on('webrtc:signal', handleSignal);
    socket.on('call:ended', handleCallEnded);
    socket.on('call:state_updated', handleCallEnded);

    const otherParticipant = (activeCall?.participants || []).find(
    (p: any) => String(p?.id || p) !== String(currentUser?.id)
  );
  const peerObj = remoteUser || (typeof otherParticipant === 'object' ? otherParticipant : users.find((u) => String(u.id) === String(otherParticipant)));
  const peerDisplayName = peerObj?.fullName || peerObj?.username || activeCall?.roomName || 'Call';
  const peerAvatar = getSafeAvatar(peerObj?.avatar || peerObj?.avatarUrl);
  const hasRemoteVideo = Boolean(remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));
  const formatDuration = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return () => {
      socket.emit('room:leave', {room:'call:' + activeCall.id});
      socket.off('auth:ready', handleRejoinRoom);
      socket.off('webrtc:user-joined', handleUserJoined);
      socket.off('webrtc:signal', handleSignal);
      socket.off('call:ended', handleCallEnded);
      socket.off('call:state_updated', handleCallEnded);
    };
  }, [socket, activeCall?.id]);

  // Join only after the listeners and local tracks are ready.
  useEffect(() => {
    if (socket?.connected && activeCall && localStream) {
      socket.emit('webrtc:join-room', { callId: activeCall.id, user: currentUser });
    }
  }, [socket, activeCall?.id, localStream]);

  // Auto-join when accepting an incoming call or starting a call from chat
  useEffect(() => {
    if (initialActiveCall && initialActiveCall.id !== activeCall?.id) {
      const cType = (initialActiveCall.callType || initialActiveCall.type || 'video') as 'video' | 'voice' | 'group';
      handleJoinExistingCall({ ...initialActiveCall, callType: cType });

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
      setCallStatus('calling');
      setCallDurationSeconds(0);
      setActiveCall(data.call);
      onStarted(data.call);
      await startLocalMedia(data.call.id, callType, selectedVideoDevice || undefined);
      onRefreshCalls();
    } else {
      onError(data.error || 'Could not start call');
    }
  };

  const handleJoinExistingCall = async (call: any) => {
    setCallStatus('calling');
    setCallDurationSeconds(0);
    setActiveCall(call);
    const cType = (call.callType || call.type || 'video') as 'video' | 'voice' | 'group';
    await startLocalMedia(call.id, cType);
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    const endedCall = activeCall;
    stopAllMedia();
    setActiveCall(null);
    onCallEnded?.();
    await fetch(`/api/calls/${endedCall.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'ended' }),
    }).catch(() => { });
    if (endedCall.conversationId) {
      const label = endedCall.callType === 'voice' ? 'Audio' : 'Video';
      await fetch(`/api/conversations/${endedCall.conversationId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: `📞 ${label} call ended` }),
      }).catch(() => { });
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

  const renegotiateOffer = async () => {
    const pc = peerConnectionRef.current;
    if (!pc || !activeCall || !socket) return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc:signal', {
        callId: activeCall.id,
        signalData: offer,
        fromUser: currentUser,
      });
    } catch (err) {
      console.error('Renegotiation error:', err);
    }
  };

  const toggleCamera = async () => {
    const turningOn = cameraOff;
    const activeLocal = localStreamRef.current || localStream;
    const existingVideoTracks = activeLocal?.getVideoTracks() || [];

    if (turningOn && existingVideoTracks.length === 0) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const camTrack = camStream.getVideoTracks()[0];
        if (camTrack) {
          const baseStream = activeLocal || new MediaStream();
          baseStream.addTrack(camTrack);
          localStreamRef.current = baseStream;
          setLocalStream(new MediaStream(baseStream.getTracks()));
          if (peerConnectionRef.current && !displayRef.current) {
            const sender = peerConnectionRef.current.getTransceivers().find(t=>t.receiver.track.kind==='video')?.sender;
            if (sender) {
              await sender.replaceTrack(camTrack);
            } else {
              peerConnectionRef.current.addTrack(camTrack, baseStream);
              await renegotiateOffer();
            }
          }
        }
        setAudioOnly(false);
        setCameraOff(false);
      } catch (err) {
        console.error('Failed to enable camera:', err);
      }
      return;
    }

    existingVideoTracks.forEach((t) => {
      t.enabled = turningOn;
    });
    if (turningOn) setAudioOnly(false);
    setCameraOff(!cameraOff);
  };

  const toggleScreenShare = async () => {
    const pushVideoTrack = async (track: MediaStreamTrack | null, streamForAdd?: MediaStream) => {
      const pc = peerConnectionRef.current;
      if (!pc) return;
      const sender = pc.getTransceivers().find(t=>t.receiver.track.kind==='video')?.sender;
      if (sender) {
        await sender.replaceTrack(track).catch(() => {});
      } else if (track && streamForAdd) {
        pc.addTrack(track, streamForAdd);
        await renegotiateOffer();
      }
    };

    if (displayRef.current) {
      displayRef.current.getTracks().forEach((t) => t.stop());
      displayRef.current = null;
      setScreenStream(null);
      const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
      await pushVideoTrack(camTrack);
      return;
    }
    try {
      const generation = mediaGeneration.current;
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      if (generation !== mediaGeneration.current) {
        displayStream.getTracks().forEach(t => t.stop());
        return;
      }
      displayRef.current = displayStream;
      const screenTrack = displayStream.getVideoTracks()[0];
      if (screenTrack) {
        await pushVideoTrack(screenTrack, displayStream);
        screenTrack.onended = () => {
          displayRef.current = null;
          setScreenStream(null);
          const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
          pushVideoTrack(camTrack);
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

  const otherParticipant = (activeCall?.participants || []).find(
    (p: any) => String(p?.id || p) !== String(currentUser?.id)
  );
  const peerObj = remoteUser || (typeof otherParticipant === 'object' ? otherParticipant : users.find((u) => String(u.id) === String(otherParticipant)));
  const peerDisplayName = peerObj?.fullName || peerObj?.username || activeCall?.roomName || 'Call';
  const peerAvatar = getSafeAvatar(peerObj?.avatar || peerObj?.avatarUrl);
  const hasRemoteVideo = Boolean(remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));
  const formatDuration = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  const [reactionsOpen, setReactionsOpen] = useState(false);

  // Auto-cut call if unanswered for > 30 seconds
  useEffect(() => {
    if (!activeCall || !['calling','negotiating'].includes(callStatus)) return;
    const timeout = setTimeout(() => {
      handleEndCall();
    }, 30000);
    return () => clearTimeout(timeout);
  }, [activeCall, callStatus]);

  useEffect(() => {
    if (activeCall) {
      setPipMode(Boolean(isBackgroundTab));
    }
  }, [isBackgroundTab, activeCall]);

  useEffect(() => {
    if (!activeCall) return;
    const endOnUnload = () => {
      try {
        fetch(`/api/calls/${activeCall.id}`, {
          method: 'PUT',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: 'ended' }),
        });
      } catch {
        // ignore unload errors
      }
      const activeLocal = localStreamRef.current;
      if (activeLocal) activeLocal.getTracks().forEach((t) => t.stop());
    };
    window.addEventListener('beforeunload', endOnUnload);
    window.addEventListener('pagehide', endOnUnload);
    return () => {
      window.removeEventListener('beforeunload', endOnUnload);
      window.removeEventListener('pagehide', endOnUnload);
    };
  }, [activeCall, token]);

  if (!activeCall) return (
    <section className="mx-auto w-full max-w-2xl p-6">
    </section>
  );

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      <div onPointerDown={pipMode?drag:undefined}
        style={{ right:pipMode?undefined:'0',bottom:pipMode?undefined:'0',backgroundColor: '#0B141A', color: '#ffffff' }}
        className={`${
          pipMode
            ? 'fixed bottom-5 right-5 w-80 h-52 z-[9999] rounded-2xl border border-white/15 shadow-2xl'
            : 'fixed inset-0 z-[9999]'
        } overflow-hidden flex flex-col transition-all`}
      >
        {/* Minimal Top Bar */}
        <div
          style={{ backgroundColor: '#0B141A', color: '#ffffff' }}
          className="flex items-center justify-between px-4 py-3 shrink-0"
        >
          <span className="text-xs font-semibold text-white/90">ChitChat</span>
          {!pipMode && (
            <div className="flex items-center gap-1.5 text-xs text-white/70">
              <Lock className="w-3.5 h-3.5" />
              <span>End-to-end encrypted</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !pipMode;
              setPipMode(next);
              if (!next) onMaximize?.();
            }}
            aria-label={pipMode ? 'Maximize call' : 'Minimize call'}
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors"
          >
            {pipMode ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Center Stage */}
        <div
          style={{ backgroundColor: '#111B21' }}
          className="relative flex-1 mx-2 rounded-2xl flex flex-col items-center justify-center overflow-hidden"
        >
          {hasRemoteVideo ? (
            <>
              <video ref={remoteVideoRef} muted autoPlay playsInline className="w-full h-full object-cover" />
              <div className="absolute top-3 left-3 bg-black/60 px-3 py-1 rounded-full text-xs text-white flex items-center gap-2">
                <span>{peerDisplayName}</span>
                <span className="text-white/75 tabular-nums">{formatDuration(callDurationSeconds)}</span>
              </div>
            </>
          ) : screenStream ? (
            <video ref={screenVideoRef} autoPlay playsInline className="w-full h-full object-contain bg-black" />
          ) : (
            <div className="flex flex-col items-center justify-center text-center px-4">
              <img
                src={peerAvatar}
                alt={peerDisplayName}
                onError={onAvatarError}
                className={`${pipMode ? 'w-14 h-14' : 'w-28 h-28'} rounded-full object-cover border border-white/15`}
              />
              <h2 className={`${pipMode ? 'mt-2 text-sm' : 'mt-4 text-xl'} font-semibold text-white`}>
                {peerDisplayName}
              </h2>
              <p className="mt-0.5 text-xs text-white/70 tabular-nums">
                {callStatus === 'connected'
                  ? formatDuration(callDurationSeconds)
                  : activeCall?.peerOnline || peerObj?.presence === 'online'
                    ? 'Connecting…'
                    : 'Calling...'}
              </p>
            </div>
          )}

          {!pipMode && (screenStream || (localStream && !cameraOff && !audioOnly)) && (
            <div className="absolute bottom-3 right-3 w-40 h-28 rounded-xl overflow-hidden border border-white/15 bg-black shadow-lg">
              {screenStream ? (
                <video ref={screenVideoRef} autoPlay playsInline className="w-full h-full object-contain" />
              ) : (
                <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              )}
            </div>
          )}

          {/* Floating Reactions */}
          {floatingReactions.length > 0 && (
            <div className="absolute bottom-4 left-4 flex gap-2 pointer-events-none z-20">
              {floatingReactions.map((r) => (
                <div
                  key={r.id}
                  className="bg-black/75 px-3 py-1.5 rounded-full text-sm flex items-center gap-1.5 border border-white/15"
                >
                  <span className="text-lg">{r.emoji}</span>
                  <span className="text-xs text-white">{r.senderName}</span>
                </div>
              ))}
            </div>
          )}

          {/* Reactions Popover */}
          {!pipMode && reactionsOpen && (
            <div
              style={{ backgroundColor: '#1F2C34', color: '#ffffff' }}
              className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/15 shadow-2xl px-3 py-2 flex items-center gap-2 z-20"
            >
              {(['👍', '❤️', '😂', '😮', '🔥', '👏'] as const).map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    sendReaction(emoji);
                    setReactionsOpen(false);
                  }}
                  className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-xl transition-transform hover:scale-110"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

        </div>

        {/* Minimal Bottom Control Bar */}
        <div
          style={{ backgroundColor: '#0B141A' }}
          className={`flex items-center justify-between ${pipMode ? 'px-3 py-2' : 'px-5 py-3.5'} shrink-0`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleCamera}
              aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
              className={`${pipMode ? 'w-8 h-8' : 'w-11 h-11'} rounded-full flex items-center justify-center transition-colors ${
                cameraOff ? 'bg-white text-black' : 'bg-[#202C33] text-white hover:bg-[#2A3942]'
              }`}
            >
              {cameraOff ? <VideoOff className={pipMode ? 'w-4 h-4' : 'w-5 h-5'} /> : <Video className={pipMode ? 'w-4 h-4' : 'w-5 h-5'} />}
            </button>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`${pipMode ? 'w-8 h-8' : 'w-11 h-11'} rounded-full flex items-center justify-center transition-colors ${
                micMuted ? 'bg-white text-black' : 'bg-[#202C33] text-white hover:bg-[#2A3942]'
              }`}
            >
              {micMuted ? <MicOff className={pipMode ? 'w-4 h-4' : 'w-5 h-5'} /> : <Mic className={pipMode ? 'w-4 h-4' : 'w-5 h-5'} />}
            </button>
          </div>

          {!pipMode && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setReactionsOpen((prev) => !prev);
                }}
                aria-label="Send reaction"
                style={{
                  backgroundColor: reactionsOpen ? '#2563EB' : '#202C33',
                  color: '#ffffff',
                }}
                className="w-11 h-11 rounded-full flex items-center justify-center transition-colors hover:opacity-90"
              >
                <Smile className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={toggleScreenShare}
                aria-label="Share screen"
                style={{
                  backgroundColor: screenStream ? '#2563EB' : '#202C33',
                  color: '#ffffff',
                }}
                className="w-11 h-11 rounded-full flex items-center justify-center transition-colors hover:opacity-90"
              >
                <MonitorUp className="w-5 h-5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleEndCall}
            aria-label="End call"
            className={`${pipMode ? 'px-3.5 py-1.5' : 'px-6 py-2.5'} rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center transition-colors`}
          >
            <PhoneOff className={pipMode ? 'w-4 h-4' : 'w-5 h-5'} />
          </button>
        </div>
      </div>
    </>
  );
};
