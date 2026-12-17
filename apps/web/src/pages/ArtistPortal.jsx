import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { resolveAssetUrl } from '../config';
import { saveAudioBlobOffline, isSupportedMediaFile, isVideoFile } from '../services/offlineStore';
import {
  uploadSongOffline,
  fileToDataUrl,
  extractClientAudioMetadata,
  getAppSettingsOffline,
  flushSyncQueue,
  getStoredToken,
  isOfflineSessionToken,
  getQueuedUploadItems,
  retrySyncQueue,
  discardQueuedUpload,
  hydratePendingFromIDB,
  mergeOfflineSongsIntoList,
  purgeDeletedSongsLocally
} from '../services/offlineEngine';

const GENRES = [
  { value: 'chill', label: 'Chill' },
  { value: 'hip-hop', label: 'Hip Hop' },
  { value: 'pop', label: 'Pop' },
  { value: 'rock', label: 'Rock' },
  { value: 'jazz', label: 'Jazz' },
  { value: 'electronic', label: 'Electronic' },
  { value: 'r&b', label: 'R&B' },
  { value: 'coding', label: 'Coding' },
  { value: 'workout', label: 'Workout' },
  { value: 'worship', label: 'Worship' },
  { value: 'party', label: 'Party' },
  { value: 'country', label: 'Country' },
  { value: 'other', label: 'Other' }
];

const MAX_COVER_BYTES = 10 * 1024 * 1024;

function formatDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (!sec) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function ArtistPortal() {
  const { user, isOfflineSession, updateSessionUser } = useAuth();
  const { currentTrack, isPlaying, playTrack } = usePlayer();

  const [settings, setSettings] = useState(() => getAppSettingsOffline());
  const [submissions, setSubmissions] = useState([]);
  const [stats, setStats] = useState({
    totalTracks: 0,
    approvedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    totalPlays: 0,
    totalDownloads: 0,
    totalEarnings: 0
  });
  const [loadingSubs, setLoadingSubs] = useState(true);
  const [queuedUploads, setQueuedUploads] = useState(() => getQueuedUploadItems());

  const [searchParams] = useSearchParams();
  const initialType = ['audio', 'video', 'podcast'].includes(searchParams.get('type'))
    ? searchParams.get('type')
    : 'audio';

  // Upload form state
  const [mediaType, setMediaType] = useState(initialType);
  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState(() => user?.username || '');
  const [genre, setGenre] = useState('chill');
  const [album, setAlbum] = useState('');
  const [showName, setShowName] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState('1');
  const [category, setCategory] = useState('Music & Culture');
  const [description, setDescription] = useState('');
  const [audioFile, setAudioFile] = useState(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState('');
  const [audioMeta, setAudioMeta] = useState({ duration: 0, bitRate: 0 });
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [retryingId, setRetryingId] = useState(null);

  // Submission list filters & inline edit/withdraw state
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ title: '', genre: 'chill', album: '', mediaType: 'audio', showName: '', category: '', description: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [busyTrackId, setBusyTrackId] = useState(null);
  const [activatingArtist, setActivatingArtist] = useState(false);

  const audioInputRef = useRef(null);
  const coverInputRef = useRef(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    const t = searchParams.get('type');
    if (t && ['audio', 'video', 'podcast'].includes(t)) {
      setMediaType(t);
    }
  }, [searchParams]);

  useEffect(() => {
    if (user?.username && !artistName) {
      setArtistName(user.username);
    }
  }, [user?.username]);

  // Clean up local object URLs on unmount or replacement
  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  const loadPortalData = useCallback(async () => {
    if (!user) return;
    setLoadingSubs(true);
    try {
      await hydratePendingFromIDB().catch(() => {});
      setQueuedUploads(getQueuedUploadItems());

      if (!isOfflineSessionToken() && (typeof navigator === 'undefined' || navigator.onLine)) {
        const [subsRes, settingsRes] = await Promise.all([
          api.get('/api/music/songs/my-submissions').catch(() => null),
          api.get('/admin/public-settings').catch(() => null)
        ]);

        if (settingsRes?.data?.data) {
          setSettings(settingsRes.data.data);
        }

        if (subsRes?.data?.data) {
          const serverSongs = subsRes.data.data.songs || [];
          const merged = mergeOfflineSongsIntoList(serverSongs).filter((s) => {
            if (!String(s._id).startsWith('off_')) return true;
            const emailLower = (user.email || '').toLowerCase();
            return (
              s.artist === user.id ||
              s.artist === user._id ||
              (user.username && s.artistName === user.username) ||
              (emailLower && s.artistEmail?.toLowerCase() === emailLower)
            );
          });
          setSubmissions(merged);
          setStats({
            totalTracks: merged.length,
            approvedCount: merged.filter((s) => s.status === 'approved').length,
            pendingCount: merged.filter((s) => s.status === 'pending').length,
            rejectedCount: merged.filter((s) => s.status === 'rejected').length,
            totalPlays: subsRes.data.data.stats?.totalPlays ?? merged.reduce((sum, s) => sum + (s.plays || 0), 0),
            totalDownloads: subsRes.data.data.stats?.totalDownloads ?? merged.reduce((sum, s) => sum + (s.downloads || 0), 0),
            totalEarnings: subsRes.data.data.stats?.totalEarnings ?? 0
          });
          setLoadingSubs(false);
          return;
        }
      }

      // Offline fallback via dashboard endpoint
      const dashRes = await api.get('/admin/dashboard').catch(() => null);
      const mySongs = dashRes?.data?.data?.mySongs || [];
      setSubmissions(mySongs);
      setStats({
        totalTracks: mySongs.length,
        approvedCount: mySongs.filter((s) => s.status === 'approved').length,
        pendingCount: mySongs.filter((s) => s.status === 'pending').length,
        rejectedCount: mySongs.filter((s) => s.status === 'rejected').length,
        totalPlays: dashRes?.data?.data?.totalPlays ?? mySongs.reduce((sum, s) => sum + (s.plays || 0), 0),
        totalDownloads: mySongs.reduce((sum, s) => sum + (s.downloads || 0), 0),
        totalEarnings: dashRes?.data?.data?.totalEarnings ?? 0
      });
    } finally {
      setLoadingSubs(false);
    }
  }, [user]);

  useEffect(() => {
    loadPortalData();
    const refresh = () => {
      setQueuedUploads(getQueuedUploadItems());
      loadPortalData();
    };
    window.addEventListener('smartplay:songs-updated', refresh);
    window.addEventListener('smartplay:sync-queue-updated', refresh);
    return () => {
      window.removeEventListener('smartplay:songs-updated', refresh);
      window.removeEventListener('smartplay:sync-queue-updated', refresh);
    };
  }, [loadPortalData]);

  const handleSelectAudio = async (selectedFile) => {
    if (!selectedFile) return;
    if (!isSupportedMediaFile(selectedFile)) {
      setError('Unsupported file. Please select audio (MP3, WAV, M4A, AAC, OGG, FLAC) or video (MP4, WEBM, MOV, MKV).');
      return;
    }
    setError('');
    setAudioFile(selectedFile);
    if (isVideoFile(selectedFile)) {
      setMediaType('video');
    }
    if (!title.trim()) {
      const cleanName = selectedFile.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
      setTitle(cleanName);
    }
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl(URL.createObjectURL(selectedFile));

    const meta = await extractClientAudioMetadata(selectedFile).catch(() => ({ duration: 0, bitRate: 0 }));
    setAudioMeta(meta);
  };

  const handleSelectCover = (selectedFile) => {
    if (!selectedFile) return;
    if (selectedFile.size > MAX_COVER_BYTES) {
      setError('Cover artwork exceeds the 10MB limit.');
      return;
    }
    setError('');
    setCoverFile(selectedFile);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverPreviewUrl(URL.createObjectURL(selectedFile));
  };

  const handleActivateArtist = async () => {
    setActivatingArtist(true);
    setError('');
    try {
      const res = await api.post('/auth/become-artist', {});
      const nextToken = res.data?.data?.token;
      const nextUser = res.data?.data?.user;
      if (nextUser) {
        updateSessionUser(nextUser, nextToken || null);
        setSuccess('Artist Portal activated! You can now upload tracks offline or online for admin approval.');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not activate Artist Portal.');
    } finally {
      setActivatingArtist(false);
    }
  };

  const maxMB = Number(settings?.maxUploadSizeMB ?? 200);
  const maxAudioBytes = maxMB * 1024 * 1024;
  const uploadsBlocked = settings?.allowUploads === false && user?.role !== 'admin';

  const resetForm = () => {
    setTitle('');
    setAlbum('');
    setShowName('');
    setDescription('');
    setAudioFile(null);
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl('');
    setAudioMeta({ duration: 0, bitRate: 0 });
    setCoverFile(null);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverPreviewUrl('');
  };

  const handleSubmitTrack = async (e) => {
    e.preventDefault();
    if (submittingRef.current || uploading) return;
    if (uploadsBlocked) {
      setError('Track uploads are currently paused by an administrator.');
      return;
    }
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (!audioFile) {
      setError('Please select an audio or video file to upload.');
      return;
    }
    if (audioFile.size > maxAudioBytes) {
      setError(`Media file exceeds the ${maxMB}MB maximum size limit.`);
      return;
    }

    const effectiveMediaType = isVideoFile(audioFile) && mediaType === 'audio' ? 'video' : mediaType;
    const effectiveAlbum = effectiveMediaType === 'podcast'
      ? (showName.trim() || album.trim() || 'SmartPlay Podcast')
      : album.trim();

    submittingRef.current = true;
    setUploading(true);
    setUploadProgress(0);
    setError('');
    setSuccess('');

    const saveOfflineFallback = async (msg) => {
      setUploadProgress(45);
      const coverDataUrl = coverFile ? await fileToDataUrl(coverFile) : '';
      await uploadSongOffline({
        title: title.trim(),
        genre: genre || 'other',
        album: effectiveAlbum,
        mediaType: effectiveMediaType,
        showName: effectiveMediaType === 'podcast' ? (showName.trim() || effectiveAlbum) : '',
        episodeNumber: effectiveMediaType === 'podcast' ? Number(episodeNumber || 1) : 1,
        category: effectiveMediaType === 'podcast' ? category : '',
        description: description.trim(),
        file: audioFile,
        coverDataUrl
      });
      setUploadProgress(100);
      resetForm();
      setSuccess(msg);
      await loadPortalData();
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      try {
        await saveOfflineFallback('Saved in offline queue and will be submitted to Admin once online.');
      } catch (err) {
        setError(err.message || 'Offline save failed.');
      } finally {
        submittingRef.current = false;
        setUploading(false);
      }
      return;
    }

    try {
      if (getStoredToken()?.startsWith('offline.')) {
        await flushSyncQueue(api).catch(() => {});
      }
      if (!getStoredToken() || getStoredToken()?.startsWith('offline.')) {
        await saveOfflineFallback('Saved locally. Sign in online to submit directly to Admin for approval.');
        return;
      }

      const formData = new FormData();
      formData.append('file', audioFile);
      if (coverFile) formData.append('cover', coverFile);
      formData.append('title', title.trim());
      formData.append('artistName', (artistName || user?.username || '').trim());
      if (user?.email) formData.append('artistEmail', user.email);
      formData.append('genre', genre || 'other');
      formData.append('album', effectiveAlbum);
      formData.append('mediaType', effectiveMediaType);
      if (effectiveMediaType === 'podcast') {
        formData.append('showName', showName.trim() || effectiveAlbum);
        formData.append('episodeNumber', String(Number(episodeNumber || 1)));
        formData.append('category', category);
      }
      if (description.trim()) {
        formData.append('description', description.trim());
      }
      if (audioMeta.duration) formData.append('duration', String(audioMeta.duration));
      if (audioMeta.bitRate) formData.append('bitRate', String(audioMeta.bitRate));

      const response = await api.post('/api/music/songs/upload', formData, {
        timeout: 300000,
        _skipOfflineFallback: true,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.min(99, Math.round((evt.loaded * 100) / evt.total)));
          }
        }
      });

      setUploadProgress(100);
      const uploadedSong = response.data?.data;
      if (uploadedSong?._id && !uploadedSong.offlineCreated) {
        saveAudioBlobOffline(uploadedSong, audioFile).catch(() => {});
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:songs-updated', { detail: { song: uploadedSong } }));
      }

      resetForm();
      setSuccess(
        uploadedSong?.status === 'approved'
          ? `"${uploadedSong.title}" uploaded and published live to the Library!`
          : `"${uploadedSong?.title || title}" submitted for Admin approval! Track its status in the Submissions list.`
      );
      await loadPortalData();
    } catch (err) {
      const status = err?.response?.status;
      if (!err.response || status >= 500) {
        await saveOfflineFallback('Server unreachable — track saved in offline queue. Tap Retry Sync to submit to Admin.');
      } else {
        setError(err.response?.data?.error?.message || err.message || 'Upload failed.');
      }
    } finally {
      submittingRef.current = false;
      setUploading(false);
    }
  };

  const handleRetrySync = async (songId = null) => {
    setRetryingId(songId || 'ALL');
    setError('');
    try {
      const res = await retrySyncQueue(api, songId);
      setQueuedUploads(getQueuedUploadItems());
      if (res?.syncedCount > 0) {
        setSuccess(`Submitted ${res.syncedCount} queued track(s) for Admin approval!`);
      } else if (res?.needsAuth) {
        setError('Please sign in online to submit queued tracks to Admin.');
      } else if (res?.errorCount > 0) {
        setError(res.lastError || 'Sync failed — check connection and retry.');
      }
      await loadPortalData();
    } finally {
      setRetryingId(null);
    }
  };

  const handleDiscardQueued = async (songId) => {
    await discardQueuedUpload(songId);
    setQueuedUploads(getQueuedUploadItems());
    await loadPortalData();
  };

  const startEdit = (song) => {
    setEditingId(song._id);
    setEditForm({
      title: song.title || '',
      genre: song.genre || 'other',
      album: song.album || '',
      mediaType: song.mediaType || 'audio',
      showName: song.showName || '',
      category: song.category || '',
      description: song.description || ''
    });
  };

  const handleSaveEdit = async (song, resubmit = false) => {
    if (!editForm.title.trim()) {
      setError('Track title cannot be empty.');
      return;
    }
    setBusyTrackId(song._id);
    setError('');
    try {
      await api.put(`/api/music/songs/${song._id}`, {
        title: editForm.title.trim(),
        genre: editForm.genre,
        album: editForm.album.trim(),
        mediaType: editForm.mediaType,
        showName: editForm.showName.trim(),
        category: editForm.category.trim(),
        description: editForm.description.trim(),
        resubmit
      });
      setEditingId(null);
      setSuccess(resubmit ? `"${editForm.title.trim()}" resubmitted for Admin approval!` : 'Track details updated.');
      window.dispatchEvent(new CustomEvent('smartplay:songs-updated'));
      await loadPortalData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update track.');
    } finally {
      setBusyTrackId(null);
    }
  };

  const handleResubmitDirect = async (song) => {
    setBusyTrackId(song._id);
    setError('');
    try {
      await api.put(`/api/music/songs/${song._id}`, { resubmit: true });
      setSuccess(`"${song.title}" resubmitted for Admin approval.`);
      window.dispatchEvent(new CustomEvent('smartplay:songs-updated'));
      await loadPortalData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not resubmit track.');
    } finally {
      setBusyTrackId(null);
    }
  };

  const handleWithdrawTrack = async (song) => {
    setBusyTrackId(song._id);
    setError('');
    try {
      await api.delete(`/api/music/songs/${song._id}`);
      purgeDeletedSongsLocally([song._id]);
      setConfirmDeleteId(null);
      setSuccess(`Removed "${song.title}" from submissions.`);
      window.dispatchEvent(new CustomEvent('smartplay:songs-updated'));
      await loadPortalData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not remove track.');
    } finally {
      setBusyTrackId(null);
    }
  };

  if (!user) {
    return (
      <div style={{ textAlign: 'center', marginTop: '50px', color: '#fff' }}>
        <h2>Artist Studio Portal</h2>
        <p style={{ color: '#888', margin: '12px 0 20px' }}>Please log in to upload tracks and manage submissions.</p>
        <Link to="/login" style={{ padding: '10px 22px', background: '#1db954', color: '#000', borderRadius: '20px', fontWeight: 'bold' }}>
          Login →
        </Link>
      </div>
    );
  }

  if (user.role === 'listener') {
    return (
      <div style={{ maxWidth: '640px', margin: '40px auto', background: '#121212', border: '1px solid #262626', borderRadius: '16px', padding: '28px', color: '#fff' }}>
        <span style={{ display: 'inline-block', padding: '4px 10px', borderRadius: '12px', background: '#1db95422', color: '#1db954', fontSize: '12px', fontWeight: '700', marginBottom: '12px' }}>
          CREATOR STUDIO
        </span>
        <h2 style={{ fontSize: '28px', marginBottom: '10px' }}>Artist Portal</h2>
        <p style={{ color: '#aaa', lineHeight: '1.6', marginBottom: '20px' }}>
          Activate your Artist Portal profile to upload tracks with custom cover art, preview your audio, submit songs directly for Admin review, and track live plays and ZMW earnings.
        </p>
        {error && <div style={{ background: '#e74c3c22', color: '#e74c3c', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px' }}>{error}</div>}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleActivateArtist}
            disabled={activatingArtist}
            style={{
              padding: '12px 22px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '24px',
              fontWeight: 'bold',
              cursor: activatingArtist ? 'not-allowed' : 'pointer'
            }}
          >
            {activatingArtist ? 'Activating...' : 'Activate Artist Portal →'}
          </button>
          <Link to="/dashboard" style={{ padding: '12px 18px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '24px', fontWeight: '600' }}>
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredSubmissions = submissions.filter((song) => {
    const statusOk = statusFilter === 'all' || (song.status || 'approved') === statusFilter;
    if (!statusOk) return false;
    if (!q) return true;
    return (
      (song.title || '').toLowerCase().includes(q) ||
      (song.genre || '').toLowerCase().includes(q) ||
      (song.album || '').toLowerCase().includes(q)
    );
  });

  return (
    <div style={{ maxWidth: '1180px', margin: '0 auto', color: '#fff', display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* Artist Studio Header */}
      <div style={{
        background: 'linear-gradient(135deg, #1db9541f, #111)',
        border: '1px solid #26352a',
        borderRadius: '16px',
        padding: '24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
            <span style={{ padding: '3px 10px', borderRadius: '12px', background: '#1db95422', color: '#1db954', fontSize: '11px', fontWeight: '700' }}>
              ARTIST PORTAL
            </span>
            <span style={{ color: '#888', fontSize: '12px' }}>
              {settings?.autoApproveSongs ? 'Auto-Approval Active' : 'Admin Moderation Queue Enabled'}
            </span>
          </div>
          <h2 style={{ fontSize: '28px', margin: 0 }}>{user.username} Studio</h2>
          <p style={{ color: '#999', fontSize: '14px', margin: '6px 0 0' }}>
            Upload new tracks, attach cover art, and submit directly for Admin approval.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link to="/dashboard" style={{ padding: '9px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '20px', fontSize: '13px', fontWeight: '600' }}>
            Dashboard Overview
          </Link>
          {user.role === 'admin' && (
            <Link to="/admin" style={{ padding: '9px 16px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244', borderRadius: '20px', fontSize: '13px', fontWeight: '700' }}>
              Admin Review Queue →
            </Link>
          )}
        </div>
      </div>

      {/* Artist Studio Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
        {[
          { label: 'SUBMISSIONS', value: stats.totalTracks, color: '#fff' },
          { label: 'PENDING APPROVAL', value: stats.pendingCount, color: '#f39c12' },
          { label: 'APPROVED LIVE', value: stats.approvedCount, color: '#1db954' },
          { label: 'TOTAL PLAYS', value: stats.totalPlays, color: '#3498db' },
          { label: 'EARNINGS', value: `ZMW ${Number(stats.totalEarnings || 0).toFixed(2)}`, color: '#bb86fc' }
        ].map((kpi) => (
          <div key={kpi.label} style={{ background: '#121212', border: '1px solid #242424', borderRadius: '12px', padding: '16px' }}>
            <div style={{ fontSize: '11px', color: '#888', marginBottom: '4px' }}>{kpi.label}</div>
            <div style={{ fontSize: '22px', fontWeight: '700', color: kpi.color }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {isOfflineSession && (
        <div style={{ background: '#1db9541a', border: '1px solid #1db95444', color: '#8ef0b0', padding: '12px 16px', borderRadius: '10px', fontSize: '13px' }}>
          Offline mode active — uploads, edits, and withdrawals work locally and sync automatically once connected.
        </div>
      )}
      {error && (
        <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c44', color: '#e74c3c', padding: '12px 16px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer' }}>✕</button>
        </div>
      )}
      {success && (
        <div style={{ background: '#1db95422', border: '1px solid #1db95444', color: '#1db954', padding: '12px 16px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess('')} style={{ background: 'none', border: 'none', color: '#1db954', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Main Studio Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px', alignItems: 'start' }}>
        {/* Left: Track Upload & Submission Form */}
        <form
          onSubmit={handleSubmitTrack}
          style={{
            background: '#121212',
            border: '1px solid #262626',
            borderRadius: '16px',
            padding: '22px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          <div>
            <h3 style={{ margin: '0 0 4px', fontSize: '19px' }}>Upload &amp; Submit Media</h3>
            <p style={{ color: '#888', fontSize: '12px', margin: 0 }}>
              Music audio, videos &amp; podcasts · ZMW {Number(settings?.streamRate ?? 0.004)}/stream · ZMW {Number(settings?.downloadRate ?? 0.5).toFixed(2)}/download
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              { id: 'audio', label: '🎵 Audio' },
              { id: 'video', label: '🎬 Video' },
              { id: 'podcast', label: '🎙️ Podcast' }
            ].map((tab) => {
              const active = mediaType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMediaType(tab.id)}
                  style={{
                    flex: 1,
                    padding: '7px 10px',
                    borderRadius: '14px',
                    border: active ? '1px solid #1db954' : '1px solid #333',
                    background: active ? '#1db95422' : '#181818',
                    color: active ? '#1db954' : '#ccc',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Drag & Drop Audio / Video Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer?.files?.[0];
              if (dropped) handleSelectAudio(dropped);
            }}
            onClick={() => audioInputRef.current?.click()}
            style={{
              background: isDragging ? '#1db9541f' : '#181818',
              border: isDragging ? '2px dashed #1db954' : '1px dashed #3a3a3a',
              borderRadius: '12px',
              padding: '18px',
              textAlign: 'center',
              cursor: 'pointer'
            }}
          >
            <div style={{ fontSize: '26px', marginBottom: '6px' }}>
              {audioFile ? (isVideoFile(audioFile) ? '🎬' : '🎵') : '☁'}
            </div>
            <div style={{ fontWeight: '600', fontSize: '14px', color: audioFile ? '#1db954' : '#fff' }}>
              {audioFile ? audioFile.name : `Drop audio or video file here or click to browse (max ${maxMB}MB)`}
            </div>
            <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>
              {audioFile
                ? `${(audioFile.size / (1024 * 1024)).toFixed(2)} MB${audioMeta.duration ? ` · ${formatDuration(audioMeta.duration)}` : ''}`
                : 'Audio (MP3, WAV, M4A, OGG, FLAC) & Video (MP4, WEBM, MOV, MKV)'}
            </div>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.wma,.mp4,.m4v,.mov,.mkv,.avi,.ogv,.3gp"
              onChange={(e) => {
                if (e.target.files?.[0]) handleSelectAudio(e.target.files[0]);
                e.target.value = '';
              }}
              style={{ display: 'none' }}
            />
          </div>

          {audioPreviewUrl && (
            <div style={{ background: '#181818', border: '1px solid #282828', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: '#888', marginBottom: '6px' }}>
                {isVideoFile(audioFile) ? 'PRE-SUBMISSION VIDEO PREVIEW' : 'PRE-SUBMISSION AUDIO PREVIEW'}
              </div>
              {isVideoFile(audioFile) ? (
                <video controls src={audioPreviewUrl} style={{ width: '100%', maxHeight: '200px', borderRadius: '8px', background: '#000' }} />
              ) : (
                <audio controls src={audioPreviewUrl} style={{ width: '100%', height: '34px' }} />
              )}
            </div>
          )}

          {/* Cover Artwork + Track Title */}
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <div
              onClick={() => coverInputRef.current?.click()}
              title="Select cover artwork"
              style={{
                width: '76px',
                height: '76px',
                borderRadius: '10px',
                background: '#1a1a1a',
                border: '1px dashed #3a3a3a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              {coverPreviewUrl ? (
                <img src={coverPreviewUrl} alt="Cover preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ fontSize: '11px', color: '#888', textAlign: 'center', padding: '4px' }}>+ Cover</span>
              )}
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleSelectCover(e.target.files[0]);
                  e.target.value = '';
                }}
                style={{ display: 'none' }}
              />
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input
                type="text"
                placeholder={mediaType === 'podcast' ? 'Episode Title *' : mediaType === 'video' ? 'Video Title *' : 'Track Title *'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <input
                type="text"
                placeholder="Artist / Host Display Name"
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
              />
            </div>
          </div>

          {mediaType === 'podcast' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
              <input
                type="text"
                placeholder="Podcast Show Name"
                value={showName}
                onChange={(e) => setShowName(e.target.value)}
              />
              <input
                type="number"
                min="1"
                placeholder="Ep #"
                value={episodeNumber}
                onChange={(e) => setEpisodeNumber(e.target.value)}
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{ gridColumn: '1 / -1', padding: '12px', borderRadius: '8px', border: '1px solid #333', background: '#1a1a1a', color: '#fff', fontSize: '14px' }}
              >
                {['Music & Culture', 'Tech & Coding', 'Talk & Stories', 'Faith & Wellness', 'Business & Hustle', 'Comedy', 'News & Society'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                style={{ padding: '12px', borderRadius: '8px', border: '1px solid #333', background: '#1a1a1a', color: '#fff', fontSize: '14px' }}
              >
                {GENRES.map((g) => (
                  <option key={g.value} value={g.value}>{g.label}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Album / EP (optional)"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
              />
            </div>
          )}

          <textarea
            rows={2}
            placeholder={mediaType === 'podcast' ? 'Episode notes / description...' : 'Description or credits (optional)'}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #333', background: '#1a1a1a', color: '#fff', fontSize: '13px', resize: 'vertical', fontFamily: 'inherit' }}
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

          <div style={{ background: '#181818', border: '1px solid #262626', borderRadius: '8px', padding: '10px 12px', fontSize: '12px', color: '#aaa' }}>
            {settings?.autoApproveSongs
              ? 'Auto-approval is enabled — your track will publish immediately after upload.'
              : 'Submitted tracks enter the Pending queue for Admin review before going live in the Library.'}
          </div>

          <button
            type="submit"
            disabled={uploading || uploadsBlocked}
            style={{
              padding: '13px',
              background: uploading || uploadsBlocked ? '#444' : '#1db954',
              color: uploading || uploadsBlocked ? '#999' : '#000',
              border: 'none',
              borderRadius: '10px',
              fontWeight: '700',
              fontSize: '14px',
              cursor: uploading || uploadsBlocked ? 'not-allowed' : 'pointer'
            }}
          >
            {uploading ? `Uploading... ${uploadProgress}%` : 'Submit Track for Approval'}
          </button>
        </form>

        {/* Right: Artist Submissions & Approval Status Tracker */}
        <div style={{
          background: '#121212',
          border: '1px solid #262626',
          borderRadius: '16px',
          padding: '22px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '19px' }}>My Submissions ({submissions.length})</h3>
            <button
              type="button"
              onClick={loadPortalData}
              style={{
                padding: '6px 12px',
                background: '#1d1d1d',
                color: '#ddd',
                border: '1px solid #333',
                borderRadius: '8px',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              ↻ Refresh
            </button>
          </div>

          {queuedUploads.length > 0 && (
            <div style={{ background: '#f39c121a', border: '1px solid #f39c1255', borderRadius: '10px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                <strong style={{ fontSize: '13px', color: '#f7c568' }}>
                  ⏳ {queuedUploads.length} offline upload(s) waiting to reach Admin
                </strong>
                <button
                  type="button"
                  onClick={() => handleRetrySync(null)}
                  disabled={retryingId !== null}
                  style={{
                    padding: '5px 12px',
                    background: '#1db954',
                    color: '#000',
                    border: 'none',
                    borderRadius: '14px',
                    fontWeight: '700',
                    fontSize: '11px',
                    cursor: 'pointer'
                  }}
                >
                  {retryingId === 'ALL' ? 'Syncing...' : '↻ Retry Sync All'}
                </button>
              </div>
              {queuedUploads.map((item) => (
                <div key={item.id || item.songId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', paddingTop: '4px' }}>
                  <span style={{ color: '#ddd' }}>{item.title}</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" onClick={() => handleRetrySync(item.songId)} style={{ background: '#222', color: '#1db954', border: '1px solid #1db95455', borderRadius: '6px', padding: '3px 8px', fontSize: '11px', cursor: 'pointer' }}>Sync</button>
                    <button type="button" onClick={() => handleDiscardQueued(item.songId)} style={{ background: '#2a1818', color: '#e74c3c', border: '1px solid #e74c3c44', borderRadius: '6px', padding: '3px 8px', fontSize: '11px', cursor: 'pointer' }}>✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Status Filter Tabs & Search */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: `All (${submissions.length})` },
              { id: 'pending', label: `⏳ Pending (${stats.pendingCount})` },
              { id: 'approved', label: `✓ Approved (${stats.approvedCount})` },
              { id: 'rejected', label: `✕ Rejected (${stats.rejectedCount})` }
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '16px',
                    border: active ? '1px solid #1db954' : '1px solid #303030',
                    background: active ? '#1db95422' : '#1a1a1a',
                    color: active ? '#1db954' : '#ccc',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            placeholder="Filter your tracks by title, genre, or album..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ padding: '9px 12px', fontSize: '13px' }}
          />

          {loadingSubs && submissions.length === 0 ? (
            <p style={{ color: '#888', fontSize: '13px' }}>Loading your submissions...</p>
          ) : filteredSubmissions.length === 0 ? (
            <div style={{ background: '#181818', borderRadius: '10px', padding: '24px', textAlign: 'center', color: '#888', fontSize: '13px' }}>
              {submissions.length === 0
                ? 'No tracks submitted yet. Use the studio form to upload your first track!'
                : 'No tracks match this filter.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '560px', overflowY: 'auto' }}>
              {filteredSubmissions.map((song) => {
                const status = song.status || 'approved';
                const isLocalOnly = String(song._id).startsWith('off_') || song.offlineCreated;
                const isCurrent = currentTrack?._id === song._id;
                const isEditing = editingId === song._id;
                const isBusy = busyTrackId === song._id;

                const statusBadge = isLocalOnly
                  ? { text: 'Queued Offline', bg: '#f39c1222', color: '#f39c12' }
                  : status === 'approved'
                    ? { text: 'Approved · Live', bg: '#1db95422', color: '#1db954' }
                    : status === 'rejected'
                      ? { text: 'Rejected', bg: '#e74c3c22', color: '#e74c3c' }
                      : { text: 'Pending Admin Approval', bg: '#f39c1222', color: '#f39c12' };

                return (
                  <div
                    key={song._id}
                    style={{
                      background: isCurrent ? '#18241b' : '#181818',
                      border: isCurrent ? '1px solid #1db954' : '1px solid #282828',
                      borderRadius: '12px',
                      padding: '12px 14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                        {song.coverImage ? (
                          <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '44px', height: '44px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: '44px', height: '44px', borderRadius: '6px', background: '#262626', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>🎵</div>
                        )}
                        <button
                          type="button"
                          onClick={() => playTrack(song, filteredSubmissions)}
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
                          title="Preview track"
                        >
                          {isCurrent && isPlaying ? '⏸' : '▶'}
                        </button>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: '700', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>
                              {song.mediaType === 'video' ? '🎬 ' : song.mediaType === 'podcast' ? '🎙️ ' : '🎵 '}
                              {song.title}
                            </span>
                          </div>
                          <div style={{ fontSize: '12px', color: '#888', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '2px' }}>
                            <span style={{ textTransform: 'capitalize' }}>
                              {song.mediaType === 'video' ? 'Video' : song.mediaType === 'podcast' ? 'Podcast' : song.genre || 'other'}
                            </span>
                            {(song.showName || song.album) && <span>· {song.showName || song.album}</span>}
                            <span>· {song.plays || 0} plays</span>
                            <span>· ZMW {Number(song.revenue || 0).toFixed(2)}</span>
                          </div>
                        </div>
                      </div>

                      <span style={{
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '11px',
                        fontWeight: '700',
                        background: statusBadge.bg,
                        color: statusBadge.color,
                        flexShrink: 0
                      }}>
                        {statusBadge.text}
                      </span>
                    </div>

                    {isEditing ? (
                      <div style={{ background: '#121212', border: '1px solid #2e2e2e', borderRadius: '8px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <input
                          type="text"
                          value={editForm.title}
                          onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                          placeholder="Track title"
                          style={{ padding: '8px 10px', fontSize: '13px' }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                          <select
                            value={editForm.mediaType || 'audio'}
                            onChange={(e) => setEditForm({ ...editForm, mediaType: e.target.value })}
                            style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #333', background: '#1a1a1a', color: '#fff', fontSize: '13px' }}
                          >
                            <option value="audio">Audio</option>
                            <option value="video">Video</option>
                            <option value="podcast">Podcast</option>
                          </select>
                          <select
                            value={editForm.genre}
                            onChange={(e) => setEditForm({ ...editForm, genre: e.target.value })}
                            style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #333', background: '#1a1a1a', color: '#fff', fontSize: '13px' }}
                          >
                            {GENRES.map((g) => (
                              <option key={g.value} value={g.value}>{g.label}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editForm.album}
                            onChange={(e) => setEditForm({ ...editForm, album: e.target.value })}
                            placeholder="Album / Show"
                            style={{ padding: '8px 10px', fontSize: '13px' }}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            style={{ padding: '6px 10px', background: '#222', color: '#ccc', border: '1px solid #333', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(song, status === 'rejected')}
                            disabled={isBusy}
                            style={{ padding: '6px 12px', background: '#1db954', color: '#000', border: 'none', borderRadius: '6px', fontWeight: '700', fontSize: '12px', cursor: 'pointer' }}
                          >
                            {status === 'rejected' ? 'Save & Resubmit' : 'Save Changes'}
                          </button>
                        </div>
                      </div>
                    ) : !isLocalOnly && (
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => startEdit(song)}
                          style={{ padding: '5px 10px', background: '#222', color: '#ddd', border: '1px solid #333', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}
                        >
                          Edit Info
                        </button>
                        {status === 'rejected' && (
                          <button
                            type="button"
                            onClick={() => handleResubmitDirect(song)}
                            disabled={isBusy}
                            style={{ padding: '5px 10px', background: '#1db95422', color: '#1db954', border: '1px solid #1db95455', borderRadius: '6px', fontWeight: '700', fontSize: '11px', cursor: 'pointer' }}
                          >
                            ↻ Resubmit for Approval
                          </button>
                        )}
                        {confirmDeleteId === song._id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleWithdrawTrack(song)}
                              disabled={isBusy}
                              style={{ padding: '5px 10px', background: '#e74c3c', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: '700', fontSize: '11px', cursor: 'pointer' }}
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              style={{ padding: '5px 10px', background: '#222', color: '#ccc', border: '1px solid #333', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(song._id)}
                            style={{ padding: '5px 10px', background: '#2a1818', color: '#e74c3c', border: '1px solid #e74c3c44', borderRadius: '6px', fontSize: '11px', cursor: 'pointer' }}
                          >
                            Withdraw
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
