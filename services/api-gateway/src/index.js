require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');
const {
  requestId, errorHandler, gracefulShutdown, logger, connectDB, validateEnv
} = require('@smartplay/shared');

process.env.SERVICE_NAME = 'api-gateway';
validateEnv();

const app = express();

app.set('trust proxy', 1);

const PORT = parseInt(process.env.PORT, 10) || 3000;

// ═══════════════ SECURITY ═══════════════
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false
}));

// ═══════════════ CORS – allows Vercel + local dev ═══════════════
app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (origin.endsWith('.vercel.app')) return callback(null, true);
    if (origin.match(/^https?:\/\/localhost(:\d+)?$/)) return callback(null, true);
    callback(new Error('Blocked by CORS: ' + origin));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-correlation-id'],
  credentials: true
}));

// Handle preflight for all routes
app.options('*', cors());

// ═══════════════ RATE LIMITING ═══════════════
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000,
  max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many requests', code: 'RATE_LIMIT' } }
});
app.use(globalLimiter);

const authLimiter = rateLimit({
  windowMs: 900000,
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 20,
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

// ═══════════════ AUTH – direct implementation ═══════════════
const jwt = require('jsonwebtoken');
const User = require('../../../database/models/User');
const Plan = require('../../../database/models/Plan');

app.use('/auth', authLimiter, require('./routes/auth'));

// ═══════════════ UPLOAD – direct implementation ═══════════════
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Song = require('../../../database/models/Song');
const User = require('../../../database/models/User');

const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.resolve(__dirname, '../../../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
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
]), async (req, res, next) => {
  try {
    console.log('Upload request received:', { body: req.body, files: req.files });
    
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: { message: 'Please login to upload' } });
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    const { title, genre, album } = req.body;
    
    if (!title) return res.status(400).json({ success: false, error: { message: 'Title is required' } });
    if (!req.files || !req.files['file'] || !req.files['file'][0]) {
      return res.status(400).json({ success: false, error: { message: 'Audio file is required' } });
    }

    const dbUser = await User.findById(decoded.id).select('username');
    const artistName = dbUser ? dbUser.username : 'Unknown Artist';

    const audioFile = req.files['file'][0];
    const coverFile = req.files['cover'] ? req.files['cover'][0] : null;
    const coverImage = coverFile ? `/uploads/${coverFile.filename}` : '';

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
    console.error('Upload error:', err);
    logger.error('Upload error', { error: err.message, stack: err.stack });
    res.status(500).json({ 
      success: false, 
      error: { message: err.message || 'Upload failed' } 
    });
  }
});

// ═══════════════ SERVICE PROXIES ═══════════════
app.use('/api/music', createProxyMiddleware({
  target: process.env.MUSIC_SERVICE_URL || 'http://localhost:3002',
  changeOrigin: true,
  pathRewrite: { '^/api/music': '' },
  proxyTimeout: 30000, timeout: 30000,
  filter: (pathname, req) => {
    // Exclude upload route since it's handled directly in the gateway
    return !pathname.startsWith('/api/music/songs/upload');
  },
  on: {
    proxyReq: (proxyReq, req) => { if (req.requestId) proxyReq.setHeader('x-request-id', req.requestId); },
    error: (err, req, res) => {
      if (!res.headersSent) res.status(502).json({ success: false, error: { message: 'Music service unavailable' } });
    }
  }
}));

app.use('/api/stream', createProxyMiddleware({
  target: process.env.STREAM_SERVICE_URL || 'http://localhost:3003',
  changeOrigin: true,
  pathRewrite: { '^/api/stream': '' },
  proxyTimeout: 30000, timeout: 30000,
  on: {
    proxyReq: (proxyReq, req) => { if (req.requestId) proxyReq.setHeader('x-request-id', req.requestId); },
    error: (err, req, res) => {
      if (!res.headersSent) res.status(502).json({ success: false, error: { message: 'Stream service unavailable' } });
    }
  }
}));

app.use('/api/analytics', createProxyMiddleware({
  target: process.env.ANALYTICS_SERVICE_URL || 'http://localhost:3004',
  changeOrigin: true,
  pathRewrite: { '^/api/analytics': '' },
  proxyTimeout: 30000, timeout: 30000,
  on: {
    proxyReq: (proxyReq, req) => { if (req.requestId) proxyReq.setHeader('x-request-id', req.requestId); },
    error: (err, req, res) => {
      if (!res.headersSent) res.status(502).json({ success: false, error: { message: 'Analytics service unavailable' } });
    }
  }
}));

// ═══════════════ ADMIN ROUTES ═══════════════
app.use('/admin', require('./routes/admin'));

// ═══════════════ ERROR HANDLER ═══════════════
app.use(errorHandler);

// ═══════════════ START ═══════════════
async function start() {
  try {
    await connectDB();
    logger.info('Database connection established');
    const server = app.listen(PORT, '0.0.0.0', () => {
      logger.info(`API Gateway started`, { port: PORT, env: process.env.NODE_ENV });
    });
    gracefulShutdown(server, { timeout: 15000 });
  } catch (err) {
    logger.error('Failed to start API Gateway', { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

// Only auto‑start when run directly (not when imported by server.js)
if (require.main === module) {
  start();
}

module.exports = app;