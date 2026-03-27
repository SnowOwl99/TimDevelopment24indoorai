/**
 * User profile request handlers
 */

import { Request } from 'express';
import { L4aClient } from '../clients/l4a-client';
import { getUserRoleKeys, hasRole, Roles } from '../policy/rbac';
import { requireOwnership } from '../policy/abac';
import type { GetUserProfileRequest, UpdateUserProfileRequest } from '../types/api-requests';
import type { UserProfileResponse, UserProfile } from '../types/api-responses';
/**
 * Get user profile
 */
export async function getUserProfileHandler(
  req: GetUserProfileRequest
): Promise<UserProfileResponse> {
  const targetUserId = req.params?.userId || req.user.userId;
  const userRoleKeys = getUserRoleKeys(req.user);

  // Users can view their own profile, admins can view any profile
  if (targetUserId !== req.user.userId && !hasRole(req.user, Roles.ADMIN)) {
    requireOwnership(req.user, targetUserId);
  }

  const client = new L4aClient();
  const profile = await client.getUserProfile(targetUserId);

  // Transform to API response format
  const userProfile: UserProfile = {
    userId: req.user.userId,
    email: req.user.email,
    name: req.user.name,
    roles: userRoleKeys,
    preferences: profile as Record<string, unknown> | undefined,
    createdAt: new Date().toISOString(), // Would come from L4a in real implementation
  };

  return { data: userProfile };
}

/**
 * Update user profile
 */
export async function updateUserProfileHandler(
  req: UpdateUserProfileRequest
): Promise<UserProfileResponse> {
  const userRoleKeys = getUserRoleKeys(req.user);

  // Users can only update their own profile (unless admin)
  if (!hasRole(req.user, Roles.ADMIN)) {
    requireOwnership(req.user, req.user.userId);
  }

  const client = new L4aClient();
  const updated = await client.updateUserProfile(req.user.userId, {
    name: req.body.name,
    preferences: req.body.preferences,
  });

  const userProfile: UserProfile = {
    userId: req.user.userId,
    email: req.user.email,
    name: req.body.name || req.user.name,
    roles: userRoleKeys,
    preferences: updated as Record<string, unknown> | undefined,
    createdAt: new Date().toISOString(),
  };

  return { data: userProfile };
}

