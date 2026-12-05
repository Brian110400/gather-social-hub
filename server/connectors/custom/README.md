# Drop-in Custom Social Connectors

You can plug in **any** social platform in two ways:

1. **In the Gather UI**: Click **Plug In Platform → Build Custom Platform** to connect any JSON API, RSS/Bridge template, or Webhook Push (Zapier / Make / IFTTT / n8n / Telegram / Discord) without writing code.
2. **Drop-in JavaScript Plugin**: Add a file ending in `.connector.js` inside this folder (`server/connectors/custom/`) and restart Gather.

## Example Plugin (`hackernews.connector.js`)

```js
export default {
  id: 'my-platform',
  name: 'My Platform',
  shortCode: 'MYP',
  category: 'custom',
  color: '#0f766e',
  description: 'Custom drop-in connector for My Platform.',
  supportsLive: true,
  supportsPublish: false,
  fields: [
    { name: 'handle', label: 'Handle', type: 'text', required: true, placeholder: 'username' },
  ],
  async fetchFeed(account) {
    const res = await fetch(`https://api.example.com/users/${account.config.handle}/posts`);
    const items = await res.json();
    return items.map((item) => ({
      id: `${account.id}:${item.id}`,
      externalId: String(item.id),
      accountId: account.id,
      platformId: this.id,
      platformName: this.name,
      platformColor: this.color,
      platformIcon: this.shortCode,
      author: { name: item.author, handle: `@${item.handle}`, avatarUrl: null, profileUrl: item.url },
      title: item.title || null,
      content: item.body || '',
      url: item.url || null,
      publishedAt: new Date(item.createdAt).toISOString(),
      media: [],
      linkPreview: null,
      metrics: { likes: item.likes || 0 },
      isRepost: false,
      repostedBy: null,
      tags: [],
      mode: 'live',
    }));
  },
};
```
