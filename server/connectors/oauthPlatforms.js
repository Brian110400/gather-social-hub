import { parseFeedFromUrl } from './rss.js';

function buildSandboxPosts(platform, account) {
  const now = Date.now();
  const handle = (account.config?.handle || account.handle || `@${platform.id}_user`).trim();
  const displayName = account.displayName || handle.replace(/^@/, '');

  const templates = {
    x: [
      {
        minsAgo: 18,
        content: `Quick reminder: owning your reading list in one chronological stream saves at least 45 minutes a day compared to bouncing between five algorithmic tabs. #calmtech`,
        metrics: { likes: 412, reposts: 89, replies: 24 },
        tags: ['calmtech', 'productivity'],
      },
      {
        minsAgo: 145,
        content: `Just updated our workspace setup for winter — natural window light and an analog notebook before touching any screen. What does your morning routine look like?`,
        media: [{ type: 'image', url: '/images/coffee-desk.jpg', alt: 'Morning pour-over coffee and notebook on wooden desk' }],
        metrics: { likes: 1284, reposts: 164, replies: 73 },
        tags: ['workspace', 'morning'],
      },
    ],
    instagram: [
      {
        minsAgo: 52,
        content: `Golden hour along the coastal ridge before the marine layer rolled back in. Shot on 35mm film — zero edits needed when the light cooperates like this.`,
        media: [{ type: 'image', url: '/images/coastal-trail.jpg', alt: 'Pacific Northwest coastal trail at golden hour' }],
        metrics: { likes: 2490, replies: 61 },
        tags: ['filmphotography', 'pacificnorthwest', 'outdoors'],
      },
      {
        minsAgo: 310,
        content: `Afternoon patch session in the studio. Testing the new ceramic desk monitors with a warm polyrhythmic loop.`,
        media: [{ type: 'image', url: '/images/studio-synth.jpg', alt: 'Modular synthesizer and ceramic speakers on walnut table' }],
        metrics: { likes: 1630, replies: 42 },
        tags: ['synth', 'industrialdesign', 'studio'],
      },
    ],
    tiktok: [
      {
        minsAgo: 88,
        title: '60-second studio sound check (no DAW, all hardware)',
        content: `Building a hypnotic ambient texture using just three Eurorack modules and tape delay. Full patch notes in the caption!`,
        media: [{ type: 'video', url: '#sandbox-video', thumbUrl: '/images/studio-synth.jpg', alt: 'Studio synth video preview' }],
        metrics: { likes: 18400, reposts: 1240, replies: 318 },
        tags: ['modularsynth', 'musicproduction', 'sounddesign'],
      },
    ],
    threads: [
      {
        minsAgo: 35,
        content: `Hot take: the best social media feature of the decade isn't an AI feed — it's being able to plug every platform you follow into one chronological timeline with global mute filters.`,
        metrics: { likes: 538, reposts: 74, replies: 41 },
        tags: ['socialweb', 'openweb'],
      },
    ],
    linkedin: [
      {
        minsAgo: 210,
        title: 'Why interoperable creator tools win long-term',
        content: `Teams spend hours every week checking updates scattered across LinkedIn, Slack communities, newsletters, and niche forums. Consolidating signal into one unified reader dramatically reduces context switching.`,
        metrics: { likes: 314, reposts: 42, replies: 29 },
        tags: ['productdesign', 'futureofwork'],
      },
    ],
    facebook: [
      {
        minsAgo: 260,
        content: `Weekend trail cleanup group meets at 8:30 AM near the south trailhead! Coffee thermoses and extra gloves provided — drop a note if you are carpooling.`,
        media: [{ type: 'image', url: '/images/coastal-trail.jpg', alt: 'Coastal trailhead view' }],
        metrics: { likes: 94, replies: 19 },
        tags: ['community', 'trails'],
      },
    ],
    twitch: [
      {
        minsAgo: 64,
        title: 'LIVE: Late-morning hardware jam + Q&A on DIY studio acoustics',
        content: `Patching live from scratch and answering questions about acoustic treatment and small-room monitor placement.`,
        media: [{ type: 'video', url: '#sandbox-stream', thumbUrl: '/images/studio-synth.jpg', alt: 'Live studio stream' }],
        metrics: { likes: 780, replies: 112 },
        tags: ['livestream', 'music', 'hardware'],
      },
    ],
  };

  const list = templates[platform.id] || [
    {
      minsAgo: 25,
      content: `Connected ${displayName} (${handle}) to your unified Gather stream in Sandbox mode. Add an API token or RSS bridge URL anytime to switch to live syncing.`,
      metrics: { likes: 42, replies: 5 },
      tags: [platform.id],
    },
  ];

  return list.map((item, idx) => ({
    id: `${account.id}:sandbox-${idx}`,
    externalId: `sandbox-${idx}`,
    accountId: account.id,
    platformId: platform.id,
    platformName: platform.name,
    platformColor: platform.color,
    platformIcon: platform.shortCode,
    author: {
      name: displayName,
      handle: handle.startsWith('@') ? handle : `@${handle}`,
      avatarUrl: null,
      profileUrl: platform.profileUrlTemplate
        ? platform.profileUrlTemplate.replace('{handle}', handle.replace(/^@/, ''))
        : null,
    },
    title: item.title || null,
    content: item.content,
    url: platform.profileUrlTemplate
      ? platform.profileUrlTemplate.replace('{handle}', handle.replace(/^@/, ''))
      : null,
    publishedAt: new Date(now - item.minsAgo * 60 * 1000).toISOString(),
    media: item.media || [],
    linkPreview: null,
    metrics: item.metrics || {},
    isRepost: false,
    repostedBy: null,
    tags: item.tags || [],
    mode: 'sandbox',
  }));
}

