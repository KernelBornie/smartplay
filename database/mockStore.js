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

const uploadsDir = path.resolve(__dirname, '../uploads');
const existingMp3s = fs.existsSync(uploadsDir)
  ? fs.readdirSync(uploadsDir).filter(f => f.endsWith('.mp3')).sort()
  : [];

const seedSongMeta = [
  { title: 'Lusaka Nights', artist: artist1Id, artistName: 'Wizzy Sandando', genre: 'chill', album: 'Copperbelt Sessions', plays: 245, downloads: 12, revenue: 6.98, baseFreq: 220 },
  { title: 'Midnight Code', artist: artist2Id, artistName: 'Kabombo Kangombe', genre: 'coding', album: 'Deep Focus', plays: 188, downloads: 7, revenue: 4.25, baseFreq: 261.63 },
  { title: 'Zambezi Flow', artist: artist1Id, artistName: 'Wizzy Sandando', genre: 'party', album: 'Lusaka Vibes', plays: 175, downloads: 6, revenue: 3.70, baseFreq: 293.66 },
  { title: 'Morning Grace', artist: artist2Id, artistName: 'Kabombo Kangombe', genre: 'worship', album: 'Sunrise', plays: 122, downloads: 5, revenue: 2.99, baseFreq: 329.63 },
  { title: 'Highway Drive', artist: artist1Id, artistName: 'Wizzy Sandando', genre: 'driving', album: 'Open Road', plays: 98, downloads: 3, revenue: 1.89, baseFreq: 392.0 }
];

const songs = seedSongMeta.map((meta, idx) => {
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
    coverImage: '',
    status: 'approved',
    plays: meta.plays,
    downloads: meta.downloads,
    revenue: meta.revenue,
    price: 0.99,
    streamPrice: 0.004,
    createdAt: new Date(Date.now() - idx * 3600000)
  };
});

const streamLogs = songs.slice(0, 3).map((song, idx) => ({
  _id: genId(),
  user: listenerId,
  song: song._id,
  artist: song.artist,
  type: 'stream',
  duration: 180,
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

// Generate a valid 12-second 16-bit PCM WAV buffer for seeded tracks when MP3 files are absent on disk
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
  buffer.writeUInt32LE(16, 16); // PCM
  buffer.writeUInt16LE(1, 20);  // linear PCM
  buffer.writeUInt16LE(1, 22);  // mono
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
