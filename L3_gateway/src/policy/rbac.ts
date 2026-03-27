/**
 * Role-Based Access Control (RBAC)
 * Pure functions for role checking
 */

import { Session } from '../auth/types';
import { ForbiddenError } from '../types/errors';

/**
 * Read normalized role keys from AccessProfile.
 */
export function getUserRoleKeys(user: Session): string[] {
  return user.accessProfile?.roles?.map((r) => r.role_key) ?? [];
}

/**
 * Check if user has a specific role
 */
export function hasRole(user: Session, requiredRole: string): boolean {
  return getUserRoleKeys(user).includes(requiredRole);
}

/**
 * Check if user has any of the required roles
 */
export function hasAnyRole(user: Session, requiredRoles: string[]): boolean {
  const roleKeys = getUserRoleKeys(user);
  return requiredRoles.some((role) => roleKeys.includes(role));
}

/**
 * Check if user has all of the required roles
 */
export function hasAllRoles(user: Session, requiredRoles: string[]): boolean {
  const roleKeys = getUserRoleKeys(user);
  return requiredRoles.every((role) => roleKeys.includes(role));
}

/**
 * Assert that user has a specific role (throws if not)
 */
export function requireRole(user: Session, requiredRole: string): void {
  if (!hasRole(user, requiredRole)) {
    throw new ForbiddenError(`Missing required role: ${requiredRole}`);
  }
}

/**
 * Assert that user has any of the required roles (throws if not)
 */
export function requireAnyRole(user: Session, requiredRoles: string[]): void {
  if (!hasAnyRole(user, requiredRoles)) {
    throw new ForbiddenError(`Missing required role. Must have one of: ${requiredRoles.join(', ')}`);
  }
}

/**
 * Assert that user has all of the required roles (throws if not)
 */
export function requireAllRoles(user: Session, requiredRoles: string[]): void {
  if (!hasAllRoles(user, requiredRoles)) {
    throw new ForbiddenError(`Missing required roles. Must have all of: ${requiredRoles.join(', ')}`);
  }
}

/**
 * Common role definitions
 */
export const Roles = {
  // User roles
  USER: 'user',
  ADMIN: 'admin',
  
  // Dashboard roles
  DASHBOARD_READ: 'dashboard:read',
  DASHBOARD_WRITE: 'dashboard:write',
  DASHBOARD_DELETE: 'dashboard:delete',
  
  // Data access roles
  DATA_READ: 'data:read',
  DATA_WRITE: 'data:write',
  
  // Audit roles
  AUDIT_READ: 'audit:read',
} as const;

