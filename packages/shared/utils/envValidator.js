function validateEnv() {
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'dev-secret';
    console.warn('[AI Studio] JWT_SECRET not set — using development fallback secret');
  }
  if (!process.env.MONGODB_DB) {
    process.env.MONGODB_DB = 'smartplay';
  }
  if (!process.env.MONGODB_URI) {
    console.warn('[AI Studio] MONGODB_URI not set — running with in-memory data store');
  }
}

module.exports = { validateEnv };