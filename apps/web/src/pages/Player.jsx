import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import api from '../services/api';
import { usePlayer } from '../context/PlayerContext';
import { getCachedCatalog, getLocalSongs, downloadSongFile } from '../services/offlineStore';
import { resolveAssetUrl } from '../config';
import AudioVisualizer from '../components/AudioVisualizer';
import EqualizerPanel from '../components/EqualizerPanel';
import LiveLyricsPanel from '../components/LiveLyricsPanel';
import SleepTimerPanel from '../components/SleepTimerPanel';
import AddToPlaylistModal from '../components/AddToPlaylistModal';
import ShareModal from '../components/ShareModal';

export default function Player() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek
  } = usePlayer();
  const [song, setSong] = useState(null);
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);

  const sharedTitle = searchParams.get('title');
  const sharedArtist = searchParams.get('artist');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const localSongs = getLocalSongs();
      const catalog = [...localSongs, ...getCachedCatalog()];
      let found = catalog.find(s => s._id === id) || {
        _id: id,
        title: sharedTitle || 'Track',
        artistName: sharedArtist || ''
      };
      if (!String(id).startsWith('local_')) {
        try {
          const res = await api.get(`/api/music/songs/${id}`);
          if (res.data?.data) found = res.data.data;
        } catch {}
      }
      if (cancelled) return;
      setSong(found);

      if (currentTrack?._id !== found._id) {
        playTrack(found, catalog);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, sharedTitle, sharedArtist]);

  const activeSong = currentTrack?._id === song?._id ? currentTrack : song;

  return (
    <div style={{ maxWidth: '600px', margin: '40px auto', textAlign: 'center' }}>
      {activeSong?.coverImage ? (
        <img
          src={resolveAssetUrl(activeSong.coverImage)}
          alt=""
          style={{ width: '220px', height: '220px', borderRadius: '14px', objectFit: 'cover', margin: '0 auto 24px', display: 'block' }}
        />
      ) : (
        <div style={{
          width: '200px', height: '200px', background: '#1db954',
          borderRadius: '12px', margin: '0 auto 24px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '48px'
        }}>🎵</div>
      )}
      <h2 style={{ fontSize: '26px', marginBottom: '8px' }}>{activeSong?.title || 'Now Playing'}</h2>
      <p style={{ color: '#888', marginBottom: '20px' }}>{activeSong?.artistName || `Track ID: ${id}`}</p>

      <div style={{ marginBottom: '20px' }}>
        <AudioVisualizer variant="full" height={112} />
      </div>

      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.5}
        value={Math.min(currentTime, duration || 0)}
        onChange={(e) => seek(parseFloat(e.target.value))}
        style={{ width: '100%', accentColor: '#1db954', marginBottom: '16px', padding: 0, border: 'none' }}
      />

      <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', alignItems: 'center', marginBottom: '24px' }}>
        <button onClick={prevTrack} style={{ padding: '10px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '18px' }}>
          ⏮
        </button>
        <button onClick={togglePlay} style={{ padding: '14px 28px', background: '#1db954', color: '#000', border: 'none', borderRadius: '30px', fontSize: '18px', fontWeight: 'bold' }}>
          {isPlaying ? '⏸ Pause' : '▶ Play'}
        </button>
        <button onClick={() => nextTrack(false)} style={{ padding: '10px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontSize: '18px' }}>
          ⏭
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          onClick={() => activeSong && downloadSongFile(activeSong)}
          style={{ padding: '10px 18px', background: '#3498db', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold' }}
        >
          ⬇ Download
        </button>
        {activeSong && (
          <>
            <button
              type="button"
              onClick={() => setPlaylistTarget(activeSong)}
              style={{ padding: '10px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '8px', fontWeight: 'bold' }}
            >
              ＋ Add to Playlist
            </button>
            <button
              type="button"
              onClick={() => setShareTarget(activeSong)}
              style={{ padding: '10px 16px', background: '#222', color: '#1db954', border: '1px solid #1db95455', borderRadius: '8px', fontWeight: 'bold' }}
            >
              🔗 Share Track
            </button>
          </>
        )}
        <Link to="/library" style={{ color: '#1db954' }}>← Back to Library</Link>
      </div>

      <LiveLyricsPanel variant="inline" />

      <SleepTimerPanel variant="inline" />

      <EqualizerPanel variant="inline" />

      {playlistTarget && (
        <AddToPlaylistModal
          song={playlistTarget}
          onClose={() => setPlaylistTarget(null)}
        />
      )}

      {shareTarget && (
        <ShareModal
          item={shareTarget}
          type="track"
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  );
}