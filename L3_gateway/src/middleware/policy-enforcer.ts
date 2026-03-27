/**
 * Policy enforcement middleware
 * Can be used to enforce policies at the route level
 */

import { Request, Response, NextFunction } from 'express';
import { Session } from '../auth/types';
import { hasAnyRole, hasRole } from '../policy/rbac';

/**
 * Middleware to enforce a role requirement
 */
export function requireRoleMiddleware(requiredRole: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const user = req.user as Session;
    if (!hasRole(user, requiredRole)) {
      res.status(403).json({ error: `Missing required role: ${requiredRole}` });
      return;
    }

    next();
  };
}

/**
 * Middleware to enforce any of multiple roles
 */
export function requireAnyRoleMiddleware(requiredRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const user = req.user as Session;
    const allowed = hasAnyRole(user, requiredRoles);

    if (!allowed) {
      res.status(403).json({
        error: `Missing required role. Must have one of: ${requiredRoles.join(', ')}`,
      });
      return;
    }

    next();
  };
}

