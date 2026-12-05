import React, { useState } from 'react';
import { Plus, ShieldOff, Trash2 } from 'lucide-react';

export function MutesView({ mutes, onAddMute, onDeleteMute }) {
  const [type, setType] = useState('keyword');
  const [value, setValue] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!value.trim()) return;
    await onAddMute({ type, value: value.trim() });
    setValue('');
  }

  return (
    <div className="feed-stream">
      <div className="post-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <ShieldOff size={18} style={{ color: 'var(--accent)' }} />
          <h2 className="post-title" style={{ margin: 0 }}>
            Global Cross-Platform Mute Rules
          </h2>
        </div>
        <p className="rail-copy">
          Mute a keyword, spoiler, hashtag, or handle once — Gather hides matching posts across{' '}
          <strong>every</strong> connected social network simultaneously.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="filter-select"
            value={type}
            onChange={(e) => setType(e.target.value)}
            aria-label="Mute rule type"
          >
            <option value="keyword">Keyword / Hashtag</option>
            <option value="account">Account / Handle</option>
          </select>
          <input
            id="mute-value-input"
            type="text"
            className="field-input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder={type === 'keyword' ? 'e.g. spoilers, crypto giveaway' : 'e.g. @noisyaccount'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button id="btn-add-mute" type="submit" className="btn btn-primary">
            <Plus size={15} /> Add Rule
          </button>
        </form>
      </div>

      {mutes.length === 0 ? (
        <div className="empty-state">
          <h3>No active mutes</h3>
          <p>Add keywords or accounts above to filter noise across every platform in one place.</p>
        </div>
      ) : (
        <div className="mute-list">
          {mutes.map((rule) => (
            <div key={rule.id} className="mute-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mode-badge sandbox">{rule.type}</span>
                <span style={{ fontWeight: 600 }}>{rule.value}</span>
              </div>
              <button
                type="button"
                className="btn btn-danger-ghost"
                style={{ padding: '5px 9px', fontSize: 12.5 }}
                onClick={() => onDeleteMute(rule.id)}
              >
                <Trash2 size={14} /> Unmute
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
