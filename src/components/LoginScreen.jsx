import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { api } from '../api/client.js';

export function LoginScreen({ usernameHint, onSuccess }) {
  const [username, setUsername] = useState(usernameHint || 'owner');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login({ username, password });
      onSuccess(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'var(--bg-canvas)',
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="post-card form-stack"
        style={{ width: '100%', maxWidth: 400, padding: '28px 26px' }}
      >
        <div style={{ textAlign: 'center', marginBottom: 4 }}>
          <div className="brand-mark" style={{ justifyContent: 'center', marginBottom: 6 }}>
            <span className="brand-logo-dot" />
            <span className="brand-title">Gather</span>
          </div>
          <p className="modal-subtitle">Sign in to unlock your unified social feed</p>
        </div>

        {error && <div className="alert-box error">{error}</div>}

        <div className="field-group">
          <label className="field-label" htmlFor="login-username">
            Username
          </label>
          <input
            id="login-username"
            type="text"
            required
            className="field-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            required
            autoFocus
            className="field-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <button id="btn-login-submit" type="submit" className="btn btn-primary" disabled={submitting}>
          <Lock size={15} /> {submitting ? 'Unlocking…' : 'Unlock Gather'}
        </button>
      </form>
    </div>
  );
}
