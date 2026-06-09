import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requirePermission, requestId } from '../../../shared/auth-sdk';

const app = express();
const PORT = process.env.PORT || 3004;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestId);

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'payroll-service' }));

// Stub salary data per tenant
const STUB_SALARIES = [
  { id: uuidv4(), employee_id: 'usr-001', name: 'Alice Smith', org_unit: 'engineering', base_salary: 120000, currency: 'INR', band: 'L4', last_updated: '2026-01-01' },
  { id: uuidv4(), employee_id: 'usr-002', name: 'Bob Manager', org_unit: 'finance',    base_salary: 150000, currency: 'INR', band: 'L5', last_updated: '2026-01-01' },
  { id: uuidv4(), employee_id: 'usr-003', name: 'Carol Dev',   org_unit: 'engineering', base_salary: 110000, currency: 'INR', band: 'L3', last_updated: '2026-02-01' },
];

// GET /v1/payroll/salaries — payroll-manager only, restricted to own org_unit
app.get('/v1/payroll/salaries',
  authenticate,
  requirePermission('payroll:salary:read'),
  (req, res) => {
    const requesterOrgUnit = req.user!.org_unit;
    // ABAC: payroll-manager sees only their org_unit; tenant-admin sees all
    const isAdmin = req.user!.roles.includes('tenant-admin');
    const salaries = isAdmin
      ? STUB_SALARIES
      : STUB_SALARIES.filter(s => !requesterOrgUnit || s.org_unit === requesterOrgUnit);

    return res.json({
      success: true,
      data: salaries.map(s => ({
        ...s,
        // Mask salary for non-admins unless exact org_unit match
        base_salary: isAdmin ? s.base_salary : '***',
      })),
      meta: { total: salaries.length, org_unit_filter: requesterOrgUnit || null },
    });
  }
);

// GET /v1/payroll/salaries/:id — single salary record
app.get('/v1/payroll/salaries/:id',
  authenticate,
  requirePermission('payroll:salary:read'),
  (req, res) => {
    const record = STUB_SALARIES.find(s => s.id === req.params.id);
    if (!record) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    return res.json({ success: true, data: record });
  }
);

// POST /v1/payroll/run — execute payroll run (payroll-manager only)
app.post('/v1/payroll/run',
  authenticate,
  requirePermission('payroll:run:execute'),
  (req, res) => {
    const { period, org_unit } = req.body;
    if (!period) return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'period required (e.g. 2026-06)' } });

    const runId = uuidv4();
    return res.status(201).json({
      success: true,
      data: {
        run_id: runId,
        period,
        org_unit: org_unit || req.user!.org_unit || 'all',
        initiated_by: req.user!.sub,
        tenant_id: req.tenant_id,
        status: 'queued',
        estimated_completion: new Date(Date.now() + 60_000).toISOString(),
        records_to_process: STUB_SALARIES.length,
      },
    });
  }
);

// GET /v1/payroll/runs — list past payroll runs
app.get('/v1/payroll/runs',
  authenticate,
  requirePermission('payroll:run:execute'),
  (_req, res) => {
    return res.json({
      success: true,
      data: [
        { run_id: uuidv4(), period: '2026-05', status: 'completed', records_processed: 3, initiated_at: '2026-05-31T10:00:00Z' },
        { run_id: uuidv4(), period: '2026-04', status: 'completed', records_processed: 3, initiated_at: '2026-04-30T10:00:00Z' },
      ],
    });
  }
);

app.listen(PORT, () => console.log(`Payroll Service running on port ${PORT}`));
export default app;
