import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import { authorize } from './services/opa.service';
import { loadPoliciesForTenant, loadAllPolicies } from './services/policy-loader';

const app = express();
const PORT = process.env.PORT || 3005;

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'pdp-sidecar' }));

// POST /authorize  — main authorization endpoint called by services
app.post('/authorize', async (req, res) => {
  const { principal, action, resource, context } = req.body;
  const requestId = (req.headers['x-request-id'] as string) || uuidv4();

  if (!principal || !action || !resource) {
    return res.status(400).json({ allow: false, reason: 'Missing required fields: principal, action, resource' });
  }

  try {
    const decision = await authorize({ principal, action, resource, context }, requestId);
    return res.json(decision);
  } catch (err) {
    console.error('Authorization error:', err);
    return res.json({ allow: false, reason: 'Policy evaluation error — fail closed', decision_id: requestId });
  }
});

// POST /internal/reload-policy/:tenantId  — called by Permission Service on policy change
app.post('/internal/reload-policy/:tenantId', async (req, res) => {
  const { tenantId } = req.params;
  try {
    await loadPoliciesForTenant(tenantId);
    console.log(`Policy bundle reloaded for tenant: ${tenantId}`);
    return res.json({ success: true, tenant_id: tenantId });
  } catch (err) {
    console.error('Policy reload error:', err);
    return res.status(500).json({ success: false, error: 'Policy reload failed' });
  }
});

app.listen(PORT, async () => {
  console.log(`PDP Sidecar running on port ${PORT}`);
  // Load all tenant policy bundles on startup (retry with backoff)
  setTimeout(async () => {
    try {
      await loadAllPolicies();
    } catch {
      console.log('Policy pre-load skipped (DB not ready yet — will load on first request)');
    }
  }, 5000);
});

export default app;
