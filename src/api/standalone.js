// ============================================================================
// Gather On-Device Standalone Engine (for Android APK / Offline Mobile Mode)
// Uses Android's native GatherNative.httpRequest bridge to fetch live feeds
// directly from Bluesky, Mastodon, Reddit, YouTube, RSS, Hacker News, and
// any Custom JSON API / RSS Bridge without CORS or an external server.
// ============================================================================

const STORAGE_KEY = 'gather_standalone_state_v1';

function uid(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function nativeHttp(url, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    try {
      if (window.GatherNative && typeof window.GatherNative.httpRequest === 'function') {
        const raw = window.GatherNative.httpRequest(
          url,
          method,
          JSON.stringify(headers || {}),
          body ? (typeof body === 'string' ? body : JSON.stringify(body)) : ''
        );
        const parsed = JSON.parse(raw);
        if (parsed.error) return reject(new Error(parsed.error));
        return resolve({
          ok: parsed.status >= 200 && parsed.status < 300,
          status: parsed.status,
          contentType: parsed.contentType || '',
          text: parsed.body || '',
        });
      }
      // Browser fallback
      fetch(url, { method, headers, body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined })
        .then(async (res) => ({
          ok: res.ok,
          status: res.status,
          contentType: res.headers.get('content-type') || '',
          text: await res.text(),
        }))
        .then(resolve)
        .catch(reject);
    } catch (err) {
      reject(err);
    }
  });
}

