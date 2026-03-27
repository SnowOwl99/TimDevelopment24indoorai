'use client'

/**
 * Custom hook for permission checking
 * Uses the current user's access profile from the session
 */

import { useAuth } from './useAuth';
import { useMemo } from 'react';

export function usePermissions() {
  const { user, isLoading, isMsalLoading } = useAuth();
  const isAuthSettling = isLoading || isMsalLoading;

  // Extract permissions from AccessProfile
  // Permissions come from the full AccessProfile returned by /auth/me or /auth/exchange
  const permissions = useMemo(() => {
    if (!user) return [];
    
    // First, try to get permissions from AccessProfile (most reliable)
    if (user.accessProfile?.permissions && Array.isArray(user.accessProfile.permissions)) {
      return user.accessProfile.permissions;
    }
    
    // Fallback to permissions array on user object
    if (user.permissions && Array.isArray(user.permissions)) {
      return user.permissions;
    }
    
    // Last resort: empty array (permissions come from roles, but we need the full AccessProfile)
    return [];
  }, [user]);

  /**
   * Check if user has a specific permission
   * @param permission Permission key (e.g., "roles.read", "users.create")
   */
  function hasPermission(permission: string): boolean {
    return permissions.includes(permission);
  }

  /**
   * Check if user has any of the specified permissions
   * @param permissionList Array of permission keys
   */
  function hasAnyPermission(permissionList: string[]): boolean {
    return permissionList.some(perm => permissions.includes(perm));
  }

  /**
   * Check if user has all of the specified permissions
   * @param permissionList Array of permission keys
   */
  function hasAllPermissions(permissionList: string[]): boolean {
    return permissionList.every(perm => permissions.includes(perm));
  }

  /**
   * Check if user has a specific role
   * @param roleKey Role key (e.g., "OPS_NL_MANAGER")
   */
  function hasRole(roleKey: string): boolean {
    if (!user) return false;
    return user.roles?.includes(roleKey) || false;
  }

  /**
   * Check if user has any of the specified roles
   * @param roleList Array of role keys
   */
  function hasAnyRole(roleList: string[]): boolean {
    if (!user) return false;
    return roleList.some(role => user.roles?.includes(role) || false);
  }

  /**
   * Check if user has all of the specified roles
   * @param roleList Array of role keys
   */
  function hasAllRoles(roleList: string[]): boolean {
    if (!user) return false;
    return roleList.every(role => user.roles?.includes(role) || false);
  }

  return {
    permissions,
    isLoading: isAuthSettling,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasRole,
    hasAnyRole,
    hasAllRoles,
  };
}

