import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getDb,
  listAccounts,
  getAccount,
  upsertAccount,
  deleteAccountById,
  maskSecretConfig,
  listCustomPlugins,
  upsertCustomPlugin,
  deleteCustomPluginById,
  listAllPosts,
  getPostById,
  upsertPost,
  replaceAccountPosts,
  updatePostEngagement,
  getBookmarkSet,
  toggleBookmarkInDb,
  getReadSet,
  setReadInDb,
  markAllPostsReadInDb,
  listMutes,
  addMuteInDb,
  deleteMuteInDb,
  listCollections,
  createCollectionInDb,
  deleteCollectionInDb,
  listDrafts,
  saveDraftInDb,
} from './db.js';
import { authMiddleware, registerAuthRoutes } from './auth.js';
import { registerOAuthRoutes } from './oauth.js';
import {
  attachSseClient,
  broadcastEvent,
  configureScheduler,
  getSyncConfig,
} from './scheduler.js';
import {
  loadFilePlugins,
  getAllConnectors,
  getConnectorById,
  serializeConnectorMeta,
} from './connectors/registry.js';
import { buildCustomConnector } from './connectors/customApi.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const UPLOADS_DIR = path.resolve(__dirname, 'data/uploads');
const PORT = Number(process.env.PORT || 3000);

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '12mb' }));

