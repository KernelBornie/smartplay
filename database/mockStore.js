const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { getRequestTombstoneSet } = require('./tombstoneStore');

function genId() {
  return crypto.randomBytes(12).toString('hex');
}

const freePlanId = '650000000000000000000001';
const premiumPlanId = '650000000000000000000002';
const proArtistPlanId = '650000000000000000000003';

const plans = [
  {
    _id: freePlanId,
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
    },
    createdAt: new Date()
  },
  {
    _id: premiumPlanId,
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
    },
    createdAt: new Date()
  },
  {
    _id: proArtistPlanId,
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
    },
    createdAt: new Date()
  }
];

const defaultHash = bcrypt.hashSync('admin123', 10);
const ownerHash = bcrypt.hashSync('kernel1312', 10);

const adminId = '650000000000000000000101';
const artist1Id = '650000000000000000000102';
const artist2Id = '650000000000000000000103';
const listenerId = '650000000000000000000104';
const slickBowyId = '650000000000000000000105';
const ownerId = '650000000000000000000106';

const ownerSeedUser = {
  _id: ownerId,
  username: 'Bornface Kangombe',
  email: 'bornfacek135@gmail.com',
  password: ownerHash,
  role: 'admin',
  isOwner: true,
  profilePicture: '',
  bio: 'Platform Owner & Administrator',
  plan: premiumPlanId,
  totalStreams: 0,
  totalDownloads: 0,
  totalEarnings: 0,
  frozen: false,
  createdAt: new Date()
};

const users = [
  ownerSeedUser,
  {
    _id: adminId,
    username: 'Bornface Kangombe',
    email: 'bornface@smartplay.com',
    password: defaultHash,
    role: 'admin',
    isOwner: false,
    profilePicture: '',
    bio: 'Platform Administrator',
    plan: premiumPlanId,
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date()
  },
  {
    _id: slickBowyId,
    username: 'Slick Bowy',
    email: 'slickbowy@smartplay.com',
    password: defaultHash,
    role: 'artist',
    profilePicture: '',
    bio: 'Zambian Hip-Hop & Afrobeats Artist — Stay Pure Forever',
    genre: 'hip-hop',
    plan: premiumPlanId,
    totalStreams: 1840,
    totalDownloads: 96,
    totalEarnings: 55.36,
    frozen: false,
    createdAt: new Date()
  },
  {
    _id: artist1Id,
    username: 'Wizzy Sandando',
    email: 'wizzy@smartplay.com',
    password: defaultHash,
    role: 'artist',
    profilePicture: '',
    bio: 'Zambian Afrobeats & Chill producer',
    genre: 'chill',
    plan: freePlanId,
    totalStreams: 420,
    totalDownloads: 18,
    totalEarnings: 10.68,
    frozen: false,
    createdAt: new Date()
  },
  {
    _id: artist2Id,
    username: 'Kabombo Kangombe',
    email: 'kabombo@smartplay.com',
    password: defaultHash,
    role: 'artist',
    profilePicture: '',
    bio: 'Electronic & Party beats',
    genre: 'party',
    plan: freePlanId,
    totalStreams: 310,
    totalDownloads: 12,
    totalEarnings: 7.24,
    frozen: false,
    createdAt: new Date()
  },
  {
    _id: listenerId,
    username: 'Boyd Kangombe',
    email: 'boyd@smartplay.com',
    password: defaultHash,
    role: 'listener',
    profilePicture: '',
    bio: 'Music lover in Lusaka',
    plan: freePlanId,
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date()
  }
];

