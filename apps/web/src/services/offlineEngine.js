import {
  FALLBACK_SONGS,
  FALLBACK_PODCASTS,
  isVideoFile,
  getCachedCatalog,
  saveCatalogCache,
  getDeletedSongIds,
  getDeletedSongIdSet,
  isSongDeletedLocally,
  expandSongIdVariants,
  markSongsDeletedLocally,
  filterOutDeletedSongs,
  getStoredTombstoneToken,
  saveTombstoneToken,
  saveAudioBlobOffline,
  getOfflineAudioRecord,
  fetchAndCacheSongOffline,
  removeAudioOffline,
  synthesizeFallbackWavBlob,
  cachePendingSongMetadataIDB,
  removePendingSongMetadataIDB,
  getAllPendingSongsIDB,
  enqueueOfflineSubmissionIDB,
  replaceOfflineSyncQueueIDB,
  getOfflineSyncQueueIDB
} from './offlineStore';

export { filterOutDeletedSongs, getStoredTombstoneToken, saveTombstoneToken };

const USERS_KEY = 'smartplay_offline_users_v1';
const CREDS_KEY = 'smartplay_offline_creds_v1';
const PLANS_KEY = 'smartplay_offline_plans_v1';
const ALL_SONGS_KEY = 'smartplay_offline_all_songs_v1';
const ALL_SONGS_INITIALIZED_KEY = 'smartplay_offline_all_songs_init_v1';
const STREAM_LOGS_KEY = 'smartplay_offline_stream_logs_v1';
const ACTIVITY_LOGS_KEY = 'smartplay_offline_activity_logs_v1';
const APP_SETTINGS_KEY = 'smartplay_offline_settings_v1';
const SUB_CONFIG_KEY = 'smartplay_offline_sub_config_v1';
const SUB_TRANSACTIONS_KEY = 'smartplay_offline_sub_transactions_v1';
const SYNC_QUEUE_KEY = 'smartplay_sync_queue_v1';
const LAST_SYNC_KEY = 'smartplay_last_sync_v1';
const PLAYLISTS_KEY = 'smartplay_playlists_v1';
const HISTORY_KEY_PREFIX = 'smartplay_listening_history_v1_';

const DEFAULT_APP_SETTINGS = {
  siteName: 'SmartPlay',
  announcementBanner: '',
  allowRegistration: true,
  allowUploads: true,
  autoApproveSongs: false,
  maintenanceMode: false,
  streamRate: 0.004,
  downloadRate: 0.5,
  maxUploadSizeMB: 50,
  updatedAt: new Date().toISOString()
};

const FREE_PLAN_ID = '650000000000000000000001';
const PREMIUM_PLAN_ID = '650000000000000000000002';
const PRO_ARTIST_PLAN_ID = '650000000000000000000003';

const DEFAULT_PLANS = [
  {
    _id: FREE_PLAN_ID,
    name: 'free',
    displayName: 'Free Listener',
    description: 'Ad-supported streaming and starter uploads.',
    price: 0,
    annualPrice: 0,
    features: {
      streamingQuality: '128kbps',
      downloadEnabled: false,
      uploadLimit: 5,
      adFree: false,
      offlineMode: false,
      analyticsAccess: false
    }
  },
  {
    _id: PREMIUM_PLAN_ID,
    name: 'premium',
    displayName: 'Premium Listener',
    description: 'Ad-free 320kbps HD audio, unlimited offline downloads, and lock-screen playback.',
    price: 150,
    annualPrice: 1440,
    features: {
      streamingQuality: '320kbps',
      downloadEnabled: true,
      uploadLimit: 100,
      adFree: true,
      offlineMode: true,
      analyticsAccess: true
    }
  },
  {
    _id: PRO_ARTIST_PLAN_ID,
    name: 'pro_artist',
    displayName: 'Pro Artist & Creator',
    description: 'Unlimited track uploads, priority admin review, full revenue analytics, and Premium listening.',
    price: 300,
    annualPrice: 2880,
    features: {
      streamingQuality: '320kbps',
      downloadEnabled: true,
      uploadLimit: 1000,
      adFree: true,
      offlineMode: true,
      analyticsAccess: true
    }
  }
];

const OWNER_EMAIL = 'bornfacek135@gmail.com';

const DEFAULT_USERS = [
  {
    _id: '650000000000000000000106',
    username: 'Bornface Kangombe',
    email: OWNER_EMAIL,
    role: 'admin',
    isOwner: true,
    profilePicture: '',
    bio: 'Platform Owner & Administrator',
    plan: PREMIUM_PLAN_ID,
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date().toISOString()
  },
  {
    _id: '650000000000000000000101',
    username: 'Bornface Kangombe',
    email: 'bornface@smartplay.com',
    role: 'admin',
    isOwner: false,
    profilePicture: '',
    bio: 'Platform Administrator',
    plan: PREMIUM_PLAN_ID,
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date().toISOString()
  },
  {
    _id: '650000000000000000000105',
    username: 'Slick Bowy',
    email: 'slickbowy@smartplay.com',
    role: 'artist',
    profilePicture: '',
    bio: 'Zambian Hip-Hop & Afrobeats Artist — Stay Pure Forever',
    genre: 'hip-hop',
    plan: PREMIUM_PLAN_ID,
    totalStreams: 1840,
    totalDownloads: 96,
    totalEarnings: 55.36,
    frozen: false,
    createdAt: new Date().toISOString()
  },
  {
    _id: '650000000000000000000102',
    username: 'Wizzy Sandando',
    email: 'wizzy@smartplay.com',
    role: 'artist',
    profilePicture: '',
    bio: 'Zambian Afrobeats & Chill producer',
    genre: 'chill',
    plan: FREE_PLAN_ID,
    totalStreams: 420,
    totalDownloads: 18,
    totalEarnings: 10.68,
    frozen: false,
    createdAt: new Date().toISOString()
  },
  {
    _id: '650000000000000000000103',
    username: 'Kabombo Kangombe',
    email: 'kabombo@smartplay.com',
    role: 'artist',
    profilePicture: '',
    bio: 'Electronic & Party beats',
    genre: 'party',
    plan: FREE_PLAN_ID,
    totalStreams: 310,
    totalDownloads: 12,
    totalEarnings: 7.24,
    frozen: false,
    createdAt: new Date().toISOString()
  },
  {
    _id: '650000000000000000000104',
    username: 'Boyd Kangombe',
    email: 'boyd@smartplay.com',
    role: 'listener',
    profilePicture: '',
    bio: 'Music lover in Lusaka',
    plan: FREE_PLAN_ID,
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date().toISOString()
  }
];

function genId(prefix = 'off') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return fallback;
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function hashLocalSecret(value) {
  // Lightweight deterministic obfuscation for offline credential verification
  let hash = 5381;
  const str = String(value || '');
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  return `lh_${(hash >>> 0).toString(16)}`;
}

function ensureInitialized() {
  if (!readJSON(PLANS_KEY, null)) {
    writeJSON(PLANS_KEY, DEFAULT_PLANS);
  }
  let users = readJSON(USERS_KEY, null);
  if (!Array.isArray(users) || users.length === 0) {
    users = DEFAULT_USERS.map((u) => ({ ...u }));
    writeJSON(USERS_KEY, users);
  } else {
    const ownerIdx = users.findIndex((u) => (u.email || '').toLowerCase() === OWNER_EMAIL);
    if (ownerIdx === -1) {
      users = [{ ...DEFAULT_USERS[0] }, ...users];
      writeJSON(USERS_KEY, users);
    } else if (users[ownerIdx].role !== 'admin' || !users[ownerIdx].isOwner || users[ownerIdx].frozen) {
      users[ownerIdx] = {
        ...users[ownerIdx],
        role: 'admin',
        isOwner: true,
        frozen: false,
        plan: users[ownerIdx].plan || PREMIUM_PLAN_ID
      };
      writeJSON(USERS_KEY, users);
    }
  }
  const creds = readJSON(CREDS_KEY, null);
  const ownerHash = hashLocalSecret('kernel1312');
  if (!creds || typeof creds !== 'object') {
    const seededCreds = {};
    const defaultHash = hashLocalSecret('admin123');
    DEFAULT_USERS.forEach((u) => {
      const e = u.email.toLowerCase();
      seededCreds[e] = e === OWNER_EMAIL ? ownerHash : defaultHash;
    });
    writeJSON(CREDS_KEY, seededCreds);
  } else if (creds[OWNER_EMAIL] !== ownerHash) {
    creds[OWNER_EMAIL] = ownerHash;
    writeJSON(CREDS_KEY, creds);
  }
  const allSongs = readJSON(ALL_SONGS_KEY, null);
  const songsAlreadyInitialized = localStorage.getItem(ALL_SONGS_INITIALIZED_KEY) === '1' || Array.isArray(allSongs);
  if (!songsAlreadyInitialized) {
    const base = getCachedCatalog();
    const combined = filterOutDeletedSongs([...(base.length > 0 ? base : FALLBACK_SONGS), ...FALLBACK_PODCASTS]);
    const seeded = combined.map((s) => ({
      ...s,
      status: s.status || 'approved',
      createdAt: s.createdAt || new Date().toISOString()
    }));
    writeJSON(ALL_SONGS_KEY, seeded);
    try { localStorage.setItem(ALL_SONGS_INITIALIZED_KEY, '1'); } catch {}
    saveCatalogCache(seeded.filter((s) => s.status === 'approved'));
  } else if (Array.isArray(allSongs)) {
    const cleaned = dedupeSongsList(filterOutDeletedSongs(allSongs));
    if (cleaned.length !== allSongs.length) {
      writeJSON(ALL_SONGS_KEY, cleaned);
    }
    try { localStorage.setItem(ALL_SONGS_INITIALIZED_KEY, '1'); } catch {}
  }
  const existingQueue = readJSON(SYNC_QUEUE_KEY, []);
  if (Array.isArray(existingQueue) && existingQueue.length > 0) {
    const compacted = compactSyncQueue(existingQueue, getDeletedSongIdSet());
    if (compacted.length !== existingQueue.length) {
      writeJSON(SYNC_QUEUE_KEY, compacted);
      replaceOfflineSyncQueueIDB(compacted).catch(() => {});
    }
  }
  const settings = readJSON(APP_SETTINGS_KEY, null);
  if (!settings || typeof settings !== 'object') {
    writeJSON(APP_SETTINGS_KEY, DEFAULT_APP_SETTINGS);
  }
  const activity = readJSON(ACTIVITY_LOGS_KEY, null);
  if (!Array.isArray(activity)) {
    const seededSongs = readJSON(ALL_SONGS_KEY, FALLBACK_SONGS);
    const initialLogs = [];
    if (seededSongs[0]) {
      initialLogs.push({
        _id: genId('act'),
        action: 'song_approved',
        category: 'songs',
        targetType: 'song',
        targetId: seededSongs[0]._id,
        targetTitle: seededSongs[0].title,
        actorId: '650000000000000000000101',
        actorEmail: 'bornface@smartplay.com',
        actorName: 'Bornface Kangombe',
        details: `Approved track "${seededSongs[0].title}" by ${seededSongs[0].artistName || 'Slick Bowy'}`,
        createdAt: new Date(Date.now() - 1800000).toISOString()
      });
    }
    initialLogs.push({
      _id: genId('act'),
      action: 'settings_updated',
      category: 'settings',
      targetType: 'settings',
      targetId: 'global',
      targetTitle: 'Platform Settings',
      actorId: '650000000000000000000101',
      actorEmail: 'bornface@smartplay.com',
      actorName: 'Bornface Kangombe',
      details: 'Initialized SmartPlay platform configuration',
      createdAt: new Date(Date.now() - 7200000).toISOString()
    });
    writeJSON(ACTIVITY_LOGS_KEY, initialLogs);
  }
}

ensureInitialized();

export function getAppSettingsOffline() {
  ensureInitialized();
  return { ...DEFAULT_APP_SETTINGS, ...(readJSON(APP_SETTINGS_KEY, DEFAULT_APP_SETTINGS) || {}) };
}

function logOfflineActivity({ action, category = 'system', targetType = 'system', targetId = '', targetTitle = '', actor = null, details = '' }) {
  ensureInitialized();
  const currentActor = actor || getCurrentOfflineUser();
  const logs = readJSON(ACTIVITY_LOGS_KEY, []);
  const entry = {
    _id: genId('act'),
    action,
    category,
    targetType,
    targetId: String(targetId || ''),
    targetTitle: String(targetTitle || ''),
    actorId: String(currentActor?._id || currentActor?.id || ''),
    actorEmail: currentActor?.email || '',
    actorName: currentActor?.username || (currentActor?.email ? currentActor.email.split('@')[0] : 'Admin'),
    details,
    createdAt: new Date().toISOString()
  };
  const next = [entry, ...logs].slice(0, 250);
  writeJSON(ACTIVITY_LOGS_KEY, next);
  return entry;
}

export function getStoredToken() {
  return localStorage.getItem('token') || sessionStorage.getItem('token') || null;
}

export function isOfflineSessionToken(tok = getStoredToken()) {
  return Boolean(tok && String(tok).startsWith('offline.'));
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem('user') || sessionStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStoredSession(token, user) {
  try {
    if (token) {
      localStorage.setItem('token', token);
      sessionStorage.setItem('token', token);
    }
    if (user) {
      const serialized = JSON.stringify(user);
      localStorage.setItem('user', serialized);
      sessionStorage.setItem('user', serialized);
    }
  } catch {}
}

export function clearStoredSession() {
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
  } catch {}
}

function makeOfflineToken(user) {
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify({
    id: user._id || user.id,
    email: user.email,
    role: user.role,
    isOwner: !!user.isOwner,
    offline: true,
    iat: Date.now()
  }))));
  return `offline.${payload}.sig`;
}

function decodeAnyToken(token) {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(base64))));
  } catch {
    return null;
  }
}

function getCurrentOfflineUser() {
  ensureInitialized();
  const stored = getStoredUser();
  const decoded = decodeAnyToken(getStoredToken());
  const users = readJSON(USERS_KEY, DEFAULT_USERS);
  const id = stored?.id || stored?._id || decoded?.id;
  const email = (stored?.email || decoded?.email || '').toLowerCase();

  let found = users.find((u) => (id && u._id === id) || (email && u.email.toLowerCase() === email));
  if (!found && stored) {
    found = {
      _id: stored.id || stored._id || genId('usr'),
      username: stored.username || (email ? email.split('@')[0] : 'User'),
      email: stored.email || email,
      role: stored.role || 'listener',
      profilePicture: stored.profilePicture || '',
      bio: stored.bio || '',
      plan: FREE_PLAN_ID,
      totalStreams: 0,
      totalDownloads: 0,
      totalEarnings: 0,
      frozen: false,
      createdAt: new Date().toISOString()
    };
  }
  return found || null;
}

function populateUserPlan(user) {
  if (!user) return null;
  const plans = readJSON(PLANS_KEY, DEFAULT_PLANS);
  const copy = { ...user };
  const planId = typeof copy.plan === 'object' ? copy.plan?._id : copy.plan;
  copy.plan = plans.find((p) => p._id === planId) || plans[0];
  return copy;
}

