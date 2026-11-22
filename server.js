require('dotenv').config();

const express = require('express');
const { connectDB, logger, gracefulShutdown } = require('./packages/shared');

const app = express();

connectDB().then((conn) => {
  if (conn) {
    logger.info('Database connection established from server.js');
  }
}).catch(err => {
  logger.warn('MongoDB unavailable from server.js — using in-memory fallback', { error: err.message });
});

const gatewayApp = require('./services/api-gateway/src/index');
app.use(gatewayApp);

const PORT = parseInt(process.env.PORT, 10) || 3000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`SmartPlay running on http://0.0.0.0:${PORT}`);
});
gracefulShutdown(server, { timeout: 15000 });