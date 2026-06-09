const BASE = {
  auth: '/api/auth',
  permissions: '/api/permissions',
  expenses: '/api/expenses',
  audit: '/api/audit',
  payroll: '/api/payroll',
  reporting: '/api/reporting',
  workflow: '/api/workflow',
  notifications: '/api/notifications',
  invoices: '/api/invoices',
};

function getToken() {
  return localStorage.getItem('acs_token');
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> ?? {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
  }
  return res.json();
}

// ─── Auth ────────────────────────────────────────────────────────────────────
export const authApi = {
  getTenantBySlug: (slug: string) =>
    request<{ success: boolean; data: { id: string; slug: string; display_name: string }[] }>(
      `${BASE.auth}/auth/tenants`
    ).then(res => res.data?.find(t => t.slug === slug) ?? null),

  login: async (email: string, password: string, tenantSlug: string) => {
    const tenant = await authApi.getTenantBySlug(tenantSlug);
    if (!tenant) throw new Error(`Tenant "${tenantSlug}" not found`);
    return request<{ access_token: string; refresh_token: string; token_type: string }>(
      `${BASE.auth}/auth/token`,
      {
        method: 'POST',
        body: JSON.stringify({ grant_type: 'password', email, password, tenant_id: tenant.id }),
      }
    );
  },

  refresh: (refresh_token: string) =>
    request<{ access_token: string; refresh_token: string }>(
      `${BASE.auth}/auth/token`,
      {
        method: 'POST',
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token }),
      }
    ),

  me: () => request<{ success: boolean; data: unknown }>(`${BASE.auth}/auth/me`),

  createTenant: (name: string, slug: string, adminEmail: string, adminPassword: string) =>
    request(`${BASE.auth}/auth/tenants`, {
      method: 'POST',
      body: JSON.stringify({ name, slug, admin_email: adminEmail, admin_password: adminPassword }),
    }),
};

// ─── Permissions / Users ─────────────────────────────────────────────────────
export const permissionsApi = {
  listUsers: (tenantId: string) =>
    request<{ success: boolean; data: User[] }>(
      `${BASE.permissions}/v1/users?tenant_id=${tenantId}`
    ),

  createUser: (data: CreateUserPayload) =>
    request(`${BASE.permissions}/v1/users`, { method: 'POST', body: JSON.stringify(data) }),

  listRoles: (tenantId: string) =>
    request<{ success: boolean; data: Role[] }>(
      `${BASE.permissions}/v1/roles?tenant_id=${tenantId}`
    ),

  createRole: (data: CreateRolePayload) =>
    request(`${BASE.permissions}/v1/roles`, { method: 'POST', body: JSON.stringify(data) }),

  deleteRole: (id: string) =>
    request(`${BASE.permissions}/v1/roles/${id}`, { method: 'DELETE' }),

  listPermissions: (tenantId: string) =>
    request<{ success: boolean; data: Permission[] }>(
      `${BASE.permissions}/v1/permissions?tenant_id=${tenantId}`
    ),

  getUserRoles: (userId: string, tenantId: string) =>
    request<{ success: boolean; data: UserRole[] }>(
      `${BASE.permissions}/v1/users/${userId}/roles?tenant_id=${tenantId}`
    ),

  assignRole: (userId: string, roleId: string, tenantId: string) =>
    request(`${BASE.permissions}/v1/users/${userId}/roles`, {
      method: 'POST',
      body: JSON.stringify({ role_id: roleId, tenant_id: tenantId }),
    }),

  revokeRole: (userId: string, roleId: string, tenantId: string) =>
    request(`${BASE.permissions}/v1/users/${userId}/roles/${roleId}?tenant_id=${tenantId}`, {
      method: 'DELETE',
    }),

  getEffectivePermissions: (userId: string, tenantId: string) =>
    request<{ success: boolean; data: Permission[] }>(
      `${BASE.permissions}/v1/users/${userId}/effective-permissions?tenant_id=${tenantId}`
    ),

  assignPermission: (roleId: string, permissionId: string, tenantId: string) =>
    request(`${BASE.permissions}/v1/roles/${roleId}/permissions`, {
      method: 'POST',
      body: JSON.stringify({ permission_id: permissionId, tenant_id: tenantId }),
    }),
};

// ─── Expenses ────────────────────────────────────────────────────────────────
export const expensesApi = {
  list: (tenantId: string) =>
    request<{ success: boolean; data: Expense[] }>(
      `${BASE.expenses}/v1/expenses?tenant_id=${tenantId}`
    ),

  create: (data: CreateExpensePayload) =>
    request<{ success: boolean; data: Expense }>(
      `${BASE.expenses}/v1/expenses`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  approve: (id: string, tenantId: string) =>
    request(`${BASE.expenses}/v1/expenses/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ tenant_id: tenantId }),
    }),

  reject: (id: string, tenantId: string, reason?: string) =>
    request(`${BASE.expenses}/v1/expenses/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ tenant_id: tenantId, reason }),
    }),
};