const featuredUploads = [
  {
    _id: '650000000000000000000301',
    title: 'Nshanakile (feat. T-Low)',
    artist: slickBowyId,
    artistName: 'Slick Bowy feat. T-Low',
    genre: 'chill',
    album: 'Official Audio',
    duration: 215,
    fileUrl: '/public/assets/aistudio/Slick_Bowy_feat_T-Low-Nshanakile_Official_Audio__-_Slick_Bowy_4873b4fb.mp3',
    coverImage: '/backgrounds/bg1.jpg',
    status: 'approved',
    plays: 742,
    downloads: 41,
    revenue: 23.47,
    price: 0.99,
    streamPrice: 0.004,
    baseFreq: 220,
    createdAt: new Date(Date.now() - 100000)
  },
  {
    _id: '650000000000000000000302',
    title: 'Ukulondolola Ukushupa',
    artist: slickBowyId,
    artistName: 'Slick Bowy',
    genre: 'coding',
    album: 'Stay Pure',
    duration: 276,
    fileUrl: '/public/assets/aistudio/Slick_Bowy-Ukulondolola_Ukushupa_-_Slick_Bowy_c422a11f.mp3',
    coverImage: '/backgrounds/bg2.jpg',
    status: 'approved',
    plays: 618,
    downloads: 32,
    revenue: 18.47,
    price: 0.99,
    streamPrice: 0.004,
    baseFreq: 261.63,
    createdAt: new Date(Date.now() - 200000)
  },
  {
    _id: '650000000000000000000303',
    title: 'Under The Rank',
    artist: slickBowyId,
    artistName: 'Slick Bowy',
    genre: 'party',
    album: 'The Hard Way',
    duration: 205,
    fileUrl: '/public/assets/aistudio/Slick_Bowy-Under_The_Rank_Official_Music_Video__-_Slick_Bowy_124b2682.mp3',
    coverImage: '/backgrounds/bg3.jpg',
    status: 'approved',
    plays: 480,
    downloads: 23,
    revenue: 13.42,
    price: 0.99,
    streamPrice: 0.004,
    baseFreq: 293.66,
    createdAt: new Date(Date.now() - 300000)
  }
];

const uploadsDir = path.resolve(__dirname, '../uploads');
const existingMp3s = fs.existsSync(uploadsDir)
  ? fs.readdirSync(uploadsDir).filter(f => f.endsWith('.mp3')).sort()
  : [];

const seedSongMeta = [
  { title: 'Lusaka Nights', artist: artist1Id, artistName: 'Wizzy Sandando', genre: 'chill', album: 'Copperbelt Sessions', plays: 245, downloads: 12, revenue: 6.98, baseFreq: 220, coverImage: '/backgrounds/bg4.jpg' },
  { title: 'Midnight Code', artist: artist2Id, artistName: 'Kabombo Kangombe', genre: 'coding', album: 'Deep Focus', plays: 188, downloads: 7, revenue: 4.25, baseFreq: 261.63, coverImage: '/backgrounds/bg5.jpg' },
  { title: 'Zambezi Flow', artist: artist1Id, artistName: 'Wizzy Sandando', genre: 'workout', album: 'Lusaka Vibes', plays: 175, downloads: 6, revenue: 3.70, baseFreq: 293.66, coverImage: '/backgrounds/bg6.jpg' },
  { title: 'Morning Grace', artist: artist2Id, artistName: 'Kabombo Kangombe', genre: 'worship', album: 'Sunrise', plays: 122, downloads: 5, revenue: 2.99, baseFreq: 329.63, coverImage: '/backgrounds/bg7.jpg' },
  { title: 'Highway Drive', artist: artist1Id, artistName: 'Wizzy Sandando', genre: 'driving', album: 'Open Road', plays: 98, downloads: 3, revenue: 1.89, baseFreq: 392.0, coverImage: '/backgrounds/bg1.jpg' }
];

