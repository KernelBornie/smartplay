import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import {
  resolvePlayableUrl,
  getOfflineSongIds,
  getCachedCatalog,
  synthesizeFallbackWavBlob
} from '../services/offlineStore';
import {
  recordOfflineStreamOrDownload,
  getStoredUser
} from '../services/offlineEngine';
import api from '../services/api';
import { recordTrackPlay } from '../services/listeningHistory';
import { resolveAssetUrl } from '../config';

const PlayerContext = createContext(null);

const EQ_STORAGE_KEY = 'smartplay_eq_v1';
const PLAYER_VIEW_MODE_KEY = 'smartplay_player_view_mode_v1';

export const SLEEP_TIMER_PRESETS = [5, 15, 30, 45, 60];

function loadInitialPlayerViewMode() {
  try {
    const saved = localStorage.getItem(PLAYER_VIEW_MODE_KEY);
    if (saved === 'bar' || saved === 'mini' || saved === 'pill') return saved;
  } catch {}
  return 'bar';
}

export const EQ_BANDS = [
  { id: '60', label: '60Hz', frequency: 60, type: 'lowshelf', Q: 0.7 },
  { id: '230', label: '230Hz', frequency: 230, type: 'peaking', Q: 1.0 },
  { id: '910', label: '910Hz', frequency: 910, type: 'peaking', Q: 1.0 },
  { id: '3600', label: '3.6kHz', frequency: 3600, type: 'peaking', Q: 1.0 },
  { id: '14000', label: '14kHz', frequency: 14000, type: 'highshelf', Q: 0.7 }
];

export const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0],
  Rock: [5, 3, -1, 3, 5],
  Pop: [-1, 3, 5, 3, -1],
  Jazz: [4, 2, -2, 2, 4],
  Classical: [5, 3, -2, 4, 4]
};

function loadInitialEqState() {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const gains = Array.isArray(parsed?.gains) && parsed.gains.length === EQ_BANDS.length
        ? parsed.gains.map((v) => Math.max(-12, Math.min(12, Number(v) || 0)))
        : [...EQ_PRESETS.Flat];
      const preset = typeof parsed?.preset === 'string' ? parsed.preset : 'Flat';
      const enabled = parsed?.enabled !== false;
      return { enabled, preset, gains };
    }
  } catch {}
  return { enabled: true, preset: 'Flat', gains: [...EQ_PRESETS.Flat] };
}

