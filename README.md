# Gather — Universal Plug-and-Play Social Media Feed Hub

**Gather** brings all of your social media accounts, newsletters, blogs, and custom APIs into one calm, chronological, ad-free unified feed — backed by SQLite, AES-256-GCM encrypted credentials, OAuth 2.0, background auto-sync, two-way engagement, and installable PWA support.

## Plug In Any Social Media Platform (4 Ways)

1. **Instant Live Open Connectors** (zero developer keys needed):
   - **Bluesky** — live public AT Protocol feeds + optional App Password for Home Timeline, two-way Like/Repost/Reply, and image cross-posting
   - **Mastodon / Fediverse** — any Mastodon/Pixelfed/ActivityPub instance, including **one-click dynamic OAuth sign-in** (`/api/v1/apps`), Home Timeline, engagement, and image uploads
   - **Reddit** — any `r/subreddit` or `u/user`
   - **YouTube** — any channel `@handle` or `UC...` ID via official Atom feeds
   - **RSS / Atom / JSON Feed** — Substack, Medium, Tumblr, WordPress, podcasts, or homepage auto-discovery
   - **Hacker News** — drop-in `.connector.js` plugin example
2. **One-Click OAuth 2.0 + Bridge + Sandbox for Major Networks**:
   - **X (Twitter)** (OAuth 2.0 PKCE), **Instagram**, **TikTok**, **Threads**, **LinkedIn**, **Facebook**, and **Twitch**
   - Configure OAuth Client ID & Secret once in **Settings → OAuth Apps** (stored encrypted in SQLite) or via `.env`, or connect immediately via an RSS/RSSHub bridge URL or Sandbox preview.
3. **No-Code Custom Platform Builder** (**Plug In Platform → Build Custom Platform**):
   - **REST / JSON API Driver**: any endpoint URL, auth method (None / Bearer / Custom Header / Query Param), dot-path JSON mapping, and **Test Live Connection**.
   - **RSS / Bridge Template Driver**: reusable `{handle}` template URLs.
   - **Webhook Push Driver**: generates a live `POST /api/webhooks/:accountId` endpoint so Zapier, Make, IFTTT, n8n, Telegram bots, Discord bots, or custom scripts stream *any* network straight into your feed in real time.
4. **Drop-in JavaScript Plugin SDK**:
   - Drop any `*.connector.js` ES module into `server/connectors/custom/`. See `server/connectors/custom/README.md`.

## Production Features

- **SQLite (WAL) + AES-256-GCM Encryption at Rest**: All OAuth tokens, App Passwords, API keys, and custom plugin secrets are encrypted before persistence.
- **Optional Local Password Lock**: Enable scrypt-hashed password protection + signed `HttpOnly` session cookies in **Settings → Security & Storage**.
- **Background Auto-Sync + Real-Time SSE + Smart Deduplication**: Configurable background polling (2–30 min), instant live updates via `/api/events`, and cross-platform duplicate collapsing.
- **Two-Way Engagement & Media Composer**: Inline Like, Repost, and Reply threads on every card, plus **Compose Once** with local image uploads, alt text, and per-platform character limits.
- **Installable PWA**: Custom icons, web manifest, and offline-capable service worker (`public/sw.js`).
- **Docker Ready**: Includes `Dockerfile`, `docker-compose.yml`, and `.env.example`.

## Running Locally

```bash
npm install
npm run build
npm start
# Opens on http://localhost:3000
```

Run the automated end-to-end verification suite (while the server is running):

```bash
npm test
```

## Installable Android APK (Phone & Chromebook)

Download the pre-built **`gather-social-hub.apk`** directly from the [GitHub Releases](https://github.com/Brian110400/gather-social-hub/releases) page (or build it yourself with `npm run build:apk`):

- **Works 100% standalone on-device** — uses a native Android HTTP bridge (`GatherNative`) to fetch Bluesky, Mastodon, Reddit, YouTube, RSS, Hacker News, and Custom JSON APIs directly from your device with zero external server required.
- **Optional Cloud Sync** — paste your hosted Gather URL anytime under **Settings → Auto-Sync & Stream → Remote Gather Server URL**.
- **Install on Android Phone:** Download `gather-social-hub.apk`, tap to open, and allow "Install unknown apps" when prompted.
- **Install on Chromebook (via Linux ADB):** Enable **Settings → Developers → Linux development environment → Develop Android apps → Enable ADB debugging**, then in Terminal run `adb install gather-social-hub.apk`.

## Install on a Chromebook (PWA — 100% Free, Local)

Enable **Settings → Developers → Linux development environment**, open the **Terminal** app, and run:

```bash
git clone https://github.com/Brian110400/gather-social-hub.git
cd gather-social-hub
chmod +x install-chromebook.sh
./install-chromebook.sh
```

Then open `http://localhost:3000` in Chrome and click the **Install** icon in the address bar (or **Install Gather App** in Gather’s sidebar) to pin Gather to your Chromebook shelf.

## One-Click Cloud Deploy (Chromebook + Phone)

### Option A: Render (`render.yaml`)
1. Go to [dashboard.render.com/blueprints](https://dashboard.render.com/blueprints) → **New Blueprint Instance** → select `Brian110400/gather-social-hub`.
2. Render automatically provisions the Docker web service, 1 GB persistent disk at `/app/server/data`, and an encrypted `GATHER_MASTER_KEY`.
3. Set `PUBLIC_BASE_URL` to your Render `https://...onrender.com` URL.
4. Open the URL, enable Password Lock under **Settings → Security & Storage**, and install Gather from Chrome’s address bar.

### Option B: Fly.io (`fly.toml`)
```bash
fly launch --copy-config --no-deploy
fly volumes create gather_data --size 1 --region sea
fly secrets set GATHER_MASTER_KEY="$(openssl rand -hex 32)" PUBLIC_BASE_URL="https://gather-social-hub.fly.dev"
fly deploy
```

### Option C: Self-Hosted Docker
```bash
cp .env.example .env
docker compose up -d --build
```
