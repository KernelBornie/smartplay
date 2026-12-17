import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { resolveAssetUrl } from '../config';
import AddToPlaylistModal from '../components/AddToPlaylistModal';
import ShareModal from '../components/ShareModal';
import {
  FALLBACK_PODCASTS,
  getCachedCatalog,
  getOfflineSongIds,
  fetchAndCacheSongOffline,
  removeAudioOffline,
  downloadSongFile,
  filterOutDeletedSongs
} from '../services/offlineStore';

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (!s) return '—';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function Podcasts() {
  const { user } = useAuth();
  const {
    currentTrack,
    isPlaying,
    playbackRate,
    playbackRates,
    setPlaybackRate,
    playTrack
  } = usePlayer();

  const [episodes, setEpisodes] = useState(() => {
    const cached = getCachedCatalog().filter((s) => s.mediaType === 'podcast');
    let catalogInitialized = false;
    try { catalogInitialized = localStorage.getItem('smartplay_catalog_initialized_v1') === '1'; } catch {}
    if (cached.length > 0 || catalogInitialized) return cached;
    return filterOutDeletedSongs(FALLBACK_PODCASTS);
  });
  const [shows, setShows] = useState([]);
  const [categories, setCategories] = useState([
    'Music & Culture',
    'Tech & Coding',
    'Talk & Stories',
    'Faith & Wellness',
    'News & Business',
    'Comedy & Entertainment'
  ]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedShow, setSelectedShow] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [offlineIds, setOfflineIds] = useState(new Set());
  const [savingId, setSavingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);

  const refreshOfflineIds = async () => {
    const ids = await getOfflineSongIds();
    setOfflineIds(ids);
  };

  const loadPodcasts = async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/podcasts');
      const data = res.data?.data;
      if (data && Array.isArray(data.episodes)) {
        setEpisodes(filterOutDeletedSongs(data.episodes));
        setShows(Array.isArray(data.shows) ? data.shows : []);
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories);
        }
      }
    } catch {
      const cached = getCachedCatalog().filter((s) => s.mediaType === 'podcast');
      let catalogInitialized = false;
      try { catalogInitialized = localStorage.getItem('smartplay_catalog_initialized_v1') === '1'; } catch {}
      const list = (cached.length > 0 || catalogInitialized) ? cached : filterOutDeletedSongs(FALLBACK_PODCASTS);
      setEpisodes(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshOfflineIds();
    loadPodcasts();

    const onCacheUpdate = () => refreshOfflineIds();
    const onSongsUpdated = () => loadPodcasts();
    const onSongsDeleted = (e) => {
      const deletedSet = new Set((Array.isArray(e?.detail?.ids) ? e.detail.ids : []).map(String));
      if (deletedSet.size > 0) {
        setEpisodes((prev) => prev.filter((ep) => ep && !deletedSet.has(String(ep._id || ''))));
      }
      refreshOfflineIds();
    };
    window.addEventListener('smartplay:offline-cache-updated', onCacheUpdate);
    window.addEventListener('smartplay:songs-updated', onSongsUpdated);
    window.addEventListener('smartplay:songs-deleted', onSongsDeleted);
    return () => {
      window.removeEventListener('smartplay:offline-cache-updated', onCacheUpdate);
      window.removeEventListener('smartplay:songs-updated', onSongsUpdated);
      window.removeEventListener('smartplay:songs-deleted', onSongsDeleted);
    };
  }, []);

  const derivedShows = useMemo(() => {
    if (shows.length > 0 && selectedCategory === 'all' && !searchQuery.trim()) {
      return shows;
    }
    const map = new Map();
    episodes.forEach((ep) => {
      const name = ep.showName || ep.album || `${ep.artistName || 'SmartPlay'} Show`;
      if (!map.has(name)) {
        map.set(name, {
          showName: name,
          hostName: ep.artistName || 'Unknown Host',
          category: ep.category || 'Music & Culture',
          coverImage: ep.coverImage || '',
          description: ep.description || '',
          episodeCount: 1,
          totalPlays: ep.plays || 0
        });
      } else {
        const cur = map.get(name);
        cur.episodeCount += 1;
        cur.totalPlays += ep.plays || 0;
      }
    });
    return Array.from(map.values());
  }, [shows, episodes, selectedCategory, searchQuery]);

  const allCategoryTabs = useMemo(() => {
    const set = new Set(categories);
    episodes.forEach((ep) => {
      if (ep.category) set.add(ep.category);
    });
    return ['all', ...Array.from(set)];
  }, [categories, episodes]);

  const filteredEpisodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return episodes.filter((ep) => {
      if (selectedCategory !== 'all' && (ep.category || 'Music & Culture').toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }
      if (selectedShow && (ep.showName || ep.album || '') !== selectedShow) {
        return false;
      }
      if (!q) return true;
      return (
        (ep.title || '').toLowerCase().includes(q) ||
        (ep.artistName || '').toLowerCase().includes(q) ||
        (ep.showName || '').toLowerCase().includes(q) ||
        (ep.category || '').toLowerCase().includes(q) ||
        (ep.description || '').toLowerCase().includes(q)
      );
    });
  }, [episodes, selectedCategory, selectedShow, searchQuery]);

  const handleToggleOffline = async (ep) => {
    setSavingId(ep._id);
    setNotice('');
    try {
      if (offlineIds.has(ep._id)) {
        await removeAudioOffline(ep._id);
      } else {
        await fetchAndCacheSongOffline(ep);
      }
      await refreshOfflineIds();
    } catch (err) {
      setNotice(err?.message || 'Connect to the internet to cache new podcast episodes.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDownload = async (ep) => {
    setDownloadingId(ep._id);
    try {
      await downloadSongFile(ep);
      await refreshOfflineIds();
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div style={{ maxWidth: '1160px', margin: '0 auto', color: '#fff', display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* Hero Banner */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(155, 89, 182, 0.22), #101010)',
        border: '1px solid #2e2438',
        borderRadius: '18px',
        padding: '24px 28px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <span style={{
            display: 'inline-block',
            padding: '4px 10px',
            borderRadius: '12px',
            background: '#9b59b622',
            color: '#d2a8ff',
            fontSize: '11px',
            fontWeight: '700',
            marginBottom: '8px'
          }}>
            PODCAST STUDIO · 100% OFFLINE READY
          </span>
          <h2 style={{ fontSize: '30px', margin: '0 0 6px' }}>Podcasts &amp; Creator Shows</h2>
          <p style={{ color: '#aaa', fontSize: '14px', margin: 0 }}>
            Listen to talk shows, tech deep-dives, and studio sessions with variable speed ({playbackRate}x) and offline downloads.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#171717', border: '1px solid #2c2c2c', borderRadius: '18px', padding: '4px 8px' }}>
            <span style={{ fontSize: '11px', color: '#888', paddingRight: '4px' }}>Speed:</span>
            {(playbackRates || [0.75, 1, 1.25, 1.5, 2]).map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                style={{
                  padding: '4px 8px',
                  borderRadius: '12px',
                  border: 'none',
                  background: playbackRate === rate ? '#bb86fc' : 'transparent',
                  color: playbackRate === rate ? '#000' : '#bbb',
                  fontSize: '11px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                {rate}x
              </button>
            ))}
          </div>

          <Link
            to={user ? '/upload?type=podcast' : '/login'}
            style={{
              padding: '10px 18px',
              background: '#1db954',
              color: '#000',
              borderRadius: '22px',
              fontWeight: 'bold',
              fontSize: '13px',
              textDecoration: 'none'
            }}
          >
            + Publish Episode
          </Link>
        </div>
      </div>

      {notice && (
        <div style={{ background: '#f39c1222', border: '1px solid #f39c1244', color: '#f39c12', padding: '10px 14px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} style={{ background: 'none', border: 'none', color: '#f39c12', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Search + Category Pills */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <input
          type="text"
          placeholder="Search episodes, podcast shows, hosts, or topics..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: '100%',
            padding: '12px 16px',
            background: '#141414',
            border: '1px solid #2b2b2b',
            borderRadius: '12px',
            color: '#fff',
            fontSize: '14px'
          }}
        />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {allCategoryTabs.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setSelectedShow('');
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: '18px',
                  border: active ? '1px solid #bb86fc' : '1px solid #2e2e2e',
                  background: active ? '#9b59b633' : '#161616',
                  color: active ? '#e2c4ff' : '#ccc',
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                {cat === 'all' ? 'All Categories' : cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Featured Shows Shelf */}
      {derivedShows.length > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '18px' }}>🎙️ Featured Shows ({derivedShows.length})</h3>
            {selectedShow && (
              <button
                type="button"
                onClick={() => setSelectedShow('')}
                style={{ background: '#222', color: '#ddd', border: '1px solid #333', borderRadius: '14px', padding: '5px 12px', fontSize: '12px', cursor: 'pointer' }}
              >
                Show All Episodes ✕
              </button>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '14px' }}>
            {derivedShows.map((show) => {
              const active = selectedShow === show.showName;
              return (
                <button
                  key={show.showName}
                  type="button"
                  onClick={() => setSelectedShow(active ? '' : show.showName)}
                  style={{
                    textAlign: 'left',
                    background: active ? '#1e1628' : '#131313',
                    border: active ? '1px solid #bb86fc' : '1px solid #262626',
                    borderRadius: '14px',
                    padding: '14px',
                    cursor: 'pointer',
                    color: '#fff',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                    {show.coverImage ? (
                      <img src={resolveAssetUrl(show.coverImage)} alt="" style={{ width: '52px', height: '52px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: '52px', height: '52px', borderRadius: '10px', background: '#9b59b622', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px', flexShrink: 0 }}>
                        🎙️
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: '700', fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {show.showName}
                      </div>
                      <div style={{ color: '#999', fontSize: '12px' }}>Hosted by {show.hostName}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#bb86fc' }}>
                    <span>{show.category}</span>
                    <span>{show.episodeCount} ep{show.episodeCount === 1 ? '' : 's'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Episodes List */}
      <div>
        <h3 style={{ margin: '0 0 12px', fontSize: '18px' }}>
          {selectedShow ? `${selectedShow} · Episodes (${filteredEpisodes.length})` : `Latest Episodes (${filteredEpisodes.length})`}
        </h3>

        {loading && episodes.length === 0 ? (
          <p style={{ color: '#888' }}>Loading podcasts...</p>
        ) : filteredEpisodes.length === 0 ? (
          <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '32px', textAlign: 'center', color: '#888' }}>
            <p style={{ marginBottom: '12px' }}>No podcast episodes match your filter yet.</p>
            <Link to="/upload?type=podcast" style={{ color: '#1db954', fontWeight: 'bold' }}>
              Publish the first episode →
            </Link>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filteredEpisodes.map((ep) => {
              const isCurrent = currentTrack?._id === ep._id;
              const isOffline = offlineIds.has(ep._id);
              return (
                <div
                  key={ep._id}
                  style={{
                    background: isCurrent ? '#1a1524' : '#121212',
                    border: isCurrent ? '1px solid #bb86fc' : '1px solid #242424',
                    borderRadius: '14px',
                    padding: '16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '14px'
                  }}
                >
                  <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', flex: '1 1 320px', minWidth: 0 }}>
                    {ep.coverImage ? (
                      <img src={resolveAssetUrl(ep.coverImage)} alt="" style={{ width: '64px', height: '64px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: '64px', height: '64px', borderRadius: '10px', background: '#9b59b622', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', flexShrink: 0 }}>
                        🎙️
                      </div>
                    )}

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '10px', background: '#9b59b622', color: '#d2a8ff', fontSize: '11px', fontWeight: '700' }}>
                          {ep.showName || ep.album || 'Podcast'} · Ep {ep.episodeNumber || 1}
                        </span>
                        {ep.category && (
                          <span style={{ fontSize: '11px', color: '#999' }}>{ep.category}</span>
                        )}
                        {isOffline && (
                          <span style={{ fontSize: '11px', color: '#1db954', fontWeight: '700' }}>● Offline Ready</span>
                        )}
                      </div>

                      <div style={{ fontWeight: '700', fontSize: '16px', color: '#fff', marginBottom: '4px' }}>
                        {ep.title}
                      </div>

                      {ep.description && (
                        <div style={{ color: '#aaa', fontSize: '13px', lineHeight: '1.45', marginBottom: '6px' }}>
                          {ep.description}
                        </div>
                      )}

                      <div style={{ color: '#888', fontSize: '12px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <span>Host: {ep.artistName || 'SmartPlay Creator'}</span>
                        <span>· ⏱ {formatDuration(ep.duration)}</span>
                        <span>· ▶ {ep.plays || 0} listens</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => playTrack(ep, filteredEpisodes)}
                      style={{
                        padding: '9px 16px',
                        background: isCurrent && isPlaying ? '#bb86fc' : '#1db954',
                        color: '#000',
                        border: 'none',
                        borderRadius: '20px',
                        fontWeight: 'bold',
                        fontSize: '13px',
                        cursor: 'pointer'
                      }}
                    >
                      {isCurrent && isPlaying ? '⏸ Pause' : '▶ Listen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleOffline(ep)}
                      disabled={savingId === ep._id}
                      style={{
                        padding: '8px 12px',
                        background: isOffline ? '#1db95422' : '#202020',
                        color: isOffline ? '#1db954' : '#fff',
                        border: isOffline ? '1px solid #1db954' : '1px solid #333',
                        borderRadius: '8px',
                        fontSize: '12px',
                        cursor: 'pointer'
                      }}
                    >
                      {savingId === ep._id ? 'Saving...' : isOffline ? '✓ Offline' : '📥 Save Offline'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(ep)}
                      disabled={downloadingId === ep._id}
                      style={{
                        padding: '8px 12px',
                        background: '#3498db',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '8px',
                        fontSize: '12px',
                        cursor: 'pointer'
                      }}
                    >
                      {downloadingId === ep._id ? '...' : '⬇'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlaylistTarget(ep)}
                      style={{
                        padding: '8px 12px',
                        background: '#202020',
                        color: '#fff',
                        border: '1px solid #333',
                        borderRadius: '8px',
                        fontSize: '12px',
                        cursor: 'pointer'
                      }}
                    >
                      + Playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareTarget(ep)}
                      style={{
                        padding: '8px 10px',
                        background: '#202020',
                        color: '#1db954',
                        border: '1px solid #1db95455',
                        borderRadius: '8px',
                        fontSize: '12px',
                        cursor: 'pointer'
                      }}
                    >
                      🔗
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AddToPlaylistModal song={playlistTarget} onClose={() => setPlaylistTarget(null)} />
      <ShareModal item={shareTarget} type="track" onClose={() => setShareTarget(null)} />
    </div>
  );
}
