# Architecture Diagrams
### Access Control System — Multi-Tenant Microservices
**Author:** Himanshu Shekhar | hshekhar566@gmail.com

---

## Diagram 1: System Architecture Overview

```mermaid
graph TB
    subgraph CLIENT["🌐 Browser / Client"]
        SPA["React SPA<br/>Vite + TypeScript"]
    end

    subgraph NGINX["🔀 API Gateway — nginx :3000"]
        GW["/api/auth  /api/permissions<br/>/api/expenses  /api/audit"]
    end

    subgraph CORE["⚙️ Core Services"]
        AUTH["auth-service :3001<br/>JWT RS256 · OAuth2<br/>JWKS · bcrypt"]
        PERM["permission-service :3002<br/>RBAC CRUD<br/>Role Hierarchy"]
    end

    subgraph AUTHZ["🔐 Authorization Layer"]
        PDP["pdp-sidecar :3005<br/>POST /authorize<br/>{principal,action,resource}"]
        OPA["OPA :8181<br/>Rego Policies<br/>RBAC + ABAC"]
    end

    subgraph DOMAIN["📦 Domain Microservices"]
        EXP["expense :3003"]
        PAY["payroll :3004"]
        REP["reporting :3007"]
        WRK["workflow :3008"]
        NOT["notifications :3009"]
        INV["invoices :3010"]
    end

    subgraph DATA["🗄️ Data Layer"]
        AUDIT["audit-service :3006<br/>SHA-256 hash chain"]
        PG["PostgreSQL :5432<br/>RLS per tenant"]
        REDIS["Redis :6379<br/>token revocation"]
    end

    SPA --> NGINX
    NGINX --> CORE
    NGINX --> DOMAIN
    NGINX --> AUDIT
    CORE --> PDP
    DOMAIN --> PDP
    PDP --> OPA
    PDP -.->|fire & forget| AUDIT
    CORE --> PG
    DOMAIN --> PG
    AUDIT --> PG
    AUTH --> REDIS
```

---

## Diagram 2: Authentication Flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as auth-service :3001
    participant DB as PostgreSQL
    participant R as Redis

    C->>A: POST /auth/token<br/>{email, password, grant_type}
    A->>DB: SELECT user WHERE email=? AND tenant_id=?
    DB-->>A: {id, password_hash, roles, org_unit}
    A->>A: bcrypt.compare(password, hash)
    A->>A: sign JWT RS256<br/>{sub, tenant_id, roles, jti, exp:1h}
    A->>R: SET refresh:{token} EX 604800
    A-->>C: {access_token, refresh_token, expires_in}

    Note over C,R: Token Refresh
    C->>A: POST /auth/token<br/>{grant_type: refresh_token, refresh_token}
    A->>R: GET refresh:{token} → validate
    A->>R: DEL old, SET new refresh token
    A-->>C: {access_token, refresh_token}

    Note over C,R: Token Revocation
    C->>A: POST /auth/revoke {token}
    A->>R: SET revoked:{jti} EX remaining_ttl
    A-->>C: 204 No Content
```

---

## Diagram 3: Authorization Request Flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant SVC as Domain Service
    participant SDK as auth-sdk middleware
    participant PDP as pdp-sidecar :3005
    participant OPA as OPA :8181
    participant AUD as audit-service :3006

    C->>SVC: GET /v1/expenses<br/>Authorization: Bearer {jwt}

    rect rgb(30, 40, 70)
        Note over SDK: authenticate()
        SDK->>SDK: fetch JWKS (cached 1h)
        SDK->>SDK: jwt.verify(token, publicKey, RS256)
        SDK->>SDK: check tenant_id header match
        SDK->>SVC: req.user = {sub, roles, tenant_id, org_unit}
    end

    rect rgb(20, 50, 40)
        Note over SDK: requirePermission("expense:report:read")
        SDK->>PDP: POST /authorize<br/>{principal, action, resource, context}
        PDP->>PDP: tenant isolation guard
        PDP->>PDP: RBAC fast-path check
        alt ABAC required action
            PDP->>OPA: POST /v1/data/tenants/{tid}/authz/allow
            OPA-->>PDP: {result: true/false}
        end
        PDP-->>SDK: {allow: true, reason: "rbac_match", decision_id}
        SDK-)AUD: POST /internal/events (fire & forget)
    end

    SVC->>SVC: SET LOCAL app.tenant_id (RLS)
    SVC-->>C: {success: true, data: [...expenses]}
```

