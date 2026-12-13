import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { resolveAssetUrl } from '../config';
import { ProfilePictureDialog } from '../components/AdminPanels';
import ListeningStatsPanel from '../components/ListeningStatsPanel';
import AudioSettingsCard from '../components/AudioSettingsCard';

export default function Profile() {
  const { user, updateSessionUser } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [showPicDialog, setShowPicDialog] = useState(false);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return;
    }
    api.get('/auth/profile')
      .then(res => {
        setProfile(res.data.data);
        setForm(res.data.data);
      })
      .catch(() => {
        setProfile({ ...user, plan: { name: 'free' } });
        setForm({ ...user });
      });
  }, [user]);

  const handleSave = async () => {
    setError('');
    try {
      const res = await api.put('/auth/profile', form);
      const updated = res.data?.data || form;
      setProfile(updated);
      setForm(updated);
      updateSessionUser(updated);
      setEditing(false);
      setNotice('Profile saved!');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update profile');
    }
  };

  const handlePictureUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setError('');
    try {
      const formData = new FormData();
      formData.append('picture', file);
      const res = await api.post('/auth/profile/picture', formData);
      setProfile(res.data.data);
      setForm(res.data.data);
      updateSessionUser(res.data.data);
      setNotice('Profile photo updated!');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not update picture');
    }
  };

  const upgradeToPremium = async () => {
    setError('');
    setBillingBusy(true);
    try {
      const cfgRes = await api.get('/api/subscriptions/config');
      const plans = cfgRes.data?.data?.plans || [];
      const premiumPlan = plans.find((p) => p.name === 'premium');
      if (!cfgRes.data?.data?.stripeConfigured || !premiumPlan) {
        navigate('/pricing');
        return;
      }
      const res = await api.post('/api/subscriptions/checkout', {
        planId: premiumPlan._id,
        billingCycle: 'monthly'
      });
      const url = res.data?.data?.url;
      if (url && window.self === window.top) {
        window.location.assign(url);
      } else {
        navigate('/pricing');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Upgrade requires Stripe checkout.');
      navigate('/pricing');
    } finally {
      setBillingBusy(false);
    }
  };

  const openBillingPortal = async () => {
    setError('');
    setBillingBusy(true);
    try {
      const res = await api.post('/api/subscriptions/portal');
      const url = res.data?.data?.url;
      if (url && window.self === window.top) {
        window.location.assign(url);
      } else {
        navigate('/pricing');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not open billing portal');
    } finally {
      setBillingBusy(false);
    }
  };

  if (!user) return <div style={{ color: '#fff', textAlign: 'center', marginTop: '40px' }}>Please log in.</div>;
  if (!profile) return <div style={{ color: '#fff', textAlign: 'center', marginTop: '40px' }}>Loading...</div>;

  return (
    <div style={{ maxWidth: '600px', margin: '40px auto', color: '#fff' }}>
      <h2 style={{ fontSize: '28px', marginBottom: '20px' }}>Profile</h2>
      {notice && (
        <div style={{ background: '#1db95422', color: '#1db954', padding: '12px', borderRadius: '8px', marginBottom: '16px' }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{ background: '#e74c3c22', color: '#e74c3c', padding: '12px', borderRadius: '8px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      <div style={{ textAlign: 'center', marginBottom: '20px' }}>
        <button
          type="button"
          onClick={() => setShowPicDialog(true)}
          aria-label="Expand profile picture"
          title="Click to expand profile picture"
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '6px',
            color: '#999'
          }}
        >
          {profile.profilePicture ? (
            <img
              src={resolveAssetUrl(profile.profilePicture)}
              alt="Profile"
              style={{
                width: '104px',
                height: '104px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '2px solid #1db95488',
                boxShadow: '0 4px 18px rgba(0,0,0,0.45)'
              }}
            />
          ) : (
            <div
              style={{
                width: '104px',
                height: '104px',
                borderRadius: '50%',
                background: '#333',
                border: '2px solid #1db95466',
                margin: '0 auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '36px',
                color: '#fff',
                fontWeight: 'bold'
              }}
            >
              {profile.username?.[0]?.toUpperCase()}
            </div>
          )}
          <span style={{ fontSize: '12px', color: '#1db954' }}>🔍 Click to expand</span>
        </button>
        <div style={{ marginTop: '10px' }}>
          <input type="file" accept="image/*" onChange={handlePictureUpload} style={{ color: '#fff' }} />
        </div>
      </div>

      <ProfilePictureDialog
        open={showPicDialog}
        onClose={() => setShowPicDialog(false)}
        imageUrl={profile.profilePicture ? resolveAssetUrl(profile.profilePicture) : ''}
        username={profile.username}
        email={profile.email}
        role={profile.role}
        isOwner={Boolean(profile.isOwner || user?.isOwner || (profile.email || user?.email || '').toLowerCase() === 'bornfacek135@gmail.com')}
        onUploadNew={handlePictureUpload}
      />

      {editing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <input value={form.username || ''} onChange={e => setForm({...form, username: e.target.value})} placeholder="Username" style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '6px' }} />
          <textarea value={form.bio || ''} onChange={e => setForm({...form, bio: e.target.value})} placeholder="Bio" rows="3" style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '6px' }} />
          <input type="date" value={form.dateOfBirth ? form.dateOfBirth.split('T')[0] : ''} onChange={e => setForm({...form, dateOfBirth: e.target.value})} style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '6px' }} />
          <input value={form.website || ''} onChange={e => setForm({...form, website: e.target.value})} placeholder="Website" style={{ padding: '10px', background: '#1a1a1a', border: '1px solid #333', color: '#fff', borderRadius: '6px' }} />
          <button onClick={handleSave} style={{ padding: '12px', background: '#1db954', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}>Save</button>
        </div>
      ) : (() => {
        const isOwner = Boolean(profile.isOwner || user?.isOwner || (profile.email || user?.email || '').toLowerCase() === 'bornfacek135@gmail.com');
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <p><strong>Username:</strong> {profile.username}</p>
            <p><strong>Email:</strong> {profile.email}</p>
            <p style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <strong>Role:</strong>
              <span>{isOwner ? 'Platform Owner / Admin' : profile.role}</span>
              {isOwner && (
                <span style={{ padding: '2px 8px', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244' }}>
                  👑 Platform Owner / Admin
                </span>
              )}
            </p>
            <p>
              <strong>Plan:</strong> {profile.plan?.displayName || profile.plan?.name || 'Free'}
              {profile.subscriptionStatus && profile.subscriptionStatus !== 'none' && (
                <span style={{ marginLeft: '8px', fontSize: '12px', color: '#1db954' }}>
                  ({profile.cancelAtPeriodEnd ? 'canceling at period end' : profile.subscriptionStatus})
                </span>
              )}
            </p>
            {profile.plan?.name !== 'free' && profile.planExpiresAt && (
              <p><strong>{profile.cancelAtPeriodEnd ? 'Ends:' : 'Renews:'}</strong> {new Date(profile.planExpiresAt).toLocaleDateString()}</p>
            )}
            <p><strong>DOB:</strong> {profile.dateOfBirth ? new Date(profile.dateOfBirth).toLocaleDateString() : 'Not set'}</p>
            <p><strong>Bio:</strong> {profile.bio || 'No bio'}</p>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button onClick={() => setEditing(true)} style={{ padding: '10px 16px', background: '#333', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>Edit Profile</button>
              <Link to="/pricing" style={{ padding: '10px 16px', background: '#1db95422', color: '#1db954', border: '1px solid #1db95444', borderRadius: '6px', fontWeight: 'bold', textDecoration: 'none' }}>
                💎 View Plans
              </Link>
              {profile.stripeCustomerId && (
                <button onClick={openBillingPortal} disabled={billingBusy} style={{ padding: '10px 16px', background: '#222', color: '#fff', border: '1px solid #333', borderRadius: '6px', cursor: 'pointer' }}>
                  {billingBusy ? 'Opening...' : '💳 Manage Billing'}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {(profile.plan?.name === 'free' || !profile.plan?.name) && (
        <div style={{ marginTop: '20px', padding: '16px', background: '#f39c1222', border: '1px solid #f39c1244', borderRadius: '10px' }}>
          <h3 style={{ color: '#f39c12', margin: '0 0 6px' }}>Upgrade to Premium or Pro Artist</h3>
          <p style={{ margin: '0 0 12px', color: '#ddd', fontSize: '14px' }}>Ad-free 320kbps HD streaming, unlimited offline downloads, and creator tools starting at ZMW 150.00/month.</p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button onClick={upgradeToPremium} disabled={billingBusy} style={{ padding: '10px 20px', background: '#f39c12', color: '#000', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>
              {billingBusy ? 'Starting Checkout...' : 'Subscribe — ZMW 150.00/month'}
            </button>
            <Link to="/pricing" style={{ padding: '10px 16px', background: '#222', color: '#fff', borderRadius: '8px', textDecoration: 'none', fontSize: '13px', fontWeight: '600' }}>
              Compare All Plans
            </Link>
          </div>
        </div>
      )}
      <div style={{ marginTop: '28px' }}>
        <AudioSettingsCard />
      </div>
      <div style={{ marginTop: '28px' }}>
        <ListeningStatsPanel />
      </div>
    </div>
  );
}