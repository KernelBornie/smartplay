import { useState, useEffect } from 'react';
import { resolveAssetUrl } from '../config';

const ACTION_META = {
  song_approved: { label: 'APPROVED', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  songs_bulk_approved: { label: 'BULK APPROVED', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  song_rejected: { label: 'REJECTED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  songs_bulk_rejected: { label: 'BULK REJECTED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  songs_bulk_deleted: { label: 'BULK DELETED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  song_deleted: { label: 'DELETED TRACK', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  song_uploaded: { label: 'UPLOADED', bg: '#3498db22', color: '#3498db', border: '#3498db44' },
  song_updated: { label: 'UPDATED TRACK', bg: '#f39c1222', color: '#f39c12', border: '#f39c1244' },
  user_registered: { label: 'NEW USER', bg: '#3498db22', color: '#3498db', border: '#3498db44' },
  user_role_updated: { label: 'ROLE CHANGED', bg: '#9b59b622', color: '#bb86fc', border: '#9b59b644' },
  user_updated: { label: 'USER UPDATED', bg: '#f39c1222', color: '#f39c12', border: '#f39c1244' },
  user_frozen: { label: 'USER FROZEN', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  user_unfrozen: { label: 'USER UNFROZEN', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  user_deleted: { label: 'USER DELETED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  subscription_activated: { label: 'SUBSCRIBED', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  subscription_renewed: { label: 'RENEWED', bg: '#3498db22', color: '#3498db', border: '#3498db44' },
  subscription_canceled: { label: 'CANCELED SUB', bg: '#f39c1222', color: '#f39c12', border: '#f39c1244' },
  settings_updated: { label: 'SETTINGS', bg: '#f39c1222', color: '#f39c12', border: '#f39c1244' }
};

function formatTimestamp(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(ts);
  }
}

export function ActivityLogPanel({ logs = [] }) {
  const [categoryFilter, setCategoryFilter] = useState('all');

  const filtered = categoryFilter === 'all'
    ? logs
    : logs.filter((l) => l.category === categoryFilter);

  return (
    <div style={{ background: '#121212', border: '1px solid #222', borderRadius: '14px', padding: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '18px' }}>Activity Log</h3>
          <p style={{ margin: '4px 0 0', color: '#888', fontSize: '12px' }}>
            Records recent track approvals, rejections, uploads, user actions, and setting changes.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: `All (${logs.length})` },
            { id: 'songs', label: `Songs (${logs.filter((l) => l.category === 'songs').length})` },
            { id: 'users', label: `Users (${logs.filter((l) => l.category === 'users').length})` },
            { id: 'billing', label: `Billing (${logs.filter((l) => l.category === 'billing').length})` },
            { id: 'settings', label: `Settings (${logs.filter((l) => l.category === 'settings').length})` }
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              style={{
                padding: '6px 12px',
                borderRadius: '16px',
                border: categoryFilter === cat.id ? '1px solid #1db954' : '1px solid #333',
                background: categoryFilter === cat.id ? '#1db954' : '#181818',
                color: categoryFilter === cat.id ? '#000' : '#ccc',
                fontWeight: 'bold',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', color: '#888', fontSize: '14px', background: '#181818', borderRadius: '10px' }}>
          No activity recorded in this category yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {filtered.map((entry, idx) => {
            const meta = ACTION_META[entry.action] || {
              label: (entry.action || 'EVENT').toUpperCase(),
              bg: '#222',
              color: '#ddd',
              border: '#333'
            };
            return (
              <div
                key={entry._id || idx}
                style={{
                  background: '#181818',
                  border: '1px solid #262626',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 280px' }}>
                  <span style={{
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 'bold',
                    background: meta.bg,
                    color: meta.color,
                    border: `1px solid ${meta.border}`,
                    whiteSpace: 'nowrap'
                  }}>
                    {meta.label}
                  </span>
                  <div>
                    <div style={{ fontSize: '14px', color: '#fff', fontWeight: '500' }}>
                      {entry.details || entry.targetTitle || entry.action}
                    </div>
                    <div style={{ fontSize: '12px', color: '#888', marginTop: '2px' }}>
                      By {entry.actorName || entry.actorEmail || 'System'}
                      {entry.actorEmail ? ` (${entry.actorEmail})` : ''}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: '12px', color: '#777', whiteSpace: 'nowrap' }}>
                  {formatTimestamp(entry.createdAt)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UserManagementPanel({
  users = [],
  currentUserId,
  busyId,
  onRoleChange,
  onToggleFreeze,
  onDeleteUser
}) {
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [expandedUser, setExpandedUser] = useState(null);

  const q = search.trim().toLowerCase();
  const filteredUsers = q
    ? users.filter((u) =>
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q)
      )
    : users;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <input
        type="text"
        placeholder="Search users by name, email, or role..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ padding: '10px 14px', background: '#141414', border: '1px solid #2b2b2b', borderRadius: '10px', color: '#fff', fontSize: '13px' }}
      />
      {filteredUsers.length === 0 ? (
        <div style={{ background: '#121212', padding: '24px', borderRadius: '12px', color: '#888', textAlign: 'center' }}>
          No matching users found.
        </div>
      ) : (
        filteredUsers.map((u) => {
          const isSelf = String(u._id) === String(currentUserId);
          return (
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setExpandedUser(u)}
                  title="Click to expand profile picture"
                  aria-label={`Expand ${u.username || 'user'} profile picture`}
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    padding: 0,
                    border: '1px solid #333',
                    background: '#222',
                    color: '#fff',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 'bold',
                    fontSize: '15px',
                    flexShrink: 0
                  }}
                >
                  {u.profilePicture ? (
                    <img
                      src={resolveAssetUrl(u.profilePicture)}
                      alt={u.username || 'Profile'}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <span>{(u.username || u.email || '?')[0]?.toUpperCase()}</span>
                  )}
                </button>
                <div>
                  <div style={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span>{u.username}</span>
                    {u.isOwner && (
                      <span style={{ padding: '2px 7px', borderRadius: '8px', fontSize: '10px', fontWeight: 'bold', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244' }}>
                        OWNER
                      </span>
                    )}
                    {isSelf && <span style={{ color: '#1db954', fontSize: '11px' }}>(You)</span>}
                    {u.frozen && <span style={{ color: '#e74c3c', fontSize: '12px' }}>(Frozen)</span>}
                  </div>
                  <div style={{ color: '#888', fontSize: '12px', marginTop: '2px' }}>
                    {u.email} · Streams: {u.totalStreams || 0} · Earnings: ZMW {Number(u.totalEarnings || 0).toFixed(2)}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  value={u.role}
                  disabled={busyId === u._id || u.isOwner}
                  onChange={(e) => onRoleChange(u._id, e.target.value)}
                  title={u.isOwner ? 'Platform owner role is locked to Admin' : 'Change role'}
                  style={{ padding: '6px 10px', background: '#1e1e1e', color: u.isOwner ? '#999' : '#fff', border: '1px solid #333', borderRadius: '6px', fontSize: '12px' }}
                >
                  <option value="listener">Listener</option>
                  <option value="artist">Artist</option>
                  <option value="admin">Admin</option>
                </select>
                {!u.isOwner && (
                  <button
                    type="button"
                    onClick={() => onToggleFreeze(u._id)}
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
                )}
                {onDeleteUser && !isSelf && !u.isOwner && (
                  confirmDeleteId === u._id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteUser(u._id);
                          setConfirmDeleteId(null);
                        }}
                        disabled={busyId === u._id}
                        style={{ padding: '6px 12px', background: '#e74c3c', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        style={{ padding: '6px 10px', background: '#222', color: '#ccc', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(u._id)}
                      style={{ padding: '6px 12px', background: '#2a1818', color: '#e74c3c', border: '1px solid #e74c3c44', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}
                    >
                      🗑 Delete
                    </button>
                  )
                )}
              </div>
            </div>
          );
        })
      )}
      {expandedUser && (
        <ProfilePictureDialog
          open={Boolean(expandedUser)}
          onClose={() => setExpandedUser(null)}
          imageUrl={expandedUser.profilePicture ? resolveAssetUrl(expandedUser.profilePicture) : ''}
          username={expandedUser.username}
          email={expandedUser.email}
          role={expandedUser.role}
          isOwner={Boolean(expandedUser.isOwner)}
        />
      )}
    </div>
  );
}

export function AdminSettingsPanel({ settings, onSave, saving }) {
  const [form, setForm] = useState({
    siteName: 'SmartPlay',
    announcementBanner: '',
    allowRegistration: true,
    allowUploads: true,
    autoApproveSongs: false,
    maintenanceMode: false,
    streamRate: 0.004,
    downloadRate: 0.5,
    maxUploadSizeMB: 50
  });

  useEffect(() => {
    if (settings) {
      setForm({
        siteName: settings.siteName ?? 'SmartPlay',
        announcementBanner: settings.announcementBanner ?? '',
        allowRegistration: settings.allowRegistration !== false,
        allowUploads: settings.allowUploads !== false,
        autoApproveSongs: Boolean(settings.autoApproveSongs),
        maintenanceMode: Boolean(settings.maintenanceMode),
        streamRate: settings.streamRate ?? 0.004,
        downloadRate: settings.downloadRate ?? 0.5,
        maxUploadSizeMB: settings.maxUploadSizeMB ?? 50
      });
    }
  }, [settings]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...form,
      streamRate: Number(form.streamRate),
      downloadRate: Number(form.downloadRate),
      maxUploadSizeMB: Number(form.maxUploadSizeMB)
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        background: '#121212',
        border: '1px solid #222',
        borderRadius: '14px',
        padding: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '18px'
      }}
    >
      <div>
        <h3 style={{ margin: 0, fontSize: '18px' }}>Admin App Settings</h3>
        <p style={{ margin: '4px 0 0', color: '#888', fontSize: '12px' }}>
          Configure platform branding, uploads, approvals, registration access, and payout rates (applies online & offline).
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
        <div>
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Platform Name</label>
          <input
            type="text"
            value={form.siteName}
            onChange={(e) => setForm({ ...form, siteName: e.target.value })}
            required
            maxLength={60}
          />
        </div>
        <div>
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Announcement Banner (optional)</label>
          <input
            type="text"
            placeholder="Leave empty to hide banner"
            value={form.announcementBanner}
            onChange={(e) => setForm({ ...form, announcementBanner: e.target.value })}
            maxLength={240}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
        <div>
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Stream Payout (ZMW/play)</label>
          <input
            type="number"
            step="0.001"
            min="0"
            value={form.streamRate}
            onChange={(e) => setForm({ ...form, streamRate: e.target.value })}
          />
        </div>
        <div>
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Download Payout (ZMW/dl)</label>
          <input
            type="number"
            step="0.05"
            min="0"
            value={form.downloadRate}
            onChange={(e) => setForm({ ...form, downloadRate: e.target.value })}
          />
        </div>
        <div>
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Max Audio Upload (MB)</label>
          <input
            type="number"
            min="1"
            max="200"
            value={form.maxUploadSizeMB}
            onChange={(e) => setForm({ ...form, maxUploadSizeMB: e.target.value })}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
        {[
          {
            key: 'allowRegistration',
            title: 'Allow User Registration',
            desc: 'Let new listeners and artists create accounts.'
          },
          {
            key: 'allowUploads',
            title: 'Allow Music Uploads',
            desc: 'Allow artists and listeners to upload new tracks.'
          },
          {
            key: 'autoApproveSongs',
            title: 'Auto-Approve Uploads',
            desc: 'Publish uploaded tracks directly without manual review.'
          },
          {
            key: 'maintenanceMode',
            title: 'Maintenance Mode',
            desc: 'Display maintenance notice to non-admin users.'
          }
        ].map((toggle) => (
          <label
            key={toggle.key}
            style={{
              background: '#181818',
              border: '1px solid #282828',
              borderRadius: '10px',
              padding: '12px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              cursor: 'pointer'
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(form[toggle.key])}
              onChange={(e) => setForm({ ...form, [toggle.key]: e.target.checked })}
              style={{ width: '16px', height: '16px', marginTop: '2px', accentColor: '#1db954', cursor: 'pointer' }}
            />
            <div>
              <div style={{ fontWeight: 'bold', fontSize: '13px', color: '#fff' }}>{toggle.title}</div>
              <div style={{ fontSize: '12px', color: '#888', marginTop: '2px' }}>{toggle.desc}</div>
            </div>
          </label>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <span style={{ color: '#777', fontSize: '12px' }}>
          {settings?.updatedAt ? `Last updated: ${formatTimestamp(settings.updatedAt)}` : ''}
        </span>
        <button
          type="submit"
          disabled={saving}
          style={{
            padding: '10px 22px',
            background: saving ? '#555' : '#1db954',
            color: '#000',
            border: 'none',
            borderRadius: '20px',
            fontWeight: 'bold',
            fontSize: '14px',
            cursor: saving ? 'not-allowed' : 'pointer'
          }}
        >
          {saving ? 'Saving Settings...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
}

export function formatTrackFileSize(bytes) {
  const num = Number(bytes || 0);
  if (!num || num <= 0) return 'Unknown';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTrackBitRate(song) {
  const direct = Number(song?.bitRate || song?.bitrate || 0);
  if (direct > 0) return `${direct} kbps`;
  const size = Number(song?.fileSize || 0);
  const dur = Number(song?.duration || 0);
  if (size > 0 && dur > 0) {
    return `${Math.round((size * 8) / dur / 1000)} kbps`;
  }
  return 'Standard';
}

export function formatTrackUploadTime(ts) {
  if (!ts) return 'Unknown';
  try {
    return new Date(ts).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(ts);
  }
}

export function TrackMetadataPreview({ song, visible }) {
  if (!visible || !song) return null;
  return (
    <div
      role="tooltip"
      style={{
        position: 'absolute',
        left: '48px',
        top: 'calc(100% + 4px)',
        zIndex: 60,
        minWidth: '250px',
        maxWidth: '320px',
        background: '#111613',
        border: '1px solid #1db95466',
        borderRadius: '10px',
        padding: '10px 12px',
        boxShadow: '0 12px 28px rgba(0,0,0,0.65)',
        pointerEvents: 'none',
        color: '#fff',
        fontSize: '12px'
      }}
    >
      <div style={{ fontWeight: 'bold', color: '#1db954', marginBottom: '6px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        Track Metadata Preview
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '92px 1fr', gap: '4px 8px', alignItems: 'center' }}>
        <span style={{ color: '#888' }}>File Size</span>
        <span style={{ color: '#f1f1f1', fontWeight: '600' }}>{formatTrackFileSize(song.fileSize)}</span>
        <span style={{ color: '#888' }}>Bit Rate</span>
        <span style={{ color: '#f1f1f1', fontWeight: '600' }}>{formatTrackBitRate(song)}</span>
        <span style={{ color: '#888' }}>Uploaded</span>
        <span style={{ color: '#f1f1f1', fontWeight: '600' }}>{formatTrackUploadTime(song.createdAt)}</span>
        {song.album ? (
          <>
            <span style={{ color: '#888' }}>Album</span>
            <span style={{ color: '#ccc' }}>{song.album}</span>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function ProfilePictureDialog({ open, onClose, imageUrl, username, email, role, isOwner, onUploadNew }) {
  useEffect(() => {
    if (!open) return undefined;
    const autoCloseTimer = window.setTimeout(() => {
      onClose();
    }, 60000);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(autoCloseTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Expanded profile picture"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 3000,
        background: 'rgba(0, 0, 0, 0.84)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '460px',
          background: '#141414',
          border: '1px solid #2b2b2b',
          borderRadius: '16px',
          padding: '20px',
          color: '#fff',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.7)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '17px' }}>{username || 'User Profile'}</strong>
            {isOwner && (
              <span style={{ padding: '2px 8px', borderRadius: '8px', fontSize: '10px', fontWeight: 'bold', background: '#f39c1222', color: '#f39c12', border: '1px solid #f39c1244' }}>
                OWNER
              </span>
            )}
            {role && (
              <span style={{ padding: '2px 8px', borderRadius: '8px', fontSize: '11px', background: '#1db95422', color: '#1db954', textTransform: 'capitalize' }}>
                {role}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile picture dialog"
            style={{
              background: '#222',
              border: '1px solid #333',
              color: '#ddd',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              fontSize: '15px',
              cursor: 'pointer'
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            width: '100%',
            aspectRatio: '1 / 1',
            maxHeight: '420px',
            borderRadius: '12px',
            overflow: 'hidden',
            background: '#1c1c1c',
            border: '1px solid #2a2a2a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={username || 'Profile picture'}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <div style={{ textAlign: 'center', color: '#888' }}>
              <div style={{
                width: '120px',
                height: '120px',
                borderRadius: '50%',
                background: '#2a2a2a',
                margin: '0 auto 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '48px',
                color: '#fff',
                fontWeight: 'bold'
              }}>
                {(username || email || '?')[0]?.toUpperCase()}
              </div>
              <div style={{ fontSize: '13px' }}>No profile photo uploaded yet</div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '14px' }}>
          <span style={{ fontSize: '12px', color: '#888' }}>{email || ''}</span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {onUploadNew && (
              <label
                style={{
                  padding: '8px 14px',
                  background: '#1db954',
                  color: '#000',
                  borderRadius: '8px',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                Change Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    onUploadNew(e);
                    onClose();
                  }}
                  style={{ display: 'none' }}
                />
              </label>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 14px',
                background: '#252525',
                color: '#fff',
                border: '1px solid #333',
                borderRadius: '8px',
                fontWeight: 'bold',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SubscriptionsRevenuePanel({ summary, onRefresh, refreshing = false }) {
  const data = summary || {};
  const transactions = Array.isArray(data.recentTransactions) ? data.recentTransactions : [];
  const stripeConfigured = Boolean(data.stripeConfigured);
  const webhookConfigured = Boolean(data.webhookConfigured);

  return (
    <div style={{ background: '#121212', border: '1px solid #222', borderRadius: '14px', padding: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '18px' }}>Subscriptions &amp; Stripe Revenue</h3>
          <p style={{ margin: '4px 0 0', color: '#888', fontSize: '12px' }}>
            Real-time recurring MRR, paid subscriber count, Stripe gateway readiness, and verified invoice ledger.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{
            padding: '5px 10px',
            borderRadius: '14px',
            fontSize: '11px',
            fontWeight: 'bold',
            background: stripeConfigured ? '#1db95422' : '#f39c1222',
            color: stripeConfigured ? '#1db954' : '#f39c12',
            border: stripeConfigured ? '1px solid #1db95444' : '1px solid #f39c1244'
          }}>
            {stripeConfigured ? '✓ Stripe Checkout Ready' : '⏳ Awaiting STRIPE_SECRET_KEY'}
          </span>
          <span style={{
            padding: '5px 10px',
            borderRadius: '14px',
            fontSize: '11px',
            fontWeight: 'bold',
            background: webhookConfigured ? '#3498db22' : '#252525',
            color: webhookConfigured ? '#3498db' : '#aaa',
            border: webhookConfigured ? '1px solid #3498db44' : '1px solid #333'
          }}>
            {webhookConfigured ? '✓ Webhook Verified' : 'Webhook Secret Optional'}
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              style={{
                padding: '6px 12px',
                background: '#1e1e1e',
                color: '#fff',
                border: '1px solid #333',
                borderRadius: '14px',
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              {refreshing ? 'Refreshing...' : '↻ Refresh'}
            </button>
          )}
        </div>
      </div>

      {!stripeConfigured && (
        <div style={{
          background: '#f39c1215',
          border: '1px solid #f39c1244',
          color: '#f7c572',
          padding: '12px 14px',
          borderRadius: '10px',
          fontSize: '12px',
          lineHeight: 1.5,
          marginBottom: '16px'
        }}>
          <strong>Connect Stripe to accept live card payments:</strong> Add <code>STRIPE_SECRET_KEY</code> and{' '}
          <code>STRIPE_WEBHOOK_SECRET</code> in your server environment variables, and point your Stripe webhook to{' '}
          <code>/api/subscriptions/webhook</code>.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '18px' }}>
        {[
          { label: 'Monthly Recurring (MRR)', value: `ZMW ${Number(data.mrr || 0).toFixed(2)}`, color: '#1db954' },
          { label: 'Total Sub Revenue', value: `ZMW ${Number(data.totalSubscriptionRevenue || 0).toFixed(2)}`, color: '#3498db' },
          { label: 'Active Subscribers', value: data.activeSubscribers || 0, color: '#bb86fc' },
          { label: 'Past Due / Canceling', value: (data.pastDueCount || 0) + (data.cancelingCount || 0), color: '#f39c12' }
        ].map((kpi) => (
          <div key={kpi.label} style={{ background: '#181818', border: '1px solid #262626', borderRadius: '10px', padding: '14px', textAlign: 'center' }}>
            <div style={{ fontSize: '22px', fontWeight: 'bold', color: kpi.color }}>{kpi.value}</div>
            <div style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>{kpi.label}</div>
          </div>
        ))}
      </div>

      <h4 style={{ margin: '0 0 10px', fontSize: '14px', color: '#ddd' }}>Verified Subscription Transactions</h4>
      {transactions.length === 0 ? (
        <div style={{ padding: '22px', textAlign: 'center', color: '#888', fontSize: '13px', background: '#181818', borderRadius: '10px' }}>
          No verified subscription payments recorded yet. Paid checkouts and recurring invoice renewals appear here automatically.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {transactions.map((tx, idx) => (
            <div
              key={tx._id || tx.stripeSessionId || tx.stripeInvoiceId || idx}
              style={{
                background: '#181818',
                border: '1px solid #262626',
                borderRadius: '10px',
                padding: '12px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px'
              }}
            >
              <div>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#fff', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span>{tx.username || tx.userEmail || 'Subscriber'}</span>
                  <span style={{
                    fontSize: '10px',
                    padding: '2px 8px',
                    borderRadius: '10px',
                    background: '#1db95422',
                    color: '#1db954',
                    border: '1px solid #1db95444',
                    textTransform: 'uppercase'
                  }}>
                    {tx.planName || 'paid'} · {tx.billingCycle || 'monthly'}
                  </span>
                  <span style={{
                    fontSize: '10px',
                    padding: '2px 8px',
                    borderRadius: '10px',
                    background: tx.status === 'paid' ? '#3498db22' : '#e74c3c22',
                    color: tx.status === 'paid' ? '#3498db' : '#e74c3c',
                    border: tx.status === 'paid' ? '1px solid #3498db44' : '1px solid #e74c3c44',
                    textTransform: 'uppercase'
                  }}>
                    {tx.status || 'paid'}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#888', marginTop: '3px' }}>
                  {tx.userEmail || '—'} · {formatTimestamp(tx.createdAt)}
                </div>
              </div>
              <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#1db954' }}>
                +{(tx.currency || 'ZMW').toUpperCase()} {Number(tx.amount || 0).toFixed(2)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

