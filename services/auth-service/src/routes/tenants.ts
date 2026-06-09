import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne, withTransaction } from '../../../../shared/database/client';
import * as bcrypt from 'bcrypt';

export const tenantRoutes = Router();

// POST /auth/tenants  — onboard a new tenant (platform admin only)
tenantRoutes.post('/', async (req: Request, res: Response) => {
  const { slug, display_name, plan = 'free', admin_email, admin_password } = req.body;

  if (!slug || !display_name || !admin_email || !admin_password) {
    return res.status(400).json({
      success: false,
      error: { code: 'MISSING_FIELDS', message: 'slug, display_name, admin_email, admin_password required' }
    });
  }

  try {
    const result = await withTransaction(async (client) => {
      // Create tenant
      const tenantId = uuidv4();
      await client.query(
        `INSERT INTO tenants (id, slug, display_name, plan) VALUES ($1, $2, $3, $4)`,
        [tenantId, slug, display_name, plan]
      );

      // Seed system roles for this tenant
      const systemRoles = [
        { name: 'tenant-admin', description: 'Full control within tenant' },
        { name: 'finance-manager', description: 'Approve and export financials' },
        { name: 'finance-analyst', description: 'Read expense reports, create drafts' },
        { name: 'payroll-manager', description: 'Run payroll, view salaries in own org_unit' },
        { name: 'employee', description: 'Submit own expenses, view own payslips' },
        { name: 'auditor', description: 'Cross-service read-only' },
      ];

      const roleIds: Record<string, string> = {};
      for (const role of systemRoles) {
        const roleId = uuidv4();
        roleIds[role.name] = roleId;
        await client.query(
          `INSERT INTO roles (id, tenant_id, name, description, is_system_role) VALUES ($1, $2, $3, $4, true)`,
          [roleId, tenantId, role.name, role.description]
        );
      }

      // Seed role hierarchy (finance-analyst inherits employee)
      await client.query(
        `UPDATE roles SET parent_role_id = $1 WHERE id = $2`,
        [roleIds['employee'], roleIds['finance-analyst']]
      );
      await client.query(
        `UPDATE roles SET parent_role_id = $1 WHERE id = $2`,
        [roleIds['finance-analyst'], roleIds['finance-manager']]
      );

      // Seed permissions
      const permissions = [
        'expense:report:read', 'expense:report:create', 'expense:report:approve',
        'expense:report:delete', 'payroll:salary:read', 'payroll:run:execute',
        'reporting:dashboard:view', 'reporting:report:export',
        'invoice:payment:read', 'invoice:payment:export',
        'workflow:task:read', 'workflow:task:approve',
        'user:profile:read', 'user:profile:update',
      ];

      for (const perm of permissions) {
        const [service, resource, action] = perm.split(':');
        await client.query(
          `INSERT INTO permissions (id, name, service, resource, action)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name) DO NOTHING`,
          [uuidv4(), perm, service, resource, action]
        );
      }

      // Assign permissions to roles
      const employeePerms = ['expense:report:read', 'expense:report:create', 'user:profile:read', 'user:profile:update'];
      const analystPerms = [...employeePerms, 'reporting:dashboard:view'];
      const managerPerms = [...analystPerms, 'expense:report:approve', 'reporting:report:export'];
      const payrollPerms = ['payroll:salary:read', 'payroll:run:execute', 'user:profile:read'];
      const auditorPerms = permissions.filter(p => p.endsWith(':read'));
      const adminPerms = permissions;

      const rolePermMap: Record<string, string[]> = {
        'employee': employeePerms,
        'finance-analyst': analystPerms,
        'finance-manager': managerPerms,
        'payroll-manager': payrollPerms,
        'auditor': auditorPerms,
        'tenant-admin': adminPerms,
      };

      for (const [roleName, perms] of Object.entries(rolePermMap)) {
        for (const permName of perms) {
          await client.query(
            `INSERT INTO role_permissions (role_id, permission_id, granted_by)
             SELECT $1, p.id, 'system' FROM permissions p WHERE p.name = $2
             ON CONFLICT DO NOTHING`,
            [roleIds[roleName], permName]
          );
        }
      }

      // Create tenant admin user
      const adminId = uuidv4();
      const password_hash = await bcrypt.hash(admin_password, 12);
      await client.query(
        `INSERT INTO users (id, tenant_id, email, password_hash, display_name, status, mfa_enabled)
         VALUES ($1, $2, $3, $4, 'Tenant Admin', 'active', false)`,
        [adminId, tenantId, admin_email, password_hash]
      );

      // Assign tenant-admin role
      await client.query(
        `INSERT INTO user_roles (id, user_id, role_id, tenant_id, granted_by)
         VALUES ($1, $2, $3, $4, 'system')`,
        [uuidv4(), adminId, roleIds['tenant-admin'], tenantId]
      );

      return { tenant_id: tenantId, slug, display_name, admin_user_id: adminId };
    });

    return res.status(201).json({ success: true, data: result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('duplicate key')) {
      return res.status(409).json({ success: false, error: { code: 'TENANT_EXISTS', message: 'Tenant slug already exists' } });
    }
    console.error('Tenant create error:', err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
});

// GET /auth/tenants  — list tenants
tenantRoutes.get('/', async (_req: Request, res: Response) => {
  const tenants = await query('SELECT id, slug, display_name, plan, created_at FROM tenants ORDER BY created_at DESC');
  return res.json({ success: true, data: tenants });
});
