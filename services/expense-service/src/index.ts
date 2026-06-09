import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requirePermission, requestId } from '../../../shared/auth-sdk';
import { query, queryOne } from '../../../shared/database/client';

const app = express();
const PORT = process.env.PORT || 3003;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestId);

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'expense-service' }));

// ─── Expense Reports ──────────────────────────────────────────────────────────

// GET /v1/expenses or /expenses  — list expenses (tenant-scoped, read permission)
app.get(['/v1/expenses', '/expenses'],
  authenticate,
  requirePermission('expense:report:read'),
  async (req, res) => {
    const tenantId = req.tenant_id!;
    const userId = req.user!.sub;
    const { all } = req.query;

    // Non-managers see only their own expenses
    const isManager = req.user!.roles.some(r =>
      ['finance-manager', 'tenant-admin', 'auditor'].includes(r)
    );

    const expenses = isManager && all === 'true'
      ? await query(
          'SELECT * FROM expense_reports WHERE tenant_id = $1 ORDER BY created_at DESC',
          [tenantId]
        )
      : await query(
          'SELECT * FROM expense_reports WHERE tenant_id = $1 AND submitter_id = $2 ORDER BY created_at DESC',
          [tenantId, userId]
        );

    return res.json({ success: true, data: expenses });
  }
);

// POST /v1/expenses or /expenses  — submit expense report
app.post(['/v1/expenses', '/expenses'],
  authenticate,
  requirePermission('expense:report:create'),
  async (req, res) => {
    const { title, amount, currency = 'INR', category, description, receipt_url } = req.body;
    const tenantId = req.tenant_id!;
    const userId = req.user!.sub;

    if (!amount) {
      return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS' } });
    }

    const id = uuidv4();
    await query(
      `INSERT INTO expense_reports (id, tenant_id, submitter_id, title, amount, currency, category, description, receipt_url, status, submitter_org_unit)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10)`,
      [id, tenantId, userId, title, amount, currency, category, description, receipt_url, req.user!.org_unit]
    );

    return res.status(201).json({ success: true, data: { id, title, amount, status: 'pending' } });
  }
);

// GET /v1/expenses/:id or /expenses/:id  — get single expense
app.get(['/v1/expenses/:id', '/expenses/:id'],
  authenticate,
  requirePermission('expense:report:read'),
  async (req, res) => {
    const { id } = req.params;
    const tenantId = req.tenant_id!;

    const expense = await queryOne(
      'SELECT * FROM expense_reports WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );

    if (!expense) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    return res.json({ success: true, data: expense });
  }
);

// POST /v1/expenses/:id/approve  — approve expense
app.post(['/v1/expenses/:id/approve', '/expenses/:id/approve'],
  authenticate,
  requirePermission('expense:report:approve'),
  async (req, res) => {
    const { id } = req.params;
    const { comment } = req.body;
    const tenantId = req.tenant_id!;
    const approverId = req.user!.sub;

    const expense = await queryOne<{
      id: string; status: string; submitter_id: string; tenant_id: string;
    }>('SELECT * FROM expense_reports WHERE id = $1 AND tenant_id = $2', [id, tenantId]);

    if (!expense) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    if (expense.status !== 'pending') {
      return res.status(409).json({ success: false, error: { code: 'INVALID_STATE', message: `Expense is already ${expense.status}` } });
    }

    await query(
      `UPDATE expense_reports SET status = 'approved', approved_by = $1, approved_at = NOW(), approval_comment = $2 WHERE id = $3`,
      [approverId, comment, id]
    );

    return res.json({ success: true, data: { id, status: 'approved', approved_by: approverId } });
  }
);

// POST /v1/expenses/:id/reject
app.post(['/v1/expenses/:id/reject', '/expenses/:id/reject'],
  authenticate,
  requirePermission('expense:report:approve'),
  async (req, res) => {
    const { id } = req.params;
    const { reason } = req.body;
    const tenantId = req.tenant_id!;

    await query(
      `UPDATE expense_reports SET status = 'rejected', approved_by = $1, approved_at = NOW(), approval_comment = $2 WHERE id = $3 AND tenant_id = $4`,
      [req.user!.sub, reason, id, tenantId]
    );

    return res.json({ success: true, data: { id, status: 'rejected' } });
  }
);

app.listen(PORT, () => console.log(`Expense Service running on port ${PORT}`));
export default app;
