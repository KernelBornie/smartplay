require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });

const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const {
  requestId, errorHandler, gracefulShutdown, logger, connectDB, validateEnv, isDBConnected
} = require('@smartplay/shared');

process.env.SERVICE_NAME = 'api-gateway';
validateEnv();

const app = express();

app.set('trust proxy', 1);

const PORT = 3000;

// ═══════════════ SECURITY ═══════════════
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false
}));

const {
  extractRequestTombstones,
  runWithRequestTombstones
} = require('../../../database/tombstoneStore');

// ═══════════════ CORS ═══════════════
app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-correlation-id', 'stripe-signature', 'x-smartplay-tombstones'],
  exposedHeaders: ['x-smartplay-tombstones'],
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
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX, 10) || 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many auth attempts', code: 'AUTH_RATE_LIMIT' } }
});

// ═══════════════ REQUEST ID + TOMBSTONES + LOGGING ═══════════════
app.use(requestId);

app.use((req, res, next) => {
  const signedDeletedIds = extractRequestTombstones(req);
  req.signedDeletedIds = signedDeletedIds;
  runWithRequestTombstones(signedDeletedIds, next);
});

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

// ═══════════════ STATIC UPLOADS & SEEDED AUDIO ═══════════════
const uploadsDir = process.env.VERCEL
  ? '/tmp/smartplay-uploads'
  : path.resolve(__dirname, '../../../uploads');
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch {}
app.use('/uploads', express.static(uploadsDir));

const aistudioAssetsDir = path.resolve(__dirname, '../../../public/assets/aistudio');
if (fs.existsSync(aistudioAssetsDir)) {
  app.use('/assets/aistudio', express.static(aistudioAssetsDir));
}

// ═══════════════ STRIPE WEBHOOK (raw body required BEFORE express.json) ═══════════════
const subscriptionsRouter = require('./routes/subscriptions');
app.post('/api/subscriptions/webhook', express.raw({ type: 'application/json' }), subscriptionsRouter.handleStripeWebhook);

// ═══════════════ BODY PARSING ═══════════════
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// ═══════════════ AUTH ═══════════════
app.use('/auth', authLimiter, require('./routes/auth'));

// ═══════════════ SUBSCRIPTIONS & BILLING ═══════════════
app.use('/api/subscriptions', subscriptionsRouter);

// ═══════════════ MUSIC, PODCASTS & LIVE ROUTES (mounted directly for single-port AI Studio runtime) ═══════════════
const songsRouter = require('../../music-service/src/routes/songs');
app.use('/api/music/songs', songsRouter);
app.use('/api/podcasts', require('./routes/podcasts'));
app.use('/api/live', require('./routes/live'));

// Direct alias for /stream/:id used by PlayerPage
app.get('/stream/:id', (req, res, next) => {
  req.url = `/stream/${req.params.id}`;
  songsRouter(req, res, next);
});

app.get('/api/stream/:songId', (req, res) => {
  res.json({ success: true, message: 'Streaming endpoint', songId: req.params.songId, requestId: req.requestId });
});

app.get('/api/analytics/streams', (req, res) => {
  const mockStore = require('../../../database/mockStore');
  res.json({ success: true, data: isDBConnected() ? [] : mockStore.streamLogs, requestId: req.requestId });
});

app.get('/api/analytics/top-songs', (req, res) => {
  const mockStore = require('../../../database/mockStore');
  const top = mockStore.getSongs().slice().sort((a, b) => b.plays - a.plays).slice(0, 10);
  res.json({ success: true, data: isDBConnected() ? [] : top, requestId: req.requestId });
});

app.get('/api/analytics/summary', (req, res) => {
  const mockStore = require('../../../database/mockStore');
  const activeSongs = mockStore.getSongs();
  res.json({
    success: true,
    data: {
      totalStreams: isDBConnected() ? 0 : activeSongs.reduce((a, s) => a + s.plays, 0),
      totalUsers: isDBConnected() ? 0 : mockStore.users.length,
      totalSongs: isDBConnected() ? 0 : activeSongs.length
    },
    requestId: req.requestId
  });
});

// ═══════════════ ADMIN ROUTES ═══════════════
app.use('/admin', require('./routes/admin'));

// ═══════════════ MONGOOSE OFFLINE FALLBACK & ERROR HANDLER ═══════════════
app.use((err, req, res, next) => {
  if (
    err &&
    (err.name === 'MongooseError' ||
      err.name === 'MongoNetworkError' ||
      (err.message && err.message.includes('buffering timed out')))
  ) {
    logger.warn('[AI Studio] Database offline — returning mock empty response', { path: req.path });
    if (req.method === 'GET') {
      return res.json({ success: true, data: req.path.endsWith('s') || req.path.endsWith('s/') ? [] : {} });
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
      logger.info(`API Gateway started`, { port: PORT, env: process.env.NODE_ENV });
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