// ─── Audit ───────────────────────────────────────────────────────────────────
export const auditApi = {
  list: (tenantId: string, page = 1, limit = 20) =>
    request<{ success: boolean; data: AuditEvent[]; meta: { total: number; page: number; limit: number } }>(
      `${BASE.audit}/v1/audit?tenant_id=${tenantId}&page=${page}&limit=${limit}`
    ),

  verify: (tenantId: string) =>
    request<{ success: boolean; data: { valid: boolean; checked: number; message: string } }>(
      `${BASE.audit}/v1/audit/verify?tenant_id=${tenantId}`,
      { method: 'POST' }
    ),
};

// ─── Domain types ────────────────────────────────────────────────────────────
export interface User {
  id: string;
  email: string;
  name: string;
  tenant_id: string;
  org_unit?: string;
  created_at: string;
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  tenant_id: string;
  parent_role_id?: string;
  created_at: string;
}

export interface Permission {
  id: string;
  name: string;
  service: string;
  resource: string;
  action: string;
  description?: string;
}

export interface UserRole {
  role_id: string;
  role_name: string;
  assigned_at: string;
}

export interface Expense {
  id: string;
  tenant_id: string;
  submitter_id: string;
  submitter_email?: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  approved_at?: string;
  rejected_at?: string;
  rejection_reason?: string;
}

export interface AuditEvent {
  id: string;
  tenant_id: string;
  principal_id: string;
  action: string;
  resource_type: string;
  resource_id?: string;
  decision: 'allow' | 'deny';
  matched_policy?: string;
  ip_addr?: string;
  request_id?: string;
  created_at: string;
  ts?: string;        // backend field name
  hash?: string;
}

export interface CreateUserPayload {
  email: string;
  name: string;
  password: string;
  tenant_id: string;
  org_unit?: string;
}

export interface CreateRolePayload {
  name: string;
  description?: string;
  tenant_id: string;
  parent_role_id?: string;
}

export interface CreateExpensePayload {
  amount: number;
  currency: string;
  category: string;
  description: string;
  tenant_id: string;
}

// ─── Payroll ─────────────────────────────────────────────────────────────────
export const payrollApi = {
  listSalaries: () =>
    request<{ success: boolean; data: Record<string, unknown>[]; meta: unknown }>(`${BASE.payroll}/v1/payroll/salaries`),
  listRuns: () =>
    request<{ success: boolean; data: Record<string, unknown>[] }>(`${BASE.payroll}/v1/payroll/runs`),
  runPayroll: (period: string) =>
    request<{ success: boolean; data: { run_id: string; period: string; status: string; records_to_process: number } }>(
      `${BASE.payroll}/v1/payroll/run`,
      { method: 'POST', body: JSON.stringify({ period }) }
    ),
};

// ─── Reporting ───────────────────────────────────────────────────────────────
export const reportingApi = {
  getDashboard: () =>
    request<{ success: boolean; data: unknown }>(`${BASE.reporting}/v1/reports/dashboard`),
  exportReport: (format = 'json') =>
    request<{ success: boolean; data: { report_id: string; rows: number; download_url: string } }>(
      `${BASE.reporting}/v1/reports/export?format=${format}`
    ),
};

// ─── Workflow ─────────────────────────────────────────────────────────────────
export const workflowApi = {
  listTasks: (status?: string) =>
    request<{ success: boolean; data: Record<string, unknown>[]; meta: { total: number } }>(
      `${BASE.workflow}/v1/workflows${status ? `?status=${status}` : ''}`
    ),
  approveTask: (id: string) =>
    request(`${BASE.workflow}/v1/workflows/${id}/approve`, { method: 'POST' }),
  createTask: (data: { title: string; type?: string; due_date?: string; priority?: string }) =>
    request(`${BASE.workflow}/v1/workflows`, { method: 'POST', body: JSON.stringify(data) }),
};

// ─── Notifications ────────────────────────────────────────────────────────────
export const notificationApi = {
  list: (unreadOnly = false) =>
    request<{ success: boolean; data: Record<string, unknown>[]; meta: { total: number; unread: number } }>(
      `${BASE.notifications}/v1/notifications${unreadOnly ? '?unread_only=true' : ''}`
    ),
  markRead: (id: string) =>
    request(`${BASE.notifications}/v1/notifications/${id}/read`, { method: 'POST' }),
};

// ─── Invoices ─────────────────────────────────────────────────────────────────
export const invoiceApi = {
  listInvoices: (status?: string) =>
    request<{ success: boolean; data: Record<string, unknown>[]; meta: { total: number; pending_count: number; overdue_count: number; total_amount: number } }>(
      `${BASE.invoices}/v1/invoices${status ? `?status=${status}` : ''}`
    ),
  exportInvoices: (format = 'json') =>
    request<{ success: boolean; data: { report_id?: string; records: number; download_url: string } }>(
      `${BASE.invoices}/v1/invoices/export?format=${format}`
    ),
};
