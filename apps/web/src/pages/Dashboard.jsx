import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import MotionBackground from '../components/MotionBackground';
import { resolveAssetUrl } from '../config';
import {
  handleOfflineRequest,
  mergeOfflineSongsIntoList,
  dedupeSongsList,
  hydratePendingFromIDB,
  flushSyncQueue,
  retrySyncQueue,
  getQueuedUploadItems,
  discardQueuedUpload,
  getStoredToken,
  isOfflineSessionToken,
  getSyncQueue,
  purgeDeletedSongsLocallyAndIDB
} from '../services/offlineEngine';
import { ActivityLogPanel, UserManagementPanel, AdminSettingsPanel, TrackMetadataPreview, SubscriptionsRevenuePanel } from '../components/AdminPanels';
import ListeningStatsPanel from '../components/ListeningStatsPanel';

export default function Dashboard() {
  const { user, isOfflineSession } = useAuth();
  const { playTrack } = usePlayer();
  const [data, setData] = useState(null);
  const [allSongs, setAllSongs] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [appSettings, setAppSettings] = useState(null);
  const [subscriptionSummary, setSubscriptionSummary] = useState(null);
  const [adminSection, setAdminSection] = useState('songs'); // 'songs' | 'subscriptions' | 'activity' | 'users' | 'settings' | 'listening'
  const [artistTab, setArtistTab] = useState('overview'); // 'overview' | 'listening'
  const [statusFilter, setStatusFilter] = useState('pending'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [songSearch, setSongSearch] = useState('');
  const [selectedSongIds, setSelectedSongIds] = useState([]);
  const [hoveredSongId, setHoveredSongId] = useState(null);
  const [queuedCount, setQueuedCount] = useState(() => getSyncQueue().length);
  const [queuedUploads, setQueuedUploads] = useState(() => getQueuedUploadItems());
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [retryingSongId, setRetryingSongId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [syncErrorNotice, setSyncErrorNotice] = useState('');
  const [usingOfflineFallback, setUsingOfflineFallback] = useState(() => isOfflineSessionToken());
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const applyAdminPayload = (dash) => {
    if (Array.isArray(dash?.allSongs)) {
      setAllSongs(mergeOfflineSongsIntoList(dash.allSongs));
    } else if (Array.isArray(dash?.pendingList)) {
      setAllSongs(mergeOfflineSongsIntoList(dash.pendingList));
    }
    if (Array.isArray(dash?.allUsers)) {
      setAllUsers(dash.allUsers);
    }
    if (Array.isArray(dash?.activityLogs)) {
      setActivityLogs(dash.activityLogs);
    }
    if (dash?.settings) {
      setAppSettings(dash.settings);
    }
    if (dash?.subscriptionSummary) {
      setSubscriptionSummary(dash.subscriptionSummary);
    }
    return Array.isArray(dash?.allSongs);
  };

  const fetchDashboard = useCallback(async () => {
    if (!user) return;
    setRetrying(true);
    try {
      await hydratePendingFromIDB();
      const online = typeof navigator === 'undefined' || navigator.onLine;
      if (online && getSyncQueue().length > 0 && !getStoredToken()?.startsWith('offline.')) {
        await flushSyncQueue(api).catch(() => {});
      }
      setQueuedCount(getSyncQueue().length);
      setQueuedUploads(getQueuedUploadItems());

      const res = await api.get('/admin/dashboard');
      const fellBack = Boolean(
        res?.data?._offlineFallback ||
        res?.headers?.['x-smartplay-offline-fallback'] ||
        isOfflineSessionToken()
      );
      setUsingOfflineFallback(fellBack);
      let dash = res.data.data;
      if (user.role === 'artist' && dash) {
        const merged = mergeOfflineSongsIntoList(dash.mySongs || []);
        const emailLower = (user.email || '').toLowerCase();
        const myMerged = dedupeSongsList(
          merged.filter((s) => {
            if (!String(s._id).startsWith('off_')) return true;
            return (
              s.artist === user.id ||
              s.artist === user._id ||
              (user.username && s.artistName === user.username) ||
              (emailLower && s.artistEmail?.toLowerCase() === emailLower)
            );
          })
        );
        dash = {
          ...dash,
          mySongs: myMerged,
          pendingSongs: myMerged.filter((s) => s.status === 'pending').length
        };
      }
      setData(dash);

      if (user.role === 'admin') {
        const hasAll = applyAdminPayload(dash);
        if (!hasAll) {
          try {
            const songsRes = await api.get('/admin/songs');
            setAllSongs(mergeOfflineSongsIntoList(songsRes.data?.data || []));
          } catch {}
        }
        if (!Array.isArray(dash?.activityLogs)) {
          try {
            const logsRes = await api.get('/admin/activity-logs');
            setActivityLogs(logsRes.data?.data || []);
          } catch {}
        }
        if (!dash?.settings) {
          try {
            const setRes = await api.get('/admin/settings');
            setAppSettings(setRes.data?.data || null);
          } catch {}
        }
        if (!dash?.subscriptionSummary) {
          try {
            const subRes = await api.get('/api/subscriptions/admin/summary');
            setSubscriptionSummary(subRes.data?.data || null);
          } catch {}
        }
      }

      try {
        localStorage.setItem(`smartplay_dashboard_${user?.id || user?.email}`, JSON.stringify(dash));
      } catch {}
      setError(false);
    } catch {
      setUsingOfflineFallback(true);
      try {
        const offlineRes = await handleOfflineRequest({ method: 'get', url: '/admin/dashboard' });
        const dash = offlineRes.data?.data;
        if (dash) {
          setData(dash);
          if (user.role === 'admin') applyAdminPayload(dash);
          setQueuedCount(getSyncQueue().length);
          setQueuedUploads(getQueuedUploadItems());
          setError(false);
          setRetrying(false);
          return;
        }
      } catch {}

      try {
        const cached = localStorage.getItem(`smartplay_dashboard_${user?.id || user?.email}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          setData(parsed);
          if (user.role === 'admin') applyAdminPayload(parsed);
          setError(false);
          setRetrying(false);
          return;
        }
      } catch {}
      setError(true);
    } finally {
      setRetrying(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setData(null);
      setAllSongs([]);
      setAllUsers([]);
      setActivityLogs([]);
      return;
    }
    fetchDashboard();
  }, [user, fetchDashboard]);

  useEffect(() => {
    const onQueueUpdate = (e) => {
      if (typeof e?.detail?.count === 'number') {
        setQueuedCount(e.detail.count);
      } else {
        setQueuedCount(getSyncQueue().length);
      }
      setQueuedUploads(getQueuedUploadItems());
      if (e?.detail?.syncedCount > 0 && user) {
        fetchDashboard();
      }
    };
    const onFocusOrVisible = () => {
      if (user && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
        fetchDashboard();
      }
    };
    const onOnline = () => {
      if (user) {
        fetchDashboard();
      }
    };
    const onSongsUpdated = () => {
      if (user) {
        fetchDashboard();
      }
    };
    const onSongsDeleted = (e) => {
      const deletedSet = new Set((Array.isArray(e?.detail?.ids) ? e.detail.ids : []).map(String));
      if (deletedSet.size > 0) {
        setAllSongs((prev) => prev.filter((s) => s && !deletedSet.has(String(s._id || ''))));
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
      if (user && typeof navigator !== 'undefined' && navigator.onLine) {
        fetchDashboard();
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
  }, [user, fetchDashboard]);

  useEffect(() => {
    if (!hoveredSongId) return undefined;
    const autoHideTimer = window.setTimeout(() => {
      setHoveredSongId(null);
    }, 60000);
    return () => window.clearTimeout(autoHideTimer);
  }, [hoveredSongId]);

  const handleManualSync = async (targetSongId = null) => {
    setSyncingQueue(true);
    setRetryingSongId(targetSongId || 'ALL');
    setActionNotice('');
    setSyncErrorNotice('');
    try {
      const result = await retrySyncQueue(api, targetSongId);
      const remaining = result?.remainingCount ?? getSyncQueue().length;
      setQueuedCount(remaining);
      setQueuedUploads(getQueuedUploadItems());
      if (result?.syncedCount > 0 && remaining === 0) {
        setActionNotice(
          `Synced ${result.syncedCount} queued track${result.syncedCount === 1 ? '' : 's'}! Now awaiting Admin approval.`
        );
      } else if (result?.syncedCount > 0) {
        setActionNotice(
          `Synced ${result.syncedCount} item(s). ${remaining} remaining${result.needsAuth ? ' — sign in online to finish syncing.' : '.'}`
        );
      } else if (result?.needsAuth || isOfflineSessionToken()) {
        setSyncErrorNotice(
          `Cannot sync ${remaining} queued item(s) while in an offline session. Please sign in online to sync and receive live submissions.`
        );
      } else if (result?.errorCount > 0) {
        setSyncErrorNotice(`Sync failed: ${result.lastError || 'Check connection and tap Retry Sync.'}`);
      } else {
        setActionNotice(remaining > 0 ? `${remaining} item(s) waiting in queue.` : 'Offline queue is clear.');
      }
      await fetchDashboard();
    } catch {
      setSyncErrorNotice('Could not sync queued actions right now. Check connection and retry.');
    } finally {
      setSyncingQueue(false);
      setRetryingSongId(null);
    }
  };

  const handleDiscardQueued = async (songId) => {
    await discardQueuedUpload(songId);
    setQueuedCount(getSyncQueue().length);
    setQueuedUploads(getQueuedUploadItems());
    await fetchDashboard();
  };

  const handleSongAction = async (action, songId) => {
    setBusyId(songId);
    setActionNotice('');
    try {
      if (action === 'approve') {
        await api.post('/admin/approve-song', { songId });
        setActionNotice('Song approved and published to Library!');
      } else if (action === 'reject') {
        await api.post('/admin/reject-song', { songId });
        setActionNotice('Song rejected.');
      } else if (action === 'delete') {
        const delRes = await api.delete(`/admin/songs/${songId}`);
        await purgeDeletedSongsLocallyAndIDB([songId], {
          recordTombstone: true,
          clearQueuedServerDeletes: !delRes?.data?._offlineFallback
        });
        setAllSongs((prev) => prev.filter((s) => String(s._id) !== String(songId)));
        setSelectedSongIds((prev) => prev.filter((id) => String(id) !== String(songId)));
        setActionNotice('Song deleted permanently.');
      }
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllPending = async () => {
    const pending = allSongs.filter((s) => s.status === 'pending');
    if (pending.length === 0) return;
    setBusyId('ALL');
    setActionNotice('');
    try {
      await api.post('/admin/approve-all-pending');
      for (const s of pending) {
        if (String(s._id).startsWith('off_')) {
          await api.post('/admin/approve-song', { songId: s._id });
        }
      }
      setSelectedSongIds([]);
      setActionNotice(`Approved ${pending.length} pending ${pending.length === 1 ? 'song' : 'songs'}!`);
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Failed to approve pending songs');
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
    setActionNotice('');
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
        setAllSongs((prev) => prev.filter((s) => s && !targetSet.has(String(s._id || ''))));
      }
      setSelectedSongIds([]);
      setActionNotice(
        action === 'approve'
          ? `Approved ${targetIds.length} selected ${targetIds.length === 1 ? 'song' : 'songs'} and published to Library!`
          : action === 'reject'
            ? `Rejected ${targetIds.length} selected ${targetIds.length === 1 ? 'song' : 'songs'}.`
            : `Deleted ${targetIds.length} selected ${targetIds.length === 1 ? 'song' : 'songs'} permanently.`
      );
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || `Failed to ${action} selected songs`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleChange = async (userId, role) => {
    setBusyId(userId);
    setActionNotice('');
    try {
      await api.put(`/admin/users/${userId}`, { role });
      setActionNotice(`Updated user role to ${role}.`);
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Could not update user role');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFreeze = async (userId) => {
    setBusyId(userId);
    setActionNotice('');
    try {
      const res = await api.post(`/admin/users/${userId}/freeze`);
      const updated = res.data?.data;
      setActionNotice(updated?.frozen ? `Froze ${updated.username || 'user'}.` : `Unfroze ${updated?.username || 'user'}.`);
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Could not update user');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (userId) => {
    setBusyId(userId);
    setActionNotice('');
    try {
      await api.delete(`/admin/users/${userId}`);
      setActionNotice('User account deleted.');
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Could not delete user');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (nextSettings) => {
    setSavingSettings(true);
    setActionNotice('');
    try {
      const res = await api.put('/admin/settings', nextSettings);
      const saved = res.data?.data || nextSettings;
      setAppSettings(saved);
      window.dispatchEvent(new CustomEvent('smartplay:settings-updated', { detail: saved }));
      setActionNotice('Platform settings saved successfully!');
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!user) return <div style={{ color: '#fff', textAlign: 'center', marginTop: '40px' }}>Please log in.</div>;

  if (error) return (
    <div style={{ color: '#e74c3c', textAlign: 'center', marginTop: '40px' }}>
      <p>Failed to load dashboard. The server may be waking up.</p>
      <button onClick={fetchDashboard} disabled={retrying} style={{ padding: '8px 16px', background: retrying ? '#555' : '#1db954', color: '#000', border: 'none', borderRadius: '6px', cursor: 'pointer', marginBottom: '10px' }}>
        {retrying ? 'Retrying...' : 'Retry'}
      </button>
      <p><Link to="/login" style={{ color: '#1db954' }}>Log out and log in again</Link></p>
    </div>
  );

  if (!data) return <div style={{ color: '#fff', textAlign: 'center', marginTop: '40px' }}>Loading...</div>;

  const role = user?.role;
  const pendingSongs = allSongs.filter((s) => s.status === 'pending');
  const approvedSongs = allSongs.filter((s) => (s.status || 'approved') === 'approved');
  const rejectedSongs = allSongs.filter((s) => s.status === 'rejected');
  const statusBaseSongs =
    statusFilter === 'all'
      ? allSongs
      : statusFilter === 'pending'
        ? pendingSongs
        : statusFilter === 'approved'
          ? approvedSongs
          : rejectedSongs;
  const searchNorm = songSearch.trim().toLowerCase();
  const filteredSongs = searchNorm
    ? statusBaseSongs.filter((s) =>
        (s.title || '').toLowerCase().includes(searchNorm) ||
        (s.artistName || s.artist?.username || '').toLowerCase().includes(searchNorm) ||
        (s.genre || '').toLowerCase().includes(searchNorm) ||
        (s.album || '').toLowerCase().includes(searchNorm)
      )
    : statusBaseSongs;

  const visibleSongIds = filteredSongs.map((s) => s._id);
  const visibleIdSet = new Set(visibleSongIds);
  const selectedVisibleIds = selectedSongIds.filter((id) => visibleIdSet.has(id));
  const selectedVisibleSongs = filteredSongs.filter((s) => selectedVisibleIds.includes(s._id));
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
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <MotionBackground />
      <div style={{ position: 'relative', zIndex: 1, color: '#fff' }}>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '20px' }}>
            <h2 style={{ fontSize: '28px', margin: 0 }}>
              {(user?.isOwner || user?.email?.toLowerCase() === 'bornfacek135@gmail.com')
                ? 'Platform Owner / Admin Dashboard'
                : `${role?.charAt(0).toUpperCase() + role?.slice(1)} Dashboard`}
            </h2>
            {(user?.isOwner || user?.email?.toLowerCase() === 'bornfacek135@gmail.com') && (
              <span style={{ padding: '4px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1255' }}>
                👑 Platform Owner / Admin
              </span>
            )}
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
                  ? '🔒 Offline Session Active — Showing cached data on this device, not live server submissions. Sign in online to sync queued items and view new uploads.'
                  : '📡 Offline Mode — Showing cached local data. Queued songs and actions will sync automatically when back online.'}
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                {queuedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleManualSync(null)}
                    disabled={syncingQueue}
                    style={{
                      padding: '6px 14px',
                      background: '#222',
                      color: '#f39c12',
                      border: '1px solid #f39c1266',
                      borderRadius: '16px',
                      fontWeight: 'bold',
                      fontSize: '12px',
                      cursor: syncingQueue ? 'not-allowed' : 'pointer'
                    }}
                  >
                    {syncingQueue ? 'Syncing...' : `↻ Retry Sync (${queuedCount})`}
                  </button>
                )}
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
            </div>
          )}

          {role === 'listener' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                <motion.div whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', color: '#1db954' }}>{data.plan?.displayName || data.plan?.name || 'Free'}</div>
                  <div style={{ color: '#888' }}>Current Plan</div>
                </motion.div>
                <motion.div whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', color: '#3498db' }}>{data.recentStreams?.length || 0}</div>
                  <div style={{ color: '#888' }}>Recent Server Plays</div>
                </motion.div>
              </div>
              <ListeningStatsPanel />
              <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '20px' }}>
                <Link to="/profile" style={{ color: '#1db954' }}>Manage Profile</Link>
                <Link to="/artist" style={{ color: '#1db954' }}>Open Artist Portal →</Link>
              </div>
            </motion.div>
          )}

          {role === 'artist' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
                <button
                  type="button"
                  onClick={() => setArtistTab('overview')}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '20px',
                    border: artistTab === 'overview' ? '1px solid #1db954' : '1px solid #333',
                    background: artistTab === 'overview' ? '#1db954' : '#181818',
                    color: artistTab === 'overview' ? '#000' : '#fff',
                    fontWeight: 'bold',
                    fontSize: '13px',
                    cursor: 'pointer'
                  }}
                >
                  🎵 Artist Overview
                </button>
                <button
                  type="button"
                  onClick={() => setArtistTab('listening')}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '20px',
                    border: artistTab === 'listening' ? '1px solid #1db954' : '1px solid #333',
                    background: artistTab === 'listening' ? '#1db954' : '#181818',
                    color: artistTab === 'listening' ? '#000' : '#fff',
                    fontWeight: 'bold',
                    fontSize: '13px',
                    cursor: 'pointer'
                  }}
                >
                  🎧 Listening History &amp; Stats
                </button>
                <Link
                  to="/artist"
                  style={{
                    padding: '8px 16px',
                    borderRadius: '20px',
                    border: '1px solid #1db95455',
                    background: '#1db95422',
                    color: '#1db954',
                    fontWeight: 'bold',
                    fontSize: '13px',
                    textDecoration: 'none'
                  }}
                >
                  Open Artist Portal →
                </Link>
              </div>

              {artistTab === 'listening' ? (
                <ListeningStatsPanel />
              ) : (
                <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '15px', marginBottom: '20px' }}>
                {[
                  { label: 'Total Plays', value: data.totalPlays, color: '#1db954' },
                  { label: 'Earnings', value: `ZMW ${Number(data.totalEarnings || 0).toFixed(2)}`, color: '#f39c12' },
                  { label: 'Pending', value: data.pendingSongs, color: '#e74c3c' }
                ].map((item, i) => (
                  <motion.div key={i} whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '24px', color: item.color }}>{item.value}</div>
                    <div style={{ color: '#888' }}>{item.label}</div>
                  </motion.div>
                ))}
              </div>

              {actionNotice && (
                <div style={{ background: '#1db95422', border: '1px solid #1db95444', color: '#1db954', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px' }}>
                  {actionNotice}
                </div>
              )}
              {syncErrorNotice && (
                <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c44', color: '#e74c3c', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px' }}>
                  {syncErrorNotice}
                </div>
              )}

              {(queuedUploads.length > 0 || queuedCount > 0) && (
                <div style={{
                  background: '#f39c121a',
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
                    <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#f7c568' }}>
                      ⏳ {queuedUploads.length || queuedCount} offline {(queuedUploads.length || queuedCount) === 1 ? 'upload waiting' : 'uploads waiting'} to reach Admin
                    </div>
                    <div style={{ fontSize: '12px', color: '#ddd', marginTop: '2px' }}>
                      {queuedUploads.some((q) => q.syncFailed || q.lastError)
                        ? `Last sync issue: ${queuedUploads.find((q) => q.lastError)?.lastError || 'Network instability'}. Tap Retry Sync to re-submit.`
                        : 'Saved safely on this device. Tap Retry Sync when connected to submit for Admin approval.'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => handleManualSync(null)}
                      disabled={syncingQueue}
                      style={{
                        padding: '8px 16px',
                        background: '#1db954',
                        color: '#000',
                        border: 'none',
                        borderRadius: '18px',
                        fontWeight: 'bold',
                        fontSize: '12px',
                        cursor: syncingQueue ? 'not-allowed' : 'pointer'
                      }}
                    >
                      {syncingQueue && retryingSongId === 'ALL' ? 'Syncing...' : `↻ Retry Sync (${queuedUploads.length || queuedCount})`}
                    </button>
                  </div>
                </div>
              )}

              <h4>My Songs</h4>
              {data.mySongs?.map((song, i) => {
                const isLocalOnly = String(song._id).startsWith('off_') || song.offlineCreated;
                const hasSyncError = Boolean(song.syncError || song.syncFailed);
                return (
                <motion.div key={song._id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                  style={{ padding: '12px', background: '#111', border: hasSyncError ? '1px solid #e74c3c55' : '1px solid transparent', borderRadius: '6px', marginBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {song.coverImage ? (
                      <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '36px', height: '36px', borderRadius: '4px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '36px', height: '36px', background: '#333', borderRadius: '4px' }} />
                    )}
                    <span>
                      {song.title}{' '}
                      <span style={{ color: hasSyncError ? '#e74c3c' : isLocalOnly ? '#f39c12' : song.status === 'approved' ? '#1db954' : song.status === 'rejected' ? '#e74c3c' : '#888' }}>
                        {isLocalOnly
                          ? song.syncError
                            ? `(sync failed: ${song.syncError})`
                            : '(saved on this device — not yet sent to Admin)'
                          : song.status === 'pending'
                            ? '(pending admin approval)'
                            : `(${song.status})`}
                      </span>
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {isLocalOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleManualSync(song._id)}
                          disabled={syncingQueue}
                          style={{
                            padding: '5px 10px',
                            background: '#1db95422',
                            color: '#1db954',
                            border: '1px solid #1db95455',
                            borderRadius: '6px',
                            fontWeight: 'bold',
                            fontSize: '12px',
                            cursor: syncingQueue ? 'not-allowed' : 'pointer'
                          }}
                        >
                          {syncingQueue && retryingSongId === song._id ? 'Retrying...' : '↻ Retry Sync'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiscardQueued(song._id)}
                          disabled={syncingQueue}
                          title="Discard queued upload"
                          style={{
                            padding: '5px 8px',
                            background: '#2a1818',
                            color: '#e74c3c',
                            border: '1px solid #e74c3c44',
                            borderRadius: '6px',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                        >
                          ✕
                        </button>
                      </>
                    )}
                    <span style={{ color: '#1db954' }}>ZMW {Number(song.revenue || 0).toFixed(2)}</span>
                  </div>
                </motion.div>
                );
              })}
              <div style={{ display: 'flex', gap: '16px', marginTop: '15px' }}>
                <Link to="/artist" style={{ color: '#1db954', fontWeight: 'bold' }}>Open Artist Portal</Link>
                <Link to="/upload" style={{ color: '#1db954' }}>Quick Upload</Link>
                <Link to="/profile" style={{ color: '#1db954' }}>Edit Profile</Link>
              </div>
                </>
              )}
            </motion.div>
          )}

          {role === 'admin' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                {[
                  { label: 'Users', value: allUsers.length || data.stats?.totalUsers || 0, color: '#1db954' },
                  { label: 'Approved', value: approvedSongs.length, color: '#3498db' },
                  { label: 'Pending', value: pendingSongs.length, color: '#e74c3c' },
                  { label: 'Plays', value: data.stats?.totalStreams ?? 0, color: '#f39c12' },
                  {
                    label: 'Subscribers / MRR',
                    value: `${subscriptionSummary?.activeSubscribers ?? data.stats?.activeSubscribers ?? 0} · ZMW ${Number(subscriptionSummary?.mrr ?? data.stats?.mrr ?? 0).toFixed(2)}`,
                    color: '#bb86fc'
                  }
                ].map((item, i) => (
                  <motion.div key={i} whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '24px', color: item.color }}>{item.value}</div>
                    <div style={{ color: '#888' }}>{item.label}</div>
                  </motion.div>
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
                    {(adminSection !== 'songs' || statusFilter !== 'pending') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdminSection('songs');
                          setStatusFilter('pending');
                        }}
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

              {/* Admin Dashboard Primary Tabs */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
                {[
                  { id: 'songs', label: `🎵 Songs & Approvals (${allSongs.length})` },
                  { id: 'listening', label: '🎧 My Listening' },
                  { id: 'subscriptions', label: `💳 Subscriptions (${subscriptionSummary?.activeSubscribers ?? data.stats?.activeSubscribers ?? 0})` },
                  { id: 'activity', label: `📜 Activity Log (${activityLogs.length})` },
                  { id: 'users', label: `👥 Users (${allUsers.length})` },
                  { id: 'settings', label: '⚙️ Settings' }
                ].map((tab) => {
                  const active = adminSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAdminSection(tab.id)}
                      style={{
                        padding: '9px 18px',
                        borderRadius: '20px',
                        border: active ? '1px solid #1db954' : '1px solid #333',
                        background: active ? '#1db954' : '#181818',
                        color: active ? '#000' : '#fff',
                        fontWeight: 'bold',
                        fontSize: '13px',
                        cursor: 'pointer'
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {actionNotice && (
                <div style={{ background: '#1db95422', color: '#1db954', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px' }}>
                  {actionNotice}
                </div>
              )}
              {syncErrorNotice && (
                <div style={{ background: '#e74c3c22', border: '1px solid #e74c3c44', color: '#e74c3c', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13px' }}>
                  {syncErrorNotice}
                </div>
              )}

              {adminSection === 'songs' && (
                <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '20px', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                    <h3 style={{ margin: 0, fontSize: '18px' }}>Song Submissions & Approvals</h3>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {queuedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleManualSync(null)}
                          disabled={syncingQueue}
                          style={{
                            padding: '7px 14px',
                            background: '#f39c1222',
                            color: '#f39c12',
                            border: '1px solid #f39c1244',
                            borderRadius: '20px',
                            fontWeight: 'bold',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                        >
                          {syncingQueue ? 'Syncing...' : `↻ Retry Sync (${queuedCount})`}
                        </button>
                      )}
                      {(statusFilter === 'pending' || statusFilter === 'all') && pendingSongs.length > 0 && (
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
                  </div>

                  {/* Status Filter Toggle: All / Pending / Approved / Rejected */}
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {[
                        { id: 'all', label: `🎵 All (${allSongs.length})`, activeBg: '#1db954', activeColor: '#000' },
                        { id: 'pending', label: `⏳ Pending (${pendingSongs.length})`, activeBg: '#f39c12', activeColor: '#000' },
                        { id: 'approved', label: `✓ Approved (${approvedSongs.length})`, activeBg: '#1db954', activeColor: '#000' },
                        { id: 'rejected', label: `✕ Rejected (${rejectedSongs.length})`, activeBg: '#e74c3c', activeColor: '#fff' }
                      ].map((tab) => {
                        const active = statusFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            style={{
                              padding: '8px 16px',
                              borderRadius: '20px',
                              border: active ? '1px solid transparent' : '1px solid #333',
                              background: active ? tab.activeBg : '#1b1b1b',
                              color: active ? tab.activeColor : '#ddd',
                              fontWeight: 'bold',
                              fontSize: '13px',
                              cursor: 'pointer'
                            }}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 220px', maxWidth: '340px' }}>
                      <input
                        type="text"
                        placeholder="Search by title, artist, genre, or album..."
                        value={songSearch}
                        onChange={(e) => setSongSearch(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          background: '#181818',
                          border: '1px solid #2e2e2e',
                          borderRadius: '10px',
                          color: '#fff',
                          fontSize: '13px'
                        }}
                      />
                      {songSearch && (
                        <button
                          type="button"
                          onClick={() => setSongSearch('')}
                          style={{ padding: '7px 10px', background: '#222', color: '#aaa', border: '1px solid #333', borderRadius: '8px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredSongs.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '10px',
                        background: '#181818',
                        border: selectedVisibleIds.length > 0 ? '1px solid #1db95466' : '1px solid #262626',
                        borderRadius: '10px',
                        padding: '10px 14px',
                        marginBottom: '12px'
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
                        <span>Select All ({filteredSongs.length})</span>
                        {selectedVisibleIds.length > 0 && (
                          <span style={{ fontSize: '12px', color: '#1db954', fontWeight: 'bold' }}>
                            · {selectedVisibleIds.length} selected
                          </span>
                        )}
                      </label>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        {(statusFilter === 'pending' || statusFilter === 'rejected' || statusFilter === 'all') && (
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
                        {(statusFilter === 'pending' || statusFilter === 'approved' || statusFilter === 'all') && (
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

                  {filteredSongs.length === 0 ? (
                    <p style={{ color: '#888', fontSize: '14px', margin: 0 }}>
                      {searchNorm
                        ? `No songs match "${songSearch.trim()}" in ${statusFilter === 'all' ? 'any status' : statusFilter}.`
                        : statusFilter === 'pending'
                          ? 'All songs are reviewed — no pending approvals.'
                          : statusFilter === 'approved'
                            ? 'No approved songs yet.'
                            : statusFilter === 'rejected'
                              ? 'No rejected songs.'
                              : 'No songs available yet.'}
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {filteredSongs.map((song) => {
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
                              background: isSelected ? '#16241a' : '#181818',
                              border: isSelected ? '1px solid #1db95488' : isHovered ? '1px solid #3c3c3c' : '1px solid #2a2a2a',
                              borderRadius: '10px',
                              padding: '12px 14px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '12px'
                            }}
                          >
                            <TrackMetadataPreview song={song} visible={isHovered} />
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                              <input
                                type="checkbox"
                                aria-label={`Select ${song.title}`}
                                checked={isSelected}
                                onChange={() => toggleSongSelection(song._id)}
                                style={{ width: '17px', height: '17px', accentColor: '#1db954', cursor: 'pointer', flexShrink: 0 }}
                              />
                              {song.coverImage ? (
                                <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '40px', height: '40px', borderRadius: '6px', objectFit: 'cover' }} />
                              ) : (
                                <div style={{ width: '40px', height: '40px', background: '#282828', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🎵</div>
                              )}
                              <div>
                                <div style={{ fontWeight: 'bold', fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                  <span>{song.title}</span>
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
                                </div>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => playTrack(song, filteredSongs)}
                                style={{ padding: '7px 12px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                              >
                                ▶ Play
                              </button>
                              {status !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => handleSongAction('approve', song._id)}
                                  disabled={busyId === song._id || bulkBusy}
                                  style={{ padding: '7px 14px', background: '#1db954', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
                                >
                                  {busyId === song._id ? '...' : '✓ Approve'}
                                </button>
                              )}
                              {status !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => handleSongAction('reject', song._id)}
                                  disabled={busyId === song._id || bulkBusy}
                                  style={{ padding: '7px 14px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                                >
                                  {busyId === song._id ? '...' : '✕ Reject'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSongAction('delete', song._id)}
                                disabled={busyId === song._id || bulkBusy}
                                style={{ padding: '7px 12px', background: '#2a1818', color: '#e74c3c', border: '1px solid #e74c3c44', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                              >
                                🗑 Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {adminSection === 'activity' && (
                <div style={{ marginBottom: '20px' }}>
                  <ActivityLogPanel logs={activityLogs} />
                </div>
              )}

              {adminSection === 'users' && (
                <div style={{ marginBottom: '20px' }}>
                  <UserManagementPanel
                    users={allUsers}
                    currentUserId={user?.id || user?._id}
                    busyId={busyId}
                    onRoleChange={handleRoleChange}
                    onToggleFreeze={handleToggleFreeze}
                    onDeleteUser={handleDeleteUser}
                  />
                </div>
              )}

              {adminSection === 'subscriptions' && (
                <div style={{ marginBottom: '20px' }}>
                  <SubscriptionsRevenuePanel
                    summary={subscriptionSummary}
                    onRefresh={fetchDashboard}
                    refreshing={retrying}
                  />
                </div>
              )}

              {adminSection === 'settings' && (
                <div style={{ marginBottom: '20px' }}>
                  <AdminSettingsPanel
                    settings={appSettings}
                    onSave={handleSaveSettings}
                    saving={savingSettings}
                  />
                </div>
              )}

              {adminSection === 'listening' && (
                <div style={{ marginBottom: '20px' }}>
                  <ListeningStatsPanel />
                </div>
              )}

              <Link
                to="/admin"
                style={{
                  display: 'inline-block',
                  padding: '10px 20px',
                  background: '#1db954',
                  color: '#000',
                  borderRadius: '20px',
                  fontWeight: 'bold',
                  textDecoration: 'none'
                }}
              >
                Full Admin Panel →
              </Link>
            </motion.div>
          )}
        </motion.div>
      </div>
    </div>
  );
}