import {drag} from './drag';
import React, { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

type Member = { id: string; fullName: string; username: string; callState: string };
type Session = { id: string; type: string; participants: Member[]; iceServers?: RTCIceServer[] };
type Packet = { callId: string; sid: string; uid: string; signal?: {
  retry?: boolean; visual?: boolean; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit;
}};
type Peer = { pc: RTCPeerConnection; uid: string; queue: Promise<void>; pending: RTCIceCandidateInit[] };

function Tile({ stream, video, local, label }: {
  stream?: MediaStream; video: boolean; local: boolean; label: string;
}) {
  const element = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el=element.current;
    if(!el || !stream)return;
    el.srcObject=new MediaStream(stream.getVideoTracks());
    const start=()=>{if(el.paused)void el.play().catch(()=>{});};
    el.onloadedmetadata=start;
    start();
    return ()=>{el.onloadedmetadata=null;el.srcObject=null;};
  }, [stream, video]);
  useEffect(()=>{
    const el=audio.current;
    if(!el || !stream)return;
    el.srcObject=new MediaStream(stream.getAudioTracks());
    void el.play().catch(()=>{});
    return ()=>{el.srcObject=null;};
  },[stream]);
  return <div className="relative rounded-2xl overflow-hidden bg-slate-800 grid place-items-center min-h-32">
    {video && stream ? <video className="absolute inset-0 w-full h-full object-contain" autoPlay muted playsInline ref={element}/>
      : <span className="text-3xl font-bold">{label[0]}</span>}
    {!local && stream && <audio ref={audio} autoPlay />}
    <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 text-sm">{label}</span>
  </div>;
}

