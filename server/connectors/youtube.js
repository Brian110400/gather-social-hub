import { parseFeedFromUrl } from './rss.js';

async function resolveYouTubeChannelId(input) {
  const trimmed = (input || '').trim();
  if (/^UC[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;

  const channelMatch = trimmed.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/i);
  if (channelMatch) return channelMatch[1];

  // Try resolving @handle or URL by fetching the channel page metadata
  let pageUrl = trimmed;
  if (!pageUrl.startsWith('http')) {
    const cleanHandle = pageUrl.startsWith('@') ? pageUrl : `@${pageUrl}`;
    pageUrl = `https://www.youtube.com/${cleanHandle}`;
  }

  const res = await fetch(pageUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GatherSocialHub/1.0)' },
  });
  if (!res.ok) throw new Error(`Could not resolve YouTube channel "${trimmed}"`);
  const html = await res.text();
  const idMatch =
    html.match(/"channelId":"(UC[a-zA-Z0-9_-]{20,})"/) ||
    html.match(/channel_id=(UC[a-zA-Z0-9_-]{20,})/) ||
    html.match(/<meta itemprop="identifier" content="(UC[a-zA-Z0-9_-]{20,})"/);
  if (!idMatch) {
    throw new Error('Could not find channel ID automatically. Try pasting the channel ID starting with UC...');
  }
  return idMatch[1];
}

export const youtubeConnector = {
  id: 'youtube',
  name: 'YouTube',
  shortCode: 'YT',
  category: 'open',
  color: '#dc2626',
  description: 'Live uploads from any YouTube channel via official Atom feeds — no Google API key required.',
  supportsLive: true,
  supportsPublish: false,
  fields: [
    {
      name: 'channel',
      label: 'Channel @handle, URL, or Channel ID',
      type: 'text',
      required: true,
      placeholder: '@mkbhd or UC_x5XG1OV2P6uZZ5FSM9Ttw',
      help: 'Paste a @handle, channel URL, or UC... channel ID.',
    },
  ],
  async fetchFeed(account) {
    const rawChannel = account.config?.channel || account.handle;
    if (!rawChannel) throw new Error('YouTube channel handle or ID is required.');
    const channelId = await resolveYouTubeChannelId(rawChannel);
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
    return parseFeedFromUrl(feedUrl, {
      account,
      platformId: this.id,
      platformName: this.name,
      platformColor: this.color,
      platformIcon: this.shortCode,
      mode: 'live',
    });
  },
};
