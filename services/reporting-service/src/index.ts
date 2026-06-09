import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requirePermission, requestId } from '../../../shared/auth-sdk';

const app = express();
const PORT = process.env.PORT || 3007;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestId);

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'reporting-service' }));

// GET /v1/reports/dashboard — summary metrics for finance-analyst and above
app.get('/v1/reports/dashboard',
  authenticate,
  requirePermission('reporting:dashboard:view'),
  (req, res) => {
    return res.json({
      success: true,
      data: {
        tenant_id: req.tenant_id,
        period: { month: 'June', year: 2026 },
        metrics: {
          total_expenses: { value: 284500, currency: 'INR', change_pct: +12.3 },
          pending_approvals: { value: 7, change_pct: -5.1 },
          approved_this_month: { value: 42, total_amount: 198000, currency: 'INR' },
          rejected_this_month: { value: 3, total_amount: 14500, currency: 'INR' },
          payroll_cost: { value: 1240000, currency: 'INR', change_pct: +2.1 },
          invoice_outstanding: { value: 5, total_amount: 380000, currency: 'INR' },
        },
        top_categories: [
          { category: 'Travel', amount: 98000 },
          { category: 'Software', amount: 72000 },
          { category: 'Training', amount: 45000 },
        ],
        generated_at: new Date().toISOString(),
        generated_by: req.user!.sub,
      },
    });
  }
);

// GET /v1/reports/export — export full report (finance-manager only)
app.get('/v1/reports/export',
  authenticate,
  requirePermission('reporting:report:export'),
  (req, res) => {
    const { format = 'json', from, to } = req.query;
    const reportId = uuidv4();

    // In production this would stream CSV/XLSX; here we return a stub download object
    return res.json({
      success: true,
      data: {
        report_id: reportId,
        format,
        from: from || '2026-01-01',
        to: to || new Date().toISOString().split('T')[0],
        tenant_id: req.tenant_id,
        rows: 127,
        download_url: `/v1/reports/download/${reportId}`,
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        generated_by: req.user!.sub,
      },
    });
  }
);

// GET /v1/reports/download/:id — stub download endpoint
app.get('/v1/reports/download/:id',
  authenticate,
  requirePermission('reporting:report:export'),
  (req, res) => {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="report-${req.params.id}.csv"`);
    res.send([
      'date,category,submitter,amount,status',
      '2026-06-01,Travel,alice@demo-corp.com,12000,approved',
      '2026-06-02,Software,bob@demo-corp.com,4500,approved',
      '2026-06-03,Training,alice@demo-corp.com,8000,pending',
    ].join('\n'));
  }
);

app.listen(PORT, () => console.log(`Reporting Service running on port ${PORT}`));
export default app;
