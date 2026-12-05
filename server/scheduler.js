import { getSetting, setSetting } from './db.js';

const sseClients = new Set();
let intervalHandle = null;
let lastAutoSyncAt = null;
let nextAutoSyncAt = null;
let syncInProgress = false;

export function broadcastEvent(eventName, data = {}) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function attachSseClient(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
}

export function getSyncConfig() {
  const cfg = getSetting('syncConfig', { autoSyncMinutes: 10, dedupeEnabled: true });
  return {
    autoSyncMinutes: Number(cfg.autoSyncMinutes ?? 10),
    dedupeEnabled: Boolean(cfg.dedupeEnabled ?? true),
    lastAutoSyncAt,
    nextAutoSyncAt,
    syncInProgress,
  };
}

export function configureScheduler(syncRunner, newConfig = null) {
  if (newConfig) {
    const prev = getSetting('syncConfig', { autoSyncMinutes: 10, dedupeEnabled: true });
    setSetting('syncConfig', {
      autoSyncMinutes:
        newConfig.autoSyncMinutes !== undefined
          ? Math.max(0, Math.min(120, Number(newConfig.autoSyncMinutes)))
          : prev.autoSyncMinutes,
      dedupeEnabled:
        newConfig.dedupeEnabled !== undefined ? Boolean(newConfig.dedupeEnabled) : prev.dedupeEnabled,
    });
  }

  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
    nextAutoSyncAt = null;
  }

  const { autoSyncMinutes } = getSyncConfig();
  if (autoSyncMinutes > 0 && typeof syncRunner === 'function') {
    const ms = autoSyncMinutes * 60 * 1000;
    nextAutoSyncAt = new Date(Date.now() + ms).toISOString();
    intervalHandle = setInterval(async () => {
      if (syncInProgress) return;
      syncInProgress = true;
      try {
        const summary = await syncRunner();
        lastAutoSyncAt = new Date().toISOString();
        nextAutoSyncAt = new Date(Date.now() + ms).toISOString();
        broadcastEvent('feed_updated', {
          reason: 'auto_sync',
          syncedAt: lastAutoSyncAt,
          results: summary,
        });
      } catch (err) {
        console.error('[Scheduler] Auto-sync failed:', err.message);
      } finally {
        syncInProgress = false;
      }
    }, ms);
  }

  return getSyncConfig();
}
