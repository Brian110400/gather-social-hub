import crypto from 'node:crypto';
import {
  getEncryptedSetting,
  setEncryptedSetting,
  saveOAuthState,
  consumeOAuthState,
  upsertAccount,
} from './db.js';
import { generatePkcePair } from './crypto.js';

export const OAUTH_PROVIDERS = {
  x: {
    id: 'x',
    name: 'X (Twitter)',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.x.com/2/oauth2/token',
    scopes: ['tweet.read', 'users.read', 'offline.access', 'like.write', 'tweet.write'],
    usePkce: true,
    envPrefix: 'OAUTH_X',
    docsUrl: 'https://developer.x.com/en/portal/dashboard',
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    authorizeUrl: 'https://api.instagram.com/oauth/authorize',
    tokenUrl: 'https://api.instagram.com/oauth/access_token',
    scopes: ['instagram_business_basic', 'instagram_business_content_publish'],
    usePkce: false,
    envPrefix: 'OAUTH_INSTAGRAM',
    docsUrl: 'https://developers.facebook.com/apps/',
  },
  threads: {
    id: 'threads',
    name: 'Threads',
    authorizeUrl: 'https://threads.net/oauth/authorize',
    tokenUrl: 'https://graph.threads.net/oauth/access_token',
    scopes: ['threads_basic', 'threads_content_publish'],
    usePkce: false,
    envPrefix: 'OAUTH_THREADS',
    docsUrl: 'https://developers.facebook.com/apps/',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scopes: ['user.info.basic', 'video.list'],
    usePkce: true,
    clientKeyParam: 'client_key',
    envPrefix: 'OAUTH_TIKTOK',
    docsUrl: 'https://developers.tiktok.com/apps/',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scopes: ['openid', 'profile', 'w_member_social'],
    usePkce: false,
    envPrefix: 'OAUTH_LINKEDIN',
    docsUrl: 'https://www.linkedin.com/developers/apps',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scopes: ['pages_show_list', 'pages_read_engagement'],
    usePkce: false,
    envPrefix: 'OAUTH_FACEBOOK',
    docsUrl: 'https://developers.facebook.com/apps/',
  },
  twitch: {
    id: 'twitch',
    name: 'Twitch',
    authorizeUrl: 'https://id.twitch.tv/oauth2/authorize',
    tokenUrl: 'https://id.twitch.tv/oauth2/token',
    scopes: ['user:read:follows'],
    usePkce: false,
    envPrefix: 'OAUTH_TWITCH',
    docsUrl: 'https://dev.twitch.tv/console/apps',
  },
  mastodon: {
    id: 'mastodon',
    name: 'Mastodon / Fediverse',
    dynamicRegistration: true,
    scopes: ['read', 'write'],
    docsUrl: 'https://docs.joinmastodon.org/client/oauth/',
  },
};

export function getOAuthAppCredentials(platformId) {
  const provider = OAUTH_PROVIDERS[platformId];
  if (!provider) return null;
  const saved = getEncryptedSetting('oauthApps', {});
  const fromDb = saved[platformId] || {};
  const clientId = fromDb.clientId || (provider.envPrefix ? process.env[`${provider.envPrefix}_CLIENT_ID`] : '') || '';
  const clientSecret =
    fromDb.clientSecret || (provider.envPrefix ? process.env[`${provider.envPrefix}_CLIENT_SECRET`] : '') || '';
  return {
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
    configured: Boolean(provider.dynamicRegistration || (clientId && clientId.trim())),
  };
}

export function getCallbackUrl(req, platformId) {
  const baseUrl =
    process.env.PUBLIC_BASE_URL?.replace(/\/$/, '') ||
    `${req.protocol}://${req.get('host')}`;
  return `${baseUrl}/api/oauth/${platformId}/callback`;
}

