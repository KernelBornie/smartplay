import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import {
  getCachedCatalog,
  getLocalSongs,
  saveCatalogCache,
  getOfflineSongIds,
  getAllOfflineAudioRecords,
  syncAllSongsOffline,
  filterOutDeletedSongs
} from '../services/offlineStore';
import { getLocalListeningHistory } from '../services/listeningHistory';
import { isOfflineSessionToken } from '../services/offlineEngine';
import {
  getPlaylists,
  syncPlaylistsFromServer,
  createPlaylist,
  updatePlaylist,
  duplicatePlaylist,
  deletePlaylist,
  addSongToPlaylist,
  addSongsToPlaylist,
  removeSongFromPlaylist,
  reorderPlaylistSongs
} from '../services/playlistStore';
import { decodeSharedPlaylistParam } from '../services/shareService';
import SearchBar from '../components/SearchBar';
import ShareModal from '../components/ShareModal';
import { resolveAssetUrl } from '../config';

function formatPlaylistDuration(songs = []) {
  const totalSec = songs.reduce((sum, s) => sum + (Number(s?.duration) || 180), 0);
  const mins = Math.round(totalSec / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }
  return `${mins} min`;
}

export default function Playlists() {
  const { user } = useAuth();
  const { currentTrack, isPlaying, playTrack } = usePlayer();
  const [searchParams, setSearchParams] = useSearchParams();

  const [playlists, setPlaylists] = useState(() => getPlaylists());
  const [onlineSongs, setOnlineSongs] = useState(() => getCachedCatalog());
  const [localSongs, setLocalSongs] = useState(() => getLocalSongs());
  const [downloadedIds, setDownloadedIds] = useState(() => new Set());
  const [downloadedRecords, setDownloadedRecords] = useState([]);
  const [recentStreamedSongs, setRecentStreamedSongs] = useState([]);

  const [playlistFilter, setPlaylistFilter] = useState('');
  const [selectedId, setSelectedId] = useState(() => getPlaylists()[0]?.id || null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [starterSource, setStarterSource] = useState('empty'); // 'empty' | 'downloaded' | 'streamed'
  const [formError, setFormError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [cachingPlaylist, setCachingPlaylist] = useState(false);
  const [notice, setNotice] = useState('');
  const [shareTarget, setShareTarget] = useState(null);
  const [sharedPreviewPlaylist, setSharedPreviewPlaylist] = useState(null);

  const [addSearch, setAddSearch] = useState('');
  const [addSourceFilter, setAddSourceFilter] = useState('all'); // 'all' | 'downloaded' | 'streamed' | 'online' | 'local'

  const loadSources = useCallback(async () => {
    setLocalSongs(getLocalSongs());
    const [ids, records] = await Promise.all([
      getOfflineSongIds(),
      getAllOfflineAudioRecords()
    ]);
    setDownloadedIds(ids);
    setDownloadedRecords(records);

    // Build unique list of recently streamed tracks from local history + server history
    const localHist = getLocalListeningHistory(user);
    let serverHist = [];
    if (user && !isOfflineSessionToken() && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        const res = await api.get('/api/music/songs/history/me', { _skipOfflineFallback: true });
        if (Array.isArray(res.data?.data?.history)) {
          serverHist = res.data.data.history;
        }
      } catch {}
    }

    const streamedMap = new Map();
    for (const item of [...localHist, ...serverHist]) {
      const id = String(item.songId || item.song?._id || '');
      if (!id || streamedMap.has(id)) continue;
      streamedMap.set(id, {
        ...(item.song || {}),
        _id: id,
        title: item.title || item.song?.title || 'Untitled Track',
        artistName: item.artistName || item.song?.artistName || 'Unknown Artist',
        genre: item.genre || item.song?.genre || 'other',
        album: item.album || item.song?.album || '',
        coverImage: item.coverImage || item.song?.coverImage || '',
        duration: Number(item.duration || item.song?.duration || 0),
        isLocal: Boolean(item.song?.isLocal || id.startsWith('local_'))
      });
    }
    setRecentStreamedSongs(Array.from(streamedMap.values()));
  }, [user]);

  useEffect(() => {
    loadSources();
    syncPlaylistsFromServer().then((synced) => {
      setPlaylists(synced);
    });

    api.get('/api/music/songs?limit=100')
      .then((res) => {
        const list = Array.isArray(res.data?.data) ? filterOutDeletedSongs(res.data.data) : [];
        if (!res.data?._offlineFallback || list.length > 0) {
          setOnlineSongs(list);
          if (!res.data?._offlineFallback) {
            saveCatalogCache(list);
          }
        }
      })
      .catch(() => {});

    const onPlaylistsChanged = () => setPlaylists(getPlaylists());
    const onOfflineChanged = () => loadSources();
    const onHistoryChanged = () => loadSources();
    const onSongsDeleted = (e) => {
      const deletedSet = new Set((Array.isArray(e?.detail?.ids) ? e.detail.ids : []).map(String));
      if (deletedSet.size > 0) {
        setOnlineSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
        setLocalSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
        setRecentStreamedSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || s.songId || ''))));
      }
      setPlaylists(getPlaylists());
      loadSources();
    };

    window.addEventListener('smartplay:playlists-updated', onPlaylistsChanged);
    window.addEventListener('smartplay:offline-cache-updated', onOfflineChanged);
    window.addEventListener('smartplay:listening-history-updated', onHistoryChanged);
    window.addEventListener('smartplay:songs-deleted', onSongsDeleted);

    return () => {
      window.removeEventListener('smartplay:playlists-updated', onPlaylistsChanged);
      window.removeEventListener('smartplay:offline-cache-updated', onOfflineChanged);
      window.removeEventListener('smartplay:listening-history-updated', onHistoryChanged);
      window.removeEventListener('smartplay:songs-deleted', onSongsDeleted);
    };
  }, [loadSources]);

  const sharedParamId = searchParams.get('shared');
  const sharedParamData = searchParams.get('shareData');

  useEffect(() => {
    let cancelled = false;
    if (!sharedParamId && !sharedParamData) {
      setSharedPreviewPlaylist(null);
      return undefined;
    }

    (async () => {
      let resolved = null;
      if (sharedParamId && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          const res = await api.get(`/api/music/songs/playlists/shared/${encodeURIComponent(sharedParamId)}`, {
            _skipOfflineFallback: true
          });
          if (res.data?.data?.name) {
            resolved = res.data.data;
          }
        } catch {}
      }
      if (!resolved && sharedParamData) {
        resolved = decodeSharedPlaylistParam(sharedParamData);
      }
      if (!cancelled) {
        setSharedPreviewPlaylist(resolved);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sharedParamId, sharedParamData]);

  const selectedPlaylist = useMemo(
    () => playlists.find((pl) => pl.id === selectedId) || null,
    [playlists, selectedId]
  );

  const visiblePlaylists = useMemo(() => {
    const q = playlistFilter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (pl) =>
        (pl.name || '').toLowerCase().includes(q) ||
        (pl.description || '').toLowerCase().includes(q) ||
        (pl.songs || []).some((s) => (s.title || '').toLowerCase().includes(q))
    );
  }, [playlists, playlistFilter]);

  const combinedCatalog = useMemo(() => {
    const map = new Map();
    [...localSongs, ...downloadedRecords, ...recentStreamedSongs, ...onlineSongs].forEach((s) => {
      const id = s?._id || s?.id;
      if (!id) return;
      const existing = map.get(id) || {};
      map.set(id, { ...existing, ...s, _id: id });
    });
    return Array.from(map.values());
  }, [localSongs, downloadedRecords, recentStreamedSongs, onlineSongs]);

  const downloadedCatalogSongs = useMemo(
    () => combinedCatalog.filter((s) => downloadedIds.has(s._id)),
    [combinedCatalog, downloadedIds]
  );

  const recentStreamedIds = useMemo(
    () => new Set(recentStreamedSongs.map((s) => s._id)),
    [recentStreamedSongs]
  );

  const filteredCatalogToAdd = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return combinedCatalog.filter((song) => {
      if (addSourceFilter === 'downloaded' && !downloadedIds.has(song._id)) return false;
      if (addSourceFilter === 'streamed' && !recentStreamedIds.has(song._id)) return false;
      if (addSourceFilter === 'local' && !song.isLocal) return false;
      if (addSourceFilter === 'online' && song.isLocal) return false;
      if (!q) return true;
      return (
        (song.title || '').toLowerCase().includes(q) ||
        (song.artistName || '').toLowerCase().includes(q) ||
        (song.genre || '').toLowerCase().includes(q)
      );
    });
  }, [combinedCatalog, addSearch, addSourceFilter, downloadedIds, recentStreamedIds]);

  const sourceTabs = useMemo(
    () => [
      { id: 'all', label: `All (${combinedCatalog.length})` },
      { id: 'downloaded', label: `📥 Downloaded (${downloadedCatalogSongs.length})` },
      { id: 'streamed', label: `🎧 Streamed (${recentStreamedSongs.length})` },
      { id: 'online', label: '🌐 Catalog' },
      { id: 'local', label: '📱 Device' }
    ],
    [combinedCatalog.length, downloadedCatalogSongs.length, recentStreamedSongs.length]
  );

  const refreshPlaylists = (nextSelectId) => {
    const latest = getPlaylists();
    setPlaylists(latest);
    if (nextSelectId !== undefined) {
      setSelectedId(nextSelectId);
    } else if (selectedId && !latest.some((p) => p.id === selectedId)) {
      setSelectedId(latest[0]?.id || null);
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    setFormError('');
    try {
      let starterSongs = [];
      if (starterSource === 'downloaded') {
        starterSongs = downloadedCatalogSongs;
      } else if (starterSource === 'streamed') {
        starterSongs = recentStreamedSongs;
      }
      const created = createPlaylist({
        name: newName,
        description: newDescription,
        songs: starterSongs
      });
      setNewName('');
      setNewDescription('');
      setStarterSource('empty');
      setShowCreateForm(false);
      setIsEditing(false);
      refreshPlaylists(created.id);
      setNotice(`Created playlist "${created.name}" (${created.songs.length} tracks).`);
    } catch (err) {
      setFormError(err.message || 'Playlist name is required');
    }
  };

  const startEditing = () => {
    if (!selectedPlaylist) return;
    setEditName(selectedPlaylist.name);
    setEditDescription(selectedPlaylist.description || '');
    setIsEditing(true);
  };

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!selectedPlaylist) return;
    if (!editName.trim()) return;
    updatePlaylist(selectedPlaylist.id, {
      name: editName,
      description: editDescription
    });
    setIsEditing(false);
    refreshPlaylists();
    setNotice('Playlist details updated.');
  };

  const handleDuplicate = (pl) => {
    const copy = duplicatePlaylist(pl.id);
    if (copy) {
      refreshPlaylists(copy.id);
      setNotice(`Duplicated "${pl.name}" as "${copy.name}".`);
    }
  };

  const handleDelete = (id) => {
    deletePlaylist(id);
    setConfirmDeleteId(null);
    setIsEditing(false);
    refreshPlaylists();
  };

  const handleAddSong = (song) => {
    if (!selectedPlaylist) return;
    addSongToPlaylist(selectedPlaylist.id, song);
    refreshPlaylists();
  };

  const handleAddAllFiltered = () => {
    if (!selectedPlaylist || filteredCatalogToAdd.length === 0) return;
    addSongsToPlaylist(selectedPlaylist.id, filteredCatalogToAdd);
    refreshPlaylists();
    setNotice(`Added matching tracks into "${selectedPlaylist.name}".`);
  };

  const handleRemoveSong = (songId) => {
    if (!selectedPlaylist) return;
    removeSongFromPlaylist(selectedPlaylist.id, songId);
    refreshPlaylists();
  };

  const handleMoveSong = (index, direction) => {
    if (!selectedPlaylist) return;
    const target = index + direction;
    reorderPlaylistSongs(selectedPlaylist.id, index, target);
    refreshPlaylists();
  };

  const handlePlayPlaylist = (playlist, startIndex = 0) => {
    const list = playlist?.songs || [];
    if (list.length === 0) return;
    playTrack(list[startIndex] || list[0], list);
  };

  const handleShufflePlayPlaylist = (playlist) => {
    const list = [...(playlist?.songs || [])];
    if (list.length === 0) return;
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    playTrack(list[0], list);
  };

  const handleCachePlaylistOffline = async (playlist) => {
    const targets = (playlist?.songs || []).filter((s) => !s.isLocal && !downloadedIds.has(s._id));
    if (targets.length === 0) {
      setNotice('Every track in this playlist is already saved in IndexedDB.');
      return;
    }
    setCachingPlaylist(true);
    try {
      const res = await syncAllSongsOffline(targets);
      await loadSources();
      setNotice(`Cached ${res.cachedCount} track${res.cachedCount === 1 ? '' : 's'} from "${playlist.name}" for offline playback.`);
    } catch (err) {
      setNotice(err?.message || 'Could not cache all tracks offline.');
    } finally {
      setCachingPlaylist(false);
    }
  };

  const clearSharedQuery = () => {
    setSharedPreviewPlaylist(null);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('shared');
    nextParams.delete('shareData');
    setSearchParams(nextParams, { replace: true });
  };

  const handleImportSharedPlaylist = () => {
    if (!sharedPreviewPlaylist) return;
    const created = createPlaylist({
      name: sharedPreviewPlaylist.name,
      description: sharedPreviewPlaylist.description,
      songs: sharedPreviewPlaylist.songs || []
    });
    refreshPlaylists(created.id);
    setNotice(`Saved shared playlist "${created.name}" (${created.songs.length} tracks) to your library.`);
    clearSharedQuery();
  };

  return (
    <div style={{ color: '#fff', maxWidth: '1120px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h2 style={{ fontSize: '28px', marginBottom: '4px' }}>Custom Playlists</h2>
          <p style={{ color: '#888' }}>
            Organize your downloaded IndexedDB tracks, recently streamed hits, and local audio into custom playlists
          </p>
        </div>
        <button
          onClick={() => {
            setShowCreateForm((v) => !v);
            setFormError('');
          }}
          style={{
            padding: '10px 18px',
            background: '#1db954',
            color: '#000',
            border: 'none',
            borderRadius: '20px',
            fontWeight: 'bold',
            fontSize: '14px',
            cursor: 'pointer'
          }}
        >
          {showCreateForm ? '✕ Cancel' : '+ New Playlist'}
        </button>
      </div>

      {notice && (
        <div style={{
          background: '#1db95418',
          border: '1px solid #1db95444',
          color: '#1db954',
          padding: '10px 14px',
          borderRadius: '10px',
          marginBottom: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '13px'
        }}>
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} style={{ background: 'none', border: 'none', color: '#1db954', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {sharedPreviewPlaylist && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(29, 185, 84, 0.14), rgba(18, 18, 22, 0.96))',
          border: '1px solid #1db95466',
          borderRadius: '14px',
          padding: '18px 20px',
          marginBottom: '20px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <span style={{
                display: 'inline-block',
                fontSize: '10px',
                fontWeight: '800',
                letterSpacing: '0.5px',
                color: '#1db954',
                background: 'rgba(29,185,84,0.16)',
                border: '1px solid #1db95455',
                borderRadius: '10px',
                padding: '2px 8px',
                marginBottom: '6px'
              }}>
                📩 SHARED PLAYLIST
              </span>
              <h3 style={{ margin: 0, fontSize: '20px' }}>{sharedPreviewPlaylist.name}</h3>
              {sharedPreviewPlaylist.description && (
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#bbb' }}>{sharedPreviewPlaylist.description}</p>
              )}
              <div style={{ fontSize: '12px', color: '#1db954', marginTop: '4px' }}>
                {(sharedPreviewPlaylist.songs || []).length} tracks · {formatPlaylistDuration(sharedPreviewPlaylist.songs || [])}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {(sharedPreviewPlaylist.songs || []).length > 0 && (
                <button
                  type="button"
                  onClick={() => handlePlayPlaylist(sharedPreviewPlaylist, 0)}
                  style={{ padding: '8px 14px', background: '#1db954', color: '#000', border: 'none', borderRadius: '18px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
                >
                  ▶ Play All
                </button>
              )}
              <button
                type="button"
                onClick={handleImportSharedPlaylist}
                style={{ padding: '8px 14px', background: '#222', color: '#fff', border: '1px solid #1db954', borderRadius: '18px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                ＋ Save to My Playlists
              </button>
              <button
                type="button"
                onClick={clearSharedQuery}
                style={{ padding: '8px 12px', background: 'transparent', color: '#aaa', border: '1px solid #333', borderRadius: '18px', fontSize: '12px', cursor: 'pointer' }}
              >
                Dismiss
              </button>
            </div>
          </div>

          {(sharedPreviewPlaylist.songs || []).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
              {(sharedPreviewPlaylist.songs || []).slice(0, 8).map((s, idx) => (
                <button
                  key={`${s._id}_${idx}`}
                  type="button"
                  onClick={() => handlePlayPlaylist(sharedPreviewPlaylist, idx)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '8px',
                    background: '#161616',
                    border: '1px solid #2c2c2c',
                    color: '#ddd',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  ▶ {s.title} — <span style={{ color: '#888' }}>{s.artistName || 'Artist'}</span>
                </button>
              ))}
              {(sharedPreviewPlaylist.songs || []).length > 8 && (
                <span style={{ alignSelf: 'center', fontSize: '12px', color: '#888' }}>
                  +{(sharedPreviewPlaylist.songs || []).length - 8} more
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          style={{
            background: '#141414',
            border: '1px solid #2a2a2a',
            borderRadius: '14px',
            padding: '20px',
            marginBottom: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}
        >
          <h3 style={{ margin: 0 }}>Create New Playlist</h3>
          {formError && <div style={{ color: '#e74c3c', fontSize: '13px' }}>{formError}</div>}
          <input
            type="text"
            placeholder="Playlist Name *"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
            style={{ padding: '10px 14px', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
          />
          <input
            type="text"
            placeholder="Description (optional)"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            style={{ padding: '10px 14px', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
          />
          <div>
            <div style={{ fontSize: '12px', color: '#999', marginBottom: '6px' }}>Quick Start With:</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                { id: 'empty', label: 'Empty Playlist' },
                { id: 'downloaded', label: `📥 All Downloaded (${downloadedCatalogSongs.length})` },
                { id: 'streamed', label: `🎧 Recently Streamed (${recentStreamedSongs.length})` }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStarterSource(opt.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '16px',
                    border: starterSource === opt.id ? '1px solid #1db954' : '1px solid #333',
                    background: starterSource === opt.id ? '#1db95422' : '#1b1b1b',
                    color: starterSource === opt.id ? '#1db954' : '#ccc',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button
              type="submit"
              style={{
                padding: '10px 20px',
                background: '#1db954',
                color: '#000',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              Create Playlist
            </button>
          </div>
        </form>
      )}

      {playlists.length === 0 ? (
        <div style={{ background: '#111', borderRadius: '14px', padding: '48px 24px', textAlign: 'center', border: '1px solid #222' }}>
          <div style={{ fontSize: '40px', marginBottom: '12px' }}>🎶</div>
          <h3 style={{ marginBottom: '8px' }}>No Custom Playlists Yet</h3>
          <p style={{ color: '#888', marginBottom: '18px' }}>
            Create a playlist to mix your downloaded IndexedDB songs, streamed favorites, and local device files.
          </p>
          <button
            onClick={() => setShowCreateForm(true)}
            style={{
              padding: '12px 24px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '24px',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
          >
            + Create Your First Playlist
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px', alignItems: 'start' }}>
          {/* Playlist Sidebar List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {playlists.length > 2 && (
              <input
                type="search"
                value={playlistFilter}
                onChange={(e) => setPlaylistFilter(e.target.value)}
                placeholder="Filter playlists..."
                style={{ padding: '9px 12px', fontSize: '13px', background: '#151515', border: '1px solid #2a2a2a', borderRadius: '10px' }}
              />
            )}

            {visiblePlaylists.map((pl) => {
              const active = pl.id === selectedPlaylist?.id;
              const plSongs = pl.songs || [];
              const downloadedCount = plSongs.filter((s) => downloadedIds.has(s._id)).length;
              return (
                <div
                  key={pl.id}
                  onClick={() => {
                    setSelectedId(pl.id);
                    setIsEditing(false);
                    setConfirmDeleteId(null);
                  }}
                  style={{
                    background: active ? '#1db95420' : '#121212',
                    border: active ? '1px solid #1db954' : '1px solid #222',
                    borderRadius: '12px',
                    padding: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px'
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 'bold', fontSize: '16px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {pl.name}
                    </div>
                    <div style={{ color: '#888', fontSize: '12px', marginTop: '3px' }}>
                      {plSongs.length} {plSongs.length === 1 ? 'song' : 'songs'}
                      {downloadedCount > 0 ? ` · ${downloadedCount} offline` : ''}
                      {plSongs.length > 0 ? ` · ${formatPlaylistDuration(plSongs)}` : ''}
                    </div>
                    {pl.description && (
                      <div style={{ color: '#666', fontSize: '11px', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {pl.description}
                      </div>
                    )}
                  </div>
                  {plSongs.length > 0 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayPlaylist(pl, 0);
                      }}
                      title="Play playlist"
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        border: 'none',
                        background: '#1db954',
                        color: '#000',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        flexShrink: 0
                      }}
                    >
                      ▶
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected Playlist Details & Track Organizer */}
          {selectedPlaylist && (
            <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '20px', minWidth: 0 }}>
              {isEditing ? (
                <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Playlist Name *"
                    required
                    style={{ padding: '10px 12px', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                  />
                  <input
                    type="text"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Description (optional)"
                    style={{ padding: '10px 12px', background: '#1e1e1e', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                  />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="submit" style={{ padding: '8px 16px', background: '#1db954', color: '#000', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>
                      Save Changes
                    </button>
                    <button type="button" onClick={() => setIsEditing(false)} style={{ padding: '8px 16px', background: '#252525', color: '#fff', border: '1px solid #333', borderRadius: '8px', cursor: 'pointer' }}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '22px' }}>{selectedPlaylist.name}</h3>
                    {selectedPlaylist.description && (
                      <p style={{ color: '#999', fontSize: '13px', margin: '4px 0 0' }}>{selectedPlaylist.description}</p>
                    )}
                    <div style={{ color: '#1db954', fontSize: '12px', marginTop: '6px' }}>
                      {(selectedPlaylist.songs || []).length} songs · {formatPlaylistDuration(selectedPlaylist.songs || [])}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {(selectedPlaylist.songs || []).length > 0 && (
                      <>
                        <button
                          onClick={() => handlePlayPlaylist(selectedPlaylist, 0)}
                          style={{ padding: '8px 14px', background: '#1db954', color: '#000', border: 'none', borderRadius: '18px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
                        >
                          ▶ Play All
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShufflePlayPlaylist(selectedPlaylist)}
                          style={{ padding: '8px 12px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                        >
                          🔀 Shuffle
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCachePlaylistOffline(selectedPlaylist)}
                          disabled={cachingPlaylist}
                          style={{ padding: '8px 12px', background: '#16281c', color: '#1db954', border: '1px solid #1db95455', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                        >
                          {cachingPlaylist ? 'Caching...' : '📥 Save Offline'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setShareTarget(selectedPlaylist)}
                      style={{ padding: '8px 12px', background: '#222', color: '#1db954', border: '1px solid #1db95455', borderRadius: '8px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
                    >
                      🔗 Share
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(selectedPlaylist)}
                      style={{ padding: '8px 12px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                    >
                      📋 Duplicate
                    </button>
                    <button
                      onClick={startEditing}
                      style={{ padding: '8px 12px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                    >
                      ✏️ Edit
                    </button>
                    {confirmDeleteId === selectedPlaylist.id ? (
                      <>
                        <button
                          onClick={() => handleDelete(selectedPlaylist.id)}
                          style={{ padding: '8px 12px', background: '#e74c3c', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          Confirm Delete
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          style={{ padding: '8px 10px', background: '#222', color: '#ccc', border: '1px solid #333', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(selectedPlaylist.id)}
                        style={{ padding: '8px 12px', background: '#2a1818', color: '#e74c3c', border: '1px solid #e74c3c44', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
                      >
                        🗑 Delete
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Tracks in Playlist */}
              <div style={{ marginBottom: '22px' }}>
                <h4 style={{ margin: '0 0 10px', color: '#ccc', fontSize: '14px' }}>Playlist Tracks</h4>
                {(selectedPlaylist.songs || []).length === 0 ? (
                  <div style={{ background: '#181818', padding: '16px', borderRadius: '10px', color: '#888', fontSize: '13px' }}>
                    This playlist is empty. Add downloaded, streamed, or local tracks below!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(selectedPlaylist.songs || []).map((song, idx) => {
                      const isCurrent = currentTrack?._id === song._id;
                      const isOffline = downloadedIds.has(song._id);
                      return (
                        <div
                          key={song._id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            padding: '10px 12px',
                            borderRadius: '10px',
                            background: isCurrent ? '#1db95422' : '#1a1a1a',
                            border: isCurrent ? '1px solid #1db954' : '1px solid transparent'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                            <button
                              onClick={() => handlePlayPlaylist(selectedPlaylist, idx)}
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                border: 'none',
                                background: '#1db954',
                                color: '#000',
                                fontWeight: 'bold',
                                cursor: 'pointer',
                                flexShrink: 0
                              }}
                            >
                              {isCurrent && isPlaying ? '⏸' : '▶'}
                            </button>
                            {song.coverImage ? (
                              <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '34px', height: '34px', borderRadius: '6px', objectFit: 'cover' }} />
                            ) : (
                              <div style={{ width: '34px', height: '34px', borderRadius: '6px', background: '#2a2a2a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {song.isLocal ? '📱' : '🎵'}
                              </div>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 'bold', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {song.title}
                              </div>
                              <div style={{ color: '#888', fontSize: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <span>{song.artistName || 'Unknown'}</span>
                                {song.isLocal ? (
                                  <span style={{ color: '#3498db' }}>· 📱 Device</span>
                                ) : isOffline ? (
                                  <span style={{ color: '#1db954' }}>· 📥 Downloaded</span>
                                ) : (
                                  <span style={{ color: '#999' }}>· 🌐 Stream</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                            <button
                              onClick={() => handleMoveSong(idx, -1)}
                              disabled={idx === 0}
                              title="Move up"
                              style={{ padding: '4px 8px', background: '#252525', color: idx === 0 ? '#555' : '#fff', border: 'none', borderRadius: '6px', cursor: idx === 0 ? 'default' : 'pointer' }}
                            >
                              ↑
                            </button>
                            <button
                              onClick={() => handleMoveSong(idx, 1)}
                              disabled={idx === selectedPlaylist.songs.length - 1}
                              title="Move down"
                              style={{ padding: '4px 8px', background: '#252525', color: idx === selectedPlaylist.songs.length - 1 ? '#555' : '#fff', border: 'none', borderRadius: '6px', cursor: idx === selectedPlaylist.songs.length - 1 ? 'default' : 'pointer' }}
                            >
                              ↓
                            </button>
                            <button
                              onClick={() => handleRemoveSong(song._id)}
                              title="Remove from playlist"
                              style={{ padding: '4px 8px', background: '#2a1818', color: '#e74c3c', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add Songs to Playlist */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                  <h4 style={{ margin: 0, color: '#ccc', fontSize: '14px' }}>
                    Add Downloaded, Streamed &amp; Library Tracks
                  </h4>
                  {filteredCatalogToAdd.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAddAllFiltered}
                      style={{
                        padding: '5px 11px',
                        background: '#1db95422',
                        color: '#1db954',
                        border: '1px solid #1db95455',
                        borderRadius: '14px',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      ＋ Add All Shown ({filteredCatalogToAdd.length})
                    </button>
                  )}
                </div>

                <SearchBar
                  query={addSearch}
                  onChange={setAddSearch}
                  sourceFilter={addSourceFilter}
                  onSourceFilterChange={setAddSourceFilter}
                  sourceTabs={sourceTabs}
                  resultCount={filteredCatalogToAdd.length}
                  placeholder="Filter downloaded, streamed, or catalog tracks..."
                />

                <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {filteredCatalogToAdd.length === 0 ? (
                    <div style={{ background: '#181818', padding: '14px', borderRadius: '8px', color: '#888', fontSize: '13px', textAlign: 'center' }}>
                      No matching tracks in this source filter.
                    </div>
                  ) : (
                    filteredCatalogToAdd.map((song) => {
                      const alreadyIn = (selectedPlaylist.songs || []).some((s) => s._id === song._id);
                      const isOffline = downloadedIds.has(song._id);
                      const isStreamed = recentStreamedIds.has(song._id);
                      return (
                        <div
                          key={song._id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '8px 12px',
                            background: '#181818',
                            borderRadius: '8px',
                            gap: '10px'
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {song.title}
                            </div>
                            <div style={{ fontSize: '11px', color: '#888', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{song.artistName || 'Unknown'}</span>
                              {song.isLocal && <span style={{ color: '#3498db' }}>· 📱 Device</span>}
                              {isOffline && !song.isLocal && <span style={{ color: '#1db954' }}>· 📥 Downloaded</span>}
                              {isStreamed && <span style={{ color: '#f39c12' }}>· 🎧 Streamed</span>}
                            </div>
                          </div>
                          <button
                            onClick={() => (alreadyIn ? handleRemoveSong(song._id) : handleAddSong(song))}
                            style={{
                              padding: '6px 12px',
                              background: alreadyIn ? '#1db95422' : '#1db954',
                              color: alreadyIn ? '#1db954' : '#000',
                              border: alreadyIn ? '1px solid #1db954' : 'none',
                              borderRadius: '14px',
                              fontWeight: 'bold',
                              fontSize: '12px',
                              cursor: 'pointer',
                              flexShrink: 0
                            }}
                          >
                            {alreadyIn ? '✓ Added' : '+ Add'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ShareModal item={shareTarget} type="playlist" onClose={() => setShareTarget(null)} />
    </div>
  );
}
