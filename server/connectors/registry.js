import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { blueskyConnector } from './bluesky.js';
import { mastodonConnector } from './mastodon.js';
import { redditConnector } from './reddit.js';
import { youtubeConnector } from './youtube.js';
import { rssConnector } from './rss.js';
import { majorPlatformConnectors } from './oauthPlatforms.js';
import { buildCustomConnector } from './customApi.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CUSTOM_PLUGIN_DIR = path.join(__dirname, 'custom');

const BUILTIN_CONNECTORS = [
  blueskyConnector,
  mastodonConnector,
  redditConnector,
  youtubeConnector,
  rssConnector,
  ...majorPlatformConnectors,
];

let filePlugins = [];

/**
 * Loads any drop-in `*.connector.js` ES module plugins placed inside `server/connectors/custom/`.
 */
export async function loadFilePlugins() {
  filePlugins = [];
  if (!fs.existsSync(CUSTOM_PLUGIN_DIR)) return filePlugins;
  const entries = fs.readdirSync(CUSTOM_PLUGIN_DIR).filter((f) => f.endsWith('.connector.js'));
  for (const file of entries) {
    try {
      const mod = await import(`${pathToFileURL(path.join(CUSTOM_PLUGIN_DIR, file)).href}?t=${Date.now()}`);
      const connector = mod.default || mod.connector;
      if (connector?.id && typeof connector.fetchFeed === 'function') {
        filePlugins.push({
          ...connector,
          category: connector.category || 'custom',
          isFilePlugin: true,
        });
      }
    } catch (err) {
      console.error(`[Plugin Loader] Failed to load ${file}:`, err.message);
    }
  }
  return filePlugins;
}

export function getAllConnectors(customPluginDefs = []) {
  const map = new Map();
  for (const c of BUILTIN_CONNECTORS) map.set(c.id, c);
  for (const c of filePlugins) map.set(c.id, c);
  for (const def of customPluginDefs) {
    const built = buildCustomConnector(def);
    map.set(built.id, built);
  }
  return Array.from(map.values());
}

export function getConnectorById(id, customPluginDefs = []) {
  return getAllConnectors(customPluginDefs).find((c) => c.id === id) || null;
}

export function serializeConnectorMeta(connector) {
  return {
    id: connector.id,
    name: connector.name,
    shortCode: connector.shortCode,
    category: connector.category,
    color: connector.color,
    description: connector.description,
    supportsLive: Boolean(connector.supportsLive),
    supportsPublish: Boolean(connector.supportsPublish),
    supportsEngage: Boolean(connector.supportsEngage),
    supportsOAuth: Boolean(connector.supportsOAuth),
    charLimit: connector.charLimit || 1000,
    isCustomPlugin: Boolean(connector.isCustomPlugin),
    isFilePlugin: Boolean(connector.isFilePlugin),
    driver: connector.driver || 'builtin',
    fields: connector.fields || [],
    pluginDef: connector.pluginDef || null,
  };
}
