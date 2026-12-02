import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api';
import { getCachedCatalog, resolvePlayableUrl, downloadSongFile } from '../services/offlineStore';

export default function Player() {
  const { id } = useParams();
  const [song, setSong] = useState(null);
  const [audioSrc, setAudioSrc] = useState('');
  const objectUrlRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let found = getCachedCatalog().find(s => s._id === id) || { _id: id, title: 'Track', artistName: '' };
      try {
        const res = await api.get(`/api/music/songs/${id}`);
        if (res.data?.data) found = res.data.data;
      } catch {}
      if (cancelled) return;
      setSong(found);

      const resolved = await resolvePlayableUrl(found);
      if (!cancelled && resolved) {
        if (resolved.isObjectUrl) objectUrlRef.current = resolved.url;
        setAudioSrc(resolved.url);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, [id]);

  return (
    <div style={{ maxWidth: '600px', margin: '40px auto', textAlign: 'center' }}>
      <div style={{
        width: '200px', height: '200px', background: '#1db954',
        borderRadius: '12px', margin: '0 auto 24px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '48px'
      }}>▶</div>
      <h2 style={{ fontSize: '24px', marginBottom: '8px' }}>{song?.title || 'Now Playing'}</h2>
      <p style={{ color: '#888', marginBottom: '24px' }}>{song?.artistName || `Track ID: ${id}`}</p>
      <audio controls src={audioSrc || `/api/music/songs/stream/${id}`} style={{ width: '100%', marginBottom: '16px' }}>
        Your browser does not support the audio element.
      </audio>
      <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', alignItems: 'center' }}>
        <button
          onClick={() => song && downloadSongFile(song)}
          style={{ padding: '10px 18px', background: '#3498db', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold' }}
        >
          ⬇ Download
        </button>
        <Link to="/library" style={{ color: '#1db954' }}>← Back to Library</Link>
      </div>
    </div>
  );
}