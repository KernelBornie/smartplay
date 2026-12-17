import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { resolveAssetUrl } from '../config';
import {
  getLocalListeningHistory,
  mergeListeningEntries,
  clearListeningHistory
} from '../services/listeningHistory';
import { isOfflineSessionToken } from '../services/offlineEngine';
import AddToPlaylistModal from './AddToPlaylistModal';

const GENRE_COLORS = ['#1db954', '#3498db', '#f39c12', '#9b59b6', '#e67e22', '#1abc9c', '#e74c3c'];

function formatListeningDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${sec}s`;
}

function formatPlayedAt(ts) {
  if (!ts) return 'Just now';
  try {
    const diffMs = Date.now() - new Date(ts).getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return 'Recently';
  }
}

export default function ListeningStatsPanel() {
  const { user } = useAuth();
  const { currentTrack, isPlaying, playTrack } = usePlayer();

  const [stats, setStats] = useState(() =>
    mergeListeningEntries(getLocalListeningHistory(user), [])
  );
  const [loading, setLoading] = useState(true);
  const [selectedGenre, setSelectedGenre] = useState('all');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [playlistTarget, setPlaylistTarget] = useState(null);

  const loadHistory = useCallback(async () => {
    const localEntries = getLocalListeningHistory(user);
    let serverHistory = [];

    if (user && !isOfflineSessionToken() && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        const res = await api.get('/api/music/songs/history/me', { _skipOfflineFallback: true });
        if (Array.isArray(res.data?.data?.history)) {
          serverHistory = res.data.data.history;
        }
      } catch {}
    }

    setStats(mergeListeningEntries(localEntries, serverHistory));
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadHistory();
    const onUpdated = () => loadHistory();
    window.addEventListener('smartplay:listening-history-updated', onUpdated);
    window.addEventListener('smartplay:songs-deleted', onUpdated);
    return () => {
      window.removeEventListener('smartplay:listening-history-updated', onUpdated);
      window.removeEventListener('smartplay:songs-deleted', onUpdated);
    };
  }, [loadHistory]);

  const handleClear = async () => {
    await clearListeningHistory(user, api);
    setConfirmClear(false);
    setSelectedGenre('all');
    await loadHistory();
  };

  const topGenre = stats.favoriteGenres[0];
  const q = search.trim().toLowerCase();

  const filteredHistory = stats.history.filter((item) => {
    const genreMatch = selectedGenre === 'all' || (item.genre || 'other').toLowerCase() === selectedGenre;
    if (!genreMatch) return false;
    if (!q) return true;
    return (
      (item.title || '').toLowerCase().includes(q) ||
      (item.artistName || '').toLowerCase().includes(q) ||
      (item.genre || '').toLowerCase().includes(q)
    );
  });

  const playableHistoryList = filteredHistory.map((item) => ({
    ...(item.song || {}),
    _id: item.songId,
    title: item.title,
    artistName: item.artistName,
    genre: item.genre,
    coverImage: item.coverImage
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginTop: '10px' }}>
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ fontSize: '20px', margin: 0 }}>Listening History &amp; Statistics</h3>
          <p style={{ color: '#888', fontSize: '13px', margin: '4px 0 0' }}>
            Real-time play count tracking, favorite genre breakdown, and recent activity
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={loadHistory}
            style={{
              padding: '7px 12px',
              background: '#1c1c1c',
              color: '#ddd',
              border: '1px solid #333',
              borderRadius: '8px',
              fontSize: '12px',
              cursor: 'pointer'
            }}
          >
            ↻ Refresh
          </button>
          {stats.totalPlays > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              style={{
                padding: '7px 12px',
                background: '#2a1818',
                color: '#e74c3c',
                border: '1px solid #e74c3c44',
                borderRadius: '8px',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              Clear History
            </button>
          )}
          {confirmClear && (
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={handleClear}
                style={{
                  padding: '7px 12px',
                  background: '#e74c3c',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                style={{
                  padding: '7px 10px',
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

      {/* KPI Summary Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
        <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '12px', padding: '16px' }}>
          <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>TOTAL PLAYS</div>
          <div style={{ fontSize: '26px', fontWeight: '700', color: '#1db954' }}>{stats.totalPlays}</div>
        </div>
        <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '12px', padding: '16px' }}>
          <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>UNIQUE TRACKS</div>
          <div style={{ fontSize: '26px', fontWeight: '700', color: '#3498db' }}>{stats.uniqueTracks}</div>
        </div>
        <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '12px', padding: '16px' }}>
          <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>FAVORITE GENRE</div>
          <div style={{ fontSize: '22px', fontWeight: '700', color: '#f39c12', textTransform: 'capitalize' }}>
            {topGenre ? `${topGenre.genre} (${topGenre.percentage}%)` : '—'}
          </div>
        </div>
        <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '12px', padding: '16px' }}>
          <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>LISTENING TIME</div>
          <div style={{ fontSize: '26px', fontWeight: '700', color: '#bb86fc' }}>
            {formatListeningDuration(stats.totalListeningSeconds)}
          </div>
        </div>
      </div>

      {/* Breakdown & Top Tracks */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
        {/* Favorite Genres Breakdown */}
        <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h4 style={{ margin: 0, fontSize: '16px' }}>Favorite Genres Breakdown</h4>
            {selectedGenre !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedGenre('all')}
                style={{ background: 'none', border: 'none', color: '#1db954', fontSize: '12px', cursor: 'pointer' }}
              >
                Show All
              </button>
            )}
          </div>

          {stats.favoriteGenres.length === 0 ? (
            <p style={{ color: '#777', fontSize: '13px', margin: 0 }}>
              Play tracks in the Library or Home page to see your genre distribution.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {stats.favoriteGenres.map((item, idx) => {
                const color = GENRE_COLORS[idx % GENRE_COLORS.length];
                const isSelected = selectedGenre === item.genre;
                return (
                  <div
                    key={item.genre}
                    onClick={() => setSelectedGenre(isSelected ? 'all' : item.genre)}
                    style={{
                      cursor: 'pointer',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      background: isSelected ? '#1a281e' : 'transparent',
                      border: isSelected ? '1px solid #1db95455' : '1px solid transparent'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '5px' }}>
                      <span style={{ textTransform: 'capitalize', fontWeight: '600', color: '#fff' }}>
                        {item.genre}
                      </span>
                      <span style={{ color: '#aaa' }}>
                        {item.plays} {item.plays === 1 ? 'play' : 'plays'} · <strong style={{ color }}>{item.percentage}%</strong>
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '8px', background: '#222', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{
                        width: `${Math.max(4, item.percentage)}%`,
                        height: '100%',
                        background: color,
                        borderRadius: '4px',
                        transition: 'width 0.3s ease'
                      }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Most Played Tracks */}
        <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '18px' }}>
          <h4 style={{ margin: '0 0 14px', fontSize: '16px' }}>Most Played Tracks</h4>
          {stats.topTracks.length === 0 ? (
            <p style={{ color: '#777', fontSize: '13px', margin: 0 }}>
              No play counts tracked yet. Start listening to build your personal top chart!
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {stats.topTracks.slice(0, 6).map((track, idx) => {
                const isCurrent = currentTrack?._id === track._id;
                return (
                  <div
                    key={track._id}
                    onClick={() => playTrack(track, stats.topTracks)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: isCurrent ? '#1db9541f' : '#181818',
                      border: isCurrent ? '1px solid #1db954' : '1px solid #242424',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ width: '20px', fontSize: '12px', fontWeight: '700', color: idx === 0 ? '#f39c12' : '#888' }}>
                      #{idx + 1}
                    </span>
                    {track.coverImage ? (
                      <img src={resolveAssetUrl(track.coverImage)} alt="" style={{ width: '36px', height: '36px', borderRadius: '6px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '36px', height: '36px', borderRadius: '6px', background: '#262626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🎵</div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: '600', fontSize: '13px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {track.title}
                      </div>
                      <div style={{ fontSize: '11px', color: '#888', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {track.artistName} · <span style={{ textTransform: 'capitalize' }}>{track.genre}</span>
                      </div>
                    </div>
                    <span style={{
                      padding: '3px 8px',
                      borderRadius: '12px',
                      background: '#1db95422',
                      color: '#1db954',
                      fontSize: '11px',
                      fontWeight: '700',
                      flexShrink: 0
                    }}>
                      {track.playCount} {track.playCount === 1 ? 'play' : 'plays'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlaylistTarget(track);
                      }}
                      title="Add to custom playlist"
                      style={{
                        padding: '4px 8px',
                        background: '#252525',
                        color: '#ddd',
                        border: '1px solid #353535',
                        borderRadius: '6px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        flexShrink: 0
                      }}
                    >
                      ＋
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Listening History */}
      <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <h4 style={{ margin: 0, fontSize: '16px' }}>
            Recent Listening History ({filteredHistory.length})
          </h4>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter history by song, artist, or genre..."
            style={{ maxWidth: '280px', padding: '8px 12px', fontSize: '13px' }}
          />
        </div>

        {loading && stats.history.length === 0 ? (
          <p style={{ color: '#888', fontSize: '13px' }}>Loading listening history...</p>
        ) : filteredHistory.length === 0 ? (
          <p style={{ color: '#777', fontSize: '13px', margin: 0 }}>
            {selectedGenre !== 'all' || q
              ? 'No plays match your current filter.'
              : 'No listening history recorded yet. Play any track to get started!'}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
            {filteredHistory.map((item) => {
              const isCurrent = currentTrack?._id === item.songId;
              const songObj = {
                ...(item.song || {}),
                _id: item.songId,
                title: item.title,
                artistName: item.artistName,
                genre: item.genre,
                coverImage: item.coverImage
              };
              return (
                <div
                  key={item._id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: isCurrent ? '#1db9541a' : '#181818',
                    border: isCurrent ? '1px solid #1db95466' : '1px solid #242424'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                    {item.coverImage ? (
                      <img src={resolveAssetUrl(item.coverImage)} alt="" style={{ width: '38px', height: '38px', borderRadius: '6px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '38px', height: '38px', borderRadius: '6px', background: '#262626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🎵</div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: '600', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '12px', color: '#888', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span>{item.artistName}</span>
                        <span style={{
                          padding: '1px 7px',
                          borderRadius: '10px',
                          background: '#242424',
                          color: '#ccc',
                          fontSize: '11px',
                          textTransform: 'capitalize'
                        }}>
                          {item.genre || 'other'}
                        </span>
                        <span>· {formatPlayedAt(item.playedAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => setPlaylistTarget(songObj)}
                      title="Add to custom playlist"
                      style={{
                        padding: '6px 10px',
                        background: '#222',
                        color: '#ddd',
                        border: '1px solid #333',
                        borderRadius: '6px',
                        fontSize: '11px',
                        cursor: 'pointer'
                      }}
                    >
                      ＋ Playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => playTrack(songObj, playableHistoryList)}
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        border: 'none',
                        background: '#1db954',
                        color: '#000',
                        fontSize: '13px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        flexShrink: 0
                      }}
                      title="Play again"
                    >
                      {isCurrent && isPlaying ? '⏸' : '▶'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {playlistTarget && (
        <AddToPlaylistModal
          song={playlistTarget}
          onClose={() => setPlaylistTarget(null)}
        />
      )}
    </div>
  );
}
