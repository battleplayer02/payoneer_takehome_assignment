import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { notificationApi } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  recipient_id: string;
  read: boolean;
  created_at: string;
}

export default function Notifications() {
  const { tenantId } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [meta, setMeta] = useState<{ total: number; unread: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await notificationApi.list(unreadOnly);
      setNotifications(res.data as unknown as Notification[]);
      setMeta(res.meta);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tenantId, unreadOnly]);

  const handleMarkRead = async (id: string) => {
    try {
      await notificationApi.markRead(id);
      setNotifications(ns => ns.map(n => n.id === id ? { ...n, read: true } : n));
      if (meta) setMeta({ ...meta, unread: Math.max(0, meta.unread - 1) });
    } catch {
      // silently fail
    }
  };

  const typeIcon: Record<string, string> = {
    expense_approved: '✅',
    expense_rejected: '❌',
    role_assigned: '🔑',
    workflow_approved: '⚡',
    default: '🔔',
  };

  return (
    <div style={{ padding: 32 }}>
      <PageHeader title="Notifications" subtitle="System alerts and activity notifications" />

      {error && (
        <div style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
          {error.includes('403') ? 'Access denied — user:profile:read permission required' : error}
        </div>
      )}

      {/* Header controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        {meta && (
          <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
            {meta.total} notifications · <span style={{ color: meta.unread > 0 ? 'var(--color-primary)' : 'var(--color-text-muted)' }}>{meta.unread} unread</span>
          </div>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--color-text-muted)', cursor: 'pointer' }}>
          <input type="checkbox" checked={unreadOnly} onChange={e => setUnreadOnly(e.target.checked)} />
          Unread only
        </label>
      </div>

      {/* Notification list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</div>
        ) : notifications.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>No notifications.</div>
        ) : notifications.map(n => (
          <div
            key={n.id}
            style={{
              background: n.read ? 'var(--color-surface)' : 'var(--color-primary-light, rgba(99,102,241,0.06))',
              border: `1px solid ${n.read ? 'var(--color-border)' : 'var(--color-primary)'}`,
              borderRadius: 8,
              padding: '14px 16px',
              display: 'flex',
              gap: 12,
              alignItems: 'flex-start',
            }}
          >
            <span style={{ fontSize: 20, flexShrink: 0 }}>{typeIcon[n.type] || typeIcon.default}</span>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 13, fontWeight: n.read ? 400 : 600, color: 'var(--color-text)' }}>{n.title}</span>
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>{new Date(n.created_at).toLocaleString()}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{n.body}</div>
              <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Badge variant={n.read ? 'primary' : 'success'}>{n.read ? 'read' : 'unread'}</Badge>
                {!n.read && (
                  <button
                    onClick={() => handleMarkRead(n.id)}
                    style={{ fontSize: 11, color: 'var(--color-primary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
