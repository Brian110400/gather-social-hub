import { getSetting, setSetting } from './db.js';
import { hashPassword, verifyPassword, signSessionToken, verifySessionToken } from './crypto.js';

const COOKIE_NAME = 'gather_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function getAuthConfig() {
  return getSetting('auth', { enabled: false, username: null, passwordHash: null });
}

export function isRequestAuthenticated(req) {
  const cfg = getAuthConfig();
  if (!cfg.enabled) return true;
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[COOKIE_NAME];
  const session = verifySessionToken(token);
  return Boolean(session && session.username === cfg.username);
}

function setSessionCookie(res, username) {
  const token = signSessionToken({
    username,
    exp: Date.now() + SESSION_TTL_MS,
  });
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(
      SESSION_TTL_MS / 1000
    )}`
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function authMiddleware(req, res, next) {
  // Always allow health, auth endpoints, OAuth callbacks, and incoming webhook pushes
  if (
    req.path === '/api/health' ||
    req.path.startsWith('/api/auth/') ||
    req.path.startsWith('/api/oauth/') ||
    req.path.startsWith('/api/webhooks/')
  ) {
    return next();
  }
  if (!req.path.startsWith('/api/')) return next();

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to Gather.' });
  }
  return next();
}

export function registerAuthRoutes(app) {
  app.get('/api/auth/status', (req, res) => {
    const cfg = getAuthConfig();
    res.json({
      enabled: Boolean(cfg.enabled),
      username: cfg.enabled ? cfg.username : null,
      authenticated: isRequestAuthenticated(req),
      encryptionAtRest: 'AES-256-GCM',
      storageEngine: 'SQLite (WAL)',
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const cfg = getAuthConfig();
    if (cfg.enabled && !isRequestAuthenticated(req)) {
      return res.status(401).json({ error: 'Sign in before changing password.' });
    }
    const { username = 'owner', password } = req.body || {};
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    const cleanUser = String(username).trim() || 'owner';
    setSetting('auth', {
      enabled: true,
      username: cleanUser,
      passwordHash: hashPassword(password),
    });
    setSessionCookie(res, cleanUser);
    res.json({ ok: true, enabled: true, username: cleanUser, authenticated: true });
  });

  app.post('/api/auth/login', (req, res) => {
    const cfg = getAuthConfig();
    if (!cfg.enabled) return res.json({ ok: true, authenticated: true });
    const { username, password } = req.body || {};
    if (
      (username && username.trim() !== cfg.username) ||
      !verifyPassword(String(password || ''), cfg.passwordHash)
    ) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    setSessionCookie(res, cfg.username);
    res.json({ ok: true, username: cfg.username, authenticated: true });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/auth/disable', (req, res) => {
    if (!isRequestAuthenticated(req)) {
      return res.status(401).json({ error: 'Sign in first to disable password lock.' });
    }
    setSetting('auth', { enabled: false, username: null, passwordHash: null });
    clearSessionCookie(res);
    res.json({ ok: true, enabled: false, authenticated: true });
  });
}
