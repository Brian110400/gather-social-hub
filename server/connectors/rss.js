import { XMLParser } from 'fast-xml-parser';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  trimValues: true,
});

export function stripHtml(html = '') {
  if (!html || typeof html !== 'string') return '';
  return html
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

export function extractFirstImageFromHtml(html = '') {
  if (!html || typeof html !== 'string') return null;
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

function asArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function textOf(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val['#text']) return String(val['#text']);
  return '';
}

function extractLink(linkNode) {
  if (!linkNode) return null;
  if (typeof linkNode === 'string') return linkNode;
  if (Array.isArray(linkNode)) {
    const alt = linkNode.find((l) => l?.['@_rel'] === 'alternate' && l?.['@_href']);
    if (alt) return alt['@_href'];
    const firstHref = linkNode.find((l) => l?.['@_href']);
    if (firstHref) return firstHref['@_href'];
    return typeof linkNode[0] === 'string' ? linkNode[0] : null;
  }
  return linkNode['@_href'] || linkNode['#text'] || null;
}

export async function parseFeedFromUrl(url, { account, platformId, platformName, platformColor, platformIcon, mode = 'live' }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'GatherSocialHub/1.0 (+https://gather.local)',
        Accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, text/xml, */*',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching feed`);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const raw = await res.text();

    // JSON Feed (https://jsonfeed.org)
    if (contentType.includes('json') || raw.trim().startsWith('{')) {
      try {
        const json = JSON.parse(raw);
        if (Array.isArray(json.items)) {
          return json.items.slice(0, 25).map((item, idx) => {
            const html = item.content_html || '';
            const text = item.content_text || stripHtml(html) || item.summary || item.title || '';
            const img = item.image || item.banner_image || extractFirstImageFromHtml(html);
            const authorName =
              item.authors?.[0]?.name || item.author?.name || json.title || account.displayName;
            return {
              id: `${account.id}:${item.id || item.url || idx}`,
              externalId: String(item.id || item.url || idx),
              accountId: account.id,
              platformId,
              platformName,
              platformColor,
              platformIcon,
              author: {
                name: authorName,
                handle: account.handle || new URL(url).hostname,
                avatarUrl: item.authors?.[0]?.avatar || json.icon || null,
                profileUrl: json.home_page_url || url,
              },
              title: item.title || null,
              content: text.slice(0, 1200),
              url: item.url || item.external_url || null,
              publishedAt: item.date_published || item.date_modified || new Date().toISOString(),
              media: img ? [{ type: 'image', url: img, alt: item.title || '' }] : [],
              linkPreview: null,
              metrics: {},
              isRepost: false,
              repostedBy: null,
              tags: Array.isArray(item.tags) ? item.tags.slice(0, 5) : [],
              mode,
            };
          });
        }
      } catch {
        // Fall through to XML/HTML check
      }
    }

    // If HTML page returned, attempt RSS/Atom auto-discovery
    if (contentType.includes('text/html') || raw.trim().toLowerCase().startsWith('<!doctype html') || raw.trim().toLowerCase().startsWith('<html')) {
      const linkMatch = raw.match(
        /<link[^>]+rel=["']alternate["'][^>]+type=["']application\/(rss|atom)\+xml["'][^>]+href=["']([^"']+)["']/i
      ) || raw.match(
        /<link[^>]+type=["']application\/(rss|atom)\+xml["'][^>]+href=["']([^"']+)["']/i
      ) || raw.match(
        /<link[^>]+href=["']([^"']+)["'][^>]+type=["']application\/(rss|atom)\+xml["']/i
      );
      if (linkMatch) {
        const discovered = linkMatch[2]?.startsWith('http') || linkMatch[2]?.startsWith('/')
          ? linkMatch[2]
          : linkMatch[1];
        const resolvedUrl = new URL(discovered, url).toString();
        if (resolvedUrl !== url) {
          return parseFeedFromUrl(resolvedUrl, { account, platformId, platformName, platformColor, platformIcon, mode });
        }
      }
      throw new Error('URL returned HTML and no RSS/Atom feed link could be auto-discovered.');
    }

    const parsed = xmlParser.parse(raw);

    // Atom feed
    if (parsed.feed) {
      const feed = parsed.feed;
      const feedTitle = textOf(feed.title) || account.displayName;
      const entries = asArray(feed.entry).slice(0, 25);
      return entries.map((entry, idx) => {
        const entryId = textOf(entry.id) || extractLink(entry.link) || String(idx);
        const title = textOf(entry.title) || null;
        const mediaGroup = entry['media:group'];
        const rawHtml =
          textOf(entry.content) ||
          textOf(entry.summary) ||
          textOf(mediaGroup?.['media:description']) ||
          '';
        const content = stripHtml(rawHtml);
        const link = extractLink(entry.link);
        const authorName = textOf(entry.author?.name) || feedTitle;
        const authorUrl = textOf(entry.author?.uri) || extractLink(feed.link) || null;
        const published = textOf(entry.published) || textOf(entry.updated) || new Date().toISOString();

        const media = [];
        const thumb = mediaGroup?.['media:thumbnail']?.['@_url'] || entry['media:thumbnail']?.['@_url'];
        if (thumb) {
          const isVideo = (link || '').includes('youtube.com') || Boolean(entry['yt:videoId']);
          media.push({
            type: isVideo ? 'video' : 'image',
            url: link || thumb,
            thumbUrl: thumb,
            alt: title || authorName,
          });
        } else {
          const img = extractFirstImageFromHtml(rawHtml);
          if (img) media.push({ type: 'image', url: img, alt: title || '' });
        }

        const likes = Number(mediaGroup?.['media:community']?.['media:starRating']?.['@_count'] || 0) || undefined;

        return {
          id: `${account.id}:${entryId}`,
          externalId: entryId,
          accountId: account.id,
          platformId,
          platformName,
          platformColor,
          platformIcon,
          author: {
            name: authorName,
            handle: account.handle || feedTitle,
            avatarUrl: textOf(feed.icon) || textOf(feed.logo) || null,
            profileUrl: authorUrl,
          },
          title,
          content: content.slice(0, 1200),
          url: link,
          publishedAt: new Date(published).toISOString(),
          media,
          linkPreview: null,
          metrics: likes ? { likes } : {},
          isRepost: false,
          repostedBy: null,
          tags: asArray(entry.category)
            .map((c) => c?.['@_term'] || textOf(c))
            .filter(Boolean)
            .slice(0, 5),
          mode,
        };
      });
    }

    // RSS 2.0 / RDF
    const channel = parsed.rss?.channel || parsed['rdf:RDF']?.channel;
    const items = asArray(channel?.item || parsed['rdf:RDF']?.item).slice(0, 25);
    if (!channel && items.length === 0) {
      throw new Error('Unrecognized XML feed format (expected RSS 2.0 or Atom).');
    }

    const channelTitle = textOf(channel?.title) || account.displayName;
    const channelLink = textOf(channel?.link) || url;
    const channelImage = textOf(channel?.image?.url) || null;

    return items.map((item, idx) => {
      const guid = textOf(item.guid) || textOf(item.link) || String(idx);
      const title = textOf(item.title) || null;
      const rawHtml = textOf(item['content:encoded']) || textOf(item.description) || '';
      const content = stripHtml(rawHtml);
      const link = textOf(item.link) || null;
      const authorName =
        textOf(item['dc:creator']) || textOf(item.author) || channelTitle;
      const pubDate = textOf(item.pubDate) || textOf(item['dc:date']) || new Date().toISOString();

      const media = [];
      const enclosure = item.enclosure;
      if (enclosure?.['@_url'] && (enclosure['@_type'] || '').startsWith('image')) {
        media.push({ type: 'image', url: enclosure['@_url'], alt: title || '' });
      } else if (item['media:content']?.['@_url']) {
        media.push({ type: 'image', url: item['media:content']['@_url'], alt: title || '' });
      } else if (item['media:thumbnail']?.['@_url']) {
        media.push({ type: 'image', url: item['media:thumbnail']['@_url'], alt: title || '' });
      } else {
        const img = extractFirstImageFromHtml(rawHtml);
        if (img) media.push({ type: 'image', url: img, alt: title || '' });
      }

      const parsedDate = new Date(pubDate);
      return {
        id: `${account.id}:${guid}`,
        externalId: guid,
        accountId: account.id,
        platformId,
        platformName,
        platformColor,
        platformIcon,
        author: {
          name: authorName,
          handle: account.handle || channelTitle,
          avatarUrl: channelImage,
          profileUrl: channelLink,
        },
        title,
        content: content.slice(0, 1200),
        url: link,
        publishedAt: Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString(),
        media,
        linkPreview: null,
        metrics: {},
        isRepost: false,
        repostedBy: null,
        tags: asArray(item.category).map(textOf).filter(Boolean).slice(0, 5),
        mode,
      };
    });
  } finally {
    clearTimeout(timer);
  }
}

export const rssConnector = {
  id: 'rss',
  name: 'RSS / Substack / Blog',
  shortCode: 'RSS',
  category: 'open',
  color: '#d97706',
  description: 'Connect any RSS, Atom, JSON Feed, Substack newsletter, Medium, Tumblr, or RSSHub social bridge URL.',
  supportsLive: true,
  supportsPublish: false,
  fields: [
    {
      name: 'feedUrl',
      label: 'Feed or Website URL',
      type: 'url',
      required: true,
      placeholder: 'https://stratechery.com/feed/ or https://example.substack.com/feed',
      help: 'Paste an RSS/Atom/JSON feed URL — or a homepage URL to auto-discover its feed.',
    },
    {
      name: 'displayName',
      label: 'Display Label (optional)',
      type: 'text',
      required: false,
      placeholder: 'e.g. Substack — Tech Dispatch',
    },
  ],
  async fetchFeed(account) {
    const url = account.config?.feedUrl?.trim();
    if (!url) throw new Error('Feed URL is required.');
    return parseFeedFromUrl(url, {
      account,
      platformId: this.id,
      platformName: this.name,
      platformColor: this.color,
      platformIcon: this.shortCode,
      mode: 'live',
    });
  },
};
