import { useState, useEffect, useRef } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import MotionBackground from '../components/MotionBackground';
import AddToPlaylistModal from '../components/AddToPlaylistModal';
import ShareModal from '../components/ShareModal';
import { PWAInstallBanner } from '../components/PWAComponents';
import { resolveAssetUrl } from '../config';
import {
  saveCatalogCache,
  getCachedCatalog,
  getOfflineSongIds,
  fetchAndCacheSongOffline,
  syncAllSongsOffline,
  downloadSongFile,
  getLocalSongs,
  importLocalAudioFiles,
  filterOutDeletedSongs
} from '../services/offlineStore';

export default function Home() {
  const { user } = useAuth();
  const { playTrack, currentTrack, isPlaying } = usePlayer();
  const [trending, setTrending] = useState([]);
  const [topCharts, setTopCharts] = useState([]);
  const [localSongs, setLocalSongs] = useState(() => getLocalSongs());
  const [loadingCharts, setLoadingCharts] = useState(true);
  const [playingMood, setPlayingMood] = useState(null);
  const [moodNotice, setMoodNotice] = useState('');
  const [offlineIds, setOfflineIds] = useState(new Set());
  const [savingId, setSavingId] = useState(null);
  const [syncProgress, setSyncProgress] = useState(null);
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);
  const deviceFileInputRef = useRef(null);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'Good Morning';
    if (hour >= 12 && hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const refreshOfflineIds = async () => {
    const ids = await getOfflineSongIds();
    setOfflineIds(ids);
  };

  useEffect(() => {
    refreshOfflineIds();

    api.get('/api/music/songs/trending?limit=6')
      .then(r => {
        const list = Array.isArray(r.data?.data) ? filterOutDeletedSongs(r.data.data) : [];
        if (!r.data?._offlineFallback || list.length > 0) {
          setTrending(list);
        } else {
          setTrending(getCachedCatalog().slice(0, 6));
        }
      })
      .catch(() => setTrending(getCachedCatalog().slice(0, 6)));

    api.get('/api/music/songs/charts')
      .then(r => {
        const list = Array.isArray(r.data?.data) ? filterOutDeletedSongs(r.data.data) : [];
        if (!r.data?._offlineFallback || list.length > 0) {
          setTopCharts(list);
          saveCatalogCache(list);
        } else {
          setTopCharts(getCachedCatalog());
        }
      })
      .catch(() => setTopCharts(getCachedCatalog()))
      .finally(() => setLoadingCharts(false));

    const onCacheUpdate = () => refreshOfflineIds();
    const onSongsDeleted = (e) => {
      const deletedSet = new Set((Array.isArray(e?.detail?.ids) ? e.detail.ids : []).map(String));
      if (deletedSet.size > 0) {
        setTrending((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
        setTopCharts((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
        setLocalSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
      }
      refreshOfflineIds();
    };
    window.addEventListener('smartplay:offline-cache-updated', onCacheUpdate);
    window.addEventListener('smartplay:songs-deleted', onSongsDeleted);
    return () => {
      window.removeEventListener('smartplay:offline-cache-updated', onCacheUpdate);
      window.removeEventListener('smartplay:songs-deleted', onSongsDeleted);
    };
  }, []);

  const handlePlaySong = (song, list) => {
    if (song?._id) {
      playTrack(song, list);
    }
  };

  const handleSaveOffline = async (e, song) => {
    e.stopPropagation();
    setSavingId(song._id);
    try {
      await fetchAndCacheSongOffline(song);
      await refreshOfflineIds();
    } catch {
      setMoodNotice(`Could not cache "${song.title}" while offline.`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDownload = async (e, song) => {
    e.stopPropagation();
    try {
      await downloadSongFile(song);
      await refreshOfflineIds();
    } catch {
      setMoodNotice(`Download failed for "${song.title}".`);
    }
  };

  const handleSyncAll = async () => {
    const all = topCharts.length > 0 ? topCharts : trending;
    if (all.length === 0) return;
    setSyncProgress({ done: 0, total: all.length });
    await syncAllSongsOffline(all, (done, total) => setSyncProgress({ done, total }));
    await refreshOfflineIds();
    setSyncProgress(null);
  };

  const handleDeviceFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const imported = await importLocalAudioFiles(fileList);
      const updated = getLocalSongs();
      setLocalSongs(updated);
      await refreshOfflineIds();
      if (imported.length === 0) {
        setMoodNotice('No supported audio or video files selected (MP3, WAV, M4A, MP4, WEBM, MOV, MKV).');
      } else {
        playTrack(imported[0], updated);
      }
    } catch {
      setMoodNotice('Could not read audio or video files from this device.');
    }
  };

  const playMood = async (mood) => {
    setPlayingMood(mood);
    setMoodNotice('');
    try {
      const res = await api.get(`/api/music/songs?genre=${mood}&limit=10`);
      const songs = res.data?.data || [];
      if (songs.length > 0) {
        handlePlaySong(songs[0], songs);
      } else {
        const cachedMatches = getCachedCatalog().filter(s => (s.genre || '').toLowerCase() === mood.toLowerCase());
        if (cachedMatches.length > 0) {
          handlePlaySong(cachedMatches[0], cachedMatches);
        } else {
          setMoodNotice(`No "${mood}" songs found yet. Play from Library or upload a ${mood} track!`);
        }
      }
    } catch {
      const cachedMatches = getCachedCatalog().filter(s => (s.genre || '').toLowerCase() === mood.toLowerCase());
      if (cachedMatches.length > 0) {
        handlePlaySong(cachedMatches[0], cachedMatches);
      } else {
        setMoodNotice(`No offline "${mood}" songs cached yet.`);
      }
    } finally {
      setPlayingMood(null);
    }
  };

  const moodIcons = {
    chill: '😌',
    coding: '💻',
    workout: '🏋️',
    driving: '🚗',
    worship: '🙏',
    party: '🔥',
    heartbreak: '😢',
    sleep: '🌙'
  };

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <MotionBackground />

      <div style={{ color: '#fff', position: 'relative', zIndex: 1 }}>
        <PWAInstallBanner />

        {/* Hero Section */}
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
          style={{
            background: 'linear-gradient(135deg, #1db95422, #0a0a0a)',
            borderRadius: '20px',
            padding: '32px',
            marginBottom: '32px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px'
          }}>
          <div>
            <h1 style={{ fontSize: '36px', marginBottom: '8px' }}>
              👋 {getGreeting()}, {user?.username || 'Guest'}
            </h1>
            <p style={{ color: '#888', fontSize: '16px' }}>
              {user ? 'Continue your musical journey' : 'Discover your sound — online or 100% offline'}
            </p>
            <div style={{ display: 'flex', gap: '16px', marginTop: '16px', color: '#aaa', flexWrap: 'wrap', alignItems: 'center' }}>
              <Link to="/downloads" style={{ color: '#1db954', fontWeight: '600', textDecoration: 'none' }}>
                📥 {offlineIds.size} songs ready offline · Manage →
              </Link>
              <button
                onClick={handleSyncAll}
                disabled={!!syncProgress}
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
                {syncProgress ? `Syncing ${syncProgress.done}/${syncProgress.total}...` : '📥 Save All Songs Offline'}
              </button>
              <button
                onClick={() => deviceFileInputRef.current?.click()}
                style={{
                  padding: '8px 16px',
                  background: '#222',
                  color: '#fff',
                  border: '1px solid #333',
                  borderRadius: '20px',
                  fontWeight: 'bold',
                  fontSize: '13px',
                  cursor: 'pointer'
                }}
              >
                📱 Play Audio / Video
              </button>
              <Link
                to="/podcasts"
                style={{
                  padding: '8px 16px',
                  background: '#222',
                  color: '#bb86fc',
                  border: '1px solid #9b59b655',
                  borderRadius: '20px',
                  fontWeight: 'bold',
                  fontSize: '13px',
                  textDecoration: 'none'
                }}
              >
                🎙️ Podcasts
              </Link>
              <Link
                to="/live"
                style={{
                  padding: '8px 16px',
                  background: '#e74c3c22',
                  color: '#ff6b6b',
                  border: '1px solid #e74c3c55',
                  borderRadius: '20px',
                  fontWeight: 'bold',
                  fontSize: '13px',
                  textDecoration: 'none'
                }}
              >
                🔴 Live Streams
              </Link>
              <Link
                to="/pricing"
                style={{
                  padding: '8px 16px',
                  background: '#222',
                  color: '#1db954',
                  border: '1px solid #1db95455',
                  borderRadius: '20px',
                  fontWeight: 'bold',
                  fontSize: '13px',
                  textDecoration: 'none'
                }}
              >
                💎 Plans &amp; Premium
              </Link>
              <input
                ref={deviceFileInputRef}
                type="file"
                multiple
                accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.wma,.mp4,.m4v,.mov,.mkv,.avi,.ogv,.3gp"
                onChange={(e) => {
                  handleDeviceFiles(e.target.files);
                  e.target.value = '';
                }}
                style={{ display: 'none' }}
              />
            </div>
          </div>
          {!user && (
            <Link to="/register" style={{
              padding: '14px 32px',
              background: '#1db954',
              color: '#000',
              borderRadius: '30px',
              fontWeight: 'bold',
              textDecoration: 'none'
            }}>
              Get Started Free
            </Link>
          )}
        </motion.div>

        {moodNotice && (
          <div style={{ background: '#f39c1222', color: '#f39c12', padding: '12px 16px', borderRadius: '10px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{moodNotice}</span>
            <button onClick={() => setMoodNotice('')} style={{ background: 'none', border: 'none', color: '#f39c12', cursor: 'pointer' }}>✕</button>
          </div>
        )}

        {/* Local Device Songs Section */}
        {localSongs.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ marginBottom: '32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <h3 style={{ margin: 0 }}>📱 On This Device ({localSongs.length})</h3>
              <Link to="/library" style={{ color: '#1db954', fontSize: '13px', fontWeight: 'bold' }}>
                Manage in Library →
              </Link>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '14px' }}>
              {localSongs.slice(0, 8).map((song) => {
                const isCurrent = currentTrack?._id === song._id;
                return (
                  <motion.div
                    key={song._id}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handlePlaySong(song, localSongs)}
                    style={{
                      background: isCurrent ? '#1db95422' : '#111',
                      border: isCurrent ? '1px solid #1db954' : '1px solid #222',
                      borderRadius: '12px',
                      padding: '14px',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span style={{
                        background: '#1db954', color: '#000', borderRadius: '50%',
                        width: '36px', height: '36px', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', fontWeight: 'bold', fontSize: '14px', flexShrink: 0
                      }}>
                        {isCurrent && isPlaying ? '⏸' : '▶'}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {song.mediaType === 'video' ? '🎬 ' : ''}{song.title}
                        </div>
                        <div style={{ color: '#888', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {song.artistName}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Trending Section */}
        {trending.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} style={{ marginBottom: '32px' }}>
            <h3 style={{ marginBottom: '16px' }}>🔥 Trending in Lusaka</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '16px' }}>
              {trending.map((song) => {
                const isOffline = offlineIds.has(song._id);
                const isCurrent = currentTrack?._id === song._id;
                return (
                  <motion.div
                    key={song._id}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handlePlaySong(song, trending)}
                    style={{
                      background: isCurrent ? '#1db95422' : '#111',
                      border: isCurrent ? '1px solid #1db954' : '1px solid transparent',
                      borderRadius: '12px',
                      padding: '16px',
                      cursor: 'pointer',
                      transition: 'background 0.2s'
                    }}
                  >
                    <div style={{
                      width: '100%', height: '120px',
                      background: song.coverImage ? `url(${resolveAssetUrl(song.coverImage)}) center/cover no-repeat` : '#1db95433',
                      borderRadius: '8px', marginBottom: '10px', position: 'relative'
                    }}>
                      <span style={{
                        position: 'absolute', bottom: '8px', right: '8px',
                        background: '#1db954', color: '#000', borderRadius: '50%',
                        width: '32px', height: '32px', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', fontWeight: 'bold', fontSize: '14px'
                      }}>
                        {isCurrent && isPlaying ? '⏸' : '▶'}
                      </span>
                    </div>
                    <div style={{ fontWeight: 'bold' }}>{song.title}</div>
                    <div style={{ color: '#888', fontSize: '13px' }}>{song.artistName}</div>
                    <div style={{ color: '#1db954', fontSize: '12px', marginTop: '4px', marginBottom: '10px' }}>🔥 {song.plays} plays</div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        onClick={(e) => handleSaveOffline(e, song)}
                        disabled={savingId === song._id}
                        style={{
                          flex: 1, padding: '6px 8px',
                          background: isOffline ? '#1db95422' : '#222',
                          color: isOffline ? '#1db954' : '#fff',
                          border: isOffline ? '1px solid #1db954' : '1px solid #333',
                          borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                        }}
                      >
                        {savingId === song._id ? 'Saving...' : isOffline ? '✓ Offline' : '📥 Save'}
                      </button>
                      <button
                        onClick={(e) => handleDownload(e, song)}
                        style={{
                          padding: '6px 10px',
                          background: '#3498db',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                        }}
                      >
                        ⬇
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setPlaylistTarget(song);
                        }}
                        title="Add to playlist"
                        style={{
                          padding: '6px 10px',
                          background: '#222',
                          color: '#fff',
                          border: '1px solid #333',
                          borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                        }}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShareTarget(song);
                        }}
                        title="Share track"
                        style={{
                          padding: '6px 10px',
                          background: '#222',
                          color: '#1db954',
                          border: '1px solid #1db95455',
                          borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                        }}
                      >
                        🔗
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Mood Playlists */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} style={{ marginBottom: '32px' }}>
          <h3 style={{ marginBottom: '16px' }}>🎭 Mood-Based Music</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '12px' }}>
            {Object.keys(moodIcons).map(mood => (
              <motion.div
                key={mood}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => playMood(mood)}
                style={{
                  background: '#111',
                  borderRadius: '12px',
                  padding: '20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  opacity: playingMood === mood ? 0.6 : 1
                }}
              >
                <div style={{ fontSize: '36px', marginBottom: '8px' }}>
                  {playingMood === mood ? '⏳' : moodIcons[mood]}
                </div>
                <div style={{ textTransform: 'capitalize' }}>{mood}</div>
                {playingMood === mood && <div style={{ fontSize: '12px', marginTop: '4px', color: '#888' }}>Loading...</div>}
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Zambia Top 50 */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} style={{ marginBottom: '32px' }}>
          <h3 style={{ marginBottom: '16px' }}>🇿🇲 Zambia Top 50</h3>
          {loadingCharts ? (
            <div style={{ color: '#888', textAlign: 'center', padding: '20px' }}>Loading charts...</div>
          ) : topCharts.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {topCharts.map((song, i) => {
                const isOffline = offlineIds.has(song._id);
                const isCurrent = currentTrack?._id === song._id;
                return (
                  <motion.div
                    key={song._id || i}
                    whileHover={{ scale: 1.01 }}
                    onClick={() => handlePlaySong(song, topCharts)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      padding: '12px',
                      background: isCurrent ? '#1db95422' : '#111',
                      border: isCurrent ? '1px solid #1db954' : '1px solid transparent',
                      borderRadius: '8px',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ width: '30px', color: isCurrent ? '#1db954' : '#888', fontWeight: 'bold' }}>{i + 1}</div>
                    {song.coverImage ? (
                      <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '40px', height: '40px', borderRadius: '4px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '40px', height: '40px', background: '#333', borderRadius: '4px' }} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 'bold' }}>
                        {song.mediaType === 'video' ? '🎬 ' : song.mediaType === 'podcast' ? '🎙️ ' : ''}{song.title}
                      </div>
                      <div style={{ color: '#888', fontSize: '13px' }}>{song.artistName}</div>
                    </div>
                    <div style={{ color: '#1db954', fontSize: '13px' }}>🔥 {song.plays}</div>
                    <button
                      onClick={(e) => handleSaveOffline(e, song)}
                      disabled={savingId === song._id}
                      style={{
                        padding: '6px 10px',
                        background: isOffline ? '#1db95422' : '#222',
                        color: isOffline ? '#1db954' : '#fff',
                        border: isOffline ? '1px solid #1db954' : '1px solid #333',
                        borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                      }}
                    >
                      {savingId === song._id ? '...' : isOffline ? '✓ Offline' : '📥 Offline'}
                    </button>
                    <button
                      onClick={(e) => handleDownload(e, song)}
                      style={{
                        padding: '6px 10px',
                        background: '#3498db',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                      }}
                    >
                      ⬇
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlaylistTarget(song);
                      }}
                      style={{
                        padding: '6px 10px',
                        background: '#222',
                        color: '#fff',
                        border: '1px solid #333',
                        borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                      }}
                    >
                      + Playlist
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShareTarget(song);
                      }}
                      title="Share track"
                      style={{
                        padding: '6px 10px',
                        background: '#222',
                        color: '#1db954',
                        border: '1px solid #1db95455',
                        borderRadius: '6px', fontSize: '12px', cursor: 'pointer'
                      }}
                    >
                      🔗
                    </button>
                    <div style={{ color: '#1db954', fontSize: '18px' }}>{isCurrent && isPlaying ? '⏸' : '▶'}</div>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div style={{
              background: '#111',
              borderRadius: '12px',
              padding: '24px',
              textAlign: 'center',
              color: '#888'
            }}>
              <p style={{ marginBottom: '12px' }}>No songs in the charts yet.</p>
              {user && (
                <Link to="/upload" style={{ color: '#1db954', fontWeight: 'bold' }}>
                  Upload your first song →
                </Link>
              )}
            </div>
          )}
        </motion.div>
      </div>

      <AddToPlaylistModal song={playlistTarget} onClose={() => setPlaylistTarget(null)} />
      <ShareModal item={shareTarget} type="track" onClose={() => setShareTarget(null)} />
    </div>
  );
}