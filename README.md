# Access Control System — Multi-Tenant Microservices

> **Author:** Himanshu Shekhar · hshekhar566@gmail.com

Enterprise-grade access control system for a multi-tenant SaaS platform built with Node.js, TypeScript, OPA (Open Policy Agent), and Docker Compose.

## Demo Screenshots

| Login | Dashboard |
|-------|-----------|
| ![Login](docs/screenshots/01-login.png) | ![Dashboard](docs/screenshots/02-dashboard.png) |

| Users | Roles & Permissions |
|-------|---------------------|
| ![Users](docs/screenshots/03-users.png) | ![Roles](docs/screenshots/04-roles.png) |

| Expenses | Audit Log |
|----------|-----------|
| ![Expenses](docs/screenshots/05-expenses.png) | ![Audit Log](docs/screenshots/06-audit-log.png) |

| Payroll | Reporting |
|---------|-----------|
| ![Payroll](docs/screenshots/07-payroll.png) | ![Reporting](docs/screenshots/08-reporting.png) |

| Workflows | Invoices |
|-----------|----------|
| ![Workflows](docs/screenshots/09-workflows.png) | ![Invoices](docs/screenshots/10-invoices.png) |

| Notifications | |
|---------------|---|
| ![Notifications](docs/screenshots/11-notifications.png) | |

---

## Architecture

```
Browser (React SPA)
    │
    ▼
nginx :3000  ──── /api/auth/*  ──────► auth-service :3001
                                          │ JWT RS256
                                          │ OAuth2 password / refresh_token
                                          │ JWKS endpoint
                                          │ Tenant onboarding
                                          │ User registration
                                          │
              ── /api/permissions/* ──► permission-service :3002
                                          │ RBAC CRUD (roles, permissions)
                                          │ User-role assignment
                                          │ Role hierarchy (inheritance)
                                          │ ABAC policy management
                                          │
              ── /api/expenses/* ────► expense-service :3003
                                          │ JWT auth middleware
                                          │ PDP sidecar authorization
                                          │ Audit event emission
                                          │
              ── /api/audit/* ───────► audit-service :3006
                                          SHA-256 hash-chained log
                                          │
                                          ▼
                                     pdp-sidecar :3005
                                          │ OPA policy evaluation
                                          │ RBAC + ABAC decisions
                                          ▼
                                       OPA :8181
                                       Rego policies
                                          │
                              ┌──────────┴──────────┐
                           postgres :5432        redis :6379
                           Row-Level Security     Token revocation
                           Multi-tenant schema    Session cache
```

## Services

| Service | Port | Description |
|---------|------|-------------|
| Frontend | 3000 | React SPA (nginx) |
| auth-service | 3001 | JWT/OAuth2, tenant onboarding, user management |
| permission-service | 3002 | RBAC CRUD, role hierarchy, ABAC policies |
| expense-service | 3003 | Expense management — CRUD + approval workflow |
| payroll-service | 3004 | Payroll — salary records, payroll run execution |
| pdp-sidecar | 3005 | OPA-based authorization decision point |
| audit-service | 3006 | SHA-256 hash-chained immutable audit log |
| reporting-service | 3007 | Reporting — dashboard metrics, data export |
| workflow-service | 3008 | Workflow — task management, approval flows |
| notification-service | 3009 | Notifications — user alerts, in-app messages |
| invoice-service | 3010 | Invoice management — tracking, CSV export |
| OPA | 8181 | Open Policy Agent (Rego policy evaluation) |
| PostgreSQL | 5432 | Identity store with Row-Level Security |
| Redis | 6379 | Token revocation list, session cache |

---

## Quick Start

### Prerequisites
- Docker & Docker Compose
- 4GB RAM available for Docker

```bash
# 1. Clone the repository
git clone https://github.com/battleplayer02/access-control-system.git
cd access-control-system

# 2. Start all services
docker compose up --build -d

# 3. Wait for services to be healthy (~30s), then seed demo data
./scripts/seed.sh

# 4. Open the UI
open http://localhost:3000
```

### Demo Credentials
After seeding, log in with:

