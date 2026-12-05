import React from 'react';
import {
  Bookmark,
  Eye,
  EyeOff,
  FolderPlus,
  Inbox,
  Layers,
  Plus,
  RefreshCw,
  ShieldOff,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export function Sidebar({
  open,
  onClose,
  activeView,
  activeAccountId,
  activeCollectionId,
  onSelectView,
  onSelectAccount,
  onSelectCollection,
  accounts,
  connectorsMap,
  collections,
  counts,
  onOpenPluginModal,
  onOpenCollectionModal,
  onToggleAccount,
  onSyncAccount,
  onDeleteAccount,
  onDeleteCollection,
  syncingAccountId,
  onOpenSettings,
  canInstallPwa,
  onInstallPwa,
}) {
  return (
    <>
      <div
        className={`sidebar-backdrop ${open ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Feed navigation">
        <div>
          <div className="brand-header">
            <div>
              <div className="brand-mark">
                <span className="brand-logo-dot" />
                <span className="brand-title">Gather</span>
              </div>
              <p className="brand-tagline">All your feeds, one calm stream</p>
            </div>
            {open && (
              <button
                type="button"
                className="icon-btn-xs"
                onClick={onClose}
                aria-label="Close navigation"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        <button
          id="btn-plug-in-platform"
          type="button"
          className="sidebar-cta"
          onClick={() => {
            onClose();
            onOpenPluginModal('directory');
          }}
        >
          <Plus size={16} />
          Plug In Platform
        </button>

        {/* Primary Streams */}
        <nav className="sidebar-section" aria-label="Streams">
          <div className="sidebar-section-header">Streams</div>
          <button
            id="nav-all-feed"
            type="button"
            className={`nav-item ${activeView === 'all' && !activeAccountId && !activeCollectionId ? 'active' : ''}`}
            onClick={() => {
              onSelectView('all');
              onClose();
            }}
          >
            <span className="nav-item-left">
              <Layers size={16} />
              <span className="nav-item-label">Unified Feed</span>
            </span>
            <span className="nav-count">{counts.total}</span>
          </button>

          <button
            id="nav-unread"
            type="button"
            className={`nav-item ${activeView === 'unread' ? 'active' : ''}`}
            onClick={() => {
              onSelectView('unread');
              onClose();
            }}
          >
            <span className="nav-item-left">
              <Inbox size={16} />
              <span className="nav-item-label">Unread</span>
            </span>
            <span className="nav-count">{counts.unread}</span>
          </button>

          <button
            id="nav-saved"
            type="button"
            className={`nav-item ${activeView === 'saved' ? 'active' : ''}`}
            onClick={() => {
              onSelectView('saved');
              onClose();
            }}
          >
            <span className="nav-item-left">
              <Bookmark size={16} />
              <span className="nav-item-label">Saved</span>
            </span>
            <span className="nav-count">{counts.saved}</span>
          </button>

          <button
            id="nav-mutes"
            type="button"
            className={`nav-item ${activeView === 'mutes' ? 'active' : ''}`}
            onClick={() => {
              onSelectView('mutes');
              onClose();
            }}
          >
            <span className="nav-item-left">
              <ShieldOff size={16} />
              <span className="nav-item-label">Global Mutes</span>
            </span>
            <span className="nav-count">{counts.mutes}</span>
          </button>
        </nav>

        {/* Custom Collections */}
        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <span>Collections</span>
            <button
              id="btn-new-collection"
              type="button"
              className="icon-btn-xs"
              title="New Collection"
              onClick={onOpenCollectionModal}
            >
              <FolderPlus size={14} />
            </button>
          </div>
          {collections.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '2px 8px', margin: 0 }}>
              Group accounts into custom lists.
            </p>
          ) : (
            collections.map((col) => (
              <div key={col.id} className="account-row">
                <button
                  type="button"
                  className={`nav-item ${activeCollectionId === col.id ? 'active' : ''}`}
                  onClick={() => {
                    onSelectCollection(col.id);
                    onClose();
                  }}
                >
                  <span className="nav-item-left">
                    <span className="source-dot" style={{ background: col.color }} />
                    <span className="nav-item-label">{col.name}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn-xs"
                  title="Delete collection"
                  onClick={() => onDeleteCollection(col.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Connected Accounts */}
        <div className="sidebar-section" style={{ flex: 1 }}>
          <div className="sidebar-section-header">
            <span>Connected ({accounts.length})</span>
            <button
              type="button"
              className="icon-btn-xs"
              title="Build Custom Platform"
              onClick={() => {
                onClose();
                onOpenPluginModal('builder');
              }}
            >
              <Sparkles size={14} />
            </button>
          </div>

          {accounts.length === 0 ? (
            <p style={{ fontSize: 12.5, color: 'var(--text-tertiary)', padding: '4px 8px', margin: 0 }}>
              No platforms plugged in yet. Click “Plug In Platform” above.
            </p>
          ) : (
            accounts.map((acc) => {
              const connector = connectorsMap.get(acc.platformId);
              const color = connector?.color || '#71717a';
              const isSelected = activeAccountId === acc.id;
              const isSyncing = syncingAccountId === acc.id;
              return (
                <div key={acc.id} className="account-row">
                  <button
                    type="button"
                    className={`nav-item ${isSelected ? 'active' : ''}`}
                    style={{ opacity: acc.enabled ? 1 : 0.48 }}
                    onClick={() => {
                      onSelectAccount(acc.id);
                      onClose();
                    }}
                  >
                    <span className="nav-item-left">
                      <span className="source-dot" style={{ background: color }} />
                      <span style={{ minWidth: 0 }}>
                        <span className="nav-item-label" style={{ display: 'block', lineHeight: 1.25 }}>
                          {acc.displayName}
                        </span>
                        <span className="account-sub">
                          {connector?.shortCode || acc.platformId} · {acc.handle}
                        </span>
                      </span>
                    </span>
                    {acc.lastError && <span className="account-error-dot" title={acc.lastError} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn-xs"
                    title={acc.enabled ? 'Pause in feed' : 'Resume in feed'}
                    onClick={() => onToggleAccount(acc)}
                  >
                    {acc.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn-xs"
                    title="Sync source"
                    onClick={() => onSyncAccount(acc.id)}
                  >
                    <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn-xs"
                    title="Disconnect"
                    onClick={() => onDeleteAccount(acc.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {canInstallPwa && (
            <button
              id="btn-install-pwa"
              type="button"
              className="nav-item"
              onClick={onInstallPwa}
            >
              <span className="nav-item-left">
                <Sparkles size={15} style={{ color: 'var(--accent)' }} />
                <span className="nav-item-label">Install Gather App</span>
              </span>
            </button>
          )}
          <button
            id="btn-open-settings"
            type="button"
            className="nav-item"
            onClick={() => {
              onClose();
              onOpenSettings('sync');
            }}
          >
            <span className="nav-item-left">
              <Layers size={15} />
              <span className="nav-item-label">Settings, OAuth & Security</span>
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
