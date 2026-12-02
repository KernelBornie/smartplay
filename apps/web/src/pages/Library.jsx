import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import BASE_URL from '../config';
import {
  saveCatalogCache,
  getCachedCatalog,
  getOfflineSongIds,
  fetchAndCacheSongOffline,
  removeAudioOffline,
  syncAllSongsOffline,
  downloadSongFile
} from '../services/offlineStore';

export default function Library() {
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offlineIds, setOfflineIds] = useState(new Set());
  const [savingId, setSavingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [syncProgress, setSyncProgress] = useState(null);
  const [filterOfflineOnly, setFilterOfflineOnly] = useState(false);
  const { user } = useAuth();
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack
  } = usePlayer();

  const refreshOfflineIds = async () => {
    const ids = await getOfflineSongIds();
    setOfflineIds(ids);
  };

  useEffect(() => {
    refreshOfflineIds();

    api.get('/api/music/songs')
      .then(res => {
        const list = res.data.data || [];
        if (list.length > 0) {
          setSongs(list);
          saveCatalogCache(list);
        } else {
          setSongs(getCachedCatalog());
        }
      })
      .catch(() => setSongs(getCachedCatalog()))
      .finally(() => setLoading(false));
  }, []);

  const displayedSongs = filterOfflineOnly ? songs.filter(s => offlineIds.has(s._id)) : songs;

  const playStream = (song) => {
    playTrack(song, displayedSongs.length > 0 ? displayedSongs : songs);
    setTimeout(refreshOfflineIds, 400);
  };

  const toggleOfflineSave = async (song) => {
    setSavingId(song._id);
    try {
      if (offlineIds.has(song._id)) {
        await removeAudioOffline(song._id);
      } else {
        await fetchAndCacheSongOffline(song);
      }
      await refreshOfflineIds();
    } finally {
      setSavingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (songs.length === 0) return;
    setSyncProgress({ done: 0, total: songs.length });
    await syncAllSongsOffline(songs, (done, total) => setSyncProgress({ done, total }));
    await refreshOfflineIds();
    setSyncProgress(null);
  };

  const downloadSong = async (song) => {
    setDownloadingId(song._id);
    try {
      await downloadSongFile(song);
      await refreshOfflineIds();
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '28px', marginBottom: '4px' }}>Library</h2>
          <p style={{ color: '#888' }}>
            {user?.role === 'artist' ? 'Your music catalog' : 'Stream, save offline, and download music'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => setFilterOfflineOnly(v => !v)}
            style={{
              padding: '8px 16px',
              background: filterOfflineOnly ? '#1db954' : '#222',
              color: filterOfflineOnly ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px'
            }}
          >
            {filterOfflineOnly ? `✓ Offline Saved (${offlineIds.size})` : `Show Offline Only (${offlineIds.size})`}
          </button>
          <button
            onClick={handleSyncAll}
            disabled={!!syncProgress || songs.length === 0}
            style={{
              padding: '8px 16px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px'
            }}
          >
            {syncProgress ? `Saving ${syncProgress.done}/${syncProgress.total}...` : '📥 Save All Offline'}
          </button>
        </div>
      </div>

      {currentTrack && (
        <div style={{
          background: '#111', padding: '20px', borderRadius: '12px',
          marginBottom: '24px', textAlign: 'center', border: '1px solid #222'
        }}>
          {currentTrack.coverImage && (
            <img src={`${BASE_URL}${currentTrack.coverImage}`} alt="" style={{ width: '160px', height: '160px', borderRadius: '12px', objectFit: 'cover', marginBottom: '12px' }} />
          )}
          <div style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '4px' }}>
            Now Playing: {currentTrack.title}
          </div>
          <div style={{ color: '#1db954', marginBottom: '14px' }}>
            {currentTrack.artistName || 'Unknown Artist'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
            <button onClick={prevTrack} style={{ padding: '8px 14px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '16px' }}>
              ⏮ Prev
            </button>
            <button onClick={togglePlay} style={{ padding: '10px 22px', background: '#1db954', color: '#000', border: 'none', borderRadius: '24px', fontSize: '16px', fontWeight: 'bold' }}>
              {isPlaying ? '⏸ Pause' : '▶ Play'}
            </button>
            <button onClick={() => nextTrack(false)} style={{ padding: '8px 14px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '16px' }}>
              Next ⏭
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <span style={{ background: '#1db95422', color: '#1db954', padding: '4px 12px', borderRadius: '12px', fontSize: '13px' }}>
              ▶ {currentTrack.plays} plays
            </span>
            <span style={{ background: '#3498db22', color: '#3498db', padding: '4px 12px', borderRadius: '12px', fontSize: '13px' }}>
              ⬇ {currentTrack.downloads} downloads
            </span>
            <span style={{ background: '#f39c1222', color: '#f39c12', padding: '4px 12px', borderRadius: '12px', fontSize: '13px' }}>
              ${currentTrack.revenue?.toFixed(2)} earned
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ color: '#888' }}>Loading...</p>
      ) : displayedSongs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0' }}>
          <p style={{ color: '#888', fontSize: '18px', marginBottom: '16px' }}>
            {filterOfflineOnly ? 'No offline songs saved yet' : 'No songs yet'}
          </p>
          {filterOfflineOnly ? (
            <button onClick={() => setFilterOfflineOnly(false)} style={{
              padding: '12px 24px', background: '#1db954', color: '#000',
              border: 'none', borderRadius: '20px', fontWeight: 'bold'
            }}>View All Songs</button>
          ) : (
            <Link to="/upload" style={{
              padding: '12px 24px', background: '#1db954', color: '#000',
              borderRadius: '20px', fontWeight: 'bold', textDecoration: 'none'
            }}>Upload Your First Song</Link>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '8px' }}>
          {displayedSongs.map((song, i) => {
            const isOffline = offlineIds.has(song._id);
            const isCurrent = currentTrack?._id === song._id;
            return (
              <div key={song._id || i} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '16px', background: isCurrent ? '#1db95422' : '#111',
                borderRadius: '10px', border: isCurrent ? '1px solid #1db954' : '1px solid transparent',
                gap: '12px', flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1, minWidth: '220px' }}>
                  {song.coverImage ? (
                    <img src={`${BASE_URL}${song.coverImage}`} alt="" style={{ width: '44px', height: '44px', borderRadius: '6px', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: '44px', height: '44px', background: '#333', borderRadius: '6px' }} />
                  )}
                  <button onClick={() => playStream(song)} style={{
                    width: '44px', height: '44px', background: '#1db954', border: 'none',
                    borderRadius: '50%', color: '#000', fontSize: '18px', cursor: 'pointer', flexShrink: 0
                  }}>
                    {isCurrent && isPlaying ? '⏸' : '▶'}
                  </button>
                  <div>
                    <div style={{ fontWeight: 'bold' }}>{song.title}</div>
                    <div style={{ color: '#888', fontSize: '13px' }}>
                      {song.artistName || 'Unknown'} · {song.genre} · {song.plays} plays
                      {isOffline && <span style={{ color: '#1db954', marginLeft: '8px' }}>● Offline</span>}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ color: '#f39c12', fontSize: '13px', fontWeight: 'bold' }}>
                    ${song.revenue?.toFixed(2)}
                  </span>
                  <button
                    onClick={() => toggleOfflineSave(song)}
                    disabled={savingId === song._id}
                    style={{
                      padding: '8px 12px',
                      background: isOffline ? '#1db95422' : '#222',
                      color: isOffline ? '#1db954' : '#fff',
                      border: isOffline ? '1px solid #1db954' : '1px solid #333',
                      borderRadius: '6px', cursor: 'pointer', fontSize: '13px'
                    }}
                  >
                    {savingId === song._id ? 'Saving...' : isOffline ? '✓ Offline' : '📥 Save Offline'}
                  </button>
                  <button
                    onClick={() => downloadSong(song)}
                    disabled={downloadingId === song._id}
                    style={{
                      padding: '8px 16px', background: '#3498db', color: '#fff',
                      border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '13px'
                    }}
                  >
                    {downloadingId === song._id ? 'Downloading...' : '⬇ Download'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}