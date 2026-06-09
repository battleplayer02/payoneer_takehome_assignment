#!/bin/bash
# ─── Seed script: create a demo tenant + users ────────────────────────────────
set -e

BASE_URL=${1:-http://localhost}

echo "==> Seeding demo tenant..."
TENANT=$(curl -s -X POST "$BASE_URL:3001/auth/tenants" \
  -H "Content-Type: application/json" \
  -d '{
    "slug": "demo-corp",
    "display_name": "Demo Corporation",
    "plan": "pro",
    "admin_email": "admin@demo-corp.com",
    "admin_password": "Admin@1234"
  }')
echo $TENANT | python3 -m json.tool 2>/dev/null || echo $TENANT

TENANT_ID=$(echo $TENANT | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['tenant_id'])" 2>/dev/null)
echo "Tenant ID: $TENANT_ID"

echo ""
echo "==> Creating employee user..."
curl -s -X POST "$BASE_URL:3001/auth/users/register" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"alice@demo-corp.com\",
    \"password\": \"Alice@1234\",
    \"tenant_id\": \"$TENANT_ID\",
    \"display_name\": \"Alice Smith\"
  }" | python3 -m json.tool 2>/dev/null

echo ""
echo "==> Creating finance manager user..."
curl -s -X POST "$BASE_URL:3001/auth/users/register" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"bob@demo-corp.com\",
    \"password\": \"Bob@1234\",
    \"tenant_id\": \"$TENANT_ID\",
    \"display_name\": \"Bob Manager\"
  }" | python3 -m json.tool 2>/dev/null

echo ""
echo "==> Creating payroll manager user..."
PAYROLL_RESP=$(curl -s -X POST "$BASE_URL:3001/auth/users/register" \
  -H "Content-Type: application/json" \
  -d "{
    \"email\": \"carol@demo-corp.com\",
    \"password\": \"Carol@1234\",
    \"tenant_id\": \"$TENANT_ID\",
    \"display_name\": \"Carol Payroll\",
    \"org_unit\": \"finance\"
  }")
CAROL_ID=$(echo $PAYROLL_RESP | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['id'])" 2>/dev/null)
echo $PAYROLL_RESP | python3 -m json.tool 2>/dev/null

echo ""
echo "==> Logging in as admin to get token..."
TOKEN_RESP=$(curl -s -X POST "$BASE_URL:3001/auth/token" \
  -H "Content-Type: application/json" \
  -d "{
    \"grant_type\": \"password\",
    \"email\": \"admin@demo-corp.com\",
    \"password\": \"Admin@1234\",
    \"tenant_id\": \"$TENANT_ID\"
  }")
ACCESS_TOKEN=$(echo $TOKEN_RESP | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['access_token'])" 2>/dev/null)
echo "Got admin token: ${ACCESS_TOKEN:0:30}..."

echo ""
echo "==> Getting user IDs for role assignment and org hierarchy..."
ALICE_ID=$(curl -s "$BASE_URL:3002/v1/users?tenant_id=$TENANT_ID" \
  | python3 -c "import sys,json; users=json.load(sys.stdin)['data']; [print(u['id']) for u in users if 'alice' in u['email']]" 2>/dev/null)
BOB_ID=$(curl -s "$BASE_URL:3002/v1/users?tenant_id=$TENANT_ID" \
  | python3 -c "import sys,json; users=json.load(sys.stdin)['data']; [print(u['id']) for u in users if 'bob' in u['email']]" 2>/dev/null)
echo "Alice ID: $ALICE_ID"
echo "Bob ID:   $BOB_ID"

echo ""
echo "==> Getting role IDs..."
FINANCE_MANAGER_ROLE=$(curl -s "$BASE_URL:3002/v1/roles?tenant_id=$TENANT_ID" \
  | python3 -c "import sys,json; roles=json.load(sys.stdin)['data']; [print(r['id']) for r in roles if r['name']=='finance-manager']" 2>/dev/null)
PAYROLL_ROLE=$(curl -s "$BASE_URL:3002/v1/roles?tenant_id=$TENANT_ID" \
  | python3 -c "import sys,json; roles=json.load(sys.stdin)['data']; [print(r['id']) for r in roles if r['name']=='payroll-manager']" 2>/dev/null)
echo "Finance Manager role: $FINANCE_MANAGER_ROLE"
echo "Payroll Manager role: $PAYROLL_ROLE"

echo ""
echo "==> Assigning finance-manager role to Bob..."
curl -s -X POST "$BASE_URL:3002/v1/users/$BOB_ID/roles" \
  -H "Content-Type: application/json" \
  -d "{\"role_id\": \"$FINANCE_MANAGER_ROLE\", \"tenant_id\": \"$TENANT_ID\"}" | python3 -m json.tool 2>/dev/null

echo ""
echo "==> Assigning payroll-manager role to Carol..."
if [ -n "$CAROL_ID" ] && [ -n "$PAYROLL_ROLE" ]; then
  curl -s -X POST "$BASE_URL:3002/v1/users/$CAROL_ID/roles" \
    -H "Content-Type: application/json" \
    -d "{\"role_id\": \"$PAYROLL_ROLE\", \"tenant_id\": \"$TENANT_ID\"}" | python3 -m json.tool 2>/dev/null
fi

echo ""
echo "==> Seeding org hierarchy (Bob manages Alice)..."
# Direct DB insert for org hierarchy (requires psql access)
PGPASSWORD=postgres psql -h localhost -U postgres -d access_control \
  -c "INSERT INTO org_hierarchy (manager_id, report_id, tenant_id) VALUES ('$BOB_ID', '$ALICE_ID', '$TENANT_ID') ON CONFLICT DO NOTHING;" 2>/dev/null \
  && echo "Org hierarchy seeded" || echo "Org hierarchy insert skipped (psql not available or already seeded)"

echo ""
echo "==> Done! Demo tenant fully seeded."
echo "    Tenant ID:  $TENANT_ID"
echo "    Admin:      admin@demo-corp.com  / Admin@1234  (tenant-admin)"
echo "    Employee:   alice@demo-corp.com  / Alice@1234  (employee)"
echo "    Manager:    bob@demo-corp.com    / Bob@1234    (finance-manager)"
echo "    Payroll:    carol@demo-corp.com  / Carol@1234  (payroll-manager)"
echo ""
echo "Try: curl -X POST $BASE_URL:3001/auth/token -H 'Content-Type: application/json' -d '{\"grant_type\":\"password\",\"email\":\"admin@demo-corp.com\",\"password\":\"Admin@1234\",\"tenant_id\":\"$TENANT_ID\"}'"
