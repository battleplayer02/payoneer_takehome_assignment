import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, requirePermission, requestId } from '../../../shared/auth-sdk';

const app = express();
const PORT = process.env.PORT || 3009;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestId);

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'notification-service' }));

// In-memory notification store (stub)
const NOTIFICATIONS: Record<string, Array<{
  id: string; type: string; title: string; body: string;
  recipient_id: string; read: boolean; created_at: string;
}>> = {};

function getNotifications(tenantId: string, userId: string) {
  const key = `${tenantId}:${userId}`;
  if (!NOTIFICATIONS[key]) {
    NOTIFICATIONS[key] = [
      { id: uuidv4(), type: 'expense_approved', title: 'Expense Approved', body: 'Your expense report for Travel (₹12,000) has been approved.', recipient_id: userId, read: false, created_at: new Date(Date.now() - 3600_000).toISOString() },
      { id: uuidv4(), type: 'role_assigned',    title: 'Role Assigned',    body: 'You have been assigned the finance-analyst role.',              recipient_id: userId, read: true,  created_at: new Date(Date.now() - 86400_000).toISOString() },
    ];
  }
  return NOTIFICATIONS[key];
}

// GET /v1/notifications — get current user's notifications
app.get('/v1/notifications',
  authenticate,
  requirePermission('user:profile:read'),
  (req, res) => {
    const { unread_only } = req.query;
    let notifs = getNotifications(req.tenant_id!, req.user!.sub);
    if (unread_only === 'true') notifs = notifs.filter(n => !n.read);
    return res.json({
      success: true,
      data: notifs,
      meta: { total: notifs.length, unread: notifs.filter(n => !n.read).length },
    });
  }
);

// POST /v1/notifications/:id/read — mark notification as read
app.post('/v1/notifications/:id/read',
  authenticate,
  requirePermission('user:profile:update'),
  (req, res) => {
    const notifs = getNotifications(req.tenant_id!, req.user!.sub);
    const notif = notifs.find(n => n.id === req.params.id);
    if (!notif) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND' } });
    notif.read = true;
    return res.json({ success: true, data: notif });
  }
);

// POST /v1/notifications/send — send notification (internal, authenticate only)
// Called by other services (expense-service, workflow-service, etc.)
app.post('/v1/notifications/send',
  authenticate,
  (req, res) => {
    const { recipient_id, type, title, body, tenant_id } = req.body;
    if (!recipient_id || !type || !title || !body) {
      return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'recipient_id, type, title, body required' } });
    }
    const tenantId = tenant_id || req.tenant_id!;
    const key = `${tenantId}:${recipient_id}`;
    if (!NOTIFICATIONS[key]) NOTIFICATIONS[key] = [];
    const notif = { id: uuidv4(), type, title, body, recipient_id, read: false, created_at: new Date().toISOString() };
    NOTIFICATIONS[key].unshift(notif);
    return res.status(201).json({ success: true, data: notif });
  }
);

app.listen(PORT, () => console.log(`Notification Service running on port ${PORT}`));
export default app;
