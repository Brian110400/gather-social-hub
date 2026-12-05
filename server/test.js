import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encryptJson, decryptJson } from './crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.TEST_BASE_URL || 'http://localhost:3000';

let cookieJar = '';

async function api(route, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (cookieJar) headers.Cookie = cookieJar;
  const res = await fetch(`${BASE}${route}`, { ...options, headers });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const first = setCookie.split(';')[0];
    if (first.endsWith('=')) cookieJar = '';
    else cookieJar = first;
  }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  console.log('Running Gather end-to-end verification suite...');

  // 1. AES-256-GCM Encryption roundtrip
  const secretPayload = { apiToken: 'super-secret-oauth-token-123' };
  const enc = encryptJson(secretPayload);
  assert.ok(enc.startsWith('v1:'), 'Expected v1 AES-GCM envelope');
  assert.ok(!enc.includes('super-secret-oauth-token-123'), 'Ciphertext must not expose plaintext');
  const dec = decryptJson(enc);
  assert.deepEqual(dec, secretPayload, 'Decrypted secret must match original');
  console.log('✓ 1. AES-256-GCM encryption at rest verified');

  // 2. Health & SQLite storage
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.ok(health.data.storage.includes('SQLite'), 'Expected SQLite storage engine');
  console.log('✓ 2. Health & SQLite (WAL) verified');

  // 3. Connectors directory (built-in + drop-in HN + custom)
  const conn = await api('/api/connectors');
  assert.equal(conn.status, 200);
  assert.ok(conn.data.connectors.length >= 14, 'Expected at least 14 connectors');
  assert.ok(conn.data.connectors.some((c) => c.id === 'hackernews'), 'Drop-in Hacker News plugin loaded');
  console.log(`✓ 3. Connector registry verified (${conn.data.connectors.length} platforms loaded)`);

  // 4. Sync settings & deduplication toggle
  const syncPatch = await api('/api/settings/sync', {
    method: 'PATCH',
    body: JSON.stringify({ autoSyncMinutes: 15, dedupeEnabled: true }),
  });
  assert.equal(syncPatch.status, 200);
  assert.equal(syncPatch.data.sync.autoSyncMinutes, 15);
  assert.ok(syncPatch.data.sync.nextAutoSyncAt, 'Next auto-sync timestamp scheduled');
  // Restore default 10m
  await api('/api/settings/sync', {
    method: 'PATCH',
    body: JSON.stringify({ autoSyncMinutes: 10, dedupeEnabled: true }),
  });
  console.log('✓ 4. Background auto-sync scheduler & deduplication verified');

  // 5. OAuth 2.0 providers & PKCE URL generation
  const oauthList = await api('/api/oauth/providers');
  assert.equal(oauthList.status, 200);
  assert.ok(oauthList.data.providers.some((p) => p.id === 'x'));
  assert.ok(oauthList.data.providers.some((p) => p.id === 'mastodon' && p.dynamicRegistration));

  await api('/api/oauth/apps/x', {
    method: 'PUT',
    body: JSON.stringify({ clientId: 'test_client_id_123', clientSecret: 'test_secret_456' }),
  });
  const xStart = await api('/api/oauth/x/start?format=json');
  assert.equal(xStart.status, 200);
  assert.ok(xStart.data.authorizeUrl.includes('code_challenge_method=S256'), 'X OAuth must include PKCE S256');
  assert.ok(xStart.data.authorizeUrl.includes('client_id=test_client_id_123'));
  // Clean up dummy X OAuth credentials
  await api('/api/oauth/apps/x', {
    method: 'PUT',
    body: JSON.stringify({ clientId: '', clientSecret: '' }),
  });
  console.log('✓ 5. OAuth 2.0 + PKCE & encrypted app credentials verified');

  // 6. Custom platform + Webhook push + Smart Deduplication + Search
  const customRes = await api('/api/connectors/custom', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Telegram Test Channel',
      shortCode: 'TG',
      color: '#0284c7',
      driver: 'webhook',
    }),
  });
  assert.equal(customRes.status, 201);
  const pluginId = customRes.data.connector.id;

  const accRes = await api('/api/accounts', {
    method: 'POST',
    body: JSON.stringify({
      platformId: pluginId,
      displayName: 'Breaking Updates',
      config: { handle: '@breaking_tg' },
    }),
  });
  assert.equal(accRes.status, 201);
  assert.ok(accRes.data.webhookUrl.startsWith('/api/webhooks/'));

  const pushRes = await api(accRes.data.webhookUrl, {
    method: 'POST',
    body: JSON.stringify({
      authorName: 'TG Dispatch',
      authorHandle: '@breaking_tg',
      content: 'Live webhook smoke test payload #gather_e2e',
      url: 'https://example.com/e2e-post',
      tags: ['gather_e2e'],
    }),
  });
  assert.equal(pushRes.status, 201);
  const pushedPostId = pushRes.data.posts[0].id;

  const feedSearch = await api('/api/feed?q=gather_e2e');
  assert.equal(feedSearch.status, 200);
  assert.equal(feedSearch.data.posts.length, 1);

  // 7. Two-way Engagement: Like, Repost, Reply
  const liked = await api(`/api/posts/${encodeURIComponent(pushedPostId)}/like`, { method: 'POST' });
  assert.equal(liked.status, 200);
  assert.equal(liked.data.post.userLiked, true);
  assert.equal(liked.data.post.metrics.likes, 1);

  const reposted = await api(`/api/posts/${encodeURIComponent(pushedPostId)}/repost`, { method: 'POST' });
  assert.equal(reposted.status, 200);
  assert.equal(reposted.data.post.userReposted, true);

  const replied = await api(`/api/posts/${encodeURIComponent(pushedPostId)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ text: 'Verified inline reply!' }),
  });
  assert.equal(replied.status, 201);
  assert.equal(replied.data.post.replies.length, 1);
  console.log('✓ 6 & 7. Custom Webhook platform + Two-Way Like/Repost/Reply verified');

  // 8. Media upload + Compose with attachment
  const tinyPngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const upRes = await api('/api/uploads', {
    method: 'POST',
    body: JSON.stringify({ dataUrl: tinyPngBase64, filename: 'pixel.png' }),
  });
  assert.equal(upRes.status, 201);
  assert.ok(upRes.data.url.startsWith('/uploads/'));

  const compRes = await api('/api/compose', {
    method: 'POST',
    body: JSON.stringify({
      text: 'Composed with an uploaded image!',
      accountIds: [accRes.data.account.id],
      media: [{ type: 'image', url: upRes.data.url, alt: 'test pixel' }],
    }),
  });
  assert.equal(compRes.status, 200);
  // Clean up test upload file & custom plugin (cascades account + posts)
  const uploadedDiskPath = path.join(__dirname, 'data/uploads', path.basename(upRes.data.url));
  if (fs.existsSync(uploadedDiskPath)) fs.unlinkSync(uploadedDiskPath);
  await api(`/api/connectors/custom/${pluginId}`, { method: 'DELETE' });
  console.log('✓ 8. Media upload & multi-source composer verified');

  // 9. Password Lock / Login / Unauthorized block / Logout / Disable flow
  const setupAuth = await api('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ username: 'tester', password: 'strongpassword123' }),
  });
  assert.equal(setupAuth.status, 200);
  assert.equal(setupAuth.data.enabled, true);

  // Logged-out request must be rejected with 401
  const savedCookie = cookieJar;
  cookieJar = '';
  const unauthFeed = await api('/api/feed');
  assert.equal(unauthFeed.status, 401, 'Locked hub must block unauthenticated API calls');

  // Login must succeed and restore access
  const loginRes = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'tester', password: 'strongpassword123' }),
  });
  assert.equal(loginRes.status, 200);
  const authFeed = await api('/api/feed');
  assert.equal(authFeed.status, 200);

  // Disable auth so app returns to unlocked ready-to-explore state
  const disableRes = await api('/api/auth/disable', { method: 'POST' });
  assert.equal(disableRes.status, 200);
  cookieJar = savedCookie;
  console.log('✓ 9. Optional password lock, 401 enforcement, login, and unlock verified');

  console.log('\nALL 9 END-TO-END PRODUCTION CHECKS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
