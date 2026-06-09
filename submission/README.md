# Submission: Access Control System
### Multi-Tenant Microservices Authorization Platform

**Author:** Himanshu Shekhar  
**Email:** hshekhar566@gmail.com  
**GitHub:** https://github.com/battleplayer02/access-control-system

---

## Submission Contents

| File | Description |
|------|-------------|
| `README.md` | This file — navigation guide |
| `DESIGN_DOCUMENT.md` | Complete design doc — requirements, architecture, flows, APIs, security, scalability |
| `ARCHITECTURE_DIAGRAMS.md` | 9 ASCII diagrams — system arch, sequence flows, ER diagram, deployment |
| `API_EXAMPLES.md` | End-to-end curl walkthrough — auth, RBAC, ABAC, audit, cross-tenant isolation |
| `ASSUMPTIONS_AND_TRADEOFFS.md` | All assumptions documented; 6 key tradeoff decisions with rationale |

---

## Quick Links

| Section | Location |
|---------|---------|
| Problem → What's Built | [DESIGN_DOCUMENT.md §1-2](./DESIGN_DOCUMENT.md) |
| Functional Requirements | [DESIGN_DOCUMENT.md §3](./DESIGN_DOCUMENT.md#3-functional-requirements) |
| Non-Functional Requirements | [DESIGN_DOCUMENT.md §4](./DESIGN_DOCUMENT.md#4-non-functional-requirements) |
| System Architecture Diagram | [ARCHITECTURE_DIAGRAMS.md Diagram 1](./ARCHITECTURE_DIAGRAMS.md) |
| Auth Flow (Sequence Diagram) | [ARCHITECTURE_DIAGRAMS.md Diagram 2](./ARCHITECTURE_DIAGRAMS.md#diagram-2-authentication-flow-sequence) |
| Authorization Flow | [ARCHITECTURE_DIAGRAMS.md Diagram 3](./ARCHITECTURE_DIAGRAMS.md#diagram-3-authorization-request-flow-sequence) |
| Multi-Tenant Isolation | [ARCHITECTURE_DIAGRAMS.md Diagram 4](./ARCHITECTURE_DIAGRAMS.md#diagram-4-multi-tenant-isolation-layered) |
| RBAC + ABAC Model | [ARCHITECTURE_DIAGRAMS.md Diagram 5](./ARCHITECTURE_DIAGRAMS.md#diagram-5-rbac--abac-decision-tree) |
| Hash-Chain Audit | [ARCHITECTURE_DIAGRAMS.md Diagram 6](./ARCHITECTURE_DIAGRAMS.md#diagram-6-audit-hash-chain) |
| Role Hierarchy | [ARCHITECTURE_DIAGRAMS.md Diagram 7](./ARCHITECTURE_DIAGRAMS.md#diagram-7-role-hierarchy--permission-inheritance) |
| Database Schema (ER) | [ARCHITECTURE_DIAGRAMS.md Diagram 8](./ARCHITECTURE_DIAGRAMS.md#diagram-8-database-er-diagram) |
| Deployment Topology | [ARCHITECTURE_DIAGRAMS.md Diagram 9](./ARCHITECTURE_DIAGRAMS.md#diagram-9-deployment-architecture-docker-compose) |
| API Reference + Curl | [API_EXAMPLES.md](./API_EXAMPLES.md) |
| Assumptions | [ASSUMPTIONS_AND_TRADEOFFS.md](./ASSUMPTIONS_AND_TRADEOFFS.md#assumptions) |
| Key Design Tradeoffs | [ASSUMPTIONS_AND_TRADEOFFS.md](./ASSUMPTIONS_AND_TRADEOFFS.md#key-design-decisions--tradeoffs) |
| What's Not Implemented | [DESIGN_DOCUMENT.md §18](./DESIGN_DOCUMENT.md#18-whats-not-implemented-scope-decisions) |

---

## What's Built

### All 7 Services from the Assignment

| Service | Port | Status |
|---------|------|--------|
| User Management | 3001 + 3002 | ✅ Full — auth + RBAC CRUD |
| Expense Management | 3003 | ✅ Full — CRUD + ABAC approval workflow |
| Payroll | 3004 | ✅ Routes + ABAC (org_unit restriction) |
| Reporting | 3007 | ✅ Dashboard metrics + export |
| Workflow | 3008 | ✅ Task list + approval flow |
| Notification | 3009 | ✅ User alerts + mark-read |
| Invoice Management | 3010 | ✅ Invoice tracking + CSV export |

### Core Access Control Features

| Feature | Implementation |
|---------|---------------|
| Authentication | OAuth2 password grant, RS256 JWT, JWKS, token revocation via Redis |
| RBAC | 6 system roles, role hierarchy (recursive CTE), permission matrix |
| ABAC | OPA Rego — direct-report check, org_unit restriction, temporal access, explicit deny |
| Multi-tenant isolation | JWT claims + PostgreSQL RLS + OPA tenant namespace (4-layer defense) |
| Audit trail | SHA-256 hash-chained append-only log, integrity verification API |
| Dynamic policies | Rego stored in DB, pushed to OPA without restart |
| PDP Sidecar | OPA-based local authorization, fail-closed (PDP down → 403) |
| Admin UI | React SPA — users, roles, expenses, payroll, reporting, workflows, invoices, audit |

---

## Running the System

```bash
git clone https://github.com/battleplayer02/access-control-system.git
cd access-control-system

# Start all services
docker compose up --build -d

# Wait ~30s for services to be healthy, then seed demo data
./scripts/seed.sh

# Open the UI
open http://localhost:3000
```

### Demo Credentials

| Role | Email | Password | Tenant Slug |
|------|-------|----------|-------------|
| Tenant Admin | admin@demo-corp.com | Admin@1234 | demo-corp |
| Finance Manager | bob@demo-corp.com | Bob@1234 | demo-corp |
| Employee | alice@demo-corp.com | Alice@1234 | demo-corp |
| Payroll Manager | carol@demo-corp.com | Carol@1234 | demo-corp |

---

## Assignment Checklist

| Required | Status | Where |
|----------|--------|-------|
| Executable codebase | ✅ | github.com/battleplayer02/access-control-system |
| Design document | ✅ | DESIGN_DOCUMENT.md (18 sections) |
| Architecture diagrams | ✅ | ARCHITECTURE_DIAGRAMS.md (9 diagrams) |
| Flow / sequence diagrams | ✅ | Auth flow, authz flow, multi-tenant isolation |
| API examples | ✅ | API_EXAMPLES.md (10 worked examples) |
| Schema diagrams | ✅ | ER diagram in ARCHITECTURE_DIAGRAMS.md + SQL in DESIGN_DOCUMENT.md |
| Assumptions documented | ✅ | ASSUMPTIONS_AND_TRADEOFFS.md (16 assumptions) |
| Tradeoffs explained | ✅ | 6 key decisions with pros/cons tables |
| Decisions justified | ✅ | Every decision includes rationale |