const podcastSeeds = [
  {
    _id: '650000000000000000000401',
    title: 'Inside Zambia’s New Wave Sound',
    artist: slickBowyId,
    artistName: 'Slick Bowy',
    genre: 'chill',
    album: 'Copperbelt Creator Sessions',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Copperbelt Creator Sessions',
    episodeNumber: 1,
    category: 'Music & Culture',
    description: 'Studio production breakdowns, Lusaka beatmaking stories, and independent artist distribution across Southern Africa.',
    duration: 1840,
    fileUrl: '',
    baseFreq: 196.0,
    coverImage: '/backgrounds/bg4.jpg',
    status: 'approved',
    plays: 312,
    downloads: 18,
    revenue: 10.25,
    price: 0,
    streamPrice: 0.004,
    createdAt: new Date(Date.now() - 400000)
  },
  {
    _id: '650000000000000000000402',
    title: 'Offline-First Audio Engineering for Mobile',
    artist: artist2Id,
    artistName: 'Kabombo Kangombe',
    genre: 'coding',
    album: 'Lusaka DevCast',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Lusaka DevCast',
    episodeNumber: 12,
    category: 'Tech & Coding',
    description: 'Deep dive into IndexedDB caching, Web Audio API equalizers, Service Workers, and low-bandwidth media streaming.',
    duration: 2150,
    fileUrl: '',
    baseFreq: 246.94,
    coverImage: '/backgrounds/bg5.jpg',
    status: 'approved',
    plays: 265,
    downloads: 14,
    revenue: 8.06,
    price: 0,
    streamPrice: 0.004,
    createdAt: new Date(Date.now() - 900000)
  },
  {
    _id: '650000000000000000000403',
    title: 'Tour Life & Live Stage Energy',
    artist: artist1Id,
    artistName: 'Wizzy Sandando',
    genre: 'party',
    album: 'Midnight Radio Talk',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Midnight Radio Talk',
    episodeNumber: 7,
    category: 'Talk & Stories',
    description: 'Unfiltered late-night conversations with DJs, sound engineers, and touring performers from Lusaka to Ndola.',
    duration: 1620,
    fileUrl: '',
    baseFreq: 220.0,
    coverImage: '/backgrounds/bg6.jpg',
    status: 'approved',
    plays: 198,
    downloads: 9,
    revenue: 5.29,
    price: 0,
    streamPrice: 0.004,
    createdAt: new Date(Date.now() - 1500000)
  },
  {
    _id: '650000000000000000000404',
    title: 'Morning Mindset & Creative Focus',
    artist: artist2Id,
    artistName: 'Kabombo Kangombe',
    genre: 'worship',
    album: 'Sunrise Reflections',
    mediaType: 'podcast',
    mimeType: 'audio/wav',
    showName: 'Sunrise Reflections',
    episodeNumber: 4,
    category: 'Faith & Wellness',
    description: 'Guided gratitude, acoustic ambience, and intentional creative habits to start every day grounded.',
    duration: 1380,
    fileUrl: '',
    baseFreq: 293.66,
    coverImage: '/backgrounds/bg7.jpg',
    status: 'approved',
    plays: 149,
    downloads: 8,
    revenue: 4.59,
    price: 0,
    streamPrice: 0.004,
    createdAt: new Date(Date.now() - 2200000)
  }
];

const songs = [
  ...featuredUploads.map(s => ({ mediaType: 'audio', mimeType: 'audio/mpeg', ...s })),
  ...seedSongMeta.map((meta, idx) => {
    const diskFile = existingMp3s[idx];
    return {
      _id: `65000000000000000000020${idx + 1}`,
      title: meta.title,
      artist: meta.artist,
      artistName: meta.artistName,
      genre: meta.genre,
      album: meta.album,
      mediaType: 'audio',
      mimeType: diskFile ? 'audio/mpeg' : 'audio/wav',
      duration: 180,
      fileUrl: diskFile ? `/uploads/${diskFile}` : '',
      baseFreq: meta.baseFreq,
      coverImage: meta.coverImage || '',
      status: 'approved',
      plays: meta.plays,
      downloads: meta.downloads,
      revenue: meta.revenue,
      price: 0.99,
      streamPrice: 0.004,
      createdAt: new Date(Date.now() - (idx + 4) * 3600000)
    };
  }),
  ...podcastSeeds
];

const streamLogs = songs.slice(0, 4).map((song, idx) => ({
  _id: genId(),
  user: listenerId,
  song: song._id,
  artist: song.artist,
  type: 'stream',
  duration: song.duration || 180,
  revenue: 0.004,
  ip: '127.0.0.1',
  createdAt: new Date(Date.now() - idx * 600000)
}));

const deletedSongIds = [];
const deletedSongIdSet = new Set();

function getSongIdVariants(id) {
  const str = String(id || '').trim();
  if (!str) return [];
  const variants = [str];
  if (str.startsWith('660000000000000000000')) {
    variants.push('650000000000000000000' + str.slice('660000000000000000000'.length));
  } else if (str.startsWith('650000000000000000000')) {
    variants.push('660000000000000000000' + str.slice('650000000000000000000'.length));
  }
  return variants;
}

