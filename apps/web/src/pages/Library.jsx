import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import SearchBar from '../components/SearchBar';
import AddToPlaylistModal from '../components/AddToPlaylistModal';
import ShareModal from '../components/ShareModal';
import OfflineDownloadManager from '../components/OfflineDownloadManager';
import { resolveAssetUrl } from '../config';
import {
  saveCatalogCache,
  getCachedCatalog,
  getOfflineSongIds,
  fetchAndCacheSongOffline,
  removeAudioOffline,
  syncAllSongsOffline,
  downloadSongFile,
  getLocalSongs,
  importLocalAudioFiles,
  collectFilesFromDirectoryHandle,
  removeLocalSong,
  filterOutDeletedSongs
} from '../services/offlineStore';
import { getSyncQueue, retrySyncQueue } from '../services/offlineEngine';

export default function Library({ initialTab = 'all' }) {
  const [songs, setSongs] = useState(() => getCachedCatalog());
  const [localSongs, setLocalSongs] = useState(() => getLocalSongs());
  const [loading, setLoading] = useState(false);
  const [offlineIds, setOfflineIds] = useState(new Set());
  const [savingId, setSavingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [syncProgress, setSyncProgress] = useState(null);
  const [importing, setImporting] = useState(false);
  const [deviceNotice, setDeviceNotice] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab); // 'all' | 'device' | 'offline' | 'downloads'
  const [searchQuery, setSearchQuery] = useState('');
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);
  const [queuedCount, setQueuedCount] = useState(() => getSyncQueue().length);
  const [retryingQueue, setRetryingQueue] = useState(false);

  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);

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
    setLocalSongs(getLocalSongs());

    api.get('/api/music/songs?mediaType=all')
      .then(res => {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const filtered = filterOutDeletedSongs(list);
        setSongs(filtered);
        if (!res.data?._offlineFallback) {
          saveCatalogCache(filtered);
        }
      })
      .catch(() => setSongs(getCachedCatalog()))
      .finally(() => setLoading(false));

    const onQueueUpdate = (e) => {
      setQueuedCount(typeof e?.detail?.count === 'number' ? e.detail.count : getSyncQueue().length);
    };
    const onCacheUpdate = () => {
      refreshOfflineIds();
    };
    const onSongsDeleted = (e) => {
      const deletedSet = new Set((Array.isArray(e?.detail?.ids) ? e.detail.ids : []).map(String));
      if (deletedSet.size > 0) {
        setSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
        setLocalSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
      }
      refreshOfflineIds();
    };
    window.addEventListener('smartplay:sync-queue-updated', onQueueUpdate);
    window.addEventListener('smartplay:offline-cache-updated', onCacheUpdate);
    window.addEventListener('smartplay:songs-deleted', onSongsDeleted);
    return () => {
      window.removeEventListener('smartplay:sync-queue-updated', onQueueUpdate);
      window.removeEventListener('smartplay:offline-cache-updated', onCacheUpdate);
      window.removeEventListener('smartplay:songs-deleted', onSongsDeleted);
    };
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleRetryQueueSync = async () => {
    setRetryingQueue(true);
    try {
      const res = await retrySyncQueue(api);
      setQueuedCount(res?.remainingCount ?? getSyncQueue().length);
      if (res?.syncedCount > 0) {
        setDeviceNotice(`Synced ${res.syncedCount} queued offline action${res.syncedCount === 1 ? '' : 's'}!`);
      } else if (res?.needsAuth) {
        setDeviceNotice('Please sign in online to submit queued songs to the server.');
      } else if (res?.errorCount > 0) {
        setDeviceNotice(res.lastError || 'Sync failed — check connection and tap Retry Sync.');
      }
    } finally {
      setRetryingQueue(false);
    }
  };

  const allSongs = [...localSongs, ...songs];
  const audioCount = allSongs.filter(s => !s.mediaType || s.mediaType === 'audio').length;
  const videoCount = allSongs.filter(s => s.mediaType === 'video' || (s.mimeType || '').startsWith('video/')).length;
  const podcastCount = allSongs.filter(s => s.mediaType === 'podcast').length;

  const tabSongs =
    activeTab === 'audio'
      ? allSongs.filter(s => !s.mediaType || s.mediaType === 'audio')
      : activeTab === 'video'
        ? allSongs.filter(s => s.mediaType === 'video' || (s.mimeType || '').startsWith('video/'))
        : activeTab === 'podcast'
          ? allSongs.filter(s => s.mediaType === 'podcast')
          : activeTab === 'device'
            ? localSongs
            : activeTab === 'offline'
              ? allSongs.filter(s => offlineIds.has(s._id) || s.isLocal)
              : allSongs;

  const q = searchQuery.trim().toLowerCase();
  const displayedSongs = q
    ? tabSongs.filter(
        (s) =>
          (s.title || '').toLowerCase().includes(q) ||
          (s.artistName || '').toLowerCase().includes(q) ||
          (s.showName || '').toLowerCase().includes(q)
      )
    : tabSongs;

  const playStream = (song) => {
    const list = displayedSongs.length > 0 ? displayedSongs : allSongs;
    playTrack(song, list);
    setTimeout(refreshOfflineIds, 400);
  };

  const handleImportFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setImporting(true);
    setDeviceNotice('');
    try {
      const imported = await importLocalAudioFiles(fileList);
      const updatedLocal = getLocalSongs();
      setLocalSongs(updatedLocal);
      await refreshOfflineIds();

      if (imported.length === 0) {
        setDeviceNotice('No supported audio or video files found (MP3, WAV, M4A, MP4, WEBM, MOV, MKV).');
      } else {
        setDeviceNotice(`Added ${imported.length} media file${imported.length > 1 ? 's' : ''} from your device.`);
        setActiveTab('device');
        if (!currentTrack) {
          playTrack(imported[0], [...imported, ...updatedLocal.filter(s => !imported.some(i => i._id === s._id))]);
        }
      }
    } catch {
      setDeviceNotice('Could not read selected audio or video files from device.');
    } finally {
      setImporting(false);
    }
  };

  const handleScanFolder = async () => {
    if (typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        setImporting(true);
        const files = await collectFilesFromDirectoryHandle(dirHandle);
        await handleImportFiles(files);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') {
          setImporting(false);
          return;
        }
      }
    }
    folderInputRef.current?.click();
  };

  const handleRemoveLocal = async (songId) => {
    const updated = await removeLocalSong(songId);
    setLocalSongs(updated);
    await refreshOfflineIds();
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
    } catch (err) {
      setDeviceNotice(err?.message || 'Could not update offline cache while offline.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (songs.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setDeviceNotice('You are offline. Connect to cache studio tracks, or play already saved and device tracks.');
      return;
    }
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h2 style={{ fontSize: '28px', marginBottom: '4px' }}>Library</h2>
          <p style={{ color: '#888' }}>
            {user?.role === 'artist' ? 'Your music catalog & device songs' : 'Stream, save offline, and play songs from your device'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => setActiveTab('all')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'all' ? '#1db954' : '#222',
              color: activeTab === 'all' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            All ({allSongs.length})
          </button>
          <button
            onClick={() => setActiveTab('audio')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'audio' ? '#1db954' : '#222',
              color: activeTab === 'audio' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            🎵 Audio ({audioCount})
          </button>
          <button
            onClick={() => setActiveTab('video')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'video' ? '#1db954' : '#222',
              color: activeTab === 'video' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            🎬 Videos ({videoCount})
          </button>
          <button
            onClick={() => setActiveTab('podcast')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'podcast' ? '#1db954' : '#222',
              color: activeTab === 'podcast' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            🎙️ Podcasts ({podcastCount})
          </button>
          <button
            onClick={() => setActiveTab('device')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'device' ? '#1db954' : '#222',
              color: activeTab === 'device' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            📱 On Device ({localSongs.length})
          </button>
          <button
            onClick={() => setActiveTab('offline')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'offline' ? '#1db954' : '#222',
              color: activeTab === 'offline' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            ✓ Offline ({offlineIds.size})
          </button>
          <button
            onClick={() => setActiveTab('downloads')}
            style={{
              padding: '8px 14px',
              background: activeTab === 'downloads' ? '#1db954' : '#222',
              color: activeTab === 'downloads' ? '#000' : '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            📥 Download Manager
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
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            {syncProgress ? `Saving ${syncProgress.done}/${syncProgress.total}...` : '📥 Save All Offline'}
          </button>
          {queuedCount > 0 && (
            <button
              type="button"
              onClick={handleRetryQueueSync}
              disabled={retryingQueue}
              style={{
                padding: '8px 16px',
                background: '#f39c12',
                color: '#000',
                border: 'none',
                borderRadius: '20px',
                fontWeight: 'bold',
                fontSize: '13px',
                cursor: retryingQueue ? 'not-allowed' : 'pointer'
              }}
            >
              {retryingQueue ? 'Syncing...' : `↻ Retry Sync (${queuedCount})`}
            </button>
          )}
        </div>
      </div>

      {activeTab !== 'downloads' && (
        <SearchBar
          query={searchQuery}
          onChange={setSearchQuery}
          resultCount={displayedSongs.length}
        />
      )}

      {/* Local Device Music Import Bar */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleImportFiles(e.dataTransfer?.files);
        }}
        style={{
          background: isDragging ? '#1db95422' : '#141414',
          border: isDragging ? '2px dashed #1db954' : '1px dashed #333',
          borderRadius: '14px',
          padding: '18px 20px',
          marginBottom: '22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px'
        }}
      >
        <div>
          <div style={{ fontWeight: 'bold', fontSize: '15px', marginBottom: '4px' }}>
            📱 Play Audio &amp; Videos Saved on This Device
          </div>
          <div style={{ color: '#999', fontSize: '13px' }}>
            Select MP3, WAV, M4A, FLAC, MP4, WEBM, MOV, or MKV files from your phone or computer — or drag &amp; drop them here.
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            style={{
              padding: '9px 16px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            {importing ? 'Importing...' : '+ Pick Audio / Video Files'}
          </button>
          <button
            onClick={handleScanFolder}
            disabled={importing}
            style={{
              padding: '9px 16px',
              background: '#222',
              color: '#fff',
              border: '1px solid #333',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            📁 Scan Media Folder
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.wma,.mp4,.m4v,.mov,.mkv,.avi,.ogv,.3gp"
          onChange={(e) => {
            handleImportFiles(e.target.files);
            e.target.value = '';
          }}
          style={{ display: 'none' }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          directory=""
          accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.wma,.mp4,.m4v,.mov,.mkv,.avi,.ogv,.3gp"
          onChange={(e) => {
            handleImportFiles(e.target.files);
            e.target.value = '';
          }}
          style={{ display: 'none' }}
        />
      </div>

      {deviceNotice && (
        <div style={{
          background: '#1db95422',
          border: '1px solid #1db95444',
          color: '#1db954',
          padding: '10px 14px',
          borderRadius: '10px',
          marginBottom: '18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '13px'
        }}>
          <span>{deviceNotice}</span>
          <button onClick={() => setDeviceNotice('')} style={{ background: 'none', border: 'none', color: '#1db954', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {currentTrack && (
        <div style={{
          background: '#111', padding: '20px', borderRadius: '12px',
          marginBottom: '24px', textAlign: 'center', border: '1px solid #222'
        }}>
          {currentTrack.coverImage ? (
            <img src={resolveAssetUrl(currentTrack.coverImage)} alt="" style={{ width: '160px', height: '160px', borderRadius: '12px', objectFit: 'cover', marginBottom: '12px' }} />
          ) : (
            <div style={{
              width: '120px', height: '120px', background: '#1db95422', border: '1px solid #1db95455',
              borderRadius: '14px', margin: '0 auto 12px', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: '42px'
            }}>
              {currentTrack.mediaType === 'video' ? '🎬' : currentTrack.mediaType === 'podcast' ? '🎙️' : currentTrack.isLocal ? '📱' : '🎵'}
            </div>
          )}
          <div style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '4px' }}>
            Now Playing: {currentTrack.title}
          </div>
          <div style={{ color: '#1db954', marginBottom: '14px' }}>
            {currentTrack.artistName || 'Unknown Artist'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
            <button onClick={prevTrack} style={{ padding: '8px 14px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '16px', cursor: 'pointer' }}>
              ⏮ Prev
            </button>
            <button onClick={togglePlay} style={{ padding: '10px 22px', background: '#1db954', color: '#000', border: 'none', borderRadius: '24px', fontSize: '16px', fontWeight: 'bold', cursor: 'pointer' }}>
              {isPlaying ? '⏸ Pause' : '▶ Play'}
            </button>
            <button onClick={() => nextTrack(false)} style={{ padding: '8px 14px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '16px', cursor: 'pointer' }}>
              Next ⏭
            </button>
          </div>
          {!currentTrack.isLocal && (
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <span style={{ background: '#1db95422', color: '#1db954', padding: '4px 12px', borderRadius: '12px', fontSize: '13px' }}>
                ▶ {currentTrack.plays} plays
              </span>
              <span style={{ background: '#3498db22', color: '#3498db', padding: '4px 12px', borderRadius: '12px', fontSize: '13px' }}>
                ⬇ {currentTrack.downloads} downloads
              </span>
              <span style={{ background: '#f39c1222', color: '#f39c12', padding: '4px 12px', borderRadius: '12px', fontSize: '13px' }}>
                ZMW {Number(currentTrack.revenue || 0).toFixed(2)} earned
              </span>
            </div>
          )}
        </div>
      )}

      {activeTab === 'downloads' ? (
        <OfflineDownloadManager
          catalogSongs={songs}
          onCacheChanged={refreshOfflineIds}
        />
      ) : loading && localSongs.length === 0 ? (
        <p style={{ color: '#888' }}>Loading...</p>
      ) : displayedSongs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 0' }}>
          <p style={{ color: '#888', fontSize: '18px', marginBottom: '16px' }}>
            {activeTab === 'device'
              ? 'No local songs added from this device yet'
              : activeTab === 'offline'
                ? 'No offline songs saved yet'
                : 'No songs yet'}
          </p>
          {activeTab === 'device' ? (
            <button onClick={() => fileInputRef.current?.click()} style={{
              padding: '12px 24px', background: '#1db954', color: '#000',
              border: 'none', borderRadius: '20px', fontWeight: 'bold', cursor: 'pointer'
            }}>+ Pick Songs from Device</button>
          ) : activeTab === 'offline' ? (
            <button onClick={() => setActiveTab('all')} style={{
              padding: '12px 24px', background: '#1db954', color: '#000',
              border: 'none', borderRadius: '20px', fontWeight: 'bold', cursor: 'pointer'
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
            const isOffline = offlineIds.has(song._id) || song.isLocal;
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
                    <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '44px', height: '44px', borderRadius: '6px', objectFit: 'cover' }} />
                  ) : (
                    <div style={{
                      width: '44px', height: '44px', background: song.isLocal ? '#1db95422' : '#333',
                      borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px'
                    }}>
                      {song.mediaType === 'video' ? '🎬' : song.mediaType === 'podcast' ? '🎙️' : song.isLocal ? '📱' : '🎵'}
                    </div>
                  )}
                  <button onClick={() => playStream(song)} style={{
                    width: '44px', height: '44px', background: '#1db954', border: 'none',
                    borderRadius: '50%', color: '#000', fontSize: '18px', cursor: 'pointer', flexShrink: 0
                  }}>
                    {isCurrent && isPlaying ? '⏸' : '▶'}
                  </button>
                  <div>
                    <div style={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span>{song.title}</span>
                      {(song.mediaType === 'video' || (song.mimeType || '').startsWith('video/')) && (
                        <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '8px', background: '#3498db22', color: '#5dade2', border: '1px solid #3498db44' }}>
                          🎬 Video
                        </span>
                      )}
                      {song.mediaType === 'podcast' && (
                        <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '8px', background: '#9b59b622', color: '#bb86fc', border: '1px solid #9b59b644' }}>
                          🎙️ Podcast
                        </span>
                      )}
                    </div>
                    <div style={{ color: '#888', fontSize: '13px' }}>
                      {song.artistName || 'Unknown'} · {song.isLocal ? (song.mediaType === 'video' ? 'Device Video' : 'Device Audio') : `${song.showName || song.genre} · ${song.plays} plays`}
                      {song.isLocal ? (
                        <span style={{ color: '#1db954', marginLeft: '8px' }}>📱 On Device</span>
                      ) : isOffline ? (
                        <span style={{ color: '#1db954', marginLeft: '8px' }}>● Offline</span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setShareTarget(song)}
                    style={{
                      padding: '8px 12px',
                      background: '#222',
                      color: '#1db954',
                      border: '1px solid #1db95455',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '13px'
                    }}
                  >
                    🔗 Share
                  </button>
                  <button
                    onClick={() => setPlaylistTarget(song)}
                    style={{
                      padding: '8px 12px',
                      background: '#222',
                      color: '#fff',
                      border: '1px solid #333',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '13px'
                    }}
                  >
                    + Playlist
                  </button>
                  {song.isLocal ? (
                    <button
                      onClick={() => handleRemoveLocal(song._id)}
                      style={{
                        padding: '8px 12px',
                        background: '#2a1818',
                        color: '#e74c3c',
                        border: '1px solid #e74c3c44',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '13px'
                      }}
                    >
                      🗑 Remove
                    </button>
                  ) : (
                    <>
                      <span style={{ color: '#f39c12', fontSize: '13px', fontWeight: 'bold' }}>
                        ZMW {Number(song.revenue || 0).toFixed(2)}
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
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AddToPlaylistModal song={playlistTarget} onClose={() => setPlaylistTarget(null)} />
      <ShareModal item={shareTarget} type="track" onClose={() => setShareTarget(null)} />
    </div>
  );
}