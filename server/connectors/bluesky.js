import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../data/uploads');

async function createBskySession(account) {
  const rawHandle = (account.config?.handle || account.handle || '').replace(/^@/, '').trim();
  const appPassword = account.config?.appPassword?.trim();
  if (!rawHandle || !appPassword) return null;
  const sessionRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: rawHandle, password: appPassword }),
  });
  if (!sessionRes.ok) {
    throw new Error(`Bluesky authentication failed (HTTP ${sessionRes.status})`);
  }
  return sessionRes.json();
}

export const blueskyConnector = {
  id: 'bluesky',
  name: 'Bluesky',
  shortCode: 'BSKY',
  category: 'open',
  color: '#0284c7',
  description: 'Live AT Protocol feed for any Bluesky handle. Add an App Password to pull your personal Home Timeline, like/repost/reply, and cross-post with images.',
  supportsLive: true,
  supportsPublish: true,
  supportsEngage: true,
  charLimit: 300,
  fields: [
    {
      name: 'handle',
      label: 'Bluesky Handle',
      type: 'text',
      required: true,
      placeholder: 'bsky.app or yourname.bsky.social',
      help: 'Works immediately with any public handle — no API key needed.',
    },
    {
      name: 'appPassword',
      label: 'App Password (optional — for Home Timeline, Engagement & Posting)',
      type: 'password',
      required: false,
      placeholder: 'xxxx-xxxx-xxxx-xxxx',
      help: 'Generate in Bluesky Settings → Privacy & Security → App Passwords. Stored encrypted at rest.',
    },
  ],
  async fetchFeed(account) {
    const rawHandle = (account.config?.handle || account.handle || '').replace(/^@/, '').trim();
    if (!rawHandle) throw new Error('Bluesky handle is required.');

    let feedItems = [];
    const appPassword = account.config?.appPassword?.trim();

    if (appPassword) {
      const session = await createBskySession(account);
      const tlRes = await fetch('https://bsky.social/xrpc/app.bsky.feed.getTimeline?limit=25', {
        headers: { Authorization: `Bearer ${session.accessJwt}` },
      });
      if (!tlRes.ok) throw new Error(`Bluesky timeline error (HTTP ${tlRes.status})`);
      const data = await tlRes.json();
      feedItems = data.feed || [];
    } else {
      const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(rawHandle)}&limit=25`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        throw new Error(`Could not load Bluesky handle "@${rawHandle}" (HTTP ${res.status})`);
      }
      const data = await res.json();
      feedItems = data.feed || [];
    }

    return feedItems.map((entry) => {
      const post = entry.post || {};
      const record = post.record || {};
      const author = post.author || {};
      const uriParts = (post.uri || '').split('/');
      const rkey = uriParts[uriParts.length - 1] || '';
      const permalink = author.handle && rkey
        ? `https://bsky.app/profile/${author.handle}/post/${rkey}`
        : null;

      const media = [];
      let linkPreview = null;
      const embed = post.embed;
      if (embed?.images) {
        for (const img of embed.images) {
          media.push({
            type: 'image',
            url: img.fullsize || img.thumb,
            thumbUrl: img.thumb,
            alt: img.alt || '',
          });
        }
      } else if (embed?.media?.images) {
        for (const img of embed.media.images) {
          media.push({
            type: 'image',
            url: img.fullsize || img.thumb,
            thumbUrl: img.thumb,
            alt: img.alt || '',
          });
        }
      } else if (embed?.thumbnail) {
        media.push({
          type: 'video',
          url: permalink || embed.thumbnail,
          thumbUrl: embed.thumbnail,
          alt: embed.alt || 'Bluesky video',
        });
      }

      const ext = embed?.external || embed?.media?.external;
      if (ext?.uri) {
        let domain = '';
        try {
          domain = new URL(ext.uri).hostname.replace(/^www\./, '');
        } catch {}
        linkPreview = {
          url: ext.uri,
          title: ext.title || ext.uri,
          description: ext.description || '',
          domain,
          imageUrl: ext.thumb || null,
        };
      }

      const isRepost = entry.reason?.$type === 'app.bsky.feed.defs#reasonRepost';
      const repostedBy = isRepost
        ? entry.reason?.by?.displayName || entry.reason?.by?.handle || null
        : null;

      const text = record.text || '';
      const tags = (text.match(/#[a-zA-Z0-9_]+/g) || []).map((t) => t.slice(1)).slice(0, 5);

      return {
        id: `${account.id}:${post.cid || post.uri}`,
        externalId: JSON.stringify({ uri: post.uri, cid: post.cid }),
        accountId: account.id,
        platformId: this.id,
        platformName: this.name,
        platformColor: this.color,
        platformIcon: this.shortCode,
        author: {
          name: author.displayName || author.handle || rawHandle,
          handle: `@${author.handle || rawHandle}`,
          avatarUrl: author.avatar || null,
          profileUrl: author.handle ? `https://bsky.app/profile/${author.handle}` : null,
        },
        title: null,
        content: text,
        url: permalink,
        publishedAt: record.createdAt || post.indexedAt || new Date().toISOString(),
        media,
        linkPreview,
        metrics: {
          likes: post.likeCount ?? 0,
          reposts: post.repostCount ?? 0,
          replies: post.replyCount ?? 0,
        },
        isRepost,
        repostedBy,
        tags,
        mode: 'live',
      };
    });
  },
  async publishPost(account, { text, media = [] }) {
    const session = await createBskySession(account);
    if (!session) {
      throw new Error('Add a Bluesky App Password to publish directly from Gather.');
    }

    const record = {
      $type: 'app.bsky.feed.post',
      text,
      createdAt: new Date().toISOString(),
    };

    // Upload attached local images as ATProto blobs if present
    const uploadedImages = [];
    for (const item of (media || []).slice(0, 4)) {
      if (!item.url) continue;
      let buf = null;
      let mime = item.mimeType || 'image/jpeg';
      if (item.url.startsWith('/uploads/')) {
        const filePath = path.join(UPLOADS_DIR, path.basename(item.url));
        if (fs.existsSync(filePath)) buf = fs.readFileSync(filePath);
      }
      if (buf) {
        const upRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.uploadBlob', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.accessJwt}`,
            'Content-Type': mime,
          },
          body: buf,
        });
        if (upRes.ok) {
          const { blob } = await upRes.json();
          uploadedImages.push({ image: blob, alt: item.alt || '' });
        }
      }
    }

    if (uploadedImages.length > 0) {
      record.embed = {
        $type: 'app.bsky.embed.images',
        images: uploadedImages,
      };
    }

    const createRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.accessJwt}`,
      },
      body: JSON.stringify({
        repo: session.did,
        collection: 'app.bsky.feed.post',
        record,
      }),
    });
    if (!createRes.ok) throw new Error(`Bluesky publish failed (HTTP ${createRes.status})`);
    return createRes.json();
  },
  async engagePost(account, post, { action, text }) {
    const session = await createBskySession(account);
    if (!session) return { remote: false };
    let ref = null;
    try {
      ref = JSON.parse(post.externalId);
    } catch {
      return { remote: false };
    }
    if (!ref?.uri || !ref?.cid) return { remote: false };

    let collection = null;
    let record = null;
    if (action === 'like') {
      collection = 'app.bsky.feed.like';
      record = { $type: collection, subject: ref, createdAt: new Date().toISOString() };
    } else if (action === 'repost') {
      collection = 'app.bsky.feed.repost';
      record = { $type: collection, subject: ref, createdAt: new Date().toISOString() };
    } else if (action === 'reply' && text) {
      collection = 'app.bsky.feed.post';
      record = {
        $type: collection,
        text,
        reply: { root: ref, parent: ref },
        createdAt: new Date().toISOString(),
      };
    }
    if (!collection) return { remote: false };

    const res = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.accessJwt}`,
      },
      body: JSON.stringify({ repo: session.did, collection, record }),
    });
    return { remote: res.ok };
  },
};