function stripHtml(html = '') {
  if (!html) return '';
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getByPath(obj, path) {
  if (!obj || !path) return undefined;
  const clean = path.trim();
  if (!clean || clean === '$') return obj;
  return clean.split('.').reduce((acc, part) => {
    if (acc === null || acc === undefined) return undefined;
    const m = part.match(/^([^\[]+)\[(\d+)\]$/);
    if (m) return Array.isArray(acc[m[1]]) ? acc[m[1]][Number(m[2])] : undefined;
    return acc[part];
  }, obj);
}

function createInitialState() {
  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60 * 1000).toISOString();
  return {
    syncConfig: { autoSyncMinutes: 10, dedupeEnabled: true },
    customPlugins: [
      {
        id: 'custom_devto_example',
        name: 'DEV Community',
        shortCode: 'DEV',
        color: '#18181b',
        description: 'Example Custom JSON API connector: live developer posts from DEV.to.',
        driver: 'json_api',
        endpointTemplate: 'https://dev.to/api/articles?username={handle}&per_page=10',
        authType: 'none',
        authHeaderName: '',
        authValue: '',
        mapping: {
          itemsPath: '',
          idField: 'id',
          authorNameField: 'user.name',
          authorHandleField: 'user.username',
          titleField: 'title',
          textField: 'description',
          urlField: 'url',
          dateField: 'published_at',
          imageField: 'cover_image',
          likesField: 'public_reactions_count',
        },
      },
    ],
    collections: [
      { id: 'col_tech', name: 'Tech & Open Web', color: '#0284c7' },
      { id: 'col_creative', name: 'Photography & Audio', color: '#c9532b' },
    ],
    accounts: [
      {
        id: 'acc_bluesky_1',
        platformId: 'bluesky',
        displayName: 'Bluesky',
        handle: '@bsky.app',
        config: { handle: 'bsky.app' },
        enabled: true,
        collectionIds: ['col_tech'],
        lastSyncedAt: minsAgo(4),
        lastError: null,
        createdAt: minsAgo(1440),
      },
      {
        id: 'acc_instagram_1',
        platformId: 'instagram',
        displayName: 'Elena Vance Studio',
        handle: '@elenavance',
        config: { handle: '@elenavance', connectionMode: 'sandbox' },
        enabled: true,
        collectionIds: ['col_creative'],
        lastSyncedAt: minsAgo(6),
        lastError: null,
        createdAt: minsAgo(1400),
      },
      {
        id: 'acc_x_1',
        platformId: 'x',
        displayName: 'Marcus Chen',
        handle: '@marcusbuilds',
        config: { handle: '@marcusbuilds', connectionMode: 'sandbox' },
        enabled: true,
        collectionIds: ['col_tech'],
        lastSyncedAt: minsAgo(9),
        lastError: null,
        createdAt: minsAgo(1380),
      },
      {
        id: 'acc_mastodon_1',
        platformId: 'mastodon',
        displayName: 'Eugen Rochko',
        handle: '@Gargron@mastodon.social',
        config: { handle: '@Gargron@mastodon.social' },
        enabled: true,
        collectionIds: ['col_tech'],
        lastSyncedAt: minsAgo(12),
        lastError: null,
        createdAt: minsAgo(1350),
      },
      {
        id: 'acc_tiktok_1',
        platformId: 'tiktok',
        displayName: 'Analog Craft Lab',
        handle: '@analogcraftlab',
        config: { handle: '@analogcraftlab', connectionMode: 'sandbox' },
        enabled: true,
        collectionIds: ['col_creative'],
        lastSyncedAt: minsAgo(15),
        lastError: null,
        createdAt: minsAgo(1300),
      },
    ],
    posts: [
      {
        id: 'acc_x_1:seed-1',
        externalId: 'seed-1',
        accountId: 'acc_x_1',
        platformId: 'x',
        platformName: 'X (Twitter)',
        platformColor: '#18181b',
        platformIcon: 'X',
        author: { name: 'Marcus Chen', handle: '@marcusbuilds', avatarUrl: null, profileUrl: 'https://x.com/marcusbuilds' },
        title: null,
        content: 'Morning ritual before opening Slack or email: pour-over coffee, paper notebook, and 10 minutes reading my unified chronological feed. Zero algorithmic outrage, just the people I chose to follow.',
        url: 'https://x.com/marcusbuilds',
        publishedAt: minsAgo(14),
        media: [{ type: 'image', url: '/images/coffee-desk.jpg', alt: 'Sunlit wooden desk with pour-over coffee and notebook' }],
        linkPreview: null,
        metrics: { likes: 842, reposts: 119, replies: 38 },
        isRepost: false,
        repostedBy: null,
        tags: ['calmtech', 'routine'],
        mode: 'sandbox',
        userLiked: false,
        userReposted: false,
        replies: [],
      },
      {
        id: 'acc_bluesky_1:seed-2',
        externalId: 'seed-2',
        accountId: 'acc_bluesky_1',
        platformId: 'bluesky',
        platformName: 'Bluesky',
        platformColor: '#0284c7',
        platformIcon: 'BSKY',
        author: { name: 'Bluesky', handle: '@bsky.app', avatarUrl: null, profileUrl: 'https://bsky.app/profile/bsky.app' },
        title: null,
        content: 'Tap Sync in the top bar to pull live posts directly from Bluesky, Mastodon, Reddit, YouTube, RSS, or any custom platform right on your Android device — no external server needed.',
        url: 'https://bsky.app/profile/bsky.app',
        publishedAt: minsAgo(32),
        media: [],
        linkPreview: {
          url: 'https://docs.bsky.app',
          title: 'AT Protocol & Bluesky Open Feeds',
          description: 'Public feeds, custom algorithms, and open developer documentation.',
          domain: 'docs.bsky.app',
          imageUrl: null,
        },
        metrics: { likes: 1920, reposts: 410, replies: 112 },
        isRepost: false,
        repostedBy: null,
        tags: ['atproto', 'openweb'],
        mode: 'live',
        userLiked: false,
        userReposted: false,
        replies: [],
      },
      {
        id: 'acc_instagram_1:seed-3',
        externalId: 'seed-3',
        accountId: 'acc_instagram_1',
        platformId: 'instagram',
        platformName: 'Instagram',
        platformColor: '#db2777',
        platformIcon: 'IG',
        author: { name: 'Elena Vance Studio', handle: '@elenavance', avatarUrl: null, profileUrl: 'https://instagram.com/elenavance' },
        title: null,
        content: 'Caught the last fifteen minutes of warm light along the Oregon coast before the fog swept across the headland. Shot on medium format film.',
        url: 'https://instagram.com/elenavance',
        publishedAt: minsAgo(58),
        media: [{ type: 'image', url: '/images/coastal-trail.jpg', alt: 'Coastal hiking trail at golden hour' }],
        linkPreview: null,
        metrics: { likes: 3140, reposts: 0, replies: 84 },
        isRepost: false,
        repostedBy: null,
        tags: ['filmphotography', 'pnw'],
        mode: 'sandbox',
        userLiked: false,
        userReposted: false,
        replies: [],
      },
      {
        id: 'acc_tiktok_1:seed-5',
        externalId: 'seed-5',
        accountId: 'acc_tiktok_1',
        platformId: 'tiktok',
        platformName: 'TikTok',
        platformColor: '#0f766e',
        platformIcon: 'TT',
        author: { name: 'Analog Craft Lab', handle: '@analogcraftlab', avatarUrl: null, profileUrl: 'https://www.tiktok.com/@analogcraftlab' },
        title: 'Building a warm tape-loop texture with 3 modular voices',
        content: 'Testing the speckled ceramic studio monitors with a generative Eurorack patch. No computer, no presets — just voltage control.',
        url: 'https://www.tiktok.com/@analogcraftlab',
        publishedAt: minsAgo(135),
        media: [{ type: 'video', url: 'https://www.tiktok.com/@analogcraftlab', thumbUrl: '/images/studio-synth.jpg', alt: 'Modular synth studio' }],
        linkPreview: null,
        metrics: { likes: 14800, reposts: 980, replies: 264 },
        isRepost: false,
        repostedBy: null,
        tags: ['modularsynth', 'sounddesign'],
        mode: 'sandbox',
        userLiked: false,
        userReposted: false,
        replies: [],
      },
      {
        id: 'acc_mastodon_1:seed-6',
        externalId: 'seed-6',
        accountId: 'acc_mastodon_1',
        platformId: 'mastodon',
        platformName: 'Mastodon / Fediverse',
        platformColor: '#4f46e5',
        platformIcon: 'MSTD',
        author: { name: 'Eugen Rochko', handle: '@Gargron@mastodon.social', avatarUrl: null, profileUrl: 'https://mastodon.social/@Gargron' },
        title: null,
        content: 'The Fediverse works best when you choose your own reading experience. Plug in any Mastodon, Pixelfed, or ActivityPub account.',
        url: 'https://mastodon.social/@Gargron',
        publishedAt: minsAgo(190),
        media: [],
        linkPreview: null,
        metrics: { likes: 625, reposts: 184, replies: 47 },
        isRepost: false,
        repostedBy: null,
        tags: ['fediverse', 'mastodon'],
        mode: 'live',
        userLiked: false,
        userReposted: false,
        replies: [],
      },
    ],
    bookmarks: ['acc_instagram_1:seed-3'],
    readIds: [],
    mutes: [{ id: 'mute_1', type: 'keyword', value: 'sponsored giveaway', createdAt: minsAgo(1000) }],
    drafts: [],
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  const fresh = createInitialState();
  saveState(fresh);
  return fresh;
}

function saveState(st) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {}
}

const BUILTIN_CONNECTOR_META = [
  {
    id: 'bluesky',
    name: 'Bluesky',
    shortCode: 'BSKY',
    category: 'open',
    color: '#0284c7',
    description: 'Live AT Protocol feed directly from your device. Optional App Password unlocks Home Timeline & posting.',
    supportsLive: true,
    supportsPublish: true,
    charLimit: 300,
    fields: [
      { name: 'handle', label: 'Bluesky Handle', type: 'text', required: true, placeholder: 'bsky.app or yourname.bsky.social' },
      { name: 'appPassword', label: 'App Password (optional)', type: 'password', required: false, placeholder: 'xxxx-xxxx-xxxx-xxxx' },
    ],
  },
  {
    id: 'mastodon',
    name: 'Mastodon / Fediverse',
    shortCode: 'MSTD',
    category: 'open',
    color: '#4f46e5',
    description: 'Live posts from any Mastodon or Fediverse server (@user@instance).',
    supportsLive: true,
    supportsPublish: true,
    charLimit: 500,
    fields: [
      { name: 'handle', label: 'Fediverse Handle', type: 'text', required: true, placeholder: '@Gargron@mastodon.social' },
      { name: 'accessToken', label: 'Access Token (optional)', type: 'password', required: false, placeholder: 'For Home Timeline & Posting' },
    ],
  },
  {
    id: 'reddit',
    name: 'Reddit',
    shortCode: 'RDDT',
    category: 'open',
    color: '#ea580c',
    description: 'Live posts from any subreddit (r/technology) or Reddit user.',
    supportsLive: true,
    supportsPublish: false,
    fields: [
      { name: 'target', label: 'Subreddit or User', type: 'text', required: true, placeholder: 'r/design or r/technology' },
      { name: 'sort', label: 'Sort Order', type: 'select', options: ['hot', 'new', 'top'], defaultValue: 'hot' },
    ],
  },
  {
    id: 'youtube',
    name: 'YouTube',
    shortCode: 'YT',
    category: 'open',
    color: '#dc2626',
    description: 'Live uploads from any YouTube channel via official Atom feeds.',
    supportsLive: true,
    supportsPublish: false,
    fields: [
      { name: 'channel', label: 'Channel @handle or UC... ID', type: 'text', required: true, placeholder: '@mkbhd or UC_x5XG1OV2P6uZZ5FSM9Ttw' },
    ],
  },
  {
    id: 'rss',
    name: 'RSS / Substack / Blog',
    shortCode: 'RSS',
    category: 'open',
    color: '#d97706',
    description: 'Connect any RSS, Atom, JSON Feed, Substack, Medium, or RSSHub bridge URL.',
    supportsLive: true,
    supportsPublish: false,
    fields: [
      { name: 'feedUrl', label: 'Feed URL', type: 'url', required: true, placeholder: 'https://example.substack.com/feed' },
    ],
  },
  {
    id: 'hackernews',
    name: 'Hacker News',
    shortCode: 'HN',
    category: 'open',
    color: '#ea580c',
    description: 'Live Top, Best, New, or Show HN stories.',
    supportsLive: true,
    supportsPublish: false,
    fields: [
      {
        name: 'feedType',
        label: 'Story Feed',
        type: 'select',
        options: ['topstories', 'beststories', 'newstories', 'showstories'],
        optionLabels: { topstories: 'Top Stories', beststories: 'Best Stories', newstories: 'Newest', showstories: 'Show HN' },
        defaultValue: 'topstories',
      },
    ],
  },
  ...['x', 'instagram', 'tiktok', 'threads', 'linkedin', 'facebook', 'twitch'].map((id) => {
    const names = {
      x: ['X (Twitter)', 'X', '#18181b', 280],
      instagram: ['Instagram', 'IG', '#db2777', 2200],
      tiktok: ['TikTok', 'TT', '#0f766e', 2200],
      threads: ['Threads', 'THR', '#27272a', 500],
      linkedin: ['LinkedIn', 'IN', '#0369a1', 3000],
      facebook: ['Facebook', 'FB', '#1d4ed8', 5000],
      twitch: ['Twitch', 'TW', '#7c3aed', 500],
    }[id];
    return {
      id,
      name: names[0],
      shortCode: names[1],
      category: 'major',
      color: names[2],
      charLimit: names[3],
      description: `Plug in ${names[0]} via RSSHub/OpenRSS bridge URL, API token, or instant Sandbox mode.`,
      supportsLive: true,
      supportsPublish: false,
      fields: [
        { name: 'handle', label: `${names[0]} Handle`, type: 'text', required: true, placeholder: '@username' },
        {
          name: 'connectionMode',
          label: 'Connection Method',
          type: 'select',
          options: ['sandbox', 'bridge', 'api'],
          optionLabels: {
            sandbox: 'Instant Sandbox Preview',
            bridge: 'RSS / RSSHub Bridge URL (live)',
            api: 'Official API Bearer Token (live)',
          },
          defaultValue: 'sandbox',
        },
        { name: 'bridgeUrl', label: 'RSS / Bridge Feed URL', type: 'url', required: false, placeholder: `https://rsshub.app/${id}/user/username` },
        { name: 'apiToken', label: 'API Token', type: 'password', required: false, placeholder: 'Paste Bearer / Access Token' },
      ],
    };
  }),
];

function parseRssXmlInBrowser(xmlText, { account, platformId, platformName, platformColor, platformIcon, mode = 'live' }) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const entries = Array.from(doc.querySelectorAll('entry'));
  if (entries.length > 0) {
    const feedTitle = doc.querySelector('feed > title')?.textContent || account.displayName;
    return entries.slice(0, 20).map((el, idx) => {
      const id = el.querySelector('id')?.textContent || String(idx);
      const title = el.querySelector('title')?.textContent || null;
      const content = stripHtml(
        el.querySelector('content')?.textContent ||
          el.querySelector('summary')?.textContent ||
          el.getElementsByTagName('media:description')[0]?.textContent ||
          ''
      );
      const linkEl = el.querySelector('link[rel="alternate"]') || el.querySelector('link');
      const url = linkEl?.getAttribute('href') || linkEl?.textContent || null;
      const author = el.querySelector('author > name')?.textContent || feedTitle;
      const pub = el.querySelector('published')?.textContent || el.querySelector('updated')?.textContent || new Date().toISOString();
      const thumb = el.getElementsByTagName('media:thumbnail')[0]?.getAttribute('url');
      return {
        id: `${account.id}:${id}`,
        externalId: id,
        accountId: account.id,
        platformId,
        platformName,
        platformColor,
        platformIcon,
        author: { name: author, handle: account.handle || feedTitle, avatarUrl: null, profileUrl: url },
        title,
        content: content.slice(0, 1000),
        url,
        publishedAt: new Date(pub).toISOString(),
        media: thumb ? [{ type: (url || '').includes('youtube.com') ? 'video' : 'image', url: url || thumb, thumbUrl: thumb, alt: title || '' }] : [],
        linkPreview: null,
        metrics: {},
        isRepost: false,
        repostedBy: null,
        tags: [],
        mode,
        userLiked: false,
        userReposted: false,
        replies: [],
      };
    });
  }

  const items = Array.from(doc.querySelectorAll('item'));
  const chTitle = doc.querySelector('channel > title')?.textContent || account.displayName;
  return items.slice(0, 20).map((el, idx) => {
    const id = el.querySelector('guid')?.textContent || el.querySelector('link')?.textContent || String(idx);
    const title = el.querySelector('title')?.textContent || null;
    const desc = stripHtml(el.querySelector('description')?.textContent || '');
    const url = el.querySelector('link')?.textContent || null;
    const pub = el.querySelector('pubDate')?.textContent || new Date().toISOString();
    const dt = new Date(pub);
    return {
      id: `${account.id}:${id}`,
      externalId: id,
      accountId: account.id,
      platformId,
      platformName,
      platformColor,
      platformIcon,
      author: { name: chTitle, handle: account.handle || chTitle, avatarUrl: null, profileUrl: url },
      title,
      content: desc.slice(0, 1000),
      url,
      publishedAt: Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString(),
      media: [],
      linkPreview: null,
      metrics: {},
      isRepost: false,
      repostedBy: null,
      tags: [],
      mode,
      userLiked: false,
      userReposted: false,
      replies: [],
    };
  });
}

