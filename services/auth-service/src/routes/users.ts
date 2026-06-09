import { Router, Request, Response } from 'express';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../../../../shared/database/client';

export const userRoutes = Router();

// POST /auth/users/register  — create a new user
userRoutes.post('/register', async (req: Request, res: Response) => {
  const { email, password, tenant_id, display_name } = req.body;

  if (!email || !password || !tenant_id) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'email, password, tenant_id required' } });
  }

  try {
    // Check tenant exists
    const tenant = await queryOne('SELECT id FROM tenants WHERE id = $1', [tenant_id]);
    if (!tenant) {
      return res.status(404).json({ success: false, error: { code: 'TENANT_NOT_FOUND', message: 'Tenant not found' } });
    }

    // Check duplicate
    const existing = await queryOne('SELECT id FROM users WHERE email = $1 AND tenant_id = $2', [email, tenant_id]);
    if (existing) {
      return res.status(409).json({ success: false, error: { code: 'USER_EXISTS', message: 'User already exists' } });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const id = uuidv4();

    await query(
      `INSERT INTO users (id, tenant_id, email, password_hash, display_name, status, mfa_enabled)
       VALUES ($1, $2, $3, $4, $5, 'active', false)`,
      [id, tenant_id, email, password_hash, display_name || email]
    );

    // Assign default Employee role
    const employeeRole = await queryOne<{ id: string }>(
      `SELECT id FROM roles WHERE tenant_id = $1 AND name = 'employee' AND is_system_role = true`,
      [tenant_id]
    );
    if (employeeRole) {
      await query(
        `INSERT INTO user_roles (id, user_id, role_id, tenant_id, granted_by)
         VALUES ($1, $2, $3, $4, 'system')`,
        [uuidv4(), id, employeeRole.id, tenant_id]
      );
    }

    return res.status(201).json({ success: true, data: { id, email, tenant_id } });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
});

// GET /auth/users/me  — current user info (requires bearer token)
userRoutes.get('/me', async (req: Request, res: Response) => {
  const userId = req.user?.sub;
  const tenantId = req.user?.tenant_id;
  if (!userId) return res.status(401).json({ success: false, error: { code: 'UNAUTHENTICATED' } });

  const user = await queryOne(
    `SELECT id, tenant_id, email, display_name, status, mfa_enabled, created_at FROM users WHERE id = $1 AND tenant_id = $2`,
    [userId, tenantId]
  );

  return res.json({ success: true, data: user });
});
