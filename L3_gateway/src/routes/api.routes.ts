/**
 * Protected API routes
 * These routes require authentication via session cookie
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requireParams } from '../middleware/request-validator';
import { requirePermission } from '../middleware/permission-check';
import {
  getDashboardsHandler,
  getDashboardHandler,
  createDashboardHandler,
  updateDashboardHandler,
  deleteDashboardHandler,
} from '../handlers/dashboard.handler';
import {
  getUserProfileHandler,
  updateUserProfileHandler,
} from '../handlers/user.handler';
import {
  getDataHandler,
  getDataSourcesHandler,
} from '../handlers/data.handler';
import { GatewayError } from '../types/errors';

const router = Router();

// All routes below require authentication
router.use(sessionAuth);

/**
 * GET /api/me
 * Alias for /auth/me (for convenience)
 * Returns full user info and AccessProfile
 */
router.get('/me', (req: Request, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Return full user info and AccessProfile (same as /auth/me)
  res.status(200).json({
    user: {
      userId: req.user.userId,
      email: req.user.email,
      name: req.user.name,
      roles: req.user.accessProfile.roles.map(r => r.role_key),
    },
    accessProfile: req.user.accessProfile,
  });
});

/**
 * Dashboard routes
 * 
 * Example of permission-based access control:
 * - GET requires 'dashboards.read'
 * - POST requires 'dashboards.create'
 * - PUT requires 'dashboards.update'
 * - DELETE requires 'dashboards.delete'
 */
router.get('/dashboards', requirePermission('dashboards.read'), async (req: Request, res: Response) => {
  try {
    const result = await getDashboardsHandler(req as any);
    // TODO: Apply scope filtering here (Layer 3 of three-way security)
    // const filtered = filterByScope(result, req.user.accessProfile.scope);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/dashboards/:id', requireParams('id'), async (req: Request, res: Response) => {
  try {
    const result = await getDashboardHandler(req as any);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/dashboards', requirePermission('dashboards.create'), async (req: Request, res: Response) => {
  try {
    const result = await createDashboardHandler(req as any);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/dashboards/:id', requireParams('id'), requirePermission('dashboards.update'), async (req: Request, res: Response) => {
  try {
    const result = await updateDashboardHandler(req as any);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/dashboards/:id', requireParams('id'), requirePermission('dashboards.delete'), async (req: Request, res: Response) => {
  try {
    await deleteDashboardHandler(req as any);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * User profile routes
 */
router.get('/users/profile', async (req: Request, res: Response) => {
  try {
    const result = await getUserProfileHandler(req as any);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/users/:userId/profile', requireParams('userId'), async (req: Request, res: Response) => {
  try {
    const result = await getUserProfileHandler(req as any);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/users/profile', async (req: Request, res: Response) => {
  try {
    const result = await updateUserProfileHandler(req as any);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Data access routes
 */
router.get('/data/sources', async (req: Request, res: Response) => {
  try {
    const result = await getDataSourcesHandler();
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/data/query', async (req: Request, res: Response) => {
  try {
    const result = await getDataHandler(req as any);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Error handler helper
 */
function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
    });
  } else if (error instanceof Error) {
    console.error('Unhandled error:', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error.message,
    });
  } else {
    res.status(500).json({ error: 'Unknown error' });
  }
}

export default router;

