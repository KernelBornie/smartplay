import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import {
  resolvePlayableUrl,
  getOfflineSongIds,
  getCachedCatalog,
  synthesizeFallbackWavBlob
} from '../services/offlineStore';
import { recordOfflineStreamOrDownload } from '../services/offlineEngine';
import { resolveAssetUrl } from '../config';

const PlayerContext = createContext(null);

export function PlayerProvider({ children }) {
  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const loadedTrackIdRef = useRef(null);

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
            if (!cancelled) setIsPlaying(true);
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

  // Clean up object URL on provider unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const playTrack = useCallback((song, trackList) => {
    if (!song?._id) return;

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
  }, [currentTrack]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack]);

  const nextTrack = useCallback((autoTriggered = false) => {
    if (!queue.length) return;

    if (autoTriggered && repeatMode === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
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
  }, [queue, currentIndex, isShuffle, repeatMode]);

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
        preload="auto"
        playsInline
        onPlay={() => setIsPlaying(true)}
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