| Role | Email | Password | Tenant Slug |
|------|-------|----------|-------------|
| Tenant Admin | admin@demo-corp.com | Admin@1234 | demo-corp |
| Finance Manager | bob@demo-corp.com | Bob@1234 | demo-corp |
| Employee | alice@demo-corp.com | Alice@1234 | demo-corp |

---

## API Reference

### Auth Service (`:3001`)

```
POST /auth/token                      Login (password / refresh_token grant)
POST /auth/revoke                     Revoke access token
POST /auth/introspect                 Token introspection (RFC 7662)
GET  /auth/.well-known/jwks.json      Public JWKS endpoint
POST /auth/tenants                    Onboard new tenant
GET  /auth/tenants                    List tenants
POST /auth/users/register             Register user in tenant
```

**Login example:**
```bash
curl -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "password",
    "email": "admin@demo-corp.com",
    "password": "Admin@1234",
    "tenant_id": "<tenant_id>"
  }'
```

### Permission Service (`:3002`)

```
GET    /v1/users?tenant_id=                           List users
POST   /v1/users                                      Create user
GET    /v1/roles?tenant_id=                           List roles
POST   /v1/roles                                      Create role
DELETE /v1/roles/:id?tenant_id=                       Delete role
POST   /v1/roles/:id/permissions                      Assign permissions to role
GET    /v1/permissions                                List all permissions
GET    /v1/users/:id/roles?tenant_id=                 Get user's roles
POST   /v1/users/:id/roles                            Assign role to user
DELETE /v1/users/:id/roles/:roleId?tenant_id=         Revoke role from user
GET    /v1/users/:id/effective-permissions?tenant_id= Effective permissions (with hierarchy)
```

### PDP Sidecar (`:3005`)

```
POST /authorize
```
```json
{
  "principal": { "id": "user-id", "tenant_id": "...", "roles": ["employee"], "org_unit": "eng" },
  "action": "expense:report:create",
  "resource": { "type": "report", "tenant_id": "..." },
  "context": { "ip": "...", "timestamp": "..." }
}
```
Returns: `{ "allow": true, "reason": "rbac_allow", "decision_id": "..." }`

### Expense Service (`:3003`) — JWT + PDP protected

```
GET  /v1/expenses?tenant_id=          List expenses (scoped by role)
POST /v1/expenses                     Submit expense report
GET  /v1/expenses/:id                 Get expense
POST /v1/expenses/:id/approve         Approve (requires expense:report:approve)
POST /v1/expenses/:id/reject          Reject
```

### Audit Service (`:3006`)

```
GET  /v1/audit?tenant_id=&page=&limit=   Query audit log
POST /v1/audit/verify?tenant_id=          Verify hash chain integrity
POST /internal/events                     Write audit event (internal only)
```

---

## Access Control Model

### Roles (seeded per tenant)

```
tenant-admin
    │
finance-manager ──(inherits)──► finance-analyst ──(inherits)──► employee
payroll-manager
auditor
```

| Role | Permissions |
|------|-------------|
| `tenant-admin` | All permissions |
| `finance-manager` | approve/read expenses, export reports (+ analyst perms) |
| `finance-analyst` | read expenses, view dashboard (+ employee perms) |
| `payroll-manager` | read/run payroll, read profiles |
| `employee` | create/read own expenses, read/update own profile |
| `auditor` | Read-only across all services |

### Permission Format
`{service}:{resource}:{action}` e.g. `expense:report:approve`, `payroll:salary:read`

### ABAC Rules (OPA Rego)
- Expense approval: finance-manager can only approve direct-report submissions
- Payroll view: payroll-manager restricted to own `org_unit`
- Temporal access: `user_roles.valid_until` enforced at policy layer
- Explicit deny: auditor role cannot perform write operations

---

## Multi-Tenant Isolation

1. **JWT-level**: Every token carries `tenant_id`; all services validate it
2. **Database-level**: PostgreSQL Row-Level Security on all tenant-scoped tables
3. **Policy-level**: OPA policy bundles namespaced per tenant `/tenants/{tenant_id}/authz`
4. **API-level**: All endpoints require `tenant_id` matching the JWT claim

---

## Security Design

