import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { resolveAssetUrl } from '../config';
import {
  handleOfflineRequest,
  mergeOfflineSongsIntoList,
  hydratePendingFromIDB,
  flushSyncQueue,
  retrySyncQueue,
  getStoredToken,
  isOfflineSessionToken,
  getSyncQueue,
  purgeDeletedSongsLocallyAndIDB,
  filterOutDeletedSongs
} from '../services/offlineEngine';
import { ActivityLogPanel, UserManagementPanel, AdminSettingsPanel, TrackMetadataPreview, SubscriptionsRevenuePanel } from '../components/AdminPanels';

const GENRES = ['rock', 'pop', 'hip-hop', 'jazz', 'electronic', 'r&b', 'country', 'chill', 'coding', 'workout', 'worship', 'party', 'other'];

export default function Admin() {
  const { user, isOfflineSession } = useAuth();
  const { playTrack } = usePlayer();
  const [dashboard, setDashboard] = useState(null);
  const [songs, setSongs] = useState([]);
  const [users, setUsers] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [appSettings, setAppSettings] = useState(null);
  const [subscriptionSummary, setSubscriptionSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState('pending'); // 'songs' | 'pending' | 'approved' | 'rejected' | 'users' | 'subscriptions' | 'activity' | 'settings' | 'analytics'
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'audio' | 'video' | 'podcast'
  const [songSearch, setSongSearch] = useState('');
  const [selectedSongIds, setSelectedSongIds] = useState([]);
  const [hoveredSongId, setHoveredSongId] = useState(null);
  const [queuedCount, setQueuedCount] = useState(() => getSyncQueue().length);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [editingSong, setEditingSong] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [usingOfflineFallback, setUsingOfflineFallback] = useState(() => isOfflineSessionToken());

  const loadAdminData = useCallback(async (silent = false) => {
    if (!user || user.role !== 'admin') {
      setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      await hydratePendingFromIDB();
      const online = typeof navigator === 'undefined' || navigator.onLine;
      if (online && getSyncQueue().length > 0 && !getStoredToken()?.startsWith('offline.')) {
        await flushSyncQueue(api).catch(() => {});
      }
      setQueuedCount(getSyncQueue().length);

      const [dashRes, songsRes, usersRes, logsRes, settingsRes, subSummaryRes] = await Promise.all([
        api.get('/admin/dashboard').catch(() => ({ data: { data: null } })),
        api.get('/admin/songs'),
        api.get('/admin/users').catch(() => ({ data: { data: [] } })),
        api.get('/admin/activity-logs').catch(() => ({ data: { data: null } })),
        api.get('/admin/settings').catch(() => ({ data: { data: null } })),
        api.get('/api/subscriptions/admin/summary').catch(() => ({ data: { data: null } }))
      ]);
      const dash = dashRes.data?.data || null;
      const fellBack = Boolean(
        dashRes?.data?._offlineFallback ||
        songsRes?.data?._offlineFallback ||
        dashRes?.headers?.['x-smartplay-offline-fallback'] ||
        isOfflineSessionToken()
      );
      setUsingOfflineFallback(fellBack);
      setDashboard(dash);
      const serverSongs =
        Array.isArray(songsRes.data?.data)
          ? songsRes.data.data
          : Array.isArray(dash?.allSongs)
            ? dash.allSongs
            : Array.isArray(dash?.pendingList)
              ? dash.pendingList
              : [];
      setSongs(filterOutDeletedSongs(mergeOfflineSongsIntoList(serverSongs)));
      setUsers(usersRes.data?.data || dash?.allUsers || []);
      setActivityLogs(logsRes.data?.data || dash?.activityLogs || []);
      setAppSettings(settingsRes.data?.data || dash?.settings || null);
      setSubscriptionSummary(subSummaryRes.data?.data || dash?.subscriptionSummary || null);
      setQueuedCount(getSyncQueue().length);
    } catch (err) {
      // Defensive local offline fallback so Admin Console always loads even if network/token/server fails
      setUsingOfflineFallback(true);
      try {
        const [dashRes, songsRes, usersRes, logsRes, settingsRes, subRes] = await Promise.all([
          handleOfflineRequest({ method: 'get', url: '/admin/dashboard' }),
          handleOfflineRequest({ method: 'get', url: '/admin/songs' }),
          handleOfflineRequest({ method: 'get', url: '/admin/users' }),
          handleOfflineRequest({ method: 'get', url: '/admin/activity-logs' }),
          handleOfflineRequest({ method: 'get', url: '/admin/settings' }),
          handleOfflineRequest({ method: 'get', url: '/api/subscriptions/admin/summary' })
        ]);
        const dash = dashRes.data?.data || null;
        setDashboard(dash);
        setSongs(filterOutDeletedSongs(mergeOfflineSongsIntoList(songsRes.data?.data || [])));
        setUsers(usersRes.data?.data || []);
        setActivityLogs(logsRes.data?.data || dash?.activityLogs || []);
        setAppSettings(settingsRes.data?.data || dash?.settings || null);
        setSubscriptionSummary(subRes.data?.data || dash?.subscriptionSummary || null);
        setQueuedCount(getSyncQueue().length);
        setError('');
      } catch {
        if (!silent) {
          setError(err.response?.data?.error?.message || 'Failed to load admin data');
        }
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [user]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    const onQueueUpdate = (e) => {
      if (typeof e?.detail?.count === 'number') {
        setQueuedCount(e.detail.count);
      } else {
        setQueuedCount(getSyncQueue().length);
      }
      if (e?.detail?.syncedCount > 0 && user?.role === 'admin') {
        loadAdminData(true);
      }
    };
    const onFocusOrVisible = () => {
      if (user?.role === 'admin' && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
        loadAdminData(true);
      }
    };
    const onOnline = () => {
      if (user?.role === 'admin') {
        loadAdminData(true);
      }
    };
    const onSongsUpdated = () => {
      if (user?.role === 'admin') {
        loadAdminData(true);
      }
    };
    const onSongsDeleted = (e) => {
      const deletedSet = new Set((Array.isArray(e?.detail?.ids) ? e.detail.ids : []).map(String));
      if (deletedSet.size > 0) {
        setSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
        setSelectedSongIds((prev) => prev.filter((id) => !deletedSet.has(String(id))));
      }
    };
    window.addEventListener('smartplay:sync-queue-updated', onQueueUpdate);
    window.addEventListener('smartplay:songs-updated', onSongsUpdated);
    window.addEventListener('smartplay:songs-deleted', onSongsDeleted);
    window.addEventListener('focus', onFocusOrVisible);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const intervalId = window.setInterval(() => {
      if (user?.role === 'admin' && typeof navigator !== 'undefined' && navigator.onLine) {
        loadAdminData(true);
      }
    }, 15000);
    return () => {
      window.removeEventListener('smartplay:sync-queue-updated', onQueueUpdate);
      window.removeEventListener('smartplay:songs-updated', onSongsUpdated);
      window.removeEventListener('smartplay:songs-deleted', onSongsDeleted);
      window.removeEventListener('focus', onFocusOrVisible);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(intervalId);
    };
  }, [user, loadAdminData]);

  useEffect(() => {
    if (!hoveredSongId) return undefined;
    const autoHideTimer = window.setTimeout(() => {
      setHoveredSongId(null);
    }, 60000);
    return () => window.clearTimeout(autoHideTimer);
  }, [hoveredSongId]);

  const handleManualSync = async () => {
    setSyncingQueue(true);
    setError('');
    setNotice('');
    try {
      const result = await retrySyncQueue(api);
      const remaining = result?.remainingCount ?? getSyncQueue().length;
      setQueuedCount(remaining);
      if (result?.syncedCount > 0 && remaining === 0) {
        setNotice(`Synced ${result.syncedCount} queued offline action${result.syncedCount === 1 ? '' : 's'}!`);
      } else if (result?.syncedCount > 0) {
        setNotice(
          `Synced ${result.syncedCount} item(s). ${remaining} remaining${result.needsAuth ? ' — sign in online to finish syncing.' : '.'}`
        );
      } else if (result?.needsAuth || isOfflineSessionToken()) {
        setError(
          `Cannot sync ${remaining} queued item(s) while in an offline session. Please sign in online to sync and receive live submissions.`
        );
      } else if (result?.errorCount > 0) {
        setError(`Sync failed: ${result.lastError || 'Check connection and tap Retry Sync.'}`);
      } else {
        setNotice(remaining > 0 ? `${remaining} item(s) waiting in queue.` : 'Offline queue is clear.');
      }
      await loadAdminData();
    } catch {
      setError('Could not sync queued actions right now.');
    } finally {
      setSyncingQueue(false);
    }
  };

  const handleSongAction = async (action, songId) => {
    setBusyId(songId);
    setError('');
    setNotice('');
    try {
      if (action === 'approve') {
        await api.post('/admin/approve-song', { songId });
        setNotice('Song approved and published!');
      } else if (action === 'reject') {
        await api.post('/admin/reject-song', { songId });
        setNotice('Song rejected.');
      } else if (action === 'delete') {
        const delRes = await api.delete(`/admin/songs/${songId}`);
        await purgeDeletedSongsLocallyAndIDB([songId], {
          recordTombstone: true,
          clearQueuedServerDeletes: !delRes?.data?._offlineFallback
        });
        setSongs((prev) => prev.filter((s) => String(s._id) !== String(songId)));
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                allSongs: Array.isArray(prev.allSongs)
                  ? prev.allSongs.filter((s) => String(s._id) !== String(songId))
                  : prev.allSongs,
                pendingList: Array.isArray(prev.pendingList)
                  ? prev.pendingList.filter((s) => String(s._id) !== String(songId))
                  : prev.pendingList
              }
            : prev
        );
        setSelectedSongIds((prev) => prev.filter((id) => String(id) !== String(songId)));
        setQueuedCount(getSyncQueue().length);
        setConfirmDeleteId(null);
        setNotice('Song deleted permanently.');
      }
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSongEdit = async (e) => {
    e.preventDefault();
    if (!editingSong) return;
    setBusyId(editingSong._id);
    setError('');
    setNotice('');
    try {
      await api.put(`/admin/songs/${editingSong._id}`, {
        title: editingSong.title,
        artistName: editingSong.artistName,
        genre: editingSong.genre,
        album: editingSong.album,
        mediaType: editingSong.mediaType || 'audio',
        showName: editingSong.showName || '',
        category: editingSong.category || '',
        description: editingSong.description || '',
        status: editingSong.status
      });
      setNotice(`Updated "${editingSong.title}".`);
      setEditingSong(null);
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update song');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllPending = async () => {
    const pending = songs.filter((s) => s.status === 'pending');
    if (pending.length === 0) return;
    setBusyId('ALL');
    setError('');
    setNotice('');
    try {
      await api.post('/admin/approve-all-pending');
      for (const s of pending) {
        if (String(s._id).startsWith('off_')) {
          await api.post('/admin/approve-song', { songId: s._id });
        }
      }
      setSelectedSongIds([]);
      setNotice(`Approved ${pending.length} pending ${pending.length === 1 ? 'song' : 'songs'}!`);
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to approve pending songs');
    } finally {
      setBusyId(null);
    }
  };

  const toggleSongSelection = (songId) => {
    setSelectedSongIds((prev) =>
      prev.includes(songId) ? prev.filter((id) => id !== songId) : [...prev, songId]
    );
  };

  const handleBulkSelectedAction = async (action, targetIds) => {
    if (!Array.isArray(targetIds) || targetIds.length === 0) return;
    const bulkState =
      action === 'approve' ? 'BULK_APPROVE' : action === 'reject' ? 'BULK_REJECT' : 'BULK_DELETE';
    setBusyId(bulkState);
    setError('');
    setNotice('');
    try {
      const isLocalId = (id) => String(id).startsWith('off_') || String(id).startsWith('local_');
      const serverIds = targetIds.filter((id) => !isLocalId(id));
      const offIds = targetIds.filter((id) => isLocalId(id));
      const endpoint =
        action === 'approve'
          ? '/admin/approve-songs'
          : action === 'reject'
            ? '/admin/reject-songs'
            : '/admin/delete-songs';
      let bulkRes = null;
      if (serverIds.length > 0) {
        bulkRes = await api.post(endpoint, { songIds: serverIds });
      }
      if (offIds.length > 0) {
        await handleOfflineRequest({ method: 'post', url: endpoint, data: { songIds: offIds } });
      }
      if (action === 'delete') {
        await purgeDeletedSongsLocallyAndIDB(targetIds, {
          recordTombstone: true,
          clearQueuedServerDeletes: serverIds.length === 0 || Boolean(bulkRes && !bulkRes?.data?._offlineFallback)
        });
        const targetSet = new Set(targetIds.map(String));
        setSongs((prev) => prev.filter((s) => s && !targetSet.has(String(s._id || ''))));
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                allSongs: Array.isArray(prev.allSongs)
                  ? prev.allSongs.filter((s) => s && !targetSet.has(String(s._id || '')))
                  : prev.allSongs,
                pendingList: Array.isArray(prev.pendingList)
                  ? prev.pendingList.filter((s) => s && !targetSet.has(String(s._id || '')))
                  : prev.pendingList
              }
            : prev
        );
        setQueuedCount(getSyncQueue().length);
      }
      setSelectedSongIds([]);
      setNotice(
        action === 'approve'
          ? `Approved ${targetIds.length} selected ${targetIds.length === 1 ? 'song' : 'songs'} and published!`
          : action === 'reject'
            ? `Rejected ${targetIds.length} selected ${targetIds.length === 1 ? 'song' : 'songs'}.`
            : `Deleted ${targetIds.length} selected ${targetIds.length === 1 ? 'song' : 'songs'} permanently.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || `Failed to ${action} selected songs`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFreeze = async (userId) => {
    setBusyId(userId);
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/admin/users/${userId}/freeze`);
      const updated = res.data?.data;
      setNotice(updated?.frozen ? `Froze ${updated.username || 'user'}.` : `Unfroze ${updated?.username || 'user'}.`);
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update user');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleChange = async (userId, role) => {
    setBusyId(userId);
    setError('');
    setNotice('');
    try {
      await api.put(`/admin/users/${userId}`, { role });
      setNotice(`Updated user role to ${role}.`);
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update user role');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (userId) => {
    setBusyId(userId);
    setError('');
    setNotice('');
    try {
      await api.delete(`/admin/users/${userId}`);
      setNotice('User account deleted.');
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not delete user');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (nextSettings) => {
    setSavingSettings(true);
    setError('');
    setNotice('');
    try {
      const res = await api.put('/admin/settings', nextSettings);
      const saved = res.data?.data || nextSettings;
      setAppSettings(saved);
      window.dispatchEvent(new CustomEvent('smartplay:settings-updated', { detail: saved }));
      setNotice('Platform settings saved successfully!');
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!user) {
    return (
      <div style={{ maxWidth: '480px', margin: '60px auto', background: '#121212', border: '1px solid #262626', borderRadius: '14px', padding: '28px', textAlign: 'center', color: '#fff' }}>
        <h2 style={{ marginBottom: '10px' }}>Admin Panel</h2>
        <p style={{ color: '#999', marginBottom: '20px' }}>
          Please log in with an administrator account to access the SmartPlay Admin Console.
        </p>
        <Link
          to="/login"
          style={{ display: 'inline-block', padding: '10px 24px', background: '#1db954', color: '#000', borderRadius: '20px', fontWeight: 'bold', textDecoration: 'none' }}
        >
          Go to Login
        </Link>
      </div>
    );
  }

  if (user.role !== 'admin') {
    return (
      <div style={{ maxWidth: '480px', margin: '60px auto', background: '#121212', border: '1px solid #262626', borderRadius: '14px', padding: '28px', textAlign: 'center', color: '#fff' }}>
        <h2 style={{ marginBottom: '10px' }}>Admin Access Required</h2>
        <p style={{ color: '#999', marginBottom: '20px' }}>
          Your account ({user.email}) has role <strong>{user.role}</strong>. Log in as an administrator to manage songs and users.
        </p>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
          <Link to="/dashboard" style={{ padding: '10px 18px', background: '#222', color: '#fff', borderRadius: '8px', textDecoration: 'none' }}>
            Back to Dashboard
          </Link>
          <Link to="/login" style={{ padding: '10px 18px', background: '#1db954', color: '#000', borderRadius: '8px', fontWeight: 'bold', textDecoration: 'none' }}>
            Switch Account
          </Link>
        </div>
      </div>
    );
  }

  const pendingSongs = songs.filter((s) => s.status === 'pending');
  const approvedSongs = songs.filter((s) => (s.status || 'approved') === 'approved');
  const rejectedSongs = songs.filter((s) => s.status === 'rejected');

  const stats = {
    totalUsers: users.length || dashboard?.stats?.totalUsers || 0,
    approvedSongs: approvedSongs.length,
    pendingSongs: pendingSongs.length,
    totalStreams: dashboard?.stats?.totalStreams ?? songs.reduce((a, s) => a + (s.plays || 0), 0),
    totalDownloads: dashboard?.stats?.totalDownloads ?? songs.reduce((a, s) => a + (s.downloads || 0), 0),
    totalRevenue: dashboard?.stats?.totalRevenue ?? songs.reduce((a, s) => a + (s.revenue || 0), 0),
    activeSubscribers: subscriptionSummary?.activeSubscribers ?? dashboard?.stats?.activeSubscribers ?? 0,
    mrr: subscriptionSummary?.mrr ?? dashboard?.stats?.mrr ?? 0
  };

  const isSongTab = activeTab === 'pending' || activeTab === 'approved' || activeTab === 'rejected' || activeTab === 'songs';
  const baseSongs =
    activeTab === 'pending'
      ? pendingSongs
      : activeTab === 'approved'
        ? approvedSongs
        : activeTab === 'rejected'
          ? rejectedSongs
          : songs;
  const qSong = songSearch.trim().toLowerCase();
  const typeFilteredSongs = mediaFilter === 'all'
    ? baseSongs
    : baseSongs.filter((s) => (s.mediaType || 'audio') === mediaFilter);
  const displayedSongs = qSong
    ? typeFilteredSongs.filter((s) =>
        (s.title || '').toLowerCase().includes(qSong) ||
        (s.artistName || s.artist?.username || '').toLowerCase().includes(qSong) ||
        (s.genre || '').toLowerCase().includes(qSong) ||
        (s.album || '').toLowerCase().includes(qSong) ||
        (s.showName || '').toLowerCase().includes(qSong)
      )
    : typeFilteredSongs;

  const visibleSongIds = displayedSongs.map((s) => s._id);
  const visibleIdSet = new Set(visibleSongIds);
  const selectedVisibleIds = selectedSongIds.filter((id) => visibleIdSet.has(id));
  const selectedVisibleSongs = displayedSongs.filter((s) => selectedVisibleIds.includes(s._id));
  const selectedApprovableIds = selectedVisibleSongs
    .filter((s) => (s.status || 'approved') !== 'approved')
    .map((s) => s._id);
  const selectedRejectableIds = selectedVisibleSongs
    .filter((s) => s.status !== 'rejected')
    .map((s) => s._id);
  const allVisibleSelected = visibleSongIds.length > 0 && selectedVisibleIds.length === visibleSongIds.length;
  const someVisibleSelected = selectedVisibleIds.length > 0 && selectedVisibleIds.length < visibleSongIds.length;
  const bulkBusy =
    busyId === 'ALL' || busyId === 'BULK_APPROVE' || busyId === 'BULK_REJECT' || busyId === 'BULK_DELETE';

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedSongIds((prev) => prev.filter((id) => !visibleIdSet.has(id)));
    } else {
      setSelectedSongIds((prev) => Array.from(new Set([...prev, ...visibleSongIds])));
    }
  };

  return (
    <div style={{ color: '#fff', maxWidth: '1100px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '4px' }}>
            <h2 style={{ fontSize: '28px', margin: 0 }}>Admin Console</h2>
            {(user?.isOwner || user?.email?.toLowerCase() === 'bornfacek135@gmail.com') && (
              <span style={{ padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1255' }}>
                👑 Platform Owner / Admin
              </span>
            )}
          </div>
          <p style={{ color: '#888' }}>Approve uploaded tracks, manage users and songs, inspect activity logs, and configure app settings</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {queuedCount > 0 && (
            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncingQueue}
              style={{ padding: '8px 16px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244', borderRadius: '18px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
            >
              {syncingQueue ? 'Syncing...' : `↻ Retry Sync (${queuedCount})`}
            </button>
          )}
          <button
            onClick={loadAdminData}
            disabled={loading}
            style={{ padding: '8px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '18px', cursor: 'pointer', fontSize: '13px' }}
          >
            {loading ? 'Refreshing...' : '↻ Refresh'}
          </button>
        </div>
      </div>

      {(isOfflineSession || usingOfflineFallback) && (
        <div style={{
          background: '#f39c1222',
          border: '1px solid #f39c1266',
          color: '#f7c568',
          padding: '12px 16px',
          borderRadius: '10px',
          marginBottom: '18px',
          fontSize: '13px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}>
          <span>
            {typeof navigator === 'undefined' || navigator.onLine
              ? '🔒 Offline Session Active — Viewing local cached data, not live server submissions. Sign in online to sync and manage artist uploads.'
              : '📡 Offline Mode — Viewing cached local data. Queued actions will sync automatically when online.'}
          </span>
          {(typeof navigator === 'undefined' || navigator.onLine) && (
            <Link
              to="/login"
              style={{
                padding: '6px 14px',
                background: '#1db954',
                color: '#000',
                borderRadius: '16px',
                fontWeight: 'bold',
                textDecoration: 'none',
                fontSize: '12px'
              }}
            >
              Sign In Online →
            </Link>
          )}
        </div>
      )}

      {error && (
        <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c44', color: '#e74c3c', padding: '12px 16px', borderRadius: '10px', marginBottom: '18px' }}>
          {error}
        </div>
      )}

      {notice && (
        <div style={{ background: '#1db95422', border: '1px solid #1db95444', color: '#1db954', padding: '12px 16px', borderRadius: '10px', marginBottom: '18px' }}>
          {notice}
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        {[
          { label: 'Total Users', value: stats.totalUsers, color: '#1db954' },
          { label: 'Approved Songs', value: stats.approvedSongs, color: '#3498db' },
          { label: 'Pending Approval', value: stats.pendingSongs, color: '#e74c3c' },
          { label: 'Total Streams', value: stats.totalStreams, color: '#f39c12' },
          { label: 'Downloads', value: stats.totalDownloads, color: '#9b59b6' },
          { label: 'Total Revenue', value: `ZMW ${Number(stats.totalRevenue || 0).toFixed(2)}`, color: '#1db954' },
          { label: 'Subscribers / MRR', value: `${stats.activeSubscribers} · ZMW ${Number(stats.mrr || 0).toFixed(2)}`, color: '#bb86fc' }
        ].map((card) => (
          <div key={card.label} style={{ background: '#121212', border: '1px solid #222', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: card.color }}>{card.value}</div>
            <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>{card.label}</div>
          </div>
        ))}
      </div>

      {pendingSongs.length > 0 && (
        <div style={{
          background: '#f39c121f',
          border: '1px solid #f39c1266',
          borderRadius: '12px',
          padding: '14px 16px',
          marginBottom: '18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <div style={{ fontWeight: 'bold', fontSize: '15px', color: '#f7c568' }}>
              ⏳ {pendingSongs.length} {pendingSongs.length === 1 ? 'song is' : 'songs are'} awaiting admin approval
            </div>
            <div style={{ fontSize: '12px', color: '#ddd', marginTop: '2px' }}>
              Review newly uploaded tracks before they publish to the public Library.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {activeTab !== 'pending' && (
              <button
                type="button"
                onClick={() => setActiveTab('pending')}
                style={{
                  padding: '8px 14px',
                  background: '#f39c12',
                  color: '#000',
                  border: 'none',
                  borderRadius: '18px',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                View Pending ({pendingSongs.length})
              </button>
            )}
            <button
              type="button"
              onClick={handleApproveAllPending}
              disabled={busyId === 'ALL'}
              style={{
                padding: '8px 14px',
                background: '#1db954',
                color: '#000',
                border: 'none',
                borderRadius: '18px',
                fontWeight: 'bold',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              {busyId === 'ALL' ? 'Approving...' : `✓ Approve All (${pendingSongs.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
        {[
          { id: 'songs', label: `🎵 All (${songs.length})` },
          { id: 'pending', label: `⏳ Pending (${pendingSongs.length})` },
          { id: 'approved', label: `✓ Approved (${approvedSongs.length})` },
          { id: 'rejected', label: `✕ Rejected (${rejectedSongs.length})` },
          { id: 'users', label: `👥 Users (${users.length})` },
          { id: 'subscriptions', label: `💳 Subscriptions (${stats.activeSubscribers})` },
          { id: 'activity', label: `📜 Activity Log (${activityLogs.length})` },
          { id: 'settings', label: '⚙️ Settings' },
          { id: 'analytics', label: '📊 Analytics' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '8px 16px',
              borderRadius: '20px',
              border: activeTab === tab.id ? '1px solid #1db954' : '1px solid #333',
              background: activeTab === tab.id ? '#1db954' : '#181818',
              color: activeTab === tab.id ? '#000' : '#fff',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && songs.length === 0 ? (
        <p style={{ color: '#888' }}>Loading admin console...</p>
      ) : isSongTab ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 240px', maxWidth: '440px' }}>
              <input
                type="text"
                placeholder="Search tracks by title, artist, genre, or album..."
                value={songSearch}
                onChange={(e) => setSongSearch(e.target.value)}
                style={{ width: '100%', padding: '9px 14px', background: '#141414', border: '1px solid #2b2b2b', borderRadius: '10px', color: '#fff', fontSize: '13px' }}
              />
              {songSearch && (
                <button
                  type="button"
                  onClick={() => setSongSearch('')}
                  style={{ padding: '8px 10px', background: '#222', color: '#aaa', border: '1px solid #333', borderRadius: '8px', cursor: 'pointer', fontSize: '12px' }}
                >
                  ✕
                </button>
              )}
            </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: 'All Types' },
                  { id: 'audio', label: '🎵 Audio' },
                  { id: 'video', label: '🎬 Video' },
                  { id: 'podcast', label: '🎙️ Podcast' }
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMediaFilter(m.id)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '14px',
                      border: mediaFilter === m.id ? '1px solid #1db954' : '1px solid #333',
                      background: mediaFilter === m.id ? '#1db95422' : '#181818',
                      color: mediaFilter === m.id ? '#1db954' : '#ccc',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {(activeTab === 'pending' || activeTab === 'songs') && pendingSongs.length > 0 && (
              <button
                onClick={handleApproveAllPending}
                disabled={busyId === 'ALL'}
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
                {busyId === 'ALL' ? 'Approving...' : `✓ Approve All Pending (${pendingSongs.length})`}
              </button>
            )}
          </div>

          {editingSong && (
            <form
              onSubmit={handleSaveSongEdit}
              style={{
                background: '#161b18',
                border: '1px solid #1db95466',
                borderRadius: '12px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Edit Track Metadata</strong>
                <button
                  type="button"
                  onClick={() => setEditingSong(null)}
                  style={{ background: 'transparent', border: 'none', color: '#aaa', cursor: 'pointer', fontSize: '13px' }}
                >
                  ✕ Cancel
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                <input
                  type="text"
                  placeholder="Title"
                  value={editingSong.title || ''}
                  onChange={(e) => setEditingSong({ ...editingSong, title: e.target.value })}
                  required
                />
                <input
                  type="text"
                  placeholder="Artist / Host Name"
                  value={editingSong.artistName || ''}
                  onChange={(e) => setEditingSong({ ...editingSong, artistName: e.target.value })}
                />
                <input
                  type="text"
                  placeholder="Album / Show"
                  value={editingSong.album || ''}
                  onChange={(e) => setEditingSong({ ...editingSong, album: e.target.value })}
                />
                <select
                  value={editingSong.mediaType || 'audio'}
                  onChange={(e) => setEditingSong({ ...editingSong, mediaType: e.target.value })}
                  style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                >
                  <option value="audio">audio</option>
                  <option value="video">video</option>
                  <option value="podcast">podcast</option>
                </select>
                <select
                  value={editingSong.genre || 'other'}
                  onChange={(e) => setEditingSong({ ...editingSong, genre: e.target.value })}
                  style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                >
                  {GENRES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                <select
                  value={editingSong.status || 'approved'}
                  onChange={(e) => setEditingSong({ ...editingSong, status: e.target.value })}
                  style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '8px' }}
                >
                  <option value="pending">pending</option>
                  <option value="approved">approved</option>
                  <option value="rejected">rejected</option>
                </select>
              </div>
              {editingSong.mediaType === 'podcast' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <input
                    type="text"
                    placeholder="Podcast Show Name"
                    value={editingSong.showName || ''}
                    onChange={(e) => setEditingSong({ ...editingSong, showName: e.target.value })}
                  />
                  <input
                    type="text"
                    placeholder="Category"
                    value={editingSong.category || ''}
                    onChange={(e) => setEditingSong({ ...editingSong, category: e.target.value })}
                  />
                </div>
              )}
              <input
                type="text"
                placeholder="Description / Notes (optional)"
                value={editingSong.description || ''}
                onChange={(e) => setEditingSong({ ...editingSong, description: e.target.value })}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="submit"
                  disabled={busyId === editingSong._id}
                  style={{ padding: '8px 18px', background: '#1db954', color: '#000', border: 'none', borderRadius: '18px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
                >
                  Save Track Changes
                </button>
              </div>
            </form>
          )}

          {displayedSongs.length > 0 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                background: '#141414',
                border: selectedVisibleIds.length > 0 ? '1px solid #1db95466' : '1px solid #262626',
                borderRadius: '10px',
                padding: '10px 14px'
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: '600', color: '#e5e5e5' }}>
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someVisibleSelected;
                  }}
                  onChange={toggleSelectAllVisible}
                  style={{ width: '16px', height: '16px', accentColor: '#1db954', cursor: 'pointer' }}
                />
                <span>Select All ({displayedSongs.length})</span>
                {selectedVisibleIds.length > 0 && (
                  <span style={{ fontSize: '12px', color: '#1db954', fontWeight: 'bold' }}>
                    · {selectedVisibleIds.length} selected
                  </span>
                )}
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {(activeTab === 'pending' || activeTab === 'rejected' || activeTab === 'songs') && (
                  <button
                    type="button"
                    onClick={() => handleBulkSelectedAction('approve', selectedApprovableIds)}
                    disabled={selectedApprovableIds.length === 0 || bulkBusy}
                    style={{
                      padding: '7px 14px',
                      background: selectedApprovableIds.length > 0 ? '#1db954' : '#222',
                      color: selectedApprovableIds.length > 0 ? '#000' : '#666',
                      border: 'none',
                      borderRadius: '8px',
                      fontWeight: 'bold',
                      fontSize: '12px',
                      cursor: selectedApprovableIds.length > 0 && !bulkBusy ? 'pointer' : 'not-allowed'
                    }}
                  >
                    {busyId === 'BULK_APPROVE' ? 'Approving...' : `✓ Approve Selected (${selectedApprovableIds.length})`}
                  </button>
                )}
                {(activeTab === 'pending' || activeTab === 'approved' || activeTab === 'songs') && (
                  <button
                    type="button"
                    onClick={() => handleBulkSelectedAction('reject', selectedRejectableIds)}
                    disabled={selectedRejectableIds.length === 0 || bulkBusy}
                    style={{
                      padding: '7px 14px',
                      background: selectedRejectableIds.length > 0 ? '#f39c1222' : '#222',
                      color: selectedRejectableIds.length > 0 ? '#f39c12' : '#666',
                      border: selectedRejectableIds.length > 0 ? '1px solid #f39c1255' : '1px solid #333',
                      borderRadius: '8px',
                      fontWeight: 'bold',
                      fontSize: '12px',
                      cursor: selectedRejectableIds.length > 0 && !bulkBusy ? 'pointer' : 'not-allowed'
                    }}
                  >
                    {busyId === 'BULK_REJECT' ? 'Rejecting...' : `✕ Reject Selected (${selectedRejectableIds.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleBulkSelectedAction('delete', selectedVisibleIds)}
                  disabled={selectedVisibleIds.length === 0 || bulkBusy}
                  style={{
                    padding: '7px 14px',
                    background: selectedVisibleIds.length > 0 ? '#e74c3c' : '#222',
                    color: selectedVisibleIds.length > 0 ? '#fff' : '#666',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 'bold',
                    fontSize: '12px',
                    cursor: selectedVisibleIds.length > 0 && !bulkBusy ? 'pointer' : 'not-allowed'
                  }}
                >
                  {busyId === 'BULK_DELETE' ? 'Deleting...' : `🗑 Delete Selected (${selectedVisibleIds.length})`}
                </button>
                {selectedVisibleIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedSongIds([])}
                    disabled={bulkBusy}
                    style={{
                      padding: '7px 10px',
                      background: '#222',
                      color: '#bbb',
                      border: '1px solid #333',
                      borderRadius: '8px',
                      fontSize: '12px',
                      cursor: 'pointer'
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {displayedSongs.length === 0 ? (
            <div style={{ background: '#121212', padding: '24px', borderRadius: '12px', color: '#888', textAlign: 'center' }}>
              {activeTab === 'pending'
                ? 'No pending songs awaiting approval.'
                : activeTab === 'approved'
                  ? 'No approved songs yet.'
                  : activeTab === 'rejected'
                    ? 'No rejected songs.'
                    : 'No songs found.'}
            </div>
          ) : (
            displayedSongs.map((song) => {
              const status = song.status || 'approved';
              const isSelected = selectedVisibleIds.includes(song._id);
              const isOfflineQueued = String(song._id).startsWith('off_') || song.offlineCreated;
              const isHovered = hoveredSongId === song._id;
              return (
                <div
                  key={song._id}
                  onMouseEnter={() => setHoveredSongId(song._id)}
                  onMouseLeave={() => setHoveredSongId((cur) => (cur === song._id ? null : cur))}
                  style={{
                    position: 'relative',
                    zIndex: isHovered ? 30 : 1,
                    background: isSelected ? '#142018' : '#121212',
                    border: isSelected ? '1px solid #1db95488' : isHovered ? '1px solid #3c3c3c' : '1px solid #222',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px'
                  }}
                >
                  <TrackMetadataPreview song={song} visible={isHovered} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${song.title}`}
                      checked={isSelected}
                      onChange={() => toggleSongSelection(song._id)}
                      style={{ width: '17px', height: '17px', accentColor: '#1db954', cursor: 'pointer', flexShrink: 0 }}
                    />
                    {song.coverImage ? (
                      <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '42px', height: '42px', borderRadius: '6px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '42px', height: '42px', borderRadius: '6px', background: '#222', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {song.mediaType === 'video' ? '🎬' : song.mediaType === 'podcast' ? '🎙️' : '🎵'}
                      </div>
                    )}
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span>{song.title}</span>
                        {song.mediaType === 'video' && (
                          <span style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '10px', background: '#3498db22', color: '#5dade2', border: '1px solid #3498db44' }}>
                            🎬 Video
                          </span>
                        )}
                        {song.mediaType === 'podcast' && (
                          <span style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '10px', background: '#9b59b622', color: '#bb86fc', border: '1px solid #9b59b644' }}>
                            🎙️ Podcast
                          </span>
                        )}
                        {isOfflineQueued && (
                          <span style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '10px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244' }}>
                            Offline Queued
                          </span>
                        )}
                        <button
                          type="button"
                          onFocus={() => setHoveredSongId(song._id)}
                          onBlur={() => setHoveredSongId((cur) => (cur === song._id ? null : cur))}
                          onClick={() => setHoveredSongId((cur) => (cur === song._id ? null : song._id))}
                          aria-label={`Preview metadata for ${song.title}`}
                          style={{
                            fontSize: '11px',
                            padding: '1px 7px',
                            borderRadius: '10px',
                            background: isHovered ? '#1db95422' : '#222',
                            color: isHovered ? '#1db954' : '#999',
                            border: isHovered ? '1px solid #1db95444' : '1px solid #333',
                            cursor: 'pointer'
                          }}
                        >
                          ⓘ Info
                        </button>
                      </div>
                      <div style={{ color: '#888', fontSize: '12px', marginTop: '2px' }}>
                        {song.artistName || song.artist?.username || 'Unknown Artist'} · {song.genre || 'other'} ·{' '}
                        <span style={{
                          color: status === 'approved' ? '#1db954' : status === 'rejected' ? '#e74c3c' : '#f39c12',
                          fontWeight: 'bold'
                        }}>
                          {status.toUpperCase()}
                        </span>
                        {' '}· ▶ {song.plays || 0} · ⬇ {song.downloads || 0}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      onClick={() => playTrack(song, displayedSongs)}
                      style={{ padding: '7px 12px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                    >
                      ▶ Play
                    </button>
                    {status !== 'approved' && (
                      <button
                        onClick={() => handleSongAction('approve', song._id)}
                        disabled={busyId === song._id || bulkBusy}
                        style={{ padding: '7px 12px', background: '#1db954', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
                      >
                        ✓ Approve
                      </button>
                    )}
                    {status !== 'rejected' && (
                      <button
                        onClick={() => handleSongAction('reject', song._id)}
                        disabled={busyId === song._id || bulkBusy}
                        style={{ padding: '7px 12px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        ✕ Reject
                      </button>
                    )}
                    <button
                      onClick={() => setEditingSong({ ...song })}
                      style={{ padding: '7px 12px', background: '#1f2937', color: '#93c5fd', border: '1px solid #3b82f644', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                    >
                      ✏️ Edit
                    </button>
                    {confirmDeleteId === song._id ? (
                      <>
                        <button
                          onClick={() => handleSongAction('delete', song._id)}
                          disabled={busyId === song._id}
                          style={{ padding: '7px 12px', background: '#e74c3c', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Confirm
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          style={{ padding: '7px 10px', background: '#222', color: '#ccc', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(song._id)}
                        style={{ padding: '7px 12px', background: '#2a1818', color: '#e74c3c', border: '1px solid #e74c3c44', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        🗑 Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : activeTab === 'users' ? (
        <UserManagementPanel
          users={users}
          currentUserId={user?.id || user?._id}
          busyId={busyId}
          onRoleChange={handleRoleChange}
          onToggleFreeze={handleToggleFreeze}
          onDeleteUser={handleDeleteUser}
        />
      ) : activeTab === 'subscriptions' ? (
        <SubscriptionsRevenuePanel
          summary={subscriptionSummary}
          onRefresh={() => loadAdminData(false)}
          refreshing={loading}
        />
      ) : activeTab === 'activity' ? (
        <ActivityLogPanel logs={activityLogs} />
      ) : activeTab === 'settings' ? (
        <AdminSettingsPanel
          settings={appSettings}
          onSave={handleSaveSettings}
          saving={savingSettings}
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '18px' }}>
          <div style={{ background: '#121212', border: '1px solid #222', borderRadius: '12px', padding: '18px' }}>
            <h4 style={{ margin: '0 0 12px' }}>Top Artists</h4>
            {(dashboard?.topArtists || []).map((a, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #1e1e1e', fontSize: '13px' }}>
                <span>{a.artistName}</span>
                <span style={{ color: '#1db954', fontWeight: 'bold' }}>{a.streams} plays</span>
              </div>
            ))}
          </div>
          <div style={{ background: '#121212', border: '1px solid #222', borderRadius: '12px', padding: '18px' }}>
            <h4 style={{ margin: '0 0 12px' }}>Top Genres</h4>
            {(dashboard?.genreStats || []).map((g, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #1e1e1e', fontSize: '13px' }}>
                <span style={{ textTransform: 'capitalize' }}>{g._id || 'Other'}</span>
                <span style={{ color: '#3498db', fontWeight: 'bold' }}>{g.count} tracks · {g.totalPlays} plays</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
