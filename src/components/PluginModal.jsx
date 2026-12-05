import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  FlaskConical,
  Plug,
  Send,
  Sparkles,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import { api } from '../api/client.js';

const PRESET_COLORS = ['#c9532b', '#0284c7', '#0f766e', '#db2777', '#4f46e5', '#d97706', '#18181b', '#15803d'];

export function PluginModal({
  initialTab = 'directory',
  connectors,
  accounts,
  collections,
  oauthProviders = [],
  onClose,
  onOpenOAuthSettings,
  onChanged,
  onToast,
}) {
  const [tab, setTab] = useState(initialTab); // 'directory' | 'builder' | 'manage'
  const [selectedConnector, setSelectedConnector] = useState(null);
  const [formValues, setFormValues] = useState({});
  const [displayName, setDisplayName] = useState('');
  const [selectedCollections, setSelectedCollections] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdWebhookUrl, setCreatedWebhookUrl] = useState(null);
  const [createdAccountId, setCreatedAccountId] = useState(null);

  // Custom Platform Builder state
  const [builder, setBuilder] = useState({
    name: '',
    shortCode: '',
    color: '#0f766e',
    description: '',
    driver: 'json_api', // 'json_api' | 'rss_template' | 'webhook'
    endpointTemplate: '',
    authType: 'none',
    authHeaderName: 'X-API-Key',
    authValue: '',
    publishWebhookUrl: '',
    sampleHandle: 'demo',
    mapping: {
      itemsPath: '',
      idField: 'id',
      authorNameField: 'author.name',
      authorHandleField: 'author.handle',
      titleField: 'title',
      textField: 'text',
      urlField: 'url',
      dateField: 'created_at',
      imageField: '',
      likesField: '',
    },
  });
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);

  const grouped = useMemo(() => {
    return {
      open: connectors.filter((c) => c.category === 'open'),
      major: connectors.filter((c) => c.category === 'major'),
      custom: connectors.filter((c) => c.category === 'custom'),
    };
  }, [connectors]);

  function openConnectorForm(connector) {
    setSelectedConnector(connector);
    setError('');
    setCreatedWebhookUrl(null);
    setCreatedAccountId(null);
    setDisplayName('');
    setSelectedCollections([]);
    const defaults = {};
    for (const f of connector.fields || []) {
      if (f.defaultValue !== undefined) defaults[f.name] = f.defaultValue;
    }
    setFormValues(defaults);
  }

  async function handleConnectAccount(e) {
    e.preventDefault();
    if (!selectedConnector) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.connectAccount({
        platformId: selectedConnector.id,
        displayName: displayName.trim() || undefined,
        config: formValues,
        collectionIds: selectedCollections,
      });
      await onChanged();

      if (res.webhookUrl) {
        setCreatedWebhookUrl(`${window.location.origin}${res.webhookUrl}`);
        setCreatedAccountId(res.account.id);
        onToast(`Connected ${selectedConnector.name} webhook source!`);
      } else {
        const fetched = res.sync?.fetched ?? 0;
        if (res.sync?.ok) {
          onToast(`Plugged in ${res.account.displayName} (${fetched} posts loaded)`);
        } else {
          onToast(`Added ${res.account.displayName} (sync note: ${res.sync?.error})`);
        }
        onClose();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTestCustomPlatform() {
    setTesting(true);
    setTestResult(null);
    setError('');
    try {
      const res = await api.testCustomConnector({
        pluginDef: builder,
        sampleHandle: builder.sampleHandle || 'demo',
      });
      setTestResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setTesting(false);
    }
  }

  async function handleCreateCustomPlatform(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const { connector } = await api.createCustomConnector(builder);
      await onChanged();
      onToast(`Created custom platform "${connector.name}"! Plug in an account now.`);
      setTab('directory');
      openConnectorForm(connector);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteCustomPlugin(id, name) {
    try {
      await api.deleteCustomConnector(id);
      await onChanged();
      onToast(`Removed custom platform "${name}"`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSendSampleWebhook(accountId) {
    try {
      await api.pushWebhookTest(accountId, {
        authorName: displayName || 'Webhook Bridge',
        authorHandle: formValues.handle || '@bridge',
        title: 'Live Webhook Test Post',
        content:
          'This post arrived instantly via your Gather Webhook URL — connect Zapier, Make, IFTTT, n8n, Telegram, Discord, or any custom script to stream any social network here.',
        tags: ['webhook', 'live'],
      });
      await onChanged();
      onToast('Pushed a test post straight into your unified feed!');
      onClose();
    } catch (err) {
      setError(err.message);
    }
  }

  function applyQuickPreset(preset) {
    if (preset === 'devto') {
      setBuilder((b) => ({
        ...b,
        name: 'DEV Community',
        shortCode: 'DEV',
        color: '#18181b',
        description: 'Live developer articles from DEV.to public JSON API.',
        driver: 'json_api',
        endpointTemplate: 'https://dev.to/api/articles?username={handle}&per_page=10',
        authType: 'none',
        sampleHandle: 'ben',
        mapping: {
          itemsPath: '',
          idField: 'id',
          authorNameField: 'user.name',
          authorHandleField: 'user.username',
          titleField: 'title',
          textField: 'description',
          urlField: 'url',
          dateField: 'published_at',
          imageField: 'cover_image',
          likesField: 'public_reactions_count',
        },
      }));
    } else if (preset === 'github') {
      setBuilder((b) => ({
        ...b,
        name: 'GitHub Activity',
        shortCode: 'GH',
        color: '#18181b',
        description: 'Track public repositories or releases from any GitHub user.',
        driver: 'json_api',
        endpointTemplate: 'https://api.github.com/users/{handle}/repos?sort=updated&per_page=10',
        authType: 'none',
        sampleHandle: 'vercel',
        mapping: {
          itemsPath: '',
          idField: 'id',
          authorNameField: 'owner.login',
          authorHandleField: 'full_name',
          titleField: 'name',
          textField: 'description',
          urlField: 'html_url',
          dateField: 'pushed_at',
          imageField: '',
          likesField: 'stargazers_count',
        },
      }));
    } else if (preset === 'webhook') {
      setBuilder((b) => ({
        ...b,
        name: 'Discord / Telegram / Snapchat',
        shortCode: 'PUSH',
        color: '#0f766e',
        description: 'Receive live posts from any platform via Zapier, Make, n8n, IFTTT, or bot webhook.',
        driver: 'webhook',
        endpointTemplate: '',
        authType: 'none',
      }));
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="plugin-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="plugin-modal-title" className="modal-title">
              {selectedConnector ? `Plug In ${selectedConnector.name}` : 'Plug In Any Social Media'}
            </h2>
            <p className="modal-subtitle">
              {selectedConnector
                ? selectedConnector.description
                : 'Connect built-in networks or build a custom connector for any API, RSS bridge, or webhook.'}
            </p>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!selectedConnector && (
          <div className="tab-strip">
            <button
              id="tab-directory"
              type="button"
              className={`tab-btn ${tab === 'directory' ? 'active' : ''}`}
              onClick={() => {
                setTab('directory');
                setError('');
              }}
            >
              Platform Directory ({connectors.length})
            </button>
            <button
              id="tab-builder"
              type="button"
              className={`tab-btn ${tab === 'builder' ? 'active' : ''}`}
              onClick={() => {
                setTab('builder');
                setError('');
              }}
            >
              Build Custom Platform
            </button>
            <button
              id="tab-manage"
              type="button"
              className={`tab-btn ${tab === 'manage' ? 'active' : ''}`}
              onClick={() => {
                setTab('manage');
                setError('');
              }}
            >
              Connected Sources ({accounts.length})
            </button>
          </div>
        )}

        <div className="modal-body">
          {error && (
            <div className="alert-box error" style={{ marginBottom: 14 }}>
              {error}
            </div>
          )}

          {/* ─── STEP 2: Connect Specific Platform Form ─── */}
          {selectedConnector ? (
            createdWebhookUrl ? (
              <div className="form-stack">
                <div className="alert-box success">
                  <strong>Webhook source ready!</strong> Send any JSON POST request from Zapier, Make,
                  IFTTT, n8n, Telegram, Discord, or your own script to stream posts directly into your
                  unified Gather feed.
                </div>

                <div className="field-group">
                  <label className="field-label">Your Live Webhook Endpoint</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <div className="code-block" style={{ flex: 1 }}>
                      POST {createdWebhookUrl}
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        navigator.clipboard?.writeText(createdWebhookUrl);
                        onToast('Webhook URL copied!');
                      }}
                    >
                      <Copy size={14} /> Copy
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label">Expected JSON Payload</label>
                  <pre className="code-block" style={{ margin: 0 }}>
{`{
  "authorName": "Creator Name",
  "authorHandle": "@handle",
  "title": "Optional headline",
  "content": "Post text from any social network",
  "url": "https://original-post-url",
  "imageUrl": "https://optional-image.jpg",
  "tags": ["news"]
}`}
                  </pre>
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                  <button type="button" className="btn" onClick={onClose}>
                    Done
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleSendSampleWebhook(createdAccountId)}
                  >
                    <Send size={14} /> Send Test Post to Feed
                  </button>
                </div>
              </div>
            ) : (
              <form id="connect-account-form" className="form-stack" onSubmit={handleConnectAccount}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ alignSelf: 'flex-start', paddingLeft: 4 }}
                  onClick={() => setSelectedConnector(null)}
                >
                  <ArrowLeft size={15} /> Back to all platforms
                </button>

                {selectedConnector.supportsOAuth && (() => {
                  const providerInfo = oauthProviders.find((p) => p.id === selectedConnector.id);
                  const isMastodon = selectedConnector.id === 'mastodon';
                  const mastoInstance = (formValues.handle || 'mastodon.social').includes('@')
                    ? formValues.handle.split('@').pop()
                    : 'mastodon.social';
                  return (
                    <div
                      className="alert-box info"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ fontSize: 13 }}>
                        <strong>One-Click OAuth Sign-In</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {providerInfo?.configured
                            ? `Sign in directly with ${selectedConnector.name} (encrypted token stored in SQLite).`
                            : `Add your ${selectedConnector.name} Client ID in Settings → OAuth Apps to enable one-click sign-in, or connect below via Bridge/Sandbox.`}
                        </div>
                      </div>
                      {providerInfo?.configured ? (
                        <a
                          href={
                            isMastodon
                              ? `/api/oauth/mastodon/start?instance=${encodeURIComponent(mastoInstance || 'mastodon.social')}`
                              : `/api/oauth/${selectedConnector.id}/start`
                          }
                          className="btn btn-primary"
                          style={{ padding: '6px 12px', fontSize: 12.5 }}
                        >
                          Sign in with {selectedConnector.name}
                        </a>
                      ) : (
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '6px 12px', fontSize: 12.5 }}
                          onClick={() => {
                            onClose();
                            onOpenOAuthSettings?.();
                          }}
                        >
                          Configure OAuth App
                        </button>
                      )}
                    </div>
                  );
                })()}

                <div className="field-group">
                  <label className="field-label" htmlFor="conn-display-name">
                    Custom Display Label (optional)
                  </label>
                  <input
                    id="conn-display-name"
                    type="text"
                    className="field-input"
                    placeholder={`e.g. My ${selectedConnector.name} Account`}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>

                {(selectedConnector.fields || []).map((field) => {
                  // Hide irrelevant fields depending on connectionMode for major platforms
                  const connMode = formValues.connectionMode || 'sandbox';
                  if (field.name === 'bridgeUrl' && connMode !== 'bridge') return null;
                  if (field.name === 'apiToken' && connMode !== 'api') return null;

                  return (
                    <div key={field.name} className="field-group">
                      <label className="field-label" htmlFor={`field-${field.name}`}>
                        {field.label}
                        {field.required ? ' *' : ''}
                      </label>
                      {field.type === 'select' ? (
                        <select
                          id={`field-${field.name}`}
                          className="field-select"
                          value={formValues[field.name] ?? field.defaultValue ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                          }
                        >
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {field.optionLabels?.[opt] || opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={`field-${field.name}`}
                          type={field.type || 'text'}
                          required={Boolean(field.required)}
                          className="field-input"
                          placeholder={field.placeholder || ''}
                          value={formValues[field.name] || ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                          }
                        />
                      )}
                      {field.help && <span className="field-help">{field.help}</span>}
                    </div>
                  );
                })}

                {collections.length > 0 && (
                  <div className="field-group">
                    <span className="field-label">Add to Collections (optional)</span>
                    <div className="chip-check-grid">
                      {collections.map((col) => {
                        const checked = selectedCollections.includes(col.id);
                        return (
                          <button
                            key={col.id}
                            type="button"
                            className={`chip-check ${checked ? 'selected' : ''}`}
                            onClick={() =>
                              setSelectedCollections((prev) =>
                                checked ? prev.filter((id) => id !== col.id) : [...prev, col.id]
                              )
                            }
                          >
                            <span className="source-dot" style={{ background: col.color }} />
                            {col.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                  <button type="button" className="btn" onClick={() => setSelectedConnector(null)}>
                    Cancel
                  </button>
                  <button
                    id="btn-submit-connect"
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                  >
                    <Plug size={15} />
                    {submitting ? 'Connecting & Syncing…' : `Plug In ${selectedConnector.name}`}
                  </button>
                </div>
              </form>
            )
          ) : tab === 'directory' ? (
            /* ─── TAB 1: Platform Directory ─── */
            <div>
              <h3 className="rail-card-title">Open & Instant Live Feeds (Zero API Keys Required)</h3>
              <div className="connector-grid">
                {grouped.open.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="connector-card"
                    onClick={() => openConnectorForm(c)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                      <span className="connector-badge" style={{ background: c.color }}>
                        {c.shortCode}
                      </span>
                      <span className="mode-badge live">Live</span>
                    </div>
                    <div>
                      <h4 className="connector-name">{c.name}</h4>
                      <p className="connector-desc">{c.description}</p>
                    </div>
                  </button>
                ))}
              </div>

              <h3 className="rail-card-title">Major Social Networks (Official API, RSS Bridge, or Sandbox)</h3>
              <div className="connector-grid">
                {grouped.major.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="connector-card"
                    onClick={() => openConnectorForm(c)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                      <span className="connector-badge" style={{ background: c.color }}>
                        {c.shortCode}
                      </span>
                      <span className="mode-badge bridge">API / Bridge</span>
                    </div>
                    <div>
                      <h4 className="connector-name">{c.name}</h4>
                      <p className="connector-desc">{c.description}</p>
                    </div>
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <h3 className="rail-card-title" style={{ margin: 0 }}>
                  Your Custom Platform Plugins ({grouped.custom.length})
                </h3>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '6px 11px', fontSize: 12.5 }}
                  onClick={() => setTab('builder')}
                >
                  <Sparkles size={13} /> New Custom Platform
                </button>
              </div>
              <div className="connector-grid">
                {grouped.custom.map((c) => (
                  <div key={c.id} className="connector-card" style={{ cursor: 'default' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                      <span className="connector-badge" style={{ background: c.color }}>
                        {c.shortCode}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="mode-badge live">{c.driver}</span>
                        {c.isCustomPlugin && (
                          <button
                            type="button"
                            className="icon-btn-xs"
                            title="Delete custom plugin"
                            onClick={() => handleDeleteCustomPlugin(c.id, c.name)}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <h4 className="connector-name">{c.name}</h4>
                      <p className="connector-desc">{c.description}</p>
                    </div>
                    <button
                      type="button"
                      className="btn"
                      style={{ width: '100%', marginTop: 4 }}
                      onClick={() => openConnectorForm(c)}
                    >
                      <Plug size={13} /> Connect Account
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'builder' ? (
            /* ─── TAB 2: Build Custom Platform (ANY social media!) ─── */
            <form className="form-stack" onSubmit={handleCreateCustomPlatform}>
              <div className="alert-box info" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  <strong>Plug in literally any platform:</strong> map any REST JSON API, RSS bridge template, or Webhook Push.
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="pill-btn" onClick={() => applyQuickPreset('devto')}>
                    Preset: DEV.to API
                  </button>
                  <button type="button" className="pill-btn" onClick={() => applyQuickPreset('github')}>
                    Preset: GitHub Repos
                  </button>
                  <button type="button" className="pill-btn" onClick={() => applyQuickPreset('webhook')}>
                    Preset: Webhook Push
                  </button>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="custom-name">
                    Platform Name *
                  </label>
                  <input
                    id="custom-name"
                    type="text"
                    required
                    className="field-input"
                    placeholder="e.g. Lemmy, Pinterest, Substack, Discord, DEV.to"
                    value={builder.name}
                    onChange={(e) => setBuilder((b) => ({ ...b, name: e.target.value }))}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="custom-code">
                    Badge Code (2–5 chars)
                  </label>
                  <input
                    id="custom-code"
                    type="text"
                    maxLength={5}
                    className="field-input field-mono"
                    placeholder="e.g. LMMY"
                    value={builder.shortCode}
                    onChange={(e) => setBuilder((b) => ({ ...b, shortCode: e.target.value.toUpperCase() }))}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="custom-driver">
                    Connector Driver *
                  </label>
                  <select
                    id="custom-driver"
                    className="field-select"
                    value={builder.driver}
                    onChange={(e) => setBuilder((b) => ({ ...b, driver: e.target.value }))}
                  >
                    <option value="json_api">REST / JSON API (fetch & map JSON fields)</option>
                    <option value="rss_template">RSS / Atom Bridge Template (URL with {'{handle}'})</option>
                    <option value="webhook">Webhook Push (Zapier / Make / IFTTT / n8n / Bot)</option>
                  </select>
                </div>

                <div className="field-group">
                  <span className="field-label">Brand Color</span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', paddingTop: 4 }}>
                    {PRESET_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Select color ${hex}`}
                        onClick={() => setBuilder((b) => ({ ...b, color: hex }))}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: hex,
                          border: builder.color === hex ? '2px solid var(--text-primary)' : '2px solid transparent',
                          cursor: 'pointer',
                          outline: builder.color === hex ? '2px solid var(--bg-surface)' : 'none',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {builder.driver !== 'webhook' && (
                <div className="field-group">
                  <label className="field-label" htmlFor="custom-endpoint">
                    {builder.driver === 'rss_template' ? 'RSS / Bridge URL Template *' : 'JSON API Endpoint URL *'}
                  </label>
                  <input
                    id="custom-endpoint"
                    type="url"
                    required
                    className="field-input field-mono"
                    placeholder={
                      builder.driver === 'rss_template'
                        ? 'https://rsshub.app/pinterest/user/{handle}'
                        : 'https://api.example.com/v1/users/{handle}/posts'
                    }
                    value={builder.endpointTemplate}
                    onChange={(e) => setBuilder((b) => ({ ...b, endpointTemplate: e.target.value }))}
                  />
                  <span className="field-help">
                    Use <code>{'{handle}'}</code> anywhere in the URL to reuse this platform plugin across multiple accounts.
                  </span>
                </div>
              )}

              {builder.driver === 'json_api' && (
                <>
                  <div className="form-grid-2">
                    <div className="field-group">
                      <label className="field-label">Authentication</label>
                      <select
                        className="field-select"
                        value={builder.authType}
                        onChange={(e) => setBuilder((b) => ({ ...b, authType: e.target.value }))}
                      >
                        <option value="none">None (Public API)</option>
                        <option value="bearer">Bearer Token (Authorization header)</option>
                        <option value="header">Custom Header (e.g. X-API-Key)</option>
                        <option value="query">Query Parameter (e.g. ?api_key=)</option>
                      </select>
                    </div>
                    {builder.authType !== 'none' && (
                      <div className="field-group">
                        <label className="field-label">
                          {builder.authType === 'bearer' ? 'Default Bearer Token' : 'Header / Query Name'}
                        </label>
                        <input
                          type={builder.authType === 'bearer' ? 'password' : 'text'}
                          className="field-input field-mono"
                          placeholder={builder.authType === 'bearer' ? 'token...' : 'X-API-Key'}
                          value={builder.authType === 'bearer' ? builder.authValue : builder.authHeaderName}
                          onChange={(e) =>
                            setBuilder((b) =>
                              b.authType === 'bearer'
                                ? { ...b, authValue: e.target.value }
                                : { ...b, authHeaderName: e.target.value }
                            )
                          }
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="rail-card-title" style={{ marginBottom: 8 }}>
                      JSON Field Mapping (dot paths like <code>data.items</code> or <code>user.name</code>)
                    </h4>
                    <div className="form-grid-2">
                      {[
                        ['itemsPath', 'Items Array Path (blank if root array)', 'e.g. data.posts'],
                        ['textField', 'Post Text Field', 'text or description'],
                        ['titleField', 'Title Field (optional)', 'title'],
                        ['authorNameField', 'Author Name Field', 'user.name'],
                        ['authorHandleField', 'Author Handle Field', 'user.username'],
                        ['urlField', 'Permalink URL Field', 'url'],
                        ['dateField', 'Timestamp Field', 'created_at'],
                        ['imageField', 'Image URL Field (optional)', 'cover_image'],
                      ].map(([key, label, ph]) => (
                        <div key={key} className="field-group">
                          <label className="field-label" style={{ fontSize: 12 }}>
                            {label}
                          </label>
                          <input
                            type="text"
                            className="field-input field-mono"
                            placeholder={ph}
                            value={builder.mapping[key] || ''}
                            onChange={(e) =>
                              setBuilder((b) => ({
                                ...b,
                                mapping: { ...b.mapping, [key]: e.target.value },
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {builder.driver === 'webhook' && (
                <div className="alert-box info">
                  <Webhook size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  After saving this platform, connect a source to receive a unique <code>POST /api/webhooks/...</code> URL
                  that accepts posts from Zapier, Make, n8n, IFTTT, Telegram bots, Discord bots, or any automation tool.
                </div>
              )}

              {builder.driver !== 'webhook' && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'flex-end',
                    gap: 10,
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="field-group" style={{ flex: 1, minWidth: 160 }}>
                    <label className="field-label" style={{ fontSize: 12 }}>
                      Test Handle Value
                    </label>
                    <input
                      type="text"
                      className="field-input field-mono"
                      value={builder.sampleHandle}
                      onChange={(e) => setBuilder((b) => ({ ...b, sampleHandle: e.target.value }))}
                      placeholder="username"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={handleTestCustomPlatform}
                    disabled={testing || !builder.endpointTemplate}
                  >
                    <FlaskConical size={14} />
                    {testing ? 'Testing Live…' : 'Test Live Connection'}
                  </button>
                </div>
              )}

              {testResult && (
                <div className="alert-box success">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 6 }}>
                    <CheckCircle2 size={15} /> Live fetch succeeded! Parsed {testResult.count} posts.
                  </div>
                  {(testResult.sample || []).map((p, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: 12.5,
                        padding: '6px 0',
                        borderTop: '1px solid rgba(0,0,0,0.08)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <strong>{p.author?.name}</strong>: {p.title || p.content?.slice(0, 110)}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn" onClick={() => setTab('directory')}>
                  Cancel
                </button>
                <button id="btn-save-custom-platform" type="submit" className="btn btn-primary" disabled={submitting}>
                  <Sparkles size={15} />
                  {submitting ? 'Saving Platform…' : 'Save & Plug In Platform'}
                </button>
              </div>
            </form>
          ) : (
            /* ─── TAB 3: Manage Connected Sources ─── */
            <div className="form-stack">
              {accounts.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>No accounts plugged in yet.</p>
              ) : (
                accounts.map((acc) => {
                  const c = connectors.find((x) => x.id === acc.platformId);
                  const isWebhook = c?.driver === 'webhook';
                  return (
                    <div key={acc.id} className="mute-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="connector-badge" style={{ background: c?.color || '#52525b', height: 22, fontSize: 10 }}>
                            {c?.shortCode || acc.platformId}
                          </span>
                          <strong>{acc.displayName}</strong>
                          <span className="post-handle">{acc.handle}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4 }}>
                          {isWebhook ? (
                            <code>POST {window.location.origin}/api/webhooks/{acc.id}</code>
                          ) : acc.lastError ? (
                            <span style={{ color: 'var(--danger)' }}>Last sync issue: {acc.lastError}</span>
                          ) : (
                            `Last synced ${acc.lastSyncedAt ? new Date(acc.lastSyncedAt).toLocaleTimeString() : 'never'}`
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {isWebhook && (
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '5px 9px', fontSize: 12 }}
                            onClick={() => handleSendSampleWebhook(acc.id)}
                          >
                            <Send size={13} /> Test Push
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          style={{ padding: '5px 9px', fontSize: 12 }}
                          onClick={async () => {
                            await api.deleteAccount(acc.id);
                            await onChanged();
                            onToast(`Disconnected ${acc.displayName}`);
                          }}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