| Concern | Implementation |
|---------|---------------|
| Token signing | RS256, 2048-bit RSA (auto-generated in dev) |
| Token revocation | Redis blocklist on `jti` claim |
| Refresh token rotation | Single-use with reuse detection |
| Audit trail | SHA-256 hash-chained log (tamper-evident) |
| Authorization | OPA evaluation with RBAC + ABAC |
| Fail-closed | PDP unreachable → 403 (never fail-open) |
| Secret management | Environment variables; prod: HashiCorp Vault |
| DB isolation | Row-Level Security per `tenant_id` |

---

## Project Structure

```
access-control-system/
├── services/
│   ├── auth-service/           OAuth2 + JWT + tenant management
│   │   └── src/routes/
│   │       ├── token.ts        Login, refresh, revoke, introspect
│   │       ├── tenants.ts      Tenant onboarding + role seeding
│   │       ├── users.ts        User registration + profile
│   │       └── jwks.ts         JWKS public key endpoint
│   ├── permission-service/     RBAC CRUD + role hierarchy
│   │   └── src/routes/
│   │       ├── roles.ts        Role management + permission assignment
│   │       ├── permissions.ts  Global permission registry
│   │       ├── user-roles.ts   User-role assignment + effective perms
│   │       └── policies.ts     ABAC policy (Rego) management
│   ├── pdp-sidecar/            OPA authorization decisions
│   ├── expense-service/        Sample JWT-protected microservice
│   ├── audit-service/          SHA-256 hash-chained audit log
│   └── frontend/               React + TypeScript SPA
├── shared/
│   ├── types/                  Shared TypeScript types + Express extensions
│   ├── database/               PostgreSQL client
│   └── auth-sdk/               JWT validation + PDP middleware
├── policies/
│   └── tenants/example/authz.rego   OPA Rego policies
├── migrations/
│   └── 001_init.sql            Full schema with RLS policies
├── docs/
│   └── screenshots/            UI screenshots
├── scripts/seed.sh             Demo tenant + user seeder
├── docker-compose.yml
└── .env.example
```

---

## Design Decisions & Tradeoffs

### Why OPA (Open Policy Agent)?
- Decouples policy from application code — policies can be updated without redeployment
- Rego enables complex ABAC rules (org-unit checks, temporal access, resource ownership)
- Standard policy engine with extensive ecosystem

### Why PDP Sidecar pattern?
- Each microservice delegates authorization to a local PDP sidecar
- Avoids tight coupling to a central auth service
- Consistent authorization semantics across all services
- Can be replaced with a centralized PDP for simpler deployments at cost of network latency

### Why RS256 (asymmetric JWT)?
- Microservices only need the public key to verify tokens — no shared secret
- Private key stays exclusively in auth-service
- JWKS endpoint allows automatic key rotation without restarting consumers

### Why Hash-chained Audit Log?
- Each event's hash includes previous hash → tampering any event invalidates the chain
- Provides cryptographic proof of log integrity
- Trade-off: slower writes; mitigated by async emission (fire-and-forget)

### Scalability Considerations
- **Auth service**: Stateless JWT verification enables horizontal scaling
- **PDP sidecar**: Policy cache reduces OPA round-trips; can be co-located per pod
- **Audit service**: Can be replaced with Kafka + consumer for high throughput
- **PostgreSQL RLS**: Scales to thousands of tenants without application-level filtering
- **Redis**: Token revocation list with TTL-based expiry; can use Redis Cluster for scale

---

## Running Tests

```bash
# API smoke tests
TENANT_ID="<from seed output>"
TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d "{\"grant_type\":\"password\",\"email\":\"admin@demo-corp.com\",\"password\":\"Admin@1234\",\"tenant_id\":\"$TENANT_ID\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])")

# Test authorization
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3003/v1/expenses?tenant_id=$TENANT_ID"

# Test PDP directly
curl -X POST http://localhost:3005/authorize \
  -H "Content-Type: application/json" \
  -d "{\"principal\":{\"id\":\"$USER_ID\",\"tenant_id\":\"$TENANT_ID\",\"roles\":[\"employee\"]},\"action\":\"expense:report:create\",\"resource\":{\"type\":\"report\",\"tenant_id\":\"$TENANT_ID\"},\"context\":{}}"

# Verify audit chain integrity
curl -X POST "http://localhost:3006/v1/audit/verify?tenant_id=$TENANT_ID"
```
