export default {
  id: 'hackernews',
  name: 'Hacker News',
  shortCode: 'HN',
  category: 'open',
  color: '#ea580c',
  description: 'Drop-in plugin example: fetches live Top, New, or Best stories from Hacker News via the public Firebase API.',
  supportsLive: true,
  supportsPublish: false,
  fields: [
    {
      name: 'feedType',
      label: 'Story Feed',
      type: 'select',
      required: true,
      options: ['topstories', 'beststories', 'newstories', 'showstories'],
      optionLabels: {
        topstories: 'Top Stories',
        beststories: 'Best Stories',
        newstories: 'Newest Stories',
        showstories: 'Show HN',
      },
      defaultValue: 'topstories',
    },
  ],
  async fetchFeed(account) {
    const feedType = account.config?.feedType || 'topstories';
    const idsRes = await fetch(`https://hacker-news.firebaseio.com/v0/${feedType}.json`);
    if (!idsRes.ok) throw new Error(`HN API error (HTTP ${idsRes.status})`);
    const ids = (await idsRes.json()).slice(0, 15);
    const items = await Promise.all(
      ids.map(async (id) => {
        const r = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
        return r.ok ? r.json() : null;
      })
    );

    return items.filter(Boolean).map((item) => {
      const hnUrl = `https://news.ycombinator.com/item?id=${item.id}`;
      let domain = '';
      if (item.url) {
        try {
          domain = new URL(item.url).hostname.replace(/^www\./, '');
        } catch {}
      }
      return {
        id: `${account.id}:${item.id}`,
        externalId: String(item.id),
        accountId: account.id,
        platformId: this.id,
        platformName: this.name,
        platformColor: this.color,
        platformIcon: this.shortCode,
        author: {
          name: item.by || 'hn',
          handle: `@${item.by || 'hn'}`,
          avatarUrl: null,
          profileUrl: `https://news.ycombinator.com/user?id=${item.by || ''}`,
        },
        title: item.title || null,
        content: item.text ? item.text.replace(/<[^>]+>/g, '') : domain ? `Shared from ${domain}` : '',
        url: hnUrl,
        publishedAt: new Date((item.time || Date.now() / 1000) * 1000).toISOString(),
        media: [],
        linkPreview: item.url
          ? {
              url: item.url,
              title: item.title || item.url,
              description: `${item.score || 0} points · ${item.descendants || 0} comments on Hacker News`,
              domain,
              imageUrl: null,
            }
          : null,
        metrics: {
          likes: item.score ?? 0,
          replies: item.descendants ?? 0,
        },
        isRepost: false,
        repostedBy: null,
        tags: ['hackernews'],
        mode: 'live',
      };
    });
  },
};