async function fetchXLive(account, platform) {
  const token = account.config?.apiToken?.trim();
  const handle = (account.config?.handle || '').replace(/^@/, '').trim();
  if (!token) return null;

  const userRes = await fetch(
    `https://api.x.com/2/users/by/username/${encodeURIComponent(handle)}?user.fields=profile_image_url,name`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!userRes.ok) throw new Error(`X API user lookup failed (HTTP ${userRes.status})`);
  const { data: user } = await userRes.json();
  if (!user?.id) throw new Error(`X user @${handle} not found.`);

  const tweetsRes = await fetch(
    `https://api.x.com/2/users/${user.id}/tweets?max_results=20&tweet.fields=created_at,public_metrics,entities`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!tweetsRes.ok) throw new Error(`X API tweets fetch failed (HTTP ${tweetsRes.status})`);
  const tweetsData = await tweetsRes.json();

  return (tweetsData.data || []).map((t) => ({
    id: `${account.id}:${t.id}`,
    externalId: t.id,
    accountId: account.id,
    platformId: platform.id,
    platformName: platform.name,
    platformColor: platform.color,
    platformIcon: platform.shortCode,
    author: {
      name: user.name || handle,
      handle: `@${user.username || handle}`,
      avatarUrl: user.profile_image_url || null,
      profileUrl: `https://x.com/${user.username || handle}`,
    },
    title: null,
    content: t.text || '',
    url: `https://x.com/${user.username || handle}/status/${t.id}`,
    publishedAt: t.created_at || new Date().toISOString(),
    media: [],
    linkPreview: null,
    metrics: {
      likes: t.public_metrics?.like_count ?? 0,
      reposts: t.public_metrics?.retweet_count ?? 0,
      replies: t.public_metrics?.reply_count ?? 0,
    },
    isRepost: false,
    repostedBy: null,
    tags: (t.entities?.hashtags || []).map((h) => h.tag).slice(0, 5),
    mode: 'live',
  }));
}

