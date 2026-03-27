/**
 * Authentication-related types
 */

export interface TokenClaims {
  sub: string; // User ID (subject)
  oid: string; // Object ID (Azure AD user ID)
  email?: string;
  name?: string;
  preferred_username?: string;
  roles?: string[]; // App roles
  groups?: string[]; // Entra groups
  exp: number; // Expiration timestamp
  iss: string; // Issuer
  aud: string; // Audience
  tid: string; // Tenant ID
  iat?: number; // Issued at
  nbf?: number; // Not before
  // Optional Entra ID profile claims
  department?: string; // User's department
  jobTitle?: string; // User's job title/role
  officeLocation?: string; // Office location
  companyName?: string; // Company name
}

import type { AccessProfile } from '../types/l4-types';

export interface Session {
  sessionId: string;
  userId: string; // App user_id (UUID from L5a)
  entraOid: string; // Entra object ID
  email: string;
  name?: string;
  groups: string[]; // Entra group IDs (for reference)
  accessProfile: AccessProfile; // Full RBAC profile
  createdAt: Date;
  expiresAt: Date; // Min of session TTL and AccessProfile.expires_at
  lastSeenAt?: Date; // Updated on each validated request
  clientIp?: string;
  userAgent?: string;
}

export interface ExchangeRequest {
  idToken: string;
  accessToken?: string;
}

export interface ExchangeResponse {
  user: {
    userId: string;
    email: string;
    name?: string;
    roles: string[];
  };
  accessProfile: AccessProfile; // Full RBAC profile
}

