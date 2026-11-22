const mongoose = require('mongoose');
const logger = require('../logger');

mongoose.set('bufferCommands', false);

let connection = null;

async function connectDB(options = {}) {
  const uri = options.uri || process.env.MONGODB_URI;
  const dbName = options.dbName || process.env.MONGODB_DB || 'smartplay';

  if (!uri) {
    logger.warn('No MONGODB_URI configured — running with in-memory fallback');
    return null;
  }

  const mongooseOptions = {
    dbName,
    family: 4,
    maxPoolSize: 10,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 3000,
    heartbeatFrequencyMS: 10000,
    retryWrites: true,
    w: 'majority'
  };

  try {
    logger.info('Connecting to MongoDB');
    connection = await mongoose.connect(uri, mongooseOptions);
    logger.info('MongoDB connected', {
      host: connection.connection.host,
      port: connection.connection.port,
      name: connection.connection.name
    });

    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error', { error: err.message });
    });
    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });
    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected');
    });

    return connection;
  } catch (err) {
    logger.warn('MongoDB not connected — running with in-memory fallback', { error: err.message });
    connection = null;
    return null;
  }
}

function isDBConnected() {
  return mongoose.connection.readyState === 1;
}

function getConnection() {
  if (!connection || mongoose.connection.readyState !== 1) {
    throw new Error('Database not connected. Call connectDB() first.');
  }
  return connection;
}

async function disconnectDB() {
  if (connection && mongoose.connection.readyState === 1) {
    await mongoose.connection.close(false);
    logger.info('MongoDB connection closed');
  }
}

module.exports = { connectDB, getConnection, disconnectDB, isDBConnected };