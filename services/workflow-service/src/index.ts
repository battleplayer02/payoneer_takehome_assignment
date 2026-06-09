import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requirePermission, requestId } from '../../../shared/auth-sdk';

const app = express();
const PORT = process.env.PORT || 3008;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestId);

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'workflow-service' }));

// In-memory stub tasks (keyed by tenant)
const STUB_TASKS: Record<string, Array<{
  id: string; title: string; type: string; status: string;
  assignee_id: string | null; created_at: string; due_date: string; priority: string;
}>> = {};

function getTasksForTenant(tenantId: string) {
  if (!STUB_TASKS[tenantId]) {
    STUB_TASKS[tenantId] = [
      { id: uuidv4(), title: 'Review Q2 expense reports', type: 'approval', status: 'pending', assignee_id: null, created_at: new Date().toISOString(), due_date: '2026-06-30', priority: 'high' },
      { id: uuidv4(), title: 'Approve contractor invoice #INV-2024', type: 'approval', status: 'pending', assignee_id: null, created_at: new Date().toISOString(), due_date: '2026-06-25', priority: 'medium' },
      { id: uuidv4(), title: 'Onboard new finance team member', type: 'task', status: 'in_progress', assignee_id: 'usr-002', created_at: new Date().toISOString(), due_date: '2026-07-01', priority: 'low' },
    ];
  }
  return STUB_TASKS[tenantId];
}

// GET /v1/workflows — list tasks (anyone with workflow:task:read)
app.get('/v1/workflows',
  authenticate,
  requirePermission('workflow:task:read'),
  (req, res) => {
    const { status, type } = req.query;
    let tasks = getTasksForTenant(req.tenant_id!);
    if (status) tasks = tasks.filter(t => t.status === status);
    if (type)   tasks = tasks.filter(t => t.type === type);
    return res.json({ success: true, data: tasks, meta: { total: tasks.length } });
  }
);

// GET /v1/workflows/:id — get single task
app.get('/v1/workflows/:id',
  authenticate,
  requirePermission('workflow:task:read'),
  (req, res) => {
    const task = getTasksForTenant(req.tenant_id!).find(t => t.id === req.params.id);
    if (!task) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    return res.json({ success: true, data: task });
  }
);

// POST /v1/workflows/:id/approve — approve a task (workflow:task:approve)
app.post('/v1/workflows/:id/approve',
  authenticate,
  requirePermission('workflow:task:approve'),
  (req, res) => {
    const tasks = getTasksForTenant(req.tenant_id!);
    const task = tasks.find(t => t.id === req.params.id);
    if (!task) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    if (task.status !== 'pending') {
      return res.status(409).json({ success: false, error: { code: 'INVALID_STATE', message: `Task is already ${task.status}` } });
    }
    task.status = 'approved';
    task.assignee_id = req.user!.sub;
    return res.json({ success: true, data: { ...task, approved_by: req.user!.sub, approved_at: new Date().toISOString() } });
  }
);

// POST /v1/workflows — create a new workflow task
app.post('/v1/workflows',
  authenticate,
  requirePermission('workflow:task:approve'),
  (req, res) => {
    const { title, type = 'task', due_date, priority = 'medium' } = req.body;
    if (!title) return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'title required' } });
    const task = {
      id: uuidv4(), title, type, status: 'pending',
      assignee_id: null, created_at: new Date().toISOString(),
      due_date: due_date || '2026-12-31', priority,
    };
    getTasksForTenant(req.tenant_id!).push(task);
    return res.status(201).json({ success: true, data: task });
  }
);

app.listen(PORT, () => console.log(`Workflow Service running on port ${PORT}`));
export default app;
