-- Migration 002: Org hierarchy for ABAC direct-reports check
-- This enables the expense approval ABAC rule:
-- "finance-manager can only approve expenses submitted by direct reports"

CREATE TABLE IF NOT EXISTS org_hierarchy (
  manager_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (manager_id, report_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_org_hierarchy_manager ON org_hierarchy(manager_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_org_hierarchy_report  ON org_hierarchy(report_id, tenant_id);

-- RLS
ALTER TABLE org_hierarchy ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON org_hierarchy
  USING (tenant_id = current_setting('app.tenant_id', true)::UUID);
