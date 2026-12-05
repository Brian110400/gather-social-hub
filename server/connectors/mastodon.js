import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripHtml } from './rss.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../data/uploads');

function parseMastodonHandle(input, fallbackInstance = 'mastodon.social') {
  const cleaned = (input || '').trim().replace(/^@/, '');
  if (cleaned.includes('@')) {
    const [username, instance] = cleaned.split('@');
    return { username, instance };
  }
  return { username: cleaned, instance: fallbackInstance.replace(/^https?:\/\//, '').replace(/\/$/, '') };
}

export const mastodonConnector = {
  id: 'mastodon',
  name: 'Mastodon / Fediverse',
  shortCode: 'MSTD',
  category: 'open',
  color: '#4f46e5',
  description: 'Connect any Mastodon, Pixelfed, or Fediverse account by @user@instance — or sign in via one-click OAuth for Home Timeline, engagement, and image posting.',
  supportsLive: true,
  supportsPublish: true,
  supportsEngage: true,
  supportsOAuth: true,
  charLimit: 500,
  fields: [
    {
      name: 'handle',
      label: 'Fediverse Handle',
      type: 'text',
      required: true,
      placeholder: '@Gargron@mastodon.social or @user@hachyderm.io',
      help: 'Works with any Mastodon-compatible server.',
    },
    {
      name: 'accessToken',
      label: 'Access Token (optional — for Home Timeline, Replies & Posting)',
      type: 'password',
      required: false,
      placeholder: 'Paste token from Preferences → Development, or use Sign In with Mastodon',
    },
  ],
  async fetchFeed(account) {
    const rawHandle = account.config?.handle || account.handle;
    const { username, instance } = parseMastodonHandle(rawHandle, account.config?.instance || 'mastodon.social');
    if (!username || !instance) {
      throw new Error('Provide a Fediverse handle such as @Gargron@mastodon.social.');
    }

    const token = account.config?.accessToken?.trim();
    let statuses = [];

    if (token) {
      const res = await fetch(`https://${instance}/api/v1/timelines/home?limit=25`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`Mastodon home timeline error (HTTP ${res.status})`);
      statuses = await res.json();
    } else {
      const lookupRes = await fetch(
        `https://${instance}/api/v1/accounts/lookup?acct=${encodeURIComponent(username)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!lookupRes.ok) {
        throw new Error(`Could not find @${username}@${instance} (HTTP ${lookupRes.status})`);
      }
      const user = await lookupRes.json();
      const statusRes = await fetch(
        `https://${instance}/api/v1/accounts/${user.id}/statuses?limit=25&exclude_replies=true`,
        { headers: { Accept: 'application/json' } }
      );
      if (!statusRes.ok) throw new Error(`Mastodon statuses error (HTTP ${statusRes.status})`);
      statuses = await statusRes.json();
    }

    return statuses.map((item) => {
      const isRepost = Boolean(item.reblog);
      const status = item.reblog || item;
      const acct = status.account || {};
      const media = (status.media_attachments || [])
        .filter((m) => m.type === 'image' || m.type === 'video' || m.type === 'gifv')
        .map((m) => ({
          type: m.type === 'image' ? 'image' : 'video',
          url: m.url || m.remote_url,
          thumbUrl: m.preview_url || m.url,
          alt: m.description || '',
        }));

      const card = status.card;
      let linkPreview = null;
      if (card?.url && media.length === 0) {
        let domain = '';
        try {
          domain = new URL(card.url).hostname.replace(/^www\./, '');
        } catch {}
        linkPreview = {
          url: card.url,
          title: card.title || card.url,
          description: card.description || '',
          domain,
          imageUrl: card.image || null,
        };
      }

      return {
        id: `${account.id}:${item.id}`,
        externalId: String(status.id),
        accountId: account.id,
        platformId: this.id,
        platformName: this.name,
        platformColor: this.color,
        platformIcon: this.shortCode,
        author: {
          name: acct.display_name || acct.username || username,
          handle: `@${acct.acct?.includes('@') ? acct.acct : `${acct.username || username}@${instance}`}`,
          avatarUrl: acct.avatar || null,
          profileUrl: acct.url || null,
        },
        title: status.spoiler_text || null,
        content: stripHtml(status.content || ''),
        url: status.url || status.uri || null,
        publishedAt: status.created_at || new Date().toISOString(),
        media,
        linkPreview,
        metrics: {
          likes: status.favourites_count ?? 0,
          reposts: status.reblogs_count ?? 0,
          replies: status.replies_count ?? 0,
        },
        isRepost,
        repostedBy: isRepost ? item.account?.display_name || item.account?.username || null : null,
        tags: (status.tags || []).map((t) => t.name).slice(0, 5),
        mode: 'live',
      };
    });
  },
  async publishPost(account, { text, media = [] }) {
    const token = account.config?.accessToken?.trim();
    if (!token) throw new Error('Add a Mastodon Access Token or sign in via OAuth to publish directly.');
    const { instance } = parseMastodonHandle(account.config?.handle || account.handle, account.config?.instance);

    const mediaIds = [];
    for (const item of (media || []).slice(0, 4)) {
      if (item.url?.startsWith('/uploads/')) {
        const filePath = path.join(UPLOADS_DIR, path.basename(item.url));
        if (fs.existsSync(filePath)) {
          const form = new FormData();
          const blob = new Blob([fs.readFileSync(filePath)], { type: item.mimeType || 'image/jpeg' });
          form.append('file', blob, path.basename(filePath));
          if (item.alt) form.append('description', item.alt);
          const upRes = await fetch(`https://${instance}/api/v2/media`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: form,
          });
          if (upRes.ok) {
            const uploaded = await upRes.json();
            if (uploaded.id) mediaIds.push(uploaded.id);
          }
        }
      }
    }

    const res = await fetch(`https://${instance}/api/v1/statuses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: text, media_ids: mediaIds }),
    });
    if (!res.ok) throw new Error(`Mastodon publish failed (HTTP ${res.status})`);
    return res.json();
  },
  async engagePost(account, post, { action, text }) {
    const token = account.config?.accessToken?.trim();
    if (!token || !post.externalId || post.externalId.startsWith('seed-')) return { remote: false };
    const { instance } = parseMastodonHandle(account.config?.handle || account.handle, account.config?.instance);

    if (action === 'like') {
      const res = await fetch(`https://${instance}/api/v1/statuses/${post.externalId}/favourite`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      return { remote: res.ok };
    }
    if (action === 'repost') {
      const res = await fetch(`https://${instance}/api/v1/statuses/${post.externalId}/reblog`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      return { remote: res.ok };
    }
    if (action === 'reply' && text) {
      const res = await fetch(`https://${instance}/api/v1/statuses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: text, in_reply_to_id: post.externalId }),
      });
      return { remote: res.ok };
    }
    return { remote: false };
  },
};
