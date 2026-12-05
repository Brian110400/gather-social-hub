import React from 'react';
import {
  CheckCheck,
  Menu,
  Moon,
  PenSquare,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';

export function FeedHeader({
  heading,
  searchQuery,
  onSearchChange,
  mediaFilter,
  onMediaFilterChange,
  sortBy,
  onSortChange,
  activePlatform,
  onPlatformChange,
  connectedPlatforms,
  syncing,
  onSyncAll,
  onMarkAllRead,
  onOpenComposer,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  showFeedControls = true,
}) {
  return (
    <header className="feed-header">
      <div className="feed-header-top">
        <div className="feed-title-group">
          <button
            type="button"
            className="btn btn-icon mobile-menu-btn"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
          >
            <Menu size={18} />
          </button>
          <h1 className="page-heading">{heading}</h1>
        </div>

        <div className="header-actions">
          {showFeedControls && (
            <>
              <button
                id="btn-sync-all"
                type="button"
                className="btn"
                onClick={onSyncAll}
                disabled={syncing}
                title="Fetch latest posts from all connected platforms"
              >
                <RefreshCw size={15} className={syncing ? 'spin' : ''} />
                <span>{syncing ? 'Syncing…' : 'Sync'}</span>
              </button>

              <button
                id="btn-mark-all-read"
                type="button"
                className="btn btn-icon"
                onClick={onMarkAllRead}
                title="Mark all as read"
                aria-label="Mark all as read"
              >
                <CheckCheck size={16} />
              </button>
            </>
          )}

          <button
            id="btn-compose"
            type="button"
            className="btn btn-primary"
            onClick={onOpenComposer}
          >
            <PenSquare size={15} />
            <span>Compose</span>
          </button>

          <button
            id="btn-theme-toggle"
            type="button"
            className="btn btn-icon"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>

      {showFeedControls && (
        <>
          <div className="feed-controls-row">
            <div className="search-box">
              <Search size={15} />
              <input
                id="feed-search-input"
                type="search"
                className="search-input"
                placeholder="Search posts, people, handles, or #tags across every platform…"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
              />
            </div>

            <select
              id="filter-media-select"
              className="filter-select"
              value={mediaFilter}
              onChange={(e) => onMediaFilterChange(e.target.value)}
              aria-label="Filter by media type"
            >
              <option value="all">All formats</option>
              <option value="images">Photos</option>
              <option value="videos">Videos</option>
              <option value="links">Articles & Links</option>
            </select>

            <select
              id="filter-sort-select"
              className="filter-select"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value)}
              aria-label="Sort posts"
            >
              <option value="newest">Chronological (Newest)</option>
              <option value="engaged">Most Discussed</option>
            </select>
          </div>

          {connectedPlatforms.length > 0 && (
            <div className="platform-pills" role="tablist" aria-label="Filter by platform">
              <button
                type="button"
                role="tab"
                aria-selected={activePlatform === 'all'}
                className={`pill-btn ${activePlatform === 'all' ? 'active' : ''}`}
                onClick={() => onPlatformChange('all')}
              >
                All Platforms
              </button>
              {connectedPlatforms.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={activePlatform === p.id}
                  className={`pill-btn ${activePlatform === p.id ? 'active' : ''}`}
                  onClick={() => onPlatformChange(p.id)}
                >
                  <span
                    className="source-dot"
                    style={{ background: activePlatform === p.id ? 'currentColor' : p.color }}
                  />
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </header>
  );
}
