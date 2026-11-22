const REQUIRED_VARS = ['MONGODB_URI', 'MONGODB_DB', 'JWT_SECRET'];

function validateEnv() {
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'dev-secret';
  }
  const missing = REQUIRED_VARS.filter(v => !process.env[v]);
  if (missing.length > 0) {
    console.warn(`[SmartPlay] Missing env vars (${missing.join(', ')}) — using local defaults / in-memory fallback.`);
  }
}

module.exports = { validateEnv };