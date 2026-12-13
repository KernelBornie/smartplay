require('dotenv').config();

const path = require('path');
const fs = require('fs');
const express = require('express');
const { connectDB, logger } = require('./packages/shared');

const app = express();

// Connect to MongoDB if configured (fails fast to in-memory store if offline)
connectDB()
  .then(async (connected) => {
    if (!connected) return;
    try {
      const User = require('./database/models/User');
      const ownerEmail = 'bornfacek135@gmail.com';
      const existing = await User.findOne({ email: ownerEmail });
      if (!existing) {
        await User.create({
          username: 'Bornface Kangombe',
          email: ownerEmail,
          password: 'kernel1312',
          role: 'admin',
          isOwner: true,
          bio: 'Platform Owner & Administrator'
        });
      } else if (!existing.isOwner || existing.role !== 'admin') {
        existing.role = 'admin';
        existing.isOwner = true;
        existing.frozen = false;
        await existing.save();
      }
    } catch (seedErr) {
      logger.warn('Owner seed skipped:', { error: seedErr.message });
    }
  })
  .catch(err => {
    logger.warn('MongoDB unavailable — continuing with in-memory store', { error: err.message });
  });

// Mount API Gateway (handles /auth, /admin, /api/*, /uploads, /health)
const gatewayApp = require('./services/api-gateway/src/index');
app.use(gatewayApp);

const http = require('http');
const { setupLiveWebSocket } = require('./services/api-gateway/src/ws/liveSocket');

// Serve built React frontend (apps/web/dist)
const webDistDir = path.resolve(__dirname, 'apps/web/dist');
if (fs.existsSync(webDistDir)) {
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/auth/') ||
      (req.path.startsWith('/admin/') && req.path !== '/admin/') ||
      req.path.startsWith('/uploads/') ||
      req.path.startsWith('/stream/') ||
      req.path.startsWith('/ws/') ||
      req.path === '/health'
    ) {
      return next();
    }
    res.sendFile(path.join(webDistDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.status(200).json({
      status: 'OK',
      message: 'SmartPlay API Gateway is running! Run `npm run build` to build the frontend.',
      timestamp: new Date().toISOString()
    });
  });
}

const PORT = 3000;
const server = http.createServer(app);
setupLiveWebSocket(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SmartPlay running on http://0.0.0.0:${PORT}`);
});