import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();
  const [tab, setTab] = useState<'login' | 'setup'>('login');

  const [loginForm, setLoginForm] = useState({ email: '', password: '', tenantSlug: 'demo-corp' });
  const [setupForm, setSetupForm] = useState({ name: '', slug: '', adminEmail: '', adminPassword: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) {
    navigate('/dashboard');
    return null;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const { access_token, refresh_token } = await authApi.login(loginForm.email, loginForm.password, loginForm.tenantSlug);
      login(access_token, refresh_token);
      navigate('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setSuccess(''); setLoading(true);
    try {
      await authApi.createTenant(setupForm.name, setupForm.slug, setupForm.adminEmail, setupForm.adminPassword);
      setSuccess('Tenant created! You can now log in with your admin credentials.');
      setTab('login');
      setLoginForm({ email: setupForm.adminEmail, password: '', tenantSlug: setupForm.slug });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--color-bg)',
      padding: 20,
    }}>
      <div style={{ width: '100%', maxWidth: 400 }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 56,
            height: 56,
            borderRadius: 16,
            background: 'var(--color-primary)',
            fontSize: 26,
            marginBottom: 12,
          }}>🛡️</div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)' }}>Access Control System</h1>
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 4 }}>
            Multi-tenant enterprise authorization platform
          </p>
        </div>

        {/* Card */}
        <div style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          boxShadow: 'var(--shadow)',
        }}>
          {/* Tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border)' }}>
            {(['login', 'setup'] as const).map(t => (
              <button
                key={t}
                onClick={() => { setTab(t); setError(''); setSuccess(''); }}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  border: 'none',
                  background: tab === t ? 'var(--color-surface)' : 'var(--color-surface-2)',
                  color: tab === t ? 'var(--color-primary)' : 'var(--color-text-muted)',
                  fontWeight: tab === t ? 600 : 400,
                  fontSize: 13,
                  borderBottom: tab === t ? '2px solid var(--color-primary)' : '2px solid transparent',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                  textTransform: 'capitalize',
                }}
              >
                {t === 'login' ? 'Sign In' : 'New Tenant Setup'}
              </button>
            ))}
          </div>

          <div style={{ padding: 24 }}>
            {success && (
              <div style={{
                background: 'var(--color-success-light)',
                border: '1px solid rgba(34,197,94,0.3)',
                borderRadius: 6,
                padding: '10px 14px',
                marginBottom: 16,
                fontSize: 13,
                color: 'var(--color-success)',
              }}>{success}</div>
            )}
            {error && (
              <div style={{
                background: 'var(--color-danger-light)',
                border: '1px solid rgba(239,68,68,0.3)',
                borderRadius: 6,
                padding: '10px 14px',
                marginBottom: 16,
                fontSize: 13,
                color: 'var(--color-danger)',
              }}>{error}</div>
            )}

            {tab === 'login' ? (
              <form onSubmit={handleLogin}>
                <Field label="Tenant Slug">
                  <input
                    required
                    value={loginForm.tenantSlug}
                    onChange={e => setLoginForm(f => ({ ...f, tenantSlug: e.target.value }))}
                    placeholder="demo-corp"
                    style={inputSt}
                  />
                </Field>
                <Field label="Email">
                  <input
                    type="email"
                    required
                    value={loginForm.email}
                    onChange={e => setLoginForm(f => ({ ...f, email: e.target.value }))}
                    placeholder="admin@company.com"
                    style={inputSt}
                  />
                </Field>
                <Field label="Password">
                  <input
                    type="password"
                    required
                    value={loginForm.password}
                    onChange={e => setLoginForm(f => ({ ...f, password: e.target.value }))}
                    placeholder="••••••••"
                    style={inputSt}
                  />
                </Field>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 6,
                    border: 'none',
                    background: loading ? 'var(--color-border)' : 'var(--color-primary)',
                    color: '#fff',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    marginTop: 4,
                  }}
                >
                  {loading ? 'Signing in…' : 'Sign In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSetup}>
                <Field label="Company Name">
                  <input
                    required
                    value={setupForm.name}
                    onChange={e => setSetupForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="Acme Corp"
                    style={inputSt}
                  />
                </Field>
                <Field label="Tenant Slug">
                  <input
                    required
                    value={setupForm.slug}
                    onChange={e => setSetupForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/\s+/g, '-') }))}
                    placeholder="acme-corp"
                    style={inputSt}
                  />
                </Field>
                <Field label="Admin Email">
                  <input
                    type="email"
                    required
                    value={setupForm.adminEmail}
                    onChange={e => setSetupForm(f => ({ ...f, adminEmail: e.target.value }))}
                    placeholder="admin@acme.com"
                    style={inputSt}
                  />
                </Field>
                <Field label="Admin Password">
                  <input
                    type="password"
                    required
                    value={setupForm.adminPassword}
                    onChange={e => setSetupForm(f => ({ ...f, adminPassword: e.target.value }))}
                    placeholder="min 8 characters"
                    style={inputSt}
                  />
                </Field>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: 6,
                    border: 'none',
                    background: loading ? 'var(--color-border)' : 'var(--color-primary)',
                    color: '#fff',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    marginTop: 4,
                  }}
                >
                  {loading ? 'Creating…' : 'Create Tenant'}
                </button>
              </form>
            )}
          </div>
        </div>

        <p style={{ textAlign: 'center', marginTop: 16, fontSize: 12, color: 'var(--color-text-subtle)' }}>
          JWT · RS256 · OPA/ABAC · Multi-tenant · Audit chained
        </p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </label>
      {children}
    </div>
  );
}

const inputSt: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 6,
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface-2)',
  color: 'var(--color-text)',
  fontSize: 13,
  outline: 'none',
};
