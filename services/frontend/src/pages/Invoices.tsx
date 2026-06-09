import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { invoiceApi } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';

interface Invoice {
  id: string;
  invoice_no: string;
  vendor: string;
  amount: number;
  currency: string;
  status: string;
  due_date: string;
  paid_date: string | null;
  category: string;
}

export default function Invoices() {
  const { tenantId } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [meta, setMeta] = useState<{ total: number; pending_count: number; overdue_count: number; total_amount: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [exporting, setExporting] = useState(false);

  const load = async (status?: string) => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const res = await invoiceApi.listInvoices(status);
      setInvoices(res.data as unknown as Invoice[]);
      setMeta(res.meta);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(filter || undefined); }, [tenantId, filter]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await invoiceApi.exportInvoices();
      alert(`Export ready: ${res.data.records} records\n${res.data.download_url}`);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, 'success' | 'warning' | 'danger' | 'primary'> = {
      paid: 'success', pending: 'warning', overdue: 'danger', cancelled: 'primary',
    };
    return <Badge variant={map[status] || 'primary'}>{status}</Badge>;
  };

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Invoices"
        subtitle="Track vendor invoices and payments"
        action={
          <button
            onClick={handleExport}
            disabled={exporting}
            style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: 'var(--color-primary)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
          >
            {exporting ? 'Exporting…' : '↓ Export CSV'}
          </button>
        }
      />

      {error && (
        <div style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
          {error.includes('403') ? 'Access denied — invoice:payment:read permission required' : error}
        </div>
      )}

      {/* Summary cards */}
      {meta && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {[
            { label: 'Total', value: meta.total },
            { label: 'Total Amount', value: `₹${meta.total_amount.toLocaleString()}` },
            { label: 'Pending', value: meta.pending_count },
            { label: 'Overdue', value: meta.overdue_count },
          ].map(({ label, value }) => (
            <div key={label} style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '14px 18px' }}>
              <div style={{ fontSize: 11, color: 'var(--color-text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)' }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {['', 'pending', 'paid', 'overdue'].map(s => (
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
            {s || 'All'}
          </button>
        ))}
      </div>

      {/* Invoice table */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-2)' }}>
              {['Invoice #', 'Vendor', 'Category', 'Amount', 'Status', 'Due Date', 'Paid Date'].map(h => (
                <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</td></tr>
            ) : invoices.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>No invoices found.</td></tr>
            ) : invoices.map(inv => (
              <tr key={inv.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                <td style={{ padding: '10px 16px', fontSize: 12, fontFamily: 'monospace' }}>{inv.invoice_no}</td>
                <td style={{ padding: '10px 16px', fontSize: 13 }}>{inv.vendor}</td>
                <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{inv.category}</td>
                <td style={{ padding: '10px 16px', fontSize: 13, fontWeight: 600 }}>₹{inv.amount.toLocaleString()}</td>
                <td style={{ padding: '10px 16px' }}>{statusBadge(inv.status)}</td>
                <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{inv.due_date}</td>
                <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{inv.paid_date || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
