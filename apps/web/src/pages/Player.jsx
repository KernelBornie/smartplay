import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import api from '../services/api';
import { usePlayer } from '../context/PlayerContext';
import { getCachedCatalog, getLocalSongs, downloadSongFile, isSongDeletedLocally } from '../services/offlineStore';
import { purgeDeletedSongsLocally } from '../services/offlineEngine';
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
    playbackRate,
    playbackRates,
    setPlaybackRate,
    videoViewMode,
    setVideoViewMode,
    isFullscreenVideo,
    toggleFullscreen,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek
  } = usePlayer();
  const [song, setSong] = useState(null);
  const [deletedOrMissing, setDeletedOrMissing] = useState(false);
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);

  const sharedTitle = searchParams.get('title');
  const sharedArtist = searchParams.get('artist');

  useEffect(() => {
    let cancelled = false;
    setDeletedOrMissing(false);
    (async () => {
      if (!id || isSongDeletedLocally(id)) {
        setSong(null);
        setDeletedOrMissing(true);
        return;
      }

      const localSongs = getLocalSongs();
      const catalog = [...localSongs, ...getCachedCatalog()].filter((s) => s && !isSongDeletedLocally(s._id));
      let found = catalog.find(s => s._id === id) || null;
      let missingOnServer = false;

      if (!String(id).startsWith('local_')) {
        try {
          const res = await api.get(`/api/music/songs/${id}`);
          if (res.data?.data) {
            found = res.data.data;
          } else if (res.data?._offlineFallback && !found) {
            missingOnServer = true;
          }
        } catch (err) {
          const status = err?.response?.status;
          if (status === 404 || status === 410) {
            missingOnServer = true;
            await purgeDeletedSongsLocally([id]).catch(() => {});
          }
        }
      }

      if (cancelled) return;
      if (missingOnServer || isSongDeletedLocally(id)) {
        setSong(null);
        setDeletedOrMissing(true);
        return;
      }

      if (!found && sharedTitle) {
        found = {
          _id: id,
          title: sharedTitle,
          artistName: sharedArtist || ''
        };
      }

      if (!found) {
        setSong(null);
        setDeletedOrMissing(true);
        return;
      }

      setSong(found);

      if (currentTrack?._id !== found._id) {
        playTrack(found, catalog);
      }
    })();

    const onSongsDeleted = (e) => {
      const ids = Array.isArray(e?.detail?.ids) ? e.detail.ids.map(String) : [];
      if (ids.includes(String(id)) || isSongDeletedLocally(id)) {
        setSong(null);
        setDeletedOrMissing(true);
      }
    };
    window.addEventListener('smartplay:songs-deleted', onSongsDeleted);

    return () => {
      cancelled = true;
      window.removeEventListener('smartplay:songs-deleted', onSongsDeleted);
    };
  }, [id, sharedTitle, sharedArtist]);

  if (deletedOrMissing) {
    return (
      <div style={{ maxWidth: '520px', margin: '60px auto', textAlign: 'center', background: '#141414', border: '1px solid #2b2b2b', borderRadius: '14px', padding: '32px' }}>
        <div style={{ fontSize: '42px', marginBottom: '12px' }}>🚫</div>
        <h2 style={{ fontSize: '22px', marginBottom: '8px' }}>Track Unavailable</h2>
        <p style={{ color: '#999', fontSize: '14px', marginBottom: '20px' }}>
          This track was deleted or is no longer available to play.
        </p>
        <Link to="/library" style={{ display: 'inline-block', padding: '10px 22px', background: '#1db954', color: '#000', borderRadius: '20px', fontWeight: 'bold' }}>
          ← Back to Library
        </Link>
      </div>
    );
  }

  const activeSong = currentTrack?._id === song?._id ? currentTrack : song;
  const isVideo =
    activeSong?.mediaType === 'video' ||
    String(activeSong?.mimeType || '').toLowerCase().startsWith('video/') ||
    /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp)(\?|$)/i.test(String(activeSong?.fileUrl || activeSong?.fileName || ''));
  const isPodcast = activeSong?.mediaType === 'podcast';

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
        }}>{isVideo ? '🎬' : isPodcast ? '🎙️' : '🎵'}</div>
      )}
      <h2 style={{ fontSize: '26px', marginBottom: '8px' }}>{activeSong?.title || 'Now Playing'}</h2>
      <p style={{ color: '#888', marginBottom: '10px' }}>
        {isVideo ? '🎬 Video · ' : isPodcast ? `🎙️ ${activeSong?.showName || 'Podcast'} · ` : ''}
        {activeSong?.artistName || `Track ID: ${id}`}
      </p>
      {activeSong?.description && (
        <p style={{ color: '#aaa', fontSize: '13px', maxWidth: '520px', margin: '0 auto 18px', lineHeight: 1.5 }}>
          {activeSong.description}
        </p>
      )}

      {isVideo && (
        <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={toggleFullscreen}
            style={{
              padding: '8px 18px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            {isFullscreenVideo ? '✕ Exit Fullscreen' : '⛶ Play Fullscreen'}
          </button>
          <button
            type="button"
            onClick={() => setVideoViewMode(videoViewMode === 'cinema' ? 'floating' : 'cinema')}
            style={{
              padding: '8px 16px',
              background: '#1db95422',
              color: '#1db954',
              border: '1px solid #1db954',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            {videoViewMode === 'cinema' ? '🗗 Switch to Mini Video' : '🎬 Watch in Cinema Theater'}
          </button>
        </div>
      )}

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

      <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', alignItems: 'center', marginBottom: '16px' }}>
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

      <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginBottom: '22px', flexWrap: 'wrap' }}>
        {(playbackRates || [0.75, 1, 1.25, 1.5, 2]).map((rate) => (
          <button
            key={rate}
            type="button"
            onClick={() => setPlaybackRate(rate)}
            style={{
              padding: '5px 10px',
              background: playbackRate === rate ? '#1db954' : '#1b1b1b',
              color: playbackRate === rate ? '#000' : '#ccc',
              border: '1px solid #333',
              borderRadius: '14px',
              fontSize: '12px',
              fontWeight: '700',
              cursor: 'pointer'
            }}
          >
            {rate}x
          </button>
        ))}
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