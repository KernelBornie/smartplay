import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import {
  resolvePlayableUrl,
  getOfflineSongIds,
  getCachedCatalog,
  getDeletedSongIdSet,
  isSongDeletedLocally,
  filterOutDeletedSongs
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
const AUDIO_SETTINGS_KEY = 'smartplay_audio_settings_v1';

export const SLEEP_TIMER_PRESETS = [5, 15, 30, 45, 60];
export const CROSSFADE_PRESETS = [0, 2, 4, 6, 8, 12];
export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

function isVideoMedia(track) {
  if (!track) return false;
  if (track.mediaType === 'video') return true;
  if (String(track.mimeType || '').toLowerCase().startsWith('video/')) return true;
  const src = String(track.fileUrl || track.fileName || '').toLowerCase();
  return /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp)(\?|$)/.test(src);
}

function formatVideoTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function loadInitialPlayerViewMode() {
  try {
    const saved = localStorage.getItem(PLAYER_VIEW_MODE_KEY);
    if (saved === 'bar' || saved === 'mini' || saved === 'pill') return saved;
  } catch {}
  return 'bar';
}

function loadInitialAudioSettings() {
  try {
    const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const crossfadeSeconds = Math.max(0, Math.min(12, Math.round(Number(parsed?.crossfadeSeconds) || 0)));
      const gaplessEnabled = parsed?.gaplessEnabled !== false;
      return { crossfadeSeconds, gaplessEnabled };
    }
  } catch {}
  return { crossfadeSeconds: 0, gaplessEnabled: true };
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
  // Dual-deck audio refs for smooth crossfading & gapless playback
  const deckARef = useRef(null);
  const deckBRef = useRef(null);
  const activeDeckRef = useRef('A'); // 'A' | 'B'
  const deckObjectUrlsRef = useRef({ A: null, B: null });
  const preloadedRef = useRef(null); // { songId, url, isObjectUrl, offlineReady, deck }
  const transitionLockRef = useRef(false);
  const crossfadeRafRef = useRef(null);
  const loadedTrackIdRef = useRef(null);

  const audioCtxRef = useRef(null);
  const sourceNodesRef = useRef({ A: null, B: null });
  const gainNodesRef = useRef({ A: null, B: null });
  const analyserNodeRef = useRef(null);
  const filtersRef = useRef([]);

  const [initialEq] = useState(() => loadInitialEqState());
  const [eqEnabled, setEqEnabledState] = useState(initialEq.enabled);
  const [eqPreset, setEqPreset] = useState(initialEq.preset);
  const [eqGains, setEqGains] = useState(initialEq.gains);
  const eqEnabledRef = useRef(initialEq.enabled);
  const eqGainsRef = useRef(initialEq.gains);

  const [initialAudioSettings] = useState(() => loadInitialAudioSettings());
  const [crossfadeSeconds, setCrossfadeSecondsState] = useState(initialAudioSettings.crossfadeSeconds);
  const [gaplessEnabled, setGaplessEnabledState] = useState(initialAudioSettings.gaplessEnabled);
  const [isCrossfading, setIsCrossfading] = useState(false);

  const [queue, setQueue] = useState(() => filterOutDeletedSongs(getCachedCatalog()));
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
  const [activeDeckState, setActiveDeckState] = useState('A');
  const [videoViewMode, setVideoViewMode] = useState('floating'); // 'floating' | 'cinema' | 'fullscreen' | 'minimized'
  const [videoFitMode, setVideoFitMode] = useState('cover'); // 'cover' fills screen on PC & Android, 'contain' fits uncropped
  const [showFsControls, setShowFsControls] = useState(true);
  const videoStageRef = useRef(null);
  const preFullscreenModeRef = useRef('floating');
  const nativeFullscreenActiveRef = useRef(false);
  const fsControlsTimerRef = useRef(null);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const playbackRateRef = useRef(1);
  const [videoNotice, setVideoNotice] = useState('');
  const [playerNotice, setPlayerNoticeState] = useState('');
  const playerNoticeTimerRef = useRef(null);

  // Continuous playback & stall/error recovery refs
  const failedPassIdsRef = useRef(new Set());
  const intentToPlayRef = useRef(false);
  const skipInFlightRef = useRef(false);
  const lastSkippedIdRef = useRef(null);
  const stallStateRef = useRef({ trackId: null, lastTime: -1, lastProgressAt: 0 });
  const queueRef = useRef(queue);
  const currentTrackRef = useRef(currentTrack);
  const repeatModeRef = useRef(repeatMode);
  const isShuffleRef = useRef(isShuffle);
  queueRef.current = queue;
  currentTrackRef.current = currentTrack;
  repeatModeRef.current = repeatMode;
  isShuffleRef.current = isShuffle;

  // Sleep Timer state
  const [sleepTimerMode, setSleepTimerMode] = useState('off'); // 'off' | 'duration' | 'end_of_track'
  const [sleepTimerEndTime, setSleepTimerEndTime] = useState(null);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState(0);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState(0);
  const [sleepTimerNotice, setSleepTimerNotice] = useState('');

  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  volumeRef.current = volume;
  isMutedRef.current = isMuted;

  const setPlayerNotice = useCallback((msg) => {
    setPlayerNoticeState(msg || '');
    if (playerNoticeTimerRef.current) {
      clearTimeout(playerNoticeTimerRef.current);
      playerNoticeTimerRef.current = null;
    }
    if (msg) {
      playerNoticeTimerRef.current = setTimeout(() => {
        setPlayerNoticeState('');
      }, 6000);
    }
  }, []);

  const clearPlayerNotice = useCallback(() => {
    setPlayerNotice('');
  }, [setPlayerNotice]);

  const getDeckEl = useCallback((deck) => (deck === 'A' ? deckARef.current : deckBRef.current), []);
  const getStandbyDeck = useCallback((deck = activeDeckRef.current) => (deck === 'A' ? 'B' : 'A'), []);

  const setDeckLevel = useCallback((deck, mixLevel) => {
    const clamped = Math.max(0, Math.min(1, Number(mixLevel) || 0));
    const el = getDeckEl(deck);
    const masterVol = isMutedRef.current ? 0 : volumeRef.current;
    if (el) {
      el.volume = masterVol * clamped;
    }
    const gainNode = gainNodesRef.current[deck];
    const ctx = audioCtxRef.current;
    if (gainNode && ctx) {
      try {
        gainNode.gain.setTargetAtTime(clamped, ctx.currentTime, 0.015);
      } catch {
        gainNode.gain.value = clamped;
      }
    }
  }, [getDeckEl]);

  const cancelCrossfadeAnimation = useCallback(() => {
    if (crossfadeRafRef.current) {
      cancelAnimationFrame(crossfadeRafRef.current);
      crossfadeRafRef.current = null;
    }
    setIsCrossfading(false);
  }, []);

  const clearDeckMedia = useCallback((deck) => {
    const el = getDeckEl(deck);
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    if (deckObjectUrlsRef.current[deck]) {
      URL.revokeObjectURL(deckObjectUrlsRef.current[deck]);
      deckObjectUrlsRef.current[deck] = null;
    }
  }, [getDeckEl]);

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

  useEffect(() => {
    try {
      localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({
        crossfadeSeconds,
        gaplessEnabled
      }));
    } catch {}
  }, [crossfadeSeconds, gaplessEnabled]);

  const setCrossfadeSeconds = useCallback((seconds) => {
    const clamped = Math.max(0, Math.min(12, Math.round(Number(seconds) || 0)));
    setCrossfadeSecondsState(clamped);
  }, []);

  const setGaplessEnabled = useCallback((next) => {
    setGaplessEnabledState((prev) => (typeof next === 'function' ? next(prev) : Boolean(next)));
  }, []);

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
    const elA = deckARef.current;
    const elB = deckBRef.current;
    if (!elA || !elB || typeof window === 'undefined') return null;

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

      if (ctx.state === 'running' && !sourceNodesRef.current.A) {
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

        let prevNode = filters[0];
        for (let i = 1; i < filters.length; i += 1) {
          prevNode.connect(filters[i]);
          prevNode = filters[i];
        }
        prevNode.connect(analyser);
        analyser.connect(ctx.destination);

        const gainA = ctx.createGain();
        const gainB = ctx.createGain();
        gainA.gain.value = activeDeckRef.current === 'A' ? 1 : 0;
        gainB.gain.value = activeDeckRef.current === 'B' ? 1 : 0;

        const sourceA = ctx.createMediaElementSource(elA);
        const sourceB = ctx.createMediaElementSource(elB);
        sourceA.connect(gainA);
        sourceB.connect(gainB);
        gainA.connect(filters[0]);
        gainB.connect(filters[0]);

        filtersRef.current = filters;
        sourceNodesRef.current = { A: sourceA, B: sourceB };
        gainNodesRef.current = { A: gainA, B: gainB };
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

  const getUpcomingIndex = useCallback((autoTriggered = false) => {
    if (!queue.length) return -1;
    if (autoTriggered && repeatMode === 'one') return currentIndex;
    if (isShuffle && queue.length > 1) {
      let idx;
      do {
        idx = Math.floor(Math.random() * queue.length);
      } while (idx === currentIndex);
      return idx;
    }
    const nextIdx = currentIndex + 1;
    if (nextIdx >= queue.length) {
      if (autoTriggered && repeatMode === 'off') return -1;
      return 0;
    }
    return nextIdx;
  }, [queue, currentIndex, isShuffle, repeatMode]);

  const findNextPlayableSong = useCallback((failedSong = null) => {
    const activeQueue = queueRef.current || [];
    if (activeQueue.length === 0) return null;

    const failedId = failedSong?._id ? String(failedSong._id) : null;
    const deletedSet = getDeletedSongIdSet();
    const excluded = failedPassIdsRef.current;

    const isEligible = (s) => {
      if (!s || !s._id) return false;
      const id = String(s._id);
      if (deletedSet.has(id) || excluded.has(id)) return false;
      if (failedId && id === failedId) return false;
      return true;
    };

    if (isShuffleRef.current) {
      const candidates = activeQueue.filter(isEligible);
      if (candidates.length === 0) return null;
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    const startIdx = failedId ? activeQueue.findIndex((s) => String(s?._id || '') === failedId) : -1;
    const len = activeQueue.length;
    for (let offset = 1; offset <= len; offset += 1) {
      const candidate = activeQueue[(startIdx + offset + len) % len];
      if (isEligible(candidate)) return candidate;
    }
    return null;
  }, []);

  const skipToNextPlayableTrack = useCallback((failedSong, reason = 'failed to play') => {
    const failedId = failedSong?._id ? String(failedSong._id) : null;
    if (skipInFlightRef.current && failedId && lastSkippedIdRef.current === failedId) {
      return;
    }
    skipInFlightRef.current = true;
    lastSkippedIdRef.current = failedId;

    if (failedId) {
      failedPassIdsRef.current.add(failedId);
    }

    cancelCrossfadeAnimation();
    transitionLockRef.current = false;
    preloadedRef.current = null;

    const nextSong = findNextPlayableSong(failedSong);
    if (!nextSong) {
      intentToPlayRef.current = false;
      clearDeckMedia('A');
      clearDeckMedia('B');
      loadedTrackIdRef.current = null;
      setAudioSrc('');
      setIsPlaying(false);
      setLoadingTrack(false);
      setCurrentTime(0);
      setDuration(0);
      if (failedSong?.title) {
        setPlayerNotice(`Stopped: "${failedSong.title}" ${reason} and no other playable tracks remain in the queue.`);
      } else {
        setPlayerNotice('Stopped: no playable tracks remain in the queue.');
      }
      return;
    }

    intentToPlayRef.current = true;
    loadedTrackIdRef.current = null;
    setVideoNotice('');
    setPlayerNotice(`Skipped "${failedSong?.title || 'track'}" (${reason}) — playing "${nextSong.title || 'next track'}"`);
    setCurrentTrack(nextSong);
  }, [cancelCrossfadeAnimation, clearDeckMedia, findNextPlayableSong, setPlayerNotice]);

  // Preload upcoming track into standby deck for gapless & crossfade transitions
  const preloadNextTrack = useCallback(async () => {
    if (!currentTrack?._id || (!gaplessEnabled && crossfadeSeconds <= 0)) return;
    if (repeatMode === 'one' || sleepTimerMode === 'end_of_track') return;

    const nextIdx = getUpcomingIndex(true);
    if (nextIdx < 0 || !queue[nextIdx]?._id) return;
    const nextSong = queue[nextIdx];
    if (nextSong._id === currentTrack._id) return;
    if (isSongDeletedLocally(nextSong._id)) return;

    const standbyDeck = getStandbyDeck();
    if (preloadedRef.current?.songId === nextSong._id && preloadedRef.current?.deck === standbyDeck) {
      return;
    }

    const resolved = await resolvePlayableUrl(nextSong);
    if (!resolved || resolved.deleted) return;

    // Only apply if currentTrack hasn't changed while resolving
    if (loadedTrackIdRef.current !== currentTrack._id) {
      if (resolved.isObjectUrl) URL.revokeObjectURL(resolved.url);
      return;
    }

    const standbyEl = getDeckEl(standbyDeck);
    if (!standbyEl) return;

    if (deckObjectUrlsRef.current[standbyDeck]) {
      URL.revokeObjectURL(deckObjectUrlsRef.current[standbyDeck]);
      deckObjectUrlsRef.current[standbyDeck] = null;
    }
    if (resolved.isObjectUrl) {
      deckObjectUrlsRef.current[standbyDeck] = resolved.url;
    }

    standbyEl.pause();
    standbyEl.src = resolved.url;
    standbyEl.preload = 'auto';
    setDeckLevel(standbyDeck, 0);
    standbyEl.load();

    preloadedRef.current = {
      songId: nextSong._id,
      url: resolved.url,
      isObjectUrl: resolved.isObjectUrl,
      offlineReady: resolved.offlineReady,
      deck: standbyDeck
    };
  }, [
    currentTrack,
    gaplessEnabled,
    crossfadeSeconds,
    repeatMode,
    sleepTimerMode,
    getUpcomingIndex,
    queue,
    getStandbyDeck,
    getDeckEl,
    setDeckLevel
  ]);

  const revealFsControls = useCallback(() => {
    setShowFsControls(true);
    if (fsControlsTimerRef.current) {
      clearTimeout(fsControlsTimerRef.current);
    }
    fsControlsTimerRef.current = setTimeout(() => {
      const el = getDeckEl(activeDeckRef.current);
      if (el && !el.paused) {
        setShowFsControls(false);
      }
    }, 3200);
  }, [getDeckEl]);

  const enterFullscreen = useCallback(async () => {
    setVideoViewMode((prev) => {
      if (prev !== 'fullscreen' && prev !== 'minimized') {
        preFullscreenModeRef.current = prev;
      } else if (prev === 'minimized') {
        preFullscreenModeRef.current = 'floating';
      }
      return 'fullscreen';
    });
    setVideoFitMode('cover');
    revealFsControls();
    const stageEl = videoStageRef.current;
    if (stageEl) {
      try {
        if (stageEl.requestFullscreen) {
          await stageEl.requestFullscreen({ navigationUI: 'hide' });
          nativeFullscreenActiveRef.current = true;
        } else if (stageEl.webkitRequestFullscreen) {
          stageEl.webkitRequestFullscreen();
          nativeFullscreenActiveRef.current = true;
        } else if (stageEl.msRequestFullscreen) {
          stageEl.msRequestFullscreen();
          nativeFullscreenActiveRef.current = true;
        } else {
          const activeEl = getDeckEl(activeDeckRef.current);
          if (activeEl && typeof activeEl.webkitEnterFullscreen === 'function') {
            activeEl.webkitEnterFullscreen();
          }
        }
      } catch {
        nativeFullscreenActiveRef.current = false;
      }
    }
  }, [getDeckEl, revealFsControls]);

  const exitFullscreen = useCallback(async () => {
    if (fsControlsTimerRef.current) {
      clearTimeout(fsControlsTimerRef.current);
    }
    const fsEl = typeof document !== 'undefined'
      ? (document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement)
      : null;
    if (fsEl) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        } else if (document.msExitFullscreen) {
          document.msExitFullscreen();
        }
      } catch {}
    }
    nativeFullscreenActiveRef.current = false;
    setVideoViewMode(preFullscreenModeRef.current || 'floating');
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (videoViewMode === 'fullscreen') {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [videoViewMode, enterFullscreen, exitFullscreen]);

  // Execute smooth crossfade or instantaneous gapless transition onto standby deck
  const executeDeckTransition = useCallback(async (nextSong, { fadeSeconds = 0 } = {}) => {
    if (!nextSong?._id || transitionLockRef.current) return;
    if (isSongDeletedLocally(nextSong._id)) {
      setQueue((prev) => prev.filter((s) => String(s?._id || '') !== String(nextSong._id)));
      skipToNextPlayableTrack(nextSong, 'track was deleted');
      return;
    }

    transitionLockRef.current = true;
    cancelCrossfadeAnimation();
    intentToPlayRef.current = true;

    const outDeck = activeDeckRef.current;
    const inDeck = getStandbyDeck(outDeck);
    const outEl = getDeckEl(outDeck);
    const inEl = getDeckEl(inDeck);
    if (!inEl) {
      transitionLockRef.current = false;
      return;
    }

    let resolved = null;
    if (preloadedRef.current?.songId === nextSong._id && preloadedRef.current?.deck === inDeck) {
      resolved = preloadedRef.current;
    } else {
      resolved = await resolvePlayableUrl(nextSong);
      if (!resolved || resolved.deleted) {
        transitionLockRef.current = false;
        if (resolved?.deleted) {
          setQueue((prev) => prev.filter((s) => String(s?._id || '') !== String(nextSong._id)));
        }
        skipToNextPlayableTrack(nextSong, resolved?.deleted ? 'track was deleted' : 'source unavailable');
        return;
      }
      if (deckObjectUrlsRef.current[inDeck]) {
        URL.revokeObjectURL(deckObjectUrlsRef.current[inDeck]);
        deckObjectUrlsRef.current[inDeck] = null;
      }
      if (resolved.isObjectUrl) {
        deckObjectUrlsRef.current[inDeck] = resolved.url;
      }
      inEl.src = resolved.url;
      inEl.load();
    }

    preloadedRef.current = null;
    loadedTrackIdRef.current = nextSong._id;
    skipInFlightRef.current = false;
    stallStateRef.current = { trackId: nextSong._id, lastTime: 0, lastProgressAt: Date.now() };
    activeDeckRef.current = inDeck;
    setActiveDeckState(inDeck);
    inEl.playbackRate = playbackRateRef.current;

    const fadeMs = Math.max(0, Math.round(fadeSeconds * 1000));
    inEl.currentTime = 0;
    setDeckLevel(inDeck, fadeMs > 0 ? 0.02 : 1);

    setAudioSrc(resolved.url);
    setCurrentTime(0);
    setDuration(Number.isFinite(inEl.duration) ? inEl.duration : 0);
    setCurrentTrack(nextSong);
    setVideoNotice('');
    if (isVideoMedia(nextSong)) {
      setVideoViewMode((prev) => (prev === 'minimized' ? 'minimized' : 'fullscreen'));
      setVideoFitMode('cover');
      revealFsControls();
    }

    getOfflineSongIds().then((ids) => {
      setIsOfflineReady(Boolean(resolved.offlineReady || ids.has(nextSong._id)));
    }).catch(() => {});

    try {
      await inEl.play();
      setIsPlaying(true);
      stallStateRef.current.lastProgressAt = Date.now();
      recordTrackPlay(nextSong, {
        user: getStoredUser(),
        fromObjectUrl: resolved.isObjectUrl,
        apiClient: api
      });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err?.name === 'NotAllowedError' && !inEl.error) {
        intentToPlayRef.current = false;
        setIsPlaying(false);
        transitionLockRef.current = false;
        return;
      }
      cancelCrossfadeAnimation();
      transitionLockRef.current = false;
      clearDeckMedia(outDeck);
      skipToNextPlayableTrack(nextSong, 'playback error');
      return;
    }

    if (fadeMs > 0 && outEl && !outEl.paused) {
      setIsCrossfading(true);
      const startTime = performance.now();

      const step = (now) => {
        const progress = Math.min(1, (now - startTime) / fadeMs);
        // Equal-power cosine/sine curve avoids volume dips in the middle of the fade
        const inLevel = Math.sin(progress * (Math.PI / 2));
        const outLevel = Math.cos(progress * (Math.PI / 2));

        setDeckLevel(inDeck, inLevel);
        setDeckLevel(outDeck, outLevel);

        if (progress < 1 && activeDeckRef.current === inDeck) {
          crossfadeRafRef.current = requestAnimationFrame(step);
        } else {
          crossfadeRafRef.current = null;
          setIsCrossfading(false);
          setDeckLevel(inDeck, 1);
          setDeckLevel(outDeck, 0);
          clearDeckMedia(outDeck);
          transitionLockRef.current = false;
          preloadNextTrack();
        }
      };

      crossfadeRafRef.current = requestAnimationFrame(step);
    } else {
      setDeckLevel(inDeck, 1);
      setDeckLevel(outDeck, 0);
      clearDeckMedia(outDeck);
      transitionLockRef.current = false;
      preloadNextTrack();
    }
  }, [
    cancelCrossfadeAnimation,
    clearDeckMedia,
    getDeckEl,
    getStandbyDeck,
    preloadNextTrack,
    revealFsControls,
    setDeckLevel,
    skipToNextPlayableTrack
  ]);

  // Load and start playing whenever currentTrack changes directly (not via deck transition)
  useEffect(() => {
    let cancelled = false;
    if (!currentTrack?._id) return;

    if (isSongDeletedLocally(currentTrack._id)) {
      setQueue((prev) => prev.filter((s) => String(s?._id || '') !== String(currentTrack._id)));
      skipToNextPlayableTrack(currentTrack, 'track was deleted');
      return;
    }

    if (loadedTrackIdRef.current === currentTrack._id && audioSrc) {
      return;
    }
    loadedTrackIdRef.current = currentTrack._id;
    transitionLockRef.current = false;
    cancelCrossfadeAnimation();
    preloadedRef.current = null;
    skipInFlightRef.current = false;
    intentToPlayRef.current = true;
    stallStateRef.current = { trackId: currentTrack._id, lastTime: 0, lastProgressAt: Date.now() };

    (async () => {
      setLoadingTrack(true);
      setCurrentTime(0);
      setDuration(0);

      const deck = activeDeckRef.current;
      const standby = getStandbyDeck(deck);
      clearDeckMedia(deck);
      clearDeckMedia(standby);

      const resolved = await resolvePlayableUrl(currentTrack);
      if (cancelled) return;
      if (!resolved || resolved.deleted) {
        setLoadingTrack(false);
        if (resolved?.deleted) {
          setQueue((prev) => prev.filter((s) => String(s?._id || '') !== String(currentTrack._id)));
        }
        skipToNextPlayableTrack(currentTrack, resolved?.deleted ? 'track was deleted' : 'source unavailable');
        return;
      }

      if (resolved.isObjectUrl) {
        deckObjectUrlsRef.current[deck] = resolved.url;
      }
      setAudioSrc(resolved.url);

      const ids = await getOfflineSongIds();
      if (!cancelled) {
        setIsOfflineReady(resolved.offlineReady || ids.has(currentTrack._id));
      }

      setTimeout(() => {
        const el = getDeckEl(deck);
        if (cancelled || !el) return;
        el.src = resolved.url;
        el.playbackRate = playbackRateRef.current;
        setDeckLevel(deck, 1);
        setDeckLevel(standby, 0);
        stallStateRef.current = { trackId: currentTrack._id, lastTime: 0, lastProgressAt: Date.now() };
        el.load();
        el.play()
          .then(() => {
            if (!cancelled) {
              setIsPlaying(true);
              stallStateRef.current.lastProgressAt = Date.now();
              recordTrackPlay(currentTrack, {
                user: getStoredUser(),
                fromObjectUrl: resolved.isObjectUrl,
                apiClient: api
              });
              preloadNextTrack();
            }
          })
          .catch((err) => {
            if (cancelled) return;
            if (err?.name === 'AbortError') return;
            if (err?.name === 'NotAllowedError' && !el.error) {
              intentToPlayRef.current = false;
              setIsPlaying(false);
              return;
            }
            skipToNextPlayableTrack(currentTrack, 'playback failed');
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

  // Re-trigger preloading when crossfade/gapless/queue/shuffle/repeat settings change
  useEffect(() => {
    if (isPlaying && currentTrack?._id) {
      preloadNextTrack();
    }
  }, [gaplessEnabled, crossfadeSeconds, queue, isShuffle, repeatMode, isPlaying, currentTrack?._id, preloadNextTrack]);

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

  const setPlayerViewMode = useCallback((mode) => {
    const nextMode = mode === 'mini' || mode === 'pill' ? mode : 'bar';
    setPlayerViewModeState(nextMode);
    try {
      localStorage.setItem(PLAYER_VIEW_MODE_KEY, nextMode);
    } catch {}
  }, []);

  const setPlaybackRate = useCallback((rate) => {
    const clamped = Math.max(0.5, Math.min(2.5, Number(rate) || 1));
    playbackRateRef.current = clamped;
    setPlaybackRateState(clamped);
    if (deckARef.current) deckARef.current.playbackRate = clamped;
    if (deckBRef.current) deckBRef.current.playbackRate = clamped;
  }, []);

  const clearVideoNotice = useCallback(() => {
    setVideoNotice('');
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
        const elA = deckARef.current;
        const elB = deckBRef.current;
        if (elA && !elA.paused) elA.pause();
        if (elB && !elB.paused) elB.pause();
        intentToPlayRef.current = false;
        cancelCrossfadeAnimation();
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
  }, [sleepTimerMode, sleepTimerEndTime, cancelCrossfadeAnimation]);

  // Stall/jam watchdog: automatically advance to next playable track if active playback freezes
  useEffect(() => {
    if (!currentTrack?._id) return undefined;
    const interval = window.setInterval(() => {
      if (!intentToPlayRef.current || transitionLockRef.current || skipInFlightRef.current) return;
      const track = currentTrackRef.current;
      const el = getDeckEl(activeDeckRef.current);
      if (!track?._id || !el) return;

      if (el.error || el.networkState === 3) {
        skipToNextPlayableTrack(track, 'media stream error');
        return;
      }

      const nowTime = el.currentTime || 0;
      const st = stallStateRef.current;
      if (st.trackId !== track._id) {
        stallStateRef.current = { trackId: track._id, lastTime: nowTime, lastProgressAt: Date.now() };
        return;
      }

      if (!el.paused && Math.abs(nowTime - st.lastTime) >= 0.05) {
        st.lastTime = nowTime;
        st.lastProgressAt = Date.now();
        return;
      }

      if (Date.now() - st.lastProgressAt >= 9000) {
        skipToNextPlayableTrack(track, 'track stalled');
      }
    }, 1500);
    return () => window.clearInterval(interval);
  }, [currentTrack?._id, getDeckEl, skipToNextPlayableTrack]);

  // Clean up object URLs and AudioContext on provider unmount
  useEffect(() => {
    return () => {
      cancelCrossfadeAnimation();
      if (playerNoticeTimerRef.current) clearTimeout(playerNoticeTimerRef.current);
      if (deckObjectUrlsRef.current.A) URL.revokeObjectURL(deckObjectUrlsRef.current.A);
      if (deckObjectUrlsRef.current.B) URL.revokeObjectURL(deckObjectUrlsRef.current.B);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [cancelCrossfadeAnimation]);

  const playTrack = useCallback((song, trackList) => {
    if (!song?._id) return;
    if (isSongDeletedLocally(song._id)) {
      setQueue((prev) => prev.filter((s) => String(s?._id || '') !== String(song._id)));
      setPlayerNotice(`"${song.title || 'Track'}" was deleted and cannot be played.`);
      return;
    }

    ensureAudioAnalyser();
    failedPassIdsRef.current.clear();
    skipInFlightRef.current = false;

    if (Array.isArray(trackList) && trackList.length > 0) {
      setQueue(filterOutDeletedSongs(trackList));
    } else {
      setQueue((prev) => {
        const cleaned = filterOutDeletedSongs(prev);
        if (cleaned.some((s) => s._id === song._id)) return cleaned;
        return [song, ...cleaned];
      });
    }

    const activeEl = getDeckEl(activeDeckRef.current);
    if (currentTrack?._id === song._id && activeEl) {
      if (activeEl.paused) {
        intentToPlayRef.current = true;
        stallStateRef.current.lastProgressAt = Date.now();
        activeEl.play().then(() => setIsPlaying(true)).catch((err) => {
          if (err?.name !== 'AbortError' && !(err?.name === 'NotAllowedError' && !activeEl.error)) {
            skipToNextPlayableTrack(song, 'playback error');
          }
        });
      } else {
        intentToPlayRef.current = false;
        activeEl.pause();
        setIsPlaying(false);
      }
      return;
    }

    intentToPlayRef.current = true;
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || String(song._id).startsWith('off_')) {
      recordOfflineStreamOrDownload(song._id, 'stream');
    }

    // Use quick crossfade when manually switching tracks while playing and crossfade is enabled
    if (currentTrack && activeEl && !activeEl.paused && crossfadeSeconds > 0 && !transitionLockRef.current) {
      executeDeckTransition(song, { fadeSeconds: Math.min(crossfadeSeconds, 2.5) });
      return;
    }

    loadedTrackIdRef.current = null;
    setVideoNotice('');
    if (isVideoMedia(song)) {
      enterFullscreen();
    }
    setCurrentTrack(song);
  }, [currentTrack, crossfadeSeconds, ensureAudioAnalyser, executeDeckTransition, getDeckEl, enterFullscreen, setPlayerNotice, skipToNextPlayableTrack]);

  const togglePlay = useCallback(() => {
    const activeEl = getDeckEl(activeDeckRef.current);
    if (!activeEl || !currentTrack) return;
    ensureAudioAnalyser();
    if (activeEl.paused) {
      intentToPlayRef.current = true;
      stallStateRef.current.lastProgressAt = Date.now();
      activeEl.play().then(() => setIsPlaying(true)).catch((err) => {
        if (err?.name !== 'AbortError' && !(err?.name === 'NotAllowedError' && !activeEl.error)) {
          skipToNextPlayableTrack(currentTrack, 'playback error');
        }
      });
    } else {
      intentToPlayRef.current = false;
      activeEl.pause();
      setIsPlaying(false);
    }
  }, [currentTrack, ensureAudioAnalyser, getDeckEl, skipToNextPlayableTrack]);

  const nextTrack = useCallback((autoTriggered = false) => {
    if (!queue.length) return;
    if (!autoTriggered) {
      failedPassIdsRef.current.clear();
      skipInFlightRef.current = false;
    }
    const activeEl = getDeckEl(activeDeckRef.current);

    if (autoTriggered && sleepTimerMode === 'end_of_track') {
      if (activeEl) {
        activeEl.pause();
        activeEl.currentTime = 0;
      }
      intentToPlayRef.current = false;
      setIsPlaying(false);
      setCurrentTime(0);
      setSleepTimerMode('off');
      setSleepTimerEndTime(null);
      setSleepTimerMinutes(0);
      setSleepTimerRemainingSec(0);
      setSleepTimerNotice('Sleep timer stopped playback at end of track.');
      return;
    }

    if (autoTriggered && repeatMode === 'one' && activeEl) {
      intentToPlayRef.current = true;
      activeEl.currentTime = 0;
      stallStateRef.current = { trackId: currentTrack?._id || null, lastTime: 0, lastProgressAt: Date.now() };
      activeEl.play().then(() => {
        setIsPlaying(true);
        if (currentTrack) {
          recordTrackPlay(currentTrack, {
            user: getStoredUser(),
            fromObjectUrl: activeEl.src?.startsWith('blob:'),
            apiClient: api
          });
        }
      }).catch((err) => {
        if (err?.name !== 'AbortError') {
          skipToNextPlayableTrack(currentTrack, 'playback error');
        }
      });
      return;
    }

    const nextIdx = getUpcomingIndex(autoTriggered);
    if (nextIdx === -1) {
      intentToPlayRef.current = false;
      setIsPlaying(false);
      return;
    }

    const nextSong = queue[nextIdx];
    intentToPlayRef.current = true;
    if (autoTriggered && (gaplessEnabled || crossfadeSeconds > 0) && !transitionLockRef.current) {
      executeDeckTransition(nextSong, { fadeSeconds: 0 });
      return;
    }
    if (!autoTriggered && activeEl && !activeEl.paused && crossfadeSeconds > 0 && !transitionLockRef.current) {
      executeDeckTransition(nextSong, { fadeSeconds: Math.min(crossfadeSeconds, 2.5) });
      return;
    }

    loadedTrackIdRef.current = null;
    setCurrentTrack(nextSong);
  }, [
    queue,
    currentTrack,
    repeatMode,
    sleepTimerMode,
    gaplessEnabled,
    crossfadeSeconds,
    getUpcomingIndex,
    executeDeckTransition,
    getDeckEl,
    skipToNextPlayableTrack
  ]);

  const prevTrack = useCallback(() => {
    if (!queue.length) return;
    failedPassIdsRef.current.clear();
    skipInFlightRef.current = false;
    const activeEl = getDeckEl(activeDeckRef.current);

    if (activeEl && activeEl.currentTime > 3) {
      activeEl.currentTime = 0;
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

    const prevSong = queue[prevIdx];
    intentToPlayRef.current = true;
    if (activeEl && !activeEl.paused && crossfadeSeconds > 0 && !transitionLockRef.current) {
      executeDeckTransition(prevSong, { fadeSeconds: Math.min(crossfadeSeconds, 2.5) });
      return;
    }

    loadedTrackIdRef.current = null;
    setCurrentTrack(prevSong);
  }, [queue, currentIndex, isShuffle, crossfadeSeconds, executeDeckTransition, getDeckEl]);

  const seek = useCallback((time) => {
    const activeEl = getDeckEl(activeDeckRef.current);
    if (!activeEl || !Number.isFinite(time)) return;
    activeEl.currentTime = Math.max(0, Math.min(time, duration || 0));
    setCurrentTime(activeEl.currentTime);
  }, [duration, getDeckEl]);

  const setVolume = useCallback((val) => {
    const clamped = Math.max(0, Math.min(1, val));
    volumeRef.current = clamped;
    isMutedRef.current = clamped === 0;
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    if (!isCrossfading) {
      setDeckLevel(activeDeckRef.current, 1);
    }
  }, [isCrossfading, setDeckLevel]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      const activeDeck = activeDeckRef.current;
      const el = getDeckEl(activeDeck);
      if (el) {
        el.volume = next ? 0 : (volumeRef.current || 0.8);
      }
      return next;
    });
  }, [getDeckEl]);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : prev === 'one' ? 'off' : 'all'));
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onFsChange = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
      if (fsEl) {
        nativeFullscreenActiveRef.current = true;
        setVideoViewMode('fullscreen');
        revealFsControls();
      } else if (nativeFullscreenActiveRef.current) {
        nativeFullscreenActiveRef.current = false;
        setVideoViewMode((prev) => (prev === 'fullscreen' ? (preFullscreenModeRef.current || 'floating') : prev));
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
    };
  }, [revealFsControls]);

  useEffect(() => {
    if (typeof document === 'undefined' || videoViewMode !== 'fullscreen') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        exitFullscreen();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        exitFullscreen();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
        revealFsControls();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const el = getDeckEl(activeDeckRef.current);
        if (el) seek((el.currentTime || 0) + 5);
        revealFsControls();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const el = getDeckEl(activeDeckRef.current);
        if (el) seek((el.currentTime || 0) - 5);
        revealFsControls();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
        revealFsControls();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [videoViewMode, exitFullscreen, togglePlay, seek, toggleMute, getDeckEl, revealFsControls]);

  const closePlayer = useCallback(() => {
    intentToPlayRef.current = false;
    skipInFlightRef.current = false;
    failedPassIdsRef.current.clear();
    if (videoViewMode === 'fullscreen') {
      exitFullscreen();
    }
    cancelCrossfadeAnimation();
    transitionLockRef.current = false;
    preloadedRef.current = null;
    clearDeckMedia('A');
    clearDeckMedia('B');
    activeDeckRef.current = 'A';
    setActiveDeckState('A');
    loadedTrackIdRef.current = null;
    setAudioSrc('');
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setCurrentTrack(null);
    setVideoNotice('');
    setSleepTimerMode('off');
    setSleepTimerEndTime(null);
    setSleepTimerMinutes(0);
    setSleepTimerRemainingSec(0);
    setSleepTimerNotice('');
  }, [cancelCrossfadeAnimation, clearDeckMedia, exitFullscreen, videoViewMode]);

  // Listen for permanent song deletions: purge from queue & immediately stop/advance if active
  useEffect(() => {
    const handleSongsDeleted = (e) => {
      const incoming = Array.isArray(e?.detail?.ids) ? e.detail.ids.map(String) : [];
      const deletedSet = new Set([...getDeletedSongIdSet(), ...incoming]);
      if (deletedSet.size === 0) return;

      setQueue((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));

      if (preloadedRef.current?.songId && deletedSet.has(String(preloadedRef.current.songId))) {
        const standby = getStandbyDeck();
        preloadedRef.current = null;
        clearDeckMedia(standby);
      }

      const active = currentTrackRef.current;
      if (active?._id && deletedSet.has(String(active._id))) {
        const wasPlaying = intentToPlayRef.current;
        clearDeckMedia(activeDeckRef.current);
        loadedTrackIdRef.current = null;
        setAudioSrc('');
        setIsPlaying(false);
        const nextQueue = (queueRef.current || []).filter((s) => s && !deletedSet.has(String(s._id || '')));
        queueRef.current = nextQueue;
        if (wasPlaying && nextQueue.length > 0) {
          skipToNextPlayableTrack(active, 'track deleted');
        } else {
          closePlayer();
          setPlayerNotice(`"${active.title || 'Track'}" was deleted by an administrator.`);
        }
      }
    };

    window.addEventListener('smartplay:songs-deleted', handleSongsDeleted);
    return () => window.removeEventListener('smartplay:songs-deleted', handleSongsDeleted);
  }, [clearDeckMedia, closePlayer, getStandbyDeck, setPlayerNotice, skipToNextPlayableTrack]);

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
        intentToPlayRef.current = true;
        const el = getDeckEl(activeDeckRef.current);
        if (el) el.play().then(() => setIsPlaying(true)).catch(() => {});
      }],
      ['pause', () => {
        intentToPlayRef.current = false;
        const el = getDeckEl(activeDeckRef.current);
        if (el) {
          el.pause();
          setIsPlaying(false);
        }
      }],
      ['previoustrack', () => prevTrack()],
      ['nexttrack', () => nextTrack(false)],
      ['seekbackward', (details) => {
        const el = getDeckEl(activeDeckRef.current);
        if (el) seek(el.currentTime - (details.seekOffset || 10));
      }],
      ['seekforward', (details) => {
        const el = getDeckEl(activeDeckRef.current);
        if (el) seek(el.currentTime + (details.seekOffset || 10));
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
  }, [currentTrack, isPlaying, prevTrack, nextTrack, seek, closePlayer, getDeckEl]);

  // Keep Media Session timeline in sync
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
          playbackRate: playbackRate || 1,
          position: Math.min(currentTime, duration)
        });
      } catch {}
    }
  }, [currentTime, duration, playbackRate]);

  const makeDeckHandlers = (deckId) => ({
    onPlay: () => {
      if (activeDeckRef.current !== deckId) return;
      setIsPlaying(true);
      setSleepTimerNotice('');
      stallStateRef.current.lastProgressAt = Date.now();
      ensureAudioAnalyser();
    },
    onPlaying: (e) => {
      if (activeDeckRef.current !== deckId) return;
      skipInFlightRef.current = false;
      stallStateRef.current = {
        trackId: currentTrackRef.current?._id || null,
        lastTime: e.currentTarget?.currentTime || 0,
        lastProgressAt: Date.now()
      };
    },
    onPause: () => {
      if (activeDeckRef.current !== deckId) return;
      setIsPlaying(false);
    },
    onTimeUpdate: (e) => {
      if (activeDeckRef.current !== deckId) return;
      const el = e.currentTarget;
      const nowTime = el.currentTime || 0;
      const dur = el.duration || 0;
      setCurrentTime(nowTime);

      if (Math.abs(nowTime - (stallStateRef.current.lastTime || 0)) >= 0.05) {
        stallStateRef.current.lastTime = nowTime;
        stallStateRef.current.lastProgressAt = Date.now();
      }
      if (nowTime >= 0.5 && !el.paused) {
        failedPassIdsRef.current.clear();
        skipInFlightRef.current = false;
      }

      if (
        !transitionLockRef.current &&
        dur > 2 &&
        Number.isFinite(dur) &&
        !el.paused &&
        repeatMode !== 'one' &&
        sleepTimerMode !== 'end_of_track'
      ) {
        const remaining = dur - nowTime;
        const nextIdx = getUpcomingIndex(true);
        if (nextIdx >= 0 && queue[nextIdx]?._id) {
          if (crossfadeSeconds > 0 && dur > crossfadeSeconds + 1.5 && remaining <= crossfadeSeconds && remaining > 0.06) {
            executeDeckTransition(queue[nextIdx], { fadeSeconds: crossfadeSeconds });
          } else if (gaplessEnabled && crossfadeSeconds === 0 && remaining <= 0.08) {
            executeDeckTransition(queue[nextIdx], { fadeSeconds: 0 });
          }
        }
      }
    },
    onCanPlay: () => {
      if (activeDeckRef.current !== deckId) return;
      stallStateRef.current.lastProgressAt = Date.now();
    },
    onLoadedMetadata: (e) => {
      if (activeDeckRef.current !== deckId) return;
      setDuration(e.currentTarget.duration || 0);
    },
    onDurationChange: (e) => {
      if (activeDeckRef.current !== deckId) return;
      setDuration(e.currentTarget.duration || 0);
    },
    onEnded: () => {
      if (activeDeckRef.current !== deckId) return;
      nextTrack(true);
    },
    onError: (e) => {
      const el = e.currentTarget;
      if (activeDeckRef.current !== deckId) {
        if (preloadedRef.current?.deck === deckId) {
          preloadedRef.current = null;
        }
        return;
      }
      // Ignore synthetic errors triggered when clearing src programmatically
      if (!currentTrackRef.current || !el || !el.getAttribute('src') || !loadedTrackIdRef.current) return;
      skipToNextPlayableTrack(currentTrackRef.current, 'playback error');
    }
  });

  const isVideoTrack = isVideoMedia(currentTrack);
  const showVideoStage = Boolean(isVideoTrack && videoViewMode !== 'minimized');
  const isFullscreenVideo = Boolean(showVideoStage && videoViewMode === 'fullscreen');
  const isCinemaVideo = Boolean(showVideoStage && videoViewMode === 'cinema');

  const stageWrapperStyle = !showVideoStage
    ? {
        position: 'fixed',
        width: '1px',
        height: '1px',
        overflow: 'hidden',
        opacity: 0,
        pointerEvents: 'none',
        left: '-9999px',
        top: '-9999px'
      }
    : isFullscreenVideo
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
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
          margin: 0,
          overflow: 'hidden',
          touchAction: 'manipulation'
        }
      : isCinemaVideo
        ? {
            position: 'fixed',
            inset: 0,
            zIndex: 1040,
            background: 'rgba(6, 6, 8, 0.94)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px 20px 104px'
          }
        : {
            position: 'fixed',
            right: '18px',
            bottom: playerViewMode === 'mini' ? '194px' : playerViewMode === 'pill' ? '76px' : '94px',
            width: '356px',
            maxWidth: 'calc(100vw - 36px)',
            zIndex: 995,
            background: '#0e0e11',
            border: '1px solid #2b322d',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: '0 18px 46px rgba(0,0,0,0.78)'
          };

  const activeVideoObjectFit = isFullscreenVideo ? videoFitMode : 'contain';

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
        crossfadeSeconds,
        crossfadePresets: CROSSFADE_PRESETS,
        gaplessEnabled,
        isCrossfading,
        setCrossfadeSeconds,
        setGaplessEnabled,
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
        playbackRate,
        playbackRates: PLAYBACK_RATES,
        setPlaybackRate,
        videoViewMode,
        setVideoViewMode,
        isFullscreenVideo,
        enterFullscreen,
        exitFullscreen,
        toggleFullscreen,
        videoFitMode,
        setVideoFitMode,
        videoNotice,
        clearVideoNotice,
        playerNotice,
        clearPlayerNotice,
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

      {/* Dual persistent root media decks (play both audio & video through unified Web Audio EQ + Visualizer) */}
      <div
        ref={videoStageRef}
        className="smartplay-video-stage"
        style={stageWrapperStyle}
        aria-label={showVideoStage ? 'Video stage' : undefined}
        onMouseMove={isFullscreenVideo ? revealFsControls : undefined}
        onTouchStart={isFullscreenVideo ? revealFsControls : undefined}
      >
        {showVideoStage && !isFullscreenVideo && (
          <div style={{
            width: isCinemaVideo ? 'min(960px, 100%)' : '100%',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            padding: isCinemaVideo ? '0 4px 10px' : '8px 10px',
            background: isCinemaVideo ? 'transparent' : '#141418',
            borderBottom: isCinemaVideo ? 'none' : '1px solid #242429'
          }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: isCinemaVideo ? '16px' : '12px', fontWeight: '700', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                🎬 {currentTrack?.title}
              </div>
              {isCinemaVideo && (
                <div style={{ fontSize: '12px', color: '#999' }}>{currentTrack?.artistName || 'Creator'}</div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
              <button
                type="button"
                onClick={enterFullscreen}
                title="Play video in full screen"
                style={{
                  padding: '4px 8px',
                  background: '#1db95422',
                  color: '#1db954',
                  border: '1px solid #1db954',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                ⛶ Fullscreen
              </button>
              <button
                type="button"
                onClick={() => setVideoViewMode(isCinemaVideo ? 'floating' : 'cinema')}
                title={isCinemaVideo ? 'Switch to floating mini video' : 'Expand to theater view'}
                style={{
                  padding: '4px 8px',
                  background: '#222',
                  color: '#fff',
                  border: '1px solid #35353a',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                {isCinemaVideo ? '🗗 PiP' : '⤢ Theater'}
              </button>
              <button
                type="button"
                onClick={() => setVideoViewMode('minimized')}
                title="Minimize video (keep playing audio)"
                style={{
                  padding: '4px 8px',
                  background: '#222',
                  color: '#ccc',
                  border: '1px solid #35353a',
                  borderRadius: '6px',
                  fontSize: '11px',
                  cursor: 'pointer'
                }}
              >
                ▾ Hide
              </button>
            </div>
          </div>
        )}

        <div
          onClick={
            showVideoStage
              ? () => {
                  if (isFullscreenVideo) {
                    if (!showFsControls) {
                      revealFsControls();
                    } else {
                      togglePlay();
                      revealFsControls();
                    }
                  } else {
                    togglePlay();
                  }
                }
              : undefined
          }
          onDoubleClick={showVideoStage ? toggleFullscreen : undefined}
          style={
            isFullscreenVideo
              ? {
                  position: 'relative',
                  width: '100%',
                  height: '100%',
                  background: '#000',
                  overflow: 'hidden',
                  cursor: showFsControls ? 'pointer' : 'none'
                }
              : showVideoStage
                ? {
                    position: 'relative',
                    width: isCinemaVideo ? 'min(960px, 100%)' : '100%',
                    aspectRatio: '16 / 9',
                    maxHeight: isCinemaVideo ? '72vh' : '210px',
                    background: '#000',
                    borderRadius: isCinemaVideo ? '14px' : 0,
                    overflow: 'hidden',
                    cursor: 'pointer',
                    border: isCinemaVideo ? '1px solid #2b322d' : 'none'
                  }
                : { width: '1px', height: '1px' }
          }
        >
          <video
            ref={deckARef}
            crossOrigin="anonymous"
            preload="auto"
            playsInline
            {...makeDeckHandlers('A')}
            style={
              showVideoStage && activeDeckState === 'A'
                ? {
                    position: isFullscreenVideo ? 'absolute' : 'relative',
                    inset: isFullscreenVideo ? 0 : undefined,
                    width: '100%',
                    height: '100%',
                    objectFit: activeVideoObjectFit,
                    display: 'block',
                    background: '#000'
                  }
                : { display: 'none' }
            }
          />
          <video
            ref={deckBRef}
            crossOrigin="anonymous"
            preload="auto"
            playsInline
            {...makeDeckHandlers('B')}
            style={
              showVideoStage && activeDeckState === 'B'
                ? {
                    position: isFullscreenVideo ? 'absolute' : 'relative',
                    inset: isFullscreenVideo ? 0 : undefined,
                    width: '100%',
                    height: '100%',
                    objectFit: activeVideoObjectFit,
                    display: 'block',
                    background: '#000'
                  }
                : { display: 'none' }
            }
          />

          {/* Fullscreen HUD Overlay (Top title/exit + Center play/pause + Bottom scrubber & transport) */}
          {isFullscreenVideo && (
            <>
              {/* Top Bar */}
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  padding: 'max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 24px max(16px, env(safe-area-inset-left))',
                  background: 'linear-gradient(to bottom, rgba(0,0,0,0.82), rgba(0,0,0,0))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  opacity: showFsControls || !isPlaying ? 1 : 0,
                  pointerEvents: showFsControls || !isPlaying ? 'auto' : 'none',
                  transition: 'opacity 0.25s ease',
                  zIndex: 3
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '16px', fontWeight: '700', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentTrack?.title}
                  </div>
                  <div style={{ fontSize: '12px', color: '#ccc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentTrack?.artistName || 'SmartPlay Video'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoFitMode((prev) => (prev === 'cover' ? 'contain' : 'cover'));
                      revealFsControls();
                    }}
                    title={videoFitMode === 'cover' ? 'Switch to uncropped Fit mode' : 'Fill entire screen'}
                    style={{
                      padding: '8px 12px',
                      background: 'rgba(20, 20, 24, 0.8)',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.28)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    {videoFitMode === 'cover' ? '◫ Fit' : '⛶ Fill Screen'}
                  </button>
                  <button
                    type="button"
                    onClick={exitFullscreen}
                    title="Exit Fullscreen (Esc)"
                    style={{
                      padding: '8px 14px',
                      background: 'rgba(29, 185, 84, 0.92)',
                      color: '#000',
                      border: 'none',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    ✕ Exit Fullscreen
                  </button>
                </div>
              </div>

              {/* Center Play/Pause Button (always easy to tap on Android phones when paused or controls visible) */}
              {(showFsControls || !isPlaying) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                    revealFsControls();
                  }}
                  aria-label={isPlaying ? 'Pause video' : 'Play video'}
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: '68px',
                    height: '68px',
                    borderRadius: '50%',
                    background: 'rgba(0, 0, 0, 0.62)',
                    border: '2px solid rgba(255, 255, 255, 0.78)',
                    color: '#fff',
                    fontSize: '28px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    zIndex: 3,
                    backdropFilter: 'blur(6px)',
                    WebkitBackdropFilter: 'blur(6px)'
                  }}
                >
                  {isPlaying ? '⏸' : '▶'}
                </button>
              )}

              {/* Bottom Bar */}
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  padding: '28px max(16px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
                  background: 'linear-gradient(to top, rgba(0,0,0,0.88), rgba(0,0,0,0))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  opacity: showFsControls || !isPlaying ? 1 : 0,
                  pointerEvents: showFsControls || !isPlaying ? 'auto' : 'none',
                  transition: 'opacity 0.25s ease',
                  zIndex: 3
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '12px', color: '#ddd', fontFamily: 'monospace', minWidth: '40px' }}>
                    {formatVideoTime(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.5}
                    value={Math.min(currentTime, duration || 0)}
                    onChange={(e) => {
                      seek(parseFloat(e.target.value));
                      revealFsControls();
                    }}
                    aria-label="Fullscreen video seek"
                    style={{
                      flex: 1,
                      accentColor: '#1db954',
                      height: '6px',
                      padding: 0,
                      border: 'none',
                      background: 'rgba(255,255,255,0.28)',
                      cursor: 'pointer'
                    }}
                  />
                  <span style={{ fontSize: '12px', color: '#ddd', fontFamily: 'monospace', minWidth: '40px', textAlign: 'right' }}>
                    {formatVideoTime(duration)}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button
                      type="button"
                      onClick={() => { prevTrack(); revealFsControls(); }}
                      title="Previous"
                      style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', borderRadius: '8px', padding: '7px 12px', fontSize: '16px', cursor: 'pointer' }}
                    >
                      ⏮
                    </button>
                    <button
                      type="button"
                      onClick={() => { togglePlay(); revealFsControls(); }}
                      title={isPlaying ? 'Pause' : 'Play'}
                      style={{ background: '#1db954', border: 'none', color: '#000', borderRadius: '999px', padding: '8px 18px', fontSize: '15px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      {isPlaying ? '⏸ Pause' : '▶ Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { nextTrack(false); revealFsControls(); }}
                      title="Next"
                      style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', borderRadius: '8px', padding: '7px 12px', fontSize: '16px', cursor: 'pointer' }}
                    >
                      ⏭
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => { toggleMute(); revealFsControls(); }}
                      title={isMuted ? 'Unmute' : 'Mute'}
                      style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', borderRadius: '8px', padding: '7px 10px', fontSize: '15px', cursor: 'pointer' }}
                    >
                      {isMuted || volume === 0 ? '🔇' : volume < 0.5 ? '🔉' : '🔊'}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        setVolume(parseFloat(e.target.value));
                        revealFsControls();
                      }}
                      aria-label="Fullscreen volume"
                      style={{ width: '76px', accentColor: '#1db954', height: '4px', padding: 0, border: 'none', background: 'rgba(255,255,255,0.28)', cursor: 'pointer' }}
                    />
                    <button
                      type="button"
                      onClick={exitFullscreen}
                      title="Exit Fullscreen"
                      style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.24)', color: '#fff', borderRadius: '8px', padding: '7px 12px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                    >
                      ⤡ Exit
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {showVideoStage && videoNotice && (
            <div style={{
              position: 'absolute',
              bottom: isFullscreenVideo ? '96px' : '8px',
              left: '8px',
              right: '8px',
              background: 'rgba(15,15,18,0.86)',
              color: '#f7c568',
              fontSize: '11px',
              padding: '5px 8px',
              borderRadius: '6px',
              textAlign: 'center',
              zIndex: 4
            }}>
              {videoNotice}
            </div>
          )}
        </div>
      </div>
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  return useContext(PlayerContext);
}