---

## Diagram 4: Multi-Tenant Isolation (Defence in Depth)

```mermaid
flowchart TD
    REQ(["🔴 Request: Access tenant_B data<br/>with tenant_A JWT token"])

    L1{"Layer 1: JWT Validation<br/>token.tenant_id = tenant_A<br/>request.tenant_id = tenant_B"}
    L1_BLOCK(["❌ 403 Forbidden<br/>TENANT_MISMATCH"])

    L2{"Layer 2: OPA Tenant Guard<br/>input.principal.tenant_id<br/>≠ input.resource.tenant_id"}
    L2_BLOCK(["❌ deny<br/>default allow := false"])

    L3{"Layer 3: PostgreSQL RLS<br/>SET LOCAL app.tenant_id = 'A'<br/>RLS policy filters tenant_id"}
    L3_BLOCK(["❌ Zero rows returned<br/>tenant_B data never visible"])

    SAFE(["✅ Result: Zero tenant data leakage<br/>3 independent enforcement layers"])

    REQ --> L1
    L1 -->|MISMATCH| L1_BLOCK
    L1 -->|bypass attempt| L2
    L2 -->|tenant guard fires| L2_BLOCK
    L2 -->|bypass attempt| L3
    L3 -->|RLS filters| L3_BLOCK
    L3 --> SAFE

    style REQ fill:#7f1d1d,color:#fff
    style L1_BLOCK fill:#991b1b,color:#fff
    style L2_BLOCK fill:#92400e,color:#fff
    style L3_BLOCK fill:#1e3a5f,color:#fff
    style SAFE fill:#14532d,color:#fff
```

---

## Diagram 5: RBAC + ABAC Decision Tree

```mermaid
flowchart TD
    START(["Authorization Request<br/>action: expense:report:approve<br/>principal.roles: finance-manager<br/>principal.org_unit: finance<br/>resource.submitter_org_unit: finance/ap"])

    ADMIN{"Is tenant-admin?"}
    ALLOW_ADMIN(["✅ ALLOW — admin wildcard"])

    RBAC{"RBAC: Does any role in hierarchy<br/>have 'expense:report:approve'?"}
    DENY_RBAC(["❌ DENY — no permission"])

    ABAC_REQUIRED{"Is this an ABAC-required action?<br/>expense:report:approve → YES"}

    DIRECT_REPORT{"ABAC: Is submitter in<br/>manager's org hierarchy?<br/>OR submitter_org_unit starts<br/>with principal.org_unit?"}

    ALLOW_ABAC(["✅ ALLOW<br/>'finance/ap' starts with 'finance'"])
    DENY_ABAC(["❌ DENY<br/>Cross-department approval blocked"])

    TEMPORAL{"Has valid_until expired?"}
    DENY_TEMPORAL(["❌ DENY — temporal access expired"])

    AUDIT(["📋 Audit Event Written<br/>SHA-256 hash chain appended"])

    START --> ADMIN
    ADMIN -->|YES| ALLOW_ADMIN
    ADMIN -->|NO| RBAC
    RBAC -->|NO permission| DENY_RBAC
    RBAC -->|permission found| ABAC_REQUIRED
    ABAC_REQUIRED -->|YES| DIRECT_REPORT
    ABAC_REQUIRED -->|NO| ALLOW_ABAC
    DIRECT_REPORT -->|YES| TEMPORAL
    DIRECT_REPORT -->|NO| DENY_ABAC
    TEMPORAL -->|expired| DENY_TEMPORAL
    TEMPORAL -->|valid| ALLOW_ABAC
    ALLOW_ABAC --> AUDIT
    DENY_RBAC --> AUDIT
    DENY_ABAC --> AUDIT

    style ALLOW_ABAC fill:#14532d,color:#fff
    style ALLOW_ADMIN fill:#14532d,color:#fff
    style DENY_RBAC fill:#7f1d1d,color:#fff
    style DENY_ABAC fill:#7f1d1d,color:#fff
    style DENY_TEMPORAL fill:#7f1d1d,color:#fff
```