export function PlayerProvider({ children }) {
  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const loadedTrackIdRef = useRef(null);
  const audioCtxRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const analyserNodeRef = useRef(null);
  const filtersRef = useRef([]);

  const [initialEq] = useState(() => loadInitialEqState());
  const [eqEnabled, setEqEnabledState] = useState(initialEq.enabled);
  const [eqPreset, setEqPreset] = useState(initialEq.preset);
  const [eqGains, setEqGains] = useState(initialEq.gains);
  const eqEnabledRef = useRef(initialEq.enabled);
  const eqGainsRef = useRef(initialEq.gains);

  const [queue, setQueue] = useState(() => getCachedCatalog());
  const [currentTrack, setCurrentTrack] = useState(null);
  const [audioSrc, setAudioSrc] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState('all'); // 'off' | 'all' | 'one'
  const [isOfflineReady, setIsOfflineReady] = useState(false);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [analyserNode, setAnalyserNode] = useState(null);
  const [playerViewMode, setPlayerViewModeState] = useState(() => loadInitialPlayerViewMode());

  // Sleep Timer state
  const [sleepTimerMode, setSleepTimerMode] = useState('off'); // 'off' | 'duration' | 'end_of_track'
  const [sleepTimerEndTime, setSleepTimerEndTime] = useState(null);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState(0);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState(0);
  const [sleepTimerNotice, setSleepTimerNotice] = useState('');

  const syncFilterNodes = useCallback((enabled, gains) => {
    const ctx = audioCtxRef.current;
    const filters = filtersRef.current;
    if (!filters || filters.length === 0) return;

    const now = ctx ? ctx.currentTime : 0;
    filters.forEach((filter, idx) => {
      const targetGain = enabled ? (Number(gains[idx]) || 0) : 0;
      if (ctx && typeof filter.gain.setTargetAtTime === 'function') {
        filter.gain.setTargetAtTime(targetGain, now, 0.015);
      } else {
        filter.gain.value = targetGain;
      }
    });
  }, []);

  useEffect(() => {
    eqEnabledRef.current = eqEnabled;
    eqGainsRef.current = eqGains;
    syncFilterNodes(eqEnabled, eqGains);
    try {
      localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify({
        enabled: eqEnabled,
        preset: eqPreset,
        gains: eqGains
      }));
    } catch {}
  }, [eqEnabled, eqPreset, eqGains, syncFilterNodes]);

  const setEqEnabled = useCallback((next) => {
    setEqEnabledState((prev) => (typeof next === 'function' ? next(prev) : Boolean(next)));
  }, []);

  const applyEqPreset = useCallback((presetName) => {
    const presetGains = EQ_PRESETS[presetName];
    if (!presetGains) return;
    setEqPreset(presetName);
    setEqGains([...presetGains]);
    setEqEnabledState(true);
  }, []);

  const setEqBandGain = useCallback((bandIndex, gainDb) => {
    const clamped = Math.max(-12, Math.min(12, Math.round(Number(gainDb) * 2) / 2));
    setEqGains((prev) => {
      const next = [...prev];
      next[bandIndex] = Number.isFinite(clamped) ? clamped : 0;
      const matchedPreset = Object.entries(EQ_PRESETS).find(([, values]) =>
        values.every((v, idx) => v === next[idx])
      );
      setEqPreset(matchedPreset ? matchedPreset[0] : 'Custom');
      return next;
    });
    setEqEnabledState(true);
  }, []);

  const resetEq = useCallback(() => {
    setEqPreset('Flat');
    setEqGains([...EQ_PRESETS.Flat]);
    setEqEnabledState(true);
  }, []);

  const ensureAudioAnalyser = useCallback(async () => {
    const audioEl = audioRef.current;
    if (!audioEl || typeof window === 'undefined') return null;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;

      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      // Only wire createMediaElementSource once AudioContext is running so suspended contexts never mute audio
      if (ctx.state === 'running' && !sourceNodeRef.current) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.82;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -15;

        const filters = EQ_BANDS.map((band, idx) => {
          const filter = ctx.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.frequency;
          if (band.type === 'peaking') {
            filter.Q.value = band.Q;
          }
          filter.gain.value = eqEnabledRef.current ? (Number(eqGainsRef.current[idx]) || 0) : 0;
          return filter;
        });

        const source = ctx.createMediaElementSource(audioEl);
        let prevNode = source;
        for (const filter of filters) {
          prevNode.connect(filter);
          prevNode = filter;
        }
        prevNode.connect(analyser);
        analyser.connect(ctx.destination);

        filtersRef.current = filters;
        sourceNodeRef.current = source;
        analyserNodeRef.current = analyser;
        setAnalyserNode(analyser);
      }

      return analyserNodeRef.current;
    } catch {
      return analyserNodeRef.current || null;
    }
  }, []);

  const currentIndex = currentTrack
    ? queue.findIndex((s) => s._id === currentTrack._id)
    : -1;

  // Load and start playing whenever currentTrack changes
  useEffect(() => {
    let cancelled = false;
    if (!currentTrack?._id) return;

    if (loadedTrackIdRef.current === currentTrack._id && audioSrc) {
      return;
    }
    loadedTrackIdRef.current = currentTrack._id;

    (async () => {
      setLoadingTrack(true);
      setCurrentTime(0);
      setDuration(0);

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }

      const resolved = await resolvePlayableUrl(currentTrack);
      if (cancelled || !resolved) {
        setLoadingTrack(false);
        return;
      }

      if (resolved.isObjectUrl) {
        objectUrlRef.current = resolved.url;
      }
      setAudioSrc(resolved.url);

      const ids = await getOfflineSongIds();
      if (!cancelled) {
        setIsOfflineReady(resolved.offlineReady || ids.has(currentTrack._id));
      }

      setTimeout(() => {
        if (cancelled || !audioRef.current) return;
        audioRef.current.src = resolved.url;
        audioRef.current.volume = isMuted ? 0 : volume;
        audioRef.current.load();
        audioRef.current
          .play()
          .then(() => {
            if (!cancelled) {
              setIsPlaying(true);
              recordTrackPlay(currentTrack, {
                user: getStoredUser(),
                fromObjectUrl: resolved.isObjectUrl,
                apiClient: api
              });
            }
          })
          .catch(() => {
            if (!cancelled) setIsPlaying(false);
          })
          .finally(() => {
            if (!cancelled) setLoadingTrack(false);
          });
      }, 30);
    })();

    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // Track offline stream/download activity locally
  useEffect(() => {
    const handleActivity = (e) => {
      const { songId, type } = e?.detail || {};
      if (songId) recordOfflineStreamOrDownload(songId, type);
    };
    window.addEventListener('smartplay:offline-activity', handleActivity);
    return () => window.removeEventListener('smartplay:offline-activity', handleActivity);
  }, []);

  // Unlock Web Audio analyser on user gesture if playback began before a gesture
  useEffect(() => {
    if (!isPlaying || analyserNodeRef.current) return undefined;
    const unlock = () => {
      ensureAudioAnalyser();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [isPlaying, ensureAudioAnalyser]);

  // Persist floating mini/bar/pill view mode preference
  const setPlayerViewMode = useCallback((mode) => {
    const nextMode = mode === 'mini' || mode === 'pill' ? mode : 'bar';
    setPlayerViewModeState(nextMode);
    try {
      localStorage.setItem(PLAYER_VIEW_MODE_KEY, nextMode);
    } catch {}
  }, []);

  // Sleep timer actions and countdown loop
  const startSleepTimer = useCallback((minutes) => {
    const mins = Math.max(1, Math.min(240, Math.round(Number(minutes) || 0)));
    if (!mins) return;
    const endAt = Date.now() + mins * 60 * 1000;
    setSleepTimerMode('duration');
    setSleepTimerMinutes(mins);
    setSleepTimerEndTime(endAt);
    setSleepTimerRemainingSec(mins * 60);
    setSleepTimerNotice('');
  }, []);

  const extendSleepTimer = useCallback((extraMinutes = 5) => {
    const addMins = Math.max(1, Math.min(120, Math.round(Number(extraMinutes) || 5)));
    if (sleepTimerMode === 'duration' && sleepTimerEndTime) {
      const nextEnd = sleepTimerEndTime + addMins * 60 * 1000;
      setSleepTimerEndTime(nextEnd);
      setSleepTimerMinutes((prev) => prev + addMins);
      setSleepTimerRemainingSec(Math.max(0, Math.ceil((nextEnd - Date.now()) / 1000)));
      setSleepTimerNotice('');
    } else {
      startSleepTimer(addMins);
    }
  }, [sleepTimerMode, sleepTimerEndTime, startSleepTimer]);

  const startSleepAfterTrack = useCallback(() => {
    setSleepTimerMode('end_of_track');
    setSleepTimerEndTime(null);
    setSleepTimerMinutes(0);
    setSleepTimerRemainingSec(0);
    setSleepTimerNotice('');
  }, []);

  const cancelSleepTimer = useCallback(() => {
    setSleepTimerMode('off');
    setSleepTimerEndTime(null);
    setSleepTimerMinutes(0);
    setSleepTimerRemainingSec(0);
  }, []);

  const clearSleepTimerNotice = useCallback(() => {
    setSleepTimerNotice('');
  }, []);

  useEffect(() => {
    if (sleepTimerMode !== 'duration' || !sleepTimerEndTime) {
      return undefined;
    }

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((sleepTimerEndTime - Date.now()) / 1000));
      setSleepTimerRemainingSec(remaining);
      if (remaining <= 0) {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
        }
        setIsPlaying(false);
        setSleepTimerMode('off');
        setSleepTimerEndTime(null);
        setSleepTimerMinutes(0);
        setSleepTimerRemainingSec(0);
        setSleepTimerNotice('Sleep timer ended — playback paused.');
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [sleepTimerMode, sleepTimerEndTime]);

  // Clean up object URL and AudioContext on provider unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const playTrack = useCallback((song, trackList) => {
    if (!song?._id) return;
    ensureAudioAnalyser();

    if (Array.isArray(trackList) && trackList.length > 0) {
      setQueue(trackList);
    } else {
      setQueue((prev) => {
        if (prev.some((s) => s._id === song._id)) return prev;
        return [song, ...prev];
      });
    }

    if (currentTrack?._id === song._id && audioRef.current) {
      if (audioRef.current.paused) {
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
      } else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      return;
    }

    loadedTrackIdRef.current = null;
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || String(song._id).startsWith('off_')) {
      recordOfflineStreamOrDownload(song._id, 'stream');
    }
    setCurrentTrack(song);
  }, [currentTrack, ensureAudioAnalyser]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    ensureAudioAnalyser();
    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack, ensureAudioAnalyser]);

  const nextTrack = useCallback((autoTriggered = false) => {
    if (!queue.length) return;

    if (autoTriggered && sleepTimerMode === 'end_of_track') {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setSleepTimerMode('off');
      setSleepTimerEndTime(null);
      setSleepTimerMinutes(0);
      setSleepTimerRemainingSec(0);
      setSleepTimerNotice('Sleep timer stopped playback at end of track.');
      return;
    }

    if (autoTriggered && repeatMode === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().then(() => {
        setIsPlaying(true);
        if (currentTrack) {
          recordTrackPlay(currentTrack, {
            user: getStoredUser(),
            fromObjectUrl: audioRef.current?.src?.startsWith('blob:'),
            apiClient: api
          });
        }
      }).catch(() => {});
      return;
    }

    let nextIdx;
    if (isShuffle && queue.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * queue.length);
      } while (nextIdx === currentIndex);
    } else {
      nextIdx = currentIndex + 1;
      if (nextIdx >= queue.length) {
        if (autoTriggered && repeatMode === 'off') {
          setIsPlaying(false);
          return;
        }
        nextIdx = 0;
      }
    }

    loadedTrackIdRef.current = null;
    setCurrentTrack(queue[nextIdx]);
  }, [queue, currentIndex, isShuffle, repeatMode, sleepTimerMode]);

  const prevTrack = useCallback(() => {
    if (!queue.length) return;

    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    let prevIdx;
    if (isShuffle && queue.length > 1) {
      do {
        prevIdx = Math.floor(Math.random() * queue.length);
      } while (prevIdx === currentIndex);
    } else {
      prevIdx = currentIndex - 1;
      if (prevIdx < 0) prevIdx = queue.length - 1;
    }

    loadedTrackIdRef.current = null;
    setCurrentTrack(queue[prevIdx]);
  }, [queue, currentIndex, isShuffle]);

  const seek = useCallback((time) => {
    if (!audioRef.current || !Number.isFinite(time)) return;
    audioRef.current.currentTime = Math.max(0, Math.min(time, duration || 0));
    setCurrentTime(audioRef.current.currentTime);
  }, [duration]);

  const setVolume = useCallback((val) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.volume = next ? 0 : (volume || 0.8);
      }
      return next;
    });
  }, [volume]);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : prev === 'one' ? 'off' : 'all'));
  }, []);

  const closePlayer = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    loadedTrackIdRef.current = null;
    setAudioSrc('');
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setCurrentTrack(null);
    setSleepTimerMode('off');
    setSleepTimerEndTime(null);
    setSleepTimerMinutes(0);
    setSleepTimerRemainingSec(0);
    setSleepTimerNotice('');
  }, []);

  // Media Session API for background playback, lock-screen controls & hardware media keys
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const resolvedCover = currentTrack.coverImage ? resolveAssetUrl(currentTrack.coverImage) : '';
    const artSrc = resolvedCover
      ? (resolvedCover.startsWith('http') || resolvedCover.startsWith('data:') || resolvedCover.startsWith('blob:')
        ? resolvedCover
        : `${origin}${resolvedCover}`)
      : `${origin}/pwa-512x512.png`;

    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: currentTrack.title || 'SmartPlay Track',
        artist: currentTrack.artistName || 'Unknown Artist',
        album: currentTrack.album || 'SmartPlay',
        artwork: [
          { src: artSrc, sizes: '512x512', type: 'image/png' }
        ]
      });
    } catch {}

    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    const handlers = [
      ['play', () => {
        if (audioRef.current) audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
      }],
      ['pause', () => {
        if (audioRef.current) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
      }],
      ['previoustrack', () => prevTrack()],
      ['nexttrack', () => nextTrack(false)],
      ['seekbackward', (details) => {
        if (audioRef.current) seek(audioRef.current.currentTime - (details.seekOffset || 10));
      }],
      ['seekforward', (details) => {
        if (audioRef.current) seek(audioRef.current.currentTime + (details.seekOffset || 10));
      }],
      ['seekto', (details) => {
        if (details.seekTime !== undefined) seek(details.seekTime);
      }],
      ['stop', () => closePlayer()]
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {}
    }

    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {}
      }
    };
  }, [currentTrack, isPlaying, prevTrack, nextTrack, seek, closePlayer]);

  // Keep Media Session timeline in sync for lock screen scrubbers
  useEffect(() => {
    if (
      typeof navigator !== 'undefined' &&
      'mediaSession' in navigator &&
      typeof navigator.mediaSession.setPositionState === 'function' &&
      duration > 0 &&
      Number.isFinite(duration) &&
      Number.isFinite(currentTime)
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: 1,
          position: Math.min(currentTime, duration)
        });
      } catch {}
    }
  }, [currentTime, duration]);

  return (
    <PlayerContext.Provider
      value={{
        queue,
        setQueue,
        currentTrack,
        currentIndex,
        isPlaying,
        currentTime,
        duration,
        volume,
        isMuted,
        isShuffle,
        repeatMode,
        isOfflineReady,
        loadingTrack,
        analyserNode,
        eqEnabled,
        eqPreset,
        eqGains,
        eqBands: EQ_BANDS,
        eqPresets: EQ_PRESETS,
        setEqEnabled,
        applyEqPreset,
        setEqBandGain,
        resetEq,
        playTrack,
        togglePlay,
        nextTrack,
        prevTrack,
        seek,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        closePlayer,
        playerViewMode,
        setPlayerViewMode,
        sleepTimerMode,
        sleepTimerMinutes,
        sleepTimerRemainingSec,
        sleepTimerNotice,
        sleepTimerPresets: SLEEP_TIMER_PRESETS,
        startSleepTimer,
        extendSleepTimer,
        startSleepAfterTrack,
        cancelSleepTimer,
        clearSleepTimerNotice,
        refreshOfflineFlag: async (id) => {
          const ids = await getOfflineSongIds();
          if (currentTrack?._id === id) setIsOfflineReady(ids.has(id));
        }
      }}
    >
      {children}
      {/* Persistent root-level audio element for uninterrupted background playback across routes and screen lock */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="auto"
        playsInline
        onPlay={() => {
          setIsPlaying(true);
          setSleepTimerNotice('');
          ensureAudioAnalyser();
        }}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => nextTrack(true)}
        onError={() => {
          if (!currentTrack || !audioRef.current) return;
          if (audioRef.current.src.startsWith('blob:')) return;
          const wavBlob = synthesizeFallbackWavBlob(currentTrack);
          const url = URL.createObjectURL(wavBlob);
          if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = url;
          audioRef.current.src = url;
          audioRef.current.load();
          audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
          recordOfflineStreamOrDownload(currentTrack._id, 'stream');
        }}
        style={{ display: 'none' }}
      />
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  return useContext(PlayerContext);
}