function isSongDeleted(id) {
  const reqSet = getRequestTombstoneSet();
  return getSongIdVariants(id).some(
    (variant) => deletedSongIdSet.has(variant) || Boolean(reqSet && reqSet.has(variant))
  );
}

function getSongs() {
  return songs.filter((s) => s && !isSongDeleted(s._id));
}

function getAllDeletedSongIds() {
  const merged = new Set(deletedSongIds);
  const reqSet = getRequestTombstoneSet();
  if (reqSet) {
    reqSet.forEach((id) => merged.add(id));
  }
  return Array.from(merged);
}

function resolveDeletableUploadPath(urlPath) {
  if (!urlPath || typeof urlPath !== 'string') return '';
  if (
    urlPath.startsWith('/public/assets/') ||
    urlPath.startsWith('/assets/') ||
    urlPath.startsWith('/backgrounds/') ||
    /^https?:\/\//i.test(urlPath)
  ) {
    return '';
  }
  const rootDir = path.resolve(__dirname, '..');
  const resolved = path.resolve(rootDir, urlPath.replace(/^\/+/, ''));
  const uploadsRoot = path.resolve(rootDir, 'uploads');
  const tmpUploadsRoot = path.resolve('/tmp/smartplay-uploads');
  if (
    resolved.startsWith(uploadsRoot + path.sep) ||
    resolved.startsWith(tmpUploadsRoot + path.sep)
  ) {
    return resolved;
  }
  return '';
}

function cleanupSongMediaFiles(targetSongs = [], remainingSongs = songs) {
  const targets = Array.isArray(targetSongs) ? targetSongs : [targetSongs];
  const activeRefs = new Set();
  (remainingSongs || []).forEach((s) => {
    if (!s) return;
    if (s.fileUrl) activeRefs.add(String(s.fileUrl));
    if (s.coverImage) activeRefs.add(String(s.coverImage));
  });

  targets.forEach((song) => {
    if (!song) return;
    [song.fileUrl, song.coverImage].forEach((urlPath) => {
      if (!urlPath || activeRefs.has(String(urlPath))) return;
      const diskPath = resolveDeletableUploadPath(urlPath);
      if (diskPath && fs.existsSync(diskPath)) {
        try {
          fs.unlinkSync(diskPath);
        } catch {}
      }
    });
  });
}

function addDeletedSongIds(ids = []) {
  const added = [];
  (Array.isArray(ids) ? ids : [ids]).forEach((rawId) => {
    const str = String(rawId || '').trim();
    if (!str) return;
    if (!deletedSongIdSet.has(str)) {
      deletedSongIdSet.add(str);
      deletedSongIds.push(str);
      added.push(str);
    }
  });
  if (deletedSongIds.length > 5000) {
    const removed = deletedSongIds.splice(0, deletedSongIds.length - 5000);
    removed.forEach((oldId) => deletedSongIdSet.delete(oldId));
  }
  return added;
}

function stripDeletedSongsFromPlaylists(idSet) {
  if (!idSet || idSet.size === 0) return;
  for (const pl of playlists) {
    if (Array.isArray(pl.songs)) {
      const next = pl.songs.filter((entry) => entry && !idSet.has(String(entry._id || entry.songId || entry)));
      if (next.length !== pl.songs.length) {
        pl.songs = next;
        pl.updatedAt = new Date().toISOString();
      }
    }
  }
}

