import * as jwt from 'jsonwebtoken';
import * as crypto from 'crypto';
import { generateKeyPairSync } from 'crypto';
import { createClient } from 'redis';
import { v4 as uuidv4 } from 'uuid';
import { JwtPayload } from '../../../../shared/types';
import { queryOne } from '../../../../shared/database/client';

// ─── Key Management ─────────────────────────────────────────────────────────
// In production: keys fetched from HashiCorp Vault
// For dev: generate an RSA key pair at startup

let privateKey: string;
let publicKey: string;
let keyId: string;

export function getOrGenerateKeys() {
  if (!privateKey) {
    const existing_private = process.env.JWT_PRIVATE_KEY;
    const existing_public = process.env.JWT_PUBLIC_KEY;

    if (existing_private && existing_public) {
      privateKey = existing_private.replace(/\\n/g, '\n');
      publicKey = existing_public.replace(/\\n/g, '\n');
      keyId = process.env.JWT_KEY_ID || 'key-1';
    } else {
      const { privateKey: pk, publicKey: pub } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });
      privateKey = pk;
      publicKey = pub;
      keyId = `key-${Date.now()}`;
      console.log('Generated new RSA key pair (dev mode)');
    }
  }
  return { privateKey, publicKey, keyId };
}

export function getPublicKeyJwk() {
  const { publicKey: pub, keyId: kid } = getOrGenerateKeys();
  const keyObject = crypto.createPublicKey(pub);
  const jwk = keyObject.export({ format: 'jwk' });
  return { ...jwk, kid, alg: 'RS256', use: 'sig' };
}

// ─── Redis Client ────────────────────────────────────────────────────────────
let redisClient: ReturnType<typeof createClient> | null = null;

export async function getRedis() {
  if (!redisClient) {
    redisClient = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379',
    });
    redisClient.on('error', (err) => console.error('Redis error:', err));
    await redisClient.connect();
  }
  return redisClient;
}

// ─── Token Generation ────────────────────────────────────────────────────────
export interface TokenSet {
  access_token: string;
  refresh_token: string;
  id_token?: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
}

export async function generateTokens(
  user: { id: string; tenant_id: string; email: string; roles: string[]; org_unit?: string },
  scope = 'openid profile'
): Promise<TokenSet> {
  const { privateKey: pk, keyId: kid } = getOrGenerateKeys();
  const jti = uuidv4();
  const refreshJti = uuidv4();

  const accessPayload: Omit<JwtPayload, 'iat' | 'exp'> = {
    sub: user.id,
    tenant_id: user.tenant_id,
    email: user.email,
    roles: user.roles,
    org_unit: user.org_unit,
    jti,
    scope,
    type: 'access',
  };

  const access_token = jwt.sign(accessPayload, pk, {
    algorithm: 'RS256',
    expiresIn: '1h',
    keyid: kid,
    issuer: process.env.JWT_ISSUER || 'http://auth-service:3001',
    audience: process.env.JWT_AUDIENCE || 'access-control-system',
  });

  const refresh_token = jwt.sign(
    { sub: user.id, tenant_id: user.tenant_id, jti: refreshJti, type: 'refresh' },
    pk,
    { algorithm: 'RS256', expiresIn: '7d', keyid: kid }
  );

  // Store refresh token in Redis
  const redis = await getRedis();
  await redis.setEx(
    `refresh:${refreshJti}`,
    7 * 24 * 3600,
    JSON.stringify({ user_id: user.id, tenant_id: user.tenant_id, access_jti: jti })
  );

  return {
    access_token,
    refresh_token,
    token_type: 'Bearer',
    expires_in: 3600,
    scope,
  };
}

// ─── Token Revocation ────────────────────────────────────────────────────────
export async function revokeToken(jti: string, exp: number): Promise<void> {
  const redis = await getRedis();
  const ttl = exp - Math.floor(Date.now() / 1000);
  if (ttl > 0) {
    await redis.setEx(`blocklist:${jti}`, ttl, '1');
  }
}

export async function isRevoked(jti: string): Promise<boolean> {
  const redis = await getRedis();
  const val = await redis.get(`blocklist:${jti}`);
  return val !== null;
}

// ─── User Authentication ─────────────────────────────────────────────────────
import * as bcrypt from 'bcrypt';

export async function authenticateUser(
  email: string,
  password: string,
  tenantId: string
): Promise<{ id: string; tenant_id: string; email: string; roles: string[]; org_unit?: string } | null> {
  const user = await queryOne<{
    id: string; tenant_id: string; email: string; password_hash: string; status: string;
  }>(
    `SELECT u.id, u.tenant_id, u.email, u.password_hash, u.status
     FROM users u
     WHERE u.email = $1 AND u.tenant_id = $2 AND u.status = 'active'`,
    [email, tenantId]
  );

  if (!user) return null;

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return null;

  // Fetch roles
  const roles = await getUserRoles(user.id, tenantId);

  return {
    id: user.id,
    tenant_id: user.tenant_id,
    email: user.email,
    roles,
  };
}

export async function getUserRoles(userId: string, tenantId: string): Promise<string[]> {
  const rows = await queryOne<{ roles: string[] }>(
    `SELECT ARRAY_AGG(r.name) as roles
     FROM user_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1 AND ur.tenant_id = $2
       AND (ur.valid_until IS NULL OR ur.valid_until > NOW())
       AND (ur.valid_from IS NULL OR ur.valid_from <= NOW())`,
    [userId, tenantId]
  );
  return rows?.roles?.filter(Boolean) || [];
}

// ─── Refresh Token Rotation ─────────────────────────────────────────────────
export async function rotateRefreshToken(
  refreshToken: string
): Promise<TokenSet | null> {
  const { privateKey: pk } = getOrGenerateKeys();

  let payload: { sub: string; tenant_id: string; jti: string };
  try {
    payload = jwt.verify(refreshToken, pk) as typeof payload;
  } catch {
    return null;
  }

  const redis = await getRedis();
  const stored = await redis.get(`refresh:${payload.jti}`);
  if (!stored) return null; // already used or expired

  // Revoke old refresh token (rotation)
  await redis.del(`refresh:${payload.jti}`);

  const sessionData = JSON.parse(stored);

  // Get fresh user data
  const user = await queryOne<{ id: string; tenant_id: string; email: string }>(
    `SELECT id, tenant_id, email FROM users WHERE id = $1 AND status = 'active'`,
    [sessionData.user_id]
  );
  if (!user) return null;

  const roles = await getUserRoles(user.id, user.tenant_id);
  return generateTokens({ ...user, roles });
}
