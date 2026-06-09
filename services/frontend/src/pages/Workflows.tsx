import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { workflowApi } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';

interface WorkflowTask {
  id: string;
  title: string;
  type: string;
  status: string;
  assignee_id: string | null;
  created_at: string;
  due_date: string;
  priority: string;
}

export default function Workflows() {
  const { tenantId } = useAuth();
  const [tasks, setTasks] = useState<WorkflowTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [approving, setApproving] = useState<string | null>(null);

  const load = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await workflowApi.listTasks(filter || undefined);
      setTasks(res.data as unknown as WorkflowTask[]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tenantId, filter]);

  const handleApprove = async (taskId: string) => {
    setApproving(taskId);
    try {
      await workflowApi.approveTask(taskId);
      await load();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Approval failed');
    } finally {
      setApproving(null);
    }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, 'success' | 'warning' | 'danger' | 'primary'> = {
      approved: 'success', pending: 'warning', rejected: 'danger', in_progress: 'primary',
    };
    return <Badge variant={map[status] || 'primary'}>{status.replace('_', ' ')}</Badge>;
  };

  const priorityBadge = (priority: string) => {
    const map: Record<string, 'success' | 'warning' | 'danger' | 'primary'> = {
      low: 'success', medium: 'warning', high: 'danger',
    };
    return <Badge variant={map[priority] || 'primary'}>{priority}</Badge>;
  };

  return (
    <div style={{ padding: 32 }}>
      <PageHeader title="Workflows" subtitle="Task management and approval workflows" />

      {error && (
        <div style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
          {error.includes('403') ? 'Access denied — workflow:task:read permission required' : error}
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {['', 'pending', 'in_progress', 'approved'].map(s => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            style={{
              padding: '6px 14px', borderRadius: 20, border: '1px solid var(--color-border)', fontSize: 12, cursor: 'pointer',
              background: filter === s ? 'var(--color-primary)' : 'var(--color-surface)',
              color: filter === s ? '#fff' : 'var(--color-text-muted)',
              fontWeight: filter === s ? 600 : 400,
            }}
          >
            {s || 'All'} {!s && !loading && `(${tasks.length})`}
          </button>
        ))}
      </div>

      {/* Tasks table */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-2)' }}>
              {['Title', 'Type', 'Priority', 'Status', 'Due Date', 'Actions'].map(h => (
                <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</td></tr>
            ) : tasks.length === 0 ? (
              <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>No tasks found.</td></tr>
            ) : tasks.map(t => (
              <tr key={t.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 500 }}>{t.title}</td>
                <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{t.type}</td>
                <td style={{ padding: '12px 16px' }}>{priorityBadge(t.priority)}</td>
                <td style={{ padding: '12px 16px' }}>{statusBadge(t.status)}</td>
                <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{t.due_date}</td>
                <td style={{ padding: '12px 16px' }}>
                  {t.status === 'pending' && (
                    <button
                      onClick={() => handleApprove(t.id)}
                      disabled={approving === t.id}
                      style={{ padding: '5px 12px', borderRadius: 6, border: 'none', background: approving === t.id ? 'var(--color-border)' : 'var(--color-success)', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                    >
                      {approving === t.id ? '…' : 'Approve'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
