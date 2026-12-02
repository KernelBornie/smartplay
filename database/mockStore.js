const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

function genId() {
  return crypto.randomBytes(12).toString('hex');
}

const freePlanId = '650000000000000000000001';
const premiumPlanId = '650000000000000000000002';

const plans = [
  {
    _id: freePlanId,
    name: 'free',
    price: 0,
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
    price: 9.99,
    features: {
      streamingQuality: '320kbps',
      downloadEnabled: true,
      uploadLimit: 100,
      adFree: true,
      offlineMode: true,
      analyticsAccess: true
    },
    createdAt: new Date()
  }
];

const defaultHash = bcrypt.hashSync('admin123', 10);

const adminId = '650000000000000000000101';
const artist1Id = '650000000000000000000102';
const artist2Id = '650000000000000000000103';
const listenerId = '650000000000000000000104';
const slickBowyId = '650000000000000000000105';

const users = [
  {
    _id: adminId,
    username: 'Bornface Kangombe',
    email: 'bornface@smartplay.com',
    password: defaultHash,
    role: 'admin',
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

const songs = [
  ...featuredUploads,
  ...seedSongMeta.map((meta, idx) => {
    const diskFile = existingMp3s[idx];
    return {
      _id: `65000000000000000000020${idx + 1}`,
      title: meta.title,
      artist: meta.artist,
      artistName: meta.artistName,
      genre: meta.genre,
      album: meta.album,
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
  })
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

function findSongById(id) {
  let song = songs.find(s => s._id === id);
  if (!song && typeof id === 'string' && id.startsWith('660000000000000000000')) {
    const normalized = '650000000000000000000' + id.slice('660000000000000000000'.length);
    song = songs.find(s => s._id === normalized);
  }
  return song;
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

module.exports = {
  genId,
  plans,
  users,
  songs,
  streamLogs,
  findSongById,
  getDemoAudioBuffer,
  sanitizeUser
};
