# API Examples
### Access Control System — Curl Walkthrough

Base URL: `http://localhost:3001` (auth), `http://localhost:3002` (permissions), etc.

---

## Step 0: Onboard a New Tenant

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

# Response 201
{
  "success": true,
  "data": {
    "tenant_id": "e1a11440-da84-4a55-8d4b-0b2aa578ad6d",
    "slug": "acme-corp",
    "display_name": "Acme Corporation",
    "admin_user_id": "68e5b981-9c74-4aea-b72b-1343f4f891bc"
  }
}
```

Auto-seeded per tenant:
- 6 system roles (tenant-admin, finance-manager, finance-analyst, payroll-manager, employee, auditor)
- 14 permissions (expense:*, payroll:*, reporting:*, invoice:*, workflow:*, user:*)
- Role hierarchy wired (finance-analyst → finance-manager)
- Admin user with tenant-admin role

---

## Step 1: Login (Get JWT)

```bash
export TENANT_ID="e1a11440-da84-4a55-8d4b-0b2aa578ad6d"

# Login as tenant admin
TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d "{
    \"grant_type\": \"password\",
    \"email\": \"admin@acme.com\",
    \"password\": \"Secure@1234\",
    \"tenant_id\": \"$TENANT_ID\"
  }" | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])")

echo "Token: ${TOKEN:0:40}..."
```

JWT payload (decoded):
```json
{
  "sub": "68e5b981-9c74-4aea-b72b-1343f4f891bc",
  "tenant_id": "e1a11440-da84-4a55-8d4b-0b2aa578ad6d",
  "email": "admin@acme.com",
  "roles": ["tenant-admin"],
  "org_unit": null,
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

## Step 2: Register Users

```bash
# Register an employee
curl -X POST http://localhost:3001/auth/users/register \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"alice@acme.com\",
    \"password\": \"Alice@1234\",
    \"tenant_id\": \"$TENANT_ID\",
    \"display_name\": \"Alice Smith\",
    \"org_unit\": \"engineering\"
  }"

# Register a finance manager
curl -X POST http://localhost:3001/auth/users/register \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"bob@acme.com\",
    \"password\": \"Bob@1234\",
    \"tenant_id\": \"$TENANT_ID\",
    \"display_name\": \"Bob Manager\",
    \"org_unit\": \"finance\"
  }"
```

---

## Step 3: List Roles & Assign

```bash
# List system roles
curl "http://localhost:3002/v1/roles?tenant_id=$TENANT_ID"

# Response
{
  "success": true,
  "data": [
    { "id": "1835e6ae-...", "name": "auditor",          "is_system_role": true, "parent_role_id": null },
    { "id": "89fb39da-...", "name": "employee",         "is_system_role": true, "parent_role_id": null },
    { "id": "ce38fb5d-...", "name": "finance-analyst",  "is_system_role": true, "parent_role_id": "89fb39da-..." },
    { "id": "698ccc5d-...", "name": "finance-manager",  "is_system_role": true, "parent_role_id": "ce38fb5d-..." },
    { "id": "15136a33-...", "name": "payroll-manager",  "is_system_role": true, "parent_role_id": null },
    { "id": "5e5c0845-...", "name": "tenant-admin",     "is_system_role": true, "parent_role_id": null }
  ]
}

# Assign finance-manager role to Bob
export BOB_ID="450ee5c2-1e26-485f-9d88-88be964c0a9f"
export FM_ROLE="698ccc5d-..."

curl -X POST "http://localhost:3002/v1/users/$BOB_ID/roles" \
  -H "Content-Type: application/json" \
  -d "{
    \"role_id\": \"$FM_ROLE\",
    \"tenant_id\": \"$TENANT_ID\"
  }"

# Assign with temporal limit (contractor access)
curl -X POST "http://localhost:3002/v1/users/$BOB_ID/roles" \
  -H "Content-Type: application/json" \
  -d "{
    \"role_id\": \"$FM_ROLE\",
    \"tenant_id\": \"$TENANT_ID\",
    \"valid_until\": \"2026-12-31T23:59:59Z\"
  }"
```

---

## Step 4: Check Effective Permissions

```bash
# Get Bob's effective permissions (includes inherited from finance-analyst → employee)
curl "http://localhost:3002/v1/users/$BOB_ID/effective-permissions?tenant_id=$TENANT_ID"

{
  "success": true,
  "data": [
    { "name": "expense:report:approve",   "service": "expense",    "resource": "report",    "action": "approve" },
    { "name": "expense:report:create",    "service": "expense",    "resource": "report",    "action": "create" },
    { "name": "expense:report:read",      "service": "expense",    "resource": "report",    "action": "read" },
    { "name": "reporting:dashboard:view", "service": "reporting",  "resource": "dashboard", "action": "view" },
    { "name": "reporting:report:export",  "service": "reporting",  "resource": "report",    "action": "export" },
    { "name": "user:profile:read",        "service": "user",       "resource": "profile",   "action": "read" },
    { "name": "user:profile:update",      "service": "user",       "resource": "profile",   "action": "update" }
  ]
}
```

---

## Step 5: PDP Authorization — Direct Call

```bash
# Test authorization directly
curl -X POST http://localhost:3005/authorize \
  -H "Content-Type: application/json" \
  -d '{
    "principal": {
      "id": "bob-uuid",
      "tenant_id": "e1a11440-...",
      "roles": ["finance-manager"],
      "org_unit": "finance"
    },
    "action": "expense:report:approve",
    "resource": {
      "type": "report",
      "tenant_id": "e1a11440-...",
      "submitter_id": "alice-uuid",
      "submitter_org_unit": "finance/ap"
    },
    "context": {
      "ip": "10.0.0.1",
      "timestamp": "2026-06-09T14:00:00Z"
    }
  }'

# ALLOW — alice is in finance/ap which starts with finance (Bob's org_unit)
{ "allow": true, "reason": "abac_direct_report", "decision_id": "uuid" }

# Now test cross-department attempt
curl -X POST http://localhost:3005/authorize \
  -H "Content-Type: application/json" \
  -d '{
    "principal": { "id": "bob-uuid", "tenant_id": "...", "roles": ["finance-manager"], "org_unit": "finance" },
    "action": "expense:report:approve",
    "resource": { "type": "report", "tenant_id": "...", "submitter_id": "carol-uuid", "submitter_org_unit": "engineering" },
    "context": {}
  }'

# DENY — engineering != finance
{ "allow": false, "reason": "ABAC: OPA policy deny", "decision_id": "uuid" }
```

---

## Step 6: Submit and Approve Expense

```bash
# Login as Alice (employee)
ALICE_TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d "{\"grant_type\":\"password\",\"email\":\"alice@acme.com\",\"password\":\"Alice@1234\",\"tenant_id\":\"$TENANT_ID\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])")

# Submit expense
EXPENSE=$(curl -s -X POST http://localhost:3003/v1/expenses \
  -H "Authorization: Bearer $ALICE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 12000,
    "currency": "INR",
    "category": "Travel",
    "description": "Flight to Mumbai for client meeting",
    "title": "Mumbai Business Trip"
  }')
EXPENSE_ID=$(echo $EXPENSE | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['id'])")

# Login as Bob (finance-manager)
BOB_TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d "{\"grant_type\":\"password\",\"email\":\"bob@acme.com\",\"password\":\"Bob@1234\",\"tenant_id\":\"$TENANT_ID\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])")

# Bob approves Alice's expense (ABAC: direct-report check)
curl -X POST "http://localhost:3003/v1/expenses/$EXPENSE_ID/approve" \
  -H "Authorization: Bearer $BOB_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"comment": "Approved - valid business travel"}'

# Response
{ "success": true, "data": { "id": "...", "status": "approved", "approved_by": "bob-uuid" } }

# Alice tries to approve (should 403 - no permission)
curl -X POST "http://localhost:3003/v1/expenses/$EXPENSE_ID/approve" \
  -H "Authorization: Bearer $ALICE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'

# Response 403
{ "success": false, "error": { "code": "FORBIDDEN", "message": "You do not have permission..." } }
```

---

## Step 7: Query Audit Log

```bash
# All audit events for tenant
curl "http://localhost:3006/v1/audit?tenant_id=$TENANT_ID&page=1&limit=10"

{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "principal_id": "alice-uuid",
      "action": "expense:report:create",
      "resource_type": "report",
      "resource_id": "expense-uuid",
      "decision": "allow",
      "matched_policy": "rbac_allow",
      "ip_addr": "::ffff:172.23.0.1",
      "ts": "2026-06-09T14:05:00Z",
      "created_at": "2026-06-09T14:05:00Z",
      "hash": "469a7b82..."
    },
    {
      "id": "uuid",
      "principal_id": "alice-uuid",
      "action": "expense:report:approve",
      "decision": "deny",
      "matched_policy": "rbac_no_permission",
      "ts": "2026-06-09T14:06:00Z",
      "hash": "7055355c..."
    }
  ],
  "meta": { "total": 8, "page": 1, "limit": 10 }
}

# Filter denied events only
curl "http://localhost:3006/v1/audit?tenant_id=$TENANT_ID&decision=deny"

# Verify hash chain integrity
curl -X POST "http://localhost:3006/v1/audit/verify?tenant_id=$TENANT_ID"

{
  "success": true,
  "data": {
    "valid": true,
    "checked": 8,
    "message": "Hash chain verified: 8 events checked, all valid"
  }
}
```

---

## Step 8: Token Operations

```bash
# Introspect token (RFC 7662)
curl -X POST http://localhost:3001/auth/introspect \
  -H "Content-Type: application/json" \
  -d "{\"token\": \"$TOKEN\"}"

{
  "active": true,
  "sub": "68e5b981-...",
  "tenant_id": "e1a11440-...",
  "email": "admin@acme.com",
  "roles": ["tenant-admin"],
  "exp": 1749018229
}

# Revoke token (logout)
curl -X POST http://localhost:3001/auth/revoke \
  -H "Authorization: Bearer $TOKEN"

{ "success": true, "data": { "message": "Token revoked" } }

# Attempt to use revoked token
curl "http://localhost:3003/v1/expenses?tenant_id=$TENANT_ID" \
  -H "Authorization: Bearer $TOKEN"

{ "success": false, "error": { "code": "INVALID_TOKEN", "message": "Token is invalid or expired" } }

# JWKS public keys
curl http://localhost:3001/auth/.well-known/jwks.json

{
  "keys": [{
    "kty": "RSA",
    "kid": "key-1749014416977",
    "use": "sig",
    "alg": "RS256",
    "n": "0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAt...",
    "e": "AQAB"
  }]
}
```

---

## Step 9: Payroll (ABAC — Org Unit Restriction)

```bash
# Register Carol as payroll manager
# (after assigning payroll-manager role to her)

CAROL_TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d "{\"grant_type\":\"password\",\"email\":\"carol@acme.com\",\"password\":\"Carol@1234\",\"tenant_id\":\"$TENANT_ID\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])")

# Carol can see payroll (own org_unit = finance)
curl "http://localhost:3004/v1/payroll/salaries" \
  -H "Authorization: Bearer $CAROL_TOKEN"

{
  "success": true,
  "data": [
    { "name": "Bob Manager", "org_unit": "finance", "base_salary": 150000, "band": "L5" }
  ],
  "meta": { "total": 1, "org_unit_filter": "finance" }
}

# Alice (employee) cannot access payroll at all
curl "http://localhost:3004/v1/payroll/salaries" \
  -H "Authorization: Bearer $ALICE_TOKEN"

{ "success": false, "error": { "code": "FORBIDDEN" } }

# Run payroll cycle
curl -X POST http://localhost:3004/v1/payroll/run \
  -H "Authorization: Bearer $CAROL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"period": "2026-06"}'

{
  "success": true,
  "data": {
    "run_id": "uuid",
    "period": "2026-06",
    "status": "queued",
    "records_to_process": 1
  }
}
```

---

## Step 10: Cross-Tenant Isolation Proof

```bash
# Create a second tenant
TENANT2=$(curl -s -X POST http://localhost:3001/auth/tenants \
  -H "Content-Type: application/json" \
  -d '{"slug":"evil-corp","display_name":"Evil Corp","plan":"free","admin_email":"admin@evil.com","admin_password":"Evil@1234"}')
TENANT2_ID=$(echo $TENANT2 | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['tenant_id'])")

# Login to evil-corp
EVIL_TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d "{\"grant_type\":\"password\",\"email\":\"admin@evil.com\",\"password\":\"Evil@1234\",\"tenant_id\":\"$TENANT2_ID\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])")

# Try to access acme-corp expenses with evil-corp token
curl "http://localhost:3003/v1/expenses?tenant_id=$TENANT_ID" \
  -H "Authorization: Bearer $EVIL_TOKEN"

# BLOCKED — JWT tenant_id (evil-corp) != requested tenant_id (acme-corp)
{
  "success": false,
  "error": { "code": "TENANT_MISMATCH", "message": "Tenant context mismatch" }
}

# Even with correct tenant_id param, DB RLS filters out acme-corp data
# because the JWT carries evil-corp tenant_id → no rows returned
```
