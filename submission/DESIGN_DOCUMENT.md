# Access Control System — Design Document
### Multi-Tenant Microservices Authorization Platform

**Author:** Himanshu Shekhar · hshekhar566@gmail.com  
**GitHub:** https://github.com/battleplayer02/access-control-system  
**Date:** June 2026

---

## Table of Contents

1. [Problem Statement & Scope](#1-problem-statement--scope)
2. [Assumptions](#2-assumptions)
3. [Functional Requirements](#3-functional-requirements)
4. [Non-Functional Requirements](#4-non-functional-requirements)
5. [High-Level Architecture](#5-high-level-architecture)
6. [Authentication Flow](#6-authentication-flow)
7. [Authorization Flow](#7-authorization-flow)
8. [Multi-Tenant Isolation Strategy](#8-multi-tenant-isolation-strategy)
9. [Access Control Model (RBAC + ABAC)](#9-access-control-model-rbac--abac)
10. [Service-to-Service Security](#10-service-to-service-security)
11. [Data Model & Schema](#11-data-model--schema)
12. [API Reference](#12-api-reference)
13. [Audit & Compliance](#13-audit--compliance)
14. [Scalability & Reliability](#14-scalability--reliability)
15. [Security Considerations](#15-security-considerations)
16. [Operational Concerns](#16-operational-concerns)
17. [Tradeoffs & Alternatives](#17-tradeoffs--alternatives)
18. [What's Not Implemented (Scope Decisions)](#18-whats-not-implemented-scope-decisions)

---

## 1. Problem Statement & Scope

Design and implement an **enterprise-grade access control system** for a multi-tenant SaaS platform that supports:

- User Management, Expense Management, Payroll, Reporting, Workflow, Notification, Invoice Management
- Thousands of tenants, millions of users, high request throughput
- Fine-grained, context-aware access control
- Immutable audit trails
- Dynamic policy management without redeployment

**Scope of this implementation:** Full working system with all 7 microservices, JWT-based auth, RBAC+ABAC via OPA, multi-tenant PostgreSQL with RLS, hash-chained audit log, and a React admin UI.

---

## 2. Assumptions

| # | Assumption | Rationale |
|---|-----------|-----------|
| A1 | Tenants are organizations, not individual users | Enterprise SaaS model (B2B) |
| A2 | Each tenant manages its own users and roles | No cross-tenant user sharing required |
| A3 | Synchronous authorization is acceptable for initial implementation | Async authz adds complexity; p99 < 10ms is achievable with local PDP |
| A4 | JWT expiry of 1 hour is acceptable | Balance between security (short-lived) and UX (no frequent re-auth) |
| A5 | RS256 asymmetric signing (auto-generated keys in dev) | Production would use Vault/HSM for key management |
| A6 | PostgreSQL is the primary store (not separate DB per tenant) | Shared DB with RLS provides good isolation at lower operational cost |
| A7 | New services (Payroll, Reporting, etc.) use stub data | Business logic is out of scope; the authz pattern is the deliverable |
| A8 | OPA policy evaluation is synchronous and co-located | Sidecar pattern keeps latency <5ms |
| A9 | A single org hierarchy depth is sufficient for ABAC | Deep trees add recursive complexity; manager → direct-report is the common case |
| A10 | No SSO/SAML in scope for MVP | Enterprise IdP federation is a phase-2 feature |

---

## 3. Functional Requirements

### 3.1 Authentication
- FR-1: Users authenticate with email + password within a tenant context
- FR-2: System issues RS256-signed JWT access tokens (1h) and refresh tokens (7d)
- FR-3: Tokens can be revoked before expiry (logout, security events)
- FR-4: Refresh tokens rotate on use with reuse detection
- FR-5: Public keys exposed via JWKS endpoint for microservice verification
- FR-6: Token introspection endpoint (RFC 7662) for legacy service compatibility

### 3.2 Authorization
- FR-7: RBAC — roles assigned to users, permissions assigned to roles
- FR-8: Role hierarchy — child roles inherit parent role permissions
- FR-9: ABAC — context-aware policies (org unit, resource ownership, temporal)
- FR-10: Policy-as-code via OPA Rego — updatable without redeployment
- FR-11: Every authorization decision logged to tamper-evident audit trail
- FR-12: Fail-closed — PDP unavailable → deny, never allow

### 3.3 Tenant Management
- FR-13: Platform operator can onboard new tenants
- FR-14: Each tenant gets seeded system roles, permissions, and admin user
- FR-15: Tenant admins manage users, roles, and policies within their tenant only
- FR-16: Complete data isolation — tenant A cannot see tenant B's data

### 3.4 Audit & Compliance
- FR-17: All authentication and authorization events logged
- FR-18: Audit log is append-only with SHA-256 hash-chaining (tamper-evident)
- FR-19: Hash chain integrity verifiable via API
- FR-20: Audit events queryable by tenant, principal, action, decision, time range

### 3.5 Dynamic Policy Management
- FR-21: Tenant-specific ABAC policies stored in DB and pushed to OPA
- FR-22: Permission assignments mutable at runtime without restart

---

## 4. Non-Functional Requirements

| NFR | Target | How Achieved |
|-----|--------|--------------|
| Authorization latency (p99) | < 10ms | Local PDP sidecar, in-memory policy cache |
| Token verification latency | < 2ms | JWKS public key cached 1h |
| Availability | 99.9% | Health checks, restart policies, stateless services |
| Tenant isolation | Zero-leakage | JWT claims + PostgreSQL RLS + OPA tenant guard |
| Audit integrity | Cryptographic | SHA-256 hash-chain, append-only table |
| Token security | Industry-standard | RS256, 1h expiry, jti revocation list |
| Horizontal scalability | Stateless services | No server-side session, all state in DB/Redis |
| Throughput | ~10k req/s per service | Stateless + connection pool + Redis cache |

---

## 5. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         CLIENT LAYER                                     │
│                    React SPA (nginx :3000)                                │
└─────────────────────┬────────────────────────────────────────────────────┘
                       │ HTTP (proxied by nginx)
        ┌──────────────┼──────────────────────────────────┐
        │              │                                  │
        ▼              ▼                                  ▼
┌──────────────┐ ┌──────────────┐               ┌─────────────────────────┐
│ auth-service │ │ permission-  │               │   DOMAIN MICROSERVICES  │
│    :3001     │ │ service :3002│               │                         │
│              │ │              │               │  expense-service  :3003 │
│ • JWT issue  │ │ • Roles CRUD │               │  payroll-service  :3004 │
│ • OAuth2     │ │ • Perms CRUD │               │  reporting-svc    :3007 │
│ • JWKS       │ │ • User-roles │               │  workflow-service :3008 │
│ • Tenants    │ │ • ABAC policy│               │  notification-svc :3009 │
│ • Revocation │ │ • Hierarchy  │               │  invoice-service  :3010 │
└──────┬───────┘ └──────┬───────┘               └───────────┬─────────────┘
       │                │                                    │
       │     ┌──────────┘                                    │
       │     │                    ┌──────────────────────────┘
       ▼     ▼                    ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                         CORE INFRASTRUCTURE                               │
│                                                                           │
│  ┌─────────────────┐   ┌───────────────┐   ┌──────────────────────────┐  │
│  │  pdp-sidecar    │   │ audit-service │   │     PostgreSQL :5432     │  │
│  │     :3005       │   │    :3006      │   │                          │  │
│  │                 │   │               │   │  • Users, Tenants        │  │
│  │ • OPA wrapper   │   │ • Hash-chain  │   │  • Roles, Permissions    │  │
│  │ • Policy cache  │   │   audit log   │   │  • User-Roles (temporal) │  │
│  │ • RBAC eval     │   │ • Integrity   │   │  • ABAC Policies (Rego)  │  │
│  │ • ABAC eval     │   │   verification│   │  • Expense Reports       │  │
│  └────────┬────────┘   └───────────────┘   │  • Org Hierarchy         │  │
│           │                                │  • Audit Events          │  │
│           ▼                                │  Row-Level Security (RLS)│  │
│  ┌─────────────────┐                       └──────────────────────────┘  │
│  │    OPA :8181    │                                                      │
│  │  Rego policies  │   ┌───────────────┐                                 │
│  │  per tenant     │   │  Redis :6379  │                                 │
│  └─────────────────┘   │               │                                 │
│                        │ • Token revoc │                                 │
│                        │ • JWKS cache  │                                 │
│                        │ • Refresh tkn │                                 │
│                        └───────────────┘                                 │
└──────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Owns |
|-----------|---------------|------|
| auth-service | Identity, token lifecycle | User records, JWT keys, refresh tokens |
| permission-service | RBAC/ABAC management | Roles, permissions, user-role assignments, policies |
| pdp-sidecar | Authorization decisions | OPA policy evaluation, decision logging |
| audit-service | Immutable audit log | Hash-chained event store |
| Domain services | Business logic | Domain-specific data, uses auth-sdk middleware |
| OPA | Policy evaluation engine | Rego policy bundles |
| PostgreSQL | Primary data store | All persistent data, Row-Level Security |
| Redis | Ephemeral state | Token revocation list, session cache |

---

## 6. Authentication Flow

### 6.1 Login (Password Grant)

```
Client                  nginx            auth-service         PostgreSQL       Redis
  │                       │                   │                    │              │
  │ POST /api/auth/       │                   │                    │              │
  │ auth/token            │                   │                    │              │
  │ {email, password,     │                   │                    │              │
  │  tenant_id,           ├──────────────────►│                    │              │
  │  grant_type:password} │                   │                    │              │
  │                       │                   │ SELECT user WHERE  │              │
  │                       │                   │ email=? AND        │              │
  │                       │                   │ tenant_id=?        │              │
  │                       │                   ├───────────────────►│              │
  │                       │                   │◄───────────────────┤              │
  │                       │                   │                    │              │
  │                       │                   │ bcrypt.compare()   │              │
  │                       │                   │ password_hash      │              │
  │                       │                   │                    │              │
  │                       │                   │ Generate JWT:      │              │
  │                       │                   │ {sub, tenant_id,   │              │
  │                       │                   │  email, roles,     │              │
  │                       │                   │  org_unit, jti,    │              │
  │                       │                   │  exp: now+3600}    │              │
  │                       │                   │                    │              │
  │                       │                   │ Store refresh_tkn  │              │
  │                       │                   ├────────────────────┼─────────────►│
  │                       │                   │                    │              │
  │◄──────────────────────┤◄──────────────────┤                    │              │
  │ {access_token,        │                   │                    │              │
  │  refresh_token,       │                   │                    │              │
  │  expires_in: 3600}    │                   │                    │              │
```

### 6.2 Token Refresh

```
Client              auth-service              Redis
  │                      │                      │
  │ POST /auth/token     │                      │
  │ {grant_type:         │                      │
  │  refresh_token,      │                      │
  │  refresh_token: X}   │                      │
  │─────────────────────►│                      │
  │                      │ GET refresh:X        │
  │                      │─────────────────────►│
  │                      │◄─────────────────────│
  │                      │                      │
  │                      │ If not found → 401   │
  │                      │ If found:            │
  │                      │  DEL refresh:X       │ ← single-use rotation
  │                      │  SET refresh:Y       │ ← new token
  │                      │─────────────────────►│
  │                      │                      │
  │◄─────────────────────│                      │
  │ {new access_token,   │                      │
  │  new refresh_token}  │                      │
```

### 6.3 Token Revocation

```
Client              auth-service              Redis
  │                      │                      │
  │ POST /auth/revoke    │                      │
  │ Authorization:       │                      │
  │  Bearer {token}      │                      │
  │─────────────────────►│                      │
  │                      │ decode(token) → jti  │
  │                      │ SET revoked:{jti}    │
  │                      │  EX token.exp        │ ← TTL matches token expiry
  │                      │─────────────────────►│
  │                      │                      │
  │◄─────────────────────│                      │
  │ {success: true}      │                      │
```

### 6.4 JWT Structure

```json
// Header
{
  "alg": "RS256",
  "typ": "JWT",
  "kid": "key-1749014416977"
}

// Payload
{
  "sub": "68e5b981-9c74-4aea-b72b-1343f4f891bc",
  "tenant_id": "e1a11440-da84-4a55-8d4b-0b2aa578ad6d",
  "email": "admin@demo-corp.com",
  "roles": ["tenant-admin"],
  "org_unit": "finance",
  "jti": "8e277846-528e-4ffb-9163-5c15ae44d12d",
  "scope": "openid profile",
  "type": "access",
  "iat": 1749014629,
  "exp": 1749018229,
  "aud": "access-control-system",
  "iss": "http://localhost:3001"
}
```

---

## 7. Authorization Flow

### 7.1 Request Authorization Flow

```
Client          Domain Service          PDP Sidecar          OPA           Audit Service
  │                   │                      │                 │                 │
  │ HTTP + Bearer     │                      │                 │                 │
  │ token             │                      │                 │                 │
  │──────────────────►│                      │                 │                 │
  │                   │                      │                 │                 │
  │                   │ 1. authenticate()    │                 │                 │
  │                   │    verify JWT        │                 │                 │
  │                   │    (JWKS cache)      │                 │                 │
  │                   │                      │                 │                 │
  │                   │ 2. requirePermission │                 │                 │
  │                   │    ('expense:report: │                 │                 │
  │                   │     approve')        │                 │                 │
  │                   │                      │                 │                 │
  │                   │ POST /authorize      │                 │                 │
  │                   │ {principal: {id,     │                 │                 │
  │                   │   tenant_id, roles,  │                 │                 │
  │                   │   org_unit},         │                 │                 │
  │                   │  action: 'expense:  │                 │                 │
  │                   │   report:approve',  │                 │                 │
  │                   │  resource: {type,   │                 │                 │
  │                   │   tenant_id,        │                 │                 │
  │                   │   submitter_id},    │                 │                 │
  │                   │  context: {ip, ts}} │                 │                 │
  │                   │─────────────────────►                 │                 │
  │                   │                      │                 │                 │
  │                   │                      │ POST /v1/data/  │                 │
  │                   │                      │ tenants/{tid}/  │                 │
  │                   │                      │ authz/allow     │                 │
  │                   │                      │ {input: ...}    │                 │
  │                   │                      │────────────────►│                 │
  │                   │                      │◄────────────────│                 │
  │                   │                      │ {result: true}  │                 │
  │                   │                      │                 │                 │
  │                   │                      │ (async, fire-and-forget)          │
  │                   │                      │───────────────────────────────────►
  │                   │                      │ POST /internal/events             │
  │                   │                      │ {tenant_id, principal_id,         │
  │                   │                      │  action, decision: 'allow',       │
  │                   │                      │  matched_policy, ip}              │
  │                   │                      │                                   │
  │                   │◄─────────────────────│                 │                 │
  │                   │ {allow: true,        │                 │                 │
  │                   │  reason: 'rbac',     │                 │                 │
  │                   │  decision_id}        │                 │                 │
  │                   │                      │                 │                 │
  │                   │ Execute handler      │                 │                 │
  │◄──────────────────│                      │                 │                 │
  │ 200 OK + data     │                      │                 │                 │
```

### 7.2 Authorization Decision Logic

```
                    ┌──────────────────────────────┐
                    │   Authorization Request       │
                    │  {principal, action, resource}│
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │  1. Tenant Guard              │
                    │  principal.tenant_id ==       │
                    │  resource.tenant_id?          │
                    └──────────────┬───────────────┘
                               NO  │  YES
                    ┌──────────────▼───────────────┐
                    │  2. Admin Wildcard            │
                    │  'tenant-admin' in roles?     │
                    └──────────────┬───────────────┘
                               YES │  NO
                    ┌──────────────▼───────────────┐
                    │  3. RBAC Check                │
                    │  Any role has permission      │
                    │  matching action?             │
                    │  (via role_permissions table  │
                    │   + recursive hierarchy CTE)  │
                    └──────────────┬───────────────┘
                          NOT YET  │  YES
                    ┌──────────────▼───────────────┐
                    │  4. ABAC Rules                │
                    │  • Expense approve:           │
                    │    manager + direct-report?   │
                    │  • Payroll read:              │
                    │    same org_unit?             │
                    │  • Temporal: valid_until OK?  │
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │  5. Explicit Deny             │
                    │  Auditor attempting write?    │
                    │  → DENY (overrides allow)     │
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────▼───────────────┐
                    │  DECISION: allow / deny       │
                    │  → Log to audit chain         │
                    │  → Return to caller           │
                    └──────────────────────────────┘
```

---

## 8. Multi-Tenant Isolation Strategy

### 8.1 Four-Layer Isolation

```
Layer 1: JWT Claims
┌────────────────────────────────────────────────┐
│ Every token carries tenant_id                  │
│ Services validate: JWT.tenant_id == request    │
│ Header X-Tenant-ID mismatch → 403             │
└────────────────────────────────────────────────┘
                        │
Layer 2: PostgreSQL Row-Level Security
┌────────────────────────────────────────────────┐
│ All tables: tenant_id column + FK              │
│ SET LOCAL app.tenant_id = '{uuid}' per query   │
│ RLS policy: tenant_id = current_setting(...)   │
│ Even if app bug leaks query → DB filters it    │
└────────────────────────────────────────────────┘
                        │
Layer 3: OPA Policy Namespacing
┌────────────────────────────────────────────────┐
│ Policies loaded at: /tenants/{tenant_id}/authz │
│ Each evaluation: tenant_id guard in every rule │
│ Tenant cannot influence another tenant's policy│
└────────────────────────────────────────────────┘
                        │
Layer 4: API Validation
┌────────────────────────────────────────────────┐
│ All endpoints require tenant_id in JWT         │
│ Resources validated to belong to tenant        │
│ Cross-tenant resource access → 403            │
└────────────────────────────────────────────────┘
```

### 8.2 Tenant Onboarding Flow

```
Platform Admin → POST /auth/tenants
                  {slug, display_name, plan, admin_email, admin_password}
                  ↓
                  BEGIN TRANSACTION
                    INSERT INTO tenants (id, slug, display_name, plan)
                    INSERT INTO roles (6 system roles per tenant)
                    SET role hierarchy (finance-analyst → manager)
                    INSERT INTO permissions (14 global permissions)
                    INSERT INTO role_permissions (mapped per role)
                    INSERT INTO users (admin user with tenant-admin role)
                  COMMIT
                  ↓
                  Returns: {tenant_id, admin_user_id}
```

### 8.3 Isolation Threat Model

| Threat | Mitigation |
|--------|-----------|
| Tenant A queries Tenant B's data via SQL | RLS enforced at DB layer; app.tenant_id required |
| Token from Tenant A used against Tenant B API | JWT tenant_id validated; header mismatch → 403 |
| Tenant admin elevates to platform admin | tenant-admin role scoped to tenant; no super_admin role in JWT |
| ABAC policy injection via policy API | Rego stored in DB per tenant; loaded in separate bundle namespace |
| Audit log tampering | Hash-chain: SHA-256(prev_hash + event_data); any modification breaks chain |

---

## 9. Access Control Model (RBAC + ABAC)

### 9.1 Role Hierarchy

```
              tenant-admin
             (all permissions)
                    │
         ┌──────────┴────────────┐
         │                       │
  finance-manager            payroll-manager
  (approve, export)          (salary:read,
         │                    payroll:run)
         │
  finance-analyst
  (read, dashboard)
         │
      employee
  (submit own expenses,
   view own profile)

  auditor (separate branch)
  (all :read permissions, explicit deny on writes)
```

### 9.2 Permission Matrix

| Permission | employee | finance-analyst | finance-manager | payroll-manager | auditor | tenant-admin |
|-----------|----------|----------------|----------------|----------------|---------|-------------|
| expense:report:read | ✅ | ✅ (inherited) | ✅ (inherited) | ❌ | ✅ | ✅ |
| expense:report:create | ✅ | ✅ (inherited) | ✅ (inherited) | ❌ | ❌ | ✅ |
| expense:report:approve | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ |
| expense:report:delete | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| payroll:salary:read | ❌ | ❌ | ❌ | ✅ (own org_unit) | ✅ | ✅ |
| payroll:run:execute | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| reporting:dashboard:view | ❌ | ✅ | ✅ (inherited) | ❌ | ✅ | ✅ |
| reporting:report:export | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ |
| invoice:payment:read | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| invoice:payment:export | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ |
| workflow:task:read | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| workflow:task:approve | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| user:profile:read | ✅ | ✅ (inherited) | ✅ (inherited) | ✅ | ✅ | ✅ |
| user:profile:update | ✅ | ✅ (inherited) | ✅ (inherited) | ❌ | ❌ | ✅ |

### 9.3 ABAC Rules (Business Context)

#### Rule 1: Expense Approval — Direct Report Check
```
WHEN: action = "expense:report:approve"
WHO:  principal has "finance-manager" role
CHECK: principal is manager of expense submitter (org_hierarchy table)
       OR submitter's org_unit starts with manager's org_unit (fallback)
WHY:  Prevents a finance manager in Engineering approving a Finance team expense
```

#### Rule 2: Payroll Restriction — Own Org Unit
```
WHEN: action = "payroll:salary:read"
WHO:  principal has "payroll-manager" role
CHECK: resource.org_unit == principal.org_unit
WHY:  Payroll managers should only see salaries in their department
```

#### Rule 3: Temporal Access — Contractor/Temp Access
```
WHEN: Any permission check
EXTRA: If context.valid_until is present
CHECK: current_timestamp < context.valid_until
WHY:  Contractor access that automatically expires; no manual revocation needed
```

#### Rule 4: Auditor Read-Only Enforcement
```
WHEN: Any action attempted by "auditor" role
DENY IF: action does NOT end with ":read" or ":view"
WHY:  Explicit deny ensures auditors can never write even if new permissions are added
```

### 9.4 Role Hierarchy Implementation

Permission inheritance uses a **recursive CTE** in PostgreSQL:

```sql
WITH RECURSIVE role_hierarchy AS (
  -- Base: roles directly assigned to user
  SELECT r.id, r.parent_role_id
  FROM user_roles ur JOIN roles r ON r.id = ur.role_id
  WHERE ur.user_id = $1 AND ur.tenant_id = $2
    AND (ur.valid_until IS NULL OR ur.valid_until > NOW())
  UNION
  -- Recursive: parent roles
  SELECT r2.id, r2.parent_role_id
  FROM roles r2 JOIN role_hierarchy rh ON r2.id = rh.parent_role_id
)
SELECT DISTINCT p.id, p.name, p.service, p.resource, p.action
FROM role_hierarchy rh
JOIN role_permissions rp ON rp.role_id = rh.id
JOIN permissions p ON p.id = rp.permission_id
ORDER BY p.name
```

---

## 10. Service-to-Service Security

### 10.1 Current Implementation

All domain services validate JWTs issued by auth-service. Inter-service calls (e.g., expense-service → audit-service) use the same JWT from the original user request propagated as the Bearer token.

```
User Request
    │
    │ Bearer {user_jwt}
    ▼
expense-service
    │
    │ JWT validation: verify RS256 signature against JWKS
    │ tenant_id extracted from claims
    │
    ▼
PDP Sidecar ← POST /authorize (no auth required; internal network only)
    │
    ▼
audit-service ← POST /internal/events (internal network only)
```

### 10.2 Production Recommendation (Not Implemented)

For production, service-to-service calls should use **mutual TLS + service JWT**:

```
expense-service                     auth-service
     │                                   │
     │ POST /auth/token                  │
     │ {grant_type: client_credentials,  │
     │  client_id: expense-service,      │
     │  client_secret: ${SECRET}}        │
     │──────────────────────────────────►│
     │                                   │
     │◄──────────────────────────────────│
     │ {service_token, expires_in: 300}  │
     │                                   │
     │                              audit-service
     │ POST /internal/events             │
     │ Authorization: Bearer {svc_token} │
     │ X-Original-User: {user_sub}       │
     │──────────────────────────────────►│
     │                                   │
     │ audit-service validates:          │
     │  1. service_token is valid JWT    │
     │  2. sub == "expense-service"      │
     │  3. scope includes audit:write    │
```

**Why not implemented:** Requires service account registry, client credential management, and adds latency. For the scope of this assignment, network-level isolation (Docker network) is acceptable.

---

## 11. Data Model & Schema

### 11.1 Entity Relationship Overview

```
tenants ──< users ──< user_roles >── roles ──< role_permissions >── permissions
   │                      │                        │
   │                  org_hierarchy            policies (Rego)
   │                      │
   └──< expense_reports    │
   │                      │
   └──< audit_events ◄────┘ (principal_id references users.id)
```

### 11.2 Core Tables

```sql
-- Multi-tenant registry
CREATE TABLE tenants (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT UNIQUE NOT NULL,          -- URL-safe identifier
  display_name TEXT NOT NULL,
  plan         TEXT DEFAULT 'free',           -- free | pro | enterprise
  idp_config   JSONB,                         -- future: SAML/OIDC config
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- Per-tenant users
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID REFERENCES tenants(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  org_unit      TEXT,                         -- e.g. "finance/ap", "engineering"
  mfa_enabled   BOOLEAN DEFAULT false,
  status        TEXT DEFAULT 'active',        -- active | suspended | deleted
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(email, tenant_id)
);

-- Per-tenant roles with optional parent (hierarchy)
CREATE TABLE roles (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID REFERENCES tenants(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  description    TEXT,
  is_system_role BOOLEAN DEFAULT false,
  parent_role_id UUID REFERENCES roles(id),  -- NULL = root role
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(name, tenant_id)
);

-- Global permission catalog (service:resource:action)
CREATE TABLE permissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT UNIQUE NOT NULL,           -- e.g. "expense:report:approve"
  service     TEXT NOT NULL,                  -- "expense"
  resource    TEXT NOT NULL,                  -- "report"
  action      TEXT NOT NULL,                  -- "approve"
  description TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Role → permission assignments
CREATE TABLE role_permissions (
  role_id       UUID REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
  granted_by    TEXT NOT NULL DEFAULT 'system',
  granted_at    TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY(role_id, permission_id)
);

-- User → role assignments (temporal: can expire)
CREATE TABLE user_roles (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  role_id    UUID REFERENCES roles(id) ON DELETE CASCADE,
  tenant_id  UUID REFERENCES tenants(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL,
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,                   -- NULL = never expires
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Per-tenant ABAC policies (Rego source stored in DB, pushed to OPA)
CREATE TABLE policies (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID REFERENCES tenants(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  rego_body  TEXT NOT NULL,
  version    INTEGER DEFAULT 1,
  is_active  BOOLEAN DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Append-only, hash-chained audit log
CREATE TABLE audit_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  principal_id   UUID NOT NULL,
  principal_type TEXT DEFAULT 'user',
  action         TEXT NOT NULL,               -- e.g. "expense:report:approve"
  resource_type  TEXT NOT NULL,
  resource_id    UUID,
  decision       TEXT NOT NULL CHECK (decision IN ('allow','deny')),
  matched_policy TEXT,
  ip_addr        INET,
  request_id     UUID,
  metadata       JSONB,
  ts             TIMESTAMPTZ DEFAULT NOW(),
  prev_hash      TEXT,                        -- hash of previous event
  hash           TEXT NOT NULL               -- SHA-256(prev_hash + event_data)
);

-- Organizational hierarchy for ABAC direct-report check
CREATE TABLE org_hierarchy (
  manager_id UUID REFERENCES users(id) ON DELETE CASCADE,
  report_id  UUID REFERENCES users(id) ON DELETE CASCADE,
  tenant_id  UUID REFERENCES tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY(manager_id, report_id, tenant_id)
);

-- Domain: Expense reports (sample microservice data)
CREATE TABLE expense_reports (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID REFERENCES tenants(id),
  submitter_id       UUID REFERENCES users(id),
  submitter_org_unit TEXT,
  title              TEXT,
  amount             NUMERIC(12,2) NOT NULL,
  currency           TEXT DEFAULT 'INR',
  category           TEXT,
  description        TEXT,
  receipt_url        TEXT,
  status             TEXT DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  approved_by        UUID REFERENCES users(id),
  approved_at        TIMESTAMPTZ,
  approval_comment   TEXT,
  created_at         TIMESTAMPTZ DEFAULT NOW()
);
```

### 11.3 Row-Level Security

```sql
-- Enable RLS on all tenant-scoped tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

-- Policy: app sets tenant context before each query
CREATE POLICY tenant_isolation ON users
  USING (tenant_id = current_setting('app.tenant_id', true)::UUID);

-- Application code: SET LOCAL app.tenant_id = '{uuid}' in each transaction
```

---

## 12. API Reference

### 12.1 Auth Service (:3001)

#### POST /auth/token
```bash
# Password grant
curl -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "password",
    "email": "admin@demo-corp.com",
    "password": "Admin@1234",
    "tenant_id": "e1a11440-da84-4a55-8d4b-0b2aa578ad6d"
  }'

# Response
{
  "success": true,
  "data": {
    "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6...",
    "refresh_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6...",
    "token_type": "Bearer",
    "expires_in": 3600,
    "scope": "openid profile"
  }
}
```

#### POST /auth/revoke
```bash
curl -X POST http://localhost:3001/auth/revoke \
  -H "Authorization: Bearer {token}"

# Response
{ "success": true, "data": { "message": "Token revoked" } }
```

#### GET /auth/.well-known/jwks.json
```bash
curl http://localhost:3001/auth/.well-known/jwks.json

# Response
{
  "keys": [{
    "kty": "RSA",
    "kid": "key-1749014416977",
    "use": "sig",
    "alg": "RS256",
    "n": "...",
    "e": "AQAB"
  }]
}
```

#### POST /auth/tenants
```bash
curl -X POST http://localhost:3001/auth/tenants \
  -H "Content-Type: application/json" \
  -d '{
    "slug": "acme-corp",
    "display_name": "Acme Corporation",
    "plan": "pro",
    "admin_email": "admin@acme.com",
    "admin_password": "Secure@1234"
  }'

# Response
{
  "success": true,
  "data": {
    "tenant_id": "uuid",
    "slug": "acme-corp",
    "admin_user_id": "uuid"
  }
}
```

### 12.2 Permission Service (:3002)

#### GET /v1/roles?tenant_id=
```bash
curl -H "Content-Type: application/json" \
  "http://localhost:3002/v1/roles?tenant_id=e1a11440-..."

# Response: 6 system roles with parent hierarchy
{
  "success": true,
  "data": [
    { "id": "...", "name": "tenant-admin", "is_system_role": true, "parent_role_id": null },
    { "id": "...", "name": "finance-manager", "is_system_role": true, "parent_role_id": "finance-analyst-id" }
  ]
}
```

#### POST /v1/users/:id/roles (Assign Role)
```bash
curl -X POST http://localhost:3002/v1/users/{user_id}/roles \
  -H "Content-Type: application/json" \
  -d '{
    "role_id": "finance-manager-role-id",
    "tenant_id": "e1a11440-...",
    "valid_until": "2026-12-31T23:59:59Z"
  }'
```

#### GET /v1/users/:id/effective-permissions
```bash
curl "http://localhost:3002/v1/users/{user_id}/effective-permissions?tenant_id=..."

# Returns all permissions including inherited via role hierarchy
{
  "success": true,
  "data": [
    { "id": "...", "name": "expense:report:approve", "service": "expense", "resource": "report", "action": "approve" },
    { "id": "...", "name": "expense:report:create", "service": "expense", "resource": "report", "action": "create" }
  ]
}
```

### 12.3 PDP Sidecar (:3005)

#### POST /authorize
```bash
curl -X POST http://localhost:3005/authorize \
  -H "Content-Type: application/json" \
  -d '{
    "principal": {
      "id": "user-uuid",
      "tenant_id": "tenant-uuid",
      "roles": ["finance-manager"],
      "org_unit": "finance"
    },
    "action": "expense:report:approve",
    "resource": {
      "type": "report",
      "tenant_id": "tenant-uuid",
      "submitter_id": "alice-uuid",
      "submitter_org_unit": "finance/ap"
    },
    "context": {
      "ip": "10.0.0.1",
      "timestamp": "2026-06-09T14:00:00Z"
    }
  }'

# Allow response
{
  "allow": true,
  "reason": "abac_direct_report",
  "decision_id": "uuid"
}

# Deny response
{
  "allow": false,
  "reason": "rbac_no_permission",
  "decision_id": "uuid"
}
```

### 12.4 Audit Service (:3006)

#### GET /v1/audit
```bash
curl "http://localhost:3006/v1/audit?tenant_id=e1a11440-...&page=1&limit=20&decision=deny"

{
  "success": true,
  "data": [
    {
      "id": "...",
      "principal_id": "user-uuid",
      "action": "payroll:salary:read",
      "resource_type": "salary",
      "decision": "deny",
      "matched_policy": "rbac_no_permission",
      "ip_addr": "172.23.0.1",
      "ts": "2026-06-09T14:05:00Z",
      "hash": "sha256..."
    }
  ],
  "meta": { "total": 42, "page": 1, "limit": 20 }
}
```

#### POST /v1/audit/verify
```bash
curl -X POST "http://localhost:3006/v1/audit/verify?tenant_id=e1a11440-..."

{
  "success": true,
  "data": {
    "valid": true,
    "checked": 42,
    "message": "Hash chain verified: 42 events checked, all valid"
  }
}
```

### 12.5 Standard Error Format

```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to perform this action",
    "details": {
      "reason": "rbac_no_permission",
      "action": "expense:report:approve"
    }
  }
}
```

**Error Codes:**
| Code | HTTP Status | Description |
|------|------------|-------------|
| MISSING_TOKEN | 401 | Authorization header absent |
| INVALID_TOKEN | 401 | Token invalid, expired, or revoked |
| TENANT_MISMATCH | 403 | Token tenant ≠ requested tenant |
| FORBIDDEN | 403 | Insufficient permissions |
| AUTHZ_UNAVAILABLE | 403 | PDP sidecar unreachable (fail-closed) |
| MISSING_TENANT | 400 | tenant_id not provided |
| MISSING_FIELDS | 400 | Required body fields absent |
| NOT_FOUND | 404 | Resource not found |
| INTERNAL_ERROR | 500 | Unexpected server error |

---

## 13. Audit & Compliance

### 13.1 Hash-Chain Integrity

Every audit event includes a cryptographic link to the previous event:

```
Event 1:  hash = SHA256("" + JSON(event_1_data))
Event 2:  hash = SHA256(hash_1 + JSON(event_2_data))
Event 3:  hash = SHA256(hash_2 + JSON(event_3_data))
...

If Event 2 is tampered:
  hash_2 changes
  Event 3's prev_hash check fails
  Verification API detects the breach
```

### 13.2 What Gets Logged

Every call through `requirePermission()` middleware logs:
- `tenant_id` — which tenant
- `principal_id` — who made the request
- `action` — what they tried to do (`expense:report:approve`)
- `resource_type` — on what type of resource
- `resource_id` — which specific resource
- `decision` — `allow` or `deny`
- `matched_policy` — which OPA rule triggered
- `ip_addr` — originating IP address
- `request_id` — distributed tracing ID
- `ts` — timestamp

### 13.3 Compliance Mapping

| Compliance Requirement | Implementation |
|------------------------|---------------|
| SOC 2 CC6.1 — Logical access controls | RBAC + ABAC; roles documented; access reviews via effective-permissions API |
| SOC 2 CC6.3 — Access removal | Role revocation API; token blocklist; session termination |
| GDPR Art. 17 — Right to erasure | User soft-delete via status='deleted'; audit log anonymizes PII on erasure request |
| GDPR Art. 25 — Privacy by design | Minimal JWT claims; tenant data never cross-tenant |
| ISO 27001 A.9 — Access control | Documented role matrix; separation of duties; auditor role cannot write |

---

## 14. Scalability & Reliability

### 14.1 Horizontal Scaling

| Service | Stateful? | Scale Strategy |
|---------|----------|----------------|
| auth-service | No (Redis for state) | Add replicas; Redis cluster for revocation list |
| permission-service | No | Add replicas; read-heavy, DB connection pool |
| pdp-sidecar | No (policy in memory) | One instance per service pod (sidecar pattern) |
| audit-service | No | Add replicas; writes go to same append-only table |
| domain services | No | Add replicas freely |
| PostgreSQL | Yes (primary write) | Read replicas for query scaling; partition by tenant_id |
| Redis | Yes | Cluster mode; replicate revocation list |
| OPA | No (policy in memory) | Stateless; scale freely |

### 14.2 Performance Optimizations Implemented

| Optimization | Location | Benefit |
|-------------|---------|---------|
| JWKS public key cache (1h TTL) | shared/auth-sdk | Avoids auth-service call on every request |
| OPA policy bundle in-memory cache | pdp-sidecar | Sub-millisecond policy evaluation |
| Async audit emission (fire-and-forget) | shared/auth-sdk | Authorization latency unaffected by audit write |
| PostgreSQL connection pool (max 20) | shared/database | Reuses connections; avoids TCP overhead |
| Recursive CTE for permission inheritance | permission-service | Single DB query replaces N role hierarchy traversals |
| RLS at DB layer (not app layer) | PostgreSQL | No per-query WHERE tenant_id = ? needed |

### 14.3 Failure Modes & Mitigations

| Failure | Behavior | Recovery |
|---------|---------|---------|
| PDP sidecar down | Fail-closed → 403 all requests | Service restarts automatically; 30s health check |
| auth-service down | JWKS cached; auth still works for 1h | Cached keys; service auto-restarts |
| Redis down | Token revocation unavailable | Tokens still expire naturally; revocation delayed |
| PostgreSQL down | All services fail | Postgres has health check; services retry; restart policy |
| OPA down | PDP sidecar uses fallback policy | Conservative fallback; allows admin, denies unknown |
| Audit service down | Audit events dropped (fire-and-forget) | Non-critical path; service restarts |

---

## 15. Security Considerations

### 15.1 Token Security

| Measure | Implementation |
|---------|---------------|
| Asymmetric signing (RS256) | Private key never leaves auth-service; all others use public key |
| Short expiry (1h access token) | Limits blast radius if token leaked |
| Single-use refresh tokens | Rotation + reuse detection via Redis |
| jti revocation | Redis blocklist with TTL matching token expiry |
| Audience enforcement | `aud: "access-control-system"` validated |
| Issuer enforcement | `iss: "http://auth-service:3001"` validated |

### 15.2 Password Security

- bcrypt hash with cost factor 12
- No plaintext password ever stored or logged
- Passwords transmitted only over HTTPS (TLS in production)

### 15.3 Database Security

- All tenant data behind Row-Level Security
- Parameterized queries throughout (no SQL injection risk)
- Application connects with limited-privilege role
- No superuser privileges for application code

### 15.4 HTTP Security Headers (via Helmet.js)

```
Content-Security-Policy: default-src 'self'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Strict-Transport-Security: max-age=15552000
X-XSS-Protection: 0
```

### 15.5 What's Not Implemented (Honest Gaps)

| Gap | Risk | Production Mitigation |
|-----|------|----------------------|
| No rate limiting on /auth/token | Brute-force password attacks | nginx rate_limit_zone; WAF rules |
| No MFA (field exists, not implemented) | Credential theft → full account access | TOTP implementation; enforce for admins |
| No mTLS between services | Internal network sniffer attack | Istio service mesh; or Vault PKI |
| No service-to-service JWT | Any service can call internal endpoints | client_credentials grant; IP whitelist |
| Keys in environment variables | Dev convenience only | Vault, AWS KMS, or GCP Secret Manager in prod |
| No input validation framework | Injection edge cases | Zod schema validation on all endpoints |

---

## 16. Operational Concerns

### 16.1 Observability Stack (Recommended)

```
Services → structured JSON logs → Loki/CloudWatch
         → Prometheus metrics  → Grafana dashboards
         → OpenTelemetry traces → Jaeger/Tempo

Key metrics:
  - auth_token_issuance_total (counter)
  - authz_decisions_total{decision="allow|deny"} (counter)
  - authz_latency_ms (histogram, p50/p95/p99)
  - audit_events_written_total (counter)
  - jwks_cache_hits_total vs. jwks_cache_misses_total
  - db_connection_pool_wait_ms (histogram)
```

### 16.2 Debugging Authorization Failures

When a user reports "403 Forbidden":

1. Find request_id from error response
2. Query audit log: `GET /v1/audit?tenant_id=X&request_id=Y`
3. See: `decision=deny, matched_policy=rbac_no_permission`
4. Check user's effective permissions: `GET /v1/users/{id}/effective-permissions`
5. Verify role assignments: `GET /v1/users/{id}/roles`
6. If temporal issue: check `valid_until` on user_roles record

### 16.3 Key Rotation Procedure

```bash
# 1. Generate new key pair (without restarting)
# 2. Add new key to JWKS endpoint (with new kid)
# 3. auth-service starts signing new tokens with new kid
# 4. Old tokens still valid (JWKS returns both keys)
# 5. After max_token_age (1h), all tokens are new key
# 6. Remove old key from JWKS
```

### 16.4 Policy Update Procedure

```bash
# Update ABAC policy for a tenant
curl -X POST http://localhost:3002/v1/policies \
  -H "Content-Type: application/json" \
  -d '{
    "tenant_id": "...",
    "name": "expense-approval-policy",
    "rego_body": "package tenants.{tenant_id}.authz\n..."
  }'
# permission-service stores in DB and calls:
# POST /internal/reload-policy/{tenant_id}
# pdp-sidecar fetches latest policy from DB and updates OPA
```

---

## 17. Tradeoffs & Alternatives

### 17.1 PDP Sidecar vs. Centralized Authorization Service

| Approach | Pros | Cons | Decision |
|---------|------|------|---------|
| **PDP Sidecar (chosen)** | <5ms latency; no SPOF; service independent | Policy sync complexity; more memory | ✅ Chosen for latency + resilience |
| Centralized Auth Service | Single policy source; easier management | Single SPOF; network latency on every request | Rejected |
| SDK-embedded OPA | Zero network calls | Sync policies across pods harder | Future option for high-scale |

### 17.2 OPA (Rego) vs. Custom Policy Engine

| Approach | Pros | Cons | Decision |
|---------|------|------|---------|
| **OPA + Rego (chosen)** | Industry standard; hot-reload; test framework | Rego learning curve | ✅ Chosen |
| Custom rule engine | Full control | Re-inventing the wheel; no testing tools | Rejected |
| Cedar (AWS) | Elegant language; verification | Less ecosystem; AWS coupling | Alternative |
| Casbin | Simpler model | Limited ABAC expressiveness | Rejected |

### 17.3 PostgreSQL RLS vs. Application-Level Filtering

| Approach | Pros | Cons | Decision |
|---------|------|------|---------|
| **PostgreSQL RLS (chosen)** | Defense-in-depth; DB enforces isolation even on bug | Requires `SET LOCAL` before each query; harder to test | ✅ Chosen |
| Application filtering | Simpler code; no DB config | Single layer; app bug = data leak | Rejected |
| Separate DB per tenant | Maximum isolation | High operational overhead; 10k+ DBs not feasible | Rejected |

### 17.4 Hash-Chained Audit Log vs. Blockchain

| Approach | Pros | Cons | Decision |
|---------|------|------|---------|
| **SHA-256 Hash Chain (chosen)** | Simple; fast writes; single DB | Centralized; admin could truncate | ✅ Chosen |
| Kafka + Immutable Storage | Truly append-only; high throughput | Operational complexity | Phase 2 |
| Blockchain | Decentralized; truly immutable | Overkill; latency; cost | Rejected |

### 17.5 Shared DB vs. DB-per-Tenant

| Approach | Isolation | Operational Cost | Decision |
|---------|---------|----------------|---------|
| **Shared DB + RLS (chosen)** | Logical (strong) | Low | ✅ Chosen for startup/SMB |
| Schema-per-tenant | Medium | Medium | Option for growth phase |
| DB-per-tenant | Physical (strongest) | Very High | Enterprise/compliance tier |

---

## 18. What's Not Implemented (Scope Decisions)

These features are known gaps, consciously descoped for this assignment:

| Feature | Why Descoped | How It Would Work |
|---------|-------------|------------------|
| MFA (TOTP/SMS) | Significant UX + infra scope | TOTP: store secret in users table; verify on login |
| SAML/OIDC SSO | Enterprise IdP federation out of scope | SAML SP: assert → create/update user; map SAML attributes to roles |
| Rate limiting | Requires Redis rate limiter config | `express-rate-limit` with Redis store; per-tenant limits |
| mTLS service mesh | Requires Istio/cert-manager | SPIFFE identities; Vault PKI; Envoy sidecar |
| Service account JWT | Requires client credential registry | OAuth2 client_credentials grant; rotate secrets in Vault |
| Key rotation automation | Requires Vault integration | Vault KV v2 versioning; JWKS serves both old + new kid |
| Kafka for audit | Out of scope for local demo | audit-service subscribes to Kafka topic; writes to Cassandra/S3 |
| Kubernetes manifests | Out of scope for local demo | Helm chart with horizontal pod autoscaler |
| OpenAPI/Swagger spec | Time constraint | Generate from zod schemas; serve at /docs |
| Metrics/tracing | Out of scope | prom-client + OpenTelemetry SDK in each service |
