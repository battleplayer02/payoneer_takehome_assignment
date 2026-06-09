import { Router } from 'express';
import { getPublicKeyJwk } from '../services/token.service';

export const jwksRoutes = Router();

// GET /auth/.well-known/jwks.json
jwksRoutes.get('/.well-known/jwks.json', (_req, res) => {
  const jwk = getPublicKeyJwk();
  res.json({ keys: [jwk] });
});

// GET /auth/.well-known/openid-configuration
jwksRoutes.get('/.well-known/openid-configuration', (_req, res) => {
  const base = process.env.BASE_URL || 'http://localhost:3001';
  res.json({
    issuer: base,
    authorization_endpoint: `${base}/auth/authorize`,
    token_endpoint: `${base}/auth/token`,
    jwks_uri: `${base}/auth/.well-known/jwks.json`,
    introspection_endpoint: `${base}/auth/introspect`,
    revocation_endpoint: `${base}/auth/revoke`,
    grant_types_supported: ['password', 'refresh_token', 'client_credentials'],
    token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
  });
});
