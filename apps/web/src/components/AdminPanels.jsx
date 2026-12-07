import { useState, useEffect } from 'react';

const ACTION_META = {
  song_approved: { label: 'APPROVED', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  songs_bulk_approved: { label: 'BULK APPROVED', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  song_rejected: { label: 'REJECTED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  songs_bulk_rejected: { label: 'BULK REJECTED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  song_deleted: { label: 'DELETED TRACK', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  song_uploaded: { label: 'UPLOADED', bg: '#3498db22', color: '#3498db', border: '#3498db44' },
  song_updated: { label: 'UPDATED TRACK', bg: '#f39c1222', color: '#f39c12', border: '#f39c1244' },
  user_registered: { label: 'NEW USER', bg: '#3498db22', color: '#3498db', border: '#3498db44' },
  user_role_updated: { label: 'ROLE CHANGED', bg: '#9b59b622', color: '#bb86fc', border: '#9b59b644' },
  user_updated: { label: 'USER UPDATED', bg: '#f39c1222', color: '#f39c12', border: '#f39c1244' },
  user_frozen: { label: 'USER FROZEN', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
  user_unfrozen: { label: 'USER UNFROZEN', bg: '#1db95422', color: '#1db954', border: '#1db95444' },
  user_deleted: { label: 'USER DELETED', bg: '#e74c3c22', color: '#e74c3c', border: '#e74c3c44' },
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
                  {u.email} · Streams: {u.totalStreams || 0} · Earnings: ${Number(u.totalEarnings || 0).toFixed(2)}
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
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Stream Payout ($/play)</label>
          <input
            type="number"
            step="0.001"
            min="0"
            value={form.streamRate}
            onChange={(e) => setForm({ ...form, streamRate: e.target.value })}
          />
        </div>
        <div>
          <label style={{ display: 'block', color: '#bbb', fontSize: '12px', marginBottom: '6px' }}>Download Payout ($/dl)</label>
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
