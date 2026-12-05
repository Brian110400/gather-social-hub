import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Layers, Plug, Settings, ShieldCheck, Sparkles } from 'lucide-react';
import { api, getRemoteServerUrl, isStandaloneMode } from './api/client.js';
import { Sidebar } from './components/Sidebar.jsx';
import { FeedHeader } from './components/FeedHeader.jsx';
import { PostCard } from './components/PostCard.jsx';
import { PluginModal } from './components/PluginModal.jsx';
import { ComposerModal } from './components/ComposerModal.jsx';
import { MutesView } from './components/MutesView.jsx';
import { CollectionsModal } from './components/CollectionsModal.jsx';
import { SettingsModal } from './components/SettingsModal.jsx';
import { LoginScreen } from './components/LoginScreen.jsx';

export default function App() {
  const [authStatus, setAuthStatus] = useState({
    enabled: false,
    authenticated: true,
    checked: false,
  });
  const [connectors, setConnectors] = useState([]);
  const [oauthProviders, setOAuthProviders] = useState([]);
  const [syncSettings, setSyncSettings] = useState({ autoSyncMinutes: 10, dedupeEnabled: true });
  const [accounts, setAccounts] = useState([]);
  const [collections, setCollections] = useState([]);
  const [mutes, setMutes] = useState([]);
  const [posts, setPosts] = useState([]);
  const [feedMeta, setFeedMeta] = useState({
    totalCount: 0,
    mutedHiddenCount: 0,
    dedupedCount: 0,
    unreadCount: 0,
    savedCount: 0,
  });

  // Navigation & filter state
  const [activeView, setActiveView] = useState('all');
  const [activePlatform, setActivePlatform] = useState('all');
  const [activeAccountId, setActiveAccountId] = useState(null);
  const [activeCollectionId, setActiveCollectionId] = useState(null);
  const [mediaFilter, setMediaFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [searchQuery, setSearchQuery] = useState('');

  // UI state
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pluginModalTab, setPluginModalTab] = useState(null);
  const [settingsTab, setSettingsTab] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('gather-theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('gather-theme', theme);
  }, [theme]);

  const showToast = useCallback((msg) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  // Capture PWA install prompt
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Show OAuth callback status if redirected back from a social provider
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('oauth_connected');
    const oauthErr = params.get('oauth_error');
    if (connected) {
      showToast(`Connected ${connected} via OAuth!`);
      window.history.replaceState({}, '', '/');
    } else if (oauthErr) {
      showToast(`OAuth error: ${oauthErr}`);
      window.history.replaceState({}, '', '/');
    }
  }, [showToast]);

  const connectorsMap = useMemo(() => {
    const map = new Map();
    for (const c of connectors) map.set(c.id, c);
    return map;
  }, [connectors]);

  const loadMetadata = useCallback(async () => {
    const [connRes, accRes, colRes, muteRes, syncRes, oauthRes] = await Promise.all([
      api.getConnectors(),
      api.getAccounts(),
      api.getCollections(),
      api.getMutes(),
      api.getSyncSettings(),
      api.getOAuthProviders(),
    ]);
    setConnectors(connRes.connectors || []);
    setAccounts(accRes.accounts || []);
    setCollections(colRes.collections || []);
    setMutes(muteRes.mutes || []);
    setSyncSettings(syncRes.sync || { autoSyncMinutes: 10, dedupeEnabled: true });
    setOAuthProviders(oauthRes.providers || []);
  }, []);

  const loadFeed = useCallback(async () => {
    const res = await api.getFeed({
      view: activeView === 'mutes' ? 'all' : activeView,
      platform: activePlatform,
      accountId: activeAccountId || '',
      collectionId: activeCollectionId || '',
      media: mediaFilter,
      sort: sortBy,
      q: searchQuery,
    });
    setPosts(res.posts || []);
    setFeedMeta({
      totalCount: res.totalCount ?? 0,
      mutedHiddenCount: res.mutedHiddenCount ?? 0,
      dedupedCount: res.dedupedCount ?? 0,
      unreadCount: res.unreadCount ?? 0,
      savedCount: res.savedCount ?? 0,
    });
  }, [activeView, activePlatform, activeAccountId, activeCollectionId, mediaFilter, sortBy, searchQuery]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadMetadata(), loadFeed()]);
  }, [loadMetadata, loadFeed]);

  // Initial auth check + boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const status = await api.getAuthStatus();
        if (!active) return;
        setAuthStatus({ ...status, checked: true });
        if (status.authenticated) {
          await loadMetadata();
        }
      } catch (err) {
        if (active) showToast(`Could not reach Gather server: ${err.message}`);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadMetadata, showToast]);

  useEffect(() => {
    if (!authStatus.checked || !authStatus.authenticated) return;
    const timer = setTimeout(() => {
      loadFeed().catch(() => {});
    }, searchQuery ? 140 : 0);
    return () => clearTimeout(timer);
  }, [loadFeed, searchQuery, authStatus.checked, authStatus.authenticated]);

  // Subscribe to Server-Sent Events for live background sync & webhook push updates
  useEffect(() => {
    if (!authStatus.checked || !authStatus.authenticated) return;
    if (isStandaloneMode()) {
      setLiveConnected(true);
      return;
    }
    const base = getRemoteServerUrl();
    const es = new EventSource(`${base}/api/events`);
    es.onopen = () => setLiveConnected(true);
    es.addEventListener('connected', () => setLiveConnected(true));
    es.addEventListener('feed_updated', (e) => {
      try {
        const info = JSON.parse(e.data || '{}');
        if (info.reason === 'webhook_push') {
          showToast(`New live post arrived via webhook (${info.added || 1})`);
        } else if (info.reason === 'auto_sync') {
          showToast('Background auto-sync refreshed your stream.');
        }
      } catch {}
      refreshAll().catch(() => {});
    });
    es.onerror = () => setLiveConnected(false);
    return () => es.close();
  }, [authStatus.checked, authStatus.authenticated, refreshAll, showToast]);

  const connectedPlatforms = useMemo(() => {
    const seen = new Map();
    for (const acc of accounts) {
      if (!seen.has(acc.platformId)) {
        const c = connectorsMap.get(acc.platformId);
        seen.set(acc.platformId, {
          id: acc.platformId,
          name: c?.name || acc.platformId,
          color: c?.color || '#71717a',
        });
      }
    }
    return Array.from(seen.values());
  }, [accounts, connectorsMap]);

  const heading = useMemo(() => {
    if (activeView === 'mutes') return 'Global Mutes';
    if (activeAccountId) {
      const acc = accounts.find((a) => a.id === activeAccountId);
      return acc ? acc.displayName : 'Source Feed';
    }
    if (activeCollectionId) {
      const col = collections.find((c) => c.id === activeCollectionId);
      return col ? col.name : 'Collection';
    }
    if (activeView === 'unread') return 'Unread Stream';
    if (activeView === 'saved') return 'Saved Bookmarks';
    return 'Unified Feed';
  }, [activeView, activeAccountId, activeCollectionId, accounts, collections]);

  if (authStatus.checked && authStatus.enabled && !authStatus.authenticated) {
    return (
      <LoginScreen
        usernameHint={authStatus.username}
        onSuccess={async (res) => {
          setAuthStatus((prev) => ({ ...prev, ...res, authenticated: true }));
          await loadMetadata();
          await loadFeed();
        }}
      />
    );
  }

  async function handleInstallPwa() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') showToast('Gather installed!');
    setDeferredInstallPrompt(null);
  }

  async function handleSyncAll() {
    setSyncing(true);
    try {
      const res = await api.syncAll();
      await refreshAll();
      const okCount = (res.results || []).filter((r) => r.ok).length;
      const failCount = (res.results || []).filter((r) => !r.ok).length;
      showToast(
        failCount > 0
          ? `Synced ${okCount} source(s); ${failCount} could not be reached right now.`
          : `Synced ${okCount} connected source(s) successfully.`
      );
    } catch (err) {
      showToast(`Sync failed: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  }

  async function handleSyncAccount(id) {
    setSyncingAccountId(id);
    try {
      const res = await api.syncAccount(id);
      await refreshAll();
      if (res.result?.ok) {
        showToast(`Synced ${res.account.displayName} (${res.result.fetched} posts)`);
      } else {
        showToast(`${res.account.displayName}: ${res.result?.error || 'Sync failed'}`);
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      setSyncingAccountId(null);
    }
  }

  async function handleToggleAccount(acc) {
    await api.updateAccount(acc.id, { enabled: !acc.enabled });
    await refreshAll();
    showToast(acc.enabled ? `Paused ${acc.displayName}` : `Resumed ${acc.displayName}`);
  }

  async function handleDeleteAccount(id) {
    const acc = accounts.find((a) => a.id === id);
    await api.deleteAccount(id);
    if (activeAccountId === id) setActiveAccountId(null);
    await refreshAll();
    showToast(`Disconnected ${acc?.displayName || 'source'}`);
  }

  async function handleLikePost(postId) {
    const res = await api.likePost(postId);
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...res.post } : p)));
    if (res.remote) showToast('Liked on platform!');
  }

  async function handleRepostPost(postId) {
    const res = await api.repostPost(postId);
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...res.post } : p)));
    if (res.remote) showToast('Reposted on platform!');
  }

  async function handleReplyPost(postId, text) {
    const res = await api.replyPost(postId, text);
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...res.post } : p)));
    showToast(res.remote ? 'Reply published live to platform!' : 'Reply saved to thread.');
  }

  async function handleToggleBookmark(postId) {
    const res = await api.toggleBookmark(postId);
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, bookmarked: res.bookmarked } : p))
    );
    setFeedMeta((m) => ({ ...m, savedCount: res.savedCount }));
    if (activeView === 'saved' && !res.bookmarked) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    }
  }

  async function handleToggleRead(postId, read) {
    await api.setRead(postId, read);
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, isRead: read } : p)));
    await loadFeed();
  }

  async function handleMarkAllRead() {
    await api.markAllRead();
    await loadFeed();
    showToast('Marked all posts as read.');
  }

  async function handleMuteAuthor(handle) {
    if (!handle) return;
    await api.addMute({ type: 'account', value: handle });
    await refreshAll();
    showToast(`Muted ${handle} across all platforms.`);
  }

  async function handleAddMute(rule) {
    await api.addMute(rule);
    await refreshAll();
    showToast(`Added mute rule: "${rule.value}"`);
  }

  async function handleDeleteMute(id) {
    await api.deleteMute(id);
    await refreshAll();
    showToast('Removed mute rule.');
  }

  async function handleCreateCollection(payload) {
    await api.createCollection(payload);
    await refreshAll();
    showToast(`Created collection "${payload.name}"`);
  }

  async function handleDeleteCollection(id) {
    await api.deleteCollection(id);
    if (activeCollectionId === id) setActiveCollectionId(null);
    await refreshAll();
    showToast('Deleted collection.');
  }

  return (
    <div className="app-shell">
      <Sidebar
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        activeView={activeView}
        activeAccountId={activeAccountId}
        activeCollectionId={activeCollectionId}
        onSelectView={(v) => {
          setActiveView(v);
          setActiveAccountId(null);
          setActiveCollectionId(null);
        }}
        onSelectAccount={(id) => {
          setActiveView('all');
          setActiveCollectionId(null);
          setActivePlatform('all');
          setActiveAccountId(id);
        }}
        onSelectCollection={(id) => {
          setActiveView('all');
          setActiveAccountId(null);
          setActivePlatform('all');
          setActiveCollectionId(id);
        }}
        accounts={accounts}
        connectorsMap={connectorsMap}
        collections={collections}
        counts={{
          total: feedMeta.totalCount,
          unread: feedMeta.unreadCount,
          saved: feedMeta.savedCount,
          mutes: mutes.length,
        }}
        onOpenPluginModal={(initial) => setPluginModalTab(initial)}
        onOpenCollectionModal={() => setCollectionModalOpen(true)}
        onToggleAccount={handleToggleAccount}
        onSyncAccount={handleSyncAccount}
        onDeleteAccount={handleDeleteAccount}
        onDeleteCollection={handleDeleteCollection}
        syncingAccountId={syncingAccountId}
        onOpenSettings={(t) => setSettingsTab(t)}
        canInstallPwa={Boolean(deferredInstallPrompt)}
        onInstallPwa={handleInstallPwa}
      />

      <main className="main-column">
        <FeedHeader
          heading={heading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          mediaFilter={mediaFilter}
          onMediaFilterChange={setMediaFilter}
          sortBy={sortBy}
          onSortChange={setSortBy}
          activePlatform={activePlatform}
          onPlatformChange={(p) => {
            setActivePlatform(p);
            setActiveAccountId(null);
          }}
          connectedPlatforms={connectedPlatforms}
          syncing={syncing}
          onSyncAll={handleSyncAll}
          onMarkAllRead={handleMarkAllRead}
          onOpenComposer={() => setComposerOpen(true)}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          showFeedControls={activeView !== 'mutes'}
        />

        {activeView === 'mutes' ? (
          <MutesView mutes={mutes} onAddMute={handleAddMute} onDeleteMute={handleDeleteMute} />
        ) : (
          <section className="feed-stream" aria-label="Unified social stream">
            <div className="feed-meta-bar">
              <span>
                Showing <strong>{posts.length}</strong> post{posts.length === 1 ? '' : 's'} across{' '}
                <strong>{accounts.filter((a) => a.enabled).length}</strong> active source
                {accounts.filter((a) => a.enabled).length === 1 ? '' : 's'}
              </span>
              <span>
                {feedMeta.mutedHiddenCount > 0 ? `${feedMeta.mutedHiddenCount} muted · ` : ''}
                {feedMeta.dedupedCount > 0 ? `${feedMeta.dedupedCount} deduped · ` : ''}
                {syncSettings.autoSyncMinutes > 0
                  ? `Auto-sync ${syncSettings.autoSyncMinutes}m`
                  : 'Manual sync'}
              </span>
            </div>

            {loading ? (
              <div className="empty-state">
                <p>Loading your unified stream…</p>
              </div>
            ) : posts.length === 0 ? (
              <div className="empty-state">
                <Layers size={30} style={{ color: 'var(--text-tertiary)', margin: '0 auto' }} />
                <h3>Your stream is quiet</h3>
                <p>
                  {searchQuery || activePlatform !== 'all' || mediaFilter !== 'all'
                    ? 'No posts match your current search or filters. Clear filters to see everything.'
                    : 'Plug in any social media platform, RSS feed, or custom API to start streaming posts here.'}
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                  {(searchQuery || activePlatform !== 'all' || mediaFilter !== 'all') && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setSearchQuery('');
                        setActivePlatform('all');
                        setMediaFilter('all');
                      }}
                    >
                      Reset Filters
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setPluginModalTab('directory')}
                  >
                    <Plug size={15} /> Plug In Platform
                  </button>
                </div>
              </div>
            ) : (
              posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onLike={handleLikePost}
                  onRepost={handleRepostPost}
                  onReply={handleReplyPost}
                  onToggleBookmark={handleToggleBookmark}
                  onToggleRead={handleToggleRead}
                  onMuteAuthor={handleMuteAuthor}
                  onTagClick={(tag) => setSearchQuery(tag)}
                />
              ))
            )}
          </section>
        )}
      </main>

      <aside className="context-rail" aria-label="Hub summary">
        <div className="rail-card">
          <h2 className="rail-card-title">Universal Hub</h2>
          <div className="rail-stat-row">
            <span>Connected Accounts</span>
            <span className="rail-stat-value">{accounts.length}</span>
          </div>
          <div className="rail-stat-row">
            <span>Available Plugins</span>
            <span className="rail-stat-value">{connectors.length}</span>
          </div>
          <div className="rail-stat-row">
            <span>Live Stream</span>
            <span className="rail-stat-value" style={{ color: liveConnected ? 'var(--success)' : 'var(--text-tertiary)' }}>
              {liveConnected ? 'Connected' : 'Ready'}
            </span>
          </div>
          <div className="rail-stat-row">
            <span>Auto-Sync</span>
            <span className="rail-stat-value">
              {syncSettings.autoSyncMinutes > 0 ? `${syncSettings.autoSyncMinutes}m` : 'Off'}
            </span>
          </div>
        </div>

        <div className="rail-card">
          <h2 className="rail-card-title">Plug In Any Platform</h2>
          <p className="rail-copy">
            Connect Bluesky, Mastodon, Reddit, YouTube, X, Instagram, TikTok, Threads, RSS — or build
            your own connector for <strong>any</strong> REST API, RSS bridge, or Webhook in seconds.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => setPluginModalTab('builder')}
            >
              <Sparkles size={14} /> Build Custom Platform
            </button>
            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              onClick={() => setPluginModalTab('directory')}
            >
              <Plug size={14} /> Browse {connectors.length} Plugins
            </button>
          </div>
        </div>

        <div className="rail-card">
          <h2 className="rail-card-title">Security & OAuth</h2>
          <p className="rail-copy" style={{ marginBottom: 10 }}>
            Tokens are encrypted with <strong>AES-256-GCM</strong> inside SQLite. Configure OAuth apps,
            auto-sync intervals, or password lock anytime.
          </p>
          <button
            type="button"
            className="btn"
            style={{ width: '100%' }}
            onClick={() => setSettingsTab('oauth')}
          >
            <Settings size={14} /> Hub Settings
          </button>
        </div>
      </aside>

      {pluginModalTab && (
        <PluginModal
          initialTab={pluginModalTab}
          connectors={connectors}
          accounts={accounts}
          collections={collections}
          oauthProviders={oauthProviders}
          onClose={() => setPluginModalTab(null)}
          onOpenOAuthSettings={() => setSettingsTab('oauth')}
          onChanged={refreshAll}
          onToast={showToast}
        />
      )}

      {settingsTab && (
        <SettingsModal
          initialTab={settingsTab}
          authStatus={authStatus}
          syncSettings={syncSettings}
          onClose={() => setSettingsTab(null)}
          onSettingsUpdated={(s) => setSyncSettings(s)}
          onAuthChanged={(next) => {
            setAuthStatus((prev) => ({ ...prev, ...next, checked: true }));
            refreshAll().catch(() => {});
          }}
          onToast={showToast}
        />
      )}

      {composerOpen && (
        <ComposerModal
          accounts={accounts}
          connectorsMap={connectorsMap}
          onClose={() => setComposerOpen(false)}
          onPublished={refreshAll}
          onToast={showToast}
        />
      )}

      {collectionModalOpen && (
        <CollectionsModal
          accounts={accounts}
          connectorsMap={connectorsMap}
          onClose={() => setCollectionModalOpen(false)}
          onCreate={handleCreateCollection}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
