import { useRef, useState, useEffect } from 'react';
import { resolvePlayableUrl, downloadSongFile, getOfflineSongIds } from '../services/offlineStore';

export default function Player({ currentTrack, onClose }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [audioSrc, setAudioSrc] = useState('');
  const [isOfflineReady, setIsOfflineReady] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const objectUrlRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    if (!currentTrack?._id) return;

    (async () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }

      const resolved = await resolvePlayableUrl(currentTrack);
      if (cancelled || !resolved) return;

      if (resolved.isObjectUrl) {
        objectUrlRef.current = resolved.url;
      }
      setAudioSrc(resolved.url);
      const ids = await getOfflineSongIds();
      if (!cancelled) setIsOfflineReady(resolved.offlineReady || ids.has(currentTrack._id));

      setTimeout(() => {
        if (!cancelled && audioRef.current) {
          audioRef.current.load();
          audioRef.current.play().then(() => setPlaying(true)).catch(() => {});
        }
      }, 40);
    })();

    return () => {
      cancelled = true;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [currentTrack]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const handleDownload = async () => {
    if (!currentTrack || downloading) return;
    setDownloading(true);
    try {
      await downloadSongFile(currentTrack);
      setIsOfflineReady(true);
    } finally {
      setDownloading(false);
    }
  };

  if (!currentTrack) return null;

  return (
    <div style={{
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      background: '#181818',
      borderTop: '1px solid #333',
      padding: '10px 24px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '16px',
      flexWrap: 'wrap',
      zIndex: 1000
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: '180px' }}>
        {currentTrack.coverImage ? (
          <img src={currentTrack.coverImage} alt="" style={{ width: '48px', height: '48px', borderRadius: '8px', objectFit: 'cover' }} />
        ) : (
          <div style={{ width: '48px', height: '48px', background: '#1db954', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            🎵
          </div>
        )}
        <div>
          <div style={{ fontWeight: 'bold', fontSize: '14px' }}>{currentTrack.title}</div>
          <div style={{ color: '#888', fontSize: '12px' }}>
            {currentTrack.artistName || 'Unknown'}
            {isOfflineReady && <span style={{ color: '#1db954', marginLeft: '8px' }}>● Offline Ready</span>}
          </div>
        </div>
      </div>

      <audio
        ref={audioRef}
        src={audioSrc || undefined}
        controls
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        style={{ flex: 1, minWidth: '220px', maxWidth: '480px', height: '36px' }}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button onClick={togglePlay} title={playing ? 'Pause' : 'Play'} style={{ background: '#1db954', border: 'none', color: '#000', borderRadius: '50%', width: '36px', height: '36px', fontSize: '16px', cursor: 'pointer', fontWeight: 'bold' }}>
          {playing ? '⏸' : '▶'}
        </button>
        <button onClick={handleDownload} disabled={downloading} style={{ background: '#3498db', border: 'none', color: '#fff', padding: '8px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
          {downloading ? 'Saving...' : '⬇ Download'}
        </button>
        <button onClick={onClose} title="Close player" style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '20px' }}>
          ✕
        </button>
      </div>
    </div>
  );
}