const bcrypt = require('bcryptjs');
const crypto = require('crypto');

function genId() {
  return crypto.randomBytes(12).toString('hex');
}

const defaultHash = bcrypt.hashSync('admin123', 10);

const plans = [
  {
    _id: '660000000000000000000001',
    name: 'free',
    price: 0,
    features: {
      streamingQuality: '128kbps',
      downloadEnabled: false,
      uploadLimit: 0,
      adFree: false,
      offlineMode: false,
      analyticsAccess: false
    },
    createdAt: new Date('2026-01-01T00:00:00Z')
  },
  {
    _id: '660000000000000000000002',
    name: 'premium',
    price: 9.99,
    features: {
      streamingQuality: '320kbps',
      downloadEnabled: true,
      uploadLimit: 50,
      adFree: true,
      offlineMode: true,
      analyticsAccess: true
    },
    createdAt: new Date('2026-01-01T00:00:00Z')
  }
];

const users = [
  {
    _id: '660000000000000000000101',
    username: 'Bornface Kangombe',
    email: 'bornface@smartplay.com',
    password: defaultHash,
    role: 'admin',
    profilePicture: '/uploads/profiles/profile-1778836690289.jpeg',
    bio: 'SmartPlay Platform Administrator',
    plan: plans[1]._id,
    planExpiresAt: new Date('2027-01-01T00:00:00Z'),
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date('2026-01-02T00:00:00Z')
  },
  {
    _id: '660000000000000000000102',
    username: 'Wizzy Sandando',
    email: 'wizzy@smartplay.com',
    password: defaultHash,
    role: 'artist',
    profilePicture: '/uploads/profiles/profile-1778839395314.jpeg',
    bio: 'Zambian Afro-pop & Chill Vibes artist',
    genre: 'chill',
    plan: plans[1]._id,
    planExpiresAt: new Date('2027-01-01T00:00:00Z'),
    totalStreams: 412,
    totalDownloads: 38,
    totalEarnings: 20.65,
    frozen: false,
    createdAt: new Date('2026-01-03T00:00:00Z')
  },
  {
    _id: '660000000000000000000103',
    username: 'Laverty Lubinda',
    email: 'laverty@smartplay.com',
    password: defaultHash,
    role: 'artist',
    profilePicture: '',
    bio: 'Electronic & Coding Beats producer',
    genre: 'coding',
    plan: plans[0]._id,
    totalStreams: 285,
    totalDownloads: 19,
    totalEarnings: 10.64,
    frozen: false,
    createdAt: new Date('2026-01-04T00:00:00Z')
  },
  {
    _id: '660000000000000000000104',
    username: 'Boyd Kangombe',
    email: 'boyd@smartplay.com',
    password: defaultHash,
    role: 'listener',
    profilePicture: '',
    bio: 'Music enthusiast',
    plan: plans[0]._id,
    totalStreams: 0,
    totalDownloads: 0,
    totalEarnings: 0,
    frozen: false,
    createdAt: new Date('2026-01-05T00:00:00Z')
  }
];

const songs = [
  {
    _id: '660000000000000000000201',
    title: 'Lusaka Sunset',
    artist: users[1]._id,
    artistName: 'Wizzy Sandando',
    genre: 'chill',
    album: 'Copperbelt Nights',
    duration: 214,
    fileUrl: '/uploads/1778815369444-349905646.mp3',
    coverImage: '',
    status: 'approved',
    plays: 184,
    downloads: 16,
    revenue: 8.74,
    price: 0.99,
    streamPrice: 0.004,
    createdAt: new Date('2026-02-01T10:00:00Z')
  },
  {
    _id: '660000000000000000000202',
    title: 'Midnight Code',
    artist: users[2]._id,
    artistName: 'Laverty Lubinda',
    genre: 'coding',
    album: 'Deep Focus',
    duration: 196,
    fileUrl: '/uploads/1778819271882-48228677.mp3',
    coverImage: '',
    status: 'approved',
    plays: 152,
    downloads: 12,
    revenue: 6.61,
    price: 0.99,
    streamPrice: 0.004,
    createdAt: new Date('2026-02-05T12:00:00Z')
  },
  {
    _id: '660000000000000000000203',
    title: 'Zed Party Anthem',
    artist: users[1]._id,
    artistName: 'Wizzy Sandando',
    genre: 'party',
    album: 'Weekend Energy',
    duration: 245,
    fileUrl: '/uploads/1778841410597-741990727.mp3',
    coverImage: '',
    status: 'approved',
    plays: 228,
    downloads: 22,
    revenue: 11.91,
    price: 0.99,
    streamPrice: 0.004,
    createdAt: new Date('2026-02-10T15:00:00Z')
  },
  {
    _id: '660000000000000000000204',
    title: 'Morning Praise',
    artist: users[2]._id,
    artistName: 'Laverty Lubinda',
    genre: 'worship',
    album: 'Grace Sessions',
    duration: 203,
    fileUrl: '/uploads/1778841934353-419900869.mp3',
    coverImage: '',
    status: 'approved',
    plays: 133,
    downloads: 7,
    revenue: 4.03,
    price: 0.99,
    streamPrice: 0.004,
    createdAt: new Date('2026-02-14T08:00:00Z')
  },
  {
    _id: '660000000000000000000205',
    title: 'Highway Drive',
    artist: users[1]._id,
    artistName: 'Wizzy Sandando',
    genre: 'driving',
    album: 'Open Road',
    duration: 189,
    fileUrl: '/uploads/1778842335687-894975925.mp3',
    coverImage: '',
    status: 'approved',
    plays: 97,
    downloads: 5,
    revenue: 2.89,
    price: 0.99,
    streamPrice: 0.004,
    createdAt: new Date('2026-02-18T18:00:00Z')
  }
];

const streamLogs = [
  {
    _id: genId(),
    user: users[3]._id,
    song: songs[0]._id,
    artist: users[1]._id,
    type: 'stream',
    revenue: 0.004,
    ip: '127.0.0.1',
    createdAt: new Date('2026-02-20T09:00:00Z')
  },
  {
    _id: genId(),
    user: users[3]._id,
    song: songs[2]._id,
    artist: users[1]._id,
    type: 'stream',
    revenue: 0.004,
    ip: '127.0.0.1',
    createdAt: new Date('2026-02-20T10:30:00Z')
  }
];

function hydrateUser(u) {
  if (!u) return null;
  const { password, ...safe } = u;
  const planObj = plans.find(p => p._id === String(u.plan)) || plans[0];
  return { ...safe, plan: planObj };
}

module.exports = {
  genId,
  plans,
  users,
  songs,
  streamLogs,
  hydrateUser
};
