import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { expensesApi, Expense } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';
import Modal, { FormField, inputStyle, btnPrimary, btnSecondary } from '../components/Modal';

const CATEGORIES = ['travel', 'meals', 'software', 'hardware', 'office', 'training', 'other'];

function statusBadge(status: Expense['status']) {
  if (status === 'approved') return <Badge variant="success">Approved</Badge>;
  if (status === 'rejected') return <Badge variant="danger">Rejected</Badge>;
  return <Badge variant="warning">Pending</Badge>;
}

export default function Expenses() {
  const { tenantId } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | Expense['status']>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ amount: '', currency: 'USD', category: 'travel', description: '' });
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const load = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await expensesApi.list(tenantId);
      setExpenses(res.data);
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
      await expensesApi.create({
        amount: parseFloat(createForm.amount),
        currency: createForm.currency,
        category: createForm.category,
        description: createForm.description,
        tenant_id: tenantId,
      });
      setShowCreate(false);
      setCreateForm({ amount: '', currency: 'USD', category: 'travel', description: '' });
      await load();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to submit expense');
    } finally {
      setCreating(false);
    }
  };

  const handleApprove = async (id: string) => {
    if (!tenantId) return;
    setActionLoading(id);
    try {
      await expensesApi.approve(id, tenantId);
      await load();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to approve');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id: string) => {
    const reason = prompt('Rejection reason (optional):') ?? '';
    if (!tenantId) return;
    setActionLoading(id);
    try {
      await expensesApi.reject(id, tenantId, reason);
      await load();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to reject');
    } finally {
      setActionLoading(null);
    }
  };

  const filtered = filter === 'all' ? expenses : expenses.filter(e => e.status === filter);

  const totals = {
    all: expenses.length,
    pending: expenses.filter(e => e.status === 'pending').length,
    approved: expenses.filter(e => e.status === 'approved').length,
    rejected: expenses.filter(e => e.status === 'rejected').length,
  };

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Expenses"
        subtitle="Submit, review, and manage expense reports"
        action={
          <button onClick={() => setShowCreate(true)} style={btnPrimary}>
            + Submit Expense
          </button>
        }
      />

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {(['all', 'pending', 'approved', 'rejected'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            style={{
              padding: '6px 14px',
              borderRadius: 6,
              border: `1px solid ${filter === f ? 'var(--color-primary)' : 'var(--color-border)'}`,
              background: filter === f ? 'var(--color-primary-light)' : 'var(--color-surface-2)',
              color: filter === f ? 'var(--color-primary)' : 'var(--color-text-muted)',
              fontSize: 12,
              fontWeight: filter === f ? 600 : 400,
              cursor: 'pointer',
            }}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)} ({totals[f]})
          </button>
        ))}
      </div>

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
                {['Description', 'Category', 'Amount', 'Status', 'Date', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>
                    No expenses in this category.
                  </td>
                </tr>
              ) : filtered.map(exp => (
                <tr key={exp.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                  <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--color-text)', maxWidth: 200 }}>
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{exp.description}</div>
                    {exp.rejection_reason && (
                      <div style={{ fontSize: 11, color: 'var(--color-danger)', marginTop: 2 }}>
                        Reason: {exp.rejection_reason}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <Badge variant="default">{exp.category}</Badge>
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 600, color: 'var(--color-text)', fontFamily: 'monospace' }}>
                    {exp.currency} {Number(exp.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    {statusBadge(exp.status)}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>
                    {new Date(exp.created_at).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    {exp.status === 'pending' && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          onClick={() => handleApprove(exp.id)}
                          disabled={actionLoading === exp.id}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 5,
                            border: 'none',
                            background: 'var(--color-success-light)',
                            color: 'var(--color-success)',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {actionLoading === exp.id ? '…' : '✓ Approve'}
                        </button>
                        <button
                          onClick={() => handleReject(exp.id)}
                          disabled={actionLoading === exp.id}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 5,
                            border: 'none',
                            background: 'var(--color-danger-light)',
                            color: 'var(--color-danger)',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          ✗ Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Submit expense modal */}
      {showCreate && (
        <Modal title="Submit Expense" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            {createError && (
              <div style={{ background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '8px 12px', marginBottom: 14, fontSize: 13, color: 'var(--color-danger)' }}>
                {createError}
              </div>
            )}
            <FormField label="Description" required>
              <input style={inputStyle} required value={createForm.description} onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))} placeholder="What was this for?" />
            </FormField>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <FormField label="Amount" required>
                <input style={inputStyle} type="number" required min="0.01" step="0.01" value={createForm.amount} onChange={e => setCreateForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" />
              </FormField>
              <FormField label="Currency">
                <select style={inputStyle} value={createForm.currency} onChange={e => setCreateForm(f => ({ ...f, currency: e.target.value }))}>
                  {['USD', 'EUR', 'GBP', 'INR'].map(c => <option key={c}>{c}</option>)}
                </select>
              </FormField>
            </div>
            <FormField label="Category">
              <select style={inputStyle} value={createForm.category} onChange={e => setCreateForm(f => ({ ...f, category: e.target.value }))}>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </FormField>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="button" style={btnSecondary} onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" style={{ ...btnPrimary, opacity: creating ? 0.7 : 1 }} disabled={creating}>
                {creating ? 'Submitting…' : 'Submit Expense'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
