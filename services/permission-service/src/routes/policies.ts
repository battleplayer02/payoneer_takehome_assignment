import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../../../../shared/database/client';

export const policiesRoutes = Router();

// GET /v1/policies?tenant_id=xxx
policiesRoutes.get('/', async (req: Request, res: Response) => {
  const { tenant_id } = req.query;
  const policies = await query(
    'SELECT id, tenant_id, name, version, is_active, updated_at FROM policies WHERE tenant_id = $1 ORDER BY name',
    [tenant_id]
  );
  return res.json({ success: true, data: policies });
});

// POST /v1/policies  — create or update an ABAC policy
policiesRoutes.post('/', async (req: Request, res: Response) => {
  const { tenant_id, name, rego_body } = req.body;
  if (!tenant_id || !name || !rego_body) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS' } });
  }

  const existing = await queryOne<{ id: string; version: number }>(
    'SELECT id, version FROM policies WHERE tenant_id = $1 AND name = $2',
    [tenant_id, name]
  );

  let policyId: string;
  if (existing) {
    policyId = existing.id;
    await query(
      'UPDATE policies SET rego_body = $1, version = $2, is_active = true, updated_at = NOW() WHERE id = $3',
      [rego_body, existing.version + 1, existing.id]
    );
  } else {
    policyId = uuidv4();
    await query(
      `INSERT INTO policies (id, tenant_id, name, rego_body, version, is_active) VALUES ($1,$2,$3,$4,1,true)`,
      [policyId, tenant_id, name, rego_body]
    );
  }

  // Push to PDP/OPA
  await fetch(`${process.env.PDP_URL || 'http://pdp-sidecar:3005'}/internal/reload-policy/${tenant_id}`, {
    method: 'POST'
  }).catch(() => {});

  return res.json({ success: true, data: { id: policyId, name, tenant_id } });
});
