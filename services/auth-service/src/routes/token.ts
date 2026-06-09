import { Router, Request, Response } from 'express';
import {
  authenticateUser, generateTokens, revokeToken, rotateRefreshToken, isRevoked
} from '../services/token.service';
import * as jwt from 'jsonwebtoken';
import { JwtPayload } from '../../../../shared/types';

export const tokenRoutes = Router();

// POST /auth/token  — password or refresh_token grant
tokenRoutes.post('/token', async (req: Request, res: Response) => {
  const { grant_type, email, password, refresh_token, tenant_id } = req.body;

  if (!tenant_id) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_TENANT', message: 'tenant_id required' } });
  }

  try {
    if (grant_type === 'password') {
      if (!email || !password) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_CREDENTIALS', message: 'email and password required' } });
      }

      const user = await authenticateUser(email, password, tenant_id);
      if (!user) {
        return res.status(401).json({ success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
      }

      const tokens = await generateTokens(user);
      return res.json({ success: true, data: tokens });
    }

    if (grant_type === 'refresh_token') {
      if (!refresh_token) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_TOKEN', message: 'refresh_token required' } });
      }

      const tokens = await rotateRefreshToken(refresh_token);
      if (!tokens) {
        return res.status(401).json({ success: false, error: { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token is invalid or expired' } });
      }

      return res.json({ success: true, data: tokens });
    }

    return res.status(400).json({ success: false, error: { code: 'UNSUPPORTED_GRANT', message: `Unsupported grant_type: ${grant_type}` } });
  } catch (err) {
    console.error('Token error:', err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
});

// POST /auth/revoke  — revoke an access token
tokenRoutes.post('/revoke', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(400).json({ success: false, error: { code: 'MISSING_TOKEN', message: 'Token required' } });
  }

  const token = authHeader.split(' ')[1];
  try {
    // Decode without verify to get jti (we trust our own tokens here)
    const decoded = jwt.decode(token) as JwtPayload;
    if (!decoded?.jti || !decoded?.exp) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'Cannot decode token' } });
    }

    await revokeToken(decoded.jti, decoded.exp);
    return res.json({ success: true, data: { message: 'Token revoked' } });
  } catch (err) {
    console.error('Revoke error:', err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
});

// POST /auth/introspect  — token introspection (RFC 7662)
tokenRoutes.post('/introspect', async (req: Request, res: Response) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ active: false });

  try {
    const decoded = jwt.decode(token) as JwtPayload;
    if (!decoded) return res.json({ active: false });

    const revoked = await isRevoked(decoded.jti);
    if (revoked || decoded.exp < Math.floor(Date.now() / 1000)) {
      return res.json({ active: false });
    }

    return res.json({
      active: true,
      sub: decoded.sub,
      tenant_id: decoded.tenant_id,
      email: decoded.email,
      roles: decoded.roles,
      exp: decoded.exp,
      iat: decoded.iat,
    });
  } catch {
    return res.json({ active: false });
  }
});
