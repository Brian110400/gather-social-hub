import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';

const COLORS = ['#c9532b', '#0284c7', '#0f766e', '#d97706', '#db2777', '#4f46e5', '#15803d'];

export function CollectionsModal({ accounts, connectorsMap, onClose, onCreate }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0284c7');
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreate({ name: name.trim(), color, accountIds: selectedIds });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="collection-modal-title">
      <div className="modal-panel narrow">
        <div className="modal-header">
          <div>
            <h2 id="collection-modal-title" className="modal-title">
              New Collection
            </h2>
            <p className="modal-subtitle">
              Group accounts from different platforms into one focused stream.
            </p>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body form-stack">
            <div className="field-group">
              <label className="field-label" htmlFor="collection-name">
                Collection Name *
              </label>
              <input
                id="collection-name"
                type="text"
                required
                className="field-input"
                placeholder="e.g. Close Friends, Design Inspiration, Morning News"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field-group">
              <span className="field-label">Accent Dot Color</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: hex,
                      border: color === hex ? '2px solid var(--text-primary)' : '2px solid transparent',
                      cursor: 'pointer',
                    }}
                    aria-label={`Color ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">Include Connected Sources</span>
              <div className="chip-check-grid">
                {accounts.map((acc) => {
                  const c = connectorsMap.get(acc.platformId);
                  const active = selectedIds.includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      className={`chip-check ${active ? 'selected' : ''}`}
                      onClick={() =>
                        setSelectedIds((prev) =>
                          active ? prev.filter((x) => x !== acc.id) : [...prev, acc.id]
                        )
                      }
                    >
                      <span className="source-dot" style={{ background: c?.color || '#71717a' }} />
                      {acc.displayName}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>
              <FolderPlus size={14} /> {saving ? 'Creating…' : 'Create Collection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