async function fetchThreadsOrInstagramLive(account, platform) {
  const token = account.config?.apiToken?.trim();
  if (!token) return null;

  const isThreads = platform.id === 'threads';
  const endpoint = isThreads
    ? `https://graph.threads.net/v1.0/me/threads?fields=id,text,timestamp,permalink,media_url,media_type,username&limit=20&access_token=${encodeURIComponent(token)}`
    : `https://graph.instagram.com/me/media?fields=id,caption,timestamp,permalink,media_url,thumbnail_url,media_type,username&limit=20&access_token=${encodeURIComponent(token)}`;

  const res = await fetch(endpoint);
  if (!res.ok) throw new Error(`${platform.name} Graph API error (HTTP ${res.status})`);
  const json = await res.json();
  const handle = (account.config?.handle || account.handle || '').replace(/^@/, '');

  return (json.data || []).map((item) => {
    const media = [];
    if (item.media_url) {
      media.push({
        type: item.media_type === 'VIDEO' ? 'video' : 'image',
        url: item.media_url,
        thumbUrl: item.thumbnail_url || item.media_url,
        alt: '',
      });
    }
    return {
      id: `${account.id}:${item.id}`,
      externalId: String(item.id),
      accountId: account.id,
      platformId: platform.id,
      platformName: platform.name,
      platformColor: platform.color,
      platformIcon: platform.shortCode,
      author: {
        name: account.displayName || item.username || handle,
        handle: `@${item.username || handle}`,
        avatarUrl: null,
        profileUrl: item.permalink || null,
      },
      title: null,
      content: item.text || item.caption || '',
      url: item.permalink || null,
      publishedAt: item.timestamp || new Date().toISOString(),
      media,
      linkPreview: null,
      metrics: {},
      isRepost: false,
      repostedBy: null,
      tags: [],
      mode: 'live',
    };
  });
}

function makeSocialPlatformConnector(spec) {
  return {
    id: spec.id,
    name: spec.name,
    shortCode: spec.shortCode,
    category: 'major',
    color: spec.color,
    charLimit: spec.charLimit || 500,
    description: spec.description,
    supportsLive: true,
    supportsPublish: false,
    supportsOAuth: true,
    profileUrlTemplate: spec.profileUrlTemplate,
    fields: [
      {
        name: 'handle',
        label: `${spec.name} Handle or Page`,
        type: 'text',
        required: true,
        placeholder: spec.handlePlaceholder,
      },
      {
        name: 'connectionMode',
        label: 'Connection Method',
        type: 'select',
        required: true,
        options: ['sandbox', 'bridge', 'api'],
        optionLabels: {
          sandbox: 'Instant Sandbox Preview (try in your feed right now)',
          bridge: 'RSS / RSSHub Bridge URL (live feed without paid API)',
          api: 'Official API Bearer / OAuth Token (live API)',
        },
        defaultValue: 'sandbox',
      },
      {
        name: 'bridgeUrl',
        label: 'RSS / Bridge Feed URL (if using Bridge mode)',
        type: 'url',
        required: false,
        placeholder: spec.bridgePlaceholder,
        help: 'Works with RSSHub, OpenRSS, Nitter, or any self-hosted social-to-RSS bridge.',
      },
      {
        name: 'apiToken',
        label: 'Official API Token (if using API mode)',
        type: 'password',
        required: false,
        placeholder: spec.tokenPlaceholder,
        help: spec.tokenHelp,
      },
    ],
    async fetchFeed(account) {
      const mode = account.config?.connectionMode || 'sandbox';
      if (mode === 'bridge') {
        const bridgeUrl = account.config?.bridgeUrl?.trim();
        if (!bridgeUrl) throw new Error(`Please provide an RSS / Bridge URL for ${spec.name}.`);
        return parseFeedFromUrl(bridgeUrl, {
          account,
          platformId: this.id,
          platformName: this.name,
          platformColor: this.color,
          platformIcon: this.shortCode,
          mode: 'bridge',
        });
      }
      if (mode === 'api') {
        if (!account.config?.apiToken?.trim()) {
          throw new Error(`Please provide an API token for ${spec.name}, or switch to Bridge or Sandbox mode.`);
        }
        if (spec.id === 'x') return fetchXLive(account, this);
        if (spec.id === 'instagram' || spec.id === 'threads') {
          return fetchThreadsOrInstagramLive(account, this);
        }
        throw new Error(
          `${spec.name} direct API requires a registered OAuth app client. Use Bridge URL, Webhook push, or Sandbox mode — or plug in your OAuth proxy endpoint via Custom Platform Builder.`
        );
      }
      return buildSandboxPosts(this, account);
    },
  };
}

