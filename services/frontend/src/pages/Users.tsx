import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { permissionsApi, User, Role } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';
import Modal, { FormField, inputStyle, btnPrimary, btnSecondary } from '../components/Modal';

export default function Users() {
  const { tenantId } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [userRoleIds, setUserRoleIds] = useState<string[]>([]);

  const [createForm, setCreateForm] = useState({ email: '', name: '', password: '', org_unit: '' });
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [u, r] = await Promise.all([
        permissionsApi.listUsers(tenantId),
        permissionsApi.listRoles(tenantId),
      ]);
      setUsers(u.data);
      setRoles(r.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tenantId]);

  const openUserRoles = async (u: User) => {
    setSelectedUser(u);
    if (!tenantId) return;
    try {
      const res = await permissionsApi.getUserRoles(u.id, tenantId);
      setUserRoleIds(res.data.map(r => r.role_id));
    } catch {
      setUserRoleIds([]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    setCreateError(''); setCreating(true);
    try {
      await permissionsApi.createUser({ ...createForm, tenant_id: tenantId });
      setShowCreate(false);
      setCreateForm({ email: '', name: '', password: '', org_unit: '' });
      await load();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  const toggleRole = async (roleId: string) => {
    if (!selectedUser || !tenantId) return;
    try {
      if (userRoleIds.includes(roleId)) {
        await permissionsApi.revokeRole(selectedUser.id, roleId, tenantId);
        setUserRoleIds(ids => ids.filter(id => id !== roleId));
      } else {
        await permissionsApi.assignRole(selectedUser.id, roleId, tenantId);
        setUserRoleIds(ids => [...ids, roleId]);
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update role');
    }
  };

  const filtered = users.filter(u =>
    u.email.toLowerCase().includes(search.toLowerCase()) ||
    u.name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Users"
        subtitle={`${users.length} users in this tenant`}
        action={
          <button
            onClick={() => setShowCreate(true)}
            style={{ ...btnPrimary }}
          >
            + Add User
          </button>
        }
      />

      {/* Search */}
      <input
        placeholder="Search by email or name…"
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{ ...inputStyle, maxWidth: 320, marginBottom: 16 }}
      />

      {loading ? (
        <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</p>
      ) : error ? (
        <p style={{ color: 'var(--color-danger)', fontSize: 13 }}>{error}</p>
      ) : (
        <div style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface-2)' }}>
                {['Name', 'Email', 'Org Unit', 'Created', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>
                    No users found.
                  </td>
                </tr>
              ) : filtered.map(u => (
                <tr key={u.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                  <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>
                    {u.name || '—'}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                    {u.email}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    {u.org_unit ? (
                      <Badge variant="primary">{u.org_unit}</Badge>
                    ) : (
                      <span style={{ color: 'var(--color-text-subtle)', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>
                    {new Date(u.created_at).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <button
                      onClick={() => openUserRoles(u)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: 5,
                        border: '1px solid var(--color-border)',
                        background: 'transparent',
                        color: 'var(--color-text-muted)',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Manage Roles
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create user modal */}
      {showCreate && (
        <Modal title="Create User" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            {createError && (
              <div style={{ background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '8px 12px', marginBottom: 14, fontSize: 13, color: 'var(--color-danger)' }}>
                {createError}
              </div>
            )}
            <FormField label="Full Name" required>
              <input style={inputStyle} required value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))} placeholder="Jane Doe" />
            </FormField>
            <FormField label="Email" required>
              <input style={inputStyle} type="email" required value={createForm.email} onChange={e => setCreateForm(f => ({ ...f, email: e.target.value }))} placeholder="jane@company.com" />
            </FormField>
            <FormField label="Password" required>
              <input style={inputStyle} type="password" required value={createForm.password} onChange={e => setCreateForm(f => ({ ...f, password: e.target.value }))} placeholder="min 8 characters" />
            </FormField>
            <FormField label="Org Unit">
              <input style={inputStyle} value={createForm.org_unit} onChange={e => setCreateForm(f => ({ ...f, org_unit: e.target.value }))} placeholder="e.g. engineering" />
            </FormField>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="button" style={btnSecondary} onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" style={{ ...btnPrimary, opacity: creating ? 0.7 : 1 }} disabled={creating}>
                {creating ? 'Creating…' : 'Create User'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Role assignment modal */}
      {selectedUser && (
        <Modal title={`Roles — ${selectedUser.email}`} onClose={() => setSelectedUser(null)}>
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 16 }}>
            Toggle roles to assign or revoke them.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {roles.map(role => {
              const assigned = userRoleIds.includes(role.id);
              return (
                <div
                  key={role.id}
                  onClick={() => toggleRole(role.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: 7,
                    border: `1px solid ${assigned ? 'var(--color-primary)' : 'var(--color-border)'}`,
                    background: assigned ? 'var(--color-primary-light)' : 'var(--color-surface-2)',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{role.name}</div>
                    {role.description && (
                      <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginTop: 2 }}>{role.description}</div>
                    )}
                  </div>
                  <div style={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    border: `2px solid ${assigned ? 'var(--color-primary)' : 'var(--color-border)'}`,
                    background: assigned ? 'var(--color-primary)' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 10,
                    color: '#fff',
                  }}>
                    {assigned ? '✓' : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}
