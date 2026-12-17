import { useState, useEffect, useCallback, useRef } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { resolveAssetUrl } from '../config';
import api from '../services/api';
import {
  getAllOfflineAudioRecords,
  getOfflineStorageInfo,
  getOfflineReadinessStatus,
  getCachedCatalog,
  fetchAndCacheSongOffline,
  removeAudioOffline,
  clearAllOfflineAudio,
  syncAllSongsOffline,
  downloadSongFile,
  filterOutDeletedSongs
} from '../services/offlineStore';
import { warmOfflineCache } from '../services/offlineEngine';
import AddToPlaylistModal from './AddToPlaylistModal';

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatSavedDate(ts) {
  if (!ts) return 'Cached';
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Cached';
  }
}

export default function OfflineDownloadManager({ catalogSongs = [], onCacheChanged }) {
  const { currentTrack, isPlaying, playTrack } = usePlayer();
  const isOnline = useOnlineStatus();

  const [cachedRecords, setCachedRecords] = useState([]);
  const [storageInfo, setStorageInfo] = useState({
    cachedCount: 0,
    studioCount: 0,
    deviceCount: 0,
    totalBytes: 0,
    usageBytes: 0,
    quotaBytes: 0
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'cached' | 'available'
  const [activeDownloads, setActiveDownloads] = useState({});
  const [batchProgress, setBatchProgress] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState('');
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [readiness, setReadiness] = useState(null);
  const [preparingAll, setPreparingAll] = useState(false);
  const abortControllerRef = useRef(null);

  const loadOfflineState = useCallback(async () => {
    const [records, info, readyStatus] = await Promise.all([
      getAllOfflineAudioRecords(),
      getOfflineStorageInfo(),
      getOfflineReadinessStatus(catalogSongs)
    ]);
    setCachedRecords(records);
    setStorageInfo(info);
    setReadiness(readyStatus);
    setLoading(false);
    if (onCacheChanged) onCacheChanged(records);
  }, [onCacheChanged, catalogSongs]);

  useEffect(() => {
    loadOfflineState();
    const handleCacheUpdate = () => {
      loadOfflineState();
    };
    window.addEventListener('smartplay:offline-cache-updated', handleCacheUpdate);
    window.addEventListener('smartplay:offline-warmed', handleCacheUpdate);
    window.addEventListener('smartplay:songs-deleted', handleCacheUpdate);
    return () => {
      window.removeEventListener('smartplay:offline-cache-updated', handleCacheUpdate);
      window.removeEventListener('smartplay:offline-warmed', handleCacheUpdate);
      window.removeEventListener('smartplay:songs-deleted', handleCacheUpdate);
    };
  }, [loadOfflineState]);

  const effectiveCatalog = filterOutDeletedSongs(catalogSongs.length > 0 ? catalogSongs : getCachedCatalog());
  const cachedIds = new Set(cachedRecords.map((r) => r.id));

  // Merge rich catalog metadata onto cached records when available
  const catalogById = new Map(effectiveCatalog.map((s) => [s._id, s]));
  const cachedSongs = cachedRecords.map((rec) => {
    const catalogMatch = catalogById.get(rec.id);
    return {
      ...(catalogMatch || {}),
      ...rec,
      _id: rec.id,
      title: rec.title || catalogMatch?.title || 'Untitled Track',
      artistName: rec.artistName || catalogMatch?.artistName || 'Unknown Artist',
      coverImage: rec.coverImage || catalogMatch?.coverImage || ''
    };
  });

  const availableToDownload = effectiveCatalog.filter(
    (s) => s?._id && !s.isLocal && !cachedIds.has(s._id)
  );

  const q = search.trim().toLowerCase();
  const matchQuery = (s) =>
    !q ||
    (s.title || '').toLowerCase().includes(q) ||
    (s.artistName || '').toLowerCase().includes(q) ||
    (s.album || '').toLowerCase().includes(q);

  const filteredCached = cachedSongs.filter(matchQuery);
  const filteredAvailable = availableToDownload.filter(matchQuery);

  const handleCacheOne = async (song) => {
    if (!song?._id) return;
    setNotice('');
    setActiveDownloads((prev) => ({ ...prev, [song._id]: true }));
    try {
      await fetchAndCacheSongOffline(song);
      await loadOfflineState();
      setNotice(`Cached "${song.title}" in IndexedDB for 100% offline playback.`);
    } catch (err) {
      setNotice(err?.message || `Could not cache "${song.title}".`);
    } finally {
      setActiveDownloads((prev) => {
        const next = { ...prev };
        delete next[song._id];
        return next;
      });
    }
  };

  const handleRemoveCached = async (songId, title) => {
    setNotice('');
    await removeAudioOffline(songId);
    await loadOfflineState();
    setNotice(`Removed "${title}" from IndexedDB offline cache.`);
  };

  const handleDownloadAll = async () => {
    if (availableToDownload.length === 0) return;
    if (!isOnline) {
      setNotice('You are offline. Connect to download remaining songs into IndexedDB.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setNotice('');
    setBatchProgress({
      done: 0,
      total: availableToDownload.length,
      currentTitle: availableToDownload[0]?.title || ''
    });

    try {
      const result = await syncAllSongsOffline(
        availableToDownload,
        (done, total, song) => {
          setBatchProgress({
            done,
            total,
            currentTitle: song?.title || ''
          });
        },
        { signal: controller.signal }
      );
      await loadOfflineState();
      if (controller.signal.aborted) {
        setNotice(`Download paused (${result.cachedCount} songs cached in IndexedDB).`);
      } else {
        setNotice(`Offline sync complete: ${result.cachedCount} cached${result.failedCount ? `, ${result.failedCount} skipped` : ''}.`);
      }
    } finally {
      abortControllerRef.current = null;
      setBatchProgress(null);
    }
  };

  const handleCancelBatch = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleClearStudioCache = async () => {
    const removed = await clearAllOfflineAudio({ includeLocal: false });
    setConfirmClear(false);
    await loadOfflineState();
    setNotice(
      removed > 0
        ? `Cleared ${removed} cached studio track${removed === 1 ? '' : 's'} from IndexedDB.`
        : 'No cached studio downloads to clear.'
    );
  };

  const handlePlayAllOffline = () => {
    if (cachedSongs.length === 0) return;
    playTrack(cachedSongs[0], cachedSongs);
  };

  const handlePrepareFullOffline = async () => {
    if (!isOnline) {
      setNotice('Already offline — all cached tracks, playlists, and app pages remain available locally.');
      return;
    }
    setPreparingAll(true);
    setNotice('');
    try {
      const res = await warmOfflineCache(api, { force: true, cacheAllAudio: true });
      await loadOfflineState();
      setNotice(
        `100% Offline package synced (${res?.songsCached || 0} new audio tracks, ${res?.assetsCached || 0} artwork/shell assets).`
      );
    } catch {
      setNotice('Offline preparation finished using cached data.');
    } finally {
      setPreparingAll(false);
    }
  };

  const quotaPct = storageInfo.quotaBytes > 0
    ? Math.min(100, Math.max(2, (storageInfo.totalBytes / storageInfo.quotaBytes) * 100))
    : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Storage & Offline Readiness Overview */}
      <div style={{
        background: 'linear-gradient(135deg, #161616, #101914)',
        border: '1px solid #26352a',
        borderRadius: '14px',
        padding: '20px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
              <h3 style={{ fontSize: '20px', margin: 0 }}>Offline Download Manager</h3>
              <span style={{
                padding: '3px 10px',
                borderRadius: '12px',
                fontSize: '12px',
                fontWeight: '700',
                background: isOnline ? '#1db95422' : '#f39c1222',
                color: isOnline ? '#1db954' : '#f39c12',
                border: isOnline ? '1px solid #1db95455' : '1px solid #f39c1255'
              }}>
                {isOnline ? 'Online · IndexedDB Sync Ready' : 'Offline Mode · Playing from IndexedDB'}
              </span>
              {readiness && (
                <span style={{
                  padding: '3px 10px',
                  borderRadius: '12px',
                  fontSize: '12px',
                  fontWeight: '700',
                  background: readiness.isFullyReady ? '#1db95422' : '#262626',
                  color: readiness.isFullyReady ? '#1db954' : '#ccc',
                  border: readiness.isFullyReady ? '1px solid #1db95455' : '1px solid #383838'
                }}>
                  {readiness.isFullyReady
                    ? '✓ 100% Offline Ready'
                    : `Offline Ready: ${readiness.audioPercent}%`}
                </span>
              )}
            </div>
            <p style={{ color: '#999', fontSize: '13px', margin: 0 }}>
              App shell, playlists, listening stats, artwork, and cached audio work with zero network dependency.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {isOnline && (
              <button
                type="button"
                onClick={handlePrepareFullOffline}
                disabled={preparingAll}
                style={{
                  padding: '9px 14px',
                  background: preparingAll ? '#222' : '#1b2e22',
                  color: '#1db954',
                  border: '1px solid #1db95466',
                  borderRadius: '8px',
                  fontWeight: '700',
                  fontSize: '13px',
                  cursor: preparingAll ? 'not-allowed' : 'pointer'
                }}
              >
                {preparingAll ? 'Syncing Offline...' : '⚡ Prepare 100% Offline'}
              </button>
            )}
            {cachedSongs.length > 0 && (
              <button
                type="button"
                onClick={handlePlayAllOffline}
                style={{
                  padding: '9px 15px',
                  background: '#1db954',
                  color: '#000',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: '700',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                ▶ Play Offline ({cachedSongs.length})
              </button>
            )}

            {batchProgress ? (
              <button
                type="button"
                onClick={handleCancelBatch}
                style={{
                  padding: '9px 15px',
                  background: '#f39c12',
                  color: '#000',
                  border: 'none',
                  borderRadius: '8px',
                  fontWeight: '700',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                ⏹ Cancel ({batchProgress.done}/{batchProgress.total})
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDownloadAll}
                disabled={availableToDownload.length === 0}
                style={{
                  padding: '9px 15px',
                  background: availableToDownload.length === 0 ? '#222' : '#262626',
                  color: availableToDownload.length === 0 ? '#666' : '#fff',
                  border: '1px solid #383838',
                  borderRadius: '8px',
                  fontWeight: '600',
                  fontSize: '13px',
                  cursor: availableToDownload.length === 0 ? 'not-allowed' : 'pointer'
                }}
              >
                📥 Download All ({availableToDownload.length})
              </button>
            )}

            {storageInfo.studioCount > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                style={{
                  padding: '9px 14px',
                  background: '#2a1818',
                  color: '#e74c3c',
                  border: '1px solid #e74c3c44',
                  borderRadius: '8px',
                  fontWeight: '600',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                Clear Cache
              </button>
            )}

            {confirmClear && (
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleClearStudioCache}
                  style={{
                    padding: '9px 12px',
                    background: '#e74c3c',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  Confirm Clear ({storageInfo.studioCount})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  style={{
                    padding: '9px 12px',
                    background: '#222',
                    color: '#ccc',
                    border: '1px solid #333',
                    borderRadius: '8px',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Storage Metrics */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '12px',
          marginTop: '16px'
        }}>
          <div style={{ background: '#111', border: '1px solid #242424', borderRadius: '10px', padding: '12px' }}>
            <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>CACHED IN INDEXEDDB</div>
            <div style={{ fontSize: '20px', fontWeight: '700', color: '#1db954' }}>
              {storageInfo.cachedCount} {storageInfo.cachedCount === 1 ? 'track' : 'tracks'}
            </div>
            <div style={{ fontSize: '11px', color: '#777', marginTop: '2px' }}>
              {storageInfo.studioCount} studio · {storageInfo.deviceCount} device
            </div>
          </div>

          <div style={{ background: '#111', border: '1px solid #242424', borderRadius: '10px', padding: '12px' }}>
            <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>AUDIO CACHE SIZE</div>
            <div style={{ fontSize: '20px', fontWeight: '700', color: '#fff' }}>
              {formatBytes(storageInfo.totalBytes)}
            </div>
            <div style={{ fontSize: '11px', color: '#777', marginTop: '2px' }}>
              Stored locally in browser
            </div>
          </div>

          <div style={{ background: '#111', border: '1px solid #242424', borderRadius: '10px', padding: '12px' }}>
            <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>BROWSER STORAGE QUOTA</div>
            <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff', marginBottom: '6px' }}>
              {storageInfo.quotaBytes > 0
                ? `${formatBytes(storageInfo.usageBytes)} / ${formatBytes(storageInfo.quotaBytes)}`
                : `${formatBytes(storageInfo.usageBytes)} used`}
            </div>
            <div style={{ width: '100%', height: '6px', background: '#222', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{
                width: `${quotaPct}%`,
                height: '100%',
                background: '#1db954',
                borderRadius: '3px',
                transition: 'width 0.3s ease'
              }} />
            </div>
          </div>
        </div>

        {/* Batch Download Progress */}
        {batchProgress && (
          <div style={{ marginTop: '14px', background: '#111', border: '1px solid #1db95444', borderRadius: '10px', padding: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
              <span style={{ color: '#1db954', fontWeight: '600' }}>
                Downloading: {batchProgress.currentTitle}
              </span>
              <span style={{ color: '#ccc' }}>
                {batchProgress.done} / {batchProgress.total}
              </span>
            </div>
            <div style={{ width: '100%', height: '6px', background: '#222', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{
                width: `${batchProgress.total ? (batchProgress.done / batchProgress.total) * 100 : 0}%`,
                height: '100%',
                background: '#1db954',
                transition: 'width 0.2s ease'
              }} />
            </div>
          </div>
        )}
      </div>

      {notice && (
        <div style={{
          background: '#1db95418',
          border: '1px solid #1db95444',
          color: '#1db954',
          padding: '10px 14px',
          borderRadius: '10px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '13px'
        }}>
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} style={{ background: 'none', border: 'none', color: '#1db954', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search offline or available tracks..."
          style={{ flex: '1 1 240px', maxWidth: '420px' }}
        />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: `All (${filteredCached.length + filteredAvailable.length})` },
            { id: 'cached', label: `Cached (${filteredCached.length})` },
            { id: 'available', label: `Available (${filteredAvailable.length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              style={{
                padding: '8px 14px',
                borderRadius: '18px',
                border: filterMode === tab.id ? '1px solid #1db954' : '1px solid #333',
                background: filterMode === tab.id ? '#1db95422' : '#1a1a1a',
                color: filterMode === tab.id ? '#1db954' : '#ddd',
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Cached Tracks Section */}
      {filterMode !== 'available' && (
        <div>
          <h4 style={{ fontSize: '16px', marginBottom: '12px', color: '#fff' }}>
            ✓ Saved in IndexedDB ({filteredCached.length})
          </h4>
          {loading ? (
            <p style={{ color: '#888' }}>Reading IndexedDB cache...</p>
          ) : filteredCached.length === 0 ? (
            <div style={{
              background: '#111',
              border: '1px solid #222',
              borderRadius: '12px',
              padding: '24px',
              textAlign: 'center',
              color: '#888'
            }}>
              No cached songs in IndexedDB yet. Cache any track below to listen 100% offline.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '8px' }}>
              {filteredCached.map((song) => {
                const isCurrent = currentTrack?._id === song._id;
                return (
                  <div
                    key={song.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                      padding: '12px 16px',
                      background: isCurrent ? '#1db9541f' : '#111',
                      border: isCurrent ? '1px solid #1db954' : '1px solid #222',
                      borderRadius: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '220px' }}>
                      {song.coverImage ? (
                        <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '42px', height: '42px', borderRadius: '6px', objectFit: 'cover' }} />
                      ) : (
                        <div style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '6px',
                          background: '#1db95422',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '18px'
                        }}>
                          {song.isLocal ? '📱' : '🎵'}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => playTrack(song, cachedSongs)}
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '50%',
                          border: 'none',
                          background: '#1db954',
                          color: '#000',
                          fontSize: '15px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                          flexShrink: 0
                        }}
                      >
                        {isCurrent && isPlaying ? '⏸' : '▶'}
                      </button>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: '700', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {song.title}
                        </div>
                        <div style={{ fontSize: '12px', color: '#888' }}>
                          {song.artistName} · {formatBytes(song.size)} · {formatSavedDate(song.savedAt)}
                          <span style={{ color: '#1db954', marginLeft: '8px' }}>● Ready Offline</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setPlaylistTarget(song)}
                        title="Add downloaded track to custom playlist"
                        style={{
                          padding: '7px 11px',
                          background: '#222',
                          color: '#fff',
                          border: '1px solid #333',
                          borderRadius: '6px',
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                      >
                        ＋ Playlist
                      </button>
                      {!song.isLocal && (
                        <button
                          type="button"
                          onClick={() => downloadSongFile(song)}
                          title="Export audio file to device"
                          style={{
                            padding: '7px 12px',
                            background: '#222',
                            color: '#fff',
                            border: '1px solid #333',
                            borderRadius: '6px',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                        >
                          ⬇ Export
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveCached(song.id, song.title)}
                        style={{
                          padding: '7px 12px',
                          background: '#2a1818',
                          color: '#e74c3c',
                          border: '1px solid #e74c3c44',
                          borderRadius: '6px',
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Available Catalog Tracks to Cache */}
      {filterMode !== 'cached' && (
        <div>
          <h4 style={{ fontSize: '16px', marginBottom: '12px', color: '#fff' }}>
            ☁ Available to Cache Offline ({filteredAvailable.length})
          </h4>
          {filteredAvailable.length === 0 ? (
            <div style={{
              background: '#111',
              border: '1px solid #222',
              borderRadius: '12px',
              padding: '20px',
              textAlign: 'center',
              color: '#888'
            }}>
              All catalog tracks are already cached in IndexedDB!
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '8px' }}>
              {filteredAvailable.map((song) => {
                const isCaching = Boolean(activeDownloads[song._id]);
                const isCurrent = currentTrack?._id === song._id;
                return (
                  <div
                    key={song._id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                      padding: '12px 16px',
                      background: isCurrent ? '#1db9541f' : '#111',
                      border: isCurrent ? '1px solid #1db954' : '1px solid #222',
                      borderRadius: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '220px' }}>
                      {song.coverImage ? (
                        <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '42px', height: '42px', borderRadius: '6px', objectFit: 'cover' }} />
                      ) : (
                        <div style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '6px',
                          background: '#222',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '18px'
                        }}>
                          🎵
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => playTrack(song, effectiveCatalog)}
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '50%',
                          border: 'none',
                          background: '#262626',
                          color: '#fff',
                          fontSize: '15px',
                          cursor: 'pointer',
                          flexShrink: 0
                        }}
                      >
                        {isCurrent && isPlaying ? '⏸' : '▶'}
                      </button>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: '700', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {song.title}
                        </div>
                        <div style={{ fontSize: '12px', color: '#888' }}>
                          {song.artistName || 'Unknown Artist'} · {song.genre || 'music'}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setPlaylistTarget(song)}
                        title="Add track to custom playlist"
                        style={{
                          padding: '8px 12px',
                          background: '#222',
                          color: '#fff',
                          border: '1px solid #333',
                          borderRadius: '8px',
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                      >
                        ＋ Playlist
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCacheOne(song)}
                        disabled={isCaching}
                        style={{
                          padding: '8px 14px',
                          background: isCaching ? '#222' : '#1db954',
                          color: isCaching ? '#aaa' : '#000',
                          border: 'none',
                          borderRadius: '8px',
                          fontWeight: '700',
                          fontSize: '12px',
                          cursor: isCaching ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isCaching ? 'Caching...' : '📥 Cache Offline'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {playlistTarget && (
        <AddToPlaylistModal
          song={playlistTarget}
          onClose={() => setPlaylistTarget(null)}
        />
      )}
    </div>
  );
}
