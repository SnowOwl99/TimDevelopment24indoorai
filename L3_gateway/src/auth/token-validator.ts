/**
 * JWT token validation using Microsoft Entra ID JWKS
 */

import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { entraConfig } from '../config/entra';
import { TokenClaims } from './types';

// Cache JWKS client
const client = jwksClient({
  jwksUri: entraConfig.jwksUri,
  cache: true,
  cacheMaxAge: 86400000, // 24 hours
  rateLimit: true,
  jwksRequestsPerMinute: 10,
});

/**
 * Get signing key from JWKS
 */
function getKey(header: jwt.JwtHeader, callback: jwt.SigningKeyCallback): void {
  if (!header.kid) {
    callback(new Error('No kid in token header'));
    return;
  }

  client.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err);
      return;
    }
    const signingKey = key?.getPublicKey();
    callback(null, signingKey);
  });
}

/**
 * Validate and decode a JWT token from Microsoft Entra ID
 */
export async function validateToken(token: string): Promise<TokenClaims> {
  return new Promise((resolve, reject) => {
    jwt.verify(
      token,
      getKey,
      {
        issuer: entraConfig.issuer,
        audience: entraConfig.clientId, // Validate against SPA client ID
        algorithms: ['RS256'],
      },
      (err, decoded) => {
        if (err) {
          reject(new Error(`Token validation failed: ${err.message}`));
          return;
        }

        if (!decoded || typeof decoded !== 'object') {
          reject(new Error('Invalid token payload'));
          return;
        }

        // Type assertion - we know the shape from Entra ID
        const claims = decoded as TokenClaims;

        // Additional validation
        if (!claims.sub || !claims.oid) {
          reject(new Error('Missing required claims: sub or oid'));
          return;
        }

        // Check tenant ID if configured
        if (claims.tid && claims.tid !== entraConfig.tenantId) {
          reject(new Error('Token tenant ID does not match configured tenant'));
          return;
        }

        // Check expiration
        if (claims.exp && claims.exp < Date.now() / 1000) {
          reject(new Error('Token has expired'));
          return;
        }

        resolve(claims);
      }
    );
  });
}

