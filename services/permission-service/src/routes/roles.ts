import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../../../../shared/database/client';

export const rolesRoutes = Router();

// GET /v1/roles?tenant_id=xxx
rolesRoutes.get('/', async (req: Request, res: Response) => {
  const { tenant_id } = req.query;
  if (!tenant_id) return res.status(400).json({ success: false, error: { code: 'MISSING_TENANT' } });

  const roles = await query(
    `SELECT r.id, r.name, r.description, r.is_system_role, r.parent_role_id,
            p.name as parent_role_name
     FROM roles r
     LEFT JOIN roles p ON p.id = r.parent_role_id
     WHERE r.tenant_id = $1 ORDER BY r.name`,
    [tenant_id]
  );
  return res.json({ success: true, data: roles });
});

// POST /v1/roles
rolesRoutes.post('/', async (req: Request, res: Response) => {
  const { tenant_id, name, description, parent_role_id } = req.body;
  if (!tenant_id || !name) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'tenant_id and name required' } });
  }

  // Prevent duplicate
  const existing = await queryOne('SELECT id FROM roles WHERE tenant_id = $1 AND name = $2', [tenant_id, name]);
  if (existing) return res.status(409).json({ success: false, error: { code: 'ROLE_EXISTS' } });

  const id = uuidv4();
  await query(
    `INSERT INTO roles (id, tenant_id, name, description, is_system_role, parent_role_id) VALUES ($1,$2,$3,$4,false,$5)`,
    [id, tenant_id, name, description || null, parent_role_id || null]
  );
  return res.status(201).json({ success: true, data: { id, tenant_id, name, description } });
});

// PUT or POST /v1/roles/:id/permissions  — assign permissions to role
// Accepts { permission_id: string } or { permission_names: string[] }
async function handleAssignPermissions(req: Request, res: Response) {
  const { id } = req.params;
  const { permission_id, permission_names, tenant_id, granted_by } = req.body;

  // Normalise: accept single permission_id or array of names
  const names: string[] = permission_id
    ? [permission_id]  // frontend sends permission_id (the actual name string)
    : permission_names;

  if (!Array.isArray(names) || names.length === 0 || !tenant_id) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'permission_id or permission_names and tenant_id required' } });
  }

  const role = await queryOne('SELECT id FROM roles WHERE id = $1 AND tenant_id = $2', [id, tenant_id]);
  if (!role) return res.status(404).json({ success: false, error: { code: 'ROLE_NOT_FOUND' } });

  for (const permName of names) {
    await query(
      `INSERT INTO role_permissions (role_id, permission_id, granted_by)
       SELECT $1, p.id, $2 FROM permissions p WHERE p.name = $3 OR p.id::text = $3
       ON CONFLICT DO NOTHING`,
      [id, granted_by || 'admin', permName]
    );
  }

  await pushPolicyBundle(tenant_id).catch(() => {});
  return res.json({ success: true, data: { role_id: id, permissions_assigned: names.length } });
}

rolesRoutes.put('/:id/permissions', handleAssignPermissions);
rolesRoutes.post('/:id/permissions', handleAssignPermissions);

// GET /v1/roles/:id/permissions
rolesRoutes.get('/:id/permissions', async (req: Request, res: Response) => {
  const { id } = req.params;
  const perms = await query(
    `SELECT p.id, p.name, p.service, p.resource, p.action
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = $1`,
    [id]
  );
  return res.json({ success: true, data: perms });
});

// DELETE /v1/roles/:id
rolesRoutes.delete('/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const { tenant_id } = req.query;

  const role = await queryOne('SELECT id, is_system_role FROM roles WHERE id = $1 AND tenant_id = $2', [id, tenant_id]);
  if (!role) return res.status(404).json({ success: false, error: { code: 'ROLE_NOT_FOUND' } });

  const r = role as { is_system_role: boolean };
  if (r.is_system_role) return res.status(403).json({ success: false, error: { code: 'CANNOT_DELETE_SYSTEM_ROLE' } });

  await query('DELETE FROM roles WHERE id = $1', [id]);
  return res.json({ success: true, data: { deleted: id } });
});

async function pushPolicyBundle(tenantId: string) {
  const pdpUrl = process.env.PDP_URL || 'http://pdp-sidecar:3005';
  await fetch(`${pdpUrl}/internal/reload-policy/${tenantId}`, { method: 'POST' });
}
