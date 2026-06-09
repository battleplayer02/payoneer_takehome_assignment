import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { reportingApi } from '../api/client';
import PageHeader from '../components/PageHeader';

interface Metric { value: number; currency?: string; change_pct?: number }
interface Dashboard {
  period: { month: string; year: number };
  metrics: {
    total_expenses: Metric;
    pending_approvals: Metric;
    approved_this_month: Metric & { total_amount: number };
    rejected_this_month: Metric & { total_amount: number };
    payroll_cost: Metric;
    invoice_outstanding: Metric & { total_amount: number };
  };
  top_categories: Array<{ category: string; amount: number }>;
  generated_at: string;
}

export default function Reporting() {
  const { tenantId } = useAuth();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    reportingApi.getDashboard()
      .then(r => setDashboard(r.data as Dashboard))
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [tenantId]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await reportingApi.exportReport();
      alert(`Report export queued: ${res.data.report_id}\n${res.data.rows} rows`);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const MetricCard = ({ label, value, sub, change }: { label: string; value: string | number; sub?: string; change?: number }) => (
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '16px 20px' }}>
      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 8 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-text)' }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>{sub}</div>}
      {change !== undefined && (
        <div style={{ fontSize: 11, marginTop: 4, color: change >= 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>
          {change >= 0 ? '↑' : '↓'} {Math.abs(change)}% vs last month
        </div>
      )}
    </div>
  );

  return (
    <div style={{ padding: 32 }}>
      <PageHeader
        title="Reporting"
        subtitle="Financial metrics and analytics dashboard"
        action={
          <button
            onClick={handleExport}
            disabled={exporting}
            style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: 'var(--color-primary)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
          >
            {exporting ? 'Exporting…' : '↓ Export Report'}
          </button>
        }
      />

      {error && (
        <div style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
          {error.includes('403') ? 'Access denied — reporting:dashboard:view permission required' : error}
        </div>
      )}

      {loading && <div style={{ color: 'var(--color-text-muted)', fontSize: 14 }}>Loading dashboard…</div>}

      {dashboard && (
        <>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 16 }}>
            {dashboard.period.month} {dashboard.period.year} · Generated {new Date(dashboard.generated_at).toLocaleTimeString()}
          </div>

          {/* Metric cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 24 }}>
            <MetricCard label="Total Expenses" value={`₹${dashboard.metrics.total_expenses.value.toLocaleString()}`} change={dashboard.metrics.total_expenses.change_pct} />
            <MetricCard label="Pending Approvals" value={dashboard.metrics.pending_approvals.value} change={dashboard.metrics.pending_approvals.change_pct} />
            <MetricCard label="Approved This Month" value={dashboard.metrics.approved_this_month.value} sub={`₹${dashboard.metrics.approved_this_month.total_amount.toLocaleString()} total`} />
            <MetricCard label="Payroll Cost" value={`₹${dashboard.metrics.payroll_cost.value.toLocaleString()}`} change={dashboard.metrics.payroll_cost.change_pct} />
            <MetricCard label="Invoices Outstanding" value={dashboard.metrics.invoice_outstanding.value} sub={`₹${dashboard.metrics.invoice_outstanding.total_amount.toLocaleString()} total`} />
            <MetricCard label="Rejected This Month" value={dashboard.metrics.rejected_this_month.value} sub={`₹${dashboard.metrics.rejected_this_month.total_amount.toLocaleString()} total`} />
          </div>

          {/* Top categories */}
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: 20 }}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 16 }}>Top Expense Categories</div>
            {dashboard.top_categories.map((cat, i) => {
              const maxAmt = Math.max(...dashboard.top_categories.map(c => c.amount));
              const pct = (cat.amount / maxAmt) * 100;
              return (
                <div key={cat.category} style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
                    <span>{cat.category}</span>
                    <span style={{ color: 'var(--color-text-muted)' }}>₹{cat.amount.toLocaleString()}</span>
                  </div>
                  <div style={{ height: 6, background: 'var(--color-border)', borderRadius: 3 }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: ['#6366f1', '#22c55e', '#f59e0b'][i % 3], borderRadius: 3 }} />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
