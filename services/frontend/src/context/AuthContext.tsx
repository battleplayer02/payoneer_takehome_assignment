import React, { createContext, useContext, useState, useEffect } from 'react';

interface JwtPayload {
  sub: string;
  email: string;
  tenant_id: string;
  roles: string[];
  org_unit: string;
  iat: number;
  exp: number;
}

interface AuthState {
  token: string | null;
  user: JwtPayload | null;
  tenantId: string | null;
}

interface AuthContextValue extends AuthState {
  login: (token: string, refreshToken: string) => void;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function parseJwt(token: string): JwtPayload | null {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(atob(payload));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>(() => {
    const token = localStorage.getItem('acs_token');
    const user = token ? parseJwt(token) : null;
    return { token, user, tenantId: user?.tenant_id ?? null };
  });

  const login = (token: string, refreshToken: string) => {
    const user = parseJwt(token);
    localStorage.setItem('acs_token', token);
    localStorage.setItem('acs_refresh_token', refreshToken);
    setState({ token, user, tenantId: user?.tenant_id ?? null });
  };

  const logout = () => {
    localStorage.removeItem('acs_token');
    localStorage.removeItem('acs_refresh_token');
    setState({ token: null, user: null, tenantId: null });
  };

  // Auto-logout on token expiry
  useEffect(() => {
    if (!state.user) return;
    const msUntilExpiry = state.user.exp * 1000 - Date.now();
    if (msUntilExpiry <= 0) { logout(); return; }
    const timer = setTimeout(logout, msUntilExpiry);
    return () => clearTimeout(timer);
  }, [state.user]);

  return (
    <AuthContext.Provider value={{ ...state, login, logout, isAuthenticated: !!state.token }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
