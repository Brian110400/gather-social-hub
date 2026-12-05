import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialSeed } from './seed.js';
import { encryptJson, decryptJson } from './crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'gather.db');

let db = null;

export function getDb() {
  if (db) return db;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      platform_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      handle TEXT NOT NULL,
      config_enc TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      collection_ids_json TEXT NOT NULL DEFAULT '[]',
      last_synced_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      external_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      platform_id TEXT NOT NULL,
      platform_name TEXT NOT NULL,
      platform_color TEXT NOT NULL,
      platform_icon TEXT NOT NULL,
      author_json TEXT NOT NULL,
      title TEXT,
      content TEXT NOT NULL,
      url TEXT,
      published_at TEXT NOT NULL,
      media_json TEXT NOT NULL DEFAULT '[]',
      link_preview_json TEXT,
      metrics_json TEXT NOT NULL DEFAULT '{}',
      is_repost INTEGER NOT NULL DEFAULT 0,
      reposted_by TEXT,
      tags_json TEXT NOT NULL DEFAULT '[]',
      mode TEXT NOT NULL DEFAULT 'live',
      dedupe_key TEXT,
      user_liked INTEGER NOT NULL DEFAULT 0,
      user_reposted INTEGER NOT NULL DEFAULT 0,
      local_replies_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_account ON posts(account_id);
    CREATE INDEX IF NOT EXISTS idx_posts_dedupe ON posts(dedupe_key);

    CREATE TABLE IF NOT EXISTS custom_plugins (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      color TEXT NOT NULL,
      description TEXT,
      driver TEXT NOT NULL,
      endpoint_template TEXT,
      auth_type TEXT NOT NULL DEFAULT 'none',
      auth_header_name TEXT,
      auth_value_enc TEXT,
      mapping_json TEXT NOT NULL DEFAULT '{}',
      publish_webhook_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      post_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS read_ids (
      post_id TEXT PRIMARY KEY,
      read_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mutes (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      account_ids_json TEXT NOT NULL DEFAULT '[]',
      media_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oauth_states (
      state TEXT PRIMARY KEY,
      platform_id TEXT NOT NULL,
      verifier TEXT,
      extra_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
  `);

  seedIfEmpty(db);
  return db;
}

export function computeDedupeKey(post) {
  if (post.url) {
    try {
      const u = new URL(post.url);
      u.searchParams.delete('utm_source');
      u.searchParams.delete('utm_medium');
      u.searchParams.delete('utm_campaign');
      return `url:${u.origin}${u.pathname}`.toLowerCase();
    } catch {}
  }
  const normalized = (post.title || post.content || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  if (!normalized) return null;
  return `txt:${(post.author?.handle || '').toLowerCase()}:${normalized}`;
}

function seedIfEmpty(database) {
  const initialized = database.prepare('SELECT value_json FROM settings WHERE key = ?').get('initialized');
  if (initialized) return;

  const seed = createInitialSeed();

  for (const col of seed.collections) {
    database
      .prepare('INSERT OR IGNORE INTO collections (id, name, color) VALUES (?, ?, ?)')
      .run(col.id, col.name, col.color);
  }
  for (const p of seed.customPlugins) {
    upsertCustomPlugin(p);
  }
  for (const acc of seed.accounts) {
    upsertAccount(acc);
  }
  for (const post of seed.posts) {
    upsertPost(post);
  }
  for (const bm of seed.bookmarks) {
    database
      .prepare('INSERT OR IGNORE INTO bookmarks (post_id, created_at) VALUES (?, ?)')
      .run(bm, new Date().toISOString());
  }
  for (const m of seed.mutes) {
    database
      .prepare('INSERT OR IGNORE INTO mutes (id, type, value, created_at) VALUES (?, ?, ?, ?)')
      .run(m.id, m.type, m.value, m.createdAt);
  }

  setSetting('syncConfig', { autoSyncMinutes: 10, dedupeEnabled: true });
  setSetting('auth', { enabled: false, username: null, passwordHash: null });
  setSetting('initialized', { version: 2, createdAt: new Date().toISOString() });
}

// ─── Settings ────────────────────────────────────────────────────────────────

export function getSetting(key, fallback = null) {
  const row = getDb().prepare('SELECT value_json FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json);
  } catch {
    return fallback;
  }
}

export function setSetting(key, value) {
  getDb()
    .prepare('INSERT OR REPLACE INTO settings (key, value_json) VALUES (?, ?)')
    .run(key, JSON.stringify(value));
}

export function getEncryptedSetting(key, fallback = {}) {
  const row = getDb().prepare('SELECT value_json FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  return decryptJson(row.value_json, fallback);
}

export function setEncryptedSetting(key, value) {
  getDb()
    .prepare('INSERT OR REPLACE INTO settings (key, value_json) VALUES (?, ?)')
    .run(key, encryptJson(value));
}

// ─── Accounts ────────────────────────────────────────────────────────────────

function mapAccountRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    platformId: row.platform_id,
    displayName: row.display_name,
    handle: row.handle,
    config: decryptJson(row.config_enc, {}),
    enabled: Boolean(row.enabled),
    collectionIds: JSON.parse(row.collection_ids_json || '[]'),
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

export function listAccounts() {
  return getDb()
    .prepare('SELECT * FROM accounts ORDER BY created_at DESC')
    .all()
    .map(mapAccountRow);
}

export function getAccount(id) {
  return mapAccountRow(getDb().prepare('SELECT * FROM accounts WHERE id = ?').get(id));
}

export function upsertAccount(acc) {
  getDb()
    .prepare(`
      INSERT OR REPLACE INTO accounts
      (id, platform_id, display_name, handle, config_enc, enabled, collection_ids_json, last_synced_at, last_error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      acc.id,
      acc.platformId,
      acc.displayName,
      acc.handle,
      encryptJson(acc.config || {}),
      acc.enabled ? 1 : 0,
      JSON.stringify(acc.collectionIds || []),
      acc.lastSyncedAt || null,
      acc.lastError || null,
      acc.createdAt || new Date().toISOString()
    );
}

export function deleteAccountById(id) {
  getDb().prepare('DELETE FROM accounts WHERE id = ?').run(id);
  getDb().prepare('DELETE FROM posts WHERE account_id = ?').run(id);
}

export function maskSecretConfig(config = {}) {
  const safe = { ...config };
  for (const key of ['appPassword', 'accessToken', 'apiToken', 'authSecret', 'refreshToken', 'clientSecret']) {
    if (safe[key]) safe[key] = '••••••••';
  }
  return safe;
}

// ─── Custom Plugins ──────────────────────────────────────────────────────────

function mapPluginRow(row) {
  return {
    id: row.id,
    name: row.name,
    shortCode: row.short_code,
    color: row.color,
    description: row.description || '',
    driver: row.driver,
    endpointTemplate: row.endpoint_template || '',
    authType: row.auth_type || 'none',
    authHeaderName: row.auth_header_name || '',
    authValue: row.auth_value_enc ? decryptJson(row.auth_value_enc, { v: '' }).v || '' : '',
    mapping: JSON.parse(row.mapping_json || '{}'),
    publishWebhookUrl: row.publish_webhook_url || '',
    createdAt: row.created_at,
  };
}

export function listCustomPlugins() {
  return getDb()
    .prepare('SELECT * FROM custom_plugins ORDER BY created_at DESC')
    .all()
    .map(mapPluginRow);
}

export function upsertCustomPlugin(p) {
  getDb()
    .prepare(`
      INSERT OR REPLACE INTO custom_plugins
      (id, name, short_code, color, description, driver, endpoint_template, auth_type, auth_header_name, auth_value_enc, mapping_json, publish_webhook_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      p.id,
      p.name,
      p.shortCode,
      p.color || '#c9532b',
      p.description || '',
      p.driver || 'json_api',
      p.endpointTemplate || '',
      p.authType || 'none',
      p.authHeaderName || '',
      p.authValue ? encryptJson({ v: p.authValue }) : null,
      JSON.stringify(p.mapping || {}),
      p.publishWebhookUrl || '',
      p.createdAt || new Date().toISOString()
    );
}

export function deleteCustomPluginById(id) {
  const accs = listAccounts().filter((a) => a.platformId === id);
  for (const a of accs) deleteAccountById(a.id);
  getDb().prepare('DELETE FROM custom_plugins WHERE id = ?').run(id);
}

// ─── Posts ───────────────────────────────────────────────────────────────────

function mapPostRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    externalId: row.external_id,
    accountId: row.account_id,
    platformId: row.platform_id,
    platformName: row.platform_name,
    platformColor: row.platform_color,
    platformIcon: row.platform_icon,
    author: JSON.parse(row.author_json || '{}'),
    title: row.title,
    content: row.content,
    url: row.url,
    publishedAt: row.published_at,
    media: JSON.parse(row.media_json || '[]'),
    linkPreview: row.link_preview_json ? JSON.parse(row.link_preview_json) : null,
    metrics: JSON.parse(row.metrics_json || '{}'),
    isRepost: Boolean(row.is_repost),
    repostedBy: row.reposted_by,
    tags: JSON.parse(row.tags_json || '[]'),
    mode: row.mode,
    dedupeKey: row.dedupe_key,
    userLiked: Boolean(row.user_liked),
    userReposted: Boolean(row.user_reposted),
    replies: JSON.parse(row.local_replies_json || '[]'),
  };
}

export function getPostById(id) {
  return mapPostRow(getDb().prepare('SELECT * FROM posts WHERE id = ?').get(id));
}

export function listAllPosts() {
  return getDb()
    .prepare('SELECT * FROM posts ORDER BY published_at DESC LIMIT 800')
    .all()
    .map(mapPostRow);
}

export function upsertPost(post) {
  const existing = getDb()
    .prepare('SELECT user_liked, user_reposted, local_replies_json FROM posts WHERE id = ?')
    .get(post.id);

  const userLiked = post.userLiked !== undefined ? (post.userLiked ? 1 : 0) : existing?.user_liked ?? 0;
  const userReposted =
    post.userReposted !== undefined ? (post.userReposted ? 1 : 0) : existing?.user_reposted ?? 0;
  const repliesJson =
    post.replies !== undefined ? JSON.stringify(post.replies) : existing?.local_replies_json ?? '[]';

  getDb()
    .prepare(`
      INSERT OR REPLACE INTO posts
      (id, external_id, account_id, platform_id, platform_name, platform_color, platform_icon,
       author_json, title, content, url, published_at, media_json, link_preview_json, metrics_json,
       is_repost, reposted_by, tags_json, mode, dedupe_key, user_liked, user_reposted, local_replies_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      post.id,
      post.externalId || post.id,
      post.accountId,
      post.platformId,
      post.platformName,
      post.platformColor || '#52525b',
      post.platformIcon || 'POST',
      JSON.stringify(post.author || {}),
      post.title || null,
      post.content || '',
      post.url || null,
      post.publishedAt || new Date().toISOString(),
      JSON.stringify(post.media || []),
      post.linkPreview ? JSON.stringify(post.linkPreview) : null,
      JSON.stringify(post.metrics || {}),
      post.isRepost ? 1 : 0,
      post.repostedBy || null,
      JSON.stringify(post.tags || []),
      post.mode || 'live',
      computeDedupeKey(post),
      userLiked,
      userReposted,
      repliesJson
    );
}

export function replaceAccountPosts(accountId, fetchedPosts) {
  const database = getDb();
  const bookmarkRows = database.prepare('SELECT post_id FROM bookmarks').all();
  const bookmarked = new Set(bookmarkRows.map((r) => r.post_id));
  const incomingIds = new Set(fetchedPosts.map((p) => p.id));

  const existing = database
    .prepare('SELECT id FROM posts WHERE account_id = ?')
    .all(accountId);
  for (const row of existing) {
    if (!bookmarked.has(row.id) && !incomingIds.has(row.id)) {
      database.prepare('DELETE FROM posts WHERE id = ?').run(row.id);
    }
  }
  for (const post of fetchedPosts) {
    upsertPost(post);
  }
}

export function updatePostEngagement(id, { userLiked, userReposted, metrics, replies }) {
  const existing = getPostById(id);
  if (!existing) return null;
  const updated = {
    ...existing,
    userLiked: userLiked !== undefined ? userLiked : existing.userLiked,
    userReposted: userReposted !== undefined ? userReposted : existing.userReposted,
    metrics: metrics !== undefined ? metrics : existing.metrics,
    replies: replies !== undefined ? replies : existing.replies,
  };
  upsertPost(updated);
  return updated;
}

// ─── Bookmarks, Read IDs, Mutes, Collections, Drafts, OAuth States ──────────

export function getBookmarkSet() {
  return new Set(getDb().prepare('SELECT post_id FROM bookmarks').all().map((r) => r.post_id));
}

export function toggleBookmarkInDb(postId) {
  const database = getDb();
  const exists = database.prepare('SELECT post_id FROM bookmarks WHERE post_id = ?').get(postId);
  if (exists) {
    database.prepare('DELETE FROM bookmarks WHERE post_id = ?').run(postId);
    return false;
  }
  database
    .prepare('INSERT INTO bookmarks (post_id, created_at) VALUES (?, ?)')
    .run(postId, new Date().toISOString());
  return true;
}

export function getReadSet() {
  return new Set(getDb().prepare('SELECT post_id FROM read_ids').all().map((r) => r.post_id));
}

export function setReadInDb(postId, read = true) {
  const database = getDb();
  if (read) {
    database
      .prepare('INSERT OR REPLACE INTO read_ids (post_id, read_at) VALUES (?, ?)')
      .run(postId, new Date().toISOString());
  } else {
    database.prepare('DELETE FROM read_ids WHERE post_id = ?').run(postId);
  }
}

export function markAllPostsReadInDb() {
  const database = getDb();
  const now = new Date().toISOString();
  const rows = database.prepare('SELECT id FROM posts').all();
  const stmt = database.prepare('INSERT OR REPLACE INTO read_ids (post_id, read_at) VALUES (?, ?)');
  for (const r of rows) stmt.run(r.id, now);
}

export function listMutes() {
  return getDb()
    .prepare('SELECT id, type, value, created_at as createdAt FROM mutes ORDER BY created_at DESC')
    .all();
}

export function addMuteInDb(rule) {
  getDb()
    .prepare('INSERT INTO mutes (id, type, value, created_at) VALUES (?, ?, ?, ?)')
    .run(rule.id, rule.type, rule.value, rule.createdAt);
}

export function deleteMuteInDb(id) {
  getDb().prepare('DELETE FROM mutes WHERE id = ?').run(id);
}

export function listCollections() {
  return getDb().prepare('SELECT id, name, color FROM collections').all();
}

export function createCollectionInDb(col, accountIds = []) {
  getDb()
    .prepare('INSERT INTO collections (id, name, color) VALUES (?, ?, ?)')
    .run(col.id, col.name, col.color);
  for (const acc of listAccounts()) {
    if (accountIds.includes(acc.id)) {
      acc.collectionIds = Array.from(new Set([...(acc.collectionIds || []), col.id]));
      upsertAccount(acc);
    }
  }
}

export function deleteCollectionInDb(id) {
  getDb().prepare('DELETE FROM collections WHERE id = ?').run(id);
  for (const acc of listAccounts()) {
    if ((acc.collectionIds || []).includes(id)) {
      acc.collectionIds = acc.collectionIds.filter((cid) => cid !== id);
      upsertAccount(acc);
    }
  }
}

export function listDrafts() {
  return getDb()
    .prepare('SELECT * FROM drafts ORDER BY created_at DESC')
    .all()
    .map((r) => ({
      id: r.id,
      text: r.text,
      accountIds: JSON.parse(r.account_ids_json || '[]'),
      media: JSON.parse(r.media_json || '[]'),
      createdAt: r.created_at,
    }));
}

export function saveDraftInDb(draft) {
  getDb()
    .prepare('INSERT INTO drafts (id, text, account_ids_json, media_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(
      draft.id,
      draft.text,
      JSON.stringify(draft.accountIds || []),
      JSON.stringify(draft.media || []),
      draft.createdAt
    );
}

export function saveOAuthState({ state, platformId, verifier = null, extra = {} }) {
  // Prune states older than 20 minutes
  const cutoff = Date.now() - 20 * 60 * 1000;
  getDb().prepare('DELETE FROM oauth_states WHERE created_at < ?').run(cutoff);
  getDb()
    .prepare('INSERT OR REPLACE INTO oauth_states (state, platform_id, verifier, extra_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(state, platformId, verifier, JSON.stringify(extra), Date.now());
}

export function consumeOAuthState(state) {
  const row = getDb().prepare('SELECT * FROM oauth_states WHERE state = ?').get(state);
  if (!row) return null;
  getDb().prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
  return {
    state: row.state,
    platformId: row.platform_id,
    verifier: row.verifier,
    extra: JSON.parse(row.extra_json || '{}'),
  };
}
