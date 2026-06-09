import { Request, Response, NextFunction } from 'express';
import * as jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { JwtPayload, ApiResponse } from '../types';

// ─── JWKS cache ─────────────────────────────────────────────────────────────
let cachedPublicKey: string | null = null;
let cacheExpiry = 0;

async function getPublicKey(): Promise<string> {
  if (cachedPublicKey && Date.now() < cacheExpiry) return cachedPublicKey;

  const jwksUri = process.env.JWKS_URI || 'http://auth-service:3001/auth/.well-known/jwks.json';
  try {
    const res = await fetch(jwksUri);
    const { keys } = await res.json() as { keys: Array<{ n: string; e: string; kid: string }> };
    if (!keys?.length) throw new Error('No keys in JWKS');

    // Convert JWK to PEM using Node crypto
    const { createPublicKey } = await import('crypto');
    const key = createPublicKey({ key: keys[0], format: 'jwk' });
    cachedPublicKey = key.export({ type: 'spki', format: 'pem' }) as string;
    cacheExpiry = Date.now() + 3600_000; // cache 1h
    return cachedPublicKey;
  } catch (err) {
    throw new Error(`Failed to fetch JWKS: ${err}`);
  }
}

// ─── Request ID Middleware ───────────────────────────────────────────────────
export function requestId(req: Request, _res: Response, next: NextFunction) {
  req.request_id = (req.headers['x-request-id'] as string) || uuidv4();
  next();
}

// ─── JWT Validation Middleware ───────────────────────────────────────────────
export function authenticate(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: { code: 'MISSING_TOKEN', message: 'Authorization header required' },
    } as ApiResponse);
  }

  const token = authHeader.split(' ')[1];

  getPublicKey()
    .then((publicKey) => {
      jwt.verify(token, publicKey, { algorithms: ['RS256'] }, (err, decoded) => {
        if (err) {
          return res.status(401).json({
            success: false,
            error: { code: 'INVALID_TOKEN', message: 'Token is invalid or expired' },
          } as ApiResponse);
        }

        const payload = decoded as JwtPayload;

        const headerTenantId = req.headers['x-tenant-id'] as string;
        if (headerTenantId && headerTenantId !== payload.tenant_id) {
          return res.status(403).json({
            success: false,
            error: { code: 'TENANT_MISMATCH', message: 'Tenant context mismatch' },
          } as ApiResponse);
        }

        req.user = payload;
        req.tenant_id = payload.tenant_id;
        next();
      });
    })
    .catch(() => {
      return res.status(401).json({
        success: false,
        error: { code: 'JWKS_ERROR', message: 'Could not verify token' },
      } as ApiResponse);
    });
}

// ─── Permission Check Middleware ─────────────────────────────────────────────
export function requirePermission(action: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
      } as ApiResponse);
    }

    const pdpUrl = process.env.PDP_URL || 'http://pdp-sidecar:3005';

    try {
      const input = {
        principal: {
          id: req.user.sub,
          tenant_id: req.user.tenant_id,
          roles: req.user.roles,
          org_unit: req.user.org_unit,
          email: req.user.email,
        },
        action,
        resource: {
          type: action.split(':')[1] || 'unknown',
          tenant_id: req.user.tenant_id,
          id: req.params.id,
          ...(req.body?.resource_attrs || {}),
        },
        context: {
          ip: req.ip,
          timestamp: new Date().toISOString(),
          request_id: req.request_id,
        },
      };

      const response = await fetch(`${pdpUrl}/authorize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Request-ID': req.request_id || uuidv4(),
        },
        body: JSON.stringify(input),
      });

      const decision = await response.json() as { allow: boolean; reason: string };

      // Emit audit event (fire-and-forget)
      emitAuditEvent({
        tenant_id: req.user.tenant_id,
        principal_id: req.user.sub,
        action,
        resource_type: action.split(':')[1] || 'unknown',
        resource_id: req.params.id,
        decision: decision.allow ? 'allow' : 'deny',
        matched_policy: decision.reason,
        ip_addr: req.ip,
        request_id: req.request_id || uuidv4(),
      }).catch(() => {});

      if (!decision.allow) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have permission to perform this action',
            details: { reason: decision.reason },
          },
        } as ApiResponse);
      }

      next();
    } catch {
      // Fail closed
      console.error(`PDP unreachable for action ${action}`);
      return res.status(403).json({
        success: false,
        error: { code: 'AUTHZ_UNAVAILABLE', message: 'Authorization service unavailable' },
      } as ApiResponse);
    }
  };
}

// ─── Tenant Isolation Middleware ─────────────────────────────────────────────
export function requireTenant(req: Request, res: Response, next: NextFunction) {
  if (!req.tenant_id) {
    return res.status(400).json({
      success: false,
      error: { code: 'MISSING_TENANT', message: 'Tenant context required' },
    } as ApiResponse);
  }
  next();
}

// ─── Audit Event Emitter ─────────────────────────────────────────────────────
async function emitAuditEvent(event: Record<string, unknown>) {
  const auditUrl = process.env.AUDIT_SERVICE_URL || 'http://audit-service:3006';
  await fetch(`${auditUrl}/internal/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  });
}
