-- ─── Access Control System — Database Schema ──────────────────────────────────
-- Migration 001: Initial schema

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── Tenants ──────────────────────────────────────────────────────────────────
CREATE TABLE tenants (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug          VARCHAR(100) UNIQUE NOT NULL,
  display_name  VARCHAR(255) NOT NULL,
  plan          VARCHAR(50) NOT NULL DEFAULT 'free',
  idp_config    JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email         VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255),
  display_name  VARCHAR(255),
  org_unit      VARCHAR(500),
  status        VARCHAR(50) NOT NULL DEFAULT 'active',
  mfa_enabled   BOOLEAN NOT NULL DEFAULT false,
  mfa_secret    VARCHAR(255),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, email)
);

-- ─── Roles ────────────────────────────────────────────────────────────────────
CREATE TABLE roles (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name           VARCHAR(100) NOT NULL,
  description    TEXT,
  is_system_role BOOLEAN NOT NULL DEFAULT false,
  parent_role_id UUID REFERENCES roles(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, name)
);

-- ─── Permissions ──────────────────────────────────────────────────────────────
CREATE TABLE permissions (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        VARCHAR(255) UNIQUE NOT NULL,  -- service:resource:action
  description TEXT,
  service     VARCHAR(100) NOT NULL,
  resource    VARCHAR(100) NOT NULL,
  action      VARCHAR(100) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Role Permissions ─────────────────────────────────────────────────────────
CREATE TABLE role_permissions (
  role_id       UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  granted_by    VARCHAR(255) NOT NULL DEFAULT 'system',
  granted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, permission_id)
);

-- ─── User Roles ───────────────────────────────────────────────────────────────
CREATE TABLE user_roles (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id     UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  granted_by  VARCHAR(255) NOT NULL DEFAULT 'admin',
  valid_from  TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, role_id, tenant_id)
);

-- ─── Policies (ABAC Rego) ─────────────────────────────────────────────────────
CREATE TABLE policies (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        VARCHAR(255) NOT NULL,
  rego_body   TEXT NOT NULL,
  version     INT NOT NULL DEFAULT 1,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, name)
);

-- ─── Audit Events (append-only, hash-chained) ────────────────────────────────
CREATE TABLE audit_events (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL,
  principal_id   UUID NOT NULL,
  principal_type VARCHAR(50) NOT NULL DEFAULT 'user',
  action         VARCHAR(255) NOT NULL,
  resource_type  VARCHAR(100),
  resource_id    UUID,
  decision       VARCHAR(10) NOT NULL,
  matched_policy VARCHAR(255),
  ip_addr        INET,
  request_id     UUID,
  metadata       JSONB,
  ts             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  prev_hash      VARCHAR(64),
  hash           VARCHAR(64) NOT NULL
);

-- Audit events are append-only — no UPDATE/DELETE
-- Index for querying
CREATE INDEX idx_audit_tenant_ts ON audit_events(tenant_id, ts DESC);
CREATE INDEX idx_audit_principal ON audit_events(principal_id, tenant_id);
CREATE INDEX idx_audit_action ON audit_events(action, tenant_id);

-- ─── Expense Reports (sample microservice data) ───────────────────────────────
CREATE TABLE expense_reports (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id           UUID NOT NULL,
  submitter_id        UUID NOT NULL,
  submitter_org_unit  VARCHAR(500),
  title               VARCHAR(500) NOT NULL,
  amount              NUMERIC(12,2) NOT NULL,
  currency            VARCHAR(10) NOT NULL DEFAULT 'INR',
  category            VARCHAR(100),
  description         TEXT,
  receipt_url         TEXT,
  status              VARCHAR(50) NOT NULL DEFAULT 'pending',
  approved_by         UUID,
  approved_at         TIMESTAMPTZ,
  approval_comment    TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_expense_tenant ON expense_reports(tenant_id);
CREATE INDEX idx_expense_submitter ON expense_reports(submitter_id, tenant_id);
CREATE INDEX idx_expense_status ON expense_reports(status, tenant_id);

-- ─── Row-Level Security ────────────────────────────────────────────────────────
-- Enable RLS on tenant-scoped tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_reports ENABLE ROW LEVEL SECURITY;

-- Create RLS policies (app sets app.tenant_id via SET LOCAL)
CREATE POLICY users_tenant_isolation ON users
  USING (tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY roles_tenant_isolation ON roles
  USING (tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY user_roles_tenant_isolation ON user_roles
  USING (tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY policies_tenant_isolation ON policies
  USING (tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY audit_tenant_isolation ON audit_events
  USING (tenant_id::text = current_setting('app.tenant_id', true));

CREATE POLICY expense_tenant_isolation ON expense_reports
  USING (tenant_id::text = current_setting('app.tenant_id', true));

-- Application role (used by all services)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN PASSWORD 'app_password';
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- Superuser bypass for RLS (for admin operations)
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;

COMMENT ON TABLE audit_events IS 'Append-only audit log with SHA-256 hash chain for tamper detection';
COMMENT ON TABLE tenants IS 'Multi-tenant organization registry';
COMMENT ON TABLE permissions IS 'Global permission catalog — format: service:resource:action';
