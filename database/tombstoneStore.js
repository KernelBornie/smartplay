const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

const COOKIE_NAME = 'smartplay_deleted_songs';
const HEADER_NAME = 'x-smartplay-tombstones';
const MAX_TOMBSTONES = 200;

const requestTombstoneStorage = new AsyncLocalStorage();

function getTombstoneSecret() {
  return process.env.JWT_SECRET || 'dev-secret';
}

function normalizeDeletedIds(ids = []) {
  const unique = [];
  const seen = new Set();
  const list = Array.isArray(ids) ? ids : [ids];
  for (const raw of list) {
    const id = String(raw || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  return unique.length > MAX_TOMBSTONES ? unique.slice(unique.length - MAX_TOMBSTONES) : unique;
}

function expandVariants(id) {
  const str = String(id || '').trim();
  if (!str) return [];
  const out = [str];
  if (str.startsWith('660000000000000000000')) {
    out.push('650000000000000000000' + str.slice('660000000000000000000'.length));
  } else if (str.startsWith('650000000000000000000')) {
    out.push('660000000000000000000' + str.slice('650000000000000000000'.length));
  }
  return out;
}

function signDeletedSongIds(ids = []) {
  const cleanIds = normalizeDeletedIds(ids);
  if (cleanIds.length === 0) return '';
  const payloadB64 = Buffer.from(JSON.stringify({ v: 1, d: cleanIds }), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getTombstoneSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySignedTombstones(token) {
  if (!token || typeof token !== 'string') return [];
  const parts = token.trim().split('.');
  if (parts.length !== 2) return [];
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return [];

  try {
    const expectedSig = crypto
      .createHmac('sha256', getTombstoneSecret())
      .update(payloadB64)
      .digest('base64url');
    const actualBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return [];
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !Array.isArray(parsed.d)) return [];
    return normalizeDeletedIds(parsed.d);
  } catch {
    return [];
  }
}

function parseCookieHeader(cookieHeader = '') {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  cookieHeader.split(';').forEach((part) => {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) return;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) return;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  });
  return out;
}

function extractRequestTombstones(req) {
  if (!req || !req.headers) return [];
  const merged = new Set();
  const cookies = parseCookieHeader(req.headers.cookie || '');
  const cookieToken = cookies[COOKIE_NAME];
  const headerToken = req.headers[HEADER_NAME];

  if (cookieToken) {
    verifySignedTombstones(cookieToken).forEach((id) => merged.add(id));
  }
  if (headerToken && typeof headerToken === 'string') {
    verifySignedTombstones(headerToken).forEach((id) => merged.add(id));
  }
  return Array.from(merged);
}

function runWithRequestTombstones(ids, fn) {
  const set = new Set();
  (Array.isArray(ids) ? ids : []).forEach((id) => {
    expandVariants(id).forEach((v) => set.add(v));
  });
  return requestTombstoneStorage.run(set, fn);
}

function getRequestTombstoneSet() {
  return requestTombstoneStorage.getStore() || null;
}

function attachTombstoneCookie(req, res, ids = []) {
  const mergedIds = normalizeDeletedIds([
    ...(Array.isArray(req?.signedDeletedIds) ? req.signedDeletedIds : []),
    ...(Array.isArray(ids) ? ids : [])
  ]);
  if (mergedIds.length === 0) return '';
  const token = signDeletedSongIds(mergedIds);
  if (!token) return '';

  res.setHeader(HEADER_NAME, token);
  const isHttps = Boolean(
    req?.secure ||
    String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https'
  );
  const cookieParts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=2592000'
  ];
  if (isHttps) {
    cookieParts.push('Secure');
  }
  const serialized = cookieParts.join('; ');
  const prev = res.getHeader('Set-Cookie');
  if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, serialized]);
  } else if (prev) {
    res.setHeader('Set-Cookie', [String(prev), serialized]);
  } else {
    res.setHeader('Set-Cookie', serialized);
  }
  return token;
}

module.exports = {
  COOKIE_NAME,
  HEADER_NAME,
  signDeletedSongIds,
  verifySignedTombstones,
  extractRequestTombstones,
  runWithRequestTombstones,
  getRequestTombstoneSet,
  attachTombstoneCookie
};
