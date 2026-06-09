import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { permissionsApi, expensesApi, auditApi, User, Role, Expense, AuditEvent } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';

interface Stats {
  users: number;
  roles: number;
  pendingExpenses: number;
  auditEvents: number;
}

export default function Dashboard() {
  const { user, tenantId } = useAuth();
  const [stats, setStats] = useState<Stats>({ users: 0, roles: 0, pendingExpenses: 0, auditEvents: 0 });
  const [recentAudit, setRecentAudit] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenantId) return;
    (async () => {
      try {
        const [users, roles, expenses, audit] = await Promise.allSettled([
          permissionsApi.listUsers(tenantId),
          permissionsApi.listRoles(tenantId),
          expensesApi.list(tenantId),
          auditApi.list(tenantId, 1, 5),
        ]);

        const usersData = users.status === 'fulfilled' ? (users.value.data as User[]) : [];
        const rolesData = roles.status === 'fulfilled' ? (roles.value.data as Role[]) : [];
        const expensesData = expenses.status === 'fulfilled' ? (expenses.value.data as Expense[]) : [];
        const auditData = audit.status === 'fulfilled' ? audit.value : null;

        setStats({
          users: usersData.length,
          roles: rolesData.length,
          pendingExpenses: expensesData.filter(e => e.status === 'pending').length,
          auditEvents: auditData?.meta?.total ?? 0,
        });
        setRecentAudit(auditData?.data ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, [tenantId]);

  const statCards = [
    { label: 'Total Users', value: stats.users, icon: '👤', color: 'var(--color-primary)' },
    { label: 'Roles Defined', value: stats.roles, icon: '🔑', color: '#22c55e' },
    { label: 'Pending Expenses', value: stats.pendingExpenses, icon: '💳', color: '#f59e0b' },
    { label: 'Audit Events', value: stats.auditEvents, icon: '📋', color: '#a855f7' },
  ];

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back, ${user?.email ?? '—'}`}
      />

      {loading ? (
        <div style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Loading stats…</div>
      ) : (
        <>
          {/* Stat cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16, marginBottom: 32 }}>
            {statCards.map(({ label, value, icon, color }) => (
              <div
                key={label}
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '20px 24px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    background: `${color}22`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 18,
                  }}>{icon}</div>
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1 }}>
                  {value}
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 6 }}>
                  {label}
                </div>
              </div>
            ))}
          </div>

          {/* Tenant info + recent audit */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            {/* Tenant info */}
            <div style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
              padding: 20,
            }}>
              <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--color-text)' }}>
                Session Info
              </h2>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  {[
                    ['User ID', user?.sub?.slice(0, 12) + '…'],
                    ['Email', user?.email],
                    ['Tenant ID', user?.tenant_id?.slice(0, 16) + '…'],
                    ['Roles', user?.roles?.join(', ')],
                    ['Org Unit', user?.org_unit ?? '—'],
                  ].map(([k, v]) => (
                    <tr key={k} style={{ borderBottom: '1px solid var(--color-border)' }}>
                      <td style={{ padding: '8px 0', fontSize: 12, color: 'var(--color-text-muted)', width: '40%' }}>{k}</td>
                      <td style={{ padding: '8px 0', fontSize: 11, color: 'var(--color-text)', fontFamily: 'monospace' }}>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Recent audit */}
            <div style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
              padding: 20,
            }}>
              <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: 'var(--color-text)' }}>
                Recent Access Decisions
              </h2>
              {recentAudit.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>No audit events yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {recentAudit.map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 0',
                        borderBottom: '1px solid var(--color-border)',
                        fontSize: 12,
                      }}
                    >
                      <div>
                        <span style={{ color: 'var(--color-text)', fontFamily: 'monospace' }}>{ev.action}</span>
                        <span style={{ color: 'var(--color-text-muted)', marginLeft: 8 }}>
                          {new Date(ev.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <Badge variant={ev.decision === 'allow' ? 'success' : 'danger'}>
                        {ev.decision}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