---

## Diagram 6: Audit Hash Chain (Tamper Detection)

```mermaid
graph LR
    subgraph E1["Event 1 — First ever for tenant"]
        A1["action: expense:report:read<br/>decision: allow<br/>ts: 2026-06-09T14:00Z<br/>prev_hash: NULL"]
        H1["hash: SHA256('' + JSON(event1))<br/>= 469a7b82…"]
    end

    subgraph E2["Event 2"]
        A2["action: payroll:salary:read<br/>decision: deny<br/>ts: 2026-06-09T14:05Z<br/>prev_hash: 469a7b82…"]
        H2["hash: SHA256('469a7b82…' + JSON(event2))<br/>= 7055355c…"]
    end

    subgraph E3["Event 3"]
        A3["action: expense:report:approve<br/>decision: allow<br/>ts: 2026-06-09T14:10Z<br/>prev_hash: 7055355c…"]
        H3["hash: SHA256('7055355c…' + JSON(event3))<br/>= 007e12d6…"]
    end

    subgraph VERIFY["POST /v1/audit/verify"]
        V["Recompute each hash<br/>Check prev_hash continuity<br/>→ {valid: true, checked: 3}"]
    end

    H1 -->|prev_hash| A2
    H2 -->|prev_hash| A3
    E1 & E2 & E3 --> VERIFY
```

---

## Diagram 7: Role Hierarchy & Permission Inheritance

```mermaid
graph TD
    TA["🔑 tenant-admin<br/>ALL permissions — wildcard"]

    FM["💼 finance-manager<br/>+ expense:approve<br/>+ reporting:export<br/>+ invoice:export<br/>inherits ↓"]

    PM["💰 payroll-manager<br/>+ payroll:salary:read<br/>+ payroll:run:execute<br/>+ user:profile:read"]

    FA["📊 finance-analyst<br/>+ reporting:dashboard<br/>inherits ↓"]

    EMP["👤 employee<br/>expense:report:read<br/>expense:report:create<br/>user:profile:read/update"]

    AUD["🔍 auditor<br/>ALL *:read permissions<br/>DENY: all *:write (OPA rule)"]

    TA --> FM
    TA --> PM
    TA --> AUD
    FM --> FA
    FA --> EMP

    style TA fill:#4338ca,color:#fff
    style FM fill:#0f766e,color:#fff
    style PM fill:#0f766e,color:#fff
    style FA fill:#0369a1,color:#fff
    style EMP fill:#374151,color:#fff
    style AUD fill:#92400e,color:#fff
```

---

## Diagram 8: Database ER Diagram

```mermaid
erDiagram
    tenants {
        uuid id PK
        string slug UK
        string display_name
        string plan
        jsonb idp_config
        timestamp created_at
    }

    users {
        uuid id PK
        uuid tenant_id FK
        string email
        string password_hash
        string org_unit
        string status
        timestamp created_at
    }

    roles {
        uuid id PK
        uuid tenant_id FK
        string name
        boolean is_system_role
        uuid parent_role_id FK
        timestamp created_at
    }

    permissions {
        uuid id PK
        string name UK
        string service
        string resource
        string action
        string description
    }

    user_roles {
        uuid id PK
        uuid user_id FK
        uuid role_id FK
        uuid tenant_id FK
        timestamp valid_from
        timestamp valid_until
    }

    role_permissions {
        uuid role_id FK
        uuid permission_id FK
        uuid granted_by FK
    }

    policies {
        uuid id PK
        uuid tenant_id FK
        string name
        text rego_body
        integer version
    }

    audit_events {
        uuid id PK
        uuid tenant_id FK
        uuid principal_id FK
        string action
        string resource_type
        string decision
        string prev_hash
        string hash
        timestamp ts
    }

    expense_reports {
        uuid id PK
        uuid tenant_id FK
        uuid submitter_id FK
        numeric amount
        string currency
        string status
        uuid approved_by FK
    }

    org_hierarchy {
        uuid manager_id FK
        uuid report_id FK
        uuid tenant_id FK
    }

    tenants ||--o{ users : "has"
    tenants ||--o{ roles : "has"
    tenants ||--o{ policies : "has"
    tenants ||--o{ audit_events : "logs"
    tenants ||--o{ expense_reports : "tracks"
    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "assigned to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "granted via"
    roles ||--o| roles : "inherits from"
    users ||--o{ expense_reports : "submits"
    users ||--o{ org_hierarchy : "manages"
```

