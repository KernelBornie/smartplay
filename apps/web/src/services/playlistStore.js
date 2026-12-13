import api from './api';
import { enqueueSyncAction } from './offlineEngine';

const PLAYLISTS_KEY = 'smartplay_playlists_v1';

function genPlaylistId() {
  return `pl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function notifyPlaylistsUpdated(detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smartplay:playlists-updated', { detail }));
  }
}

function hasOnlineAuth() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  return Boolean(token && !token.startsWith('offline.'));
}

function normalizePlaylistSong(song) {
  if (!song?._id) return null;
  return {
    _id: String(song._id),
    title: song.title || 'Untitled Track',
    artistName: song.artistName || 'Unknown Artist',
    genre: song.genre || (song.isLocal ? 'device' : 'other'),
    album: song.album || '',
    coverImage: song.coverImage || '',
    isLocal: Boolean(song.isLocal || String(song._id).startsWith('local_')),
    duration: Number(song.duration || 0)
  };
}

function syncUpsertPlaylistRemote(playlist) {
  if (!playlist) return;
  const payload = {
    id: playlist.id,
    name: playlist.name,
    description: playlist.description || '',
    songs: playlist.songs || []
  };
  if (!hasOnlineAuth()) {
    enqueueSyncAction({ type: 'SYNC_PLAYLIST_UPSERT', payload });
    return;
  }
  api
    .post('/api/music/songs/playlists', payload, { _skipOfflineFallback: true })
    .catch(() => {
      enqueueSyncAction({ type: 'SYNC_PLAYLIST_UPSERT', payload });
    });
}

function syncDeletePlaylistRemote(id) {
  if (!id) return;
  if (!hasOnlineAuth()) {
    enqueueSyncAction({ type: 'SYNC_PLAYLIST_DELETE', payload: { id } });
    return;
  }
  api
    .delete(`/api/music/songs/playlists/${encodeURIComponent(id)}`, { _skipOfflineFallback: true })
    .catch(() => {
      enqueueSyncAction({ type: 'SYNC_PLAYLIST_DELETE', payload: { id } });
    });
}

export function getPlaylists() {
  try {
    const raw = localStorage.getItem(PLAYLISTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function savePlaylists(list, detail = {}) {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(list));
  } catch {}
  notifyPlaylistsUpdated(detail);
  return list;
}

export async function syncPlaylistsFromServer() {
  if (!hasOnlineAuth()) return getPlaylists();
  try {
    const res = await api.get('/api/music/songs/playlists', { _skipOfflineFallback: true });
    const remote = Array.isArray(res.data?.data) ? res.data.data : [];
    const local = getPlaylists();

    // Merge remote & local by playlist id keeping the newer updatedAt timestamp
    const mergedMap = new Map();
    for (const pl of remote) {
      if (pl?.id) mergedMap.set(pl.id, pl);
    }
    for (const pl of local) {
      if (!pl?.id) continue;
      const existing = mergedMap.get(pl.id);
      if (!existing) {
        mergedMap.set(pl.id, pl);
        syncUpsertPlaylistRemote(pl);
      } else {
        const localTime = new Date(pl.updatedAt || pl.createdAt || 0).getTime();
        const remoteTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        if (localTime > remoteTime) {
          mergedMap.set(pl.id, pl);
          syncUpsertPlaylistRemote(pl);
        }
      }
    }

    const merged = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)
    );
    savePlaylists(merged, { source: 'sync' });
    return merged;
  } catch {
    return getPlaylists();
  }
}

export function createPlaylist({ name, description = '', songs = [] }) {
  const trimmed = (name || '').trim();
  if (!trimmed) throw new Error('Playlist name is required');

  const now = new Date().toISOString();
  const deduped = [];
  const seen = new Set();
  for (const s of Array.isArray(songs) ? songs : []) {
    const norm = normalizePlaylistSong(s);
    if (norm && !seen.has(norm._id)) {
      seen.add(norm._id);
      deduped.push(norm);
    }
  }

  const playlist = {
    id: genPlaylistId(),
    name: trimmed,
    description: (description || '').trim(),
    songs: deduped,
    createdAt: now,
    updatedAt: now
  };

  const next = [playlist, ...getPlaylists()];
  savePlaylists(next, { action: 'create', playlistId: playlist.id });
  syncUpsertPlaylistRemote(playlist);
  return playlist;
}

export function updatePlaylist(id, updates) {
  const list = getPlaylists();
  let updatedItem = null;
  const next = list.map((pl) => {
    if (pl.id !== id) return pl;
    updatedItem = {
      ...pl,
      name: updates.name !== undefined ? updates.name.trim() || pl.name : pl.name,
      description: updates.description !== undefined ? updates.description.trim() : pl.description,
      songs: Array.isArray(updates.songs)
        ? updates.songs.map(normalizePlaylistSong).filter(Boolean)
        : pl.songs,
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next, { action: 'update', playlistId: id });
  if (updatedItem) syncUpsertPlaylistRemote(updatedItem);
  return updatedItem;
}

export function duplicatePlaylist(id) {
  const source = getPlaylists().find((pl) => pl.id === id);
  if (!source) return null;
  return createPlaylist({
    name: `${source.name} (Copy)`,
    description: source.description || '',
    songs: source.songs || []
  });
}

export function deletePlaylist(id) {
  const next = getPlaylists().filter((pl) => pl.id !== id);
  savePlaylists(next, { action: 'delete', playlistId: id });
  syncDeletePlaylistRemote(id);
  return next;
}

export function addSongToPlaylist(playlistId, song) {
  const norm = normalizePlaylistSong(song);
  if (!norm) return null;
  const list = getPlaylists();
  let updatedItem = null;
  const next = list.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const exists = (pl.songs || []).some((s) => s._id === norm._id);
    if (exists) {
      updatedItem = pl;
      return pl;
    }
    updatedItem = {
      ...pl,
      songs: [...(pl.songs || []), norm],
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next, { action: 'add-song', playlistId, songId: norm._id });
  if (updatedItem) syncUpsertPlaylistRemote(updatedItem);
  return updatedItem;
}

export function addSongsToPlaylist(playlistId, songs = []) {
  if (!Array.isArray(songs) || songs.length === 0) return null;
  const list = getPlaylists();
  let updatedItem = null;
  const next = list.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const existingIds = new Set((pl.songs || []).map((s) => s._id));
    const additions = [];
    for (const s of songs) {
      const norm = normalizePlaylistSong(s);
      if (norm && !existingIds.has(norm._id)) {
        existingIds.add(norm._id);
        additions.push(norm);
      }
    }
    if (additions.length === 0) {
      updatedItem = pl;
      return pl;
    }
    updatedItem = {
      ...pl,
      songs: [...(pl.songs || []), ...additions],
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next, { action: 'add-songs', playlistId });
  if (updatedItem) syncUpsertPlaylistRemote(updatedItem);
  return updatedItem;
}

export function removeSongFromPlaylist(playlistId, songId) {
  const list = getPlaylists();
  let updatedItem = null;
  const next = list.map((pl) => {
    if (pl.id !== playlistId) return pl;
    updatedItem = {
      ...pl,
      songs: (pl.songs || []).filter((s) => s._id !== songId),
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next, { action: 'remove-song', playlistId, songId });
  if (updatedItem) syncUpsertPlaylistRemote(updatedItem);
  return updatedItem;
}

export function reorderPlaylistSongs(playlistId, fromIndex, toIndex) {
  const list = getPlaylists();
  let updatedItem = null;
  const next = list.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const songs = [...(pl.songs || [])];
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= songs.length || toIndex >= songs.length) {
      updatedItem = pl;
      return pl;
    }
    const [moved] = songs.splice(fromIndex, 1);
    songs.splice(toIndex, 0, moved);
    updatedItem = {
      ...pl,
      songs,
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next, { action: 'reorder', playlistId });
  if (updatedItem) syncUpsertPlaylistRemote(updatedItem);
  return updatedItem;
}
