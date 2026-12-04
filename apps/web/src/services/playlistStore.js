const PLAYLISTS_KEY = 'smartplay_playlists_v1';

function genPlaylistId() {
  return `pl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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

function savePlaylists(list) {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

export function createPlaylist({ name, description = '', songs = [] }) {
  const trimmed = (name || '').trim();
  if (!trimmed) throw new Error('Playlist name is required');

  const now = new Date().toISOString();
  const playlist = {
    id: genPlaylistId(),
    name: trimmed,
    description: (description || '').trim(),
    songs: Array.isArray(songs) ? songs : [],
    createdAt: now,
    updatedAt: now
  };

  const next = [playlist, ...getPlaylists()];
  savePlaylists(next);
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
      songs: Array.isArray(updates.songs) ? updates.songs : pl.songs,
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next);
  return updatedItem;
}

export function deletePlaylist(id) {
  const next = getPlaylists().filter((pl) => pl.id !== id);
  savePlaylists(next);
  return next;
}

export function addSongToPlaylist(playlistId, song) {
  if (!song?._id) return null;
  const list = getPlaylists();
  let updatedItem = null;
  const next = list.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const exists = (pl.songs || []).some((s) => s._id === song._id);
    if (exists) {
      updatedItem = pl;
      return pl;
    }
    updatedItem = {
      ...pl,
      songs: [...(pl.songs || []), song],
      updatedAt: new Date().toISOString()
    };
    return updatedItem;
  });
  savePlaylists(next);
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
  savePlaylists(next);
  return updatedItem;
}
