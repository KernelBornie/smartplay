import { useState, useEffect } from 'react';
import {
  getPlaylists,
  createPlaylist,
  addSongToPlaylist,
  removeSongFromPlaylist
} from '../services/playlistStore';

export default function AddToPlaylistModal({ song, onClose }) {
  const [playlists, setPlaylists] = useState([]);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setPlaylists(getPlaylists());
    const syncPlaylists = () => setPlaylists(getPlaylists());
    window.addEventListener('smartplay:playlists-updated', syncPlaylists);
    if (!song) {
      return () => window.removeEventListener('smartplay:playlists-updated', syncPlaylists);
    }
    const autoCloseTimer = window.setTimeout(() => {
      onClose();
    }, 60000);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('smartplay:playlists-updated', syncPlaylists);
      window.clearTimeout(autoCloseTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [song, onClose]);

  if (!song) return null;

  const handleToggle = (playlist) => {
    const exists = (playlist.songs || []).some((s) => s._id === song._id);
    if (exists) {
      removeSongFromPlaylist(playlist.id, song._id);
    } else {
      addSongToPlaylist(playlist.id, song);
    }
    setPlaylists(getPlaylists());
  };

  const handleCreateAndAdd = (e) => {
    e.preventDefault();
    setError('');
    try {
      createPlaylist({ name: newName, songs: [song] });
      setNewName('');
      setPlaylists(getPlaylists());
    } catch (err) {
      setError(err.message || 'Enter a playlist name');
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2400,
        background: 'rgba(0,0,0,0.75)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '400px',
          background: '#161616',
          border: '1px solid #2c2c2c',
          borderRadius: '16px',
          padding: '22px',
          color: '#fff',
          boxShadow: '0 20px 44px rgba(0,0,0,0.6)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '17px' }}>Add to Playlist</h3>
            <div style={{ color: '#888', fontSize: '12px', marginTop: '2px' }}>
              {song.title} — {song.artistName || 'Unknown'}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#888', fontSize: '18px', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleCreateAndAdd} style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            style={{
              flex: 1,
              padding: '9px 12px',
              background: '#222',
              border: '1px solid #333',
              borderRadius: '8px',
              color: '#fff',
              fontSize: '13px'
            }}
          />
          <button
            type="submit"
            style={{
              padding: '9px 14px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '8px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            + Create
          </button>
        </form>

        {error && <div style={{ color: '#e74c3c', fontSize: '12px', marginBottom: '10px' }}>{error}</div>}

        <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {playlists.length === 0 ? (
            <div style={{ color: '#888', fontSize: '13px', textAlign: 'center', padding: '16px 0' }}>
              No playlists yet. Create one above!
            </div>
          ) : (
            playlists.map((pl) => {
              const added = (pl.songs || []).some((s) => s._id === song._id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => handleToggle(pl)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    background: added ? '#1db95422' : '#202020',
                    border: added ? '1px solid #1db954' : '1px solid #2e2e2e',
                    borderRadius: '10px',
                    color: '#fff',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 'bold', fontSize: '14px' }}>{pl.name}</div>
                    <div style={{ color: '#888', fontSize: '12px' }}>{(pl.songs || []).length} songs</div>
                  </div>
                  <span style={{ color: added ? '#1db954' : '#888', fontWeight: 'bold', fontSize: '13px' }}>
                    {added ? '✓ Added' : '+ Add'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
