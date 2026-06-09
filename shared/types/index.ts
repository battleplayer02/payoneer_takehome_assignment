// ─── Shared TypeScript Types ───────────────────────────────────────────────

export interface JwtPayload {
  sub: string;           // user ID
  tenant_id: string;     // tenant ID
  email: string;
  roles: string[];
  org_unit?: string;
  jti: string;           // JWT ID (for revocation)
  iat: number;
  exp: number;
  scope?: string;
  type: 'access' | 'refresh' | 'service';
}

export interface ServiceJwtPayload {
  sub: string;           // service name
  tenant_id?: string;
  service_name: string;
  scopes: string[];
  jti: string;
  iat: number;
  exp: number;
  type: 'service';
}

export interface Tenant {
  id: string;
  slug: string;
  display_name: string;
  plan: 'free' | 'pro' | 'enterprise';
  idp_config?: IdpConfig;
  created_at: Date;
}

export interface IdpConfig {
  type: 'saml' | 'oidc';
  metadata_url?: string;
  client_id?: string;
  client_secret?: string;
}

export interface User {
  id: string;
  tenant_id: string;
  email: string;
  password_hash?: string;
  status: 'active' | 'inactive' | 'suspended';
  mfa_enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Role {
  id: string;
  tenant_id: string;
  name: string;
  description?: string;
  is_system_role: boolean;
  parent_role_id?: string;
  created_at: Date;
}

export interface Permission {
  id: string;
  name: string;              // e.g. expense:report:approve
  description?: string;
  service: string;
  resource: string;
  action: string;
  created_at: Date;
}

export interface RolePermission {
  role_id: string;
  permission_id: string;
  granted_at: Date;
  granted_by: string;
}

export interface UserRole {
  id: string;
  user_id: string;
  role_id: string;
  tenant_id: string;
  valid_from?: Date;
  valid_until?: Date;
  granted_by: string;
  created_at: Date;
}

export interface Policy {
  id: string;
  tenant_id: string;
  name: string;
  rego_body: string;
  version: number;
  is_active: boolean;
  updated_at: Date;
}

export interface AuditEvent {
  id: string;
  tenant_id: string;
  principal_id: string;
  principal_type: 'user' | 'service';
  action: string;
  resource_type: string;
  resource_id?: string;
  decision: 'allow' | 'deny';
  matched_policy?: string;
  ip_addr?: string;
  request_id: string;
  metadata?: Record<string, unknown>;
  ts: Date;
  prev_hash?: string;
  hash: string;
}

// ─── Authorization ─────────────────────────────────────────────────────────

export interface AuthzInput {
  principal: {
    id: string;
    tenant_id: string;
    roles: string[];
    org_unit?: string;
    email?: string;
  };
  action: string;            // e.g. "expense:report:approve"
  resource: {
    type: string;
    id?: string;
    tenant_id: string;
    [key: string]: unknown;  // resource-specific attributes
  };
  context?: {
    ip?: string;
    timestamp?: string;
    [key: string]: unknown;
  };
}

export interface AuthzDecision {
  allow: boolean;
  reason: string;
  matched_policy?: string;
  decision_id: string;
}

// ─── API Responses ──────────────────────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  request_id?: string;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

// ─── Request augmentation ───────────────────────────────────────────────────

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
      tenant_id?: string;
      request_id?: string;
    }
  }
}
