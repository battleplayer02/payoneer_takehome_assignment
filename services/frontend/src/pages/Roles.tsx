import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { permissionsApi, Role, Permission } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';
import Modal, { FormField, inputStyle, btnPrimary, btnSecondary } from '../components/Modal';

export default function Roles() {
  const { tenantId } = useAuth();
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [rolePermIds, setRolePermIds] = useState<string[]>([]);
  const [createForm, setCreateForm] = useState({ name: '', description: '', parent_role_id: '' });
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [r, p] = await Promise.all([
        permissionsApi.listRoles(tenantId),
        permissionsApi.listPermissions(tenantId),
      ]);
      setRoles(r.data);
      setPermissions(p.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tenantId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    setCreateError(''); setCreating(true);
    try {
      await permissionsApi.createRole({
        name: createForm.name,
        description: createForm.description || undefined,
        tenant_id: tenantId,
        parent_role_id: createForm.parent_role_id || undefined,
      });
      setShowCreate(false);
      setCreateForm({ name: '', description: '', parent_role_id: '' });
      await load();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create role');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this role?')) return;
    try {
      await permissionsApi.deleteRole(id);
      await load();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  const openPermissions = async (role: Role) => {
    setSelectedRole(role);
    // We can't directly list role permissions from the API surface we have,
    // so we show all permissions and let admin assign
    setRolePermIds([]);
  };

  const assignPerm = async (permId: string) => {
    if (!selectedRole || !tenantId) return;
    try {
      await permissionsApi.assignPermission(selectedRole.id, permId, tenantId);
      setRolePermIds(ids => [...ids, permId]);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to assign permission');
    }
  };

  // Group permissions by service
  const permsByService = permissions.reduce<Record<string, Permission[]>>((acc, p) => {
    (acc[p.service] ??= []).push(p);
    return acc;
  }, {});

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Roles & Permissions"
        subtitle={`${roles.length} roles defined`}
        action={
          <button onClick={() => setShowCreate(true)} style={btnPrimary}>
            + New Role
          </button>
        }
      />

      {loading ? (
        <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</p>
      ) : error ? (
        <p style={{ color: 'var(--color-danger)', fontSize: 13 }}>{error}</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {roles.map(role => {
            const parentName = roles.find(r => r.id === role.parent_role_id)?.name;
            return (
              <div
                key={role.id}
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: 18,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{role.name}</div>
                    {role.description && (
                      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 3 }}>{role.description}</div>
                    )}
                  </div>
                  <button
                    onClick={() => handleDelete(role.id)}
                    style={{ background: 'none', border: 'none', color: 'var(--color-danger)', fontSize: 14, cursor: 'pointer', padding: '0 4px' }}
                  >×</button>
                </div>

                {parentName && (
                  <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 10 }}>
                    Inherits from: <Badge variant="default">{parentName}</Badge>
                  </div>
                )}

                <div style={{ fontSize: 11, color: 'var(--color-text-subtle)', fontFamily: 'monospace', marginBottom: 12 }}>
                  {role.id.slice(0, 12)}…
                </div>

                <button
                  onClick={() => openPermissions(role)}
                  style={{ ...btnSecondary, fontSize: 12, padding: '5px 12px', width: '100%' }}
                >
                  Manage Permissions
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Create role modal */}
      {showCreate && (
        <Modal title="Create Role" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            {createError && (
              <div style={{ background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '8px 12px', marginBottom: 14, fontSize: 13, color: 'var(--color-danger)' }}>
                {createError}
              </div>
            )}
            <FormField label="Role Name" required>
              <input style={inputStyle} required value={createForm.name} onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. finance-reviewer" />
            </FormField>
            <FormField label="Description">
              <input style={inputStyle} value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))} placeholder="What this role can do" />
            </FormField>
            <FormField label="Inherits From (optional)">
              <select
                style={{ ...inputStyle }}
                value={createForm.parent_role_id}
                onChange={e => setCreateForm(f => ({ ...f, parent_role_id: e.target.value }))}
              >
                <option value="">— None —</option>
                {roles.map(r => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </FormField>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="button" style={btnSecondary} onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" style={{ ...btnPrimary, opacity: creating ? 0.7 : 1 }} disabled={creating}>
                {creating ? 'Creating…' : 'Create Role'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Permission assignment modal */}
      {selectedRole && (
        <Modal title={`Permissions — ${selectedRole.name}`} onClose={() => setSelectedRole(null)} width={560}>
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 16 }}>
            Click a permission to assign it to this role.
          </p>
          {Object.entries(permsByService).map(([service, perms]) => (
            <div key={service} style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                {service}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {perms.map(p => {
                  const assigned = rolePermIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      onClick={() => !assigned && assignPerm(p.id)}
                      title={p.description}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 5,
                        border: `1px solid ${assigned ? 'var(--color-primary)' : 'var(--color-border)'}`,
                        background: assigned ? 'var(--color-primary-light)' : 'var(--color-surface-2)',
                        color: assigned ? 'var(--color-primary)' : 'var(--color-text-muted)',
                        fontSize: 11,
                        fontFamily: 'monospace',
                        cursor: assigned ? 'default' : 'pointer',
                      }}
                    >
                      {assigned ? '✓ ' : ''}{p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {permissions.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>No permissions found.</p>
          )}
        </Modal>
      )}
    </div>
  );
}
