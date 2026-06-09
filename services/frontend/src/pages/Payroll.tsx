import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { payrollApi } from '../api/client';
import PageHeader from '../components/PageHeader';
import Badge from '../components/Badge';

interface SalaryRecord {
  id: string;
  employee_id: string;
  name: string;
  org_unit: string;
  base_salary: number | string;
  currency: string;
  band: string;
  last_updated: string;
}

interface PayrollRun {
  run_id: string;
  period: string;
  status: string;
  records_processed: number;
  initiated_at: string;
}

export default function Payroll() {
  const { tenantId } = useAuth();
  const [salaries, setSalaries] = useState<SalaryRecord[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [runPeriod, setRunPeriod] = useState('');
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    setLoading(true);
    Promise.allSettled([
      payrollApi.listSalaries().then(r => setSalaries(r.data as unknown as SalaryRecord[])),
      payrollApi.listRuns().then(r => setRuns(r.data as unknown as PayrollRun[])),
    ])
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [tenantId]);

  const handleRun = async () => {
    if (!runPeriod) return;
    setRunning(true);
    try {
      const res = await payrollApi.runPayroll(runPeriod);
      setRunResult(`Payroll run queued: ${res.data.run_id} for period ${res.data.period}`);
      setRunPeriod('');
    } catch (e: unknown) {
      setRunResult(e instanceof Error ? e.message : 'Run failed');
    } finally {
      setRunning(false);
    }
  };

  const badge = (status: string) => {
    const map: Record<string, 'success' | 'warning' | 'danger' | 'primary'> = {
      completed: 'success', queued: 'warning', failed: 'danger', running: 'primary',
    };
    return <Badge variant={map[status] || 'primary'}>{status}</Badge>;
  };

  return (
    <div style={{ padding: 32 }}>
      <PageHeader title="Payroll" subtitle="Manage salary data and run payroll cycles" />

      {error && (
        <div style={{ color: 'var(--color-danger)', background: 'var(--color-danger-light)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 6, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
          {error.includes('403') ? 'Access denied — payroll:salary:read permission required' : error}
        </div>
      )}

      {/* Run Payroll */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: 20, marginBottom: 24 }}>
        <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 12, color: 'var(--color-text)' }}>Run Payroll Cycle</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <input
            type="month"
            value={runPeriod}
            onChange={e => setRunPeriod(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--color-border)', background: 'var(--color-surface-2)', color: 'var(--color-text)', fontSize: 13 }}
          />
          <button
            onClick={handleRun}
            disabled={running || !runPeriod}
            style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: running ? 'var(--color-border)' : 'var(--color-primary)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: running ? 'not-allowed' : 'pointer' }}
          >
            {running ? 'Running…' : 'Run Payroll'}
          </button>
        </div>
        {runResult && <div style={{ marginTop: 10, fontSize: 12, color: 'var(--color-success)' }}>{runResult}</div>}
      </div>

      {/* Salary Table */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, marginBottom: 24 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 600, fontSize: 14 }}>
          Salary Records {!loading && `(${salaries.length})`}
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-2)' }}>
              {['Name', 'Org Unit', 'Band', 'Base Salary', 'Currency', 'Last Updated'].map(h => (
                <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>Loading…</td></tr>
            ) : salaries.length === 0 ? (
              <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>No salary records accessible.</td></tr>
            ) : salaries.map(s => (
              <tr key={s.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                <td style={{ padding: '10px 16px', fontSize: 13 }}>{s.name}</td>
                <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{s.org_unit}</td>
                <td style={{ padding: '10px 16px', fontSize: 12 }}><Badge variant="primary">{s.band}</Badge></td>
                <td style={{ padding: '10px 16px', fontSize: 13, fontFamily: 'monospace' }}>
                  {s.base_salary === '***' ? <span style={{ color: 'var(--color-text-muted)' }}>••••••</span> : `₹${Number(s.base_salary).toLocaleString()}`}
                </td>
                <td style={{ padding: '10px 16px', fontSize: 12 }}>{s.currency}</td>
                <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{s.last_updated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Payroll Runs */}
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border)', fontWeight: 600, fontSize: 14 }}>Recent Payroll Runs</div>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-2)' }}>
              {['Run ID', 'Period', 'Status', 'Records', 'Initiated At'].map(h => (
                <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.length === 0 ? (
              <tr><td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>No payroll runs yet.</td></tr>
            ) : runs.map(r => (
              <tr key={r.run_id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                <td style={{ padding: '10px 16px', fontSize: 11, fontFamily: 'monospace', color: 'var(--color-text-muted)' }}>{r.run_id.slice(0, 8)}…</td>
                <td style={{ padding: '10px 16px', fontSize: 13 }}>{r.period}</td>
                <td style={{ padding: '10px 16px' }}>{badge(r.status)}</td>
                <td style={{ padding: '10px 16px', fontSize: 13 }}>{r.records_processed}</td>
                <td style={{ padding: '10px 16px', fontSize: 12, color: 'var(--color-text-muted)' }}>{new Date(r.initiated_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
