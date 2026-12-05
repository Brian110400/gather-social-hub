import React, { useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Heart,
  MessageCircle,
  Play,
  Repeat2,
  Send,
  VolumeX,
} from 'lucide-react';

function formatRelativeTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatCompact(n) {
  if (n === undefined || n === null) return '0';
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function getInitials(name = '?') {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function PostCard({
  post,
  onLike,
  onRepost,
  onReply,
  onToggleBookmark,
  onToggleRead,
  onMuteAuthor,
  onTagClick,
}) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const media = post.media || [];
  const replies = post.replies || [];

  async function handleReplySubmit(e) {
    e.preventDefault();
    if (!replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await onReply(post.id, replyText.trim());
      setReplyText('');
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <article className={`post-card ${post.isRead ? 'is-read' : ''}`}>
      {post.isRepost && post.repostedBy && (
        <div className="post-repost-banner">
          <Repeat2 size={13} />
          <span>Reposted by {post.repostedBy}</span>
        </div>
      )}

      <div className="post-header">
        <div className="post-author-block">
          {post.author?.avatarUrl ? (
            <img
              src={post.author.avatarUrl}
              alt={post.author.name}
              className="post-avatar"
              loading="lazy"
            />
          ) : (
            <div
              className="post-avatar"
              style={{ background: post.platformColor || '#52525b' }}
              aria-hidden="true"
            >
              {getInitials(post.author?.name || post.platformName)}
            </div>
          )}

          <div className="post-author-meta">
            <div className="post-author-line">
              <span className="post-author-name">{post.author?.name || 'Unknown'}</span>
              <span className="post-handle">{post.author?.handle}</span>
            </div>
            <div className="post-time-line">
              <time dateTime={post.publishedAt} title={new Date(post.publishedAt).toLocaleString()}>
                {formatRelativeTime(post.publishedAt)}
              </time>
              {post.mode && (
                <>
                  <span>·</span>
                  <span className={`mode-badge ${post.mode}`}>{post.mode}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <span className="platform-chip" title={post.platformName}>
          <span className="source-dot" style={{ background: post.platformColor || '#71717a' }} />
          {post.platformName}
        </span>
      </div>

      {post.title && <h2 className="post-title">{post.title}</h2>}
      {post.content && <p className="post-body">{post.content}</p>}

      {media.length > 0 && (
        <div className={`post-media-grid ${media.length > 1 ? 'multi' : ''}`}>
          {media.slice(0, 4).map((m, idx) => (
            <a
              key={idx}
              href={post.url || m.url}
              target="_blank"
              rel="noreferrer"
              className="post-media-item"
            >
              <img src={m.thumbUrl || m.url} alt={m.alt || post.title || 'Post media'} loading="lazy" />
              {m.type === 'video' && (
                <span className="video-badge-overlay">
                  <Play size={13} fill="currentColor" />
                  Watch on {post.platformName}
                </span>
              )}
            </a>
          ))}
        </div>
      )}

      {post.linkPreview && (
        <a
          href={post.linkPreview.url}
          target="_blank"
          rel="noreferrer"
          className="link-preview-card"
        >
          <div style={{ minWidth: 0 }}>
            <div className="link-preview-domain">{post.linkPreview.domain}</div>
            <div className="link-preview-title">{post.linkPreview.title}</div>
            {post.linkPreview.description && (
              <div className="link-preview-desc">{post.linkPreview.description}</div>
            )}
          </div>
          {post.linkPreview.imageUrl && (
            <img
              src={post.linkPreview.imageUrl}
              alt=""
              style={{ width: 84, height: 64, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }}
              loading="lazy"
            />
          )}
        </a>
      )}

      {post.tags && post.tags.length > 0 && (
        <div className="post-tags">
          {post.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              className="tag-chip"
              onClick={() => onTagClick(tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      <footer className="post-footer">
        <div className="post-actions" style={{ gap: 2 }}>
          <button
            type="button"
            className={`action-btn ${post.userLiked ? 'active' : ''}`}
            onClick={() => onLike(post.id)}
            title="Like post"
          >
            <Heart size={14} fill={post.userLiked ? 'currentColor' : 'none'} />
            <span>{formatCompact(post.metrics?.likes ?? 0)}</span>
          </button>

          <button
            type="button"
            className={`action-btn ${post.userReposted ? 'active' : ''}`}
            onClick={() => onRepost(post.id)}
            title="Repost / Boost"
          >
            <Repeat2 size={14} />
            <span>{formatCompact(post.metrics?.reposts ?? 0)}</span>
          </button>

          <button
            type="button"
            className={`action-btn ${replyOpen ? 'active' : ''}`}
            onClick={() => setReplyOpen((o) => !o)}
            title="Reply inline"
          >
            <MessageCircle size={14} />
            <span>{formatCompact(post.metrics?.replies ?? replies.length)}</span>
          </button>
        </div>

        <div className="post-actions">
          <button
            type="button"
            className={`action-btn ${post.bookmarked ? 'active' : ''}`}
            onClick={() => onToggleBookmark(post.id)}
            title={post.bookmarked ? 'Remove bookmark' : 'Save post'}
          >
            <Bookmark size={14} fill={post.bookmarked ? 'currentColor' : 'none'} />
            <span>{post.bookmarked ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            className={`action-btn ${post.isRead ? 'active' : ''}`}
            onClick={() => onToggleRead(post.id, !post.isRead)}
            title={post.isRead ? 'Mark unread' : 'Mark as read'}
          >
            <Check size={14} />
          </button>

          <button
            type="button"
            className="action-btn"
            onClick={() => onMuteAuthor(post.author?.handle || post.author?.name)}
            title={`Mute ${post.author?.handle || post.author?.name} across all platforms`}
          >
            <VolumeX size={14} />
          </button>

          {post.url && (
            <a
              href={post.url}
              target="_blank"
              rel="noreferrer"
              className="action-btn"
              title={`Open original on ${post.platformName}`}
            >
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      </footer>

      {(replyOpen || replies.length > 0) && (
        <div
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {replies.map((r) => (
            <div
              key={r.id}
              style={{
                padding: '8px 11px',
                borderRadius: 9,
                background: 'var(--bg-canvas)',
                fontSize: 13.2,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 2 }}>
                <strong style={{ color: 'var(--text-primary)' }}>{r.authorName}</strong>
                <span>
                  {r.syncedRemote ? 'Synced to platform · ' : ''}
                  {formatRelativeTime(r.createdAt)}
                </span>
              </div>
              <div>{r.text}</div>
            </div>
          ))}

          {replyOpen && (
            <form onSubmit={handleReplySubmit} style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="field-input"
                style={{ padding: '7px 11px', fontSize: 13.5 }}
                placeholder={`Reply to ${post.author?.handle || post.author?.name}…`}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                autoFocus
              />
              <button
                type="submit"
                className="btn btn-primary"
                style={{ padding: '7px 12px', fontSize: 13 }}
                disabled={sendingReply || !replyText.trim()}
              >
                <Send size={13} /> Reply
              </button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