// Static assets & user uploads
app.use(express.static(PUBLIC_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

function uid(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

async function syncAccount(account) {
  const customPlugins = listCustomPlugins();
  const connector = getConnectorById(account.platformId, customPlugins);
  if (!connector) {
    account.lastError = `Connector plugin "${account.platformId}" not found.`;
    upsertAccount(account);
    return { accountId: account.id, ok: false, error: account.lastError, fetched: 0 };
  }
  try {
    const fetchedPosts = await connector.fetchFeed(account);
    account.lastSyncedAt = new Date().toISOString();
    account.lastError = null;
    upsertAccount(account);

    if (fetchedPosts === null) {
      return { accountId: account.id, ok: true, fetched: 0, webhook: true };
    }

    replaceAccountPosts(account.id, fetchedPosts);
    return { accountId: account.id, ok: true, fetched: fetchedPosts.length };
  } catch (err) {
    account.lastError = err.message || 'Sync failed';
    upsertAccount(account);
    return { accountId: account.id, ok: false, error: account.lastError, fetched: 0 };
  }
}

async function syncAllEnabledAccounts() {
  const enabled = listAccounts().filter((a) => a.enabled);
  return Promise.all(enabled.map((acc) => syncAccount(acc)));
}

// ─── Auth & OAuth Routes ─────────────────────────────────────────────────────

registerAuthRoutes(app);
app.use(authMiddleware);

registerOAuthRoutes(app, {
  syncAccountById: async (id) => {
    const acc = getAccount(id);
    if (acc) await syncAccount(acc);
  },
  onAccountConnected: (account) => {
    broadcastEvent('feed_updated', { reason: 'oauth_connected', accountId: account.id });
  },
});

// ─── Real-Time SSE Stream ────────────────────────────────────────────────────

app.get('/api/events', (req, res) => {
  attachSseClient(req, res);
});

// ─── Sync & Deduplication Settings ───────────────────────────────────────────

app.get('/api/settings/sync', (req, res) => {
  res.json({ sync: getSyncConfig() });
});

app.patch('/api/settings/sync', (req, res) => {
  const { autoSyncMinutes, dedupeEnabled } = req.body || {};
  const updated = configureScheduler(syncAllEnabledAccounts, { autoSyncMinutes, dedupeEnabled });
  res.json({ sync: updated });
});

// ─── Media Upload (Images for Composer) ──────────────────────────────────────

const ALLOWED_MIMES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

app.post('/api/uploads', (req, res) => {
  const { dataUrl, filename = 'upload' } = req.body || {};
  if (!dataUrl || typeof dataUrl !== 'string') {
    return res.status(400).json({ error: 'Provide a base64 image dataUrl.' });
  }
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Unsupported image format.' });
  }
  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_MIMES[mimeType];
  if (!ext) {
    return res.status(400).json({ error: 'Only JPEG, PNG, WebP, and GIF images are supported.' });
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) {
    return res.status(413).json({ error: 'Image must be 6 MB or smaller.' });
  }
  const safeBase = String(filename).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'img';
  const storedName = `${Date.now()}_${safeBase}_${crypto.randomBytes(3).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, storedName), buf);
  res.status(201).json({
    url: `/uploads/${storedName}`,
    mimeType,
    size: buf.length,
  });
});

// ─── Connectors / Plugins Directory ──────────────────────────────────────────

app.get('/api/connectors', (req, res) => {
  const connectors = getAllConnectors(listCustomPlugins()).map(serializeConnectorMeta);
  res.json({ connectors });
});

app.post('/api/connectors/custom', (req, res) => {
  const {
    name,
    shortCode,
    color,
    description,
    driver = 'json_api',
    endpointTemplate = '',
    authType = 'none',
    authHeaderName = '',
    authValue = '',
    mapping = {},
    publishWebhookUrl = '',
  } = req.body || {};

  if (!name?.trim()) {
    return res.status(400).json({ error: 'Platform name is required.' });
  }
  if ((driver === 'json_api' || driver === 'rss_template') && !endpointTemplate?.trim()) {
    return res.status(400).json({ error: 'Endpoint or feed URL template is required for this driver.' });
  }

  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const id = `custom_${slug}_${crypto.randomBytes(2).toString('hex')}`;

  const pluginDef = {
    id,
    name: name.trim(),
    shortCode: (shortCode || name.trim().slice(0, 4)).toUpperCase().slice(0, 5),
    color: color || '#c9532b',
    description: description?.trim() || `Custom connector for ${name.trim()}.`,
    driver,
    endpointTemplate: endpointTemplate.trim(),
    authType,
    authHeaderName: authHeaderName.trim(),
    authValue: authValue.trim(),
    mapping,
    publishWebhookUrl: publishWebhookUrl.trim(),
    createdAt: new Date().toISOString(),
  };

  upsertCustomPlugin(pluginDef);
  const built = buildCustomConnector(pluginDef);
  res.status(201).json({ connector: serializeConnectorMeta(built) });
});

app.post('/api/connectors/custom/test', async (req, res) => {
  const { pluginDef, sampleHandle = 'demo' } = req.body || {};
  if (!pluginDef?.name) {
    return res.status(400).json({ error: 'Provide a platform configuration to test.' });
  }
  try {
    const built = buildCustomConnector({ ...pluginDef, id: 'test_preview' });
    const fakeAccount = {
      id: 'test_acc',
      platformId: 'test_preview',
      displayName: pluginDef.name,
      handle: sampleHandle,
      config: { handle: sampleHandle },
    };
    const posts = await built.fetchFeed(fakeAccount);
    res.json({
      ok: true,
      count: posts ? posts.length : 0,
      sample: (posts || []).slice(0, 3),
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/api/connectors/custom/:id', (req, res) => {
  deleteCustomPluginById(req.params.id);
  res.json({ ok: true });
});

// ─── Plugged-in Accounts ─────────────────────────────────────────────────────

app.get('/api/accounts', (req, res) => {
  const accounts = listAccounts().map((a) => ({
    ...a,
    config: maskSecretConfig(a.config),
  }));
  res.json({ accounts });
});

app.post('/api/accounts', async (req, res) => {
  const { platformId, displayName, config = {}, collectionIds = [] } = req.body || {};
  const connector = getConnectorById(platformId, listCustomPlugins());
  if (!connector) {
    return res.status(400).json({ error: `Unknown platform "${platformId}".` });
  }

  const inferredHandle =
    config.handle ||
    config.target ||
    config.channel ||
    config.feedUrl ||
    config.feedType ||
    connector.name;

  const account = {
    id: uid('acc'),
    platformId: connector.id,
    displayName: displayName?.trim() || String(inferredHandle).replace(/^https?:\/\//, '').slice(0, 40),
    handle: String(inferredHandle),
    config,
    enabled: true,
    collectionIds: Array.isArray(collectionIds) ? collectionIds : [],
    lastSyncedAt: null,
    lastError: null,
    createdAt: new Date().toISOString(),
  };

  upsertAccount(account);
  const syncResult = await syncAccount(account);
  const refreshed = getAccount(account.id) || account;

  res.status(201).json({
    account: { ...refreshed, config: maskSecretConfig(refreshed.config) },
    sync: syncResult,
    webhookUrl: connector.driver === 'webhook' ? `/api/webhooks/${account.id}` : null,
  });
});

app.patch('/api/accounts/:id', (req, res) => {
  const account = getAccount(req.params.id);
  if (!account) return res.status(404).json({ error: 'Account not found.' });

  const { displayName, enabled, collectionIds } = req.body || {};
  if (typeof displayName === 'string' && displayName.trim()) account.displayName = displayName.trim();
  if (typeof enabled === 'boolean') account.enabled = enabled;
  if (Array.isArray(collectionIds)) account.collectionIds = collectionIds;

  upsertAccount(account);
  res.json({ account: { ...account, config: maskSecretConfig(account.config) } });
});

app.delete('/api/accounts/:id', (req, res) => {
  deleteAccountById(req.params.id);
  res.json({ ok: true });
});

app.post('/api/accounts/:id/sync', async (req, res) => {
  const account = getAccount(req.params.id);
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  const result = await syncAccount(account);
  const updated = getAccount(account.id);
  res.json({ result, account: { ...updated, config: maskSecretConfig(updated.config) } });
});

// ─── Universal Webhook Push Endpoint ─────────────────────────────────────────

app.post('/api/webhooks/:accountId', (req, res) => {
  const account = getAccount(req.params.accountId);
  if (!account) return res.status(404).json({ error: 'Webhook target account not found.' });

  const connector = getConnectorById(account.platformId, listCustomPlugins());
  const body = req.body || {};
  const incoming = Array.isArray(body) ? body : [body];

  const created = incoming.map((item) => {
    const extId = String(item.id || crypto.randomBytes(6).toString('hex'));
    const post = {
      id: `${account.id}:${extId}`,
      externalId: extId,
      accountId: account.id,
      platformId: account.platformId,
      platformName: connector?.name || account.displayName,
      platformColor: connector?.color || '#0d9488',
      platformIcon: connector?.shortCode || 'HOOK',
      author: {
        name: item.authorName || item.author || account.displayName,
        handle: item.authorHandle || account.handle,
        avatarUrl: item.avatarUrl || null,
        profileUrl: item.profileUrl || item.url || null,
      },
      title: item.title || null,
      content: String(item.content || item.text || item.message || ''),
      url: item.url || null,
      publishedAt: item.publishedAt ? new Date(item.publishedAt).toISOString() : new Date().toISOString(),
      media: item.imageUrl ? [{ type: 'image', url: item.imageUrl, alt: item.title || '' }] : [],
      linkPreview: null,
      metrics: item.metrics || {},
      isRepost: false,
      repostedBy: null,
      tags: Array.isArray(item.tags) ? item.tags : [],
      mode: 'live',
    };
    upsertPost(post);
    return post;
  });

  account.lastSyncedAt = new Date().toISOString();
  account.lastError = null;
  upsertAccount(account);

  broadcastEvent('feed_updated', {
    reason: 'webhook_push',
    accountId: account.id,
    added: created.length,
  });

  res.status(201).json({ ok: true, added: created.length, posts: created });
});

// ─── Unified Feed & Smart Deduplication ──────────────────────────────────────

app.get('/api/feed', (req, res) => {
  const {
    platform,
    accountId,
    collectionId,
    media = 'all',
    q = '',
    view = 'all',
    sort = 'newest',
  } = req.query;

  const accounts = listAccounts();
  const enabledAccountIds = new Set(accounts.filter((a) => a.enabled).map((a) => a.id));
  const bookmarkSet = getBookmarkSet();
  const readSet = getReadSet();
  const allMutes = listMutes();
  const allPosts = listAllPosts();
  const syncCfg = getSyncConfig();

  let collectionAccountIds = null;
  if (collectionId) {
    collectionAccountIds = new Set(
      accounts
        .filter((a) => (a.collectionIds || []).includes(collectionId))
        .map((a) => a.id)
    );
  }

  const keywordMutes = allMutes.filter((m) => m.type === 'keyword').map((m) => m.value.toLowerCase());
  const accountMutes = allMutes
    .filter((m) => m.type === 'account')
    .map((m) => m.value.toLowerCase().replace(/^@/, ''));
  const searchLower = String(q).trim().toLowerCase();

  let mutedHiddenCount = 0;
  let dedupedCount = 0;
  const seenDedupeKeys = new Set();

  let posts = allPosts.filter((p) => {
    if (!enabledAccountIds.has(p.accountId) && view !== 'saved') return false;

    if (view !== 'saved') {
      const hay = `${p.title || ''} ${p.content || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      const authorHandleClean = (p.author?.handle || '').toLowerCase().replace(/^@/, '');
      const authorNameClean = (p.author?.name || '').toLowerCase();
      const isMuted =
        keywordMutes.some((kw) => kw && hay.includes(kw)) ||
        accountMutes.some((ac) => ac && (authorHandleClean.includes(ac) || authorNameClean.includes(ac)));
      if (isMuted) {
        mutedHiddenCount += 1;
        return false;
      }
    }

    if (view === 'saved' && !bookmarkSet.has(p.id)) return false;
    if (view === 'unread' && readSet.has(p.id)) return false;
    if (platform && platform !== 'all' && p.platformId !== platform) return false;
    if (accountId && p.accountId !== accountId) return false;
    if (collectionAccountIds && !collectionAccountIds.has(p.accountId)) return false;

    if (media === 'images' && !(p.media || []).some((m) => m.type === 'image')) return false;
    if (media === 'videos' && !(p.media || []).some((m) => m.type === 'video')) return false;
    if (media === 'links' && !p.linkPreview && !p.title) return false;

    if (searchLower) {
      const target = `${p.title || ''} ${p.content || ''} ${p.author?.name || ''} ${p.author?.handle || ''} ${p.platformName || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      if (!target.includes(searchLower)) return false;
    }

    if (syncCfg.dedupeEnabled && !accountId && view !== 'saved' && p.dedupeKey) {
      if (seenDedupeKeys.has(p.dedupeKey)) {
        dedupedCount += 1;
        return false;
      }
      seenDedupeKeys.add(p.dedupeKey);
    }

    return true;
  });

  if (sort === 'engaged') {
    posts = [...posts].sort((a, b) => {
      const scoreA = (a.metrics?.likes || 0) + (a.metrics?.reposts || 0) * 2 + (a.metrics?.replies || 0) * 2;
      const scoreB = (b.metrics?.likes || 0) + (b.metrics?.reposts || 0) * 2 + (b.metrics?.replies || 0) * 2;
      return scoreB - scoreA;
    });
  } else {
    posts = [...posts].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
  }

  const enriched = posts.map((p) => ({
    ...p,
    bookmarked: bookmarkSet.has(p.id),
    isRead: readSet.has(p.id),
  }));

  res.json({
    posts: enriched,
    totalCount: enriched.length,
    mutedHiddenCount,
    dedupedCount,
    unreadCount: allPosts.filter((p) => enabledAccountIds.has(p.accountId) && !readSet.has(p.id)).length,
    savedCount: bookmarkSet.size,
  });
});

app.post('/api/sync', async (req, res) => {
  const results = await syncAllEnabledAccounts();
  broadcastEvent('feed_updated', { reason: 'manual_sync', syncedAt: new Date().toISOString() });
  res.json({ syncedAt: new Date().toISOString(), results });
});

// ─── Two-Way Engagement (Like, Repost, Reply) ────────────────────────────────

app.post('/api/posts/:id/like', async (req, res) => {
  const id = decodeURIComponent(req.params.id);
  const post = getPostById(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const nextLiked = !post.userLiked;
  const likes = Math.max(0, (post.metrics?.likes ?? 0) + (nextLiked ? 1 : -1));
  let remote = false;

  if (nextLiked) {
    const account = getAccount(post.accountId);
    const connector = account ? getConnectorById(account.platformId, listCustomPlugins()) : null;
    if (connector?.engagePost) {
      try {
        const r = await connector.engagePost(account, post, { action: 'like' });
        remote = Boolean(r?.remote);
      } catch {}
    }
  }

  const updated = updatePostEngagement(id, {
    userLiked: nextLiked,
    metrics: { ...post.metrics, likes },
  });
  res.json({ post: updated, remote });
});

app.post('/api/posts/:id/repost', async (req, res) => {
  const id = decodeURIComponent(req.params.id);
  const post = getPostById(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const nextReposted = !post.userReposted;
  const reposts = Math.max(0, (post.metrics?.reposts ?? 0) + (nextReposted ? 1 : -1));
  let remote = false;

  if (nextReposted) {
    const account = getAccount(post.accountId);
    const connector = account ? getConnectorById(account.platformId, listCustomPlugins()) : null;
    if (connector?.engagePost) {
      try {
        const r = await connector.engagePost(account, post, { action: 'repost' });
        remote = Boolean(r?.remote);
      } catch {}
    }
  }

  const updated = updatePostEngagement(id, {
    userReposted: nextReposted,
    metrics: { ...post.metrics, reposts },
  });
  res.json({ post: updated, remote });
});

app.post('/api/posts/:id/reply', async (req, res) => {
  const id = decodeURIComponent(req.params.id);
  const { text } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ error: 'Reply text cannot be empty.' });

  const post = getPostById(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  let remote = false;
  const account = getAccount(post.accountId);
  const connector = account ? getConnectorById(account.platformId, listCustomPlugins()) : null;
  if (connector?.engagePost) {
    try {
      const r = await connector.engagePost(account, post, { action: 'reply', text: text.trim() });
      remote = Boolean(r?.remote);
    } catch {}
  }

  const replyObj = {
    id: uid('rep'),
    authorName: account?.displayName || 'You',
    text: text.trim(),
    createdAt: new Date().toISOString(),
    syncedRemote: remote,
  };
  const replies = [...(post.replies || []), replyObj];
  const updated = updatePostEngagement(id, {
    replies,
    metrics: { ...post.metrics, replies: (post.metrics?.replies ?? 0) + 1 },
  });
  res.status(201).json({ post: updated, reply: replyObj, remote });
});

// ─── Bookmarks, Read State, Mutes, Collections, Composer ─────────────────────

app.post('/api/posts/:id/bookmark', (req, res) => {
  const id = decodeURIComponent(req.params.id);
  const bookmarked = toggleBookmarkInDb(id);
  res.json({ id, bookmarked, savedCount: getBookmarkSet().size });
});

app.post('/api/posts/:id/read', (req, res) => {
  const id = decodeURIComponent(req.params.id);
  const { read = true } = req.body || {};
  setReadInDb(id, Boolean(read));
  res.json({ id, isRead: Boolean(read) });
});

app.post('/api/feed/mark-all-read', (req, res) => {
  markAllPostsReadInDb();
  res.json({ ok: true });
});

app.get('/api/mutes', (req, res) => {
  res.json({ mutes: listMutes() });
});

app.post('/api/mutes', (req, res) => {
  const { type = 'keyword', value } = req.body || {};
  if (!value?.trim()) return res.status(400).json({ error: 'Mute value is required.' });
  const rule = {
    id: uid('mute'),
    type: type === 'account' ? 'account' : 'keyword',
    value: value.trim(),
    createdAt: new Date().toISOString(),
  };
  addMuteInDb(rule);
  res.status(201).json({ mute: rule });
});

app.delete('/api/mutes/:id', (req, res) => {
  deleteMuteInDb(req.params.id);
  res.json({ ok: true });
});

app.get('/api/collections', (req, res) => {
  res.json({ collections: listCollections() });
});

app.post('/api/collections', (req, res) => {
  const { name, color = '#c9532b', accountIds = [] } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ error: 'Collection name is required.' });
  const col = { id: uid('col'), name: name.trim(), color };
  createCollectionInDb(col, accountIds);
  res.status(201).json({ collection: col });
});

app.delete('/api/collections/:id', (req, res) => {
  deleteCollectionInDb(req.params.id);
  res.json({ ok: true });
});

app.get('/api/drafts', (req, res) => {
  res.json({ drafts: listDrafts() });
});

app.post('/api/compose', async (req, res) => {
  const { text, accountIds = [], media = [], saveAsDraft = false } = req.body || {};
  if (!text?.trim() && (!Array.isArray(media) || media.length === 0)) {
    return res.status(400).json({ error: 'Post text or an image attachment is required.' });
  }

  if (saveAsDraft) {
    const draft = {
      id: uid('draft'),
      text: (text || '').trim(),
      accountIds,
      media: Array.isArray(media) ? media : [],
      createdAt: new Date().toISOString(),
    };
    saveDraftInDb(draft);
    return res.status(201).json({ draft });
  }

  const customPlugins = listCustomPlugins();
  const normalizedMedia = (Array.isArray(media) ? media : [])
    .filter((m) => m?.url)
    .map((m) => ({
      type: m.type || 'image',
      url: m.url,
      alt: m.alt || '',
      mimeType: m.mimeType || 'image/jpeg',
    }));

  const results = [];
  for (const accountId of accountIds) {
    const account = getAccount(accountId);
    if (!account) continue;
    const connector = getConnectorById(account.platformId, customPlugins);

    if (connector?.publishPost) {
      try {
        await connector.publishPost(account, { text: (text || '').trim(), media: normalizedMedia });
        results.push({ accountId, platform: connector.name, status: 'published' });
        continue;
      } catch (err) {
        // Fall through to local stream preview if write credentials aren't attached yet, reporting clear note
        if (account.config?.appPassword || account.config?.accessToken) {
          results.push({
            accountId,
            platform: connector.name,
            status: 'needs_auth',
            message: err.message,
          });
          continue;
        }
      }
    }

    const post = {
      id: `${account.id}:local-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      externalId: `local-${Date.now()}`,
      accountId: account.id,
      platformId: account.platformId,
      platformName: connector?.name || account.displayName,
      platformColor: connector?.color || '#c9532b',
      platformIcon: connector?.shortCode || 'POST',
      author: {
        name: account.displayName,
        handle: account.handle,
        avatarUrl: null,
        profileUrl: null,
      },
      title: null,
      content: (text || '').trim(),
      url: null,
      publishedAt: new Date().toISOString(),
      media: normalizedMedia,
      linkPreview: null,
      metrics: { likes: 0, reposts: 0, replies: 0 },
      isRepost: false,
      repostedBy: null,
      tags: ((text || '').match(/#[a-zA-Z0-9_]+/g) || []).map((t) => t.slice(1)),
      mode: account.config?.connectionMode === 'sandbox' ? 'sandbox' : 'live',
    };
    upsertPost(post);
    results.push({ accountId, platform: connector?.name || account.platformId, status: 'posted_local' });
  }

  broadcastEvent('feed_updated', { reason: 'compose_publish' });
  res.json({ ok: true, results });
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    app: 'Gather',
    storage: 'SQLite (WAL) + AES-256-GCM',
    sync: getSyncConfig(),
    timestamp: new Date().toISOString(),
  });
});

// Serve built frontend
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

await loadFilePlugins();
getDb();
configureScheduler(syncAllEnabledAccounts);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Gather server listening on http://localhost:${PORT}`);
});
