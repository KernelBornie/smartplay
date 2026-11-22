require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const {
  requestId, errorHandler, gracefulShutdown, logger, connectDB, validateEnv, isDBConnected, memoryStore
} = require('@smartplay/shared');

process.env.SERVICE_NAME = 'api-gateway';
validateEnv();

const app = express();

app.set('trust proxy', 1);

const PORT = parseInt(process.env.PORT, 10) || 3000;

// ═══════════════ SECURITY ═══════════════
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false
}));

// ═══════════════ CORS ═══════════════
app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-correlation-id'],
  credentials: true
}));

app.options('*', cors());

// ═══════════════ RATE LIMITING ═══════════════
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000,
  max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many requests', code: 'RATE_LIMIT' } }
});
app.use('/api', globalLimiter);
app.use('/auth', globalLimiter);

const authLimiter = rateLimit({
  windowMs: 900000,
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many auth attempts', code: 'AUTH_RATE_LIMIT' } }
});

// ═══════════════ REQUEST ID + LOGGING ═══════════════
app.use(requestId);

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level](`${req.method} ${req.originalUrl} ${res.statusCode}`, {
      requestId: req.requestId, method: req.method, path: req.originalUrl,
      statusCode: res.statusCode, duration: `${duration}ms`, ip: req.ip
    });
  });
  next();
});

// ═══════════════ HEALTH ═══════════════
app.get('/health', require('./routes/health'));

// ═══════════════ BODY PARSING ═══════════════
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// ═══════════════ STATIC UPLOADS ═══════════════
const uploadsDir = path.resolve(__dirname, '../../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// ═══════════════ AUTH ═══════════════
const jwt = require('jsonwebtoken');
const User = require('../../../database/models/User');
const Song = require('../../../database/models/Song');

app.use('/auth', authLimiter, require('./routes/auth'));

// ═══════════════ UPLOAD – direct implementation ═══════════════
const multer = require('multer');
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});
const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: { fileSize: 50 * 1024 * 1024 }
});

app.post('/api/music/songs/upload', authLimiter, uploadMiddleware.fields([
  { name: 'file', maxCount: 1 },
  { name: 'cover', maxCount: 1 }
]), async (req, res) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: { message: 'Please login to upload' } });

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    const { title, genre, album } = req.body;

    if (!title) return res.status(400).json({ success: false, error: { message: 'Title is required' } });
    if (!req.files || !req.files['file'] || !req.files['file'][0]) {
      return res.status(400).json({ success: false, error: { message: 'Audio file is required' } });
    }

    const audioFile = req.files['file'][0];
    const coverFile = req.files['cover'] ? req.files['cover'][0] : null;
    const coverImage = coverFile ? `/uploads/${coverFile.filename}` : '';

    if (!isDBConnected()) {
      const memUser = memoryStore.users.find(u => u._id === decoded.id);
      const artistName = memUser ? memUser.username : 'Unknown Artist';
      const song = {
        _id: memoryStore.genId(),
        title,
        artist: decoded.id,
        artistName,
        genre: genre || 'other',
        album: album || '',
        fileUrl: `/uploads/${audioFile.filename}`,
        coverImage,
        status: 'pending',
        plays: 0,
        downloads: 0,
        revenue: 0,
        price: 0.99,
        streamPrice: 0.004,
        duration: 0,
        createdAt: new Date()
      };
      memoryStore.songs.unshift(song);
      return res.status(201).json({
        success: true,
        message: 'Song uploaded and pending approval',
        data: song
      });
    }

    const dbUser = await User.findById(decoded.id).select('username');
    const artistName = dbUser ? dbUser.username : 'Unknown Artist';

    const song = await Song.create({
      title,
      artist: decoded.id,
      artistName,
      genre: genre || 'other',
      album: album || '',
      fileUrl: `/uploads/${audioFile.filename}`,
      coverImage,
      status: 'pending',
      duration: 0
    });

    logger.info('Song uploaded', { songId: song._id, userId: decoded.id });

    res.status(201).json({
      success: true,
      message: 'Song uploaded and pending approval',
      data: song
    });
  } catch (err) {
    logger.error('Upload error', { error: err.message, stack: err.stack });
    res.status(500).json({
      success: false,
      error: { message: err.message || 'Upload failed' }
    });
  }
});

// ═══════════════ DIRECT SERVICE ROUTES ═══════════════
app.use('/api/music/songs', require('../../music-service/src/routes/songs'));

app.get('/api/stream/:songId', (req, res) => {
  res.redirect(`/api/music/songs/stream/${req.params.songId}`);
});

app.get('/api/analytics/streams', (req, res) => {
  res.json({ success: true, data: isDBConnected() ? [] : memoryStore.streamLogs, requestId: req.requestId });
});

app.get('/api/analytics/top-songs', (req, res) => {
  const top = [...memoryStore.songs].sort((a, b) => b.plays - a.plays).slice(0, 10);
  res.json({ success: true, data: top, requestId: req.requestId });
});

app.get('/api/analytics/summary', (req, res) => {
  res.json({
    success: true,
    data: {
      totalStreams: memoryStore.streamLogs.length,
      totalUsers: memoryStore.users.length,
      totalSongs: memoryStore.songs.length
    },
    requestId: req.requestId
  });
});

// ═══════════════ ADMIN ROUTES ═══════════════
app.use('/admin', require('./routes/admin'));

// ═══════════════ FRONTEND STATIC + SPA FALLBACK ═══════════════
const webDistDir = path.resolve(__dirname, '../../../apps/web/dist');
if (fs.existsSync(webDistDir)) {
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/auth') || req.path.startsWith('/admin') || req.path.startsWith('/uploads') || req.path === '/health') {
      return next();
    }
    res.sendFile(path.join(webDistDir, 'index.html'));
  });
}

// ═══════════════ MONGOOSE OFFLINE FALLBACK + ERROR HANDLER ═══════════════
app.use((err, req, res, next) => {
  if (err && (err.name === 'MongooseError' || err.name === 'MongoNetworkError' || (err.message && err.message.includes('buffering timed out')))) {
    logger.warn('Database offline — returning graceful fallback', { path: req.originalUrl });
    if (req.method === 'GET') {
      return res.json({ success: true, data: req.path.endsWith('s') ? [] : {} });
    }
    return res.status(503).json({ success: false, error: { message: 'Service temporarily unavailable (database offline)' } });
  }
  next(err);
});

app.use(errorHandler);

// ═══════════════ START ═══════════════
async function start() {
  try {
    await connectDB();
    const server = app.listen(PORT, '0.0.0.0', () => {
      logger.info('API Gateway started', { port: PORT, env: process.env.NODE_ENV || 'development' });
    });
    gracefulShutdown(server, { timeout: 15000 });
  } catch (err) {
    logger.error('Failed to start API Gateway', { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

if (require.main === module) {
  start();
}

module.exports = app;