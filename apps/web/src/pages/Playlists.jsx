import { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { usePlayer } from '../context/PlayerContext';
import { getCachedCatalog, getLocalSongs, saveCatalogCache } from '../services/offlineStore';
import {
  getPlaylists,
  createPlaylist,
  updatePlaylist,
  deletePlaylist,
  addSongToPlaylist,
  removeSongFromPlaylist
} from '../services/playlistStore';
import SearchBar from '../components/SearchBar';
import { resolveAssetUrl } from '../config';

export default function Playlists() {
  const { currentTrack, isPlaying, playTrack } = usePlayer();
  const [playlists, setPlaylists] = useState(() => getPlaylists());
  const [onlineSongs, setOnlineSongs] = useState(() => getCachedCatalog());
  const [localSongs, setLocalSongs] = useState(() => getLocalSongs());

  const [selectedId, setSelectedId] = useState(() => getPlaylists()[0]?.id || null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [formError, setFormError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [addSearch, setAddSearch] = useState('');
  const [addSourceFilter, setAddSourceFilter] = useState('all');

  useEffect(() => {
    setLocalSongs(getLocalSongs());
    api.get('/api/music/songs?limit=50')
      .then((res) => {
        const list = res.data?.data || [];
        if (list.length > 0) {
          setOnlineSongs(list);
          saveCatalogCache(list);
        }
      })
      .catch(() => {});
  }, []);

  const selectedPlaylist = useMemo(
    () => playlists.find((pl) => pl.id === selectedId) || null,
    [playlists, selectedId]
  );

  const combinedCatalog = useMemo(() => {
    const map = new Map();
    [...localSongs, ...onlineSongs].forEach((s) => {
      if (s?._id && !map.has(s._id)) map.set(s._id, s);
    });
    return Array.from(map.values());
  }, [localSongs, onlineSongs]);

  const filteredCatalogToAdd = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return combinedCatalog.filter((song) => {
      if (addSourceFilter === 'local' && !song.isLocal) return false;
      if (addSourceFilter === 'online' && song.isLocal) return false;
      if (!q) return true;
      return (
        (song.title || '').toLowerCase().includes(q) ||
        (song.artistName || '').toLowerCase().includes(q)
      );
    });
  }, [combinedCatalog, addSearch, addSourceFilter]);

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
      const created = createPlaylist({ name: newName, description: newDescription });
      setNewName('');
      setNewDescription('');
      setShowCreateForm(false);
      setIsEditing(false);
      refreshPlaylists(created.id);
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

  const handleRemoveSong = (songId) => {
    if (!selectedPlaylist) return;
    removeSongFromPlaylist(selectedPlaylist.id, songId);
    refreshPlaylists();
  };

  const handleMoveSong = (index, direction) => {
    if (!selectedPlaylist) return;
    const songs = [...(selectedPlaylist.songs || [])];
    const target = index + direction;
    if (target < 0 || target >= songs.length) return;
    const [moved] = songs.splice(index, 1);
    songs.splice(target, 0, moved);
    updatePlaylist(selectedPlaylist.id, { songs });
    refreshPlaylists();
  };

  const handlePlayPlaylist = (playlist, startIndex = 0) => {
    const list = playlist?.songs || [];
    if (list.length === 0) return;
    playTrack(list[startIndex] || list[0], list);
  };

  return (
    <div style={{ color: '#fff', maxWidth: '1100px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '28px', marginBottom: '4px' }}>Playlists</h2>
          <p style={{ color: '#888' }}>Create, edit, and play custom playlists from your local & online songs</p>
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
          <div style={{ display: 'flex', gap: '10px' }}>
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
            Create a playlist to mix your local device tracks and online favorites.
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '24px', alignItems: 'start' }}>
          {/* Playlist List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {playlists.map((pl) => {
              const active = pl.id === selectedPlaylist?.id;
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
                    <div style={{ color: '#888', fontSize: '12px', marginTop: '2px' }}>
                      {(pl.songs || []).length} {(pl.songs || []).length === 1 ? 'song' : 'songs'}
                      {pl.description ? ` · ${pl.description}` : ''}
                    </div>
                  </div>
                  {(pl.songs || []).length > 0 && (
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

          {/* Selected Playlist Details & Editor */}
          {selectedPlaylist && (
            <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '20px' }}>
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
                      {(selectedPlaylist.songs || []).length} songs
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {(selectedPlaylist.songs || []).length > 0 && (
                      <button
                        onClick={() => handlePlayPlaylist(selectedPlaylist, 0)}
                        style={{ padding: '8px 14px', background: '#1db954', color: '#000', border: 'none', borderRadius: '18px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
                      >
                        ▶ Play All
                      </button>
                    )}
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
                    This playlist is empty. Add songs below from your local or online library!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(selectedPlaylist.songs || []).map((song, idx) => {
                      const isCurrent = currentTrack?._id === song._id;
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
                              <div style={{ color: '#888', fontSize: '12px' }}>
                                {song.artistName || 'Unknown'} {song.isLocal ? '· 📱 Local' : ''}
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
                <h4 style={{ margin: '0 0 10px', color: '#ccc', fontSize: '14px' }}>Add Songs from Library</h4>
                <SearchBar
                  query={addSearch}
                  onChange={setAddSearch}
                  sourceFilter={addSourceFilter}
                  onSourceFilterChange={setAddSourceFilter}
                  resultCount={filteredCatalogToAdd.length}
                  placeholder="Filter songs by title or artist to add..."
                />
                <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {filteredCatalogToAdd.map((song) => {
                    const alreadyIn = (selectedPlaylist.songs || []).some((s) => s._id === song._id);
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
                          <div style={{ fontSize: '11px', color: '#888' }}>
                            {song.artistName || 'Unknown'} {song.isLocal ? '· 📱 Local' : ''}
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
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
