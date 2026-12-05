import React, { useRef, useState } from 'react';
import { ImagePlus, Link2, Send, Trash2, X } from 'lucide-react';
import { api } from '../api/client.js';

export function ComposerModal({ accounts, connectorsMap, onClose, onPublished, onToast }) {
  const [text, setText] = useState('');
  const [selectedIds, setSelectedIds] = useState(accounts.slice(0, 2).map((a) => a.id));
  const [attachments, setAttachments] = useState([]);
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const selectedAccounts = accounts.filter((a) => selectedIds.includes(a.id));
  const strictestLimit = selectedAccounts.reduce((min, acc) => {
    const c = connectorsMap.get(acc.platformId);
    return Math.min(min, c?.charLimit || 1000);
  }, 1000);

  const remaining = strictestLimit - text.length;

  function toggleAccount(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleFilePick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (attachments.length >= 4) {
      setError('Up to 4 images can be attached per post.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read selected image.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await api.uploadImage({ dataUrl, filename: file.name });
      setAttachments((prev) => [
        ...prev,
        { type: 'image', url: uploaded.url, mimeType: uploaded.mimeType, alt: '' },
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleAddImageUrl() {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (attachments.length >= 4) {
      setError('Up to 4 images can be attached per post.');
      return;
    }
    setAttachments((prev) => [...prev, { type: 'image', url: trimmed, alt: '' }]);
    setImageUrlInput('');
    setUrlInputOpen(false);
  }

  function updateAlt(idx, alt) {
    setAttachments((prev) => prev.map((a, i) => (i === idx ? { ...a, alt } : a)));
  }

  function removeAttachment(idx) {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(saveAsDraft = false) {
    if (!text.trim() && attachments.length === 0) return;
    if (!saveAsDraft && selectedIds.length === 0) {
      setError('Select at least one connected account to post to.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.composePost({
        text,
        accountIds: selectedIds,
        media: attachments,
        saveAsDraft,
      });
      if (saveAsDraft) {
        onToast('Saved to drafts.');
      } else {
        const livePublished = (res.results || []).filter((r) => r.status === 'published').length;
        const localPreview = (res.results || []).filter((r) => r.status === 'posted_local').length;
        const needsAuth = (res.results || []).filter((r) => r.status === 'needs_auth');
        if (livePublished > 0) {
          onToast(`Published live to ${livePublished} platform(s)!`);
        } else if (localPreview > 0) {
          onToast(`Posted to ${localPreview} stream(s) in your unified feed.`);
        } else if (needsAuth.length > 0) {
          onToast(needsAuth[0].message || 'Add write credentials to publish directly.');
        }
      }
      await onPublished();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="composer-title">
      <div className="modal-panel narrow">
        <div className="modal-header">
          <div>
            <h2 id="composer-title" className="modal-title">
              Compose Once
            </h2>
            <p className="modal-subtitle">
              Write once, attach photos, and cross-post across your plugged-in accounts.
            </p>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body form-stack">
          {error && <div className="alert-box error">{error}</div>}

          <div className="field-group">
            <span className="field-label">Target Connected Accounts</span>
            <div className="chip-check-grid">
              {accounts.map((acc) => {
                const c = connectorsMap.get(acc.platformId);
                const selected = selectedIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    className={`chip-check ${selected ? 'selected' : ''}`}
                    onClick={() => toggleAccount(acc.id)}
                  >
                    <span className="source-dot" style={{ background: c?.color || '#71717a' }} />
                    <span>{acc.displayName}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                      ({c?.shortCode || acc.platformId})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="compose-textarea">
              Post Content
            </label>
            <textarea
              id="compose-textarea"
              className="field-textarea"
              rows={5}
              placeholder="Share an update across your plugged-in platforms…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: 'none' }}
                  onChange={handleFilePick}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  disabled={uploading || attachments.length >= 4}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus size={14} /> {uploading ? 'Uploading…' : 'Upload Photo'}
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  disabled={attachments.length >= 4}
                  onClick={() => setUrlInputOpen((o) => !o)}
                >
                  <Link2 size={14} /> Image URL
                </button>
              </div>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  fontSize: 12,
                  color: remaining < 0 ? 'var(--danger)' : 'var(--text-secondary)',
                }}
              >
                {remaining} left
              </span>
            </div>
          </div>

          {urlInputOpen && (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="url"
                className="field-input"
                placeholder="https://example.com/photo.jpg"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={handleAddImageUrl}>
                Attach
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              {attachments.map((att, idx) => (
                <div
                  key={idx}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                    overflow: 'hidden',
                    background: 'var(--bg-canvas)',
                  }}
                >
                  <div style={{ position: 'relative' }}>
                    <img
                      src={att.url}
                      alt={att.alt || 'Attachment preview'}
                      style={{ width: '100%', height: 110, objectFit: 'cover' }}
                    />
                    <button
                      type="button"
                      className="btn btn-icon"
                      style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        width: 26,
                        height: 26,
                        background: 'rgba(15,17,21,0.75)',
                        color: '#fff',
                        border: 'none',
                      }}
                      onClick={() => removeAttachment(idx)}
                      aria-label="Remove attachment"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <input
                    type="text"
                    className="field-input"
                    style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', borderRadius: 0, fontSize: 12, padding: '6px 8px' }}
                    placeholder="Optional alt text…"
                    value={att.alt}
                    onChange={(e) => updateAlt(idx, e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn"
            onClick={() => handleSubmit(true)}
            disabled={submitting || (!text.trim() && attachments.length === 0)}
          >
            Save Draft
          </button>
          <button
            id="btn-publish-post"
            type="button"
            className="btn btn-primary"
            disabled={submitting || (!text.trim() && attachments.length === 0) || remaining < 0}
            onClick={() => handleSubmit(false)}
          >
            <Send size={14} />
            {submitting ? 'Posting…' : `Post to ${selectedIds.length} Source${selectedIds.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
