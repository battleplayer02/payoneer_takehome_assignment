import { query } from '../../../../shared/database/client';

// In-memory policy cache: tenant_id -> role -> permissions[]
const policyCache = new Map<string, Map<string, string[]>>();

export function getPolicyForTenant(tenantId: string): Map<string, string[]> | undefined {
  return policyCache.get(tenantId);
}

export async function loadPoliciesForTenant(tenantId: string): Promise<void> {
  // Load role-permission mappings from DB
  const rows = await query<{ role_name: string; permission_name: string }>(
    `SELECT r.name as role_name, p.name as permission_name
     FROM roles r
     JOIN role_permissions rp ON rp.role_id = r.id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE r.tenant_id = $1`,
    [tenantId]
  );

  const roleMap = new Map<string, string[]>();
  for (const row of rows) {
    const existing = roleMap.get(row.role_name) || [];
    existing.push(row.permission_name);
    roleMap.set(row.role_name, existing);
  }

  policyCache.set(tenantId, roleMap);

  // Also push Rego policies to OPA
  await pushRegoToOpa(tenantId);
}

async function pushRegoToOpa(tenantId: string): Promise<void> {
  const OPA_URL = process.env.OPA_URL || 'http://opa:8181';

  // Load custom ABAC policies for this tenant
  const policies = await query<{ name: string; rego_body: string }>(
    'SELECT name, rego_body FROM policies WHERE tenant_id = $1 AND is_active = true',
    [tenantId]
  );

  // Load role-permission data to push as OPA data
  const rolePerms = await query<{ role_name: string; permission_name: string }>(
    `SELECT r.name as role_name, p.name as permission_name
     FROM roles r JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
     WHERE r.tenant_id = $1`,
    [tenantId]
  );

  const dataBundle: Record<string, string[]> = {};
  for (const row of rolePerms) {
    dataBundle[row.role_name] = dataBundle[row.role_name] || [];
    dataBundle[row.role_name].push(row.permission_name);
  }

  // Push data bundle to OPA
  try {
    await fetch(`${OPA_URL}/v1/data/tenants/${tenantId}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dataBundle),
    });

    // Push each Rego policy
    for (const policy of policies) {
      const policyId = `tenants_${tenantId}_${policy.name.replace(/[^a-z0-9]/gi, '_')}`;
      await fetch(`${OPA_URL}/v1/policies/${policyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'text/plain' },
        body: policy.rego_body,
      });
    }
  } catch (err) {
    console.warn(`Could not push to OPA for tenant ${tenantId}:`, err);
  }
}

// Load all tenants on startup
export async function loadAllPolicies(): Promise<void> {
  try {
    const tenants = await query<{ id: string }>('SELECT id FROM tenants');
    await Promise.all(tenants.map(t => loadPoliciesForTenant(t.id)));
    console.log(`Loaded policies for ${tenants.length} tenant(s)`);
  } catch (err) {
    console.warn('Could not load policies on startup (DB may not be ready):', err);
  }
}