async function fetchAccountLive(st, account) {
  const pid = account.platformId;
  const custom = st.customPlugins.find((p) => p.id === pid);

  if (pid === 'bluesky') {
    const handle = (account.config?.handle || account.handle || '').replace(/^@/, '').trim();
    const res = await nativeHttp(
      `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(handle)}&limit=20`
    );
    if (!res.ok) throw new Error(`Bluesky error (HTTP ${res.status})`);
    const data = JSON.parse(res.text);
    return (data.feed || []).map((entry) => {
      const post = entry.post || {};
      const rec = post.record || {};
      const author = post.author || {};
      const rkey = (post.uri || '').split('/').pop() || '';
      const media = (post.embed?.images || []).map((i) => ({
        type: 'image',
        url: i.fullsize || i.thumb,
        thumbUrl: i.thumb,
        alt: i.alt || '',
      }));
      return {
        id: `${account.id}:${post.cid || post.uri}`,
        externalId: post.cid || post.uri,
        accountId: account.id,
        platformId: 'bluesky',
        platformName: 'Bluesky',
        platformColor: '#0284c7',
        platformIcon: 'BSKY',
        author: {
          name: author.displayName || author.handle || handle,
          handle: `@${author.handle || handle}`,
          avatarUrl: author.avatar || null,
          profileUrl: `https://bsky.app/profile/${author.handle || handle}`,
        },
        title: null,
        content: rec.text || '',
        url: author.handle && rkey ? `https://bsky.app/profile/${author.handle}/post/${rkey}` : null,
        publishedAt: rec.createdAt || new Date().toISOString(),
        media,
        linkPreview: null,
        metrics: { likes: post.likeCount ?? 0, reposts: post.repostCount ?? 0, replies: post.replyCount ?? 0 },
        isRepost: false,
        repostedBy: null,
        tags: [],
        mode: 'live',
        userLiked: false,
        userReposted: false,
        replies: [],
      };
    });
  }

  if (pid === 'mastodon') {
    const cleaned = (account.config?.handle || account.handle || '').replace(/^@/, '').trim();
    const [user, instance = 'mastodon.social'] = cleaned.split('@');
    const look = await nativeHttp(`https://${instance}/api/v1/accounts/lookup?acct=${encodeURIComponent(user)}`);
    if (!look.ok) throw new Error(`Mastodon lookup failed (HTTP ${look.status})`);
    const acctObj = JSON.parse(look.text);
    const stRes = await nativeHttp(`https://${instance}/api/v1/accounts/${acctObj.id}/statuses?limit=20&exclude_replies=true`);
    if (!stRes.ok) throw new Error(`Mastodon statuses error (HTTP ${stRes.status})`);
    const items = JSON.parse(stRes.text);
    return items.map((item) => {
      const s = item.reblog || item;
      return {
        id: `${account.id}:${item.id}`,
        externalId: String(s.id),
        accountId: account.id,
        platformId: 'mastodon',
        platformName: 'Mastodon / Fediverse',
        platformColor: '#4f46e5',
        platformIcon: 'MSTD',
        author: {
          name: s.account?.display_name || s.account?.username || user,
          handle: `@${s.account?.acct || cleaned}`,
          avatarUrl: s.account?.avatar || null,
          profileUrl: s.account?.url || null,
        },
        title: s.spoiler_text || null,
        content: stripHtml(s.content || ''),
        url: s.url || null,
        publishedAt: s.created_at || new Date().toISOString(),
        media: (s.media_attachments || [])
          .filter((m) => m.type === 'image')
          .map((m) => ({ type: 'image', url: m.url, thumbUrl: m.preview_url || m.url, alt: m.description || '' })),
        linkPreview: null,
        metrics: { likes: s.favourites_count ?? 0, reposts: s.reblogs_count ?? 0, replies: s.replies_count ?? 0 },
        isRepost: Boolean(item.reblog),
        repostedBy: item.reblog ? item.account?.display_name || item.account?.username : null,
        tags: (s.tags || []).map((t) => t.name).slice(0, 5),
        mode: 'live',
        userLiked: false,
        userReposted: false,
        replies: [],
      };
    });
  }

  if (pid === 'reddit') {
    let target = (account.config?.target || account.handle || '').trim();
    if (!target.startsWith('r/') && !target.startsWith('u/')) target = `r/${target}`;
    const sort = account.config?.sort || 'hot';
    const res = await nativeHttp(`https://www.reddit.com/${target}/${sort}.json?limit=18&raw_json=1`, {
      headers: { 'User-Agent': 'GatherAndroid/1.0' },
    });
    if (!res.ok) throw new Error(`Reddit error (HTTP ${res.status})`);
    const data = JSON.parse(res.text);
    return (data?.data?.children || []).map(({ data: p }) => ({
      id: `${account.id}:${p.id}`,
      externalId: p.id,
      accountId: account.id,
      platformId: 'reddit',
      platformName: 'Reddit',
      platformColor: '#ea580c',
      platformIcon: 'RDDT',
      author: { name: p.subreddit_name_prefixed || target, handle: `u/${p.author}`, avatarUrl: null, profileUrl: `https://www.reddit.com/${target}` },
      title: p.title || null,
      content: (p.selftext || '').slice(0, 800),
      url: `https://www.reddit.com${p.permalink}`,
      publishedAt: new Date((p.created_utc || Date.now() / 1000) * 1000).toISOString(),
      media: p.post_hint === 'image' && p.url ? [{ type: 'image', url: p.url, alt: p.title || '' }] : [],
      linkPreview: null,
      metrics: { likes: p.ups ?? 0, replies: p.num_comments ?? 0 },
      isRepost: false,
      repostedBy: null,
      tags: [target],
      mode: 'live',
      userLiked: false,
      userReposted: false,
      replies: [],
    }));
  }

  if (pid === 'youtube') {
    let ch = (account.config?.channel || account.handle || '').trim();
    if (!/^UC[a-zA-Z0-9_-]{20,}$/.test(ch)) {
      const pageUrl = ch.startsWith('http') ? ch : `https://www.youtube.com/${ch.startsWith('@') ? ch : `@${ch}`}`;
      const page = await nativeHttp(pageUrl);
      const m = page.text.match(/"channelId":"(UC[a-zA-Z0-9_-]{20,})"/);
      if (!m) throw new Error('Could not resolve YouTube channel ID. Try pasting UC... ID.');
      ch = m[1];
    }
    const res = await nativeHttp(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ch)}`);
    if (!res.ok) throw new Error(`YouTube feed error (HTTP ${res.status})`);
    return parseRssXmlInBrowser(res.text, {
      account,
      platformId: 'youtube',
      platformName: 'YouTube',
      platformColor: '#dc2626',
      platformIcon: 'YT',
    });
  }

  if (pid === 'rss') {
    const url = account.config?.feedUrl?.trim();
    const res = await nativeHttp(url);
    if (!res.ok) throw new Error(`RSS fetch error (HTTP ${res.status})`);
    return parseRssXmlInBrowser(res.text, {
      account,
      platformId: 'rss',
      platformName: 'RSS / Substack / Blog',
      platformColor: '#d97706',
      platformIcon: 'RSS',
    });
  }

  if (pid === 'hackernews') {
    const feedType = account.config?.feedType || 'topstories';
    const idsRes = await nativeHttp(`https://hacker-news.firebaseio.com/v0/${feedType}.json`);
    const ids = JSON.parse(idsRes.text).slice(0, 12);
    const items = await Promise.all(
      ids.map(async (id) => {
        const r = await nativeHttp(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
        return r.ok ? JSON.parse(r.text) : null;
      })
    );
    return items.filter(Boolean).map((item) => ({
      id: `${account.id}:${item.id}`,
      externalId: String(item.id),
      accountId: account.id,
      platformId: 'hackernews',
      platformName: 'Hacker News',
      platformColor: '#ea580c',
      platformIcon: 'HN',
      author: { name: item.by || 'hn', handle: `@${item.by || 'hn'}`, avatarUrl: null, profileUrl: null },
      title: item.title || null,
      content: item.url ? `Shared link: ${item.url}` : '',
      url: item.url || `https://news.ycombinator.com/item?id=${item.id}`,
      publishedAt: new Date((item.time || Date.now() / 1000) * 1000).toISOString(),
      media: [],
      linkPreview: null,
      metrics: { likes: item.score ?? 0, replies: item.descendants ?? 0 },
      isRepost: false,
      repostedBy: null,
      tags: ['hackernews'],
      mode: 'live',
      userLiked: false,
      userReposted: false,
      replies: [],
    }));
  }

  if (custom) {
    if (custom.driver === 'webhook') return null;
    const handle = (account.config?.handle || account.handle || '').replace(/^@/, '');
    const targetUrl = (custom.endpointTemplate || '').replace(/\{handle\}/g, encodeURIComponent(handle));
    const headers = { Accept: 'application/json' };
    const secret = account.config?.authSecret || custom.authValue;
    if (secret && custom.authType === 'bearer') headers.Authorization = `Bearer ${secret}`;
    if (secret && custom.authType === 'header' && custom.authHeaderName) headers[custom.authHeaderName] = secret;
    const res = await nativeHttp(targetUrl, { headers });
    if (!res.ok) throw new Error(`${custom.name} returned HTTP ${res.status}`);
    if (custom.driver === 'rss_template') {
      return parseRssXmlInBrowser(res.text, {
        account,
        platformId: custom.id,
        platformName: custom.name,
        platformColor: custom.color,
        platformIcon: custom.shortCode,
        mode: 'bridge',
      });
    }
    const json = JSON.parse(res.text);
    const map = custom.mapping || {};
    const list = map.itemsPath ? getByPath(json, map.itemsPath) : Array.isArray(json) ? json : json.items || json.data || [];
    return (Array.isArray(list) ? list : []).slice(0, 20).map((item, idx) => ({
      id: `${account.id}:${getByPath(item, map.idField) ?? idx}`,
      externalId: String(getByPath(item, map.idField) ?? idx),
      accountId: account.id,
      platformId: custom.id,
      platformName: custom.name,
      platformColor: custom.color,
      platformIcon: custom.shortCode,
      author: {
        name: String(getByPath(item, map.authorNameField) || account.displayName),
        handle: `@${String(getByPath(item, map.authorHandleField) || handle).replace(/^@/, '')}`,
        avatarUrl: null,
        profileUrl: getByPath(item, map.urlField) || null,
      },
      title: map.titleField ? getByPath(item, map.titleField) || null : null,
      content: stripHtml(String(getByPath(item, map.textField) || '')).slice(0, 1000),
      url: getByPath(item, map.urlField) || null,
      publishedAt: new Date(getByPath(item, map.dateField) || Date.now()).toISOString(),
      media: map.imageField && getByPath(item, map.imageField) ? [{ type: 'image', url: getByPath(item, map.imageField), alt: '' }] : [],
      linkPreview: null,
      metrics: map.likesField ? { likes: Number(getByPath(item, map.likesField) || 0) } : {},
      isRepost: false,
      repostedBy: null,
      tags: [],
      mode: 'live',
      userLiked: false,
      userReposted: false,
      replies: [],
    }));
  }

  // Major platform bridge or sandbox
  const meta = BUILTIN_CONNECTOR_META.find((c) => c.id === pid);
  if (account.config?.connectionMode === 'bridge' && account.config?.bridgeUrl) {
    const res = await nativeHttp(account.config.bridgeUrl);
    if (!res.ok) throw new Error(`Bridge feed error (HTTP ${res.status})`);
    return parseRssXmlInBrowser(res.text, {
      account,
      platformId: pid,
      platformName: meta?.name || pid,
      platformColor: meta?.color || '#52525b',
      platformIcon: meta?.shortCode || pid.toUpperCase(),
      mode: 'bridge',
    });
  }

  return [
    {
      id: `${account.id}:sandbox-0`,
      externalId: 'sandbox-0',
      accountId: account.id,
      platformId: pid,
      platformName: meta?.name || pid,
      platformColor: meta?.color || '#52525b',
      platformIcon: meta?.shortCode || pid.toUpperCase(),
      author: { name: account.displayName, handle: account.handle, avatarUrl: null, profileUrl: null },
      title: null,
      content: `Connected ${account.displayName} (${account.handle}) in Standalone Sandbox mode. Switch to an RSS/RSSHub Bridge URL or connect a Remote Gather Server in Settings for full OAuth syncing.`,
      url: null,
      publishedAt: new Date().toISOString(),
      media: [],
      linkPreview: null,
      metrics: { likes: 24, reposts: 3, replies: 2 },
      isRepost: false,
      repostedBy: null,
      tags: [pid],
      mode: 'sandbox',
      userLiked: false,
      userReposted: false,
      replies: [],
    },
  ];
}