export const majorPlatformConnectors = [
  makeSocialPlatformConnector({
    id: 'x',
    name: 'X (Twitter)',
    shortCode: 'X',
    color: '#18181b',
    charLimit: 280,
    description: 'Plug in X accounts via X API v2 Bearer Token, an RSSHub/Nitter bridge URL, or instant Sandbox mode.',
    handlePlaceholder: '@username',
    bridgePlaceholder: 'https://rsshub.app/twitter/user/username',
    tokenPlaceholder: 'X API v2 Bearer Token',
    tokenHelp: 'From developer.x.com → Projects & Apps → Bearer Token.',
    profileUrlTemplate: 'https://x.com/{handle}',
  }),
  makeSocialPlatformConnector({
    id: 'instagram',
    name: 'Instagram',
    shortCode: 'IG',
    color: '#db2777',
    charLimit: 2200,
    description: 'Plug in Instagram creators via Instagram Graph API token, an RSS bridge URL, or Sandbox mode.',
    handlePlaceholder: '@photographer',
    bridgePlaceholder: 'https://rsshub.app/instagram/user/username',
    tokenPlaceholder: 'Instagram Graph Access Token',
    tokenHelp: 'From Meta for Developers → Instagram Graph API.',
    profileUrlTemplate: 'https://instagram.com/{handle}',
  }),
  makeSocialPlatformConnector({
    id: 'tiktok',
    name: 'TikTok',
    shortCode: 'TT',
    color: '#0f766e',
    charLimit: 2200,
    description: 'Bring TikTok creators into your stream using an RSSHub bridge, Display API token, or Sandbox mode.',
    handlePlaceholder: '@creator',
    bridgePlaceholder: 'https://rsshub.app/tiktok/user/@creator',
    tokenPlaceholder: 'TikTok Display API Access Token',
    tokenHelp: 'From developers.tiktok.com → Display API.',
    profileUrlTemplate: 'https://www.tiktok.com/@{handle}',
  }),
  makeSocialPlatformConnector({
    id: 'threads',
    name: 'Threads',
    shortCode: 'THR',
    color: '#27272a',
    charLimit: 500,
    description: 'Connect Threads via the official Threads Graph API, RSS bridge, or Sandbox mode.',
    handlePlaceholder: '@handle',
    bridgePlaceholder: 'https://rsshub.app/threads/handle',
    tokenPlaceholder: 'Threads Graph API Access Token',
    tokenHelp: 'From Meta for Developers → Threads API.',
    profileUrlTemplate: 'https://www.threads.net/@{handle}',
  }),
  makeSocialPlatformConnector({
    id: 'linkedin',
    name: 'LinkedIn',
    shortCode: 'IN',
    color: '#0369a1',
    charLimit: 3000,
    description: 'Track LinkedIn voices or company pages via RSS bridge, OAuth token, or Sandbox mode.',
    handlePlaceholder: 'company-or-person',
    bridgePlaceholder: 'https://rsshub.app/linkedin/company/name',
    tokenPlaceholder: 'LinkedIn OAuth 2.0 Access Token',
    tokenHelp: 'From linkedin.com/developers.',
    profileUrlTemplate: 'https://www.linkedin.com/in/{handle}',
  }),
  makeSocialPlatformConnector({
    id: 'facebook',
    name: 'Facebook',
    shortCode: 'FB',
    color: '#1d4ed8',
    charLimit: 5000,
    description: 'Pull Facebook Pages or local groups via RSS bridge, Graph API token, or Sandbox mode.',
    handlePlaceholder: 'PageName',
    bridgePlaceholder: 'https://rsshub.app/facebook/page/PageName',
    tokenPlaceholder: 'Meta Page Access Token',
    tokenHelp: 'From Meta for Developers → Graph API Explorer.',
    profileUrlTemplate: 'https://www.facebook.com/{handle}',
  }),
  makeSocialPlatformConnector({
    id: 'twitch',
    name: 'Twitch',
    shortCode: 'TW',
    color: '#7c3aed',
    charLimit: 500,
    description: 'Follow Twitch streamers and VODs via RSS bridge, Helix API token, or Sandbox mode.',
    handlePlaceholder: 'streamername',
    bridgePlaceholder: 'https://rsshub.app/twitch/video/streamername',
    tokenPlaceholder: 'Twitch Helix OAuth Token',
    tokenHelp: 'From dev.twitch.tv.',
    profileUrlTemplate: 'https://www.twitch.tv/{handle}',
  }),
];
