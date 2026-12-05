import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { api, getRemoteServerUrl, setRemoteServerUrl } from '../api/client.js';

export function SettingsModal({
  initialTab = 'sync',
  authStatus,
  syncSettings,
  onClose,
  onSettingsUpdated,
  onAuthChanged,
  onToast,
}) {
  const [tab, setTab] = useState(initialTab); // 'sync' | 'oauth' | 'security'
  const [autoSyncMinutes, setAutoSyncMinutes] = useState(syncSettings?.autoSyncMinutes ?? 10);
  const [dedupeEnabled, setDedupeEnabled] = useState(syncSettings?.dedupeEnabled ?? true);
  const [remoteUrl, setRemoteUrl] = useState(() => getRemoteServerUrl());
  const [savingSync, setSavingSync] = useState(false);

  const [oauthProviders, setOAuthProviders] = useState([]);
  const [editingProvider, setEditingProvider] = useState(null);
  const [oauthForm, setOAuthForm] = useState({ clientId: '', clientSecret: '' });

  const [username, setUsername] = useState(authStatus?.username || 'owner');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [savingAuth, setSavingAuth] = useState(false);

  useEffect(() => {
    api
      .getOAuthProviders()
      .then((res) => setOAuthProviders(res.providers || []))
      .catch(() => {});
  }, []);

  async function handleSaveSync(e) {
    e.preventDefault();
    setSavingSync(true);
    try {
      const res = await api.updateSyncSettings({
        autoSyncMinutes: Number(autoSyncMinutes),
        dedupeEnabled,
      });
      onSettingsUpdated(res.sync);
      onToast(
        Number(autoSyncMinutes) > 0
          ? `Background auto-sync set to every ${autoSyncMinutes} minutes.`
          : 'Background auto-sync paused.'
      );
    } finally {
      setSavingSync(false);
    }
  }

  async function handleSaveOAuthApp(e) {
    e.preventDefault();
    if (!editingProvider) return;
    const res = await api.saveOAuthApp(editingProvider.id, oauthForm);
    setOAuthProviders(res.providers || []);
    setEditingProvider(null);
    setOAuthForm({ clientId: '', clientSecret: '' });
    onToast(`Saved encrypted OAuth credentials for ${editingProvider.name}.`);
  }

  async function handleEnableAuth(e) {
    e.preventDefault();
    setAuthError('');
    setSavingAuth(true);
    try {
      const res = await api.setupAuth({ username, password });
      setPassword('');
      onAuthChanged(res);
      onToast('Password lock enabled! Your Gather hub is now protected.');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setSavingAuth(false);
    }
  }

  async function handleDisableAuth() {
    await api.disableAuth();
    onAuthChanged({ enabled: false, username: null, authenticated: true });
    onToast('Password lock disabled.');
  }

  async function handleLogout() {
    await api.logout();
    onAuthChanged({ ...authStatus, authenticated: false });
    onClose();
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="settings-modal-title" className="modal-title">
              Hub Settings
            </h2>
            <p className="modal-subtitle">
              Configure background auto-sync, one-click OAuth apps, and encrypted local security.
            </p>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="tab-strip">
          <button
            id="tab-settings-sync"
            type="button"
            className={`tab-btn ${tab === 'sync' ? 'active' : ''}`}
            onClick={() => setTab('sync')}
          >
            Auto-Sync & Stream
          </button>
          <button
            id="tab-settings-oauth"
            type="button"
            className={`tab-btn ${tab === 'oauth' ? 'active' : ''}`}
            onClick={() => setTab('oauth')}
          >
            OAuth Apps
          </button>
          <button
            id="tab-settings-security"
            type="button"
            className={`tab-btn ${tab === 'security' ? 'active' : ''}`}
            onClick={() => setTab('security')}
          >
            Security & Storage
          </button>
        </div>

        <div className="modal-body">
          {tab === 'sync' && (
            <form className="form-stack" onSubmit={handleSaveSync}>
              <div className="field-group">
                <label className="field-label" htmlFor="auto-sync-select">
                  Background Auto-Sync Interval
                </label>
                <select
                  id="auto-sync-select"
                  className="field-select"
                  value={autoSyncMinutes}
                  onChange={(e) => setAutoSyncMinutes(Number(e.target.value))}
                >
                  <option value={0}>Manual only (Off)</option>
                  <option value={2}>Every 2 minutes</option>
                  <option value={5}>Every 5 minutes</option>
                  <option value={10}>Every 10 minutes (Recommended)</option>
                  <option value={15}>Every 15 minutes</option>
                  <option value={30}>Every 30 minutes</option>
                </select>
                <span className="field-help">
                  Gather automatically refreshes enabled feeds in the background and streams new posts live via Server-Sent Events.
                </span>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-canvas)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={dedupeEnabled}
                  onChange={(e) => setDedupeEnabled(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <strong style={{ display: 'block', fontSize: 14 }}>Smart Cross-Platform Deduplication</strong>
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Automatically collapses duplicate posts when someone shares the exact same link or text on multiple networks.
                  </span>
                </span>
              </label>

              {syncSettings?.nextAutoSyncAt && (
                <div className="alert-box info">
                  <RefreshCw size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  Next background sync scheduled for{' '}
                  <strong>{new Date(syncSettings.nextAutoSyncAt).toLocaleTimeString()}</strong>.
                </div>
              )}

              <div className="field-group">
                <label className="field-label" htmlFor="remote-server-url">
                  Remote Gather Server URL (optional — for Android APK cloud sync)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="remote-server-url"
                    type="url"
                    className="field-input field-mono"
                    placeholder="Leave blank for on-device mode, or paste https://your-hub.onrender.com"
                    value={remoteUrl}
                    onChange={(e) => setRemoteUrl(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setRemoteServerUrl(remoteUrl);
                      onToast(
                        remoteUrl.trim()
                          ? 'Saved Remote Server URL. Reloading…'
                          : 'Switched to standalone on-device mode. Reloading…'
                      );
                      setTimeout(() => window.location.reload(), 500);
                    }}
                  >
                    Apply
                  </button>
                </div>
                <span className="field-help">
                  Inside the Android APK, Gather works 100% standalone out of the box. Paste your cloud Gather URL here anytime to sync your encrypted SQLite hub across devices.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button id="btn-save-sync-settings" type="submit" className="btn btn-primary" disabled={savingSync}>
                  {savingSync ? 'Saving…' : 'Save Sync Preferences'}
                </button>
              </div>
            </form>
          )}

          {tab === 'oauth' && (
            <div className="form-stack">
              <div className="alert-box info">
                Configure your developer OAuth Client ID & Secret once (stored encrypted with AES-256-GCM in SQLite) to enable one-click{' '}
                <strong>“Sign in with …”</strong> for X, Instagram, Threads, TikTok, LinkedIn, Facebook, and Twitch.{' '}
                <strong>Mastodon works out of the box</strong> with dynamic OAuth app registration.
              </div>

              {editingProvider ? (
                <form className="form-stack" onSubmit={handleSaveOAuthApp}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Configure {editingProvider.name} OAuth App</h3>
                    <a
                      href={editingProvider.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-ghost"
                      style={{ fontSize: 12.5 }}
                    >
                      Developer Portal <ExternalLink size={13} />
                    </a>
                  </div>

                  <div className="field-group">
                    <span className="field-label">Redirect / Callback URL (paste into your developer app)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <div className="code-block" style={{ flex: 1 }}>
                        {editingProvider.callbackUrl}
                      </div>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          navigator.clipboard?.writeText(editingProvider.callbackUrl);
                          onToast('Callback URL copied!');
                        }}
                      >
                        <Copy size={14} /> Copy
                      </button>
                    </div>
                  </div>

                  <div className="field-group">
                    <label className="field-label">Client ID / App Key</label>
                    <input
                      type="text"
                      required
                      className="field-input field-mono"
                      value={oauthForm.clientId}
                      onChange={(e) => setOAuthForm((f) => ({ ...f, clientId: e.target.value }))}
                      placeholder="Paste Client ID"
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label">Client Secret</label>
                    <input
                      type="password"
                      className="field-input field-mono"
                      value={oauthForm.clientSecret}
                      onChange={(e) => setOAuthForm((f) => ({ ...f, clientSecret: e.target.value }))}
                      placeholder="Paste Client Secret (optional for PKCE public clients)"
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button type="button" className="btn" onClick={() => setEditingProvider(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary">
                      <KeyRound size={14} /> Save Encrypted Credentials
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mute-list" style={{ marginTop: 0 }}>
                  {oauthProviders.map((p) => (
                    <div key={p.id} className="mute-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong>{p.name}</strong>
                          <span className={`mode-badge ${p.configured ? 'live' : 'sandbox'}`}>
                            {p.dynamicRegistration
                              ? 'Ready (Dynamic)'
                              : p.configured
                              ? 'Configured'
                              : 'Needs App Keys'}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)', marginTop: 3 }}>
                          Callback: {p.callbackUrl}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {!p.dynamicRegistration && (
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '5px 10px', fontSize: 12.5 }}
                            onClick={() => {
                              setEditingProvider(p);
                              setOAuthForm({ clientId: '', clientSecret: '' });
                            }}
                          >
                            <KeyRound size={13} /> {p.configured ? 'Update Keys' : 'Configure'}
                          </button>
                        )}
                        {p.configured && (
                          <a
                            href={`/api/oauth/${p.id}/start`}
                            className="btn btn-primary"
                            style={{ padding: '5px 10px', fontSize: 12.5 }}
                          >
                            Sign In
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'security' && (
            <div className="form-stack">
              <div className="rail-card" style={{ background: 'var(--bg-canvas)' }}>
                <div className="rail-stat-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Database size={15} /> Storage Engine
                  </span>
                  <span className="rail-stat-value">{authStatus?.storageEngine || 'SQLite (WAL)'}</span>
                </div>
                <div className="rail-stat-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <ShieldCheck size={15} /> Secret Encryption at Rest
                  </span>
                  <span className="rail-stat-value" style={{ color: 'var(--success)' }}>
                    {authStatus?.encryptionAtRest || 'AES-256-GCM'}
                  </span>
                </div>
                <div className="rail-stat-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Lock size={15} /> Password Protection
                  </span>
                  <span className="rail-stat-value">
                    {authStatus?.enabled ? `Enabled (${authStatus.username})` : 'Unlocked (Local Mode)'}
                  </span>
                </div>
              </div>

              {authError && <div className="alert-box error">{authError}</div>}

              {authStatus?.enabled ? (
                <div className="form-stack">
                  <div className="alert-box success">
                    <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                    Your hub is protected with scrypt password hashing and signed HttpOnly session cookies.
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type="button" className="btn" onClick={handleLogout}>
                      <LogOut size={14} /> Lock / Sign Out Now
                    </button>
                    <button type="button" className="btn btn-danger-ghost" onClick={handleDisableAuth}>
                      <Unlock size={14} /> Disable Password Lock
                    </button>
                  </div>
                </div>
              ) : (
                <form className="form-stack" onSubmit={handleEnableAuth}>
                  <p className="rail-copy" style={{ margin: 0 }}>
                    Enable password protection before exposing Gather on the internet or self-hosting on a server.
                  </p>
                  <div className="form-grid-2">
                    <div className="field-group">
                      <label className="field-label" htmlFor="auth-setup-user">
                        Username
                      </label>
                      <input
                        id="auth-setup-user"
                        type="text"
                        required
                        className="field-input"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="auth-setup-pass">
                        Password (min 6 chars)
                      </label>
                      <input
                        id="auth-setup-pass"
                        type="password"
                        required
                        minLength={6}
                        className="field-input"
                        placeholder="Choose a strong password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button id="btn-enable-lock" type="submit" className="btn btn-primary" disabled={savingAuth}>
                      <Lock size={14} /> {savingAuth ? 'Enabling…' : 'Enable Password Lock'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