export function listOAuthProviderStatuses(req) {
  return Object.values(OAUTH_PROVIDERS).map((p) => {
    const creds = getOAuthAppCredentials(p.id);
    return {
      id: p.id,
      name: p.name,
      configured: Boolean(creds?.configured),
      dynamicRegistration: Boolean(p.dynamicRegistration),
      callbackUrl: getCallbackUrl(req, p.id),
      docsUrl: p.docsUrl,
      scopes: p.scopes,
      hasClientId: Boolean(creds?.clientId),
      hasClientSecret: Boolean(creds?.clientSecret),
    };
  });
}

export function registerOAuthRoutes(app, { syncAccountById, onAccountConnected }) {
  app.get('/api/oauth/providers', (req, res) => {
    res.json({ providers: listOAuthProviderStatuses(req) });
  });

  app.put('/api/oauth/apps/:platformId', (req, res) => {
    const { platformId } = req.params;
    if (!OAUTH_PROVIDERS[platformId]) {
      return res.status(404).json({ error: `Unsupported OAuth provider "${platformId}".` });
    }
    const { clientId = '', clientSecret = '' } = req.body || {};
    const saved = getEncryptedSetting('oauthApps', {});
    saved[platformId] = {
      clientId: String(clientId).trim(),
      clientSecret: String(clientSecret).trim(),
    };
    setEncryptedSetting('oauthApps', saved);
    res.json({ ok: true, providers: listOAuthProviderStatuses(req) });
  });

  app.get('/api/oauth/:platformId/start', async (req, res) => {
    const { platformId } = req.params;
    const provider = OAUTH_PROVIDERS[platformId];
    if (!provider) {
      return res.status(404).json({ error: `Unknown OAuth provider "${platformId}".` });
    }

    const redirectUri = getCallbackUrl(req, platformId);
    const state = crypto.randomBytes(18).toString('hex');

    try {
      // Mastodon supports dynamic app registration on ANY Fediverse instance!
      if (provider.dynamicRegistration && platformId === 'mastodon') {
        const instance = String(req.query.instance || 'mastodon.social')
          .replace(/^https?:\/\//, '')
          .replace(/\/.*$/, '')
          .trim();

        const regRes = await fetch(`https://${instance}/api/v1/apps`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_name: 'Gather Social Hub',
            redirect_uris: redirectUri,
            scopes: provider.scopes.join(' '),
            website: redirectUri.replace(/\/api\/oauth\/.*$/, ''),
          }),
        });
        if (!regRes.ok) {
          throw new Error(`Could not register OAuth app on ${instance} (HTTP ${regRes.status})`);
        }
        const reg = await regRes.json();
        saveOAuthState({
          state,
          platformId,
          extra: {
            instance,
            clientId: reg.client_id,
            clientSecret: reg.client_secret,
            redirectUri,
          },
        });
        const params = new URLSearchParams({
          client_id: reg.client_id,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: provider.scopes.join(' '),
          state,
        });
        const authorizeUrl = `https://${instance}/oauth/authorize?${params.toString()}`;
        if (req.query.format === 'json') {
          return res.json({ authorizeUrl, state, redirectUri });
        }
        return res.redirect(authorizeUrl);
      }

      const creds = getOAuthAppCredentials(platformId);
      if (!creds?.clientId) {
        return res.status(400).json({
          error: `${provider.name} OAuth app is not configured yet. Add your Client ID & Secret in Settings → OAuth Apps (Callback URL: ${redirectUri}).`,
          callbackUrl: redirectUri,
          docsUrl: provider.docsUrl,
        });
      }

      let verifier = null;
      const params = new URLSearchParams({
        response_type: 'code',
        redirect_uri: redirectUri,
        scope: provider.scopes.join(platformId === 'tiktok' ? ',' : ' '),
        state,
      });
      params.set(provider.clientKeyParam || 'client_id', creds.clientId);

      if (provider.usePkce) {
        const pkce = generatePkcePair();
        verifier = pkce.verifier;
        params.set('code_challenge', pkce.challenge);
        params.set('code_challenge_method', 'S256');
      }

      saveOAuthState({ state, platformId, verifier, extra: { redirectUri } });
      const authorizeUrl = `${provider.authorizeUrl}?${params.toString()}`;
      if (req.query.format === 'json') {
        return res.json({ authorizeUrl, state, redirectUri });
      }
      return res.redirect(authorizeUrl);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/oauth/:platformId/callback', async (req, res) => {
    const { platformId } = req.params;
    const { code, state, error: oauthErr } = req.query;
    if (oauthErr) {
      return res.redirect(`/?oauth_error=${encodeURIComponent(String(oauthErr))}`);
    }
    if (!code || !state) {
      return res.redirect(`/?oauth_error=${encodeURIComponent('Missing OAuth code or state')}`);
    }

    const savedState = consumeOAuthState(String(state));
    if (!savedState || savedState.platformId !== platformId) {
      return res.redirect(`/?oauth_error=${encodeURIComponent('Invalid or expired OAuth session state')}`);
    }

    const provider = OAUTH_PROVIDERS[platformId];
    const redirectUri = savedState.extra?.redirectUri || getCallbackUrl(req, platformId);

    try {
      let tokenData = {};
      let handle = `@${platformId}_user`;
      let displayName = provider.name;
      let accountConfig = { connectionMode: 'api' };

      if (platformId === 'mastodon') {
        const { instance, clientId, clientSecret } = savedState.extra;
        const tokRes = await fetch(`https://${instance}/oauth/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            grant_type: 'authorization_code',
            code: String(code),
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
          }),
        });
        if (!tokRes.ok) throw new Error(`Mastodon token exchange failed (HTTP ${tokRes.status})`);
        tokenData = await tokRes.json();

        const meRes = await fetch(`https://${instance}/api/v1/accounts/verify_credentials`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        const me = meRes.ok ? await meRes.json() : {};
        handle = `@${me.username || 'me'}@${instance}`;
        displayName = me.display_name || me.username || `Mastodon (${instance})`;
        accountConfig = {
          handle,
          instance,
          accessToken: tokenData.access_token,
        };
      } else {
        const creds = getOAuthAppCredentials(platformId);
        const bodyParams = new URLSearchParams({
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: redirectUri,
        });
        bodyParams.set(provider.clientKeyParam || 'client_id', creds.clientId);
        if (creds.clientSecret) bodyParams.set('client_secret', creds.clientSecret);
        if (savedState.verifier) bodyParams.set('code_verifier', savedState.verifier);

        const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        if (platformId === 'x' && creds.clientSecret) {
          headers.Authorization = `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64')}`;
        }

        const tokRes = await fetch(provider.tokenUrl, {
          method: 'POST',
          headers,
          body: bodyParams.toString(),
        });
        if (!tokRes.ok) throw new Error(`${provider.name} token exchange failed (HTTP ${tokRes.status})`);
        tokenData = await tokRes.json();

        // Fetch profile handle where supported
        if (platformId === 'x' && tokenData.access_token) {
          const meRes = await fetch('https://api.x.com/2/users/me', {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          });
          if (meRes.ok) {
            const { data } = await meRes.json();
            if (data?.username) {
              handle = `@${data.username}`;
              displayName = data.name || handle;
            }
          }
        }

        accountConfig = {
          handle,
          connectionMode: 'api',
          apiToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || null,
        };
      }

      const account = {
        id: `acc_oauth_${crypto.randomBytes(4).toString('hex')}`,
        platformId,
        displayName,
        handle,
        config: accountConfig,
        enabled: true,
        collectionIds: [],
        lastSyncedAt: null,
        lastError: null,
        createdAt: new Date().toISOString(),
      };

      upsertAccount(account);
      if (syncAccountById) await syncAccountById(account.id);
      if (onAccountConnected) onAccountConnected(account);

      return res.redirect(`/?oauth_connected=${encodeURIComponent(displayName)}`);
    } catch (err) {
      return res.redirect(`/?oauth_error=${encodeURIComponent(err.message)}`);
    }
  });
}