---

## Diagram 9: Deployment Architecture (Docker Compose)

```mermaid
graph TB
    subgraph BROWSER["🖥️ Host Machine (localhost)"]
        U["Browser → :3000<br/>API tools → :3001–:3010<br/>DB admin → :5432/:6379"]
    end

    subgraph NETWORK["🐳 Docker Network: acs-network"]
        subgraph APP_TIER["Application Tier"]
            FE["acs-frontend :3000<br/>nginx + React SPA"]
            AS["acs-auth :3001"]
            PS["acs-permission :3002"]
            ES["acs-expense :3003"]
            PAY["acs-payroll :3004"]
            AUS["acs-audit :3006"]
            RS["acs-reporting :3007"]
            WS["acs-workflow :3008"]
            NS["acs-notifications :3009"]
            IS["acs-invoices :3010"]
        end

        subgraph AUTHZ_TIER["Authorization Tier"]
            PDP["acs-pdp :3005"]
            OPA["acs-opa :8181"]
        end

        subgraph DATA_TIER["Data Tier"]
            PG["acs-postgres :5432<br/>RLS enabled"]
            RD["acs-redis :6379<br/>token store"]
        end
    end

    U --> FE
    FE --> AS & PS & ES & AUS
    AS & PS & ES & PAY & RS & WS --> PDP
    PDP --> OPA
    AS & PS & ES & PAY & RS & WS & AUS --> PG
    AS --> RD

    style APP_TIER fill:#1e293b,color:#fff
    style AUTHZ_TIER fill:#1e1b4b,color:#fff
    style DATA_TIER fill:#134e4a,color:#fff
```

---

## Diagram 10: Frontend UI Architecture

```mermaid
graph LR
    subgraph REACT["React SPA — Vite + TypeScript"]
        CTX["AuthContext<br/>JWT parse + auto-logout"]

        subgraph LAYOUT["Layout + Sidebar"]
            NAV["Dashboard · Users<br/>Roles · Expenses<br/>Audit · Payroll<br/>Reporting · Workflows<br/>Invoices · Notifications"]
        end

        subgraph PAGES["Pages"]
            LOGIN["Login<br/>+ Tenant Setup"]
            DASH["Dashboard<br/>Stats + Recent decisions"]
            USERS["Users<br/>Create + Role toggle"]
            ROLES["Roles<br/>Permission assign"]
            EXP["Expenses<br/>Submit / Approve / Reject"]
            AUDIT["Audit Log<br/>Hash chain verify"]
        end

        subgraph API["API Client Layer"]
            AC["authApi<br/>permissionsApi<br/>expensesApi<br/>auditApi<br/>payrollApi<br/>reportingApi"]
        end
    end

    subgraph NGINX["nginx :3000"]
        P1["/api/auth → :3001"]
        P2["/api/permissions → :3002"]
        P3["/api/expenses → :3003"]
        P4["/api/audit → :3006"]
    end

    CTX --> LAYOUT
    LAYOUT --> PAGES
    PAGES --> API
    API --> NGINX

    style CTX fill:#4338ca,color:#fff
    style API fill:#0f766e,color:#fff
    style NGINX fill:#374151,color:#fff
```

---

> **Rendering note:** These diagrams use [Mermaid](https://mermaid.js.org/) syntax and render automatically on GitHub, GitLab, Notion, and any Mermaid-compatible markdown viewer.
> To view locally: paste any diagram block at [mermaid.live](https://mermaid.live)
