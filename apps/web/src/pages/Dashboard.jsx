import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import MotionBackground from '../components/MotionBackground';
import { resolveAssetUrl } from '../config';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [pendingList, setPendingList] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [actionNotice, setActionNotice] = useState('');
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const fetchDashboard = useCallback(() => {
    if (!user) return;
    setRetrying(true);
    api.get('/admin/dashboard')
      .then(async (res) => {
        const dash = res.data.data;
        setData(dash);
        if (user.role === 'admin') {
          if (Array.isArray(dash?.pendingList)) {
            setPendingList(dash.pendingList);
          } else {
            try {
              const songsRes = await api.get('/admin/songs?status=pending');
              setPendingList(songsRes.data?.data || []);
            } catch {}
          }
        }
        try {
          localStorage.setItem(`smartplay_dashboard_${user?.id || user?.email}`, JSON.stringify(dash));
        } catch {}
        setError(false);
        setRetrying(false);
      })
      .catch(() => {
        try {
          const cached = localStorage.getItem(`smartplay_dashboard_${user?.id || user?.email}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            setData(parsed);
            if (Array.isArray(parsed?.pendingList)) setPendingList(parsed.pendingList);
            setError(false);
            setRetrying(false);
            return;
          }
        } catch {}
        setError(true);
        setRetrying(false);
      });
  }, [user]);

  useEffect(() => {
    if (!user) {
      setData(null);
      setPendingList([]);
      return;
    }
    fetchDashboard();
  }, [user, fetchDashboard]);

  const handlePendingAction = async (action, songId) => {
    setBusyId(songId);
    setActionNotice('');
    try {
      if (action === 'approve') {
        await api.post('/admin/approve-song', { songId });
        setActionNotice('Song approved and published to Library!');
      } else if (action === 'reject') {
        await api.post('/admin/reject-song', { songId });
        setActionNotice('Song rejected.');
      }
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllPending = async () => {
    if (pendingList.length === 0) return;
    setBusyId('ALL');
    setActionNotice('');
    try {
      await api.post('/admin/approve-all-pending');
      for (const s of pendingList) {
        if (String(s._id).startsWith('off_')) {
          await api.post('/admin/approve-song', { songId: s._id });
        }
      }
      setActionNotice(`Approved ${pendingList.length} pending ${pendingList.length === 1 ? 'song' : 'songs'}!`);
      await fetchDashboard();
    } catch (err) {
      setActionNotice(err.response?.data?.error?.message || 'Failed to approve pending songs');
    } finally {
      setBusyId(null);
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

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <MotionBackground />
      <div style={{ position: 'relative', zIndex: 1, color: '#fff' }}>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <h2 style={{ fontSize: '28px', marginBottom: '20px' }}>
            {role?.charAt(0).toUpperCase() + role?.slice(1)} Dashboard
          </h2>

          {role === 'listener' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '15px', marginBottom: '20px' }}>
                <motion.div whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', color: '#1db954' }}>{data.plan?.name || 'Free'}</div>
                  <div style={{ color: '#888' }}>Current Plan</div>
                </motion.div>
                <motion.div whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', color: '#3498db' }}>{data.recentStreams?.length || 0}</div>
                  <div style={{ color: '#888' }}>Recent Plays</div>
                </motion.div>
              </div>
              <h4>Recent Activity</h4>
              {data.recentStreams?.map((stream, i) => (
                <motion.div key={stream._id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                  style={{ padding: '10px', background: '#111', borderRadius: '6px', marginBottom: '5px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {stream.song?.coverImage && (
                    <img src={resolveAssetUrl(stream.song.coverImage)} alt="" style={{ width: '36px', height: '36px', borderRadius: '4px', objectFit: 'cover' }} />
                  )}
                  <div>{stream.song?.title} - {new Date(stream.createdAt).toLocaleDateString()}</div>
                </motion.div>
              ))}
              <Link to="/profile" style={{ color: '#1db954', display: 'block', marginTop: '15px' }}>Manage Profile</Link>
            </motion.div>
          )}

          {role === 'artist' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '15px', marginBottom: '20px' }}>
                {[
                  { label: 'Total Plays', value: data.totalPlays, color: '#1db954' },
                  { label: 'Earnings', value: `$${data.totalEarnings?.toFixed(2)}`, color: '#f39c12' },
                  { label: 'Pending', value: data.pendingSongs, color: '#e74c3c' }
                ].map((item, i) => (
                  <motion.div key={i} whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '24px', color: item.color }}>{item.value}</div>
                    <div style={{ color: '#888' }}>{item.label}</div>
                  </motion.div>
                ))}
              </div>
              <h4>My Songs</h4>
              {data.mySongs?.map((song, i) => (
                <motion.div key={song._id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                  style={{ padding: '12px', background: '#111', borderRadius: '6px', marginBottom: '5px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {song.coverImage ? (
                      <img src={resolveAssetUrl(song.coverImage)} alt="" style={{ width: '36px', height: '36px', borderRadius: '4px', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '36px', height: '36px', background: '#333', borderRadius: '4px' }} />
                    )}
                    <span>{song.title} <span style={{ color: '#888' }}>({song.status})</span></span>
                  </div>
                  <span style={{ color: '#1db954' }}>${song.revenue?.toFixed(2)}</span>
                </motion.div>
              ))}
              <div style={{ display: 'flex', gap: '16px', marginTop: '15px' }}>
                <Link to="/upload" style={{ color: '#1db954' }}>Upload New Song</Link>
                <Link to="/profile" style={{ color: '#1db954' }}>Edit Profile</Link>
              </div>
            </motion.div>
          )}

          {role === 'admin' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '15px', marginBottom: '24px' }}>
                {[
                  { label: 'Users', value: data.stats?.totalUsers, color: '#1db954' },
                  { label: 'Approved', value: data.stats?.approvedSongs, color: '#3498db' },
                  { label: 'Pending', value: data.stats?.pendingSongs, color: '#e74c3c' },
                  { label: 'Plays', value: data.stats?.totalStreams, color: '#f39c12' }
                ].map((item, i) => (
                  <motion.div key={i} whileHover={{ scale: 1.02 }} style={{ background: '#111', padding: '20px', borderRadius: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '24px', color: item.color }}>{item.value}</div>
                    <div style={{ color: '#888' }}>{item.label}</div>
                  </motion.div>
                ))}
              </div>

              {/* Pending Approvals Section directly on Admin Dashboard */}
              <div style={{ background: '#121212', border: '1px solid #242424', borderRadius: '14px', padding: '20px', marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                  <h3 style={{ margin: 0, fontSize: '18px' }}>⏳ Pending Approvals ({pendingList.length})</h3>
                  {pendingList.length > 0 && (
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
                      {busyId === 'ALL' ? 'Approving...' : `✓ Approve All Pending (${pendingList.length})`}
                    </button>
                  )}
                </div>

                {actionNotice && (
                  <div style={{ background: '#1db95422', color: '#1db954', padding: '10px 14px', borderRadius: '8px', marginBottom: '12px', fontSize: '13px' }}>
                    {actionNotice}
                  </div>
                )}

                {pendingList.length === 0 ? (
                  <p style={{ color: '#888', fontSize: '14px', margin: 0 }}>All songs are reviewed — no pending approvals.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {pendingList.map((song) => (
                      <div
                        key={song._id}
                        style={{
                          background: '#181818',
                          border: '1px solid #2a2a2a',
                          borderRadius: '10px',
                          padding: '12px 14px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '12px'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 'bold', fontSize: '15px' }}>{song.title}</div>
                          <div style={{ color: '#888', fontSize: '12px', marginTop: '2px' }}>
                            {song.artistName || song.artist?.username || 'Unknown Artist'} · {song.genre || 'other'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            onClick={() => handlePendingAction('approve', song._id)}
                            disabled={busyId === song._id || busyId === 'ALL'}
                            style={{ padding: '7px 14px', background: '#1db954', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer', fontSize: '12px' }}
                          >
                            {busyId === song._id ? '...' : '✓ Approve'}
                          </button>
                          <button
                            onClick={() => handlePendingAction('reject', song._id)}
                            disabled={busyId === song._id || busyId === 'ALL'}
                            style={{ padding: '7px 14px', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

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