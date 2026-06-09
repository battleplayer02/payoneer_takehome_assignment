import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../../../../shared/database/client';

export const userRolesRoutes = Router();

// GET /v1/users?tenant_id=  — list users in tenant (proxies auth-service DB)
userRolesRoutes.get('/', async (req: Request, res: Response) => {
  const { tenant_id } = req.query;
  if (!tenant_id) return res.status(400).json({ success: false, error: { code: 'MISSING_TENANT' } });

  const users = await query(
    `SELECT u.id, u.email, u.display_name as name, u.tenant_id, u.org_unit, u.status, u.created_at
     FROM users u WHERE u.tenant_id = $1 ORDER BY u.created_at DESC`,
    [tenant_id]
  );
  return res.json({ success: true, data: users });
});

// POST /v1/users  — create user in tenant (proxies auth-service)
userRolesRoutes.post('/', async (req: Request, res: Response) => {
  const { email, name, password, tenant_id, org_unit } = req.body;
  if (!email || !name || !password || !tenant_id) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'email, name, password, tenant_id required' } });
  }

  const authUrl = process.env.AUTH_SERVICE_URL || 'http://auth-service:3001';
  try {
    const resp = await fetch(`${authUrl}/auth/users/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, display_name: name, password, tenant_id, org_unit }),
    });
    const data = await resp.json() as Record<string, unknown>;
    if (!resp.ok) return res.status(resp.status).json(data);
    return res.status(201).json(data);
  } catch (err) {
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to create user' } });
  }
});

// POST /v1/users/:id/roles  — assign role(s) to user
// Accepts { role_id: string } or { role_ids: string[] }
userRolesRoutes.post('/:id/roles', async (req: Request, res: Response) => {
  const { id: userId } = req.params;
  const { role_id, role_ids, tenant_id, granted_by, valid_from, valid_until } = req.body;

  const ids: string[] = role_id ? [role_id] : role_ids;
  if (!Array.isArray(ids) || ids.length === 0 || !tenant_id) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'role_id or role_ids and tenant_id required' } });
  }

  const assigned = [];
  for (const roleId of ids) {
    const role = await queryOne('SELECT id FROM roles WHERE id = $1 AND tenant_id = $2', [roleId, tenant_id]);
    if (!role) continue;

    const existing = await queryOne(
      'SELECT id FROM user_roles WHERE user_id = $1 AND role_id = $2 AND tenant_id = $3',
      [userId, roleId, tenant_id]
    );
    if (existing) continue;

    const assignId = uuidv4();
    await query(
      `INSERT INTO user_roles (id, user_id, role_id, tenant_id, granted_by, valid_from, valid_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [assignId, userId, roleId, tenant_id, granted_by || 'admin', valid_from || null, valid_until || null]
    );
    assigned.push(roleId);
  }

  return res.json({ success: true, data: { user_id: userId, roles_assigned: assigned.length, role_id: assigned[0] } });
});

// DELETE /v1/users/:id/roles/:roleId  — revoke role from user
userRolesRoutes.delete('/:id/roles/:roleId', async (req: Request, res: Response) => {
  const { id: userId, roleId } = req.params;
  const { tenant_id } = req.query;

  await query('DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2 AND tenant_id = $3', [userId, roleId, tenant_id]);
  return res.json({ success: true, data: { message: 'Role revoked' } });
});

// GET /v1/users/:id/roles  — list user's roles
userRolesRoutes.get('/:id/roles', async (req: Request, res: Response) => {
  const { id: userId } = req.params;
  const { tenant_id } = req.query;

  const roles = await query(
    `SELECT r.id, r.name, r.description, ur.valid_from, ur.valid_until, ur.granted_by
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND ur.tenant_id = $2
       AND (ur.valid_until IS NULL OR ur.valid_until > NOW())`,
    [userId, tenant_id]
  );
  return res.json({ success: true, data: roles });
});

// GET /v1/users/:id/effective-permissions  — compute full permission set (with inheritance)
userRolesRoutes.get('/:id/effective-permissions', async (req: Request, res: Response) => {
  const { id: userId } = req.params;
  const { tenant_id } = req.query;

  // Recursive CTE to resolve role hierarchy
  const perms = await query<{ id: string; name: string; service: string; resource: string; action: string; description: string }>(
    `WITH RECURSIVE role_hierarchy AS (
       SELECT r.id, r.parent_role_id
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1 AND ur.tenant_id = $2
         AND (ur.valid_until IS NULL OR ur.valid_until > NOW())
       UNION
       SELECT r2.id, r2.parent_role_id
       FROM roles r2
       JOIN role_hierarchy rh ON r2.id = rh.parent_role_id
     )
     SELECT DISTINCT p.id, p.name, p.service, p.resource, p.action, p.description
     FROM role_hierarchy rh
     JOIN role_permissions rp ON rp.role_id = rh.id
     JOIN permissions p ON p.id = rp.permission_id
     ORDER BY p.name`,
    [userId, tenant_id]
  );

  return res.json({ success: true, data: perms });
});