export function GroupCall({ call, socket, token, me, onClose, onError }: {
  call: Session; socket: Socket | null; token: string; me: string;
  onClose: () => void; onError: (message: string) => void;
}) {
  const video = call.type === 'video';
  const [members, setMembers] = useState(call.participants);
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [muted, setMuted] = useState(false);
  const [hidden, setHidden] = useState(!video);
  const [sharing,setSharing] = useState(false);
  const [visual,setVisual] = useState<Record<string,boolean>>({});
  const change = useRef(async (_screen:boolean)=>{});
  const [small,setSmall] = useState(false);
  const callbacks = useRef({ onClose, onError });
  callbacks.current = { onClose, onError };
  const auth = useRef(token);
  auth.current = token;
  const leave = useRef(() => {});
  useEffect(() => {
    const callId = call.id;
    let closed = false;
    let media: MediaStream | undefined;
    const peers = new Map<string, Peer>();
    const earlyIce = new Map<string, RTCIceCandidateInit[]>();
    const update = (status: string) => fetch('/api/calls/' + callId, {
      method: 'PUT', keepalive: status === 'ended',
      headers: { Authorization: 'Bearer ' + auth.current, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const hangUp = () => {
      if (closed) return;
      void update('ended').catch(() => callbacks.current.onError('Could not reach call service'));
      callbacks.current.onClose();
    };
    leave.current = hangUp;
    const drop = (sid: string) => {
      const peer = peers.get(sid);
      if (!peer) return;
      peers.delete(sid);
      peer.pc.close();
      if (!closed) setStreams(old => {
        const next = { ...old };
        delete next[peer.uid];
        return next;
      });
    };
    const reset = () => [...peers.keys()].forEach(drop);
    const join = () => {
      if (media && !closed && socket?.connected) socket.emit('group:join', { callId });
    };
    const canvas = document.createElement('canvas');
    canvas.width=640;
    canvas.height=360;
    const ctx=canvas.getContext('2d')!;
    const source=document.createElement('video');
    source.muted=true; source.playsInline=true;
    const outgoing=canvas.captureStream(12).getVideoTracks()[0];
    let frame=0;
    const paint=setInterval(()=>{
      if(!source.srcObject && ++frame%12!==0)return;
      ctx.fillRect(0,0,640,360);
      if(source.srcObject && source.videoWidth){
        const scale=Math.min(640/source.videoWidth,360/source.videoHeight);
        const w=source.videoWidth*scale,h=source.videoHeight*scale;
        ctx.drawImage(source,(640-w)/2,(360-h)/2,w,h);
      }
    },83);
    const useSource=(track?:MediaStreamTrack)=>{
      ctx.fillRect(0,0,640,360);
      source.srcObject=track ? new MediaStream([track]):null;
      if(track)void source.play().catch(()=>callbacks.current.onError('Unable to start video'));
    };
    let camera: MediaStreamTrack | undefined;
    let display: MediaStreamTrack | undefined;
    let enabled = video;
    const publish = async () => {
      if (!media || closed) return;
      const track = display || (enabled ? camera : undefined);
      const local = new MediaStream([...media.getAudioTracks(), ...(track ? [track] : [])]);
      setStreams(old=>({...old,[me]:local}));
      setHidden(!track);
      setSharing(Boolean(display));
      useSource(track);
      for(const target of peers.keys())socket?.emit('group:signal',{callId,target,signal:{visual:Boolean(track)}});
    };
    change.current = async screen => {
      try {
        if (screen && display) { display.stop(); display=undefined; }
        else if (screen) {
          const [track]=(await navigator.mediaDevices.getDisplayMedia({video:true})).getVideoTracks();
          if(closed) return track.stop();
          display=track;
          track.onended=()=>{display=undefined;void publish();};
        } else if(enabled) { camera?.stop(); camera=undefined; enabled=false; }
        else {
          const [track]=(await navigator.mediaDevices.getUserMedia({video:{width:640,height:360}})).getVideoTracks();
          if(closed) return track.stop();
          camera=track; enabled=true;
        }
        await publish();
      } catch {callbacks.current.onError('Could not switch video source');}
    };
    const receive = ({ callId: id, sid, uid, signal }: Packet) => {
      if (closed || !media || id !== callId || uid === me) return;
      const send = (signal: Packet['signal']) => {
        if (peers.has(sid)) socket?.emit('group:signal', { callId, target: sid, signal });
      };
      const sendRetry=()=>send({retry:true});
      let peer = peers.get(sid);
      if (!peer) {
        // Late relay candidates from a previous socket must never replace a working connection.
        if (signal && !signal.description) {
          if (signal.candidate) {
            const queue=earlyIce.get(sid) || [];
            if(queue.length<32) earlyIce.set(sid,[...queue,signal.candidate]);
          }
          return;
        }
        for (const [other, entry] of peers) if (entry.uid === uid) drop(other);
        const pc = new RTCPeerConnection({ bundlePolicy:'max-bundle', iceServers: call.iceServers ?? [] });
        peer = { pc, uid, queue: Promise.resolve(), pending: earlyIce.get(sid) || [] };
        earlyIce.delete(sid);
        peers.set(sid, peer);
        pc.addTrack(media.getAudioTracks()[0],media);
        pc.addTrack(outgoing,media);
        const remote = new MediaStream();
        pc.onicecandidate = e => { if (e.candidate) send({ candidate: e.candidate.toJSON() }); };
        pc.ontrack = e => {
          remote.addTrack(e.track);
          const stream = new MediaStream(remote.getTracks());
          if (stream && peers.has(sid)) setStreams(old => ({ ...old, [uid]: stream }));
        };
        // Some relays stall during gathering without ever firing a failed state.
        // Only the original offerer retries, avoiding simultaneous offers.
        if (!signal) {
          for(const delay of [6500,14000]) window.setTimeout(()=>{
            if(peers.get(sid)?.pc===pc && pc.connectionState==='new' && pc.signalingState==='stable'){
              receive({sid,uid,callId,signal:{retry:true}});
            }
          },delay);
        }
        let restarts=0;
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed') {
            if(restarts++ >= 2){
              callbacks.current.onError('A participant lost connection');
              drop(sid);
              return;
            }
            // One side owns negotiation so both failures cannot issue competing offers.
            if(me < uid) {
              pc.restartIce();
              receive({callId,sid,uid});
            } else sendRetry();

          }
        };
      }
      const { pc, pending } = peer;
      // Existing members offer to each newcomer. Serialize trickled ICE behind SDP.
      peer.queue = peer.queue.then(async () => {
        if (!peers.has(sid)) return;
        if (signal?.visual !== undefined) setVisual(old=>({...old,[uid]:Boolean(signal.visual)}));
        if (!signal || signal.retry) {
          if(pc.signalingState!=='stable')return;
          await pc.setLocalDescription(await pc.createOffer({iceRestart:!!signal?.retry}));
          send({ description: pc.localDescription!, visual:Boolean(display || camera) });
        } else if (signal.description) {
          await pc.setRemoteDescription(signal.description);
          for (const candidate of pending.splice(0)) await pc.addIceCandidate(candidate);
          if (signal.description.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            send({ description: pc.localDescription!, visual:Boolean(display || camera) });
          }
        } else if (signal.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
          else pending.push(signal.candidate);
        }
      }).catch(() => { if (peers.has(sid)) callbacks.current.onError('Unable to connect a participant'); });
    };
    const gone = (data: Packet) => { if (data.callId === callId) drop(data.sid); };
    const state = (session: Session) => {
      if (closed || session.id !== callId) return;
      setMembers(session.participants);
      for (const [sid, peer] of peers) {
        if (session.participants.some(p => p.id === peer.uid && ['left','declined','missed'].includes(p.callState))) drop(sid);
      }
    };
    socket?.on('auth:ready', join).on('disconnect', reset).on('group:joined', receive)
      .on('group:signal', receive).on('group:gone', gone).on('group:state', state);
    window.addEventListener('pagehide', hangUp);
    const heartbeat = setInterval(async () => {
      const res = await update('heartbeat').catch(() => null);
      if (!closed && res) {
        if (res.status === 409) callbacks.current.onClose();
        else if (res.ok) {
          const current = (await res.json()).call;
          if (current.endedAt && !closed) callbacks.current.onClose();
          else state(current);
        }
      }
    }, 10000);
    void (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true, video: video && { width: { ideal: 320 }, height: { ideal: 180 }, frameRate: { ideal: 12 } },
      });
      if (closed) return stream.getTracks().forEach(t => t.stop());
      media = stream;
      camera=stream.getVideoTracks()[0];
      useSource(camera);
      setStreams({ [me]: stream });
      join();
    })().catch(() => {
      if (!closed) {
        callbacks.current.onError('Allow microphone' + (video ? ' and camera' : '') + ' access to join');
        hangUp();
      }
    });
    return () => {
      closed = true;
      clearInterval(heartbeat);
      window.removeEventListener('pagehide', hangUp);
      socket?.off('auth:ready', join).off('disconnect', reset).off('group:joined', receive)
        .off('group:signal', receive).off('group:gone', gone).off('group:state', state);
      if (media) socket?.emit('group:leave', { callId });
      reset();
      clearInterval(paint); source.srcObject=null; outgoing.stop(); display?.stop(); camera?.stop();
      media?.getTracks().forEach(t => t.stop());
    };
  }, [call.id, me, socket, video]);

  return <section onPointerDown={small?drag:undefined} style={small?{}:{right:0,bottom:0}} aria-label="Group call"  className={'fixed z-[200] flex flex-col gap-4 p-5 bg-slate-950 text-white '+(small?'bottom-4 right-4 w-96 max-w-full h-96 rounded-xl':'inset-0')}>
    <button onClick={()=>setSmall(!small)}>{small?'Maximize call':'Minimize call'}</button>
    <h2 className="font-semibold">Group {video ? 'video' : 'voice'} call</h2>
    <div className="grid grid-cols-2 md:grid-cols-3 flex-1 gap-3 overflow-auto">
      {members.filter(p => ['invited','joined'].includes(p.callState)).map(p =>
        <Tile key={p.id} local={p.id === me} stream={streams[p.id]} video={p.id === me ? !hidden : !!visual[p.id]}
          label={p.id === me ? 'You' : (p.fullName || p.username) + (streams[p.id] ? '' : p.callState === 'invited' ? ' · Invited' : ' · Connecting')} />)}
    </div>
    <div className="flex flex-wrap justify-center gap-3">
      <button className="rounded-full bg-slate-700 px-5 py-3" disabled={!streams[me]} onClick={() => {
        streams[me].getAudioTracks().forEach(t => t.enabled = muted);
        setMuted(!muted);
      }}>{muted ? 'Unmute' : 'Mute'}</button>
      <button disabled={sharing || !streams[me]} onClick={()=>change.current(false)}>{hidden ? 'Start camera':'Stop camera'}</button>
      <button disabled={!streams[me]} onClick={()=>change.current(true)}>{sharing?'Stop sharing':'Share screen'}</button>
      <button className="rounded-full bg-red-600 px-5 py-3" onClick={() => leave.current()}>Leave call</button>
    </div>
  </section>;
}
