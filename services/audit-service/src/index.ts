import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../../../shared/database/client';

const app = express();
const PORT = process.env.PORT || 3006;

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'audit-service' }));

// ─── Internal: Receive audit events from services ────────────────────────────
app.post('/internal/events', async (req, res) => {
  const {
    tenant_id, principal_id, principal_type = 'user', action,
    resource_type, resource_id, decision, matched_policy,
    ip_addr, request_id, metadata
  } = req.body;

  if (!tenant_id || !principal_id || !action || !decision) {
    return res.status(400).json({ success: false, error: 'Missing required fields' });
  }

  try {
    // Get the last hash for chain continuity
    const last = await queryOne<{ hash: string }>(
      'SELECT hash FROM audit_events WHERE tenant_id = $1 ORDER BY ts DESC LIMIT 1',
      [tenant_id]
    );
    const prevHash = last?.hash || null;

    // Build the event record
    const id = uuidv4();
    const ts = new Date().toISOString();
    const eventData = { id, tenant_id, principal_id, action, resource_type, resource_id, decision, ts };

    // Hash-chain: SHA-256(prev_hash + event_data)
    const hashInput = `${prevHash || ''}${JSON.stringify(eventData)}`;
    const hash = crypto.createHash('sha256').update(hashInput).digest('hex');

    await query(
      `INSERT INTO audit_events
         (id, tenant_id, principal_id, principal_type, action, resource_type, resource_id,
          decision, matched_policy, ip_addr, request_id, metadata, ts, prev_hash, hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),$13,$14)`,
      [id, tenant_id, principal_id, principal_type, action, resource_type, resource_id || null,
       decision, matched_policy || null, ip_addr || null, request_id || uuidv4(),
       metadata ? JSON.stringify(metadata) : null, prevHash, hash]
    );

    return res.status(201).json({ success: true, data: { id, hash } });
  } catch (err) {
    console.error('Audit write error:', err);
    return res.status(500).json({ success: false, error: 'Audit write failed' });
  }
});

// ─── GET /v1/audit or /v1/audit/events  — query audit log ──────────────────
async function handleAuditList(req: express.Request, res: express.Response) {
  const { tenant_id, principal_id, action, decision, from, to, page = '1', limit = '50' } = req.query;

  if (!tenant_id) return res.status(400).json({ success: false, error: 'tenant_id required' });

  const conditions: string[] = ['tenant_id = $1'];
  const params: unknown[] = [tenant_id];
  let i = 2;

  if (principal_id) { conditions.push(`principal_id = $${i++}`); params.push(principal_id); }
  if (action) { conditions.push(`action = $${i++}`); params.push(action); }
  if (decision) { conditions.push(`decision = $${i++}`); params.push(decision); }
  if (from) { conditions.push(`ts >= $${i++}`); params.push(from); }
  if (to) { conditions.push(`ts <= $${i++}`); params.push(to); }

  const offset = (parseInt(page as string) - 1) * parseInt(limit as string);
  const events = await query(
    `SELECT id, principal_id, principal_type, action, resource_type, resource_id,
            decision, matched_policy, ip_addr, ts, ts as created_at, hash
     FROM audit_events WHERE ${conditions.join(' AND ')}
     ORDER BY ts DESC LIMIT $${i} OFFSET $${i+1}`,
    [...params, limit, offset]
  );

  const [countRow] = await query<{ count: string }>(
    `SELECT COUNT(*) FROM audit_events WHERE ${conditions.join(' AND ')}`,
    params
  );

  return res.json({
    success: true,
    data: events,
    meta: {
      page: parseInt(page as string),
      limit: parseInt(limit as string),
      total: parseInt(countRow?.count || '0'),
    }
  });
}

app.get('/v1/audit', handleAuditList);
app.get('/v1/audit/events', handleAuditList);

// ─── POST /v1/audit/verify  — verify hash chain integrity ───────────────────
app.post('/v1/audit/verify', async (req, res) => {
  // Accept tenant_id from body or query param
  const tenant_id = (req.body.tenant_id || req.query.tenant_id) as string;
  const from = req.body.from || req.query.from;
  const to = req.body.to || req.query.to;
  if (!tenant_id) return res.status(400).json({ success: false, error: 'tenant_id required' });

  const conditions = ['tenant_id = $1'];
  const params: unknown[] = [tenant_id];
  if (from) { conditions.push('ts >= $2'); params.push(from); }
  if (to) { conditions.push(`ts <= $${params.length + 1}`); params.push(to); }

  const events = await query<{ id: string; prev_hash: string; hash: string; ts: string; action: string; principal_id: string }>(
    `SELECT id, prev_hash, hash, ts, action, principal_id,
            tenant_id, principal_type, resource_type, resource_id, decision
     FROM audit_events WHERE ${conditions.join(' AND ')} ORDER BY ts ASC`,
    params
  );

  let valid = true;
  const violations: string[] = [];

  for (let idx = 0; idx < events.length; idx++) {
    const event = events[idx];
    const prev = idx > 0 ? events[idx - 1] : null;

    // Recompute hash
    const eventData = {
      id: event.id,
      tenant_id, principal_id: event.principal_id,
      action: event.action, resource_type: (event as Record<string,string>).resource_type,
      resource_id: (event as Record<string,string>).resource_id,
      decision: (event as Record<string,string>).decision, ts: event.ts
    };
    const hashInput = `${event.prev_hash || ''}${JSON.stringify(eventData)}`;
    const expectedHash = crypto.createHash('sha256').update(hashInput).digest('hex');

    if (expectedHash !== event.hash) {
      valid = false;
      violations.push(`Event ${event.id} at ${event.ts}: hash mismatch`);
    }

    // Check chain continuity
    if (prev && event.prev_hash !== prev.hash) {
      valid = false;
      violations.push(`Event ${event.id}: prev_hash does not match previous event hash`);
    }
  }

  return res.json({
    success: true,
    data: {
      valid,
      checked: events.length,
      events_checked: events.length,  // keep for backwards compat
      message: valid
        ? `Hash chain verified: ${events.length} events checked, all valid`
        : `Hash chain INVALID: ${violations.length} violation(s) found`,
      violations,
    }
  });
});

app.listen(PORT, () => console.log(`Audit Service running on port ${PORT}`));
export default app;
