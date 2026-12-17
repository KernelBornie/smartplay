import { useState, useEffect } from 'react';
import { Routes, Route, Link, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { usePlayer } from './context/PlayerContext';
import api from './services/api';
import { getAppSettingsOffline, syncDeletedSongsFromServer } from './services/offlineEngine';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Library from './pages/Library';
import Playlists from './pages/Playlists';
import Admin from './pages/Admin';
import Upload from './pages/Upload';
import PlayerPage from './pages/Player';
import Profile from './pages/Profile';
import Dashboard from './pages/Dashboard';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Pricing from './pages/Pricing';
import ArtistPortal from './pages/ArtistPortal';
import Podcasts from './pages/Podcasts';
import Live from './pages/Live';
import ListeningStatsPanel from './components/ListeningStatsPanel';
import Player from './components/Player';
import { PWAInstallButton, OfflineIndicator } from './components/PWAComponents';

function NavBackButton() {
  const navigate = useNavigate();
  const location = useLocation();

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1 && location.key !== 'default') {
      navigate(-1);
    } else {
      navigate(location.pathname === '/' ? '/library' : '/');
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Go back"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '6px 12px',
        background: '#1c1c1c',
        color: '#f1f1f1',
        border: '1px solid #333',
        borderRadius: '8px',
        fontSize: '13px',
        fontWeight: '600',
        cursor: 'pointer',
        flexShrink: 0
      }}
    >
      ← Back
    </button>
  );
}

export default function App() {
  const { user, logout } = useAuth();
  const { currentTrack, playerViewMode } = usePlayer();
  const [appSettings, setAppSettings] = useState(() => getAppSettingsOffline());

  useEffect(() => {
    let mounted = true;
    api.get('/admin/public-settings')
      .then((res) => {
        if (mounted && res.data?.data) {
          setAppSettings(res.data.data);
        }
      })
      .catch(() => {});

    syncDeletedSongsFromServer(api).catch(() => {});

    const onUpdated = (e) => {
      if (e?.detail) setAppSettings(e.detail);
    };
    const onSyncDeleted = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncDeletedSongsFromServer(api).catch(() => {});
      }
    };
    window.addEventListener('smartplay:settings-updated', onUpdated);
    window.addEventListener('online', onSyncDeleted);
    document.addEventListener('visibilitychange', onSyncDeleted);
    return () => {
      mounted = false;
      window.removeEventListener('smartplay:settings-updated', onUpdated);
      window.removeEventListener('online', onSyncDeleted);
      document.removeEventListener('visibilitychange', onSyncDeleted);
    };
  }, []);

  useEffect(() => {
    if (appSettings?.siteName) {
      document.title = appSettings.siteName;
    }
  }, [appSettings?.siteName]);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', paddingBottom: currentTrack ? (playerViewMode === 'bar' ? '110px' : '24px') : 0 }}>
      <OfflineIndicator />

      {appSettings?.announcementBanner && (
        <div style={{
          background: '#1db95422',
          borderBottom: '1px solid #1db95444',
          color: '#1db954',
          textAlign: 'center',
          padding: '8px 16px',
          fontSize: '13px',
          fontWeight: 'bold'
        }}>
          📢 {appSettings.announcementBanner}
        </div>
      )}

      {appSettings?.maintenanceMode && user?.role !== 'admin' && (
        <div style={{
          background: '#f39c1222',
          borderBottom: '1px solid #f39c1244',
          color: '#f39c12',
          textAlign: 'center',
          padding: '8px 16px',
          fontSize: '13px',
          fontWeight: 'bold'
        }}>
          🛠️ Maintenance mode is active — some actions like uploads or registrations may be temporarily paused.
        </div>
      )}

      <nav style={{
        position: 'sticky',
        top: 0,
        zIndex: 1000,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '16px 32px',
        background: 'rgba(17, 17, 17, 0.96)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        borderBottom: '1px solid #222',
        flexWrap: 'wrap', gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
          <NavBackButton />
          <Link to="/" style={{ fontSize: '24px', fontWeight: 'bold', color: '#1db954' }}>
            {appSettings?.siteName || 'SmartPlay'}
          </Link>
        </div>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <Link to="/library">Library</Link>
          <Link to="/podcasts" style={{ color: '#bb86fc', fontWeight: '600' }}>Podcasts</Link>
          <Link to="/live" style={{ color: '#e74c3c', fontWeight: '600' }}>Live</Link>
          <Link to="/downloads">Offline</Link>
          <Link to="/playlists">Playlists</Link>
          <Link to="/pricing" style={{ color: '#1db954', fontWeight: '600' }}>Plans</Link>
          <PWAInstallButton />
          {user && (() => {
            const isOwner = Boolean(user.isOwner || user.email?.toLowerCase() === 'bornfacek135@gmail.com');
            const displayName = user.username || user.name || user.email?.split('@')[0] || 'User';
            return (
              <>
                <Link to="/dashboard">Dashboard</Link>
                <Link to="/history">History</Link>
                <Link to="/artist" style={{ color: '#1db954', fontWeight: '600' }}>Artist Portal</Link>
                {user.role === 'admin' && <Link to="/admin" style={{ color: '#f39c12', fontWeight: 'bold' }}>Admin</Link>}
                <Link to="/profile">Profile</Link>
                <Link to="/upload">Upload</Link>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ color: '#e5e5e5', fontWeight: '600' }}>{displayName}</span>
                  {isOwner && (
                    <span style={{
                      padding: '2px 8px',
                      borderRadius: '10px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      background: '#f39c1222',
                      color: '#f39c12',
                      border: '1px solid #f39c1255'
                    }}>
                      👑 Platform Owner / Admin
                    </span>
                  )}
                </span>
                <button onClick={logout} style={{
                  padding: '8px 16px', background: '#e74c3c', color: '#fff',
                  border: 'none', borderRadius: '6px', cursor: 'pointer'
                }}>Logout</button>
              </>
            );
          })()}
          {!user && (
            <>
              <Link to="/login">Login</Link>
              <Link to="/register" style={{
                padding: '8px 16px', background: '#1db954', color: '#000',
                borderRadius: '20px', fontWeight: 'bold'
              }}>Sign Up</Link>
            </>
          )}
        </div>
      </nav>

      <main style={{ flex: 1, padding: '24px 32px 32px' }}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/library" element={<Library />} />
          <Route path="/podcasts" element={<Podcasts />} />
          <Route path="/live" element={<Live />} />
          <Route path="/live/:id" element={<Live />} />
          <Route path="/downloads" element={<Library initialTab="downloads" />} />
          <Route path="/playlists" element={<Playlists />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/dashboard" element={user ? <Dashboard /> : <Navigate to="/login" />} />
          <Route path="/history" element={<div style={{ maxWidth: '1040px', margin: '0 auto', color: '#fff' }}><ListeningStatsPanel /></div>} />
          <Route path="/artist" element={user ? <ArtistPortal /> : <Navigate to="/login" />} />
          <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" />} />
          <Route path="/upload" element={user ? <Upload /> : <Navigate to="/login" />} />
          <Route path="/player/:id" element={<PlayerPage />} />
        </Routes>
      </main>

      <Player />
    </div>
  );
}