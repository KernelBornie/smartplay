import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { getStoredToken } from '../services/offlineEngine';

const CATEGORIES = [
  'Live Session',
  'DJ Set',
  'Acoustic Jam',
  'Music Video Premiere',
  'Podcast Live',
  'Studio Q&A'
];

const REACTION_EMOJIS = ['❤️', '🔥', '👏', '🎵', '🙌', '⚡'];

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pickSupportedRecorderMime(hasVideo) {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = hasVideo
    ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
    : ['audio/webm;codecs=opus', 'audio/webm', 'video/webm'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported?.(mime)) return mime;
  }
  return '';
}

function getWsUrl() {
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws/live';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/live`;
}

export default function Live() {
  const { id: streamId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Lobby state
  const [streams, setStreams] = useState([]);
  const [loadingLobby, setLoadingLobby] = useState(true);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Live Session');
  const [mediaMode, setMediaMode] = useState('camera'); // 'camera' | 'screen' | 'audio' | 'studio'
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  // Room state
  const [stream, setStream] = useState(null);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [hostConnected, setHostConnected] = useState(false);
  const [likes, setLikes] = useState(0);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [floatingReaction, setFloatingReaction] = useState(null);
  const [broadcastActive, setBroadcastActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [liveFrameUrl, setLiveFrameUrl] = useState('');
  const [copySuccess, setCopySuccess] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [isLiveFullscreen, setIsLiveFullscreen] = useState(false);

  const wsRef = useRef(null);
  const liveStageRef = useRef(null);
  const liveNativeFsRef = useRef(false);
  const hostVideoRef = useRef(null);
  const viewerVideoRef = useRef(null);
  const studioCanvasRef = useRef(null);
  const localMediaStreamRef = useRef(null);
  const recorderRef = useRef(null);
  const seqRef = useRef(0);
  const frameIntervalRef = useRef(null);
  const studioAnimRef = useRef(null);
  const chatEndRef = useRef(null);

  // MSE Viewer refs
  const mediaSourceRef = useRef(null);
  const sourceBufferRef = useRef(null);
  const mseQueueRef = useRef([]);
  const mseMimeRef = useRef('');
  const initAppliedRef = useRef(false);

  const fetchLobby = useCallback(async () => {
    setLoadingLobby(true);
    setError('');
    try {
      const res = await api.get('/api/live');
      setStreams(res.data?.data || []);
    } catch {
      setError('Could not load live streams right now.');
    } finally {
      setLoadingLobby(false);
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onFsChange = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
      if (fsEl && fsEl === liveStageRef.current) {
        liveNativeFsRef.current = true;
        setIsLiveFullscreen(true);
      } else if (liveNativeFsRef.current) {
        liveNativeFsRef.current = false;
        setIsLiveFullscreen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && isLiveFullscreen) {
        setIsLiveFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isLiveFullscreen]);

  const toggleLiveFullscreen = async () => {
    if (isLiveFullscreen) {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
      if (fsEl) {
        try {
          if (document.exitFullscreen) await document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
          else if (document.msExitFullscreen) document.msExitFullscreen();
        } catch {}
      }
      liveNativeFsRef.current = false;
      setIsLiveFullscreen(false);
      return;
    }
    setIsLiveFullscreen(true);
    const stageEl = liveStageRef.current;
    if (stageEl) {
      try {
        if (stageEl.requestFullscreen) {
          await stageEl.requestFullscreen({ navigationUI: 'hide' });
          liveNativeFsRef.current = true;
        } else if (stageEl.webkitRequestFullscreen) {
          stageEl.webkitRequestFullscreen();
          liveNativeFsRef.current = true;
        } else if (stageEl.msRequestFullscreen) {
          stageEl.msRequestFullscreen();
          liveNativeFsRef.current = true;
        }
      } catch {
        liveNativeFsRef.current = false;
      }
    }
  };

  useEffect(() => {
    if (!streamId) {
      fetchLobby();
      const t = setInterval(fetchLobby, 12000);
      return () => clearInterval(t);
    }
    return undefined;
  }, [streamId, fetchLobby]);

  // Clean up host capture resources
  const stopLocalBroadcast = useCallback(() => {
    if (frameIntervalRef.current) {
      clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (studioAnimRef.current) {
      cancelAnimationFrame(studioAnimRef.current);
      studioAnimRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {}
    }
    recorderRef.current = null;
    if (localMediaStreamRef.current) {
      localMediaStreamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      localMediaStreamRef.current = null;
    }
    if (hostVideoRef.current) {
      hostVideoRef.current.srcObject = null;
    }
    setBroadcastActive(false);
  }, []);

  const resetViewerMse = useCallback(() => {
    mseQueueRef.current = [];
    initAppliedRef.current = false;
    mseMimeRef.current = '';
    if (mediaSourceRef.current) {
      try {
        if (mediaSourceRef.current.readyState === 'open') {
          mediaSourceRef.current.endOfStream();
        }
      } catch {}
      mediaSourceRef.current = null;
    }
    sourceBufferRef.current = null;
    if (viewerVideoRef.current) {
      const oldSrc = viewerVideoRef.current.src;
      viewerVideoRef.current.removeAttribute('src');
      viewerVideoRef.current.load();
      if (oldSrc && oldSrc.startsWith('blob:')) {
        URL.revokeObjectURL(oldSrc);
      }
    }
  }, []);

  const flushMseQueue = useCallback(() => {
    const sb = sourceBufferRef.current;
    const ms = mediaSourceRef.current;
    if (!sb || !ms || ms.readyState !== 'open' || sb.updating || mseQueueRef.current.length === 0) {
      return;
    }
    const next = mseQueueRef.current.shift();
    try {
      sb.appendBuffer(next);
    } catch {}
  }, []);

  const ensureMseForMime = useCallback((mimeType) => {
    if (typeof window === 'undefined' || typeof MediaSource === 'undefined') return false;
    const targetMime = mimeType || 'video/webm;codecs=vp8,opus';
    if (!MediaSource.isTypeSupported?.(targetMime)) return false;
    if (mediaSourceRef.current && mseMimeRef.current === targetMime) return true;

    resetViewerMse();
    mseMimeRef.current = targetMime;
    const ms = new MediaSource();
    mediaSourceRef.current = ms;

    const url = URL.createObjectURL(ms);
    if (viewerVideoRef.current) {
      viewerVideoRef.current.src = url;
    }

    ms.addEventListener('sourceopen', () => {
      try {
        const sb = ms.addSourceBuffer(targetMime);
        sb.mode = 'sequence';
        sourceBufferRef.current = sb;
        sb.addEventListener('updateend', flushMseQueue);
        flushMseQueue();
      } catch {}
    }, { once: true });

    return true;
  }, [flushMseQueue, resetViewerMse]);

  const enqueueViewerChunk = useCallback((base64Chunk, mimeType, isInit) => {
    if (!base64Chunk) return;
    try {
      const bytes = base64ToUint8Array(base64Chunk);
      if (isInit && !initAppliedRef.current) {
        initAppliedRef.current = true;
      }
      if (ensureMseForMime(mimeType)) {
        if (mseQueueRef.current.length > 30) {
          mseQueueRef.current.splice(0, mseQueueRef.current.length - 10);
        }
        mseQueueRef.current.push(bytes);
        flushMseQueue();
        if (viewerVideoRef.current && viewerVideoRef.current.paused) {
          viewerVideoRef.current.play().catch(() => {});
        }
      }
    } catch {}
  }, [ensureMseForMime, flushMseQueue]);

  // Determine whether signed-in user owns this stream
  const isHostUser = Boolean(
    stream && user && (
      user.role === 'admin' ||
      String(stream.hostId || '') === String(user.id || user._id || '') ||
      (user.email && stream.hostEmail && user.email.toLowerCase() === stream.hostEmail.toLowerCase()) ||
      searchParams.get('host') === '1'
    )
  );

  // Room loading + WebSocket connection
  useEffect(() => {
    if (!streamId) return undefined;
    let cancelled = false;
    setLoadingRoom(true);
    setError('');
    setLiveFrameUrl('');

    api.get(`/api/live/${streamId}`)
      .then((res) => {
        if (cancelled) return;
        const data = res.data?.data;
        setStream(data);
        setViewerCount(data?.viewerCount || 0);
        setHostConnected(Boolean(data?.hostConnected));
        setLikes(data?.likes || 0);
        setChatMessages(Array.isArray(data?.chatMessages) ? data.chatMessages : []);
      })
      .catch(() => {
        if (!cancelled) setError('Live stream not found.');
      })
      .finally(() => {
        if (!cancelled) setLoadingRoom(false);
      });

    const token = getStoredToken() || '';
    const ws = new WebSocket(getWsUrl());
    wsRef.current = ws;

    let pingInterval = null;
    ws.onopen = () => {
      if (cancelled) return;
      setWsConnected(true);
      ws.send(JSON.stringify({
        type: 'join',
        streamId,
        role: searchParams.get('host') === '1' ? 'host' : 'viewer',
        token: token.startsWith('offline.') ? '' : token,
        userName: user?.username || user?.name || 'Listener'
      }));
      pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 20000);
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg) return;

      if (msg.type === 'room:state') {
        if (msg.stream) setStream((prev) => ({ ...(prev || {}), ...msg.stream }));
        setViewerCount(msg.viewerCount || 0);
        setHostConnected(Boolean(msg.hostConnected));
        if (Array.isArray(msg.chatMessages)) setChatMessages(msg.chatMessages);
        if (msg.lastFrame) setLiveFrameUrl(msg.lastFrame);
        if (msg.initChunk && msg.role !== 'host') {
          enqueueViewerChunk(msg.initChunk, msg.mimeType, true);
        }
      } else if (msg.type === 'room:viewers') {
        setViewerCount(msg.viewerCount || 0);
        setHostConnected(Boolean(msg.hostConnected));
      } else if (msg.type === 'chat:message' && msg.message) {
        setChatMessages((prev) => {
          if (prev.some((m) => m._id === msg.message._id)) return prev;
          return [...prev.slice(-150), msg.message];
        });
      } else if (msg.type === 'reaction') {
        setLikes(msg.likes || 0);
        setFloatingReaction({ emoji: msg.emoji, userName: msg.userName, id: Date.now() });
      } else if (msg.type === 'stream:chunk') {
        enqueueViewerChunk(msg.chunk, msg.mimeType, msg.isInit);
      } else if (msg.type === 'stream:frame' && msg.frame) {
        setLiveFrameUrl(msg.frame);
      } else if (msg.type === 'stream:ended') {
        setStream((prev) => (prev ? { ...prev, status: 'ended', endedAt: msg.endedAt } : prev));
        setHostConnected(false);
        stopLocalBroadcast();
        setNotice('This live broadcast has ended.');
      }
    };

    ws.onclose = () => {
      if (!cancelled) setWsConnected(false);
    };

    return () => {
      cancelled = true;
      if (pingInterval) clearInterval(pingInterval);
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'leave', streamId })); } catch {}
      }
      ws.close();
      wsRef.current = null;
      stopLocalBroadcast();
      resetViewerMse();
    };
  }, [streamId]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [chatMessages.length]);

  useEffect(() => {
    if (!floatingReaction) return undefined;
    const t = setTimeout(() => setFloatingReaction(null), 1800);
    return () => clearTimeout(t);
  }, [floatingReaction]);

  // Start capturing media on host side
  const startHostBroadcast = async (preferredMode) => {
    if (!stream || stream.status !== 'live') return;
    stopLocalBroadcast();
    setError('');
    setNotice('');

    const modeToUse = preferredMode || stream.mediaMode || 'camera';
    let captureStream = null;
    let usingStudioCanvas = false;

    try {
      if (modeToUse === 'screen' && navigator.mediaDevices?.getDisplayMedia) {
        captureStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } else if (modeToUse === 'camera' && navigator.mediaDevices?.getUserMedia) {
        try {
          captureStream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true });
        } catch {
          try {
            captureStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            setNotice('Camera unavailable — broadcasting live Audio + Studio visualizer.');
          } catch {
            usingStudioCanvas = true;
          }
        }
      } else if (modeToUse === 'audio' && navigator.mediaDevices?.getUserMedia) {
        try {
          captureStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          usingStudioCanvas = true;
        }
      } else {
        usingStudioCanvas = true;
      }
    } catch {
      usingStudioCanvas = true;
    }

    // Studio canvas fallback when camera/mic isn't available or in studio mode
    const canvas = studioCanvasRef.current;
    if (usingStudioCanvas || !captureStream || captureStream.getVideoTracks().length === 0) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        let tick = 0;
        const drawStudio = () => {
          tick += 0.05;
          ctx.fillStyle = '#0c0d12';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
          grad.addColorStop(0, 'rgba(29, 185, 84, 0.18)');
          grad.addColorStop(1, 'rgba(231, 76, 60, 0.12)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const barCount = 28;
          const barWidth = (canvas.width - 80) / barCount;
          for (let i = 0; i < barCount; i += 1) {
            const h = 30 + Math.abs(Math.sin(tick + i * 0.45)) * 120;
            ctx.fillStyle = i % 2 === 0 ? '#1db954' : '#3498db';
            ctx.fillRect(40 + i * barWidth, canvas.height * 0.68 - h / 2, barWidth - 6, h);
          }

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 26px sans-serif';
          ctx.fillText(stream.title || 'SmartPlay Live', 40, 64);
          ctx.fillStyle = '#1db954';
          ctx.font = '16px sans-serif';
          ctx.fillText(`Host: ${stream.hostName || 'Creator'} · LIVE BROADCAST`, 40, 94);

          studioAnimRef.current = requestAnimationFrame(drawStudio);
        };
        drawStudio();

        if (!captureStream && canvas.captureStream) {
          captureStream = canvas.captureStream(15);
        }
      }
    }

    if (!captureStream) {
      setError('Could not access camera, microphone, or canvas capture in this browser.');
      return;
    }

    localMediaStreamRef.current = captureStream;
    if (hostVideoRef.current && captureStream.getVideoTracks().length > 0) {
      hostVideoRef.current.srcObject = captureStream;
      hostVideoRef.current.play().catch(() => {});
    }

    // Re-join as authenticated host if WS open
    const token = getStoredToken() || '';
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'join',
        streamId: stream._id,
        role: 'host',
        mode: modeToUse,
        token: token.startsWith('offline.') ? '' : token,
        userName: user?.username || stream.hostName
      }));
    }

    // Stream WebM MediaRecorder chunks
    const hasVideo = captureStream.getVideoTracks().length > 0;
    const mimeType = pickSupportedRecorderMime(hasVideo);
    seqRef.current = 0;

    try {
      const recorder = mimeType
        ? new MediaRecorder(captureStream, { mimeType, videoBitsPerSecond: 600000 })
        : new MediaRecorder(captureStream);
      recorderRef.current = recorder;

      recorder.ondataavailable = async (evt) => {
        if (!evt.data || evt.data.size === 0) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const buf = await evt.data.arrayBuffer();
        const seq = seqRef.current++;
        ws.send(JSON.stringify({
          type: 'stream:chunk',
          streamId: stream._id,
          chunk: arrayBufferToBase64(buf),
          mimeType: recorder.mimeType || mimeType || 'video/webm',
          mode: hasVideo ? 'video' : 'audio',
          isInit: seq === 0,
          seq
        }));
      };
      recorder.start(1000);
    } catch {}

    // Also broadcast JPEG snapshot frames so every viewer sees real-time frames reliably
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = 640;
    snapCanvas.height = 360;
    const snapCtx = snapCanvas.getContext('2d');

    frameIntervalRef.current = setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        if (hostVideoRef.current && hostVideoRef.current.readyState >= 2 && hostVideoRef.current.videoWidth > 0) {
          snapCtx.drawImage(hostVideoRef.current, 0, 0, snapCanvas.width, snapCanvas.height);
        } else if (studioCanvasRef.current) {
          snapCtx.drawImage(studioCanvasRef.current, 0, 0, snapCanvas.width, snapCanvas.height);
        } else {
          return;
        }
        const frame = snapCanvas.toDataURL('image/jpeg', 0.6);
        setLiveFrameUrl(frame);
        ws.send(JSON.stringify({
          type: 'stream:frame',
          streamId: stream._id,
          frame
        }));
      } catch {}
    }, 1200);

    setBroadcastActive(true);
  };

  const handleToggleMic = () => {
    const media = localMediaStreamRef.current;
    if (!media) return;
    const nextMuted = !micMuted;
    media.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMicMuted(nextMuted);
  };

  const handleStartStreamLobby = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a stream title.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const res = await api.post('/api/live/start', {
        title: title.trim(),
        category,
        mediaMode,
        description: description.trim()
      });
      const created = res.data?.data;
      if (created?._id) {
        navigate(`/live/${created._id}?host=1`);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not start live stream. Sign in online to broadcast.');
    } finally {
      setCreating(false);
    }
  };

  const handleEndLiveStream = async () => {
    if (!stream) return;
    stopLocalBroadcast();
    try {
      await api.post(`/api/live/${stream._id}/end`);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'stream:end', streamId: stream._id }));
      }
      setStream((prev) => (prev ? { ...prev, status: 'ended' } : prev));
      setNotice('Broadcast ended.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not end live stream.');
    }
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean || !stream) return;
    setChatInput('');

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat:send', streamId: stream._id, text: clean }));
      return;
    }

    setSendingChat(true);
    try {
      await api.post(`/api/live/${stream._id}/chat`, { text: clean });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Sign in to send chat messages.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendReaction = (emoji) => {
    if (!stream || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'reaction:send', streamId: stream._id, emoji }));
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href.replace('?host=1', ''));
      setCopySuccess('Link copied!');
      setTimeout(() => setCopySuccess(''), 2000);
    } catch {}
  };

  // ==================== ROOM VIEW ====================
  if (streamId) {
    const isLive = stream?.status === 'live';

    return (
      <div style={{ maxWidth: '1220px', margin: '0 auto', color: '#fff', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <Link to="/live" style={{ padding: '7px 14px', background: '#1c1c1c', color: '#eee', border: '1px solid #333', borderRadius: '18px', fontSize: '13px', fontWeight: '600', textDecoration: 'none' }}>
              ← All Live Streams
            </Link>
            {isLive ? (
              <span style={{ padding: '4px 10px', borderRadius: '12px', background: '#e74c3c', color: '#fff', fontSize: '11px', fontWeight: '800', letterSpacing: '0.5px' }}>
                ● LIVE
              </span>
            ) : (
              <span style={{ padding: '4px 10px', borderRadius: '12px', background: '#333', color: '#ccc', fontSize: '11px', fontWeight: '700' }}>
                ENDED
              </span>
            )}
            <span style={{ padding: '4px 10px', borderRadius: '12px', background: '#181818', border: '1px solid #303030', color: '#ddd', fontSize: '12px' }}>
              👁 {viewerCount} watching
            </span>
            <span style={{ padding: '4px 10px', borderRadius: '12px', background: '#181818', border: '1px solid #303030', color: '#ff8a8a', fontSize: '12px' }}>
              ❤️ {likes}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={handleCopyInvite}
              style={{ padding: '8px 14px', background: '#222', color: '#1db954', border: '1px solid #1db95455', borderRadius: '18px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
            >
              {copySuccess || '🔗 Share Stream'}
            </button>
            {isHostUser && isLive && (
              <button
                type="button"
                onClick={handleEndLiveStream}
                style={{ padding: '8px 14px', background: '#e74c3c', color: '#fff', border: 'none', borderRadius: '18px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
              >
                ■ End Live
              </button>
            )}
          </div>
        </div>

        {error && (
          <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c44', color: '#e74c3c', padding: '10px 14px', borderRadius: '10px', fontSize: '13px' }}>
            {error}
          </div>
        )}
        {notice && (
          <div style={{ background: '#1db95422', border: '1px solid #1db95444', color: '#1db954', padding: '10px 14px', borderRadius: '10px', fontSize: '13px' }}>
            {notice}
          </div>
        )}

        {loadingRoom && !stream ? (
          <p style={{ color: '#888' }}>Connecting to live broadcast...</p>
        ) : stream && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(290px, 1fr)', gap: '18px', alignItems: 'start' }}>
            {/* Main Stage */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div
                ref={liveStageRef}
                className="smartplay-video-stage"
                style={
                  isLiveFullscreen
                    ? {
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        width: '100%',
                        height: '100%',
                        zIndex: 2147483647,
                        background: '#000',
                        borderRadius: 0,
                        overflow: 'hidden',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }
                    : {
                        position: 'relative',
                        background: '#09090b',
                        border: '1px solid #262626',
                        borderRadius: '16px',
                        overflow: 'hidden',
                        aspectRatio: '16 / 9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }
                }
              >
                <button
                  type="button"
                  onClick={toggleLiveFullscreen}
                  title={isLiveFullscreen ? 'Exit Fullscreen' : 'Play video in full screen'}
                  style={{
                    position: 'absolute',
                    top: isLiveFullscreen ? 'max(14px, env(safe-area-inset-top))' : '12px',
                    right: isLiveFullscreen ? 'max(14px, env(safe-area-inset-right))' : '12px',
                    zIndex: 10,
                    padding: '6px 12px',
                    background: isLiveFullscreen ? 'rgba(29, 185, 84, 0.92)' : 'rgba(0, 0, 0, 0.68)',
                    color: isLiveFullscreen ? '#000' : '#fff',
                    border: isLiveFullscreen ? 'none' : '1px solid rgba(255,255,255,0.28)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  {isLiveFullscreen ? '✕ Exit Fullscreen' : '⛶ Fullscreen'}
                </button>
                {isHostUser ? (
                  <>
                    <video
                      ref={hostVideoRef}
                      muted
                      autoPlay
                      playsInline
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: isLiveFullscreen ? 'cover' : 'contain',
                        display: broadcastActive && localMediaStreamRef.current?.getVideoTracks().length > 0 ? 'block' : 'none'
                      }}
                    />
                    <canvas
                      ref={studioCanvasRef}
                      width={960}
                      height={540}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        display: broadcastActive && (!localMediaStreamRef.current || localMediaStreamRef.current.getVideoTracks().length === 0) ? 'block' : 'none'
                      }}
                    />
                    {!broadcastActive && (
                      <div style={{ textAlign: 'center', padding: '24px' }}>
                        <div style={{ fontSize: '40px', marginBottom: '10px' }}>📡</div>
                        <h3 style={{ margin: '0 0 8px' }}>Ready to Broadcast</h3>
                        <p style={{ color: '#aaa', fontSize: '13px', marginBottom: '16px' }}>
                          Choose a broadcast source to start streaming live audio &amp; video to listeners.
                        </p>
                        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => startHostBroadcast('camera')}
                            style={{ padding: '10px 16px', background: '#1db954', color: '#000', border: 'none', borderRadius: '20px', fontWeight: 'bold', cursor: 'pointer' }}
                          >
                            📹 Camera + Mic
                          </button>
                          <button
                            type="button"
                            onClick={() => startHostBroadcast('screen')}
                            style={{ padding: '10px 16px', background: '#3498db', color: '#fff', border: 'none', borderRadius: '20px', fontWeight: 'bold', cursor: 'pointer' }}
                          >
                            🖥 Screen Share
                          </button>
                          <button
                            type="button"
                            onClick={() => startHostBroadcast('audio')}
                            style={{ padding: '10px 16px', background: '#9b59b6', color: '#fff', border: 'none', borderRadius: '20px', fontWeight: 'bold', cursor: 'pointer' }}
                          >
                            🎙️ Audio Radio
                          </button>
                          <button
                            type="button"
                            onClick={() => startHostBroadcast('studio')}
                            style={{ padding: '10px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '20px', fontWeight: 'bold', cursor: 'pointer' }}
                          >
                            🎛 Studio Canvas
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <video
                      ref={viewerVideoRef}
                      autoPlay
                      playsInline
                      controls
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: isLiveFullscreen ? 'cover' : 'contain',
                        display: mseMimeRef.current ? 'block' : 'none'
                      }}
                    />
                    {!mseMimeRef.current && liveFrameUrl ? (
                      <img src={liveFrameUrl} alt="Live stream" style={{ width: '100%', height: '100%', objectFit: isLiveFullscreen ? 'cover' : 'contain' }} />
                    ) : !mseMimeRef.current && (
                      <div style={{ textAlign: 'center', padding: '24px', color: '#aaa' }}>
                        <div style={{ fontSize: '42px', marginBottom: '10px' }}>{isLive ? '📡' : '🎬'}</div>
                        <div style={{ fontWeight: '700', color: '#fff', marginBottom: '6px' }}>
                          {isLive
                            ? (hostConnected ? 'Receiving live stream feed...' : 'Waiting for host to start camera or audio feed...')
                            : 'This broadcast has ended'}
                        </div>
                        <div style={{ fontSize: '12px' }}>
                          WebSocket: {wsConnected ? 'Connected' : 'Connecting...'}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {floatingReaction && (
                  <div style={{
                    position: 'absolute',
                    bottom: '16px',
                    right: '16px',
                    padding: '6px 12px',
                    borderRadius: '18px',
                    background: 'rgba(0,0,0,0.75)',
                    border: '1px solid #333',
                    fontSize: '15px'
                  }}>
                    {floatingReaction.emoji} <span style={{ fontSize: '11px', color: '#ccc' }}>{floatingReaction.userName}</span>
                  </div>
                )}
              </div>

              {/* Host live controls & stream details */}
              <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <h2 style={{ margin: '0 0 4px', fontSize: '20px' }}>{stream.title}</h2>
                  <div style={{ color: '#999', fontSize: '13px' }}>
                    Hosted by <strong style={{ color: '#1db954' }}>{stream.hostName}</strong> · {stream.category}
                  </div>
                  {stream.description && (
                    <p style={{ color: '#aaa', fontSize: '13px', margin: '8px 0 0' }}>{stream.description}</p>
                  )}
                </div>

                {isHostUser && broadcastActive ? (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      style={{
                        padding: '8px 14px',
                        background: micMuted ? '#e74c3c22' : '#222',
                        color: micMuted ? '#e74c3c' : '#fff',
                        border: '1px solid #333',
                        borderRadius: '18px',
                        fontSize: '12px',
                        fontWeight: 'bold',
                        cursor: 'pointer'
                      }}
                    >
                      {micMuted ? '🔇 Mic Muted' : '🎤 Mic On'}
                    </button>
                    <button
                      type="button"
                      onClick={stopLocalBroadcast}
                      style={{
                        padding: '8px 14px',
                        background: '#222',
                        color: '#ddd',
                        border: '1px solid #333',
                        borderRadius: '18px',
                        fontSize: '12px',
                        cursor: 'pointer'
                      }}
                    >
                      Switch Source
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleSendReaction(emoji)}
                        style={{
                          padding: '6px 10px',
                          background: '#1c1c1c',
                          border: '1px solid #303030',
                          borderRadius: '16px',
                          fontSize: '15px',
                          cursor: 'pointer'
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Real-Time Chat Sidebar */}
            <div style={{
              background: '#121212',
              border: '1px solid #262626',
              borderRadius: '16px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              height: '520px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid #242424' }}>
                <strong style={{ fontSize: '15px' }}>Live Chat ({chatMessages.length})</strong>
                <span style={{ fontSize: '11px', color: wsConnected ? '#1db954' : '#f39c12' }}>
                  {wsConnected ? '● Real-Time' : 'Offline/HTTP'}
                </span>
              </div>

              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '4px' }}>
                {chatMessages.length === 0 ? (
                  <div style={{ color: '#777', fontSize: '13px', textAlign: 'center', marginTop: '40px' }}>
                    No messages yet. Say hello to the room!
                  </div>
                ) : (
                  chatMessages.map((msg) => (
                    <div key={msg._id} style={{ background: '#181818', borderRadius: '10px', padding: '8px 10px', fontSize: '13px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                        <strong style={{ color: msg.isHost ? '#1db954' : '#93c5fd', fontSize: '12px' }}>
                          {msg.userName}
                        </strong>
                        {msg.isHost && (
                          <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '8px', background: '#1db95422', color: '#1db954', fontWeight: '700' }}>
                            HOST
                          </span>
                        )}
                      </div>
                      <div style={{ color: '#eee', wordBreak: 'break-word' }}>{msg.text}</div>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleSendChat} style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                <input
                  type="text"
                  placeholder="Send a live chat message..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  style={{ flex: 1, padding: '10px 12px', background: '#181818', border: '1px solid #303030', borderRadius: '10px', color: '#fff', fontSize: '13px' }}
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  style={{ padding: '10px 14px', background: '#1db954', color: '#000', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
                >
                  Send
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== LOBBY VIEW ====================
  const activeStreams = streams.filter((s) => s.status === 'live');
  const endedStreams = streams.filter((s) => s.status !== 'live');

  return (
    <div style={{ maxWidth: '1160px', margin: '0 auto', color: '#fff', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Live Hub Hero */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(231, 76, 60, 0.2), #101010)',
        border: '1px solid #3a2020',
        borderRadius: '18px',
        padding: '24px 28px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <span style={{
            display: 'inline-block',
            padding: '4px 10px',
            borderRadius: '12px',
            background: '#e74c3c22',
            color: '#ff7b7b',
            fontSize: '11px',
            fontWeight: '700',
            marginBottom: '8px'
          }}>
            REAL-TIME WEBSOCKET BROADCASTING
          </span>
          <h2 style={{ fontSize: '30px', margin: '0 0 6px' }}>SmartPlay Live</h2>
          <p style={{ color: '#aaa', fontSize: '14px', margin: 0 }}>
            Stream live music performances, DJ sets, podcasts, and video sessions with real-time viewer presence &amp; chat.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLobby}
          style={{
            padding: '9px 16px',
            background: '#1e1e1e',
            color: '#ddd',
            border: '1px solid #333',
            borderRadius: '20px',
            fontSize: '13px',
            cursor: 'pointer'
          }}
        >
          ↻ Refresh Streams
        </button>
      </div>

      {error && (
        <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c44', color: '#e74c3c', padding: '12px 16px', borderRadius: '10px', fontSize: '13px' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '20px', alignItems: 'start' }}>
        {/* Go Live Studio Launcher */}
        <div style={{ background: '#121212', border: '1px solid #262626', borderRadius: '16px', padding: '22px' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: '19px' }}>🔴 Go Live Broadcast</h3>
          <p style={{ color: '#888', fontSize: '13px', marginBottom: '16px' }}>
            Start a real-time room with camera, screen share, or audio radio.
          </p>

          {!user ? (
            <div style={{ background: '#181818', border: '1px solid #2a2a2a', borderRadius: '12px', padding: '18px', textAlign: 'center' }}>
              <p style={{ color: '#bbb', fontSize: '13px', marginBottom: '12px' }}>
                Sign in with your creator or listener account to host a live broadcast.
              </p>
              <Link to="/login" style={{ display: 'inline-block', padding: '10px 20px', background: '#1db954', color: '#000', borderRadius: '20px', fontWeight: 'bold', textDecoration: 'none', fontSize: '13px' }}>
                Sign In to Go Live →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleStartStreamLobby} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="text"
                placeholder="Stream Title * (e.g. Friday Lusaka DJ Set)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                style={{ padding: '11px 12px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  style={{ padding: '11px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={mediaMode}
                  onChange={(e) => setMediaMode(e.target.value)}
                  style={{ padding: '11px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                >
                  <option value="camera">📹 Camera + Mic</option>
                  <option value="screen">🖥 Screen Share</option>
                  <option value="audio">🎙️ Audio Radio</option>
                  <option value="studio">🎛 Studio Canvas</option>
                </select>
              </div>
              <textarea
                rows={2}
                placeholder="What are you streaming today? (optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{ padding: '10px 12px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px', resize: 'vertical', fontFamily: 'inherit' }}
              />
              <button
                type="submit"
                disabled={creating}
                style={{
                  padding: '13px',
                  background: creating ? '#555' : '#e74c3c',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '10px',
                  fontWeight: 'bold',
                  fontSize: '14px',
                  cursor: creating ? 'not-allowed' : 'pointer'
                }}
              >
                {creating ? 'Starting Broadcast Room...' : '🔴 Start Live Stream'}
              </button>
            </form>
          )}
        </div>

        {/* Active Live Streams */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '19px' }}>
            On Air Now ({activeStreams.length})
          </h3>

          {loadingLobby && streams.length === 0 ? (
            <p style={{ color: '#888' }}>Checking live broadcasts...</p>
          ) : activeStreams.length === 0 ? (
            <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '26px', textAlign: 'center', color: '#888', fontSize: '13px' }}>
              No streams are currently broadcasting. Launch the Go Live Studio to start the first room!
            </div>
          ) : (
            activeStreams.map((item) => (
              <Link
                key={item._id}
                to={`/live/${item._id}`}
                style={{
                  background: '#161214',
                  border: '1px solid #e74c3c55',
                  borderRadius: '14px',
                  padding: '16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  textDecoration: 'none',
                  color: '#fff'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                    <span style={{ padding: '2px 8px', borderRadius: '10px', background: '#e74c3c', color: '#fff', fontSize: '10px', fontWeight: '800' }}>
                      ● LIVE
                    </span>
                    <span style={{ fontSize: '12px', color: '#ccc' }}>👁 {item.viewerCount || 0} watching</span>
                    <span style={{ fontSize: '11px', color: '#999' }}>{item.category}</span>
                  </div>
                  <div style={{ fontWeight: '700', fontSize: '16px', marginBottom: '2px' }}>{item.title}</div>
                  <div style={{ color: '#aaa', fontSize: '12px' }}>
                    Hosted by {item.hostName} · {item.mediaMode}
                  </div>
                </div>
                <span style={{ padding: '8px 14px', background: '#1db954', color: '#000', borderRadius: '18px', fontWeight: 'bold', fontSize: '12px', flexShrink: 0 }}>
                  Watch Live →
                </span>
              </Link>
            ))
          )}

          {endedStreams.length > 0 && (
            <div style={{ marginTop: '10px' }}>
              <h4 style={{ margin: '0 0 10px', color: '#aaa', fontSize: '14px' }}>
                Recent Broadcasts ({endedStreams.length})
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {endedStreams.slice(0, 6).map((item) => (
                  <Link
                    key={item._id}
                    to={`/live/${item._id}`}
                    style={{
                      background: '#121212',
                      border: '1px solid #242424',
                      borderRadius: '10px',
                      padding: '12px 14px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      textDecoration: 'none',
                      color: '#ddd',
                      fontSize: '13px'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: '600' }}>{item.title}</div>
                      <div style={{ color: '#888', fontSize: '11px' }}>
                        {item.hostName} · {item.category} · ❤️ {item.likes || 0}
                      </div>
                    </div>
                    <span style={{ color: '#888', fontSize: '11px' }}>Ended · View Chat →</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