function deleteSongsPermanently(ids = []) {
  const normalizedIds = Array.from(
    new Set((Array.isArray(ids) ? ids : [ids]).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (normalizedIds.length === 0) return { removedSongs: [], deletedIds: [] };

  const matchSet = new Set();
  normalizedIds.forEach((id) => {
    getSongIdVariants(id).forEach((v) => matchSet.add(v));
  });

  const removedSongs = [];
  for (let i = songs.length - 1; i >= 0; i -= 1) {
    const song = songs[i];
    if (song && matchSet.has(String(song._id))) {
      removedSongs.push(song);
      songs.splice(i, 1);
    }
  }

  addDeletedSongIds(normalizedIds);
  removedSongs.forEach((s) => addDeletedSongIds([String(s._id)]));
  stripDeletedSongsFromPlaylists(deletedSongIdSet);
  cleanupSongMediaFiles(removedSongs, songs);
  saveStore();

  return {
    removedSongs,
    deletedIds: normalizedIds
  };
}

function findSongById(id) {
  if (!id || isSongDeleted(id)) return null;
  let song = songs.find(s => String(s._id) === String(id));
  if (!song && typeof id === 'string' && id.startsWith('660000000000000000000')) {
    const normalized = '650000000000000000000' + id.slice('660000000000000000000'.length);
    if (!isSongDeleted(normalized)) {
      song = songs.find(s => String(s._id) === normalized);
    }
  }
  return song || null;
}

const audioCache = new Map();
function getDemoAudioBuffer(song) {
  const key = song._id;
  if (audioCache.has(key)) return audioCache.get(key);

  const sampleRate = 22050;
  const durationSec = 12;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  const base = song.baseFreq || 261.63;
  const progression = [1, 1.25, 1.5, 1.125];
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.floor(t / 3) % progression.length;
    const f1 = base * progression[chordIdx];
    const f2 = f1 * 1.25;
    const f3 = f1 * 1.5;
    const env = Math.min(1, (t % 3) * 4) * Math.max(0.2, 1 - ((t % 3) / 3) * 0.4);
    const sample = 0.25 * env * (
      Math.sin(2 * Math.PI * f1 * t) * 0.5 +
      Math.sin(2 * Math.PI * f2 * t) * 0.3 +
      Math.sin(2 * Math.PI * f3 * t) * 0.2
    );
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.floor(sample * 32767))), 44 + i * 2);
  }

  audioCache.set(key, buffer);
  return buffer;
}

function sanitizeUser(user, populatePlan = false) {
  if (!user) return null;
  const copy = { ...user };
  delete copy.password;
  if (populatePlan && copy.plan) {
    copy.plan = plans.find(p => p._id === copy.plan) || plans[0];
  }
  return copy;
}

