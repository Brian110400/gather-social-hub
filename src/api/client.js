import { standaloneApi } from './standalone.js';

const REMOTE_SERVER_KEY = 'gather_remote_server_url';

export function getRemoteServerUrl() {
  return (localStorage.getItem(REMOTE_SERVER_KEY) || '').replace(/\/$/, '');
}

export function setRemoteServerUrl(url) {
  const clean = (url || '').trim().replace(/\/$/, '');
  if (clean) localStorage.setItem(REMOTE_SERVER_KEY, clean);
  else localStorage.removeItem(REMOTE_SERVER_KEY);
}

export function isStandaloneMode() {
  const isNativeApp =
    Boolean(window.GatherNative) ||
    window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:';
  return isNativeApp && !getRemoteServerUrl();
}

async function request(url, options = {}) {
  const base = getRemoteServerUrl();
  const fullUrl = `${base}${url}`;
  const res = await fetch(fullUrl, {
    credentials: base ? 'include' : 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const serverApi = {
  getAuthStatus: () => request('/api/auth/status'),
  setupAuth: (payload) => request('/api/auth/setup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  disableAuth: () => request('/api/auth/disable', { method: 'POST' }),

  getSyncSettings: () => request('/api/settings/sync'),
  updateSyncSettings: (payload) =>
    request('/api/settings/sync', { method: 'PATCH', body: JSON.stringify(payload) }),
  getOAuthProviders: () => request('/api/oauth/providers'),
  saveOAuthApp: (platformId, payload) =>
    request(`/api/oauth/apps/${encodeURIComponent(platformId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  uploadImage: (payload) =>
    request('/api/uploads', { method: 'POST', body: JSON.stringify(payload) }),

  getConnectors: () => request('/api/connectors'),
  createCustomConnector: (payload) =>
    request('/api/connectors/custom', { method: 'POST', body: JSON.stringify(payload) }),
  testCustomConnector: (payload) =>
    request('/api/connectors/custom/test', { method: 'POST', body: JSON.stringify(payload) }),
  deleteCustomConnector: (id) =>
    request(`/api/connectors/custom/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getAccounts: () => request('/api/accounts'),
  connectAccount: (payload) =>
    request('/api/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  updateAccount: (id, payload) =>
    request(`/api/accounts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteAccount: (id) =>
    request(`/api/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  syncAccount: (id) =>
    request(`/api/accounts/${encodeURIComponent(id)}/sync`, { method: 'POST' }),
  pushWebhookTest: (accountId, payload) =>
    request(`/api/webhooks/${encodeURIComponent(accountId)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getFeed: (params = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    return request(`/api/feed?${qs.toString()}`);
  },
  syncAll: () => request('/api/sync', { method: 'POST' }),
  likePost: (id) => request(`/api/posts/${encodeURIComponent(id)}/like`, { method: 'POST' }),
  repostPost: (id) => request(`/api/posts/${encodeURIComponent(id)}/repost`, { method: 'POST' }),
  replyPost: (id, text) =>
    request(`/api/posts/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  toggleBookmark: (id) =>
    request(`/api/posts/${encodeURIComponent(id)}/bookmark`, { method: 'POST' }),
  setRead: (id, read = true) =>
    request(`/api/posts/${encodeURIComponent(id)}/read`, {
      method: 'POST',
      body: JSON.stringify({ read }),
    }),
  markAllRead: () => request('/api/feed/mark-all-read', { method: 'POST' }),

  getMutes: () => request('/api/mutes'),
  addMute: (payload) =>
    request('/api/mutes', { method: 'POST', body: JSON.stringify(payload) }),
  deleteMute: (id) =>
    request(`/api/mutes/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getCollections: () => request('/api/collections'),
  createCollection: (payload) =>
    request('/api/collections', { method: 'POST', body: JSON.stringify(payload) }),
  deleteCollection: (id) =>
    request(`/api/collections/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  composePost: (payload) =>
    request('/api/compose', { method: 'POST', body: JSON.stringify(payload) }),
};

export const api = new Proxy(serverApi, {
  get(target, prop) {
    if (isStandaloneMode() && typeof standaloneApi[prop] === 'function') {
      return standaloneApi[prop].bind(standaloneApi);
    }
    return target[prop];
  },
});
