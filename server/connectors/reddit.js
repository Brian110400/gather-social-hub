import { parseFeedFromUrl } from './rss.js';

export const redditConnector = {
  id: 'reddit',
  name: 'Reddit',
  shortCode: 'RDDT',
  category: 'open',
  color: '#ea580c',
  description: 'Live posts from any subreddit (r/technology) or Reddit user (u/username) via public feeds.',
  supportsLive: true,
  supportsPublish: false,
  fields: [
    {
      name: 'target',
      label: 'Subreddit or User',
      type: 'text',
      required: true,
      placeholder: 'r/design or r/technology or u/username',
      help: 'Prefix with r/ for a community or u/ for a user.',
    },
    {
      name: 'sort',
      label: 'Sort Order',
      type: 'select',
      required: false,
      options: ['hot', 'new', 'top'],
      defaultValue: 'hot',
    },
  ],
  async fetchFeed(account) {
    let target = (account.config?.target || account.handle || '').trim();
    if (!target) throw new Error('Subreddit or username is required.');
    if (!target.startsWith('r/') && !target.startsWith('u/')) {
      target = `r/${target.replace(/^\/+/, '')}`;
    }
    const sort = account.config?.sort || 'hot';
    const jsonUrl = target.startsWith('r/')
      ? `https://www.reddit.com/${target}/${sort}.json?limit=20&raw_json=1`
      : `https://www.reddit.com/${target}/submitted.json?limit=20&raw_json=1`;

    try {
      const res = await fetch(jsonUrl, {
        headers: {
          'User-Agent': 'GatherSocialHub/1.0 (by /u/gather_reader)',
          Accept: 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json();
        const children = data?.data?.children || [];
        return children.map(({ data: p }) => {
          const media = [];
          const previewImg = p.preview?.images?.[0]?.source?.url;
          if (p.post_hint === 'image' && p.url) {
            media.push({ type: 'image', url: p.url, alt: p.title || '' });
          } else if (previewImg) {
            media.push({ type: 'image', url: previewImg, alt: p.title || '' });
          }
          const isExternalLink =
            p.url && !p.is_self && !p.url.includes('reddit.com') && !p.url.includes('redd.it');
          let linkPreview = null;
          if (isExternalLink) {
            let domain = p.domain || '';
            try {
              domain = domain || new URL(p.url).hostname.replace(/^www\./, '');
            } catch {}
            linkPreview = {
              url: p.url,
              title: p.title,
              description: `${p.subreddit_name_prefixed || target} discussion`,
              domain,
              imageUrl: null,
            };
          }
          return {
            id: `${account.id}:${p.id}`,
            externalId: p.id,
            accountId: account.id,
            platformId: this.id,
            platformName: this.name,
            platformColor: this.color,
            platformIcon: this.shortCode,
            author: {
              name: p.subreddit_name_prefixed || target,
              handle: `u/${p.author || 'redditor'}`,
              avatarUrl: null,
              profileUrl: `https://www.reddit.com/${target}`,
            },
            title: p.title || null,
            content: (p.selftext || '').slice(0, 1000),
            url: `https://www.reddit.com${p.permalink}`,
            publishedAt: new Date((p.created_utc || Date.now() / 1000) * 1000).toISOString(),
            media,
            linkPreview,
            metrics: {
              likes: p.ups ?? 0,
              replies: p.num_comments ?? 0,
            },
            isRepost: false,
            repostedBy: null,
            tags: p.link_flair_text ? [p.link_flair_text] : [target],
            mode: 'live',
          };
        });
      }
    } catch {
      // Fall back to RSS Atom feed below
    }

    const rssUrl = target.startsWith('r/')
      ? `https://www.reddit.com/${target}/${sort}/.rss`
      : `https://www.reddit.com/${target}/.rss`;
    return parseFeedFromUrl(rssUrl, {
      account,
      platformId: this.id,
      platformName: this.name,
      platformColor: this.color,
      platformIcon: this.shortCode,
      mode: 'live',
    });
  },
};
