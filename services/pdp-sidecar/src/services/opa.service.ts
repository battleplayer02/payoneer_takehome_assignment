import { v4 as uuidv4 } from 'uuid';
import { AuthzInput, AuthzDecision } from '../../../../shared/types';
import { getPolicyForTenant } from './policy-loader';

const OPA_URL = process.env.OPA_URL || 'http://opa:8181';

export async function authorize(input: AuthzInput, requestId: string): Promise<AuthzDecision> {
  const tenantId = input.principal.tenant_id;

  // Tenant isolation guard — always enforced
  if (input.resource.tenant_id !== tenantId) {
    return {
      allow: false,
      reason: 'TENANT_ISOLATION: Resource tenant does not match principal tenant',
      decision_id: requestId,
    };
  }

  // 1. RBAC check — fast path via permission name in roles
  const rbacDecision = evaluateRbac(input);
  if (rbacDecision.allow) {
    // Also run ABAC for fine-grained check on sensitive actions
    if (requiresAbacCheck(input.action)) {
      return await evaluateAbacViaOpa(input, requestId);
    }
    return { ...rbacDecision, decision_id: requestId };
  }

  // 2. ABAC check via OPA
  return await evaluateAbacViaOpa(input, requestId);
}

// ─── RBAC (in-process) ───────────────────────────────────────────────────────
function evaluateRbac(input: AuthzInput): Omit<AuthzDecision, 'decision_id'> {
  const { roles } = input.principal;
  const action = input.action;

  // Check if any of the user's roles grants this permission
  // Roles embed permission names (e.g. role "expense:approver" or permission in JWT)
  // In this implementation, roles from JWT are permission names like "expense:report:approve"
  // or role names like "finance-manager" which are checked via OPA policy

  // Check direct permission match in roles array
  if (roles.includes(action)) {
    return { allow: true, reason: `RBAC: Direct permission match for ${action}` };
  }

  // Check tenant-admin wildcard
  if (roles.some(r => r === 'tenant-admin' || r === 'super-admin')) {
    return { allow: true, reason: 'RBAC: Admin wildcard' };
  }

  return { allow: false, reason: 'RBAC: No matching role/permission' };
}

// Actions that ALWAYS require ABAC context check (even if RBAC passes)
const ABAC_REQUIRED_ACTIONS = [
  'expense:report:approve',
  'payroll:salary:read',
  'payroll:run:execute',
  'reporting:report:export',
];

function requiresAbacCheck(action: string): boolean {
  return ABAC_REQUIRED_ACTIONS.includes(action);
}

// ─── ABAC via OPA ────────────────────────────────────────────────────────────
async function evaluateAbacViaOpa(input: AuthzInput, requestId: string): Promise<AuthzDecision> {
  // Build OPA input
  const opaInput = {
    input: {
      principal: input.principal,
      action: input.action,
      resource: input.resource,
      context: input.context || {},
    },
  };

  // Determine OPA policy path
  const tenantId = input.principal.tenant_id;
  const policyPath = `tenants/${tenantId}/authz/allow`;

  try {
    const response = await fetch(`${OPA_URL}/v1/data/${policyPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opaInput),
      signal: AbortSignal.timeout(5000), // 5s timeout
    });

    if (!response.ok) {
      // Fall back to in-memory policy check
      return evaluateInMemory(input, requestId);
    }

    const result = await response.json() as { result?: boolean };
    return {
      allow: result.result === true,
      reason: result.result ? 'ABAC: OPA policy allow' : 'ABAC: OPA policy deny',
      matched_policy: policyPath,
      decision_id: requestId,
    };
  } catch {
    // OPA unreachable — fall back to in-memory
    return evaluateInMemory(input, requestId);
  }
}

// ─── In-memory fallback policy ───────────────────────────────────────────────
function evaluateInMemory(input: AuthzInput, requestId: string): AuthzDecision {
  const { roles } = input.principal;
  const action = input.action;
  const [service, resource, actionVerb] = action.split(':');

  // Check cached role-permission data
  const policy = getPolicyForTenant(input.principal.tenant_id);
  if (policy) {
    const decision = evaluateCachedPolicy(policy, input);
    return { ...decision, decision_id: requestId };
  }

  // Minimal fallback: role-based permission inference
  const rolePermissionMap: Record<string, string[]> = {
    'tenant-admin': ['*'],
    'finance-manager': ['expense:*', 'reporting:*', 'workflow:*', 'user:profile:read'],
    'finance-analyst': ['expense:report:read', 'expense:report:create', 'reporting:dashboard:view'],
    'payroll-manager': ['payroll:*', 'user:profile:read'],
    'employee': ['expense:report:read', 'expense:report:create', 'user:profile:read', 'user:profile:update'],
    'auditor': [`${service}:${resource}:read`],
  };

  for (const role of roles) {
    const perms = rolePermissionMap[role] || [];
    for (const perm of perms) {
      if (perm === '*' || perm === action) {
        return { allow: true, reason: `Fallback RBAC: role ${role} grants ${action}`, decision_id: requestId };
      }
      if (perm.endsWith(':*') && action.startsWith(perm.slice(0, -1))) {
        return { allow: true, reason: `Fallback RBAC: role ${role} grants ${perm}`, decision_id: requestId };
      }
    }
  }

  return { allow: false, reason: 'Fallback: No matching policy', decision_id: requestId };
}

function evaluateCachedPolicy(
  policy: Map<string, string[]>,
  input: AuthzInput
): Omit<AuthzDecision, 'decision_id'> {
  for (const role of input.principal.roles) {
    const perms = policy.get(role) || [];
    if (perms.includes(input.action) || perms.includes('*')) {
      return { allow: true, reason: `Cached policy: role ${role}`, matched_policy: 'in-memory-cache' };
    }
  }
  return { allow: false, reason: 'Cached policy: no match' };
}
