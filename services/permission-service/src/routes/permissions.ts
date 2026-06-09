import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../../../../shared/database/client';

export const permissionsRoutes = Router();

// GET /v1/permissions — list all (global, not tenant-scoped)
permissionsRoutes.get('/', async (_req, res: Response) => {
  const perms = await query('SELECT * FROM permissions ORDER BY name');
  return res.json({ success: true, data: perms });
});

// POST /v1/permissions — create new permission
permissionsRoutes.post('/', async (req: Request, res: Response) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS' } });

  const parts = name.split(':');
  if (parts.length !== 3) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_FORMAT', message: 'Permission name must be service:resource:action' } });
  }

  const [service, resource, action] = parts;
  const existing = await queryOne('SELECT id FROM permissions WHERE name = $1', [name]);
  if (existing) return res.status(409).json({ success: false, error: { code: 'PERMISSION_EXISTS' } });

  const id = uuidv4();
  await query(
    `INSERT INTO permissions (id, name, service, resource, action, description) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, name, service, resource, action, description || null]
  );
  return res.status(201).json({ success: true, data: { id, name, service, resource, action } });
});
