import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { auditApi, AuditEvent } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';
import { btnPrimary } from '../components/Modal';

export default function AuditLog() {
  const { tenantId } = useAuth();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; checked: number; message: string } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const LIMIT = 20;

  const load = async (p = 1) => {
    if (!tenantId) return;
    setLoading(true); setError('');
    try {
      const res = await auditApi.list(tenantId, p, LIMIT);
      setEvents(res.data);
      setTotal(res.meta.total);
      setPage(p);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load audit log');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(1); }, [tenantId]);

  const handleVerify = async () => {
    if (!tenantId) return;
    setVerifying(true); setVerifyResult(null);
    try {
      const res = await auditApi.verify(tenantId);
      setVerifyResult(res.data);
    } catch (err: unknown) {
      setVerifyResult({ valid: false, checked: 0, message: err instanceof Error ? err.message : 'Verification failed' });
    } finally {
      setVerifying(false);
    }
  };

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Audit Log"
        subtitle={`${total} total events — hash-chained tamper-evident log`}
        action={
          <button onClick={handleVerify} disabled={verifying} style={{ ...btnPrimary, background: verifying ? 'var(--color-border)' : undefined }}>
            {verifying ? 'Verifying…' : '🔍 Verify Chain'}
          </button>
        }
      />

      {/* Verify result banner */}
      {verifyResult && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 16px',
          borderRadius: 8,
          marginBottom: 20,
          border: `1px solid ${verifyResult.valid ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
          background: verifyResult.valid ? 'var(--color-success-light)' : 'var(--color-danger-light)',
          color: verifyResult.valid ? 'var(--color-success)' : 'var(--color-danger)',
          fontSize: 13,
          fontWeight: 500,
        }}>
          <span style={{ fontSize: 20 }}>{verifyResult.valid ? '✅' : '❌'}</span>
          <div>
            <strong>{verifyResult.valid ? 'Chain Intact' : 'Chain Tampered'}</strong>
            <span style={{ marginLeft: 8, fontWeight: 400 }}>{verifyResult.message}</span>
            <span style={{ marginLeft: 8, opacity: 0.8 }}>({verifyResult.checked} events checked)</span>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</p>
      ) : error ? (
        <p style={{ color: 'var(--color-danger)', fontSize: 13 }}>{error}</p>
      ) : (
        <>
          <div style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
            marginBottom: 16,
          }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface-2)' }}>
                  {['Time', 'Action', 'Resource', 'Decision', 'IP', 'Hash'].map(h => (
                    <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>
                      No audit events yet.
                    </td>
                  </tr>
                ) : events.map(ev => (
                  <React.Fragment key={ev.id}>
                    <tr
                      style={{ borderBottom: expandedId === ev.id ? 'none' : '1px solid var(--color-border)', cursor: 'pointer' }}
                      onClick={() => setExpandedId(expandedId === ev.id ? null : ev.id)}
                    >
                      <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                        {new Date(ev.created_at || ev.ts || '').toLocaleString()}
                      </td>
                      <td style={{ padding: '10px 16px', fontSize: 12, fontFamily: 'monospace', color: 'var(--color-text)' }}>
                        {ev.action}
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <Badge variant="default">{ev.resource_type}</Badge>
                        {ev.resource_id && (
                          <span style={{ fontSize: 10, color: 'var(--color-text-subtle)', marginLeft: 6, fontFamily: 'monospace' }}>
                            {ev.resource_id.slice(0, 8)}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <Badge variant={ev.decision === 'allow' ? 'success' : 'danger'}>
                          {ev.decision}
                        </Badge>
                      </td>
                      <td style={{ padding: '10px 16px', fontSize: 11, color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                        {ev.ip_addr ?? '—'}
                      </td>
                      <td style={{ padding: '10px 16px', fontSize: 10, color: 'var(--color-text-subtle)', fontFamily: 'monospace' }}>
                        {ev.hash ? ev.hash.slice(0, 12) + '…' : '—'}
                      </td>
                    </tr>
                    {expandedId === ev.id && (
                      <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td colSpan={6} style={{ padding: '0 16px 12px' }}>
                          <div style={{
                            background: 'var(--color-surface-2)',
                            borderRadius: 6,
                            padding: '10px 14px',
                            fontSize: 11,
                            fontFamily: 'monospace',
                            color: 'var(--color-text-muted)',
                            lineHeight: 1.7,
                          }}>
                            <div><strong>Event ID:</strong> {ev.id}</div>
                            <div><strong>Principal:</strong> {ev.principal_id}</div>
                            <div><strong>Request ID:</strong> {ev.request_id ?? '—'}</div>
                            <div><strong>Matched Policy:</strong> {ev.matched_policy ?? '—'}</div>
                            <div><strong>Full Hash:</strong> {ev.hash ?? '—'}</div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
              <button
                disabled={page === 1}
                onClick={() => load(page - 1)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 6,
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-surface-2)',
                  color: page === 1 ? 'var(--color-text-subtle)' : 'var(--color-text-muted)',
                  fontSize: 12,
                  cursor: page === 1 ? 'not-allowed' : 'pointer',
                }}
              >
                ← Prev
              </button>
              <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page === totalPages}
                onClick={() => load(page + 1)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 6,
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-surface-2)',
                  color: page === totalPages ? 'var(--color-text-subtle)' : 'var(--color-text-muted)',
                  fontSize: 12,
                  cursor: page === totalPages ? 'not-allowed' : 'pointer',
                }}
              >
                Next →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