const appSettings = {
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

const subscriptionTransactions = [];
const playlists = [];
const liveStreams = [];

function recordSubscriptionTransaction(tx = {}) {
  if (tx.stripeSessionId && subscriptionTransactions.some((t) => t.stripeSessionId === tx.stripeSessionId)) {
    return subscriptionTransactions.find((t) => t.stripeSessionId === tx.stripeSessionId);
  }
  if (tx.stripeInvoiceId && subscriptionTransactions.some((t) => t.stripeInvoiceId === tx.stripeInvoiceId)) {
    return subscriptionTransactions.find((t) => t.stripeInvoiceId === tx.stripeInvoiceId);
  }
  const entry = {
    _id: genId(),
    user: String(tx.user || ''),
    userEmail: String(tx.userEmail || ''),
    username: String(tx.username || ''),
    plan: String(tx.plan || ''),
    planName: String(tx.planName || 'premium'),
    billingCycle: tx.billingCycle === 'annual' ? 'annual' : 'monthly',
    amount: Number(tx.amount || 0),
    currency: String(tx.currency || 'zmw').toLowerCase(),
    status: tx.status || 'paid',
    stripeSessionId: String(tx.stripeSessionId || ''),
    stripeInvoiceId: String(tx.stripeInvoiceId || ''),
    stripeSubscriptionId: String(tx.stripeSubscriptionId || ''),
    createdAt: tx.createdAt || new Date().toISOString()
  };
  subscriptionTransactions.unshift(entry);
  if (subscriptionTransactions.length > 500) {
    subscriptionTransactions.length = 500;
  }
  saveStore();
  return entry;
}

const BUNDLED_STORE_FILE = path.resolve(__dirname, '.smartplay-store.json');
const STORE_FILE = process.env.VERCEL
  ? '/tmp/smartplay-store.json'
  : BUNDLED_STORE_FILE;

function loadPersistedStore() {
  try {
    const sourceFile = fs.existsSync(STORE_FILE)
      ? STORE_FILE
      : (process.env.VERCEL && fs.existsSync(BUNDLED_STORE_FILE) ? BUNDLED_STORE_FILE : '');
    if (!sourceFile) return;
    const raw = fs.readFileSync(sourceFile, 'utf8');
    if (!raw) return;
    const data = JSON.parse(raw);

    if (Array.isArray(data.users) && data.users.length > 0) {
      const byId = new Map(users.map(u => [u._id, u]));
      data.users.forEach(u => {
        if (u && u._id) byId.set(u._id, u);
      });
      users.length = 0;
      users.push(...byId.values());
    }

    if (Array.isArray(data.deletedSongIds)) {
      deletedSongIds.length = 0;
      deletedSongIdSet.clear();
      addDeletedSongIds(data.deletedSongIds);
    }

    if (Array.isArray(data.songs)) {
      const seenPending = new Set();
      const cleaned = [];
      const persistedIds = new Set();
      for (const s of data.songs) {
        if (!s || !s._id) continue;
        if (isSongDeleted(s._id)) continue;
        persistedIds.add(String(s._id));
        if (s.status === 'pending') {
          const t = String(s.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const a = String(s.artistName || s.artist || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const key = `${t}::${a}`;
          if (seenPending.has(key)) continue;
          seenPending.add(key);
        }
        cleaned.push(s);
      }
      songs.length = 0;
      songs.push(...cleaned);

      if (!Array.isArray(data.deletedSongIds) && Array.isArray(data.activityLogs)) {
        const historicalDeleted = data.activityLogs
          .filter((log) => log && log.action === 'song_deleted' && log.targetId && !persistedIds.has(String(log.targetId)))
          .map((log) => String(log.targetId));
        addDeletedSongIds(historicalDeleted);
      }
    } else if (deletedSongIdSet.size > 0) {
      for (let i = songs.length - 1; i >= 0; i -= 1) {
        if (songs[i] && isSongDeleted(songs[i]._id)) {
          songs.splice(i, 1);
        }
      }
    }

    if (Array.isArray(data.streamLogs)) {
      streamLogs.length = 0;
      streamLogs.push(...data.streamLogs.slice(-500));
    }

    if (Array.isArray(data.activityLogs) && data.activityLogs.length > 0) {
      activityLogs.length = 0;
      activityLogs.push(...data.activityLogs.slice(0, 250));
    }

    if (Array.isArray(data.subscriptionTransactions)) {
      subscriptionTransactions.length = 0;
      subscriptionTransactions.push(...data.subscriptionTransactions.slice(0, 500));
    }

    if (Array.isArray(data.playlists)) {
      playlists.length = 0;
      playlists.push(...data.playlists.slice(0, 500));
      stripDeletedSongsFromPlaylists(deletedSongIdSet);
    }

    if (Array.isArray(data.liveStreams)) {
      liveStreams.length = 0;
      liveStreams.push(
        ...data.liveStreams.slice(0, 100).map((stream) => ({
          ...stream,
          // Server restart resets active socket connections so stale broadcasts close cleanly
          status: stream.status === 'live' ? 'ended' : (stream.status || 'ended'),
          viewerCount: 0,
          endedAt: stream.status === 'live' ? (stream.endedAt || new Date().toISOString()) : stream.endedAt
        }))
      );
    }

    if (data.appSettings && typeof data.appSettings === 'object') {
      Object.assign(appSettings, data.appSettings);
    }
  } catch (err) {
    console.warn('Could not load persisted mock store:', err.message);
  }
}

function saveStore() {
  try {
    const dir = path.dirname(STORE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpFile = `${STORE_FILE}.tmp`;
    const snapshot = {
      users,
      songs,
      deletedSongIds,
      streamLogs: streamLogs.slice(-500),
      activityLogs: activityLogs.slice(0, 250),
      subscriptionTransactions: subscriptionTransactions.slice(0, 500),
      playlists: playlists.slice(0, 500),
      liveStreams: liveStreams.slice(0, 100),
      appSettings,
      savedAt: new Date().toISOString()
    };
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.warn('Could not persist mock store:', err.message);
  }
}

function updateAppSettings(updates = {}) {
  if (typeof updates.siteName === 'string' && updates.siteName.trim()) {
    appSettings.siteName = updates.siteName.trim().slice(0, 60);
  }
  if (typeof updates.announcementBanner === 'string') {
    appSettings.announcementBanner = updates.announcementBanner.trim().slice(0, 240);
  }
  if (typeof updates.allowRegistration === 'boolean') appSettings.allowRegistration = updates.allowRegistration;
  if (typeof updates.allowUploads === 'boolean') appSettings.allowUploads = updates.allowUploads;
  if (typeof updates.autoApproveSongs === 'boolean') appSettings.autoApproveSongs = updates.autoApproveSongs;
  if (typeof updates.maintenanceMode === 'boolean') appSettings.maintenanceMode = updates.maintenanceMode;
  if (updates.streamRate !== undefined && !Number.isNaN(Number(updates.streamRate))) {
    appSettings.streamRate = Math.max(0, Number(updates.streamRate));
  }
  if (updates.downloadRate !== undefined && !Number.isNaN(Number(updates.downloadRate))) {
    appSettings.downloadRate = Math.max(0, Number(updates.downloadRate));
  }
  if (updates.maxUploadSizeMB !== undefined && !Number.isNaN(Number(updates.maxUploadSizeMB))) {
    appSettings.maxUploadSizeMB = Math.max(1, Math.min(200, Math.round(Number(updates.maxUploadSizeMB))));
  }
  appSettings.updatedAt = new Date().toISOString();
  saveStore();
  return { ...appSettings };
}

const activityLogs = [
  {
    _id: genId(),
    action: 'song_approved',
    category: 'songs',
    targetType: 'song',
    targetId: featuredUploads[0]._id,
    targetTitle: featuredUploads[0].title,
    actorId: adminId,
    actorEmail: 'bornface@smartplay.com',
    actorName: 'Bornface Kangombe',
    details: `Approved track "${featuredUploads[0].title}" by ${featuredUploads[0].artistName}`,
    createdAt: new Date(Date.now() - 1800000).toISOString()
  },
  {
    _id: genId(),
    action: 'song_approved',
    category: 'songs',
    targetType: 'song',
    targetId: featuredUploads[1]._id,
    targetTitle: featuredUploads[1].title,
    actorId: adminId,
    actorEmail: 'bornface@smartplay.com',
    actorName: 'Bornface Kangombe',
    details: `Approved track "${featuredUploads[1].title}" by ${featuredUploads[1].artistName}`,
    createdAt: new Date(Date.now() - 3600000).toISOString()
  },
  {
    _id: genId(),
    action: 'settings_updated',
    category: 'settings',
    targetType: 'settings',
    targetId: 'global',
    targetTitle: 'Platform Settings',
    actorId: adminId,
    actorEmail: 'bornface@smartplay.com',
    actorName: 'Bornface Kangombe',
    details: 'Initialized SmartPlay platform configuration',
    createdAt: new Date(Date.now() - 7200000).toISOString()
  }
];

function recordActivityLog({
  action,
  category = 'system',
  targetType = 'system',
  targetId = '',
  targetTitle = '',
  actor = null,
  details = ''
}) {
  const actorUser = actor?.id ? users.find(u => u._id === actor.id) : null;
  const entry = {
    _id: genId(),
    action,
    category,
    targetType,
    targetId: String(targetId || ''),
    targetTitle: String(targetTitle || ''),
    actorId: String(actor?.id || actor?._id || ''),
    actorEmail: actor?.email || actorUser?.email || '',
    actorName: actor?.username || actorUser?.username || (actor?.email ? actor.email.split('@')[0] : 'Admin'),
    details,
    createdAt: new Date().toISOString()
  };
  activityLogs.unshift(entry);
  if (activityLogs.length > 250) {
    activityLogs.length = 250;
  }
  saveStore();
  return entry;
}

function ensureOwnerSeeded() {
  const ownerEmail = 'bornfacek135@gmail.com';
  const existingIdx = users.findIndex(u => (u.email || '').toLowerCase() === ownerEmail);
  let changed = false;
  if (existingIdx === -1) {
    users.unshift({ ...ownerSeedUser });
    changed = true;
  } else {
    const existing = users[existingIdx];
    const hasOwnerPass = existing.password && bcrypt.compareSync('kernel1312', existing.password);
    if (existing.role !== 'admin' || !existing.isOwner || existing.frozen || !hasOwnerPass) {
      users[existingIdx] = {
        ...existing,
        role: 'admin',
        isOwner: true,
        frozen: false,
        password: hasOwnerPass ? existing.password : ownerHash,
        plan: existing.plan || premiumPlanId
      };
      changed = true;
    }
  }
  if (changed) {
    saveStore();
  }
}

const MP3_BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];

function extractAudioMeta(filePath, durationHint = 0) {
  const result = { fileSize: 0, bitRate: 0 };
  try {
    if (!filePath || !fs.existsSync(filePath)) return result;
    const stat = fs.statSync(filePath);
    result.fileSize = stat.size || 0;
    const fd = fs.openSync(filePath, 'r');
    const maxRead = Math.min(stat.size, 65536);
    const buf = Buffer.alloc(maxRead);
    fs.readSync(fd, buf, 0, maxRead, 0);
    fs.closeSync(fd);

    if (maxRead >= 32 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
      const byteRate = buf.readUInt32LE(28);
      if (byteRate > 0) result.bitRate = Math.round((byteRate * 8) / 1000);
    } else {
      let offset = 0;
      if (maxRead >= 10 && buf.toString('ascii', 0, 3) === 'ID3') {
        const tagSize =
          ((buf[6] & 0x7f) << 21) |
          ((buf[7] & 0x7f) << 14) |
          ((buf[8] & 0x7f) << 7) |
          (buf[9] & 0x7f);
        offset = Math.min(maxRead - 4, 10 + tagSize);
      }
      for (let i = Math.max(0, offset); i < maxRead - 3; i++) {
        if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) {
          const versionBits = (buf[i + 1] >> 3) & 0x03;
          const layerBits = (buf[i + 1] >> 1) & 0x03;
          const bitrateIdx = (buf[i + 2] >> 4) & 0x0f;
          if (versionBits === 3 && layerBits === 1 && MP3_BITRATES_V1_L3[bitrateIdx]) {
            result.bitRate = MP3_BITRATES_V1_L3[bitrateIdx];
            break;
          }
        }
      }
    }
    if (!result.bitRate && result.fileSize > 0 && durationHint > 0) {
      result.bitRate = Math.round((result.fileSize * 8) / durationHint / 1000);
    }
  } catch {}
  return result;
}

function enrichSongsAudioMeta() {
  let changed = false;
  songs.forEach((s) => {
    if ((!s.fileSize || !s.bitRate) && s.fileUrl) {
      const rel = s.fileUrl.replace(/^\//, '');
      const candidate = path.resolve(__dirname, '..', rel);
      const meta = extractAudioMeta(candidate, s.duration || 0);
      if (meta.fileSize && !s.fileSize) {
        s.fileSize = meta.fileSize;
        changed = true;
      }
      if (meta.bitRate && !s.bitRate) {
        s.bitRate = meta.bitRate;
        changed = true;
      }
    }
  });
  return changed;
}

loadPersistedStore();
ensureOwnerSeeded();
if (enrichSongsAudioMeta()) {
  saveStore();
}

module.exports = {
  genId,
  freePlanId,
  premiumPlanId,
  proArtistPlanId,
  plans,
  users,
  songs,
  streamLogs,
  appSettings,
  updateAppSettings,
  activityLogs,
  recordActivityLog,
  subscriptionTransactions,
  recordSubscriptionTransaction,
  playlists,
  liveStreams,
  deletedSongIds,
  getSongs,
  getAllDeletedSongIds,
  isSongDeleted,
  addDeletedSongIds,
  deleteSongsPermanently,
  cleanupSongMediaFiles,
  resolveDeletableUploadPath,
  stripDeletedSongsFromPlaylists,
  getSongIdVariants,
  saveStore,
  findSongById,
  getDemoAudioBuffer,
  extractAudioMeta,
  sanitizeUser
};