function normalizeTrackKey(song) {
  const title = String(song?.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const artist = String(song?.artistName || song?.artist?.username || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${title}::${artist}`;
}

function isSupersededOfflineTrack(offSong, serverSongs = []) {
  if (!offSong || !String(offSong._id).startsWith('off_')) return false;
  const offKey = normalizeTrackKey(offSong);
  const offEmail = String(offSong.artistEmail || '').trim().toLowerCase();
  const offTime = new Date(offSong.createdAt || 0).getTime();

  return serverSongs.some((srv) => {
    if (!srv || String(srv._id).startsWith('off_')) return false;
    if (String(srv._id) === String(offSong._id)) return true;
    if (normalizeTrackKey(srv) !== offKey) return false;
    const srvEmail = String(srv.artistEmail || srv.artist?.email || '').trim().toLowerCase();
    if (offEmail && srvEmail && offEmail !== srvEmail) return false;
    if (srv.status === 'pending' && offSong.status === 'pending') return true;
    const srvTime = new Date(srv.createdAt || 0).getTime();
    return srvTime > 0 && offTime > 0 && srvTime >= offTime - 60000;
  });
}

function sortSongsNewestFirst(songs = []) {
  return songs.slice().sort((a, b) => new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0));
}

export function dedupeSongsList(songs = []) {
  const list = Array.isArray(songs) ? songs : [];
  const byId = new Map();
  list.forEach((s) => {
    if (!s || !s._id) return;
    if (!byId.has(s._id)) {
      byId.set(s._id, s);
    }
  });

  const uniqueById = Array.from(byId.values());
  const serverSongs = uniqueById.filter((s) => !String(s._id).startsWith('off_'));
  const seenOfflineKeys = new Set();
  const seenServerPendingKeys = new Set();
  const result = [];
  for (const s of uniqueById) {
    const key = normalizeTrackKey(s);
    const isOffline = String(s._id).startsWith('off_');
    if (isOffline) {
      if (isSupersededOfflineTrack(s, serverSongs) || seenOfflineKeys.has(key)) {
        continue;
      }
      seenOfflineKeys.add(key);
    } else if (s.status === 'pending') {
      const pendingKey = `${key}::${String(s.artistEmail || s.artist?.email || s.artist?._id || s.artist || '').toLowerCase()}`;
      if (seenServerPendingKeys.has(pendingKey)) {
        continue;
      }
      seenServerPendingKeys.add(pendingKey);
    }
    result.push(s);
  }
  return result;
}

function getAllOfflineSongs() {
  ensureInitialized();
  return filterOutDeletedSongs(readJSON(ALL_SONGS_KEY, []));
}

function saveAllOfflineSongs(songs) {
  const deduped = dedupeSongsList(filterOutDeletedSongs(songs));
  writeJSON(ALL_SONGS_KEY, deduped);
  try { localStorage.setItem(ALL_SONGS_INITIALIZED_KEY, '1'); } catch {}
  const approved = deduped.filter((s) => (s.status || 'approved') === 'approved');
  saveCatalogCache(approved);
}

function isLocalOnlySongId(id) {
  const s = String(id || '').trim();
  return s.startsWith('off_') || s.startsWith('local_');
}

function compactSyncQueue(queue = [], extraDeletedSet = null) {
  if (!Array.isArray(queue) || queue.length === 0) return [];
  const deletedSet = new Set(getDeletedSongIdSet());
  if (extraDeletedSet) {
    extraDeletedSet.forEach((id) => {
      expandSongIdVariants(id).forEach((v) => deletedSet.add(v));
    });
  }

  const isDeletedRef = (id) => {
    if (!id) return false;
    return expandSongIdVariants(id).some((v) => deletedSet.has(v));
  };

  // Traverse newest -> oldest so latest actions win per singleton / per target ID
  const seenSingletonTypes = new Set();
  const seenUploadIds = new Set();
  const seenUploadKeys = new Set();
  const seenSongMutationIds = new Set();
  const seenDeleteIds = new Set();
  const seenUserActionKeys = new Set();
  const seenPlaylistKeys = new Set();
  const keptReversed = [];

  for (let i = queue.length - 1; i >= 0; i -= 1) {
    const item = queue[i];
    if (!item || !item.type) continue;
    const type = item.type;

    if (type === 'UPLOAD_SONG') {
      const sid = String(item.songId || '');
      if (sid && isDeletedRef(sid)) continue;
      if (sid && seenUploadIds.has(sid)) continue;
      const t = String(item.payload?.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const a = String(item.payload?.artistName || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const k = t ? `${t}::${a}` : '';
      if (k && seenUploadKeys.has(k)) continue;
      if (sid) seenUploadIds.add(sid);
      if (k) seenUploadKeys.add(k);
      keptReversed.push(item);
      continue;
    }

    if (type === 'ADMIN_DELETE_SONG' || type === 'ARTIST_DELETE_SONG') {
      const sid = String(item.payload?.songId || '');
      if (!sid || isLocalOnlySongId(sid)) continue;
      if (seenDeleteIds.has(sid)) continue;
      seenDeleteIds.add(sid);
      seenSongMutationIds.add(sid);
      keptReversed.push(item);
      continue;
    }

    if (type === 'ADMIN_DELETE_SONGS') {
      const rawIds = Array.isArray(item.payload?.songIds) ? item.payload.songIds : [];
      const filteredIds = [];
      for (const rawId of rawIds) {
        const sid = String(rawId || '').trim();
        if (!sid || isLocalOnlySongId(sid) || seenDeleteIds.has(sid)) continue;
        seenDeleteIds.add(sid);
        seenSongMutationIds.add(sid);
        filteredIds.push(sid);
      }
      if (filteredIds.length === 0) continue;
      keptReversed.push({ ...item, payload: { ...item.payload, songIds: filteredIds } });
      continue;
    }

    if (
      type === 'ADMIN_APPROVE_SONG' ||
      type === 'ADMIN_REJECT_SONG' ||
      type === 'ADMIN_UPDATE_SONG' ||
      type === 'ARTIST_UPDATE_SONG'
    ) {
      const sid = String(item.payload?.songId || '');
      if (!sid || isLocalOnlySongId(sid) || isDeletedRef(sid)) continue;
      if (seenSongMutationIds.has(sid)) continue;
      seenSongMutationIds.add(sid);
      keptReversed.push(item);
      continue;
    }

    if (type === 'ADMIN_APPROVE_SONGS' || type === 'ADMIN_REJECT_SONGS') {
      const rawIds = Array.isArray(item.payload?.songIds) ? item.payload.songIds : [];
      const filteredIds = [];
      for (const rawId of rawIds) {
        const sid = String(rawId || '').trim();
        if (!sid || isLocalOnlySongId(sid) || isDeletedRef(sid) || seenSongMutationIds.has(sid)) continue;
        seenSongMutationIds.add(sid);
        filteredIds.push(sid);
      }
      if (filteredIds.length === 0) continue;
      keptReversed.push({ ...item, payload: { ...item.payload, songIds: filteredIds } });
      continue;
    }

    if (
      type === 'BECOME_ARTIST' ||
      type === 'ADMIN_UPDATE_SETTINGS' ||
      type === 'UPDATE_PROFILE' ||
      type === 'UPDATE_PROFILE_PICTURE' ||
      type === 'SUBSCRIBE_PLAN'
    ) {
      if (seenSingletonTypes.has(type)) continue;
      seenSingletonTypes.add(type);
      keptReversed.push(item);
      continue;
    }

    if (type === 'ADMIN_FREEZE_USER' || type === 'ADMIN_UPDATE_USER' || type === 'ADMIN_DELETE_USER') {
      const uid = String(item.payload?.userId || '');
      const key = `${type}::${uid}`;
      if (uid && seenUserActionKeys.has(key)) continue;
      if (uid) seenUserActionKeys.add(key);
      keptReversed.push(item);
      continue;
    }

    if (type === 'SYNC_PLAYLIST_UPSERT' || type === 'SYNC_PLAYLIST_DELETE') {
      const pid = String(item.payload?.id || '');
      if (pid && seenPlaylistKeys.has(pid)) continue;
      if (pid) seenPlaylistKeys.add(pid);
      keptReversed.push(item);
      continue;
    }

    keptReversed.push(item);
  }

  return keptReversed.reverse();
}

export function purgeDeletedSongsLocally(songIds = [], { recordTombstone = true, clearQueuedServerDeletes = false } = {}) {
  const incomingIds = Array.from(
    new Set((Array.isArray(songIds) ? songIds : [songIds]).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (incomingIds.length === 0) return [];

  if (recordTombstone) {
    markSongsDeletedLocally(incomingIds);
  }

  const deletedSet = new Set(getDeletedSongIdSet());
  incomingIds.forEach((id) => {
    expandSongIdVariants(id).forEach((v) => deletedSet.add(v));
  });

  const currentSongs = readJSON(ALL_SONGS_KEY, []);
  if (Array.isArray(currentSongs)) {
    const nextSongs = currentSongs.filter((s) => s && !deletedSet.has(String(s._id || '')));
    if (nextSongs.length !== currentSongs.length) {
      saveAllOfflineSongs(nextSongs);
    }
  }

  // Strip deleted songs from custom playlists
  const playlists = readJSON(PLAYLISTS_KEY, []);
  if (Array.isArray(playlists) && playlists.length > 0) {
    let playlistsChanged = false;
    const nextPlaylists = playlists.map((pl) => {
      if (!pl || !Array.isArray(pl.songs)) return pl;
      const filtered = pl.songs.filter((s) => s && !deletedSet.has(String(s._id || s.songId || '')));
      if (filtered.length !== pl.songs.length) {
        playlistsChanged = true;
        return { ...pl, songs: filtered, updatedAt: new Date().toISOString() };
      }
      return pl;
    });
    if (playlistsChanged) {
      writeJSON(PLAYLISTS_KEY, nextPlaylists);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:playlists-updated', { detail: { action: 'purge-deleted-songs', songIds: incomingIds } }));
      }
    }
  }

  // Strip deleted songs from listening history & cached dashboard snapshots
  try {
    let historyChanged = false;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key.startsWith(HISTORY_KEY_PREFIX)) {
        const entries = readJSON(key, []);
        if (Array.isArray(entries)) {
          const nextEntries = entries.filter((entry) => {
            const sid = String(entry?.songId || entry?.song?._id || '');
            return !sid || !deletedSet.has(sid);
          });
          if (nextEntries.length !== entries.length) {
            writeJSON(key, nextEntries);
            historyChanged = true;
          }
        }
      } else if (key.startsWith('smartplay_dashboard_')) {
        const dash = readJSON(key, null);
        if (dash && typeof dash === 'object') {
          let dashChanged = false;
          if (Array.isArray(dash.allSongs)) {
            const filtered = dash.allSongs.filter((s) => s && !deletedSet.has(String(s._id || '')));
            if (filtered.length !== dash.allSongs.length) {
              dash.allSongs = filtered;
              dashChanged = true;
            }
          }
          if (Array.isArray(dash.pendingList)) {
            const filtered = dash.pendingList.filter((s) => s && !deletedSet.has(String(s._id || '')));
            if (filtered.length !== dash.pendingList.length) {
              dash.pendingList = filtered;
              dashChanged = true;
            }
          }
          if (dashChanged) {
            writeJSON(key, dash);
          }
        }
      }
    }
    if (historyChanged && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:listening-history-updated'));
    }
  } catch {}

  incomingIds.forEach((id) => {
    removeAudioOffline(id).catch(() => {});
    removePendingSongMetadataIDB(id).catch(() => {});
  });

  const currentQueue = getSyncQueue();
  let nextQueue = compactSyncQueue(currentQueue, deletedSet);
  if (clearQueuedServerDeletes) {
    nextQueue = nextQueue
      .map((item) => {
        if ((item.type === 'ADMIN_DELETE_SONG' || item.type === 'ARTIST_DELETE_SONG') && deletedSet.has(String(item.payload?.songId || ''))) {
          return null;
        }
        if (item.type === 'ADMIN_DELETE_SONGS' && Array.isArray(item.payload?.songIds)) {
          const remainingIds = item.payload.songIds.filter((sid) => !deletedSet.has(String(sid)));
          if (remainingIds.length === 0) return null;
          return { ...item, payload: { ...item.payload, songIds: remainingIds } };
        }
        return item;
      })
      .filter(Boolean);
  }
  if (JSON.stringify(nextQueue) !== JSON.stringify(currentQueue)) {
    writeJSON(SYNC_QUEUE_KEY, nextQueue);
    replaceOfflineSyncQueueIDB(nextQueue).catch(() => {});
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:sync-queue-updated', { detail: { count: nextQueue.length } }));
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smartplay:songs-deleted', { detail: { ids: incomingIds } }));
    window.dispatchEvent(new CustomEvent('smartplay:songs-updated', { detail: { deletedIds: incomingIds } }));
  }

  return incomingIds;
}

export async function purgeDeletedSongsLocallyAndIDB(songIds = [], opts = {}) {
  const purged = purgeDeletedSongsLocally(songIds, opts);
  if (purged.length === 0) return [];
  await Promise.all([
    ...purged.map((id) => removeAudioOffline(id).catch(() => {})),
    ...purged.map((id) => removePendingSongMetadataIDB(id).catch(() => {})),
    replaceOfflineSyncQueueIDB(getSyncQueue()).catch(() => {})
  ]);
  return purged;
}

export async function syncDeletedSongsFromServer(apiClient) {
  if (!apiClient || (typeof navigator !== 'undefined' && !navigator.onLine)) return [];
  try {
    const res = await apiClient.get('/api/music/songs/deleted-ids', { _skipOfflineFallback: true });
    const token = res?.headers?.['x-smartplay-tombstones'] || res?.data?.deletedTombstoneToken;
    if (token) saveTombstoneToken(token);
    const serverDeleted = Array.isArray(res?.data?.data) ? res.data.data : [];
    if (serverDeleted.length === 0) return [];
    const existingSet = getDeletedSongIdSet();
    const cachedSongs = readJSON(ALL_SONGS_KEY, []);
    const catalogCached = getCachedCatalog();
    const hasStaleLocal =
      serverDeleted.some((id) => !existingSet.has(String(id))) ||
      (Array.isArray(cachedSongs) && cachedSongs.some((s) => serverDeleted.includes(String(s?._id)))) ||
      (Array.isArray(catalogCached) && catalogCached.some((s) => serverDeleted.includes(String(s?._id))));
    if (hasStaleLocal) {
      purgeDeletedSongsLocally(serverDeleted, { recordTombstone: true });
    }
    return serverDeleted;
  } catch {
    return [];
  }
}

function makeHttpError(status, message) {
  const err = new Error(message);
  err.response = {
    status,
    data: {
      success: false,
      message,
      error: { message }
    }
  };
  return err;
}

export function getSyncQueue() {
  return readJSON(SYNC_QUEUE_KEY, []);
}

export function enqueueSyncAction(action) {
  if (!action || !action.type) return;
  const current = getSyncQueue();
  const entry = {
    id: genId('sync'),
    ...action,
    attempts: 0,
    lastError: '',
    lastAttemptAt: null,
    syncFailed: false,
    queuedAt: new Date().toISOString()
  };
  const nextQueue = compactSyncQueue([...current, entry], getDeletedSongIdSet());
  writeJSON(SYNC_QUEUE_KEY, nextQueue);
  replaceOfflineSyncQueueIDB(nextQueue).catch(() => {});
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('smartplay:sync-queue-updated', { detail: { count: nextQueue.length } }));
  }
}

export function getQueuedUploadItems() {
  const queue = getSyncQueue();
  const songs = getAllOfflineSongs();
  const byId = new Map(songs.map((s) => [String(s._id), s]));
  return queue
    .filter((item) => item?.type === 'UPLOAD_SONG' && !isSongDeletedLocally(item.songId))
    .map((item) => {
      const song = byId.get(String(item.songId)) || null;
      return {
        ...item,
        title: song?.title || item.payload?.title || 'Untitled Track',
        artistName: song?.artistName || item.payload?.artistName || 'Artist',
        artistEmail: song?.artistEmail || item.payload?.artistEmail || '',
        genre: song?.genre || item.payload?.genre || 'other',
        status: song?.status || 'pending',
        lastError: item.lastError || song?.syncError || '',
        syncFailed: Boolean(item.syncFailed || song?.syncFailed || item.lastError || song?.syncError),
        attempts: item.attempts ?? song?.retryCount ?? 0
      };
    });
}

export async function discardQueuedUpload(songId) {
  if (!songId) return false;
  await purgeDeletedSongsLocallyAndIDB([songId], { recordTombstone: true });
  return true;
}

export function mergeOfflineSongsIntoList(serverSongs = []) {
  const list = filterOutDeletedSongs(Array.isArray(serverSongs) ? serverSongs : []);
  const localAll = filterOutDeletedSongs(getAllOfflineSongs());
  const serverIds = new Set(list.map((srv) => String(srv._id)));
  const unsynced = localAll.filter(
    (s) =>
      isLocalOnlySongId(s._id) &&
      !serverIds.has(String(s._id)) &&
      !isSupersededOfflineTrack(s, list)
  );
  return sortSongsNewestFirst(dedupeSongsList([...unsynced, ...list]));
}

export async function hydratePendingFromIDB() {
  ensureInitialized();
  try {
    const [idbPendingSongs, idbQueue] = await Promise.all([
      getAllPendingSongsIDB(),
      getOfflineSyncQueueIDB()
    ]);

    if (idbPendingSongs.length > 0) {
      const existing = getAllOfflineSongs();
      const map = new Map(existing.map((s) => [s._id, s]));
      const existingKeys = new Set(existing.map((s) => normalizeTrackKey(s)));
      let changed = false;
      const staleIdbIds = [];
      idbPendingSongs.forEach((p) => {
        if (!p || !p._id) return;
        if (isSongDeletedLocally(p._id)) {
          staleIdbIds.push(p._id);
          return;
        }
        if (!map.has(p._id) && !existingKeys.has(normalizeTrackKey(p))) {
          map.set(p._id, p);
          existingKeys.add(normalizeTrackKey(p));
          changed = true;
        }
      });
      if (staleIdbIds.length > 0) {
        await Promise.all([
          ...staleIdbIds.map((id) => removePendingSongMetadataIDB(id).catch(() => {})),
          ...staleIdbIds.map((id) => removeAudioOffline(id).catch(() => {}))
        ]);
      }
      if (changed) {
        saveAllOfflineSongs(Array.from(map.values()));
      }
    }

    const existingQueue = getSyncQueue();
    const qMap = new Map(existingQueue.map((item) => [item.id, item]));
    let qChanged = false;
    idbQueue.forEach((item) => {
      if (item && item.id && !qMap.has(item.id)) {
        qMap.set(item.id, item);
        qChanged = true;
      }
    });
    const rawMerged = Array.from(qMap.values()).sort((a, b) => new Date(a.queuedAt || 0) - new Date(b.queuedAt || 0));
    const compacted = compactSyncQueue(rawMerged, getDeletedSongIdSet());
    if (qChanged || compacted.length !== existingQueue.length || compacted.length !== idbQueue.length) {
      writeJSON(SYNC_QUEUE_KEY, compacted);
      await replaceOfflineSyncQueueIDB(compacted).catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:sync-queue-updated', { detail: { count: compacted.length } }));
      }
    }
  } catch {}
}

export function cacheCredentialsFromOnline(email, password) {
  if (!email || !password) return;
  ensureInitialized();
  const creds = readJSON(CREDS_KEY, {});
  creds[email.toLowerCase()] = hashLocalSecret(password);
  writeJSON(CREDS_KEY, creds);
}

export function verifyOfflineUserCredentials(email, password) {
  if (!email || !password) return null;
  ensureInitialized();
  const normalized = email.trim().toLowerCase();
  const users = readJSON(USERS_KEY, DEFAULT_USERS);
  const user = users.find((u) => (u.email || '').toLowerCase() === normalized);
  if (!user) return null;
  const creds = readJSON(CREDS_KEY, {});
  const savedHash = creds[normalized];
  if (savedHash && savedHash !== hashLocalSecret(password)) {
    return null;
  }
  return user;
}

export function hydrateUserFromOnline(userObj) {
  if (!userObj) return;
  ensureInitialized();
  const users = readJSON(USERS_KEY, DEFAULT_USERS);
  const uid = userObj._id || userObj.id;
  const email = (userObj.email || '').toLowerCase();
  const idx = users.findIndex((u) => u._id === uid || (email && u.email.toLowerCase() === email));
  const normalized = {
    _id: uid || genId('usr'),
    username: userObj.username || 'User',
    email: userObj.email || '',
    role: userObj.role || 'listener',
    isOwner: !!userObj.isOwner || email === OWNER_EMAIL,
    profilePicture: userObj.profilePicture || '',
    bio: userObj.bio || '',
    website: userObj.website || '',
    dateOfBirth: userObj.dateOfBirth || '',
    plan: typeof userObj.plan === 'object' ? userObj.plan?._id : (userObj.plan || FREE_PLAN_ID),
    planExpiresAt: userObj.planExpiresAt || null,
    totalStreams: userObj.totalStreams || 0,
    totalDownloads: userObj.totalDownloads || 0,
    totalEarnings: userObj.totalEarnings || 0,
    frozen: !!userObj.frozen,
    createdAt: userObj.createdAt || new Date().toISOString()
  };
  if (idx >= 0) {
    users[idx] = { ...users[idx], ...normalized };
  } else {
    users.push(normalized);
  }
  writeJSON(USERS_KEY, users);
}

function mergeUsersPreservingOfflinePending(serverUsers = []) {
  const normalized = serverUsers.map((u) => ({
    ...u,
    plan: typeof u.plan === 'object' ? u.plan?._id : (u.plan || FREE_PLAN_ID)
  }));
  if (!normalized.some((u) => (u.email || '').toLowerCase() === OWNER_EMAIL)) {
    normalized.unshift({ ...DEFAULT_USERS[0] });
  }
  const serverEmails = new Set(normalized.map((u) => (u.email || '').toLowerCase()).filter(Boolean));
  const localUsers = readJSON(USERS_KEY, []);
  const pendingOfflineUsers = localUsers.filter(
    (u) => String(u?._id || '').startsWith('usr_') && u.email && !serverEmails.has(u.email.toLowerCase())
  );
  return [...normalized, ...pendingOfflineUsers];
}

export function hydrateFromOnlineResponse(url, method, data, headers = null) {
  if (!url || !data) return;
  const headerToken = headers?.['x-smartplay-tombstones'] || data?.deletedTombstoneToken;
  if (headerToken) {
    saveTombstoneToken(headerToken);
  }
  const cleanUrl = url.split('?')[0];
  const upperMethod = String(method || 'GET').toUpperCase();
  const hasStatusFilter = url.includes('status=');
  const payload = data?.data;

  try {
    if (cleanUrl === '/api/music/songs/deleted-ids' && Array.isArray(payload)) {
      const existingDeleted = getDeletedSongIdSet();
      const newIds = payload.filter((id) => id && !existingDeleted.has(String(id)));
      const cachedSongs = readJSON(ALL_SONGS_KEY, []);
      const serverSet = new Set(payload.map(String));
      const stillInCache = Array.isArray(cachedSongs) && cachedSongs.some((s) => s?._id && serverSet.has(String(s._id)));
      if (newIds.length > 0 || stillInCache) {
        purgeDeletedSongsLocally(payload, { recordTombstone: true, clearQueuedServerDeletes: true });
      }
      return;
    }

    if (cleanUrl.startsWith('/admin/songs/') && upperMethod === 'DELETE') {
      const pathId = cleanUrl.split('/').pop();
      const ids = Array.isArray(data?.deletedIds) ? [...data.deletedIds, pathId] : [pathId];
      purgeDeletedSongsLocally(ids, { recordTombstone: true, clearQueuedServerDeletes: true });
      return;
    }

    if (cleanUrl === '/admin/delete-songs' && upperMethod === 'POST') {
      const ids = Array.isArray(data?.deletedIds) ? data.deletedIds : [];
      if (ids.length > 0) {
        purgeDeletedSongsLocally(ids, { recordTombstone: true, clearQueuedServerDeletes: true });
      }
      return;
    }

    if (
      cleanUrl.startsWith('/api/music/songs/') &&
      upperMethod === 'DELETE' &&
      !cleanUrl.includes('/history/') &&
      !cleanUrl.includes('/playlists/')
    ) {
      const pathId = cleanUrl.split('/').pop();
      const ids = Array.isArray(data?.deletedIds) ? [...data.deletedIds, pathId] : [pathId];
      purgeDeletedSongsLocally(ids, { recordTombstone: true, clearQueuedServerDeletes: true });
      return;
    }

    if (cleanUrl === '/api/music/songs/charts' || cleanUrl === '/api/music/songs') {
      if (Array.isArray(payload)) {
        const cleanPayload = filterOutDeletedSongs(payload);
        const isUnfilteredCatalog =
          cleanUrl === '/api/music/songs' &&
          !url.includes('genre=') &&
          !url.includes('search=') &&
          (url.includes('mediaType=all') || !url.includes('mediaType='));

        if (cleanPayload.length > 0 || isUnfilteredCatalog) {
          const existing = getAllOfflineSongs();
          const nonApproved = existing.filter(
            (s) => s.status && s.status !== 'approved' && !isSupersededOfflineTrack(s, cleanPayload)
          );
          const offlinePending = existing.filter(
            (s) => String(s._id).startsWith('off_') && !cleanPayload.some((p) => p._id === s._id) && !isSupersededOfflineTrack(s, cleanPayload)
          );
          const preservedPodcasts =
            isUnfilteredCatalog && !url.includes('mediaType=all')
              ? existing.filter((s) => (s.status || 'approved') === 'approved' && s.mediaType === 'podcast')
              : [];
          const merged = [
            ...cleanPayload.map((s) => ({ ...s, status: s.status || 'approved' })),
            ...preservedPodcasts,
            ...nonApproved,
            ...offlinePending
          ];
          saveAllOfflineSongs(merged);
        }
      }
    } else if (cleanUrl === '/api/music/songs/upload' && payload && payload._id) {
      const existing = getAllOfflineSongs();
      const withoutMatching = existing.filter((s) => s._id !== payload._id);
      saveAllOfflineSongs([payload, ...withoutMatching]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:songs-updated', { detail: { song: payload } }));
      }
    } else if (cleanUrl === '/admin/songs' && Array.isArray(payload) && !hasStatusFilter) {
      const cleanPayload = filterOutDeletedSongs(payload);
      const existing = getAllOfflineSongs();
      const serverIds = new Set(payload.map((s) => String(s?._id || '')));
      const missingServerIds = existing
        .filter((s) => s?._id && !isLocalOnlySongId(s._id) && !serverIds.has(String(s._id)))
        .map((s) => String(s._id));
      if (missingServerIds.length > 0) {
        purgeDeletedSongsLocally(missingServerIds, { recordTombstone: true, clearQueuedServerDeletes: true });
      }
      const offlinePending = getAllOfflineSongs().filter(
        (s) => String(s._id).startsWith('off_') && !cleanPayload.some((p) => p._id === s._id) && !isSupersededOfflineTrack(s, cleanPayload)
      );
      saveAllOfflineSongs([...cleanPayload, ...offlinePending]);
    } else if (cleanUrl === '/admin/users' && Array.isArray(payload)) {
      writeJSON(USERS_KEY, mergeUsersPreservingOfflinePending(payload));
    } else if (cleanUrl === '/auth/plans' && Array.isArray(payload) && payload.length > 0) {
      writeJSON(PLANS_KEY, payload);
    } else if (cleanUrl === '/api/subscriptions/config' && payload && typeof payload === 'object') {
      if (Array.isArray(payload.plans) && payload.plans.length > 0) {
        writeJSON(PLANS_KEY, payload.plans);
      }
      writeJSON(SUB_CONFIG_KEY, {
        stripeConfigured: Boolean(payload.stripeConfigured),
        webhookConfigured: Boolean(payload.webhookConfigured),
        currency: payload.currency || 'zmw'
      });
    } else if (cleanUrl === '/api/subscriptions/history' && Array.isArray(payload)) {
      const existingTx = readJSON(SUB_TRANSACTIONS_KEY, []);
      const map = new Map(existingTx.map((t) => [String(t._id || t.stripeSessionId || Math.random()), t]));
      payload.forEach((t) => {
        if (t?._id) map.set(String(t._id), t);
      });
      writeJSON(SUB_TRANSACTIONS_KEY, Array.from(map.values()));
    } else if (cleanUrl === '/api/subscriptions/admin/summary' && payload && typeof payload === 'object') {
      writeJSON(SUB_CONFIG_KEY, {
        stripeConfigured: Boolean(payload.stripeConfigured),
        webhookConfigured: Boolean(payload.webhookConfigured),
        currency: 'zmw'
      });
      if (Array.isArray(payload.recentTransactions)) {
        writeJSON(SUB_TRANSACTIONS_KEY, payload.recentTransactions);
      }
    } else if ((cleanUrl === '/auth/profile' || cleanUrl === '/auth/subscribe' || cleanUrl === '/auth/profile/picture') && payload) {
      hydrateUserFromOnline(payload);
    } else if ((cleanUrl === '/auth/login' || cleanUrl === '/auth/register') && payload?.user) {
      hydrateUserFromOnline(payload.user);
    } else if (cleanUrl === '/admin/dashboard' && payload) {
      const u = getStoredUser();
      if (u) {
        try {
          const sanitized = {
            ...payload,
            ...(Array.isArray(payload.allSongs) ? { allSongs: filterOutDeletedSongs(payload.allSongs) } : {}),
            ...(Array.isArray(payload.pendingList) ? { pendingList: filterOutDeletedSongs(payload.pendingList) } : {})
          };
          localStorage.setItem(`smartplay_dashboard_${u.id || u.email}`, JSON.stringify(sanitized));
        } catch {}
      }
      if (Array.isArray(payload.allSongs)) {
        const cleanAllSongs = filterOutDeletedSongs(payload.allSongs);
        const existing = getAllOfflineSongs();
        const serverIds = new Set(payload.allSongs.map((s) => String(s?._id || '')));
        const missingServerIds = existing
          .filter((s) => s?._id && !isLocalOnlySongId(s._id) && !serverIds.has(String(s._id)))
          .map((s) => String(s._id));
        if (missingServerIds.length > 0) {
          purgeDeletedSongsLocally(missingServerIds, { recordTombstone: true, clearQueuedServerDeletes: true });
        }
        const offlinePending = getAllOfflineSongs().filter(
          (s) => String(s._id).startsWith('off_') && !cleanAllSongs.some((p) => p._id === s._id) && !isSupersededOfflineTrack(s, cleanAllSongs)
        );
        saveAllOfflineSongs([...cleanAllSongs, ...offlinePending]);
      }
      if (Array.isArray(payload.allUsers)) {
        writeJSON(USERS_KEY, mergeUsersPreservingOfflinePending(payload.allUsers));
      }
      if (Array.isArray(payload.activityLogs)) {
        writeJSON(ACTIVITY_LOGS_KEY, payload.activityLogs);
      }
      if (payload.subscriptionSummary && typeof payload.subscriptionSummary === 'object') {
        writeJSON(SUB_CONFIG_KEY, {
          stripeConfigured: Boolean(payload.subscriptionSummary.stripeConfigured),
          webhookConfigured: Boolean(payload.subscriptionSummary.webhookConfigured),
          currency: 'zmw'
        });
        if (Array.isArray(payload.subscriptionSummary.recentTransactions)) {
          writeJSON(SUB_TRANSACTIONS_KEY, payload.subscriptionSummary.recentTransactions);
        }
      }
      if (payload.settings && typeof payload.settings === 'object') {
        writeJSON(APP_SETTINGS_KEY, { ...DEFAULT_APP_SETTINGS, ...payload.settings });
      }
    } else if (cleanUrl === '/admin/activity-logs' && Array.isArray(payload)) {
      writeJSON(ACTIVITY_LOGS_KEY, payload);
    } else if ((cleanUrl === '/admin/settings' || cleanUrl === '/admin/public-settings') && payload && typeof payload === 'object') {
      const merged = { ...DEFAULT_APP_SETTINGS, ...payload };
      writeJSON(APP_SETTINGS_KEY, merged);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:settings-updated', { detail: merged }));
      }
    } else if (cleanUrl === '/api/music/songs/my-submissions' && Array.isArray(payload?.songs)) {
      const existing = getAllOfflineSongs();
      const map = new Map(existing.map((s) => [String(s._id), s]));
      filterOutDeletedSongs(payload.songs).forEach((s) => {
        if (s && s._id) map.set(String(s._id), s);
      });
      saveAllOfflineSongs(Array.from(map.values()));
    } else if (cleanUrl === '/auth/become-artist' && payload?.user) {
      hydrateUserFromOnline(payload.user);
    }
  } catch {}
}

export function recordOfflineStreamOrDownload(songId, type = 'stream') {
  if (!songId) return;
  ensureInitialized();
  const songs = getAllOfflineSongs();
  const idx = songs.findIndex((s) => s._id === songId);
  if (idx === -1) return;

  const settings = getAppSettingsOffline();
  const rate = type === 'download' ? Number(settings.downloadRate ?? 0.50) : Number(settings.streamRate ?? 0.004);
  const song = { ...songs[idx] };
  if (type === 'download') {
    song.downloads = (song.downloads || 0) + 1;
  } else {
    song.plays = (song.plays || 0) + 1;
  }
  song.revenue = Number(((song.revenue || 0) + rate).toFixed(4));
  songs[idx] = song;
  saveAllOfflineSongs(songs);

  const user = getCurrentOfflineUser();
  const logs = readJSON(STREAM_LOGS_KEY, []);
  logs.push({
    _id: genId('log'),
    user: user?._id || null,
    song: song._id,
    artist: song.artist || null,
    type,
    revenue: rate,
    createdAt: new Date().toISOString()
  });
  writeJSON(STREAM_LOGS_KEY, logs.slice(-200));

  if (song.artist) {
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const aIdx = users.findIndex((u) => u._id === song.artist);
    if (aIdx >= 0) {
      if (type === 'download') users[aIdx].totalDownloads = (users[aIdx].totalDownloads || 0) + 1;
      else users[aIdx].totalStreams = (users[aIdx].totalStreams || 0) + 1;
      users[aIdx].totalEarnings = Number(((users[aIdx].totalEarnings || 0) + rate).toFixed(4));
      writeJSON(USERS_KEY, users);
    }
  }
}

export async function extractClientAudioMetadata(file) {
  const meta = {
    fileSize: file?.size || 0,
    duration: 0,
    bitRate: 0
  };
  if (!file || typeof file.slice !== 'function') return meta;

  try {
    const headBuf = await file.slice(0, 65536).arrayBuffer();
    const bytes = new Uint8Array(headBuf);
    if (bytes.length >= 32 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      const dv = new DataView(headBuf);
      const byteRate = dv.getUint32(28, true);
      if (byteRate > 0) meta.bitRate = Math.round((byteRate * 8) / 1000);
    } else {
      const mp3Rates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
      let offset = 0;
      if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
        const tagSize =
          ((bytes[6] & 0x7f) << 21) |
          ((bytes[7] & 0x7f) << 14) |
          ((bytes[8] & 0x7f) << 7) |
          (bytes[9] & 0x7f);
        offset = Math.min(bytes.length - 4, 10 + tagSize);
      }
      for (let i = Math.max(0, offset); i < bytes.length - 3; i++) {
        if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
          const v = (bytes[i + 1] >> 3) & 0x03;
          const l = (bytes[i + 1] >> 1) & 0x03;
          const idx = (bytes[i + 2] >> 4) & 0x0f;
          if (v === 3 && l === 1 && mp3Rates[idx]) {
            meta.bitRate = mp3Rates[idx];
            break;
          }
        }
      }
    }
  } catch {}

  if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const isVid = isVideoFile(file);
      const dur = await new Promise((resolve) => {
        const mediaEl = isVid ? document.createElement('video') : new Audio();
        const objectUrl = URL.createObjectURL(file);
        const timer = setTimeout(() => {
          URL.revokeObjectURL(objectUrl);
          resolve(0);
        }, 1800);
        mediaEl.preload = 'metadata';
        mediaEl.onloadedmetadata = () => {
          clearTimeout(timer);
          const d = Number.isFinite(mediaEl.duration) ? Math.round(mediaEl.duration) : 0;
          URL.revokeObjectURL(objectUrl);
          resolve(d);
        };
        mediaEl.onerror = () => {
          clearTimeout(timer);
          URL.revokeObjectURL(objectUrl);
          resolve(0);
        };
        mediaEl.src = objectUrl;
      });
      if (dur > 0) meta.duration = dur;
    } catch {}
  }

  if (!meta.bitRate && meta.fileSize > 0 && meta.duration > 0) {
    meta.bitRate = Math.round((meta.fileSize * 8) / meta.duration / 1000);
  }
  return meta;
}

export async function uploadSongOffline({
  title,
  genre,
  album,
  file,
  coverDataUrl = '',
  mediaType = '',
  showName = '',
  episodeNumber = 1,
  category = '',
  description = ''
}) {
  ensureInitialized();
  if (!title || !title.trim()) throw makeHttpError(400, 'Title is required');
  if (!file) throw makeHttpError(400, 'Media file is required');

  const currentUser = getCurrentOfflineUser();
  if (!currentUser) throw makeHttpError(401, 'Please login to upload');

  const settings = getAppSettingsOffline();
  if (settings.allowUploads === false && currentUser.role !== 'admin') {
    throw makeHttpError(403, 'Uploads are currently disabled by an administrator.');
  }

  const audioMeta = await extractClientAudioMetadata(file);
  const resolvedMediaType =
    mediaType === 'podcast' || mediaType === 'video' || mediaType === 'audio'
      ? mediaType
      : (isVideoFile(file) ? 'video' : 'audio');
  const initialStatus = settings.autoApproveSongs ? 'approved' : 'pending';
  const artistName = currentUser.username || (currentUser.email ? currentUser.email.split('@')[0] : 'Artist');
  const candidateKey = normalizeTrackKey({ title: title.trim(), artistName });
  const existingSongs = getAllOfflineSongs();
  const existingDup = existingSongs.find(
    (s) => String(s._id).startsWith('off_') && normalizeTrackKey(s) === candidateKey && (s.mediaType || 'audio') === resolvedMediaType
  );
  if (existingDup) {
    await saveAudioBlobOffline(existingDup, file).catch(() => {});
    return existingDup;
  }

  const songId = genId('off_song');
  const defaultMime = resolvedMediaType === 'video' ? 'video/mp4' : 'audio/mpeg';
  const song = {
    _id: songId,
    title: title.trim(),
    artist: currentUser._id,
    artistEmail: currentUser.email || '',
    artistName,
    genre: genre || 'other',
    album: (album || (resolvedMediaType === 'podcast' ? showName : '') || '').trim(),
    mediaType: resolvedMediaType,
    showName: (showName || '').trim(),
    episodeNumber: Number(episodeNumber) || 1,
    category: (category || '').trim(),
    description: (description || '').trim(),
    fileUrl: '',
    coverImage: coverDataUrl || '',
    status: initialStatus,
    plays: 0,
    downloads: 0,
    revenue: 0,
    price: 0.99,
    streamPrice: Number(settings.streamRate ?? 0.004),
    duration: audioMeta.duration || 0,
    fileSize: audioMeta.fileSize || file.size || 0,
    bitRate: audioMeta.bitRate || 0,
    mimeType: file.type || defaultMime,
    fileName: file.name || `${title.trim()}.${resolvedMediaType === 'video' ? 'mp4' : 'mp3'}`,
    offlineCreated: true,
    createdAt: new Date().toISOString()
  };

  await saveAudioBlobOffline(song, file);
  await cachePendingSongMetadataIDB(song);
  saveAllOfflineSongs([song, ...existingSongs]);

  logOfflineActivity({
    action: initialStatus === 'approved' ? 'song_approved' : 'song_uploaded',
    category: 'songs',
    targetType: 'song',
    targetId: song._id,
    targetTitle: song.title,
    actor: currentUser,
    details: `${currentUser.username || 'Artist'} uploaded ${resolvedMediaType} "${song.title}" offline (${initialStatus})`
  });

  enqueueSyncAction({
    type: 'UPLOAD_SONG',
    songId,
    payload: {
      title: song.title,
      genre: song.genre,
      album: song.album,
      mediaType: song.mediaType,
      showName: song.showName,
      episodeNumber: song.episodeNumber,
      category: song.category,
      description: song.description,
      fileName: song.fileName,
      mimeType: song.mimeType,
      artistName: song.artistName,
      artistEmail: song.artistEmail,
      duration: song.duration,
      bitRate: song.bitRate,
      fileSize: song.fileSize,
      coverDataUrl
    }
  });

  return song;
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = /data:([^;]+)/i.exec(header);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function buildOfflineSubscriptionSummary() {
  const plans = readJSON(PLANS_KEY, DEFAULT_PLANS);
  const plansById = new Map(plans.map((p) => [String(p._id), p]));
  const users = readJSON(USERS_KEY, DEFAULT_USERS);
  const tx = readJSON(SUB_TRANSACTIONS_KEY, []);
  const cfg = readJSON(SUB_CONFIG_KEY, { stripeConfigured: false, webhookConfigured: false, currency: 'zmw' });

  const activePaidUsers = users.filter((u) => {
    const planId = typeof u.plan === 'object' ? u.plan?._id : u.plan;
    const pl = plansById.get(String(planId));
    return pl && Number(pl.price) > 0 && u.subscriptionStatus !== 'canceled';
  });
  const mrr = activePaidUsers.reduce((sum, u) => {
    const planId = typeof u.plan === 'object' ? u.plan?._id : u.plan;
    const pl = plansById.get(String(planId));
    if (!pl) return sum;
    if (u.billingCycle === 'annual') {
      return sum + Number(pl.annualPrice || pl.price * 12 * 0.8) / 12;
    }
    return sum + Number(pl.price || 0);
  }, 0);
  const totalSubscriptionRevenue = tx
    .filter((t) => t.status === 'paid')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  return {
    stripeConfigured: Boolean(cfg.stripeConfigured),
    webhookConfigured: Boolean(cfg.webhookConfigured),
    totalSubscriptionRevenue: Number(totalSubscriptionRevenue.toFixed(2)),
    mrr: Number(mrr.toFixed(2)),
    activeSubscribers: activePaidUsers.length,
    pastDueCount: users.filter((u) => u.subscriptionStatus === 'past_due').length,
    cancelingCount: users.filter((u) => u.cancelAtPeriodEnd).length,
    recentTransactions: tx.slice(0, 50)
  };
}

function buildOfflineDashboard(user) {
  const populatedUser = populateUserPlan(user);
  const allSongs = sortSongsNewestFirst(dedupeSongsList(getAllOfflineSongs()));
  const logs = readJSON(STREAM_LOGS_KEY, []);
  const users = readJSON(USERS_KEY, DEFAULT_USERS);
  const dashboardData = { user: populatedUser };

  if (populatedUser.role === 'listener') {
    dashboardData.recentStreams = logs
      .filter((l) => !l.user || l.user === populatedUser._id)
      .slice(-10)
      .reverse()
      .map((l) => ({
        ...l,
        song: allSongs.find((s) => s._id === l.song) || null
      }))
      .filter((l) => l.song);
    dashboardData.plan = populatedUser.plan;
  } else if (populatedUser.role === 'artist') {
    const emailLower = (populatedUser.email || '').toLowerCase();
    const mySongs = sortSongsNewestFirst(
      dedupeSongsList(
        allSongs.filter(
          (s) =>
            s.artist === populatedUser._id ||
            s.artistName === populatedUser.username ||
            (emailLower && s.artistEmail && s.artistEmail.toLowerCase() === emailLower)
        )
      )
    );
    dashboardData.mySongs = mySongs;
    dashboardData.totalPlays = mySongs.reduce((acc, s) => acc + (s.plays || 0), 0);
    dashboardData.totalEarnings = populatedUser.totalEarnings || mySongs.reduce((acc, s) => acc + (s.revenue || 0), 0);
    dashboardData.pendingSongs = mySongs.filter((s) => s.status === 'pending').length;
  } else if (populatedUser.role === 'admin') {
    const approvedSongs = allSongs.filter((s) => (s.status || 'approved') === 'approved').length;
    const pendingSongs = allSongs.filter((s) => s.status === 'pending').length;
    const totalStreams = allSongs.reduce((acc, s) => acc + (s.plays || 0), 0);
    const totalDownloads = allSongs.reduce((acc, s) => acc + (s.downloads || 0), 0);
    const subSummary = buildOfflineSubscriptionSummary();
    const totalRevenue = allSongs.reduce((acc, s) => acc + (s.revenue || 0), 0) + subSummary.totalSubscriptionRevenue;

    const artistMap = new Map();
    allSongs.forEach((s) => {
      const name = s.artistName || 'Unknown Artist';
      artistMap.set(name, (artistMap.get(name) || 0) + (s.plays || 0));
    });
    const topArtists = Array.from(artistMap.entries())
      .map(([artistName, streams]) => ({ artistName, streams }))
      .sort((a, b) => b.streams - a.streams)
      .slice(0, 5);

    const genreMap = new Map();
    allSongs.filter((s) => (s.status || 'approved') === 'approved').forEach((s) => {
      const g = s.genre || 'other';
      const prev = genreMap.get(g) || { _id: g, count: 0, totalPlays: 0 };
      prev.count += 1;
      prev.totalPlays += (s.plays || 0);
      genreMap.set(g, prev);
    });

    dashboardData.stats = {
      totalUsers: users.length,
      approvedSongs,
      pendingSongs,
      totalStreams,
      totalDownloads,
      totalRevenue,
      subscriptionRevenue: subSummary.totalSubscriptionRevenue,
      mrr: subSummary.mrr,
      activeSubscribers: subSummary.activeSubscribers
    };
    dashboardData.subscriptionSummary = subSummary;
    dashboardData.topArtists = topArtists;
    dashboardData.genreStats = Array.from(genreMap.values()).sort((a, b) => b.count - a.count).slice(0, 5);
    dashboardData.recentActivity = logs.slice(-20).reverse().map((l) => ({
      ...l,
      song: allSongs.find((s) => s._id === l.song) || null,
      user: users.find((u) => u._id === l.user) ? { username: users.find((u) => u._id === l.user).username } : null
    }));
    dashboardData.allUsers = users;
    dashboardData.allSongs = allSongs;
    dashboardData.pendingList = allSongs.filter((s) => s.status === 'pending');
    dashboardData.activityLogs = readJSON(ACTIVITY_LOGS_KEY, []).slice(0, 100);
    dashboardData.settings = getAppSettingsOffline();
  }

  return dashboardData;
}

function parseBody(data) {
  if (!data) return {};
  if (typeof data === 'string') {
    try { return JSON.parse(data); } catch { return {}; }
  }
  return data;
}

function parseQuery(url) {
  const idx = url.indexOf('?');
  if (idx === -1) return {};
  const params = new URLSearchParams(url.slice(idx + 1));
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

export async function handleOfflineRequest(config) {
  ensureInitialized();
  const method = (config.method || 'get').toUpperCase();
  const rawUrl = config.url || '';
  const path = rawUrl.split('?')[0];
  const query = { ...(config.params || {}), ...parseQuery(rawUrl) };
  const body = parseBody(config.data);

  const ok = (data) => ({
    status: 200,
    statusText: 'OK (Offline)',
    headers: { 'x-smartplay-offline-fallback': '1' },
    config,
    data: data && typeof data === 'object' ? { ...data, _offlineFallback: true } : data
  });

  // ── AUTH ──
  if (path === '/auth/login' && method === 'POST') {
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    if (!email || !password) throw makeHttpError(400, 'Email and password are required');

    let users = readJSON(USERS_KEY, DEFAULT_USERS);
    let user = users.find((u) => (u.email || '').trim().toLowerCase() === email);
    if (!user && email === OWNER_EMAIL) {
      user = { ...DEFAULT_USERS[0] };
      users = [user, ...users];
      writeJSON(USERS_KEY, users);
    }
    if (!user) throw makeHttpError(401, 'Invalid credentials (offline account not found)');

    const creds = readJSON(CREDS_KEY, {});
    if (email === OWNER_EMAIL && !creds[email]) {
      creds[email] = hashLocalSecret('kernel1312');
      writeJSON(CREDS_KEY, creds);
    }
    const savedHash = creds[email];
    if (savedHash && savedHash !== hashLocalSecret(password)) {
      throw makeHttpError(401, 'Invalid credentials');
    }
    if (!savedHash) {
      creds[email] = hashLocalSecret(password);
      writeJSON(CREDS_KEY, creds);
    }

    const token = makeOfflineToken(user);
    const sessionUser = { id: user._id, username: user.username, email: user.email, role: user.role, isOwner: !!user.isOwner };
    saveStoredSession(token, sessionUser);
    return ok({ success: true, data: { token, user: sessionUser } });
  }

  if (path === '/auth/register' && method === 'POST') {
    const settings = getAppSettingsOffline();
    if (settings.allowRegistration === false) {
      throw makeHttpError(403, 'New registrations are currently disabled by an administrator.');
    }
    const username = (body.username || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const role = body.role || 'listener';
    if (!username || !email || !password) throw makeHttpError(400, 'Username, email, and password are required');

    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    if (users.some((u) => u.email.toLowerCase() === email)) {
      throw makeHttpError(409, 'Email already registered');
    }

    const newUser = {
      _id: genId('usr'),
      username,
      email,
      role,
      profilePicture: '',
      bio: '',
      plan: FREE_PLAN_ID,
      totalStreams: 0,
      totalDownloads: 0,
      totalEarnings: 0,
      frozen: false,
      createdAt: new Date().toISOString()
    };
    users.push(newUser);
    writeJSON(USERS_KEY, users);

    const creds = readJSON(CREDS_KEY, {});
    creds[email] = hashLocalSecret(password);
    writeJSON(CREDS_KEY, creds);

    logOfflineActivity({
      action: 'user_registered',
      category: 'users',
      targetType: 'user',
      targetId: newUser._id,
      targetTitle: newUser.username,
      actor: newUser,
      details: `New ${newUser.role} account registered offline: ${newUser.username} (${newUser.email})`
    });

    enqueueSyncAction({
      type: 'REGISTER_USER',
      payload: { username, email, password, role }
    });

    const token = makeOfflineToken(newUser);
    const sessionUser = { id: newUser._id, username: newUser.username, email: newUser.email, role: newUser.role };
    saveStoredSession(token, sessionUser);
    return ok({ success: true, data: { token, user: sessionUser } });
  }

  if (path === '/auth/forgot-password' && method === 'POST') {
    const email = (body.email || '').trim().toLowerCase();
    if (!email) throw makeHttpError(400, 'Email is required');
    const resetToken = btoa(unescape(encodeURIComponent(JSON.stringify({
      email,
      purpose: 'password-reset',
      exp: Date.now() + 15 * 60 * 1000
    }))));
    return ok({
      success: true,
      message: 'Offline password reset token generated. Use it to reset your password.',
      resetToken
    });
  }

  if (path === '/auth/reset-password' && method === 'POST') {
    const { token, newPassword } = body;
    if (!token || !newPassword) throw makeHttpError(400, 'Token and new password are required');
    let decoded;
    try {
      decoded = JSON.parse(decodeURIComponent(escape(atob(token))));
    } catch {
      decoded = decodeAnyToken(token);
    }
    if (!decoded?.email || decoded.purpose !== 'password-reset') {
      throw makeHttpError(400, 'Invalid or expired token');
    }
    const creds = readJSON(CREDS_KEY, {});
    creds[decoded.email.toLowerCase()] = hashLocalSecret(newPassword);
    writeJSON(CREDS_KEY, creds);
    return ok({
      success: true,
      message: 'Password has been reset successfully offline. You can now log in.'
    });
  }

  if (path === '/auth/profile' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Unauthorized');
    return ok({ success: true, data: populateUserPlan(user) });
  }

  if (path === '/auth/profile' && method === 'PUT') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Unauthorized');
    const allowed = ['username', 'bio', 'genre', 'website', 'socialLinks', 'dateOfBirth'];
    const updates = {};
    allowed.forEach((f) => { if (body[f] !== undefined) updates[f] = body[f]; });

    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === user._id);
    const updatedUser = { ...user, ...updates };
    if (idx >= 0) users[idx] = updatedUser;
    else users.push(updatedUser);
    writeJSON(USERS_KEY, users);

    saveStoredSession(null, {
      id: updatedUser._id,
      username: updatedUser.username,
      email: updatedUser.email,
      role: updatedUser.role,
      isOwner: !!updatedUser.isOwner,
      profilePicture: updatedUser.profilePicture || ''
    });

    enqueueSyncAction({ type: 'UPDATE_PROFILE', payload: updates });
    return ok({ success: true, data: populateUserPlan(updatedUser) });
  }

  if (path === '/auth/profile/picture' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Unauthorized');
    let pictureDataUrl = body.profilePicture || '';
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      const picFile = config.data.get('picture');
      if (picFile instanceof File) {
        pictureDataUrl = await fileToDataUrl(picFile);
      }
    }
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === user._id);
    const updatedUser = { ...user, profilePicture: pictureDataUrl };
    if (idx >= 0) users[idx] = updatedUser;
    else users.push(updatedUser);
    writeJSON(USERS_KEY, users);

    saveStoredSession(null, {
      id: updatedUser._id,
      username: updatedUser.username,
      email: updatedUser.email,
      role: updatedUser.role,
      isOwner: !!updatedUser.isOwner,
      profilePicture: updatedUser.profilePicture || ''
    });

    if (pictureDataUrl) {
      enqueueSyncAction({ type: 'UPDATE_PROFILE_PICTURE', payload: { dataUrl: pictureDataUrl } });
    }
    return ok({ success: true, data: populateUserPlan(updatedUser) });
  }

  if (path === '/auth/become-artist' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Unauthorized');
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === user._id);
    const nextRole = user.role === 'admin' ? 'admin' : 'artist';
    const updatedUser = { ...user, role: nextRole };
    if (idx >= 0) users[idx] = updatedUser;
    else users.push(updatedUser);
    writeJSON(USERS_KEY, users);

    const existingToken = getStoredToken();
    const nextToken = existingToken && !existingToken.startsWith('offline.') ? existingToken : makeOfflineToken(updatedUser);
    const sessionUser = {
      id: updatedUser._id,
      username: updatedUser.username,
      email: updatedUser.email,
      role: updatedUser.role,
      isOwner: !!updatedUser.isOwner,
      profilePicture: updatedUser.profilePicture || ''
    };
    saveStoredSession(nextToken, sessionUser);
    enqueueSyncAction({ type: 'BECOME_ARTIST', payload: {} });
    return ok({ success: true, data: { token: nextToken, user: populateUserPlan(updatedUser) } });
  }

  if (path === '/auth/plans' && method === 'GET') {
    return ok({ success: true, data: readJSON(PLANS_KEY, DEFAULT_PLANS) });
  }

  if (path === '/auth/subscribe' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Unauthorized');
    const plans = readJSON(PLANS_KEY, DEFAULT_PLANS);
    const plan = plans.find((p) => p._id === body.planId);
    if (!plan) throw makeHttpError(404, 'Plan not found');
    if (Number(plan.price || 0) > 0) {
      throw makeHttpError(402, 'Paid subscriptions require online Stripe checkout.');
    }

    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === user._id);
    const updatedUser = {
      ...user,
      plan: plan._id,
      planExpiresAt: null,
      subscriptionStatus: 'none',
      cancelAtPeriodEnd: false
    };
    if (idx >= 0) users[idx] = updatedUser;
    else users.push(updatedUser);
    writeJSON(USERS_KEY, users);

    enqueueSyncAction({ type: 'SUBSCRIBE_PLAN', payload: { planId: plan._id } });
    return ok({ success: true, data: populateUserPlan(updatedUser) });
  }

  // ── SUBSCRIPTIONS ──
  if (path === '/api/subscriptions/config' && method === 'GET') {
    const cfg = readJSON(SUB_CONFIG_KEY, { stripeConfigured: false, webhookConfigured: false, currency: 'zmw' });
    return ok({
      success: true,
      data: {
        stripeConfigured: Boolean(cfg.stripeConfigured),
        webhookConfigured: Boolean(cfg.webhookConfigured),
        currency: cfg.currency || 'zmw',
        plans: readJSON(PLANS_KEY, DEFAULT_PLANS)
      }
    });
  }

  if (path === '/api/subscriptions/history' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Login required');
    const tx = readJSON(SUB_TRANSACTIONS_KEY, []);
    return ok({
      success: true,
      data: tx.filter((t) => String(t.user) === String(user._id) || (user.email && t.userEmail?.toLowerCase() === user.email.toLowerCase()))
    });
  }

  if (path === '/api/subscriptions/admin/summary' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    return ok({ success: true, data: buildOfflineSubscriptionSummary() });
  }

  if ((path === '/api/subscriptions/checkout' || path === '/api/subscriptions/portal' || path === '/api/subscriptions/verify-session') && (method === 'POST' || method === 'GET')) {
    throw makeHttpError(503, 'Online connection required for Stripe billing checkout. Free plan and all offline features remain available.');
  }

  if (path === '/api/subscriptions/cancel' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Unauthorized');
    const plans = readJSON(PLANS_KEY, DEFAULT_PLANS);
    const freePlan = plans.find((p) => p.name === 'free') || plans[0];
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === user._id);
    const updatedUser = {
      ...user,
      ...(freePlan && !user.stripeSubscriptionId ? { plan: freePlan._id, planExpiresAt: null, subscriptionStatus: 'canceled' } : { cancelAtPeriodEnd: true })
    };
    if (idx >= 0) users[idx] = updatedUser;
    writeJSON(USERS_KEY, users);
    enqueueSyncAction({ type: 'SUBSCRIBE_PLAN', payload: { planId: freePlan?._id || FREE_PLAN_ID } });
    return ok({ success: true, data: populateUserPlan(updatedUser) });
  }

  // ── PODCASTS & MUSIC ──
  if (path === '/api/podcasts' && method === 'GET') {
    const category = (query.category || '').trim().toLowerCase();
    const show = (query.show || '').trim().toLowerCase();
    const search = (query.search || '').trim().toLowerCase();
    const allApproved = getAllOfflineSongs().filter(
      (s) => (s.status || 'approved') === 'approved' && s.mediaType === 'podcast'
    );
    const categories = Array.from(new Set(allApproved.map((ep) => ep.category || 'Talk & Stories').filter(Boolean))).sort();
    const showMap = new Map();
    allApproved.forEach((ep) => {
      const name = ep.showName || ep.album || ep.artistName || 'SmartPlay Podcast';
      const existing = showMap.get(name) || {
        name,
        host: ep.artistName || 'Creator',
        category: ep.category || 'Talk & Stories',
        coverImage: ep.coverImage || '/backgrounds/bg4.jpg',
        episodeCount: 0,
        totalPlays: 0,
        latestAt: ep.createdAt
      };
      existing.episodeCount += 1;
      existing.totalPlays += ep.plays || 0;
      if (!existing.coverImage && ep.coverImage) existing.coverImage = ep.coverImage;
      showMap.set(name, existing);
    });

    let episodes = allApproved;
    if (category && category !== 'all') {
      episodes = episodes.filter((ep) => (ep.category || '').toLowerCase() === category);
    }
    if (show) {
      episodes = episodes.filter((ep) => (ep.showName || ep.album || '').toLowerCase() === show);
    }
    if (search) {
      episodes = episodes.filter(
        (ep) =>
          (ep.title || '').toLowerCase().includes(search) ||
          (ep.showName || '').toLowerCase().includes(search) ||
          (ep.artistName || '').toLowerCase().includes(search) ||
          (ep.description || '').toLowerCase().includes(search)
      );
    }
    episodes = episodes.slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return ok({
      success: true,
      data: {
        episodes,
        shows: Array.from(showMap.values()).sort((a, b) => b.totalPlays - a.totalPlays),
        categories
      }
    });
  }

  if (path === '/api/music/songs/trending' && method === 'GET') {
    const limit = parseInt(query.limit, 10) || 10;
    const includePodcasts = query.includePodcasts === '1';
    const songs = getAllOfflineSongs()
      .filter((s) => (s.status || 'approved') === 'approved' && (includePodcasts || s.mediaType !== 'podcast'))
      .slice()
      .sort((a, b) => (b.plays || 0) - (a.plays || 0))
      .slice(0, limit);
    return ok({ success: true, data: songs });
  }

  if (path === '/api/music/songs/charts' && method === 'GET') {
    const includePodcasts = query.includePodcasts === '1';
    const songs = getAllOfflineSongs()
      .filter((s) => (s.status || 'approved') === 'approved' && (includePodcasts || s.mediaType !== 'podcast'))
      .slice()
      .sort((a, b) => (b.plays || 0) - (a.plays || 0))
      .slice(0, 50);
    return ok({ success: true, data: songs });
  }

  if (path === '/api/music/songs/search' && method === 'GET') {
    const q = (query.q || '').trim().toLowerCase();
    const mediaType = query.mediaType;
    const songs = q
      ? getAllOfflineSongs().filter(
          (s) =>
            (s.status || 'approved') === 'approved' &&
            (!mediaType || mediaType === 'all' || (s.mediaType || 'audio') === mediaType) &&
            ((s.title || '').toLowerCase().includes(q) ||
              (s.artistName || '').toLowerCase().includes(q) ||
              (s.genre || '').toLowerCase().includes(q) ||
              (s.showName || '').toLowerCase().includes(q))
        )
      : [];
    return ok({ success: true, data: songs.slice(0, 20) });
  }

  if (path === '/api/music/songs' && method === 'GET') {
    const genre = query.genre;
    const search = query.search;
    const mediaType = query.mediaType;
    const limit = parseInt(query.limit, 10) || 50;
    let filtered = getAllOfflineSongs().filter((s) => (s.status || 'approved') === 'approved');
    if (mediaType && mediaType !== 'all') {
      filtered = filtered.filter((s) => (s.mediaType || 'audio') === mediaType);
    } else if (!mediaType) {
      filtered = filtered.filter((s) => (s.mediaType || 'audio') !== 'podcast');
    }
    if (genre) filtered = filtered.filter((s) => (s.genre || '').toLowerCase() === genre.toLowerCase());
    if (search) {
      const sLower = search.toLowerCase();
      filtered = filtered.filter((s) => (s.title || '').toLowerCase().includes(sLower));
    }
    return ok({
      success: true,
      data: filtered.slice(0, limit),
      pagination: { page: 1, limit, total: filtered.length }
    });
  }

  if (path === '/api/music/songs/upload' && method === 'POST') {
    let title = body.title || '';
    let genre = body.genre || 'other';
    let album = body.album || '';
    let mediaType = body.mediaType || '';
    let showName = body.showName || '';
    let episodeNumber = body.episodeNumber || 1;
    let category = body.category || '';
    let description = body.description || '';
    let file = body.file || null;
    let coverDataUrl = body.coverDataUrl || '';

    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      title = String(config.data.get('title') || '');
      genre = String(config.data.get('genre') || 'other');
      album = String(config.data.get('album') || '');
      mediaType = String(config.data.get('mediaType') || '');
      showName = String(config.data.get('showName') || '');
      episodeNumber = Number(config.data.get('episodeNumber') || 1);
      category = String(config.data.get('category') || '');
      description = String(config.data.get('description') || '');
      file = config.data.get('file');
      const coverFile = config.data.get('cover');
      if (coverFile && typeof coverFile.arrayBuffer === 'function') {
        coverDataUrl = await fileToDataUrl(coverFile);
      } else if (typeof config.data.get('coverUrl') === 'string') {
        coverDataUrl = config.data.get('coverUrl');
      }
    }

    const song = await uploadSongOffline({
      title,
      genre,
      album,
      file,
      coverDataUrl,
      mediaType,
      showName,
      episodeNumber,
      category,
      description
    });
    if (typeof config.onUploadProgress === 'function') {
      try { config.onUploadProgress({ loaded: 1, total: 1 }); } catch {}
    }
    return ok({
      success: true,
      message: song.status === 'approved'
        ? 'Media saved offline & published to your library!'
        : 'Media saved offline & queued for admin approval!',
      data: song
    });
  }

  if (path === '/api/music/songs/my-submissions' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Please login to view your submissions');
    const emailLower = (user.email || '').toLowerCase();
    const allSongs = sortSongsNewestFirst(dedupeSongsList(getAllOfflineSongs()));
    const mySongs = allSongs.filter(
      (s) =>
        String(s.artist || '') === String(user._id) ||
        (emailLower && s.artistEmail && s.artistEmail.toLowerCase() === emailLower) ||
        (user.username && s.artistName && s.artistName.toLowerCase() === user.username.toLowerCase())
    );
    const stats = {
      totalTracks: mySongs.length,
      approvedCount: mySongs.filter((s) => (s.status || 'approved') === 'approved').length,
      pendingCount: mySongs.filter((s) => s.status === 'pending').length,
      rejectedCount: mySongs.filter((s) => s.status === 'rejected').length,
      totalPlays: mySongs.reduce((sum, s) => sum + (s.plays || 0), 0),
      totalDownloads: mySongs.reduce((sum, s) => sum + (s.downloads || 0), 0),
      totalEarnings: Number((user.totalEarnings ?? mySongs.reduce((sum, s) => sum + (s.revenue || 0), 0)).toFixed(2))
    };
    return ok({ success: true, data: { songs: mySongs, stats } });
  }

  if (path === '/api/music/songs/history/me' && method === 'GET') {
    const user = getCurrentOfflineUser();
    const idKey = user?._id || user?.email || 'guest';
    const histKey = `${HISTORY_KEY_PREFIX}${String(idKey).toLowerCase().replace(/[^a-z0-9@._-]/g, '_')}`;
    const entries = readJSON(histKey, []);
    const genreCounts = new Map();
    const trackCounts = new Map();
    const artistCounts = new Map();
    let totalListeningSeconds = 0;

    entries.forEach((item) => {
      const songId = String(item.songId || item.song?._id || '');
      const title = item.title || item.song?.title || 'Untitled Track';
      const artistName = item.artistName || item.song?.artistName || 'Unknown Artist';
      const genre = String(item.genre || item.song?.genre || 'other').toLowerCase();
      const duration = Number(item.duration || item.song?.duration || 180);
      const playedAt = item.playedAt || item.createdAt || new Date().toISOString();
      totalListeningSeconds += duration;
      genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
      artistCounts.set(artistName, (artistCounts.get(artistName) || 0) + 1);
      if (songId) {
        const prev = trackCounts.get(songId) || {
          _id: songId,
          title,
          artistName,
          genre,
          coverImage: item.coverImage || item.song?.coverImage || '',
          album: item.album || item.song?.album || '',
          playCount: 0,
          lastPlayedAt: playedAt
        };
        prev.playCount += 1;
        trackCounts.set(songId, prev);
      }
    });
    const totalPlays = entries.length;
    return ok({
      success: true,
      data: {
        totalPlays,
        uniqueTracks: trackCounts.size,
        totalListeningSeconds,
        favoriteGenres: Array.from(genreCounts.entries())
          .map(([g, plays]) => ({ genre: g, plays, percentage: totalPlays > 0 ? Math.round((plays / totalPlays) * 100) : 0 }))
          .sort((a, b) => b.plays - a.plays),
        topTracks: Array.from(trackCounts.values()).sort((a, b) => b.playCount - a.playCount).slice(0, 10),
        topArtists: Array.from(artistCounts.entries()).map(([name, plays]) => ({ artistName: name, plays })).sort((a, b) => b.plays - a.plays).slice(0, 6),
        history: entries.slice(0, 50)
      }
    });
  }

  if (path === '/api/music/songs/history/record' && method === 'POST') {
    recordOfflineStreamOrDownload(body.songId, 'stream');
    return ok({ success: true });
  }

  if (path === '/api/music/songs/history/me' && method === 'DELETE') {
    const user = getCurrentOfflineUser();
    const idKey = user?._id || user?.email || 'guest';
    const histKey = `${HISTORY_KEY_PREFIX}${String(idKey).toLowerCase().replace(/[^a-z0-9@._-]/g, '_')}`;
    writeJSON(histKey, []);
    return ok({ success: true });
  }

  if (path === '/api/music/songs/playlists' && method === 'GET') {
    const list = readJSON(PLAYLISTS_KEY, []);
    return ok({ success: true, data: Array.isArray(list) ? list : [] });
  }

  if (path.startsWith('/api/music/songs/playlists/shared/') && method === 'GET') {
    const pid = decodeURIComponent(path.split('/').pop() || '');
    const list = readJSON(PLAYLISTS_KEY, []);
    const found = (Array.isArray(list) ? list : []).find((pl) => pl.id === pid);
    if (!found) throw makeHttpError(404, 'Shared playlist not found offline');
    return ok({ success: true, data: found });
  }

  if (path === '/api/music/songs/playlists' && method === 'POST') {
    const trimmedName = String(body.name || '').trim();
    if (!trimmedName) throw makeHttpError(400, 'Playlist name is required');
    const list = readJSON(PLAYLISTS_KEY, []);
    const now = new Date().toISOString();
    const pid = body.id ? String(body.id) : genId('pl');
    const sanitizedSongs = Array.isArray(body.songs) ? body.songs : [];
    const idx = list.findIndex((p) => p.id === pid);
    const entry = {
      id: pid,
      name: trimmedName,
      description: String(body.description || '').trim(),
      songs: sanitizedSongs,
      createdAt: idx >= 0 ? list[idx].createdAt || now : now,
      updatedAt: now
    };
    if (idx >= 0) list[idx] = entry;
    else list.unshift(entry);
    writeJSON(PLAYLISTS_KEY, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:playlists-updated', { detail: { action: 'upsert', playlistId: pid } }));
    }
    enqueueSyncAction({ type: 'SYNC_PLAYLIST_UPSERT', payload: entry });
    return ok({ success: true, data: entry });
  }

  if (path.startsWith('/api/music/songs/playlists/') && method === 'PUT') {
    const pid = decodeURIComponent(path.split('/').pop() || '');
    const list = readJSON(PLAYLISTS_KEY, []);
    const idx = list.findIndex((p) => p.id === pid);
    if (idx === -1) throw makeHttpError(404, 'Playlist not found');
    const updated = {
      ...list[idx],
      ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
      ...(typeof body.description === 'string' ? { description: body.description.trim() } : {}),
      ...(Array.isArray(body.songs) ? { songs: body.songs } : {}),
      updatedAt: new Date().toISOString()
    };
    list[idx] = updated;
    writeJSON(PLAYLISTS_KEY, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:playlists-updated', { detail: { action: 'update', playlistId: pid } }));
    }
    enqueueSyncAction({ type: 'SYNC_PLAYLIST_UPSERT', payload: updated });
    return ok({ success: true, data: updated });
  }

  if (path.startsWith('/api/music/songs/playlists/') && method === 'DELETE') {
    const pid = decodeURIComponent(path.split('/').pop() || '');
    const list = readJSON(PLAYLISTS_KEY, []);
    const next = list.filter((p) => p.id !== pid);
    if (next.length === list.length) throw makeHttpError(404, 'Playlist not found');
    writeJSON(PLAYLISTS_KEY, next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:playlists-updated', { detail: { action: 'delete', playlistId: pid } }));
    }
    enqueueSyncAction({ type: 'SYNC_PLAYLIST_DELETE', payload: { id: pid } });
    return ok({ success: true, message: 'Playlist deleted' });
  }

  if (path.startsWith('/api/music/songs/') && method === 'PUT') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Login required');
    const id = path.split('/').pop();
    const songs = getAllOfflineSongs();
    const idx = songs.findIndex((s) => s._id === id);
    if (idx === -1) throw makeHttpError(404, 'Song not found');
    const settings = getAppSettingsOffline();
    const next = { ...songs[idx] };
    if (typeof body.title === 'string' && body.title.trim()) next.title = body.title.trim();
    if (typeof body.genre === 'string' && body.genre.trim()) next.genre = body.genre.trim();
    if (typeof body.album === 'string') next.album = body.album.trim();
    if (body.resubmit) {
      next.status = settings.autoApproveSongs ? 'approved' : 'pending';
    }
    songs[idx] = next;
    saveAllOfflineSongs(songs);
    if (String(id).startsWith('off_')) {
      cachePendingSongMetadataIDB(next).catch(() => {});
    } else {
      enqueueSyncAction({
        type: 'ARTIST_UPDATE_SONG',
        payload: {
          songId: id,
          updates: {
            ...(body.title !== undefined ? { title: next.title } : {}),
            ...(body.genre !== undefined ? { genre: next.genre } : {}),
            ...(body.album !== undefined ? { album: next.album } : {}),
            ...(body.resubmit ? { resubmit: true } : {})
          }
        }
      });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:songs-updated', { detail: { song: next } }));
    }
    return ok({ success: true, data: next });
  }

  if (path.startsWith('/api/music/songs/') && method === 'DELETE') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Login required');
    const id = path.split('/').pop();
    const songs = getAllOfflineSongs();
    const target = songs.find((s) => String(s._id) === String(id));
    if (!target) throw makeHttpError(404, 'Song not found');
    purgeDeletedSongsLocally([id], { recordTombstone: true });
    if (!String(id).startsWith('off_')) {
      enqueueSyncAction({ type: 'ARTIST_DELETE_SONG', payload: { songId: id } });
    }
    return ok({ success: true, message: 'Track removed', deletedIds: [String(id)] });
  }

  if (path.startsWith('/api/music/songs/') && method === 'GET' && !path.includes('/stream/') && !path.includes('/download/')) {
    const id = path.split('/').pop();
    if (id === 'deleted-ids') {
      return ok({ success: true, data: getDeletedSongIds() });
    }
    if (isSongDeletedLocally(id)) throw makeHttpError(404, 'Song not found');
    const song = getAllOfflineSongs().find((s) => s._id === id);
    if (!song) throw makeHttpError(404, 'Song not found');
    return ok({ success: true, data: song });
  }

  // ── ADMIN & DASHBOARD ──
  if (path === '/admin/dashboard' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Login required');
    return ok({ success: true, data: buildOfflineDashboard(user) });
  }

  if (path === '/admin/promote-me' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user) throw makeHttpError(401, 'Login required');
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === user._id);
    const updatedUser = { ...user, role: 'admin' };
    if (idx >= 0) users[idx] = updatedUser;
    writeJSON(USERS_KEY, users);
    saveStoredSession(null, {
      id: updatedUser._id,
      username: updatedUser.username,
      email: updatedUser.email,
      role: 'admin'
    });
    return ok({ success: true, message: 'You are now an admin', data: updatedUser });
  }

  if (path === '/admin/songs' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const status = query.status;
    const all = sortSongsNewestFirst(dedupeSongsList(getAllOfflineSongs()));
    return ok({ success: true, data: status ? all.filter((s) => s.status === status) : all });
  }

  if (path === '/admin/users' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    return ok({ success: true, data: readJSON(USERS_KEY, DEFAULT_USERS) });
  }

  if (path === '/admin/approve-song' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const songs = getAllOfflineSongs();
    const idx = songs.findIndex((s) => s._id === body.songId);
    if (idx === -1) throw makeHttpError(404, 'Song not found');
    songs[idx] = { ...songs[idx], status: 'approved' };
    saveAllOfflineSongs(songs);
    if (String(body.songId).startsWith('off_')) {
      cachePendingSongMetadataIDB(songs[idx]).catch(() => {});
    }
    logOfflineActivity({
      action: 'song_approved',
      category: 'songs',
      targetType: 'song',
      targetId: songs[idx]._id,
      targetTitle: songs[idx].title,
      actor: user,
      details: `Approved track "${songs[idx].title}" by ${songs[idx].artistName || 'Unknown Artist'}`
    });
    if (!String(body.songId).startsWith('off_')) {
      enqueueSyncAction({ type: 'ADMIN_APPROVE_SONG', payload: { songId: body.songId } });
    }
    return ok({ success: true, data: songs[idx] });
  }

  if (path === '/admin/approve-all-pending' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const songs = getAllOfflineSongs();
    let approvedCount = 0;
    const titles = [];
    const updated = songs.map((s) => {
      if (s.status === 'pending') {
        approvedCount += 1;
        titles.push(s.title);
        const approvedSong = { ...s, status: 'approved' };
        if (String(s._id).startsWith('off_')) {
          cachePendingSongMetadataIDB(approvedSong).catch(() => {});
        } else {
          enqueueSyncAction({ type: 'ADMIN_APPROVE_SONG', payload: { songId: s._id } });
        }
        return approvedSong;
      }
      return s;
    });
    saveAllOfflineSongs(updated);
    if (approvedCount > 0) {
      logOfflineActivity({
        action: 'songs_bulk_approved',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${approvedCount} pending tracks`,
        actor: user,
        details: `Approved all ${approvedCount} pending ${approvedCount === 1 ? 'track' : 'tracks'}: ${titles.slice(0, 5).join(', ')}`
      });
    }
    return ok({ success: true, approvedCount });
  }

  if (path === '/admin/approve-songs' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const rawIds = Array.isArray(body.songIds) ? body.songIds : [];
    const ids = Array.from(new Set(rawIds.map((id) => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) throw makeHttpError(400, 'Select at least one song to approve');
    const idSet = new Set(ids);
    const songs = getAllOfflineSongs();
    const titles = [];
    const serverIds = [];
    const updated = songs.map((s) => {
      if (idSet.has(String(s._id))) {
        titles.push(s.title);
        const approvedSong = { ...s, status: 'approved' };
        if (String(s._id).startsWith('off_')) {
          cachePendingSongMetadataIDB(approvedSong).catch(() => {});
        } else {
          serverIds.push(s._id);
        }
        return approvedSong;
      }
      return s;
    });
    saveAllOfflineSongs(updated);
    if (titles.length > 0) {
      logOfflineActivity({
        action: 'songs_bulk_approved',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${titles.length} selected tracks`,
        actor: user,
        details: `Bulk-approved ${titles.length} ${titles.length === 1 ? 'track' : 'tracks'}: ${titles.slice(0, 5).join(', ')}`
      });
    }
    if (serverIds.length > 0) {
      enqueueSyncAction({ type: 'ADMIN_APPROVE_SONGS', payload: { songIds: serverIds } });
    }
    return ok({ success: true, approvedCount: titles.length });
  }

  if (path === '/admin/reject-songs' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const rawIds = Array.isArray(body.songIds) ? body.songIds : [];
    const ids = Array.from(new Set(rawIds.map((id) => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) throw makeHttpError(400, 'Select at least one song to reject');
    const idSet = new Set(ids);
    const songs = getAllOfflineSongs();
    const titles = [];
    const serverIds = [];
    const updated = songs.map((s) => {
      if (idSet.has(String(s._id))) {
        titles.push(s.title);
        const rejectedSong = { ...s, status: 'rejected' };
        if (String(s._id).startsWith('off_')) {
          cachePendingSongMetadataIDB(rejectedSong).catch(() => {});
        } else {
          serverIds.push(s._id);
        }
        return rejectedSong;
      }
      return s;
    });
    saveAllOfflineSongs(updated);
    if (titles.length > 0) {
      logOfflineActivity({
        action: 'songs_bulk_rejected',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${titles.length} selected tracks`,
        actor: user,
        details: `Bulk-rejected ${titles.length} ${titles.length === 1 ? 'track' : 'tracks'}: ${titles.slice(0, 5).join(', ')}${body.reason ? ` (${body.reason})` : ''}`
      });
    }
    if (serverIds.length > 0) {
      enqueueSyncAction({ type: 'ADMIN_REJECT_SONGS', payload: { songIds: serverIds, reason: body.reason } });
    }
    return ok({ success: true, rejectedCount: titles.length });
  }

  if (path === '/admin/delete-songs' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const rawIds = Array.isArray(body.songIds) ? body.songIds : [];
    const ids = Array.from(new Set(rawIds.map((id) => String(id).trim()).filter(Boolean)));
    if (ids.length === 0) throw makeHttpError(400, 'Select at least one song to delete');
    const idSet = new Set(ids);
    const songs = getAllOfflineSongs();
    const removedTitles = [];
    songs.forEach((s) => {
      if (idSet.has(String(s._id))) {
        removedTitles.push(s.title);
      }
    });
    const serverIds = ids.filter((sid) => !isLocalOnlySongId(sid));
    purgeDeletedSongsLocally(ids, { recordTombstone: true });
    if (removedTitles.length > 0) {
      logOfflineActivity({
        action: 'songs_bulk_deleted',
        category: 'songs',
        targetType: 'song',
        targetId: 'bulk',
        targetTitle: `${removedTitles.length} selected tracks`,
        actor: user,
        details: `Bulk-deleted ${removedTitles.length} ${removedTitles.length === 1 ? 'track' : 'tracks'}: ${removedTitles.slice(0, 5).join(', ')}`
      });
    }
    if (serverIds.length > 0) {
      enqueueSyncAction({ type: 'ADMIN_DELETE_SONGS', payload: { songIds: serverIds } });
    }
    return ok({ success: true, deletedCount: Math.max(removedTitles.length, ids.length), deletedIds: ids });
  }

  if (path === '/admin/reject-song' && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const songs = getAllOfflineSongs();
    const idx = songs.findIndex((s) => s._id === body.songId);
    if (idx === -1) throw makeHttpError(404, 'Song not found');
    songs[idx] = { ...songs[idx], status: 'rejected' };
    saveAllOfflineSongs(songs);
    if (String(body.songId).startsWith('off_')) {
      cachePendingSongMetadataIDB(songs[idx]).catch(() => {});
    }
    logOfflineActivity({
      action: 'song_rejected',
      category: 'songs',
      targetType: 'song',
      targetId: songs[idx]._id,
      targetTitle: songs[idx].title,
      actor: user,
      details: `Rejected track "${songs[idx].title}" by ${songs[idx].artistName || 'Unknown Artist'}${body.reason ? ` (${body.reason})` : ''}`
    });
    if (!String(body.songId).startsWith('off_')) {
      enqueueSyncAction({ type: 'ADMIN_REJECT_SONG', payload: { songId: body.songId } });
    }
    return ok({ success: true, data: songs[idx] });
  }

  if (path.startsWith('/admin/songs/') && method === 'PUT') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const id = path.split('/').pop();
    const songs = getAllOfflineSongs();
    const idx = songs.findIndex((s) => s._id === id);
    if (idx === -1) throw makeHttpError(404, 'Song not found');
    const allowed = ['title', 'artistName', 'genre', 'album', 'status'];
    const updates = {};
    allowed.forEach((k) => {
      if (body[k] !== undefined) updates[k] = typeof body[k] === 'string' ? body[k].trim() : body[k];
    });
    songs[idx] = { ...songs[idx], ...updates };
    saveAllOfflineSongs(songs);
    if (String(id).startsWith('off_')) {
      cachePendingSongMetadataIDB(songs[idx]).catch(() => {});
    }
    logOfflineActivity({
      action: 'song_updated',
      category: 'songs',
      targetType: 'song',
      targetId: songs[idx]._id,
      targetTitle: songs[idx].title,
      actor: user,
      details: `Updated metadata/status for "${songs[idx].title}"`
    });
    if (!String(id).startsWith('off_')) {
      enqueueSyncAction({ type: 'ADMIN_UPDATE_SONG', payload: { songId: id, updates } });
    }
    return ok({ success: true, data: songs[idx] });
  }

  if (path.startsWith('/admin/songs/') && method === 'DELETE') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const id = path.split('/').pop();
    const songs = getAllOfflineSongs();
    const target = songs.find((s) => String(s._id) === String(id));
    purgeDeletedSongsLocally([id], { recordTombstone: true });
    logOfflineActivity({
      action: 'song_deleted',
      category: 'songs',
      targetType: 'song',
      targetId: id,
      targetTitle: target?.title || id,
      actor: user,
      details: `Deleted track "${target?.title || id}"${target?.artistName ? ` by ${target.artistName}` : ''}`
    });
    if (!isLocalOnlySongId(id)) {
      enqueueSyncAction({ type: 'ADMIN_DELETE_SONG', payload: { songId: id } });
    }
    return ok({ success: true, message: 'Song deleted', deletedIds: [String(id)] });
  }

  if (path.startsWith('/admin/users/') && path.endsWith('/freeze') && method === 'POST') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const id = path.split('/')[3];
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === id);
    if (idx === -1) throw makeHttpError(404, 'User not found');
    if (users[idx].isOwner) throw makeHttpError(403, 'Platform owner account cannot be frozen');
    users[idx] = { ...users[idx], frozen: !users[idx].frozen };
    writeJSON(USERS_KEY, users);
    logOfflineActivity({
      action: users[idx].frozen ? 'user_frozen' : 'user_unfrozen',
      category: 'users',
      targetType: 'user',
      targetId: users[idx]._id,
      targetTitle: users[idx].username || users[idx].email,
      actor: user,
      details: `${users[idx].frozen ? 'Froze' : 'Unfroze'} user account ${users[idx].username || users[idx].email}`
    });
    enqueueSyncAction({ type: 'ADMIN_FREEZE_USER', payload: { userId: id } });
    return ok({ success: true, data: users[idx] });
  }

  if (path.startsWith('/admin/users/') && method === 'PUT') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const id = path.split('/').pop();
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const idx = users.findIndex((u) => u._id === id);
    if (idx === -1) throw makeHttpError(404, 'User not found');
    if (users[idx].isOwner && ((body.role && body.role !== 'admin') || body.frozen === true)) {
      throw makeHttpError(403, 'Platform owner account cannot be demoted or frozen');
    }
    const prevRole = users[idx].role;
    users[idx] = { ...users[idx], ...body };
    writeJSON(USERS_KEY, users);
    logOfflineActivity({
      action: body.role && body.role !== prevRole ? 'user_role_updated' : 'user_updated',
      category: 'users',
      targetType: 'user',
      targetId: users[idx]._id,
      targetTitle: users[idx].username || users[idx].email,
      actor: user,
      details: body.role && body.role !== prevRole
        ? `Changed role for ${users[idx].username || users[idx].email} from ${prevRole} to ${body.role}`
        : `Updated account details for ${users[idx].username || users[idx].email}`
    });
    enqueueSyncAction({ type: 'ADMIN_UPDATE_USER', payload: { userId: id, updates: body } });
    return ok({ success: true, data: users[idx] });
  }

  if (path.startsWith('/admin/users/') && method === 'DELETE') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const id = path.split('/').pop();
    if (String(id) === String(user._id)) throw makeHttpError(400, 'You cannot delete your own administrator account');
    const users = readJSON(USERS_KEY, DEFAULT_USERS);
    const target = users.find((u) => u._id === id);
    if (target?.isOwner) throw makeHttpError(403, 'Platform owner account cannot be deleted');
    const filtered = users.filter((u) => u._id !== id);
    if (filtered.length === users.length) throw makeHttpError(404, 'User not found');
    writeJSON(USERS_KEY, filtered);
    logOfflineActivity({
      action: 'user_deleted',
      category: 'users',
      targetType: 'user',
      targetId: id,
      targetTitle: target?.username || target?.email || id,
      actor: user,
      details: `Deleted user ${target?.username || target?.email || id}`
    });
    enqueueSyncAction({ type: 'ADMIN_DELETE_USER', payload: { userId: id } });
    return ok({ success: true, message: 'User deleted' });
  }

  if (path === '/admin/activity-logs' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const category = query.category;
    const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 100));
    const logs = readJSON(ACTIVITY_LOGS_KEY, []);
    const filtered = category && category !== 'all' ? logs.filter((l) => l.category === category) : logs;
    return ok({ success: true, data: filtered.slice(0, limit) });
  }

  if (path === '/admin/public-settings' && method === 'GET') {
    return ok({ success: true, data: getAppSettingsOffline() });
  }

  if (path === '/admin/settings' && method === 'GET') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    return ok({ success: true, data: getAppSettingsOffline() });
  }

  if (path === '/admin/settings' && method === 'PUT') {
    const user = getCurrentOfflineUser();
    if (!user || user.role !== 'admin') throw makeHttpError(403, 'Admin only');
    const current = getAppSettingsOffline();
    const next = {
      ...current,
      ...(typeof body.siteName === 'string' && body.siteName.trim() ? { siteName: body.siteName.trim().slice(0, 60) } : {}),
      ...(typeof body.announcementBanner === 'string' ? { announcementBanner: body.announcementBanner.trim().slice(0, 240) } : {}),
      ...(typeof body.allowRegistration === 'boolean' ? { allowRegistration: body.allowRegistration } : {}),
      ...(typeof body.allowUploads === 'boolean' ? { allowUploads: body.allowUploads } : {}),
      ...(typeof body.autoApproveSongs === 'boolean' ? { autoApproveSongs: body.autoApproveSongs } : {}),
      ...(typeof body.maintenanceMode === 'boolean' ? { maintenanceMode: body.maintenanceMode } : {}),
      ...(body.streamRate !== undefined && !Number.isNaN(Number(body.streamRate)) ? { streamRate: Math.max(0, Number(body.streamRate)) } : {}),
      ...(body.downloadRate !== undefined && !Number.isNaN(Number(body.downloadRate)) ? { downloadRate: Math.max(0, Number(body.downloadRate)) } : {}),
      ...(body.maxUploadSizeMB !== undefined && !Number.isNaN(Number(body.maxUploadSizeMB))
        ? { maxUploadSizeMB: Math.max(1, Math.min(200, Math.round(Number(body.maxUploadSizeMB)))) }
        : {}),
      updatedAt: new Date().toISOString()
    };
    writeJSON(APP_SETTINGS_KEY, next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:settings-updated', { detail: next }));
    }
    logOfflineActivity({
      action: 'settings_updated',
      category: 'settings',
      targetType: 'settings',
      targetId: 'global',
      targetTitle: 'Platform Settings',
      actor: user,
      details: `Updated settings (site: "${next.siteName}", uploads: ${next.allowUploads ? 'on' : 'off'}, autoApprove: ${next.autoApproveSongs ? 'on' : 'off'}, maintenance: ${next.maintenanceMode ? 'on' : 'off'})`
    });
    enqueueSyncAction({ type: 'ADMIN_UPDATE_SETTINGS', payload: next });
    return ok({ success: true, data: next });
  }

  throw makeHttpError(503, 'Offline fallback unavailable for this action');
}

