/**
 * Permission checking middleware
 * 
 * Enforces RBAC at the gateway layer (Layer 2 of three-way security)
 * 
 * Usage:
 *   router.get('/api/dashboards', 
 *     sessionAuth,
 *     requirePermission('dashboards.read'),
 *     handleGetDashboards
 *   );
 */

import { Request, Response, NextFunction } from 'express';
import { logAuditEvent } from '../observability';

/**
 * Middleware factory that creates a permission check middleware
 * 
 * @param permissionKey Required permission key (e.g., 'dashboards.read')
 * @returns Express middleware function
 */
export function requirePermission(permissionKey: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Debug logging in development
    if (process.env.NODE_ENV === 'development') {
      console.log(`[requirePermission] Checking permission '${permissionKey}' for:`, {
        method: req.method,
        path: req.path,
        hasUser: !!req.user,
        hasAccessProfile: !!req.user?.accessProfile,
        permissionsCount: req.user?.accessProfile?.permissions?.length || 0,
      });
    }
    
    // Ensure user is authenticated (should be called after sessionAuth)
    if (!req.user) {
      if (process.env.NODE_ENV === 'development') {
        console.log(`[requirePermission] No user in request - returning 401`);
      }
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    // Check if AccessProfile exists
    if (!req.user.accessProfile) {
      console.error('[requirePermission] Session missing AccessProfile - identity sync may have failed');
      res.status(403).json({ 
        error: 'Forbidden',
        message: 'User identity not fully resolved'
      });
      return;
    }

    // Check if user has the required permission
    const hasPermission = req.user.accessProfile.permissions.includes(permissionKey);
    
    if (process.env.NODE_ENV === 'development') {
      console.log(`[requirePermission] Permission check result:`, {
        required: permissionKey,
        hasPermission,
        userPermissions: req.user.accessProfile.permissions,
      });
    }

    if (!hasPermission) {
      // Debug logging in development
      if (process.env.NODE_ENV === 'development') {
        const jobControlPerms = req.user.accessProfile.permissions.filter(p => p.startsWith('admin.job_control'));
        const venuePerms = req.user.accessProfile.permissions.filter(p => p.startsWith('admin.venues'));
        const scopePerms = req.user.accessProfile.permissions.filter(p => p.startsWith('admin.scope'));
        console.log('[requirePermission] Permission denied:', {
          required: permissionKey,
          total_permissions: req.user.accessProfile.permissions.length,
          user_permissions: req.user.accessProfile.permissions,
          user_roles: req.user.accessProfile.roles.map(r => r.role_key),
          has_job_control_perms: jobControlPerms,
          has_venue_perms: venuePerms,
          has_scope_perms: scopePerms,
          missing_permission: permissionKey.startsWith('admin.venues') || permissionKey.startsWith('admin.scope')
            ? 'Session needs refresh - log out and log back in after running venue management permissions SQL script'
            : jobControlPerms.length === 0 ? 'Session needs refresh - log out and log back in' : 'Some perms missing',
        });
      }

      // Log permission denial
      await logAuditEvent({
        event_type: 'permission_check',
        user_id: req.user.userId,
        action: 'permission_denied',
        resource: extractResource(permissionKey),
        success: false,
        metadata: {
          required_permission: permissionKey,
          user_permissions: req.user.accessProfile.permissions,
          user_roles: req.user.accessProfile.roles.map(r => r.role_key),
        },
      });

      res.status(403).json({
        error: 'Forbidden',
        message: `Insufficient permissions. Required: ${permissionKey}`,
      });
      return;
    }

    // Log successful permission check (optional, can be disabled for performance)
    // await logAuditEvent({
    //   event_type: 'permission_check',
    //   user_id: req.user.userId,
    //   action: 'permission_granted',
    //   resource: extractResource(permissionKey),
    //   success: true,
    //   metadata: {
    //     permission: permissionKey,
    //   },
    // });

    // Permission check passed, continue to handler
    next();
  };
}

/**
 * Extract resource name from permission key
 * e.g., 'dashboards.read' -> 'dashboards'
 */
function extractResource(permissionKey: string): string {
  const parts = permissionKey.split('.');
  return parts[0] || permissionKey;
}

/**
 * Middleware to check if user has any of the specified permissions
 * Useful for routes that require one of multiple permissions
 * 
 * @param permissionKeys Array of permission keys (user needs at least one)
 * @returns Express middleware function
 */
export function requireAnyPermission(permissionKeys: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user || !req.user.accessProfile) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const hasAnyPermission = permissionKeys.some(key =>
      req.user!.accessProfile.permissions.includes(key)
    );

    if (!hasAnyPermission) {
      await logAuditEvent({
        event_type: 'permission_check',
        user_id: req.user.userId,
        action: 'permission_denied',
        resource: 'multiple',
        success: false,
        metadata: {
          required_permissions: permissionKeys,
          user_permissions: req.user.accessProfile.permissions,
        },
      });

      res.status(403).json({
        error: 'Forbidden',
        message: `Insufficient permissions. Required one of: ${permissionKeys.join(', ')}`,
      });
      return;
    }

    next();
  };
}

/**
 * Middleware to check if user has all of the specified permissions
 * Useful for routes that require multiple permissions
 * 
 * @param permissionKeys Array of permission keys (user needs all)
 * @returns Express middleware function
 */
export function requireAllPermissions(permissionKeys: string[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user || !req.user.accessProfile) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const hasAllPermissions = permissionKeys.every(key =>
      req.user!.accessProfile.permissions.includes(key)
    );

    if (!hasAllPermissions) {
      const missing = permissionKeys.filter(
        key => !req.user!.accessProfile.permissions.includes(key)
      );

      await logAuditEvent({
        event_type: 'permission_check',
        user_id: req.user.userId,
        action: 'permission_denied',
        resource: 'multiple',
        success: false,
        metadata: {
          required_permissions: permissionKeys,
          missing_permissions: missing,
          user_permissions: req.user.accessProfile.permissions,
        },
      });

      res.status(403).json({
        error: 'Forbidden',
        message: `Insufficient permissions. Missing: ${missing.join(', ')}`,
      });
      return;
    }

    next();
  };
}

