import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requirePermission, requestId } from '../../../shared/auth-sdk';

const app = express();
const PORT = process.env.PORT || 3010;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestId);

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'invoice-service' }));

// Stub invoice data
const STUB_INVOICES = [
  { id: uuidv4(), invoice_no: 'INV-2024-001', vendor: 'AWS Cloud Services',   amount: 142000, currency: 'INR', status: 'paid',    due_date: '2026-05-15', paid_date: '2026-05-10', category: 'Infrastructure' },
  { id: uuidv4(), invoice_no: 'INV-2024-002', vendor: 'Figma Inc',            amount: 18000,  currency: 'INR', status: 'pending', due_date: '2026-06-30', paid_date: null,          category: 'Software' },
  { id: uuidv4(), invoice_no: 'INV-2024-003', vendor: 'Contractor: Jane Doe', amount: 85000,  currency: 'INR', status: 'pending', due_date: '2026-06-25', paid_date: null,          category: 'Consulting' },
  { id: uuidv4(), invoice_no: 'INV-2024-004', vendor: 'Google Workspace',     amount: 24000,  currency: 'INR', status: 'paid',    due_date: '2026-04-30', paid_date: '2026-04-28', category: 'Software' },
  { id: uuidv4(), invoice_no: 'INV-2024-005', vendor: 'Office Supplies Co.',  amount: 8500,   currency: 'INR', status: 'overdue', due_date: '2026-05-31', paid_date: null,          category: 'Operations' },
];

// GET /v1/invoices — list invoices (invoice:payment:read)
app.get('/v1/invoices',
  authenticate,
  requirePermission('invoice:payment:read'),
  (req, res) => {
    const { status, category } = req.query;
    let invoices = [...STUB_INVOICES];
    if (status)   invoices = invoices.filter(i => i.status === status);
    if (category) invoices = invoices.filter(i => i.category === category);

    const summary = {
      total: invoices.length,
      total_amount: invoices.reduce((s, i) => s + i.amount, 0),
      pending_count: invoices.filter(i => i.status === 'pending').length,
      overdue_count: invoices.filter(i => i.status === 'overdue').length,
    };

    return res.json({ success: true, data: invoices, meta: summary });
  }
);

// GET /v1/invoices/:id — single invoice
app.get('/v1/invoices/:id',
  authenticate,
  requirePermission('invoice:payment:read'),
  (req, res) => {
    const invoice = STUB_INVOICES.find(i => i.id === req.params.id);
    if (!invoice) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    return res.json({ success: true, data: invoice });
  }
);

// GET /v1/invoices/export — export invoices as CSV (invoice:payment:export)
app.get('/v1/invoices/export',
  authenticate,
  requirePermission('invoice:payment:export'),
  (req, res) => {
    const { format = 'csv' } = req.query;
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="invoices-export.csv"');
      const header = 'invoice_no,vendor,amount,currency,status,due_date,paid_date,category';
      const rows = STUB_INVOICES.map(i =>
        `${i.invoice_no},${i.vendor},${i.amount},${i.currency},${i.status},${i.due_date},${i.paid_date || ''},${i.category}`
      );
      return res.send([header, ...rows].join('\n'));
    }
    // JSON export
    return res.json({
      success: true,
      data: {
        export_id: uuidv4(),
        tenant_id: req.tenant_id,
        format,
        records: STUB_INVOICES.length,
        download_url: `/v1/invoices/export?format=csv`,
        generated_by: req.user!.sub,
        generated_at: new Date().toISOString(),
      },
    });
  }
);

// POST /v1/invoices — create invoice (tenant-admin only via invoice:payment:export reuse)
app.post('/v1/invoices',
  authenticate,
  requirePermission('invoice:payment:export'),
  (req, res) => {
    const { vendor, amount, currency = 'INR', due_date, category } = req.body;
    if (!vendor || !amount || !due_date) {
      return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'vendor, amount, due_date required' } });
    }
    const invoice = {
      id: uuidv4(),
      invoice_no: `INV-${Date.now()}`,
      vendor, amount, currency,
      status: 'pending', due_date,
      paid_date: null,
      category: category || 'Other',
    };
    STUB_INVOICES.push(invoice);
    return res.status(201).json({ success: true, data: invoice });
  }
);

app.listen(PORT, () => console.log(`Invoice Service running on port ${PORT}`));
export default app;
