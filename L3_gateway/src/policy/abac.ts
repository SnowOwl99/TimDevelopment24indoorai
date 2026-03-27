/**
 * Attribute-Based Access Control (ABAC)
 * Pure functions for attribute-based authorization
 */

import { Session } from '../auth/types';
import { ForbiddenError } from '../types/errors';

/**
 * Check if user owns a resource (by userId)
 */
export function ownsResource(user: Session, resourceOwnerId: string): boolean {
  return user.userId === resourceOwnerId;
}

/**
 * Assert that user owns a resource (throws if not)
 */
export function requireOwnership(user: Session, resourceOwnerId: string): void {
  if (!ownsResource(user, resourceOwnerId)) {
    throw new ForbiddenError('You do not have permission to access this resource');
  }
}

/**
 * Check if user is in a specific group
 */
export function isInGroup(user: Session, groupId: string): boolean {
  return user.groups?.includes(groupId) ?? false;
}

/**
 * Check if user is in any of the specified groups
 */
export function isInAnyGroup(user: Session, groupIds: string[]): boolean {
  return groupIds.some((groupId) => user.groups?.includes(groupId) ?? false);
}

/**
 * Assert that user is in a specific group (throws if not)
 */
export function requireGroup(user: Session, groupId: string): void {
  if (!isInGroup(user, groupId)) {
    throw new ForbiddenError(`Missing required group: ${groupId}`);
  }
}

/**
 * Check if user's email domain matches
 */
export function hasEmailDomain(user: Session, domain: string): boolean {
  return user.email.endsWith(`@${domain}`);
}

/**
 * Assert that user's email domain matches (throws if not)
 */
export function requireEmailDomain(user: Session, domain: string): void {
  if (!hasEmailDomain(user, domain)) {
    throw new ForbiddenError(`Access restricted to ${domain} domain`);
  }
}

