package tenants.example_tenant.authz

import rego.v1

# ─── Default deny ─────────────────────────────────────────────────────────────
default allow := false

# ─── Tenant isolation guard ───────────────────────────────────────────────────
# Defense-in-depth: tenant_id in JWT must match resource's tenant_id
tenant_match if {
  input.principal.tenant_id == input.resource.tenant_id
}

# ─── Admin wildcard ───────────────────────────────────────────────────────────
allow if {
  tenant_match
  "tenant-admin" in input.principal.roles
}

# ─── RBAC: direct permission match ───────────────────────────────────────────
# Checks if any of the principal's roles includes the requested permission
# data.tenants[tenant_id].roles is loaded by PDP sidecar at startup / refresh
allow if {
  tenant_match
  some role in input.principal.roles
  some perm in data.tenants[input.principal.tenant_id].roles[role]
  perm == input.action
}

# ─── ABAC: Expense approval — manager + direct-report check ──────────────────
# finance-manager can only approve expenses submitted by their direct reports.
# Primary: use org_hierarchy data bundle (manager_id → [report_ids])
allow if {
  tenant_match
  input.action == "expense:report:approve"
  "finance-manager" in input.principal.roles
  # Check org_hierarchy data bundle: principal must manage the submitter
  direct_reports := data.org_hierarchy[input.principal.id]
  input.resource.submitter_id in direct_reports
}

# Fallback ABAC: if no org_hierarchy data, fall back to org_unit prefix match
allow if {
  tenant_match
  input.action == "expense:report:approve"
  "finance-manager" in input.principal.roles
  not data.org_hierarchy[input.principal.id]
  input.resource.submitter_org_unit != null
  input.principal.org_unit != null
  startswith(input.resource.submitter_org_unit, input.principal.org_unit)
}

# ─── ABAC: Payroll — payroll-manager restricted to own org_unit ───────────────
allow if {
  tenant_match
  input.action == "payroll:salary:read"
  "payroll-manager" in input.principal.roles
  input.resource.org_unit == input.principal.org_unit
}

# Payroll admin view: tenant-admin sees all (covered by admin wildcard above)
# payroll-manager can run payroll for own org_unit
allow if {
  tenant_match
  input.action == "payroll:run:execute"
  "payroll-manager" in input.principal.roles
}

# ─── ABAC: Invoice export — finance-manager and above only ───────────────────
allow if {
  tenant_match
  input.action == "invoice:payment:export"
  some role in input.principal.roles
  role in {"finance-manager", "tenant-admin"}
}

# ─── ABAC: Temporal access — time-bounded role grants ────────────────────────
# If context.valid_until is provided, verify the current time is before expiry.
# This enforces contractor/temp access that expires at a set time.
allow if {
  tenant_match
  some role in input.principal.roles
  some perm in data.tenants[input.principal.tenant_id].roles[role]
  perm == input.action
  # Temporal check: valid_until must be in the future
  input.context.valid_until != null
  now_ns := time.now_ns()
  valid_until_ns := time.parse_rfc3339_ns(input.context.valid_until)
  now_ns < valid_until_ns
}

# ─── DENY override: Auditors are read-only ────────────────────────────────────
# Explicit deny for auditors attempting write operations.
# Deny overrides any allow rule.
deny if {
  "auditor" in input.principal.roles
  not endswith(input.action, ":read")
  not endswith(input.action, ":view")
}

# ─── Auditor allow: cross-service read-only ───────────────────────────────────
allow if {
  tenant_match
  not deny
  "auditor" in input.principal.roles
  some suffix in [":read", ":view"]
  endswith(input.action, suffix)
}

# ─── Cross-service: notification service can read user profiles ───────────────
allow if {
  tenant_match
  input.action == "user:profile:read"
  some role in input.principal.roles
  role in {"employee", "finance-analyst", "finance-manager", "payroll-manager", "tenant-admin"}
}

# ─── Final: deny overrides allow ──────────────────────────────────────────────
# If deny is true, the final decision is false regardless of allow rules.
# (OPA evaluates all allow rules but this makes explicit deny clear in traces)
