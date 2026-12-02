const mongoose = require('mongoose');
const { isDBConnected } = require('@smartplay/shared');

function healthHandler(req, res) {
  const dbState = mongoose.connection.readyState;
  const states = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting', 99: 'uninitialized' };
  const dbStatus = states[dbState] || 'unknown';
  const dbConnected = isDBConnected();

  res.status(200).json({
    success: true,
    service: 'api-gateway',
    timestamp: new Date().toISOString(),
    requestId: req.requestId,
    uptime: Math.floor(process.uptime()),
    database: {
      status: dbConnected ? dbStatus : 'in-memory',
      connected: dbConnected,
      host: mongoose.connection.host || null,
      name: mongoose.connection.name || null
    }
  });
}

module.exports = healthHandler;