let activeFlushPromise = null;
export async function flushSyncQueueDetailed(apiClient, options = {}) {
  const targetSongId = options?.targetSongId ? String(options.targetSongId) : null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      syncedCount: 0,
      remainingCount: getSyncQueue().length,
      needsAuth: false,
      errorCount: options?.isManualRetry ? 1 : 0,
      lastError: options?.isManualRetry ? 'Device is offline. Connect to the internet and tap Retry Sync.' : ''
    };
  }
  if (activeFlushPromise) return activeFlushPromise;

  activeFlushPromise = (async () => {
    await hydratePendingFromIDB();
    const rawQueue = compactSyncQueue(getSyncQueue(), getDeletedSongIdSet());
    writeJSON(SYNC_QUEUE_KEY, rawQueue);
    await replaceOfflineSyncQueueIDB(rawQueue).catch(() => {});
    if (rawQueue.length === 0) {
      return { syncedCount: 0, remainingCount: 0, needsAuth: false, errorCount: 0, lastError: '' };
    }

    // Always process REGISTER_USER actions first so an offline.* token can upgrade to a real JWT before uploading songs
    const queue = [
      ...rawQueue.filter((item) => item?.type === 'REGISTER_USER'),
      ...rawQueue.filter((item) => item?.type !== 'REGISTER_USER')
    ];

    const remaining = [];
    const syncedUploadKeys = new Set();
    let syncedCount = 0;
    let needsAuth = false;
    let errorCount = 0;
    let lastError = '';
    const syncConfig = { _isSyncFlush: true };

    for (const item of queue) {
      if (targetSongId && item.type !== 'REGISTER_USER' && String(item.songId || '') !== targetSongId) {
        remaining.push(item);
        continue;
      }

      try {
        if (item.type === 'REGISTER_USER') {
          let res;
          try {
            res = await apiClient.post('/auth/register', item.payload, syncConfig);
          } catch (regErr) {
            if (regErr?.response?.status === 409 && item.payload?.email && item.payload?.password) {
              res = await apiClient.post('/auth/login', {
                email: item.payload.email,
                password: item.payload.password
              }, syncConfig);
            } else {
              throw regErr;
            }
          }
          const realToken = res?.data?.data?.token;
          const realUser = res?.data?.data?.user;
          const currentStoredEmail = (getStoredUser()?.email || '').toLowerCase();
          const itemEmail = (item.payload?.email || realUser?.email || '').toLowerCase();
          if (
            realToken &&
            realUser &&
            (!getStoredToken() || getStoredToken().startsWith('offline.') || (itemEmail && currentStoredEmail === itemEmail))
          ) {
            saveStoredSession(realToken, realUser);
          }
          syncedCount += 1;
          continue;
        }

        const currentTok = getStoredToken();
        if (!currentTok || currentTok.startsWith('offline.')) {
          needsAuth = true;
          remaining.push(item);
          continue;
        }

        if (item.type === 'UPDATE_PROFILE') {
          await apiClient.put('/auth/profile', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'UPDATE_PROFILE_PICTURE') {
          const picBlob = dataUrlToBlob(item.payload?.dataUrl);
          if (picBlob) {
            const fd = new FormData();
            fd.append('picture', picBlob, 'profile.jpg');
            await apiClient.post('/auth/profile/picture', fd, syncConfig);
          }
          syncedCount += 1;
        } else if (item.type === 'SUBSCRIBE_PLAN') {
          await apiClient.post('/auth/subscribe', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'UPLOAD_SONG') {
          if (isSongDeletedLocally(item.songId)) {
            await removePendingSongMetadataIDB(item.songId).catch(() => {});
            await removeAudioOffline(item.songId).catch(() => {});
            continue;
          }
          const localSong = getAllOfflineSongs().find((s) => s._id === item.songId);
          const trackKey = normalizeTrackKey({
            title: item.payload?.title || localSong?.title,
            artistName: item.payload?.artistName || localSong?.artistName
          });
          if (syncedUploadKeys.has(trackKey)) {
            await removePendingSongMetadataIDB(item.songId).catch(() => {});
            continue;
          }

          const rec = await getOfflineAudioRecord(item.songId);
          let uploadBlob = null;
          if (rec?.blob) {
            uploadBlob = rec.blob instanceof Blob
              ? rec.blob
              : new Blob([rec.blob], { type: rec.mimeType || localSong?.mimeType || 'audio/mpeg' });
          } else {
            uploadBlob = synthesizeFallbackWavBlob(localSong || item.payload);
          }

          const fd = new FormData();
          const safeTitle = item.payload?.title || localSong?.title || 'track';
          const origName = item.payload?.fileName || localSong?.fileName || '';
          const rawExt = origName.includes('.') ? origName.split('.').pop().toLowerCase() : '';
          const mimeLower = (uploadBlob.type || item.payload?.mimeType || '').toLowerCase();
          const ext =
            rawExt ||
            (mimeLower.includes('mp4') ? 'mp4' :
              mimeLower.includes('webm') ? 'webm' :
              mimeLower.includes('quicktime') ? 'mov' :
              mimeLower.includes('wav') ? 'wav' : 'mp3');
          fd.append('file', uploadBlob, `${safeTitle}.${ext}`);
          fd.append('title', safeTitle);
          fd.append('genre', item.payload?.genre || localSong?.genre || 'other');
          fd.append('album', item.payload?.album || localSong?.album || '');
          const resolvedType = item.payload?.mediaType || localSong?.mediaType || (mimeLower.startsWith('video/') ? 'video' : 'audio');
          fd.append('mediaType', resolvedType);
          if (item.payload?.showName || localSong?.showName) {
            fd.append('showName', item.payload?.showName || localSong.showName);
          }
          if (item.payload?.episodeNumber || localSong?.episodeNumber) {
            fd.append('episodeNumber', String(item.payload?.episodeNumber || localSong.episodeNumber));
          }
          if (item.payload?.category || localSong?.category) {
            fd.append('category', item.payload?.category || localSong.category);
          }
          if (item.payload?.description || localSong?.description) {
            fd.append('description', item.payload?.description || localSong.description);
          }
          if (item.payload?.artistName || localSong?.artistName) {
            fd.append('artistName', item.payload?.artistName || localSong.artistName);
          }
          if (item.payload?.artistEmail || localSong?.artistEmail) {
            fd.append('artistEmail', item.payload?.artistEmail || localSong.artistEmail);
          }
          if (item.payload?.duration || localSong?.duration) {
            fd.append('duration', String(item.payload?.duration || localSong.duration));
          }
          if (item.payload?.bitRate || localSong?.bitRate) {
            fd.append('bitRate', String(item.payload?.bitRate || localSong.bitRate));
          }
          const coverSource = item.payload?.coverDataUrl || localSong?.coverImage || '';
          if (coverSource.startsWith('data:')) {
            const coverBlob = dataUrlToBlob(coverSource);
            if (coverBlob) {
              fd.append('cover', coverBlob, 'cover.jpg');
            }
          } else if (coverSource) {
            fd.append('coverUrl', coverSource);
          }

          const res = await apiClient.post('/api/music/songs/upload', fd, { timeout: 300000, _isSyncFlush: true });
          const uploaded = res?.data?.data;
          if (uploaded?._id && !uploaded.offlineCreated) {
            syncedUploadKeys.add(trackKey);
            await saveAudioBlobOffline(uploaded, uploadBlob).catch(() => {});
            const currentAll = getAllOfflineSongs();
            const matchingOffIds = currentAll
              .filter((s) => String(s._id).startsWith('off_') && (s._id === item.songId || normalizeTrackKey(s) === trackKey))
              .map((s) => s._id);
            await Promise.all([
              removePendingSongMetadataIDB(item.songId).catch(() => {}),
              ...matchingOffIds.map((id) => removePendingSongMetadataIDB(id).catch(() => {}))
            ]);
            const offSet = new Set([item.songId, ...matchingOffIds]);
            const remainingSongs = currentAll.filter((s) => !offSet.has(s._id));
            saveAllOfflineSongs([uploaded, ...remainingSongs]);
            if (localSong?.status === 'approved' && uploaded.status === 'pending') {
              await apiClient.post('/admin/approve-song', { songId: uploaded._id }, syncConfig).catch(() => {});
            } else if (localSong?.status === 'rejected' && uploaded.status !== 'rejected') {
              await apiClient.post('/admin/reject-song', { songId: uploaded._id }, syncConfig).catch(() => {});
            }
          }
          syncedCount += 1;
        } else if (item.type === 'ADMIN_APPROVE_SONG') {
          await apiClient.post('/admin/approve-song', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_APPROVE_SONGS') {
          await apiClient.post('/admin/approve-songs', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_REJECT_SONG') {
          await apiClient.post('/admin/reject-song', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_REJECT_SONGS') {
          await apiClient.post('/admin/reject-songs', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_UPDATE_SONG') {
          await apiClient.put(`/admin/songs/${item.payload.songId}`, item.payload.updates, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_DELETE_SONG') {
          if (!isLocalOnlySongId(item.payload?.songId)) {
            await apiClient.delete(`/admin/songs/${item.payload.songId}`, syncConfig);
          }
          syncedCount += 1;
        } else if (item.type === 'ADMIN_DELETE_SONGS') {
          const cleanIds = (Array.isArray(item.payload?.songIds) ? item.payload.songIds : []).filter((id) => !isLocalOnlySongId(id));
          if (cleanIds.length > 0) {
            await apiClient.post('/admin/delete-songs', { songIds: cleanIds }, syncConfig);
          }
          syncedCount += 1;
        } else if (item.type === 'ADMIN_FREEZE_USER') {
          await apiClient.post(`/admin/users/${item.payload.userId}/freeze`, {}, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_UPDATE_USER') {
          await apiClient.put(`/admin/users/${item.payload.userId}`, item.payload.updates, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_DELETE_USER') {
          await apiClient.delete(`/admin/users/${item.payload.userId}`, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ADMIN_UPDATE_SETTINGS') {
          await apiClient.put('/admin/settings', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'BECOME_ARTIST') {
          const res = await apiClient.post('/auth/become-artist', {}, syncConfig);
          const nextUser = res?.data?.data?.user;
          const nextTok = res?.data?.data?.token;
          if (nextUser) saveStoredSession(nextTok || null, nextUser);
          syncedCount += 1;
        } else if (item.type === 'ARTIST_UPDATE_SONG') {
          await apiClient.put(`/api/music/songs/${item.payload.songId}`, item.payload.updates, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'ARTIST_DELETE_SONG') {
          await apiClient.delete(`/api/music/songs/${item.payload.songId}`, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'SYNC_PLAYLIST_UPSERT') {
          await apiClient.post('/api/music/songs/playlists', item.payload, syncConfig);
          syncedCount += 1;
        } else if (item.type === 'SYNC_PLAYLIST_DELETE') {
          await apiClient.delete(`/api/music/songs/playlists/${encodeURIComponent(item.payload.id)}`, syncConfig);
          syncedCount += 1;
        }
      } catch (err) {
        const status = err?.response?.status;
        const rawMsg = err?.response?.data?.error?.message || err?.response?.data?.message || err?.message || 'Sync error';
        const msg = !status ? `Network error (${rawMsg})` : rawMsg;
        const nowIso = new Date().toISOString();

        if (
          status === 404 &&
          (item.type === 'ADMIN_DELETE_SONG' || item.type === 'ADMIN_DELETE_SONGS' || item.type === 'ARTIST_DELETE_SONG')
        ) {
          syncedCount += 1;
        } else if (status === 401 || (status === 403 && item.type?.startsWith('ADMIN_'))) {
          needsAuth = true;
          errorCount += 1;
          lastError = msg;
          remaining.push({
            ...item,
            attempts: (item.attempts || 0) + 1,
            lastError: msg,
            lastAttemptAt: nowIso,
            syncFailed: true
          });
        } else if (item.type === 'UPLOAD_SONG') {
          errorCount += 1;
          lastError = msg;
          remaining.push({
            ...item,
            attempts: (item.attempts || 0) + 1,
            lastError: msg,
            lastAttemptAt: nowIso,
            syncFailed: true
          });
          const currentAll = getAllOfflineSongs();
          const updatedAll = currentAll.map((s) => {
            if (s._id !== item.songId) return s;
            const nextSong = {
              ...s,
              syncError: msg,
              syncFailed: true,
              retryCount: (s.retryCount || 0) + 1,
              lastSyncAttemptAt: nowIso
            };
            cachePendingSongMetadataIDB(nextSong).catch(() => {});
            return nextSong;
          });
          saveAllOfflineSongs(updatedAll);
        } else if (!status || status >= 500 || status === 408 || status === 429) {
          errorCount += 1;
          lastError = msg;
          remaining.push({
            ...item,
            attempts: (item.attempts || 0) + 1,
            lastError: msg,
            lastAttemptAt: nowIso,
            syncFailed: true
          });
        } else {
          errorCount += 1;
          lastError = msg;
        }
      }
    }

    writeJSON(SYNC_QUEUE_KEY, remaining);
    await replaceOfflineSyncQueueIDB(remaining);
    if (syncedCount > 0) {
      writeJSON(LAST_SYNC_KEY, new Date().toISOString());
    }
    const detail = {
      count: remaining.length,
      syncedCount,
      needsAuth,
      errorCount,
      lastError
    };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smartplay:sync-queue-updated', { detail }));
    }
    return {
      syncedCount,
      remainingCount: remaining.length,
      needsAuth,
      errorCount,
      lastError
    };
  })().finally(() => {
    activeFlushPromise = null;
  });

  return activeFlushPromise;
}

export async function retrySyncQueue(apiClient, songId = null) {
  return flushSyncQueueDetailed(apiClient, {
    targetSongId: songId,
    isManualRetry: true
  });
}

export async function flushSyncQueue(apiClient) {
  const res = await flushSyncQueueDetailed(apiClient);
  return res?.syncedCount || 0;
}

let lastWarmTimestamp = 0;
let activeWarmPromise = null;

export async function warmOfflineCache(apiClient, { force = false, cacheAllAudio = true } = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { skipped: true, reason: 'offline' };
  }
  const now = Date.now();
  if (!force && activeWarmPromise) return activeWarmPromise;
  if (!force && now - lastWarmTimestamp < 180000) {
    return { skipped: true, reason: 'recent' };
  }

  activeWarmPromise = (async () => {
    lastWarmTimestamp = Date.now();
    let songsCached = 0;
    let assetsCached = 0;

    try {
      await syncDeletedSongsFromServer(apiClient);
      const publicFetches = [
        apiClient.get('/api/music/songs?limit=100').catch(() => null),
        apiClient.get('/api/music/songs/trending').catch(() => null),
        apiClient.get('/admin/public-settings').catch(() => null),
        apiClient.get('/api/subscriptions/config').catch(() => null)
      ];

      const token = getStoredToken();
      if (token && !token.startsWith('offline.')) {
        publicFetches.push(
          apiClient.get('/auth/profile').catch(() => null),
          apiClient.get('/api/music/songs/playlists').catch(() => null),
          apiClient.get('/api/music/songs/history/me').catch(() => null)
        );
      }

      const [songsRes] = await Promise.all(publicFetches);
      const catalog = filterOutDeletedSongs(
        Array.isArray(songsRes?.data?.data) ? songsRes.data.data : getCachedCatalog()
      );

      // Warm browser Cache Storage with backgrounds, PWA icons, and catalog cover art
      if (typeof caches !== 'undefined') {
        const assetUrls = new Set([
          '/backgrounds/bg1.jpg',
          '/backgrounds/bg2.jpg',
          '/backgrounds/bg3.jpg',
          '/backgrounds/bg4.jpg',
          '/backgrounds/bg5.jpg',
          '/backgrounds/bg6.jpg',
          '/backgrounds/bg7.jpg',
          '/icon.svg',
          '/pwa-192x192.png',
          '/pwa-512x512.png',
          '/apple-touch-icon.png'
        ]);
        catalog.forEach((s) => {
          if (s?.coverImage && (s.coverImage.startsWith('/') || s.coverImage.startsWith('http'))) {
            assetUrls.add(s.coverImage);
          }
        });
        const cache = await caches.open('smartplay-assets-offline').catch(() => null);
        if (cache) {
          for (const assetUrl of assetUrls) {
            try {
              const matched = await cache.match(assetUrl);
              if (!matched) {
                const resp = await fetch(assetUrl);
                if (resp.ok) {
                  await cache.put(assetUrl, resp);
                  assetsCached += 1;
                }
              }
            } catch {}
          }
        }
      }

      // Auto-cache catalog audio into IndexedDB sequentially so unclicked tracks work offline too
      if (cacheAllAudio && Array.isArray(catalog)) {
        const limitList = catalog.filter((s) => s?._id && !s.isLocal).slice(0, 30);
        for (const song of limitList) {
          try {
            const existing = await getOfflineAudioRecord(song._id);
            if (!existing?.blob) {
              await fetchAndCacheSongOffline(song);
              songsCached += 1;
            }
          } catch {}
        }
      }
    } finally {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:offline-warmed', { detail: { songsCached, assetsCached } }));
      }
    }

    return { songsCached, assetsCached };
  })().finally(() => {
    activeWarmPromise = null;
  });

  return activeWarmPromise;
}