export const standaloneApi = {
  async getAuthStatus() {
    return {
      enabled: false,
      username: null,
      authenticated: true,
      encryptionAtRest: 'Android On-Device Sandboxed Storage',
      storageEngine: 'Standalone Mobile Engine',
    };
  },
  async setupAuth() {
    throw new Error('Password lock is used when connected to a Remote Gather Server (see Settings → Sync & Server).');
  },
  async login() {
    return { ok: true, authenticated: true };
  },
  async logout() {
    return { ok: true };
  },
  async disableAuth() {
    return { ok: true, enabled: false, authenticated: true };
  },
  async getSyncSettings() {
    const st = loadState();
    return { sync: st.syncConfig };
  },
  async updateSyncSettings(payload) {
    const st = loadState();
    st.syncConfig = { ...st.syncConfig, ...payload };
    saveState(st);
    return { sync: st.syncConfig };
  },
  async getOAuthProviders() {
    return { providers: [] };
  },
  async saveOAuthApp() {
    return { ok: true, providers: [] };
  },
  async uploadImage({ dataUrl }) {
    return { url: dataUrl, mimeType: 'image/jpeg' };
  },
  async getConnectors() {
    const st = loadState();
    const custom = st.customPlugins.map((p) => ({
      ...p,
      category: 'custom',
      supportsLive: true,
      supportsPublish: false,
      isCustomPlugin: true,
      fields: [{ name: 'handle', label: 'Handle / Identifier', type: 'text', required: true, placeholder: 'username' }],
    }));
    return { connectors: [...BUILTIN_CONNECTOR_META, ...custom] };
  },
  async createCustomConnector(payload) {
    const st = loadState();
    const plugin = {
      ...payload,
      id: uid('custom'),
      shortCode: (payload.shortCode || payload.name.slice(0, 4)).toUpperCase(),
      color: payload.color || '#c9532b',
    };
    st.customPlugins.unshift(plugin);
    saveState(st);
    return {
      connector: {
        ...plugin,
        category: 'custom',
        isCustomPlugin: true,
        fields: [{ name: 'handle', label: 'Handle / Identifier', type: 'text', required: true, placeholder: 'username' }],
      },
    };
  },
  async testCustomConnector({ pluginDef, sampleHandle = 'demo' }) {
    const st = loadState();
    const tmp = { ...pluginDef, id: 'tmp_test' };
    const fakeSt = { ...st, customPlugins: [tmp, ...st.customPlugins] };
    const posts = await fetchAccountLive(fakeSt, {
      id: 'tmp_acc',
      platformId: 'tmp_test',
      displayName: pluginDef.name,
      handle: sampleHandle,
      config: { handle: sampleHandle },
    });
    return { ok: true, count: (posts || []).length, sample: (posts || []).slice(0, 3) };
  },
  async deleteCustomConnector(id) {
    const st = loadState();
    st.customPlugins = st.customPlugins.filter((p) => p.id !== id);
    st.accounts = st.accounts.filter((a) => a.platformId !== id);
    st.posts = st.posts.filter((p) => p.platformId !== id);
    saveState(st);
    return { ok: true };
  },
  async getAccounts() {
    return { accounts: loadState().accounts };
  },
  async connectAccount({ platformId, displayName, config = {}, collectionIds = [] }) {
    const st = loadState();
    const handle = config.handle || config.target || config.channel || config.feedUrl || config.feedType || platformId;
    const acc = {
      id: uid('acc'),
      platformId,
      displayName: displayName || String(handle).replace(/^https?:\/\//, '').slice(0, 36),
      handle: String(handle),
      config,
      enabled: true,
      collectionIds,
      lastSyncedAt: null,
      lastError: null,
      createdAt: new Date().toISOString(),
    };
    st.accounts.unshift(acc);
    let sync = { ok: true, fetched: 0 };
    try {
      const fetched = await fetchAccountLive(st, acc);
      acc.lastSyncedAt = new Date().toISOString();
      if (fetched) {
        st.posts = [...fetched, ...st.posts].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
        sync = { ok: true, fetched: fetched.length };
      }
    } catch (err) {
      acc.lastError = err.message;
      sync = { ok: false, error: err.message, fetched: 0 };
    }
    saveState(st);
    return { account: acc, sync, webhookUrl: null };
  },
  async updateAccount(id, patch) {
    const st = loadState();
    const acc = st.accounts.find((a) => a.id === id);
    if (acc) Object.assign(acc, patch);
    saveState(st);
    return { account: acc };
  },
  async deleteAccount(id) {
    const st = loadState();
    st.accounts = st.accounts.filter((a) => a.id !== id);
    st.posts = st.posts.filter((p) => p.accountId !== id);
    saveState(st);
    return { ok: true };
  },
  async syncAccount(id) {
    const st = loadState();
    const acc = st.accounts.find((a) => a.id === id);
    if (!acc) throw new Error('Account not found');
    try {
      const fetched = await fetchAccountLive(st, acc);
      acc.lastSyncedAt = new Date().toISOString();
      acc.lastError = null;
      if (fetched) {
        st.posts = [...fetched, ...st.posts.filter((p) => p.accountId !== id)]
          .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
          .slice(0, 400);
      }
      saveState(st);
      return { result: { ok: true, fetched: fetched ? fetched.length : 0 }, account: acc };
    } catch (err) {
      acc.lastError = err.message;
      saveState(st);
      return { result: { ok: false, error: err.message, fetched: 0 }, account: acc };
    }
  },
  async syncAll() {
    const st = loadState();
    const results = [];
    for (const acc of st.accounts.filter((a) => a.enabled)) {
      const r = await this.syncAccount(acc.id);
      results.push({ accountId: acc.id, ...r.result });
    }
    return { syncedAt: new Date().toISOString(), results };
  },
  async getFeed({ view = 'all', platform = 'all', accountId = '', collectionId = '', media = 'all', sort = 'newest', q = '' } = {}) {
    const st = loadState();
    const enabledIds = new Set(st.accounts.filter((a) => a.enabled).map((a) => a.id));
    const bm = new Set(st.bookmarks);
    const rd = new Set(st.readIds);
    const kwMutes = st.mutes.filter((m) => m.type === 'keyword').map((m) => m.value.toLowerCase());
    const acMutes = st.mutes.filter((m) => m.type === 'account').map((m) => m.value.toLowerCase().replace(/^@/, ''));
    const colIds = collectionId
      ? new Set(st.accounts.filter((a) => (a.collectionIds || []).includes(collectionId)).map((a) => a.id))
      : null;
    const ql = String(q).trim().toLowerCase();

    let mutedHiddenCount = 0;
    let posts = st.posts.filter((p) => {
      if (!enabledIds.has(p.accountId) && view !== 'saved') return false;
      if (view !== 'saved') {
        const hay = `${p.title || ''} ${p.content || ''}`.toLowerCase();
        const ah = (p.author?.handle || '').toLowerCase().replace(/^@/, '');
        if (kwMutes.some((k) => k && hay.includes(k)) || acMutes.some((a) => a && ah.includes(a))) {
          mutedHiddenCount += 1;
          return false;
        }
      }
      if (view === 'saved' && !bm.has(p.id)) return false;
      if (view === 'unread' && rd.has(p.id)) return false;
      if (platform && platform !== 'all' && p.platformId !== platform) return false;
      if (accountId && p.accountId !== accountId) return false;
      if (colIds && !colIds.has(p.accountId)) return false;
      if (media === 'images' && !(p.media || []).some((m) => m.type === 'image')) return false;
      if (media === 'videos' && !(p.media || []).some((m) => m.type === 'video')) return false;
      if (media === 'links' && !p.linkPreview && !p.title) return false;
      if (ql && !`${p.title || ''} ${p.content || ''} ${p.author?.name || ''} ${p.author?.handle || ''} ${p.platformName || ''}`.toLowerCase().includes(ql)) {
        return false;
      }
      return true;
    });

    if (sort === 'engaged') {
      posts = [...posts].sort((a, b) => (b.metrics?.likes || 0) - (a.metrics?.likes || 0));
    } else {
      posts = [...posts].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    }

    return {
      posts: posts.map((p) => ({ ...p, bookmarked: bm.has(p.id), isRead: rd.has(p.id) })),
      totalCount: posts.length,
      mutedHiddenCount,
      dedupedCount: 0,
      unreadCount: st.posts.filter((p) => enabledIds.has(p.accountId) && !rd.has(p.id)).length,
      savedCount: bm.size,
    };
  },
  async likePost(id) {
    const st = loadState();
    const p = st.posts.find((x) => x.id === id);
    if (!p) throw new Error('Post not found');
    p.userLiked = !p.userLiked;
    p.metrics = { ...p.metrics, likes: Math.max(0, (p.metrics?.likes ?? 0) + (p.userLiked ? 1 : -1)) };
    saveState(st);
    return { post: p, remote: false };
  },
  async repostPost(id) {
    const st = loadState();
    const p = st.posts.find((x) => x.id === id);
    if (!p) throw new Error('Post not found');
    p.userReposted = !p.userReposted;
    p.metrics = { ...p.metrics, reposts: Math.max(0, (p.metrics?.reposts ?? 0) + (p.userReposted ? 1 : -1)) };
    saveState(st);
    return { post: p, remote: false };
  },
  async replyPost(id, text) {
    const st = loadState();
    const p = st.posts.find((x) => x.id === id);
    if (!p) throw new Error('Post not found');
    p.replies = [...(p.replies || []), { id: uid('rep'), authorName: 'You', text, createdAt: new Date().toISOString(), syncedRemote: false }];
    p.metrics = { ...p.metrics, replies: (p.metrics?.replies ?? 0) + 1 };
    saveState(st);
    return { post: p, remote: false };
  },
  async toggleBookmark(id) {
    const st = loadState();
    const idx = st.bookmarks.indexOf(id);
    let bookmarked = false;
    if (idx >= 0) st.bookmarks.splice(idx, 1);
    else {
      st.bookmarks.unshift(id);
      bookmarked = true;
    }
    saveState(st);
    return { id, bookmarked, savedCount: st.bookmarks.length };
  },
  async setRead(id, read = true) {
    const st = loadState();
    const set = new Set(st.readIds);
    if (read) set.add(id);
    else set.delete(id);
    st.readIds = Array.from(set);
    saveState(st);
    return { id, isRead: read };
  },
  async markAllRead() {
    const st = loadState();
    st.readIds = st.posts.map((p) => p.id);
    saveState(st);
    return { ok: true };
  },
  async getMutes() {
    return { mutes: loadState().mutes };
  },
  async addMute({ type, value }) {
    const st = loadState();
    const rule = { id: uid('mute'), type, value, createdAt: new Date().toISOString() };
    st.mutes.unshift(rule);
    saveState(st);
    return { mute: rule };
  },
  async deleteMute(id) {
    const st = loadState();
    st.mutes = st.mutes.filter((m) => m.id !== id);
    saveState(st);
    return { ok: true };
  },
  async getCollections() {
    return { collections: loadState().collections };
  },
  async createCollection({ name, color, accountIds = [] }) {
    const st = loadState();
    const col = { id: uid('col'), name, color };
    st.collections.push(col);
    for (const acc of st.accounts) {
      if (accountIds.includes(acc.id)) acc.collectionIds = Array.from(new Set([...(acc.collectionIds || []), col.id]));
    }
    saveState(st);
    return { collection: col };
  },
  async deleteCollection(id) {
    const st = loadState();
    st.collections = st.collections.filter((c) => c.id !== id);
    for (const acc of st.accounts) acc.collectionIds = (acc.collectionIds || []).filter((x) => x !== id);
    saveState(st);
    return { ok: true };
  },
  async composePost({ text, accountIds = [], media = [], saveAsDraft = false }) {
    const st = loadState();
    if (saveAsDraft) {
      st.drafts.unshift({ id: uid('draft'), text, accountIds, media, createdAt: new Date().toISOString() });
      saveState(st);
      return { ok: true };
    }
    const results = [];
    for (const aid of accountIds) {
      const acc = st.accounts.find((a) => a.id === aid);
      if (!acc) continue;
      const meta = BUILTIN_CONNECTOR_META.find((c) => c.id === acc.platformId);
      st.posts.unshift({
        id: `${acc.id}:local-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        externalId: `local-${Date.now()}`,
        accountId: acc.id,
        platformId: acc.platformId,
        platformName: meta?.name || acc.displayName,
        platformColor: meta?.color || '#c9532b',
        platformIcon: meta?.shortCode || 'POST',
        author: { name: acc.displayName, handle: acc.handle, avatarUrl: null, profileUrl: null },
        title: null,
        content: text,
        url: null,
        publishedAt: new Date().toISOString(),
        media,
        linkPreview: null,
        metrics: { likes: 0, reposts: 0, replies: 0 },
        isRepost: false,
        repostedBy: null,
        tags: [],
        mode: 'live',
        userLiked: false,
        userReposted: false,
        replies: [],
      });
      results.push({ accountId: aid, platform: meta?.name || acc.platformId, status: 'posted_local' });
    }
    saveState(st);
    return { ok: true, results };
  },
  async pushWebhookTest() {
    throw new Error('Incoming webhooks require connecting a Remote Gather Server in Settings.');
  },
};
