import { parseFeedFromUrl, stripHtml } from './rss.js';

export function getByPath(obj, path) {
  if (!obj || !path) return undefined;
  const clean = path.trim();
  if (!clean || clean === '$') return obj;
  return clean.split('.').reduce((acc, part) => {
    if (acc === null || acc === undefined) return undefined;
    const arrayMatch = part.match(/^([^\[]+)\[(\d+)\]$/);
    if (arrayMatch) {
      const arr = acc[arrayMatch[1]];
      return Array.isArray(arr) ? arr[Number(arrayMatch[2])] : undefined;
    }
    return acc[part];
  }, obj);
}

/**
 * Turns a user-defined Custom Platform definition (saved in store.customPlugins)
 * into a first-class ConnectorPlugin that works identically to built-in platforms.
 */
export function buildCustomConnector(pluginDef) {
  const modeType = pluginDef.driver || 'json_api'; // 'json_api' | 'rss_template' | 'webhook'

  const fields =
    modeType === 'webhook'
      ? [
          {
            name: 'handle',
            label: 'Source Label / Channel Name',
            type: 'text',
            required: true,
            placeholder: `e.g. My ${pluginDef.name} Feed`,
            help: 'Once connected, Gather gives you a unique Webhook URL to push posts from Zapier, Make, IFTTT, n8n, or any script.',
          },
        ]
      : modeType === 'rss_template'
      ? [
          {
            name: 'handle',
            label: 'Account Handle / Identifier',
            type: 'text',
            required: true,
            placeholder: 'username',
            help: `Replaces {handle} inside: ${pluginDef.endpointTemplate || ''}`,
          },
        ]
      : [
          {
            name: 'handle',
            label: 'Account / Endpoint Identifier',
            type: 'text',
            required: true,
            placeholder: 'username or channel',
            help: pluginDef.endpointTemplate?.includes('{handle}')
              ? `Interpolated into ${pluginDef.endpointTemplate}`
              : `Uses endpoint ${pluginDef.endpointTemplate}`,
          },
          {
            name: 'authSecret',
            label: 'API Key / Bearer Token (optional override)',
            type: 'password',
            required: false,
            placeholder: 'Leave blank to use plugin default auth',
          },
        ];

  return {
    id: pluginDef.id,
    name: pluginDef.name,
    shortCode: (pluginDef.shortCode || pluginDef.name.slice(0, 4)).toUpperCase(),
    category: 'custom',
    color: pluginDef.color || '#c9532b',
    description:
      pluginDef.description ||
      `Custom ${modeType === 'webhook' ? 'Webhook' : modeType === 'rss_template' ? 'RSS Bridge' : 'JSON API'} connector for ${pluginDef.name}.`,
    supportsLive: true,
    supportsPublish: Boolean(pluginDef.publishWebhookUrl),
    isCustomPlugin: true,
    driver: modeType,
    pluginDef,
    fields,
    async fetchFeed(account) {
      const handle = (account.config?.handle || account.handle || '').trim();

      if (modeType === 'webhook') {
        // Webhook accounts receive pushed posts via POST /api/webhooks/:accountId;
        // returning null tells the sync engine to preserve existing pushed posts.
        return null;
      }

      const targetUrl = (pluginDef.endpointTemplate || '').replace(
        /\{handle\}/g,
        encodeURIComponent(handle.replace(/^@/, ''))
      );
      if (!targetUrl) throw new Error(`Custom plugin "${pluginDef.name}" has no endpoint URL configured.`);

      if (modeType === 'rss_template') {
        return parseFeedFromUrl(targetUrl, {
          account,
          platformId: this.id,
          platformName: this.name,
          platformColor: this.color,
          platformIcon: this.shortCode,
          mode: 'bridge',
        });
      }

      // REST / JSON API mode
      const headers = {
        Accept: 'application/json',
        'User-Agent': 'GatherSocialHub/1.0',
      };
      const secret = account.config?.authSecret?.trim() || pluginDef.authValue?.trim();
      let finalUrl = targetUrl;

      if (secret) {
        if (pluginDef.authType === 'bearer') {
          headers.Authorization = `Bearer ${secret}`;
        } else if (pluginDef.authType === 'header' && pluginDef.authHeaderName) {
          headers[pluginDef.authHeaderName] = secret;
        } else if (pluginDef.authType === 'query' && pluginDef.authHeaderName) {
          const sep = finalUrl.includes('?') ? '&' : '?';
          finalUrl = `${finalUrl}${sep}${encodeURIComponent(pluginDef.authHeaderName)}=${encodeURIComponent(secret)}`;
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(finalUrl, { headers, signal: controller.signal });
        if (!res.ok) throw new Error(`${pluginDef.name} API returned HTTP ${res.status}`);
        const json = await res.json();

        const map = pluginDef.mapping || {};
        const rawItems = map.itemsPath ? getByPath(json, map.itemsPath) : Array.isArray(json) ? json : json.items || json.data || [];
        if (!Array.isArray(rawItems)) {
          throw new Error(
            `Expected an array at "${map.itemsPath || '(root)'}", got ${typeof rawItems}. Check your Items Path mapping.`
          );
        }

        return rawItems.slice(0, 25).map((item, idx) => {
          const externalId = String(getByPath(item, map.idField) ?? getByPath(item, 'id') ?? idx);
          const authorName =
            String(getByPath(item, map.authorNameField) || account.displayName || pluginDef.name);
          const authorHandle = String(
            getByPath(item, map.authorHandleField) || handle || pluginDef.shortCode
          );
          const rawText = getByPath(item, map.textField) ?? getByPath(item, 'text') ?? getByPath(item, 'body') ?? '';
          const title = map.titleField ? getByPath(item, map.titleField) || null : null;
          const url = getByPath(item, map.urlField) || null;
          const rawDate = getByPath(item, map.dateField);
          const parsedDate = rawDate ? new Date(typeof rawDate === 'number' && rawDate < 1e12 ? rawDate * 1000 : rawDate) : new Date();
          const imageUrl = map.imageField ? getByPath(item, map.imageField) : null;
          const likes = map.likesField ? Number(getByPath(item, map.likesField) || 0) : undefined;

          return {
            id: `${account.id}:${externalId}`,
            externalId,
            accountId: account.id,
            platformId: this.id,
            platformName: this.name,
            platformColor: this.color,
            platformIcon: this.shortCode,
            author: {
              name: authorName,
              handle: authorHandle.startsWith('@') ? authorHandle : `@${authorHandle}`,
              avatarUrl: map.avatarField ? getByPath(item, map.avatarField) || null : null,
              profileUrl: url,
            },
            title: title ? String(title) : null,
            content: stripHtml(String(rawText)).slice(0, 1200),
            url: url ? String(url) : null,
            publishedAt: Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString(),
            media: imageUrl ? [{ type: 'image', url: String(imageUrl), alt: title || '' }] : [],
            linkPreview: null,
            metrics: likes !== undefined ? { likes } : {},
            isRepost: false,
            repostedBy: null,
            tags: [],
            mode: 'live',
          };
        });
      } finally {
        clearTimeout(timer);
      }
    },
    async publishPost(account, { text }) {
      if (!pluginDef.publishWebhookUrl) {
        throw new Error(`No outbound publish webhook configured for ${pluginDef.name}.`);
      }
      const res = await fetch(pluginDef.publishWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: pluginDef.name,
          account: account.displayName,
          handle: account.handle,
          text,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error(`Publish webhook failed (HTTP ${res.status})`);
      return { ok: true };
    },
  };
}
