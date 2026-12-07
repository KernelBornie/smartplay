import { useState, useEffect } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { resolveAssetUrl } from '../config';
import { ProfilePictureDialog } from '../components/AdminPanels';

export default function Profile() {
  const { user, updateSessionUser } = useAuth();
  const [profile, setProfile] = useState(null);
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
    try {
      const plans = await api.get('/auth/plans');
      const premiumPlan = plans.data.data.find(p => p.name === 'premium');
      if (premiumPlan) {
        const res = await api.post('/auth/subscribe', { planId: premiumPlan._id });
        if (res.data?.data) {
          setProfile(res.data.data);
          setForm(res.data.data);
        }
        setNotice('Upgraded to Premium!');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Upgrade failed');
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
            <p><strong>Plan:</strong> {profile.plan?.name || 'Free'}</p>
            {profile.plan?.name === 'premium' && profile.planExpiresAt && <p><strong>Expires:</strong> {new Date(profile.planExpiresAt).toLocaleDateString()}</p>}
            <p><strong>DOB:</strong> {profile.dateOfBirth ? new Date(profile.dateOfBirth).toLocaleDateString() : 'Not set'}</p>
            <p><strong>Bio:</strong> {profile.bio || 'No bio'}</p>
            <button onClick={() => setEditing(true)} style={{ padding: '10px', background: '#333', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>Edit Profile</button>
          </div>
        );
      })()}

      {(profile.plan?.name === 'free' || !profile.plan?.name) && (
        <div style={{ marginTop: '20px', padding: '15px', background: '#f39c1222', borderRadius: '8px' }}>
          <h3 style={{ color: '#f39c12' }}>Upgrade to Premium</h3>
          <p>Ad-free streaming, HD quality, offline downloads, and more!</p>
          <button onClick={upgradeToPremium} style={{ padding: '10px 20px', background: '#f39c12', color: '#000', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}>Upgrade for $9.99/month</button>
        </div>
      )}
    </div>
  );
}