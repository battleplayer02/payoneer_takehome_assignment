# Assumptions, Tradeoffs & Decisions
### Access Control System

---

## Assumptions

### Business / Domain Assumptions

| # | Assumption | Impact if Wrong |
|---|-----------|----------------|
| A1 | This is a B2B SaaS — tenants are organizations, not individuals | Would need user-level tenant isolation instead of org isolation |
| A2 | Each user belongs to exactly one tenant | Would need cross-tenant user federation (e.g. consultant working for two firms) |
| A3 | Org hierarchy is manager → direct-report (one level sufficient for ABAC) | Deeper trees need recursive org_hierarchy traversal in OPA |
| A4 | `service:resource:action` permission format covers all authorization needs | Would need attribute-based resource instances (e.g. specific document IDs) |
| A5 | Finance managers only approve expenses from their org_unit | Real business might need "any expense under ₹50k regardless of org_unit" |
| A6 | Payroll managers see salaries only in their org_unit | Could be wrong if HR needs cross-unit visibility |
| A7 | Roles are additive — no permission conflict resolution needed | Would need priority-based role conflict resolution in complex orgs |
| A8 | Audit logs are per-tenant and compliance is tenant-scoped | Platform-level audit (which admin accessed what) needs separate store |

### Technical Assumptions

| # | Assumption | Impact if Wrong |
|---|-----------|----------------|
| T1 | RS256 JWT with 1h expiry is acceptable UX/security balance | Stricter: 15min expiry + silent refresh; looser: 8h expiry |
| T2 | Refresh tokens can be stored in Redis (not DB) | Redis failure = all users logged out (acceptable for this scope) |
| T3 | OPA policy evaluation synchronous + local is fast enough (<5ms) | Would need async authorization + caching at higher scale |
| T4 | PostgreSQL with RLS is sufficient for 10k tenants | 100k+ tenants may need schema-per-tenant or tenant-sharded clusters |
| T5 | Single-region deployment is acceptable for this assignment | Multi-region needs distributed Redis, replicated Postgres, and OPA bundle sync |
| T6 | Docker Compose is suitable for local demo | Production needs Kubernetes with autoscaling, health-based routing |
| T7 | Node.js (ts-node) is acceptable for these services | Higher throughput may need compiled Go/Rust for PDP sidecar |
| T8 | New service data (payroll, invoices) can be in-memory stubs | Real implementation needs actual DB schemas and business logic |

---

## Key Design Decisions & Tradeoffs

### Decision 1: PDP Sidecar vs. Centralized Auth Service

**Chosen:** PDP Sidecar (OPA running alongside each service)

```
         SIDECAR MODEL (chosen)         CENTRALIZED MODEL
         ─────────────────────         ────────────────────
  Latency:   <5ms (local call)    vs.  20-100ms (network hop)
  SPOF:      No (per-service)     vs.  Yes (entire system down)
  Consistency: Eventually consistent vs. Strongly consistent
  Ops cost:  Higher (N sidecars)  vs.  Lower (1 service)
  Scale:     Each pod independent vs.  Bottleneck at peak
```

**Decision rationale:** For an authorization system, latency and availability are more critical than operational simplicity. A centralized auth service would add 50-100ms to every request and become a single point of failure. The sidecar pattern lets each service authorize independently, even if other services are down.

**Tradeoff accepted:** Policy updates take slightly longer to propagate (push-based reload via `/internal/reload-policy/{tenant_id}`). This is acceptable because policy changes are infrequent (seconds of eventual consistency vs. 50ms added latency to every request).

---

### Decision 2: OPA (Rego) vs. Custom Policy Engine

**Chosen:** OPA + Rego

```
         OPA + REGO                    CUSTOM ENGINE
         ──────────                    ─────────────
  Maturity:  Battle-tested (CNCF)  vs.  Unproven
  Language:  Dedicated (Rego)      vs.  JavaScript/SQL rules
  Testing:   Built-in rego test    vs.  Must build test harness
  Debugging: explain + trace       vs.  Custom logging
  Ecosystem: Helm, K8s, Envoy      vs.  None
  Learning:  Curve                 vs.  Familiar language
```

**Decision rationale:** OPA is the industry standard for policy-as-code. The Rego learning curve is real, but the payoff is significant: hot-reloading policies without service restart, rich testing framework (`opa test`), explain endpoint for debugging, and a large community. Building a custom engine would mean reinventing all these features.

**Tradeoff accepted:** Rego is a declarative language that surprises developers. Debugging a "why was this denied?" question requires understanding Rego evaluation semantics. Mitigated by: clear comments on every rule, the decision_id in audit events, and OPA's explain API.

---

### Decision 3: Shared PostgreSQL + RLS vs. DB-per-Tenant

**Chosen:** Shared DB with Row-Level Security

```
         SHARED DB + RLS               DB-PER-TENANT
         ───────────────               ─────────────
  Isolation:  Logical (strong)    vs.  Physical (strongest)
  Tenants:    10k+ on one DB      vs.  10k+ separate DBs
  Cost:       Low (one DB)        vs.  Very high (ops + infra)
  Migration:  Simple              vs.  Complex per-tenant
  Compliance: Sufficient for SOC2 vs.  Required for some HIPAA
  Backup:     One backup          vs.  Per-tenant backups
  Schema:     One version         vs.  N versions to maintain
```

