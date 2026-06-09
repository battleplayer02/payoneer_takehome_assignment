import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: string;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Administration',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: '⬡' },
      { to: '/users', label: 'Users', icon: '👤' },
      { to: '/roles', label: 'Roles & Permissions', icon: '🔑' },
      { to: '/audit', label: 'Audit Log', icon: '📋' },
    ],
  },
  {
    group: 'Services',
    items: [
      { to: '/expenses', label: 'Expenses', icon: '💳' },
      { to: '/payroll', label: 'Payroll', icon: '💰' },
      { to: '/reporting', label: 'Reporting', icon: '📊' },
      { to: '/workflows', label: 'Workflows', icon: '⚡' },
      { to: '/invoices', label: 'Invoices', icon: '🧾' },
      { to: '/notifications', label: 'Notifications', icon: '🔔' },
    ],
  },
];

// Keep flat list for backward compat
const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap(g => g.items);

export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside style={{
      width: 240,
      minWidth: 240,
      background: 'var(--color-surface)',
      borderRight: '1px solid var(--color-border)',
      display: 'flex',
      flexDirection: 'column',
      height: '100vh',
    }}>
      {/* Logo */}
      <div style={{
        padding: '20px 20px 16px',
        borderBottom: '1px solid var(--color-border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: 'var(--color-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 16,
          }}>🛡️</div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--color-text)' }}>AccessControl</div>
            <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Admin Portal</div>
          </div>
        </div>
      </div>

      {/* Tenant badge */}
      {user && (
        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--color-border)' }}>
          <div style={{
            background: 'var(--color-primary-light)',
            border: '1px solid var(--color-primary)',
            borderRadius: 6,
            padding: '6px 10px',
          }}>
            <div style={{ fontSize: 10, color: 'var(--color-primary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Tenant
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-text)', marginTop: 2, fontFamily: 'monospace' }}>
              {user.tenant_id.slice(0, 8)}…
            </div>
          </div>
        </div>
      )}

      {/* Nav */}
      <nav style={{ flex: 1, padding: '12px 8px', overflow: 'auto' }}>
        {NAV_GROUPS.map(({ group, items }) => (
          <div key={group} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--color-text-subtle, #555)', textTransform: 'uppercase', letterSpacing: '0.07em', padding: '4px 12px 6px' }}>
              {group}
            </div>
            {items.map(({ to, label, icon }) => (
              <NavLink
                key={to}
                to={to}
                style={({ isActive }) => ({
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 12px',
                  borderRadius: 6,
                  marginBottom: 2,
                  color: isActive ? 'var(--color-primary)' : 'var(--color-text-muted)',
                  background: isActive ? 'var(--color-primary-light)' : 'transparent',
                  fontWeight: isActive ? 600 : 400,
                  fontSize: 13,
                  transition: 'all 0.15s',
                  textDecoration: 'none',
                })}
              >
                <span style={{ fontSize: 14 }}>{icon}</span>
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {/* User info + logout */}
      <div style={{ borderTop: '1px solid var(--color-border)', padding: '12px 16px' }}>
        {user && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text)' }}>
              {user.email}
            </div>
            <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 2 }}>
              {user.roles?.join(', ') ?? 'No roles'}
            </div>
          </div>
        )}
        <button
          onClick={handleLogout}
          style={{
            width: '100%',
            padding: '7px 12px',
            borderRadius: 6,
            border: '1px solid var(--color-border)',
            background: 'transparent',
            color: 'var(--color-text-muted)',
            fontSize: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          ← Logout
        </button>
      </div>
    </aside>
  );
}
