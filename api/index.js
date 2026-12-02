const { connectDB, logger } = require('../packages/shared');
const gatewayApp = require('../services/api-gateway/src/index');

let dbInitPromise = null;

module.exports = async (req, res) => {
  if (!dbInitPromise) {
    dbInitPromise = connectDB().catch(err => {
      logger.warn('MongoDB unavailable on Vercel — using in-memory store', { error: err.message });
    });
  }
  await dbInitPromise;
  return gatewayApp(req, res);
};