**Decision rationale:** For a startup/growth-stage SaaS, shared DB with RLS is the right call. PostgreSQL RLS enforces tenant isolation at the database layer — even if the application has a bug, the DB won't return another tenant's data. At very large scale (enterprise / regulated industries), schema-per-tenant or DB-per-tenant can be layered in without changing the application model.

**Tradeoff accepted:** Noisy neighbor problem (one tenant's heavy queries can slow others). Mitigated at scale by: per-tenant connection limits, query timeouts, and eventual shard separation for large tenants.

---

### Decision 4: Hash-Chained Audit Log vs. Blockchain / Kafka + Immutable Store

**Chosen:** SHA-256 hash-chained PostgreSQL table

```
         HASH CHAIN (SQL)              KAFKA + IMMUTABLE STORE
         ────────────────              ──────────────────────
  Complexity:  Low                vs.  High (Kafka, Cassandra)
  Integrity:   Cryptographic chain vs.  Immutable append-only
  Throughput:  ~10k events/s       vs.  Millions/s
  Query:       SQL (flexible)      vs.  Specialized query layer
  Ops:         Zero additional     vs.  Kafka + consumers + sink
  Verification: Single API call    vs.  Complex chain re-read
```

**Decision rationale:** For this assignment, hash-chaining in PostgreSQL gives cryptographic tamper evidence without operational complexity. The `POST /v1/audit/verify` endpoint recomputes every hash and checks chain continuity — any tampering (deletion, modification) breaks the chain.

**Tradeoff accepted:** A determined database administrator with direct DB access could truncate the table. In production, this is mitigated by: write-only DB user for audit service, WAL archival to S3 (immutable), and periodic hash snapshots signed with platform keys. A Kafka-backed pipeline (phase 2) would provide true append-only semantics.

---

### Decision 5: JWT RS256 vs. Symmetric (HS256) vs. Opaque Tokens

**Chosen:** RS256 asymmetric JWT

```
         RS256 (chosen)                HS256               OPAQUE TOKENS
         ──────────────                ─────               ─────────────
  Key sharing: Public key only    vs.  Shared secret   vs.  N/A (DB lookup)
  Verification: Stateless         vs.  Stateless        vs.  Requires DB call
  Revocation:  jti blocklist      vs.  jti blocklist    vs.  Delete from DB
  Services:   Use public JWKS     vs.  Must share secret vs.  Must call auth svc
  Key rotation: JWKS versioned    vs.  Secret rotation   vs.  N/A
```

**Decision rationale:** RS256 is the only viable choice for microservices. HS256 requires sharing the secret with every service that verifies tokens — any service compromise exposes the signing key. RS256's public key can be shared freely (JWKS endpoint); only the auth-service holds the private key. Opaque tokens require a round-trip to auth-service for every request, reintroducing the centralized bottleneck.

**Tradeoff accepted:** JWTs cannot be instantly invalidated (only at expiry or via jti blocklist). For this assignment, the 1h access token + Redis jti blocklist provides acceptable revocation capability.

---

### Decision 6: Permission Format `service:resource:action`

**Chosen:** `service:resource:action` (e.g., `expense:report:approve`)

```
         service:resource:action       role:object:verb
         ───────────────────────       ────────────────
  Namespaced:  By service              By role concept
  Queryable:   Filter by service       Less structured
  Meaningful:  Self-documenting        Requires lookup
  ABAC-ready:  Resource in context     Needs extra attrs
```

**Decision rationale:** The three-part permission format maps cleanly to microservice boundaries. Every permission is unambiguous: which service owns it (`expense`), what resource type (`report`), what operation (`approve`). This makes auditing, role assignment UI, and ABAC policy writing straightforward. The PDP can check permissions without knowing service internals.

---

## What Would Be Different in Production

| Area | This Assignment | Production |
|------|----------------|-----------|
| Key management | Auto-generated RS256 keypair on startup | HashiCorp Vault PKI; 90-day rotation; HSM-backed |
| Service auth | JWT from user requests propagated | Client credentials grant; service account JWTs; mTLS |
| Rate limiting | Not implemented | nginx `limit_req_zone` per IP + per tenant; 429 with Retry-After |
| MFA | Schema supports it; not implemented | TOTP via authenticator app; required for admins |
| SSO/SAML | Not implemented | SAML 2.0 SP-initiated; attribute mapping to roles |
| Audit storage | PostgreSQL append-only | Kafka topic → Cassandra (hot 30d) → S3/Parquet (warm 1y) → Glacier (7y) |
| Policy sync | Push-based on edit | Kafka policy-change events; OPA bundle server with polling |
| Monitoring | None | Prometheus + Grafana; OpenTelemetry traces; PagerDuty alerts |
| Compliance | Documented | SOC 2 Type II audit; pen test; GDPR DPIA |
| Multi-region | Single region | Active-active with tenant-region affinity; CRDT for policy sync |
