import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { saveAudioBlobOffline } from '../services/offlineStore';
import {
  uploadSongOffline,
  fileToDataUrl,
  extractClientAudioMetadata,
  getAppSettingsOffline,
  flushSyncQueue,
  getStoredToken,
  getQueuedUploadItems,
  retrySyncQueue,
  discardQueuedUpload,
  hydratePendingFromIDB
} from '../services/offlineEngine';

const MAX_COVER_BYTES = 10 * 1024 * 1024;

export default function Upload() {
  const { user, isOfflineSession } = useAuth();
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [album, setAlbum] = useState('');
  const [file, setFile] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [needsOnlineSignIn, setNeedsOnlineSignIn] = useState(false);
  const [queuedUploads, setQueuedUploads] = useState(() => getQueuedUploadItems());
  const [retryingId, setRetryingId] = useState(null);
  const [settings, setSettings] = useState(() => getAppSettingsOffline());
  const submittingRef = useRef(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/admin/public-settings')
      .then((res) => { if (res.data?.data) setSettings(res.data.data); })
      .catch(() => {});

    hydratePendingFromIDB()
      .then(() => setQueuedUploads(getQueuedUploadItems()))
      .catch(() => {});

    const refreshQueue = () => setQueuedUploads(getQueuedUploadItems());
    window.addEventListener('smartplay:sync-queue-updated', refreshQueue);
    window.addEventListener('online', refreshQueue);
    return () => {
      window.removeEventListener('smartplay:sync-queue-updated', refreshQueue);
      window.removeEventListener('online', refreshQueue);
    };
  }, []);

  const handleRetrySync = async (songId = null) => {
    setRetryingId(songId || 'ALL');
    setError('');
    try {
      const res = await retrySyncQueue(api, songId);
      setQueuedUploads(getQueuedUploadItems());
      if (res?.syncedCount > 0) {
        setNeedsOnlineSignIn(false);
        setSuccess(
          `Synced ${res.syncedCount} track${res.syncedCount === 1 ? '' : 's'} to the server! Now awaiting Admin approval.`
        );
      } else if (res?.needsAuth) {
        setNeedsOnlineSignIn(true);
        setError('Please sign in online to submit queued songs to Admin.');
      } else if (res?.errorCount > 0) {
        setError(res.lastError || 'Re-submission failed. Check your connection and tap Retry Sync.');
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleDiscardQueued = async (songId) => {
    await discardQueuedUpload(songId);
    setQueuedUploads(getQueuedUploadItems());
  };

  const maxMB = Number(settings?.maxUploadSizeMB ?? 50);
  const maxAudioBytes = maxMB * 1024 * 1024;
  const uploadsBlocked = settings?.allowUploads === false && user?.role !== 'admin';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || uploading) return;
    if (uploadsBlocked) {
      setError('Uploads are currently disabled by an administrator.');
      return;
    }
    if (!file) { setError('Please select an audio file'); return; }
    if (file.size > maxAudioBytes) {
      setError(`Audio file is larger than ${maxMB}MB. Please choose a smaller file.`);
      return;
    }
    if (coverFile && coverFile.size > MAX_COVER_BYTES) {
      setError('Cover image is larger than 10MB. Please choose a smaller image.');
      return;
    }

    submittingRef.current = true;
    setUploading(true);
    setUploadProgress(0);
    setError('');
    setSuccess('');
    setNeedsOnlineSignIn(false);

    const saveLocallyOffline = async (customMessage = '', requireOnlineLogin = false, keepOnPage = false) => {
      setUploadProgress(40);
      const coverDataUrl = coverFile ? await fileToDataUrl(coverFile) : '';
      const song = await uploadSongOffline({
        title,
        genre: genre || 'other',
        album,
        file,
        coverDataUrl
      });
      setUploadProgress(100);
      setQueuedUploads(getQueuedUploadItems());
      if (requireOnlineLogin) {
        setNeedsOnlineSignIn(true);
      }
      setSuccess(
        customMessage ||
          (song.status === 'approved'
            ? 'Song saved offline on this device! Will sync automatically when online.'
            : 'Song saved offline on this device (not sent to Admin yet). Use Retry Sync when online.')
      );
      if (!requireOnlineLogin && !keepOnPage) {
        setTimeout(() => navigate('/dashboard'), 1600);
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        await saveLocallyOffline();
      } catch (err) {
        setError(err.response?.data?.error?.message || err.message || 'Offline save failed.');
      } finally {
        submittingRef.current = false;
        setUploading(false);
      }
      return;
    }

    try {
      // If user registered offline and is now online, flush REGISTER_USER first so upload uses a real server JWT
      if (getStoredToken()?.startsWith('offline.')) {
        await flushSyncQueue(api).catch(() => {});
      }

      if (!getStoredToken() || getStoredToken()?.startsWith('offline.')) {
        await saveLocallyOffline(
          'Saved on this device only (NOT sent to Admin yet). Sign in online to submit this track to Admin for approval.',
          true
        );
        return;
      }

      const audioMeta = await extractClientAudioMetadata(file);
      const formData = new FormData();
      formData.append('file', file);
      if (coverFile) formData.append('cover', coverFile);
      formData.append('title', title.trim());
      formData.append('genre', genre || 'other');
      formData.append('album', album.trim() || '');
      if (user?.username) formData.append('artistName', user.username);
      if (user?.email) formData.append('artistEmail', user.email);
      if (audioMeta.duration) formData.append('duration', String(audioMeta.duration));
      if (audioMeta.bitRate) formData.append('bitRate', String(audioMeta.bitRate));

      const response = await api.post('/api/music/songs/upload', formData, {
        timeout: 300000,
        _skipOfflineFallback: true,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const pct = Math.min(99, Math.round((progressEvent.loaded * 100) / progressEvent.total));
            setUploadProgress(pct);
          }
        }
      });

      setUploadProgress(100);
      const uploadedSong = response.data?.data;
      if (uploadedSong?._id && !uploadedSong.offlineCreated) {
        saveAudioBlobOffline(uploadedSong, file).catch(() => {});
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:songs-updated', { detail: { song: uploadedSong } }));
      }

      if (uploadedSong?.offlineCreated) {
        setNeedsOnlineSignIn(true);
        setSuccess(
          uploadedSong.status === 'approved'
            ? 'Song saved offline & published locally. Will sync when connected.'
            : 'Song saved on this device (not sent to Admin yet). Will sync when connected.'
        );
      } else {
        setSuccess(
          uploadedSong?.status === 'approved'
            ? 'Song uploaded and published!'
            : 'Song uploaded to server! Now pending Admin approval.'
        );
        setTimeout(() => navigate(uploadedSong?.status === 'approved' ? '/library' : '/dashboard'), 1500);
      }
    } catch (err) {
      const status = err?.response?.status;
      if (!err.response || status >= 500) {
        try {
          await saveLocallyOffline(
            'Could not reach server due to network instability — track saved in your offline queue. Tap "Retry Sync" below to re-submit to Admin.',
            false,
            true
          );
          return;
        } catch (offlineErr) {
          setError(offlineErr.message || 'Upload failed.');
        } finally {
          submittingRef.current = false;
          setUploading(false);
        }
        return;
      }

      let errorMessage = 'Upload failed. Please try again.';
      if (err.code === 'ECONNABORTED' || (err.message && err.message.toLowerCase().includes('timeout'))) {
        errorMessage = 'Upload timed out due to a slow connection. Please try again or use a smaller file.';
      } else if (err.response?.data?.error?.message) {
        errorMessage = err.response.data.error.message;
      } else if (err.response?.data?.message) {
        errorMessage = err.response.data.message;
      } else if (err.message) {
        errorMessage = err.message;
      }
      setError(errorMessage);
    } finally {
      submittingRef.current = false;
      setUploading(false);
    }
  };

  const isOfflineSessionOnline =
    (typeof navigator === 'undefined' || navigator.onLine) &&
    (isOfflineSession || Boolean(getStoredToken()?.startsWith('offline.')));

  return (
    <div style={{ maxWidth: '500px', margin: '40px auto', color: '#fff' }}>
      <h2>Upload Your Music</h2>
      <p style={{ color: '#888' }}>
        Upload songs (works online or 100% offline) and earn ZMW {Number(settings?.streamRate ?? 0.004)} per stream and ZMW {Number(settings?.downloadRate ?? 0.5).toFixed(2)} per download.
      </p>
      {isOfflineSessionOnline && (
        <div style={{ background: '#f39c1222', border: '1px solid #f39c1244', color: '#f39c12', padding: '12px', borderRadius: '8px', marginBottom: '16px', marginTop: '12px', fontSize: '13px' }}>
          You are using an offline session.{' '}
          <Link to="/login" style={{ color: '#1db954', fontWeight: 'bold', textDecoration: 'underline' }}>
            Sign in online
          </Link>{' '}
          to submit tracks straight to Admin for approval (otherwise tracks stay on this device until you sign in online).
        </div>
      )}
      {uploadsBlocked && (
        <div style={{ background: '#f39c1222', color: '#f39c12', padding: '12px', borderRadius: '8px', marginBottom: '16px', marginTop: '12px' }}>
          Uploads are currently paused by an administrator.
        </div>
      )}
      {error && <div style={{ background: '#e74c3c22', color: '#e74c3c', padding: '12px', borderRadius: '8px', marginBottom: '16px' }}>{error}</div>}
      {success && (
        <div style={{ background: needsOnlineSignIn ? '#f39c1222' : '#1db95422', border: needsOnlineSignIn ? '1px solid #f39c1255' : 'none', color: needsOnlineSignIn ? '#f39c12' : '#1db954', padding: '12px', borderRadius: '8px', marginBottom: '16px' }}>
          <div>{success}</div>
          {needsOnlineSignIn && (
            <div style={{ marginTop: '8px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <Link to="/login" style={{ color: '#1db954', fontWeight: 'bold', textDecoration: 'underline' }}>
                Sign in online now to sync →
              </Link>
              <Link to="/dashboard" style={{ color: '#fff', textDecoration: 'underline' }}>
                View Dashboard
              </Link>
            </div>
          )}
        </div>
      )}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <input type="text" placeholder="Song Title *" value={title} onChange={e => setTitle(e.target.value)} required style={{ padding: '12px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }} />
        <select value={genre} onChange={e => setGenre(e.target.value)} style={{ padding: '12px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}>
          <option value="">Select Genre</option>
          <option value="rock">Rock</option>
          <option value="pop">Pop</option>
          <option value="hip-hop">Hip Hop</option>
          <option value="jazz">Jazz</option>
          <option value="electronic">Electronic</option>
          <option value="r&b">R&B</option>
          <option value="country">Country</option>
          <option value="chill">Chill</option>
          <option value="coding">Coding</option>
          <option value="workout">Workout</option>
          <option value="worship">Worship</option>
          <option value="party">Party</option>
          <option value="other">Other</option>
        </select>
        <input type="text" placeholder="Album (optional)" value={album} onChange={e => setAlbum(e.target.value)} style={{ padding: '12px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }} />
        <label style={{ color: '#888' }}>Audio File * (max {maxMB}MB)</label>
        <input
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.wma"
          onChange={e => setFile(e.target.files[0])}
          style={{ padding: '10px', color: '#fff' }}
        />
        <label style={{ color: '#888' }}>Cover Image (optional, max 10MB)</label>
        <input
          type="file"
          accept="image/*"
          onChange={e => setCoverFile(e.target.files[0])}
          style={{ padding: '10px', color: '#fff' }}
        />

        {uploading && (
          <div style={{ background: '#1a1a1a', borderRadius: '8px', overflow: 'hidden', border: '1px solid #333' }}>
            <div style={{
              width: `${uploadProgress}%`,
              height: '8px',
              background: '#1db954',
              transition: 'width 0.2s ease'
            }} />
          </div>
        )}

        <button type="submit" disabled={uploading || uploadsBlocked} style={{ padding: '14px', background: uploading || uploadsBlocked ? '#555' : '#1db954', color: '#000', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: uploading || uploadsBlocked ? 'not-allowed' : 'pointer' }}>
          {uploading ? `Saving... ${uploadProgress}%` : 'Upload Song'}
        </button>
      </form>
      <div style={{ marginTop: '24px', padding: '16px', background: '#111', borderRadius: '8px' }}>
        <h4 style={{ color: '#f39c12', marginBottom: '8px' }}>💰 Monetization</h4>
        <p style={{ color: '#888', fontSize: '13px' }}>• ZMW {Number(settings?.streamRate ?? 0.004)} per stream</p>
        <p style={{ color: '#888', fontSize: '13px' }}>• ZMW {Number(settings?.downloadRate ?? 0.5).toFixed(2)} per download</p>
        <p style={{ color: '#888', fontSize: '13px' }}>• {settings?.autoApproveSongs ? 'Auto-approve enabled for new tracks' : 'Tracks reviewed by admin before publishing'}</p>
        <p style={{ color: '#888', fontSize: '13px' }}>• Works offline & syncs when online</p>
      </div>

      {queuedUploads.length > 0 && (
        <div style={{ marginTop: '24px', padding: '16px', background: '#161410', border: '1px solid #f39c1255', borderRadius: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <div>
              <h4 style={{ margin: 0, color: '#f39c12' }}>
                ⏳ Offline Upload Queue ({queuedUploads.length})
              </h4>
              <p style={{ color: '#bbb', fontSize: '12px', margin: '4px 0 0' }}>
                Songs waiting on this device until they reach the server for Admin approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleRetrySync(null)}
              disabled={retryingId !== null}
              style={{
                padding: '8px 14px',
                background: '#1db954',
                color: '#000',
                border: 'none',
                borderRadius: '16px',
                fontWeight: 'bold',
                fontSize: '12px',
                cursor: retryingId !== null ? 'not-allowed' : 'pointer'
              }}
            >
              {retryingId === 'ALL' ? 'Syncing...' : `↻ Retry Sync (${queuedUploads.length})`}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {queuedUploads.map((item) => (
              <div
                key={item.id || item.songId}
                style={{
                  background: '#111',
                  border: item.syncFailed ? '1px solid #e74c3c55' : '1px solid #262626',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 'bold', fontSize: '13px', color: '#fff' }}>{item.title}</div>
                  <div style={{ fontSize: '11px', color: item.lastError ? '#e74c3c' : '#f39c12', marginTop: '2px' }}>
                    {item.lastError
                      ? `Failed (${item.attempts || 1}x): ${item.lastError}`
                      : 'Queued locally — not yet sent to Admin'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => handleRetrySync(item.songId)}
                    disabled={retryingId !== null}
                    style={{
                      padding: '6px 10px',
                      background: '#1db95422',
                      color: '#1db954',
                      border: '1px solid #1db95455',
                      borderRadius: '6px',
                      fontWeight: 'bold',
                      fontSize: '11px',
                      cursor: retryingId !== null ? 'not-allowed' : 'pointer'
                    }}
                  >
                    {retryingId === item.songId ? 'Retrying...' : '↻ Retry Sync'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDiscardQueued(item.songId)}
                    disabled={retryingId !== null}
                    style={{
                      padding: '6px 10px',
                      background: '#2a1818',
                      color: '#e74c3c',
                      border: '1px solid #e74c3c44',
                      borderRadius: '6px',
                      fontSize: '11px',
                      cursor: 'pointer'
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}