import { getDeletedSongIdSet } from './offlineStore';

const HISTORY_KEY_PREFIX = 'smartplay_listening_history_v1_';
const MAX_HISTORY_ENTRIES = 500;

function getUserKey(user) {
  const id = user?.id || user?._id || user?.email;
  return id ? String(id).toLowerCase().replace(/[^a-z0-9@._-]/g, '_') : 'guest';
}

function getStorageKey(user) {
  return `${HISTORY_KEY_PREFIX}${getUserKey(user)}`;
}

export function getLocalListeningHistory(user) {
  try {
    const raw = localStorage.getItem(getStorageKey(user));
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const deletedSet = getDeletedSongIdSet();
    if (deletedSet.size === 0) return parsed;
    return parsed.filter((item) => {
      const sid = String(item?.songId || item?.song?._id || '');
      return !sid || !deletedSet.has(sid);
    });
  } catch {
    return [];
  }
}

function saveLocalListeningHistory(user, entries) {
  try {
    localStorage.setItem(getStorageKey(user), JSON.stringify(entries.slice(0, MAX_HISTORY_ENTRIES)));
  } catch {}
}

function notifyHistoryUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smartplay:listening-history-updated'));
  }
}

export function recordTrackPlay(song, { user = null, fromObjectUrl = false, apiClient = null } = {}) {
  if (!song?._id) return null;

  const entry = {
    _id: `lh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    songId: String(song._id),
    title: song.title || 'Untitled Track',
    artistName: song.artistName || 'Unknown Artist',
    genre: String(song.genre || (song.isLocal ? 'device' : 'other')).toLowerCase(),
    album: song.album || '',
    coverImage: song.coverImage || '',
    duration: Number(song.duration || 180),
    playedAt: new Date().toISOString(),
    source: song.isLocal ? 'device' : fromObjectUrl ? 'offline-cache' : 'stream',
    song: {
      _id: song._id,
      title: song.title || 'Untitled Track',
      artistName: song.artistName || 'Unknown Artist',
      genre: song.genre || 'other',
      album: song.album || '',
      coverImage: song.coverImage || '',
      isLocal: Boolean(song.isLocal),
      duration: Number(song.duration || 180)
    }
  };

  const existing = getLocalListeningHistory(user);
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
  saveLocalListeningHistory(user, next);
  notifyHistoryUpdated();

  // Sync cached/offline-resolved plays to server when online with a real JWT
  if (fromObjectUrl && apiClient && typeof navigator !== 'undefined' && navigator.onLine) {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (token && !token.startsWith('offline.')) {
      apiClient
        .post(
          '/api/music/songs/history/record',
          {
            songId: song._id,
            title: entry.title,
            artistName: entry.artistName,
            genre: entry.genre,
            duration: entry.duration
          },
          { _skipOfflineFallback: true }
        )
        .catch(() => {});
    }
  }

  return entry;
}

export function computeListeningStats(entries = []) {
  const sorted = entries
    .slice()
    .sort((a, b) => new Date(b.playedAt || 0) - new Date(a.playedAt || 0));

  const genreCounts = new Map();
  const trackCounts = new Map();
  const artistCounts = new Map();
  let totalListeningSeconds = 0;

  for (const item of sorted) {
    const songId = String(item.songId || item.song?._id || '');
    const title = item.title || item.song?.title || 'Untitled Track';
    const artistName = item.artistName || item.song?.artistName || 'Unknown Artist';
    const genre = String(item.genre || item.song?.genre || 'other').toLowerCase();
    const coverImage = item.coverImage || item.song?.coverImage || '';
    const album = item.album || item.song?.album || '';
    const duration = Number(item.duration || item.song?.duration || 180);
    const playedAt = item.playedAt || item.createdAt || new Date().toISOString();

    totalListeningSeconds += duration;
    genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
    artistCounts.set(artistName, (artistCounts.get(artistName) || 0) + 1);

    if (songId) {
      const prev = trackCounts.get(songId) || {
        _id: songId,
        title,
        artistName,
        genre,
        coverImage,
        album,
        isLocal: Boolean(item.song?.isLocal || String(songId).startsWith('local_')),
        playCount: 0,
        lastPlayedAt: playedAt
      };
      prev.playCount += 1;
      if (new Date(playedAt) > new Date(prev.lastPlayedAt)) {
        prev.lastPlayedAt = playedAt;
      }
      trackCounts.set(songId, prev);
    }
  }

  const totalPlays = sorted.length;
  const favoriteGenres = Array.from(genreCounts.entries())
    .map(([genre, plays]) => ({
      genre,
      plays,
      percentage: totalPlays > 0 ? Math.round((plays / totalPlays) * 100) : 0
    }))
    .sort((a, b) => b.plays - a.plays);

  const topTracks = Array.from(trackCounts.values())
    .sort((a, b) => (b.playCount - a.playCount) || (new Date(b.lastPlayedAt) - new Date(a.lastPlayedAt)))
    .slice(0, 10);

  const topArtists = Array.from(artistCounts.entries())
    .map(([artistName, plays]) => ({ artistName, plays }))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 6);

  return {
    totalPlays,
    uniqueTracks: trackCounts.size,
    totalListeningSeconds,
    favoriteGenres,
    topTracks,
    topArtists,
    history: sorted.slice(0, 50)
  };
}

export function mergeListeningEntries(localEntries = [], serverHistory = []) {
  const deletedSet = getDeletedSongIdSet();
  const combined = (localEntries || []).filter((item) => {
    const sid = String(item?.songId || item?.song?._id || '');
    return !sid || !deletedSet.has(sid);
  });
  const existingTimestamps = combined.map((item) => ({
    songId: String(item.songId || ''),
    ts: new Date(item.playedAt || 0).getTime()
  }));

  for (const srv of serverHistory) {
    const songId = String(srv.songId || srv.song?._id || '');
    if (songId && deletedSet.has(songId)) continue;
    const ts = new Date(srv.playedAt || srv.createdAt || 0).getTime();
    // Dedupe events for the same song within 20 seconds so online play isn't counted twice
    const isDuplicate = existingTimestamps.some(
      (e) => e.songId === songId && Math.abs(e.ts - ts) < 20000
    );
    if (!isDuplicate) {
      combined.push({
        _id: srv._id || `srv_${songId}_${ts}`,
        songId,
        title: srv.title || srv.song?.title || 'Untitled Track',
        artistName: srv.artistName || srv.song?.artistName || 'Unknown Artist',
        genre: String(srv.genre || srv.song?.genre || 'other').toLowerCase(),
        album: srv.album || srv.song?.album || '',
        coverImage: srv.coverImage || srv.song?.coverImage || '',
        duration: Number(srv.duration || srv.song?.duration || 180),
        playedAt: srv.playedAt || srv.createdAt || new Date().toISOString(),
        source: 'server',
        song: srv.song || {
          _id: songId,
          title: srv.title,
          artistName: srv.artistName,
          genre: srv.genre,
          coverImage: srv.coverImage
        }
      });
    }
  }

  return computeListeningStats(combined);
}

export async function clearListeningHistory(user, apiClient = null) {
  saveLocalListeningHistory(user, []);
  if (apiClient && typeof navigator !== 'undefined' && navigator.onLine) {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (token && !token.startsWith('offline.')) {
      await apiClient.delete('/api/music/songs/history/me', { _skipOfflineFallback: true }).catch(() => {});
    }
  }
  notifyHistoryUpdated();
}

export function purgeDeletedSongsFromListeningHistory(songIds = []) {
  const targetSet = new Set([
    ...getDeletedSongIdSet(),
    ...(Array.isArray(songIds) ? songIds : [songIds]).map((id) => String(id || '').trim()).filter(Boolean)
  ]);
  if (targetSet.size === 0) return;
  try {
    let changed = false;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(HISTORY_KEY_PREFIX)) continue;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || '[]');
        if (!Array.isArray(parsed)) continue;
        const next = parsed.filter((item) => {
          const sid = String(item?.songId || item?.song?._id || '');
          return !sid || !targetSet.has(sid);
        });
        if (next.length !== parsed.length) {
          localStorage.setItem(key, JSON.stringify(next));
          changed = true;
        }
      } catch {}
    }
    if (changed) notifyHistoryUpdated();
  } catch {}
}
