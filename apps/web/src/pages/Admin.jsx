import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { resolveAssetUrl } from '../config';
import { handleOfflineRequest } from '../services/offlineEngine';

export default function Admin() {
  const { user } = useAuth();
  const { playTrack } = usePlayer();
  const [dashboard, setDashboard] = useState(null);
  const [songs, setSongs] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'approved' | 'rejected' | 'songs' | 'users' | 'analytics'
  const [busyId, setBusyId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const mergeWithOfflineSongs = (serverSongs) => {
    try {
      const raw = localStorage.getItem('smartplay_offline_all_songs_v1');
      if (!raw) return serverSongs;
      const localAll = JSON.parse(raw);
      if (!Array.isArray(localAll)) return serverSongs;
      const unsynced = localAll.filter(
        (s) => String(s._id).startsWith('off_') && !serverSongs.some((srv) => srv._id === s._id)
      );
      return [...unsynced, ...serverSongs];
    } catch {
      return serverSongs;
    }
  };

  const loadAdminData = useCallback(async () => {
    if (!user || user.role !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [dashRes, songsRes, usersRes] = await Promise.all([
        api.get('/admin/dashboard'),
        api.get('/admin/songs'),
        api.get('/admin/users')
      ]);
      setDashboard(dashRes.data?.data || null);
      setSongs(mergeWithOfflineSongs(songsRes.data?.data || []));
      setUsers(usersRes.data?.data || []);
    } catch (err) {
      // Defensive local offline fallback so Admin Console always loads even if network/token/server fails
      try {
        const [dashRes, songsRes, usersRes] = await Promise.all([
          handleOfflineRequest({ method: 'get', url: '/admin/dashboard' }),
          handleOfflineRequest({ method: 'get', url: '/admin/songs' }),
          handleOfflineRequest({ method: 'get', url: '/admin/users' })
        ]);
        setDashboard(dashRes.data?.data || null);
        setSongs(songsRes.data?.data || []);
        setUsers(usersRes.data?.data || []);
        setError('');
      } catch {
        setError(err.response?.data?.error?.message || 'Failed to load admin data');
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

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
        await api.delete(`/admin/songs/${songId}`);
        setConfirmDeleteId(null);
        setNotice('Song deleted.');
      }
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Action failed');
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
      setNotice(`Approved ${pending.length} pending ${pending.length === 1 ? 'song' : 'songs'}!`);
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to approve pending songs');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleFreeze = async (userId) => {
    setBusyId(userId);
    try {
      await api.post(`/admin/users/${userId}/freeze`);
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update user');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleChange = async (userId, role) => {
    setBusyId(userId);
    try {
      await api.put(`/admin/users/${userId}`, { role });
      await loadAdminData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update user role');
    } finally {
      setBusyId(null);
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
    totalUsers: dashboard?.stats?.totalUsers ?? users.length,
    approvedSongs: approvedSongs.length,
    pendingSongs: pendingSongs.length,
    totalStreams: dashboard?.stats?.totalStreams ?? songs.reduce((a, s) => a + (s.plays || 0), 0),
    totalDownloads: dashboard?.stats?.totalDownloads ?? songs.reduce((a, s) => a + (s.downloads || 0), 0),
    totalRevenue: dashboard?.stats?.totalRevenue ?? songs.reduce((a, s) => a + (s.revenue || 0), 0)
  };

  const isSongTab = activeTab === 'pending' || activeTab === 'approved' || activeTab === 'rejected' || activeTab === 'songs';
  const displayedSongs =
    activeTab === 'pending'
      ? pendingSongs
      : activeTab === 'approved'
        ? approvedSongs
        : activeTab === 'rejected'
          ? rejectedSongs
          : songs;

  return (
    <div style={{ color: '#fff', maxWidth: '1100px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '28px', marginBottom: '4px' }}>Admin Console</h2>
          <p style={{ color: '#888' }}>Approve uploaded tracks, manage users, and monitor platform revenue</p>
        </div>
        <button
          onClick={loadAdminData}
          disabled={loading}
          style={{ padding: '8px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '18px', cursor: 'pointer', fontSize: '13px' }}
        >
          {loading ? 'Refreshing...' : '↻ Refresh'}
        </button>
      </div>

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
          { label: 'Revenue', value: `$${Number(stats.totalRevenue || 0).toFixed(2)}`, color: '#1db954' }
        ].map((card) => (
          <div key={card.label} style={{ background: '#121212', border: '1px solid #222', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: card.color }}>{card.value}</div>
            <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>{card.label}</div>
          </div>
        ))}
      </div>

      {/* Filter Tabs: Pending / Approved / Rejected / All Songs / Users / Analytics */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px' }}>
        {[
          { id: 'pending', label: `⏳ Pending (${pendingSongs.length})` },
          { id: 'approved', label: `✓ Approved (${approvedSongs.length})` },
          { id: 'rejected', label: `✕ Rejected (${rejectedSongs.length})` },
          { id: 'songs', label: `🎵 All Songs (${songs.length})` },
          { id: 'users', label: `👥 Users (${users.length})` },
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
          {activeTab === 'pending' && pendingSongs.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '4px' }}>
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
              return (
                <div
                  key={song._id}
                  style={{
                    background: '#121212',
                    border: '1px solid #222',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {song.coverImage ? (
                      <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '42px', height: '42px', borderRadius: '6px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '42px', height: '42px', borderRadius: '6px', background: '#222', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🎵</div>
                    )}
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '15px' }}>{song.title}</div>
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
                        disabled={busyId === song._id || busyId === 'ALL'}
                        style={{ padding: '7px 12px', background: '#1db954', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
                      >
                        ✓ Approve
                      </button>
                    )}
                    {status !== 'rejected' && (
                      <button
                        onClick={() => handleSongAction('reject', song._id)}
                        disabled={busyId === song._id || busyId === 'ALL'}
                        style={{ padding: '7px 12px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        ✕ Reject
                      </button>
                    )}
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {users.map((u) => (
            <div
              key={u._id}
              style={{
                background: '#121212',
                border: '1px solid #222',
                borderRadius: '12px',
                padding: '14px 16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px'
              }}
            >
              <div>
                <div style={{ fontWeight: 'bold' }}>
                  {u.username} {u.frozen && <span style={{ color: '#e74c3c', fontSize: '12px' }}>(Frozen)</span>}
                </div>
                <div style={{ color: '#888', fontSize: '12px' }}>
                  {u.email} · Streams: {u.totalStreams || 0} · Earnings: ${Number(u.totalEarnings || 0).toFixed(2)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <select
                  value={u.role}
                  disabled={busyId === u._id}
                  onChange={(e) => handleRoleChange(u._id, e.target.value)}
                  style={{ padding: '6px 10px', background: '#1e1e1e', color: '#fff', border: '1px solid #333', borderRadius: '6px', fontSize: '12px' }}
                >
                  <option value="listener">Listener</option>
                  <option value="artist">Artist</option>
                  <option value="admin">Admin</option>
                </select>
                <button
                  onClick={() => handleToggleFreeze(u._id)}
                  disabled={busyId === u._id}
                  style={{
                    padding: '6px 12px',
                    background: u.frozen ? '#1db954' : '#2a1818',
                    color: u.frozen ? '#000' : '#e74c3c',
                    border: u.frozen ? 'none' : '1px solid #e74c3c44',
                    borderRadius: '6px',
                    fontWeight: 'bold',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  {u.frozen ? 'Unfreeze' : 'Freeze'}
                </button>
              </div>
            </div>
          ))}
        </div>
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
