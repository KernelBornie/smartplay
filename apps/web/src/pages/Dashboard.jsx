import { useState, useEffect } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import MotionBackground from '../components/MotionBackground';
import BASE_URL from '../config';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const fetchDashboard = () => {
    setRetrying(true);
    api.get('/admin/dashboard')
      .then(res => {
        setData(res.data.data);
        setError(false);
        setRetrying(false);
      })
      .catch(() => {
        setError(true);
        setRetrying(false);
      });
  };

  useEffect(() => {
    if (!user) {
      setData(null);
      return;
    }
    fetchDashboard();
  }, [user]);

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
                    <img src={`${BASE_URL}${stream.song.coverImage}`} alt="" style={{ width: '36px', height: '36px', borderRadius: '4px', objectFit: 'cover' }} />
                  )}
                  <div>{stream.song?.title} - {new Date(stream.createdAt).toLocaleDateString()}</div>
                </motion.div>
              ))}
              <Link to="/profile" style={{ color: '#1db954', display: 'block', marginTop: '15px' }}>Manage Profile</Link>
            </motion.div>
          )}

          {role === 'artist' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'flex', gap: '40px' }}>
                {/* Sidebar Navigation */}
                <div style={{ width: '200px', flexShrink: 0 }}>
                  <nav style={{ position: 'sticky', top: '20px' }}>
                    <h3 style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '20px', color: '#fff' }}>Get started</h3>
                    <ul style={{ listStyle: 'none', padding: 0, marginBottom: '30px' }}>
                      <li style={{ marginBottom: '12px' }}><Link to="/upload" style={{ color: '#fff', textDecoration: 'none', fontSize: '14px' }}>Upload Music</Link></li>
                      <li style={{ marginBottom: '12px' }}><Link to="/profile" style={{ color: '#fff', textDecoration: 'none', fontSize: '14px' }}>Profile</Link></li>
                    </ul>
                    <h3 style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '20px', color: '#fff' }}>Features</h3>
                    <ul style={{ listStyle: 'none', padding: 0, marginBottom: '30px' }}>
                      <li style={{ marginBottom: '12px' }}><span style={{ color: '#fff', fontSize: '14px' }}>Analytics</span></li>
                      <li style={{ marginBottom: '12px' }}><span style={{ color: '#fff', fontSize: '14px' }}>Segments</span></li>
                      <li style={{ marginBottom: '12px' }}><span style={{ color: '#fff', fontSize: '14px' }}>Campaign Kit</span></li>
                    </ul>
                    <h3 style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '20px', color: '#fff' }}>Resources</h3>
                    <ul style={{ listStyle: 'none', padding: 0, marginBottom: '30px' }}>
                      <li style={{ marginBottom: '12px' }}><span style={{ color: '#fff', fontSize: '14px' }}>Help</span></li>
                      <li style={{ marginBottom: '12px' }}><span style={{ color: '#fff', fontSize: '14px' }}>About</span></li>
                    </ul>
                    <button onClick={() => { localStorage.removeItem('token'); localStorage.removeItem('user'); window.location.href = '/login'; }} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '14px', cursor: 'pointer', padding: 0 }}>Log out</button>
                  </nav>
                </div>

                {/* Main Content */}
                <div style={{ flex: 1 }}>
                  {/* Analytics Section */}
                  <div style={{ marginBottom: '60px' }}>
                    <h1 style={{ fontSize: '48px', fontWeight: 'bold', marginBottom: '16px', color: '#fff' }}>ANALYTICS</h1>
                    <h2 style={{ fontSize: '32px', fontWeight: 'bold', marginBottom: '24px', color: '#fff' }}>Measure your music&apos;s impact</h2>
                    <p style={{ fontSize: '16px', lineHeight: '1.6', color: '#b3b3b3', marginBottom: '40px', maxWidth: '700px' }}>
                      Dig into the audience, music, and playlist data that helps you reach your goals. Instead of getting lost in vanity metrics, SmartPlay helps you understand how your marketing efforts help develop real fans for the long-term.
                    </p>

                    {/* Metrics Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '24px', marginBottom: '60px' }}>
                      {[
                        { label: 'Total Plays', value: data.totalPlays || 0, color: '#1db954', desc: 'Streams across your catalog' },
                        { label: 'Earnings', value: `$${(data.totalEarnings || 0).toFixed(2)}`, color: '#f39c12', desc: 'Revenue from streams & downloads' },
                        { label: 'Pending Songs', value: data.pendingSongs || 0, color: '#e74c3c', desc: 'Awaiting admin approval' }
                      ].map((item, i) => (
                        <motion.div key={i} whileHover={{ scale: 1.02 }} style={{ background: '#181818', padding: '32px', borderRadius: '8px', border: '1px solid #282828' }}>
                          <div style={{ fontSize: '48px', fontWeight: 'bold', color: item.color, marginBottom: '8px' }}>{item.value}</div>
                          <div style={{ fontSize: '16px', color: '#fff', marginBottom: '8px' }}>{item.label}</div>
                          <div style={{ fontSize: '14px', color: '#b3b3b3' }}>{item.desc}</div>
                        </motion.div>
                      ))}
                    </div>

                    {/* Music Data Section */}
                    <div style={{ marginBottom: '60px' }}>
                      <h3 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '16px', color: '#fff' }}>Music data</h3>
                      <p style={{ fontSize: '16px', color: '#b3b3b3', marginBottom: '24px' }}>Measure streams and saves to track growth across your entire catalog.</p>
                      <div style={{ background: '#181818', padding: '24px', borderRadius: '8px', border: '1px solid #282828' }}>
                        <h4 style={{ fontSize: '18px', color: '#fff', marginBottom: '16px' }}>Your Catalog</h4>
                        {data.mySongs?.length > 0 ? (
                          data.mySongs.map((song, i) => (
                            <motion.div key={song._id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                              style={{ padding: '16px', background: '#282828', borderRadius: '6px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                {song.coverImage ? (
                                  <img src={`${BASE_URL}${song.coverImage}`} alt="" style={{ width: '56px', height: '56px', borderRadius: '4px', objectFit: 'cover' }} />
                                ) : (
                                  <div style={{ width: '56px', height: '56px', background: '#404040', borderRadius: '4px' }} />
                                )}
                                <div>
                                  <div style={{ color: '#fff', fontSize: '16px', marginBottom: '4px' }}>{song.title}</div>
                                  <div style={{ color: '#b3b3b3', fontSize: '14px' }}>{song.genre} • {song.plays || 0} plays</div>
                                </div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ color: '#1db954', fontSize: '16px', fontWeight: 'bold' }}>${(song.revenue || 0).toFixed(2)}</div>
                                <div style={{ 
                                  color: song.status === 'approved' ? '#1db954' : song.status === 'pending' ? '#f39c12' : '#e74c3c',
                                  fontSize: '12px',
                                  textTransform: 'uppercase'
                                }}>{song.status}</div>
                              </div>
                            </motion.div>
                          ))
                        ) : (
                          <div style={{ color: '#b3b3b3', padding: '20px' }}>No songs uploaded yet. <Link to="/upload" style={{ color: '#1db954' }}>Upload your first song</Link></div>
                        )}
                      </div>
                    </div>

                    {/* Segments Section */}
                    <div style={{ marginBottom: '60px' }}>
                      <h3 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '16px', color: '#fff' }}>SEGMENTS</h3>
                      <p style={{ fontSize: '16px', color: '#b3b3b3', marginBottom: '24px' }}>Understand your listeners' journey to fandom. Track how your audience grows from casual listeners to dedicated fans.</p>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '24px' }}>
                        {[
                          { title: 'Monthly Active Listeners', desc: 'Listeners who streamed your music in the past 28 days', value: Math.floor((data.totalPlays || 0) / 10) },
                          { title: 'Total Streams', desc: 'All-time streams across your catalog', value: data.totalPlays || 0 }
                        ].map((item, i) => (
                          <motion.div key={i} whileHover={{ scale: 1.02 }} style={{ background: '#181818', padding: '24px', borderRadius: '8px', border: '1px solid #282828' }}>
                            <div style={{ fontSize: '32px', fontWeight: 'bold', color: '#1db954', marginBottom: '8px' }}>{item.value.toLocaleString()}</div>
                            <div style={{ fontSize: '16px', color: '#fff', marginBottom: '8px' }}>{item.title}</div>
                            <div style={{ fontSize: '14px', color: '#b3b3b3' }}>{item.desc}</div>
                          </motion.div>
                        ))}
                      </div>
                    </div>

                    {/* CTA Section */}
                    <div style={{ background: 'linear-gradient(135deg, #1db954 0%, #191414 100%)', padding: '40px', borderRadius: '8px', marginBottom: '40px' }}>
                      <h3 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '16px', color: '#fff' }}>Discover opportunities to amplify your growth</h3>
                      <p style={{ fontSize: '16px', color: '#fff', marginBottom: '24px', opacity: 0.9 }}>Make more of an impact with each release. Upload new music and track your audience engagement.</p>
                      <Link to="/upload" style={{ display: 'inline-block', background: '#fff', color: '#000', padding: '14px 32px', borderRadius: '500px', textDecoration: 'none', fontWeight: 'bold', fontSize: '14px' }}>Upload New Song</Link>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {role === 'admin' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '15px', marginBottom: '20px' }}>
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
              <Link to="/admin" style={{ color: '#1db954', display: 'block' }}>Full Admin Panel</Link>
            </motion.div>
          )}
        </motion.div>
      </div>
    </div>
  );
}