/**
 * Admin/RBAC routes
 * These routes require authentication and specific permissions
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission, requireAnyPermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { L4bClient } from '../clients/l4b-client';
import { GatewayError } from '../types/errors';
import {
  listSessions,
  getSessionForAdmin,
  invalidateSession,
  invalidateSessionsForUser,
  getSessionCookieOptions,
} from '../auth/session-manager';
import { logAuditEvent } from '../observability';

const router = Router();
const l4aClient = new L4aClient();
const l4bClient = new L4bClient();

// All routes require authentication
router.use(sessionAuth);

// Debug logging middleware for admin routes (development only)
if (process.env.NODE_ENV === 'development') {
  router.use((req, res, next) => {
    console.log(`[admin.routes] ${req.method} ${req.path}`, {
      query: req.query,
      hasUser: !!req.user,
      userId: req.user?.userId,
    });
    next();
  });
}

/**
 * Role Management Routes
 */
router.get('/roles', requirePermission('roles.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      department_id: req.query.department_id ? parseInt(req.query.department_id as string) : undefined,
      is_active: req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined,
      search: req.query.search as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getRoles(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/roles/:id', requirePermission('roles.read'), async (req: Request, res: Response) => {
  try {
    const roleId = parseInt(req.params.id);
    if (isNaN(roleId)) {
      res.status(400).json({ error: 'Invalid role ID' });
      return;
    }
    const result = await l4aClient.getRole(roleId);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/roles', requirePermission('roles.create'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.createRole(req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/roles/:id', requirePermission('roles.update'), async (req: Request, res: Response) => {
  try {
    const roleId = parseInt(req.params.id);
    if (isNaN(roleId)) {
      res.status(400).json({ error: 'Invalid role ID' });
      return;
    }
    const result = await l4aClient.updateRole(roleId, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/roles/:id', requirePermission('roles.delete'), async (req: Request, res: Response) => {
  try {
    const roleId = parseInt(req.params.id);
    if (isNaN(roleId)) {
      res.status(400).json({ error: 'Invalid role ID' });
      return;
    }
    await l4aClient.deleteRole(roleId);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/roles/:id/permissions', requirePermission('roles.manage_permissions'), async (req: Request, res: Response) => {
  try {
    const roleId = parseInt(req.params.id);
    if (isNaN(roleId)) {
      res.status(400).json({ error: 'Invalid role ID' });
      return;
    }
    const { permission_ids } = req.body;
    if (!Array.isArray(permission_ids)) {
      res.status(400).json({ error: 'permission_ids must be an array' });
      return;
    }
    const result = await l4aClient.assignPermissionsToRole(roleId, permission_ids);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * User Management Routes
 */
router.get('/users', requirePermission('users.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      is_active: req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined,
      search: req.query.search as string | undefined,
      department_id: req.query.department_id ? parseInt(req.query.department_id as string) : undefined,
      department_key: req.query.department_key as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getUsers(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/users/:id', requirePermission('users.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getUser(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/users/:id', requirePermission('users.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.updateUser(req.params.id, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/users/:id/roles', requirePermission('users.manage_roles'), async (req: Request, res: Response) => {
  try {
    const { role_id, scope } = req.body;
    if (!role_id) {
      res.status(400).json({ error: 'role_id is required' });
      return;
    }
    const result = await l4aClient.assignRoleToUser(req.params.id, role_id, scope);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/users/:id/roles/:roleId', requirePermission('users.manage_roles'), async (req: Request, res: Response) => {
  try {
    const roleId = parseInt(req.params.roleId);
    if (isNaN(roleId)) {
      res.status(400).json({ error: 'Invalid role ID' });
      return;
    }
    const result = await l4aClient.removeRoleFromUser(req.params.id, roleId);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Permission Management Routes
 */
router.get('/permissions', requirePermission('permissions.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      resource: req.query.resource as string | undefined,
      action: req.query.action as string | undefined,
      search: req.query.search as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 1000,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getPermissions(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Department Routes
 */
router.get('/departments', requirePermission('permissions.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getDepartments();
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Role Assignment Rules Routes
 */
router.get('/role-assignment-rules', requirePermission('roles.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      role_id: req.query.role_id ? parseInt(req.query.role_id as string) : undefined,
      is_active: req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getRoleAssignmentRules(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/role-assignment-rules/:id', requirePermission('roles.read'), async (req: Request, res: Response) => {
  try {
    const ruleId = parseInt(req.params.id);
    if (isNaN(ruleId)) {
      res.status(400).json({ error: 'Invalid rule ID' });
      return;
    }
    const result = await l4aClient.getRoleAssignmentRule(ruleId);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/role-assignment-rules', requirePermission('roles.create'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.createRoleAssignmentRule(req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/role-assignment-rules/:id', requirePermission('roles.update'), async (req: Request, res: Response) => {
  try {
    const ruleId = parseInt(req.params.id);
    if (isNaN(ruleId)) {
      res.status(400).json({ error: 'Invalid rule ID' });
      return;
    }
    const result = await l4aClient.updateRoleAssignmentRule(ruleId, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/role-assignment-rules/:id', requirePermission('roles.delete'), async (req: Request, res: Response) => {
  try {
    const ruleId = parseInt(req.params.id);
    if (isNaN(ruleId)) {
      res.status(400).json({ error: 'Invalid rule ID' });
      return;
    }
    await l4aClient.deleteRoleAssignmentRule(ruleId);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Job Control Routes
 */
// Job Definitions
router.get('/job-control/jobs', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  // Debug logging
  if (process.env.NODE_ENV === 'development') {
    console.log('[GET /api/admin/job-control/jobs] Request received:', {
      method: req.method,
      path: req.path,
      query: req.query,
      userId: req.user?.userId,
      permissions: req.user?.accessProfile?.permissions?.length || 0,
    });
  }
  
  try {
    const filters = {
      search: req.query.search as string | undefined,
      is_enabled: req.query.is_enabled !== undefined ? req.query.is_enabled === 'true' : undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    
    if (process.env.NODE_ENV === 'development') {
      console.log('[GET /api/admin/job-control/jobs] Calling L4a with filters:', filters);
    }
    
    const result = await l4aClient.getJobDefinitions(filters);
    
    if (process.env.NODE_ENV === 'development') {
      console.log('[GET /api/admin/job-control/jobs] Response from L4a:', {
        count: result.jobs?.length || 0,
        total: result.total || 0,
      });
    }
    
    res.json(result);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[GET /api/admin/job-control/jobs] Error:', error);
    }
    handleError(error, res);
  }
});

router.get('/job-control/jobs/:id', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getJobDefinition(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/jobs', requirePermission('admin.job_control.create'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.createJobDefinition(req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/job-control/jobs/:id', requirePermission('admin.job_control.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.updateJobDefinition(req.params.id, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/job-control/jobs/:id', requirePermission('admin.job_control.delete'), async (req: Request, res: Response) => {
  try {
    await l4aClient.deleteJobDefinition(req.params.id);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/jobs/:id/run', requirePermission('admin.job_control.create'), async (req: Request, res: Response) => {
  try {
    // Pass user ID to L4a so it can record who triggered the job
    const userId = req.user?.userId;
    const result = await l4aClient.triggerJobRun(req.params.id, req.body, userId);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// Job Schedules
router.get('/job-control/schedules', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      job_definition_id: req.query.job_definition_id as string | undefined,
      is_enabled: req.query.is_enabled !== undefined ? req.query.is_enabled === 'true' : undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getJobSchedules(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/job-control/schedules/:id', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getJobSchedule(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/schedules', requirePermission('admin.job_control.create'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.createJobSchedule(req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/job-control/schedules/:id', requirePermission('admin.job_control.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.updateJobSchedule(req.params.id, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/job-control/schedules/:id', requirePermission('admin.job_control.delete'), async (req: Request, res: Response) => {
  try {
    await l4aClient.deleteJobSchedule(req.params.id);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/schedules/:id/trigger', requirePermission('admin.job_control.create'), async (req: Request, res: Response) => {
  try {
    // Pass user ID to L4a so it can record who triggered the job
    const userId = req.user?.userId;
    const result = await l4aClient.triggerJobSchedule(req.params.id, userId);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// Job Runs
router.get('/job-control/runs', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      status: req.query.status as string | undefined,
      job_definition_id: req.query.job_definition_id as string | undefined,
      triggered_by: req.query.triggered_by as string | undefined,
      time_window: req.query.time_window as string | undefined,
      search: req.query.search as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getJobRuns(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/job-control/runs/:id', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getJobRun(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/runs/:id/retry', requirePermission('admin.job_control.create'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.retryJobRun(req.params.id);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/runs/:id/cancel', requirePermission('admin.job_control.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.cancelJobRun(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/job-control/runs/sync-dead-lettered', requirePermission('admin.job_control.update'), async (req: Request, res: Response) => {
  try {
    const queueName = (req.query.queue_name as string) || 'jobs-default';
    const result = await l4aClient.syncDeadLetteredRuns(queueName);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// Capacity
router.get('/job-control/capacity', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getJobCapacity();
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/job-control/capacity/workers', requirePermission('admin.job_control.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getJobCapacityWorkers();
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/job-control/capacity', requirePermission('admin.job_control.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.updateJobCapacity(req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Venue Management Routes
 */
// Venues (list/get: admin.venues.read OR marketing.brands.read for brand-mapping; update: admin.venues.update OR marketing.brands.write)
router.get('/venues', requireAnyPermission(['admin.venues.read', 'marketing.brands.read']), async (req: Request, res: Response) => {
  try {
    const filters = {
      search: req.query.search as string | undefined,
      is_active: req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined,
      country_code: req.query.country_code as string | undefined,
      region: req.query.region as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getVenues(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/venues/:id', requireAnyPermission(['admin.venues.read', 'marketing.brands.read']), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getVenue(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/venues', requirePermission('admin.venues.create'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.createVenue(req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/venues/:id', requireAnyPermission(['admin.venues.update', 'marketing.brands.write']), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.updateVenue(req.params.id, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/venues/:id', requirePermission('admin.venues.delete'), async (req: Request, res: Response) => {
  try {
    await l4aClient.deleteVenue(req.params.id);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

// Venue Mappings
router.get('/venues/:id/mappings', requirePermission('admin.venues.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.getVenueMappings(req.params.id);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/venues/:id/mappings', requirePermission('admin.venues.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.createVenueMapping(req.params.id, req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.put('/venues/:id/mappings/:mappingId', requirePermission('admin.venues.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.updateVenueMapping(req.params.id, req.params.mappingId, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/venues/:id/mappings/:mappingId', requirePermission('admin.venues.update'), async (req: Request, res: Response) => {
  try {
    await l4aClient.deleteVenueMapping(req.params.id, req.params.mappingId);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

// Venue Managers
router.get('/venues/:id/managers', requirePermission('admin.scope.read'), async (req: Request, res: Response) => {
  try {
    const managerType = req.query.manager_type as string | undefined;
    const result = await l4aClient.getVenueManagers(req.params.id, managerType);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/venues/:id/managers', requirePermission('admin.scope.update'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.assignVenueManagers(req.params.id, req.body);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/venues/:id/managers/:userId/:managerType', requirePermission('admin.scope.update'), async (req: Request, res: Response) => {
  try {
    await l4aClient.removeVenueManager(req.params.id, req.params.userId, req.params.managerType);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

// Workforce Offices (for mapping dropdown)
router.get('/workforce/offices', requirePermission('admin.venues.read'), async (req: Request, res: Response) => {
  try {
    const filters = {
      source_system: req.query.source_system as string | undefined,
      search: req.query.search as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 1000,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0,
    };
    const result = await l4aClient.getVenueWorkforceOffices(filters);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// Aggregator Venues (for mapping dropdown)
router.get('/aggregator/venues', requirePermission('admin.venues.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4bClient.getAggregatorVenues();
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// LucaNet Organisations (for mapping dropdown)
router.get('/lucanet/organisations', requirePermission('admin.venues.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4bClient.getLucaNetDimension('organisations');
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// BDW Locations (for mapping dropdown)
router.get('/bdw/locations', requirePermission('admin.venues.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4bClient.getBdwLocations();
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Integrations routes (admin.integrations.read / admin.integrations.write)
 */
router.get('/integrations', requirePermission('admin.integrations.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.get('/integrations');
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/integrations', requirePermission('admin.integrations.write'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.post('/integrations', req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/integrations/:provider', requirePermission('admin.integrations.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.get(`/integrations/${encodeURIComponent(req.params.provider)}`);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/integrations/:provider/connect', requirePermission('admin.integrations.write'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.post(`/integrations/${encodeURIComponent(req.params.provider)}/connect`, req.body);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/integrations/:provider/exchange-code', requirePermission('admin.integrations.write'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.post(
      `/integrations/${encodeURIComponent(req.params.provider)}/exchange-code`,
      req.body,
    );
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/integrations/:provider/disconnect', requirePermission('admin.integrations.write'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.post(`/integrations/${encodeURIComponent(req.params.provider)}/disconnect`, req.body ?? {});
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/integrations/:provider/refresh', requirePermission('admin.integrations.write'), async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.post(`/integrations/${encodeURIComponent(req.params.provider)}/refresh`, req.body ?? {});
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * Session management routes (admin.sessions.read / admin.sessions.revoke)
 * GET /api/admin/sessions/stats must be before GET /api/admin/sessions/:sessionId so path matches.
 */
router.get('/sessions/stats', requirePermission('admin.sessions.read'), async (req: Request, res: Response) => {
  try {
    const { env } = await import('../config');
    if (env.sessionStoreProvider === 'l4a') {
      const { L4aClient } = await import('../clients/l4a-client');
      const stats = await new L4aClient().sessionStats();
      res.json(stats);
      return;
    }
    res.json({ revoked_last_24h: 0, expired_last_24h: 0 });
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/sessions', requirePermission('admin.sessions.read'), async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string | undefined;
    const limit = req.query.limit != null ? parseInt(req.query.limit as string, 10) : 500;
    const offset = req.query.offset != null ? parseInt(req.query.offset as string, 10) : 0;
    const currentSessionId = req.user?.sessionId;
    let sessions = await listSessions({
      userId: userId || undefined,
      limit: isNaN(limit) ? 500 : limit,
      offset: isNaN(offset) ? 0 : offset,
      currentSessionId,
    });
    // Safety net: if listing backend misses keys, still include the current session when available.
    if (currentSessionId && !sessions.some((s) => s.sessionId === currentSessionId)) {
      const current = await getSessionForAdmin(currentSessionId, currentSessionId);
      if (current) {
        sessions = [current, ...sessions];
      }
    }
    res.json({ sessions, total: sessions.length });
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/sessions/:sessionId', requirePermission('admin.sessions.read'), async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.params;
    const currentSessionId = req.user?.sessionId;
    const session = await getSessionForAdmin(sessionId, currentSessionId);
    if (!session) {
      res.status(404).json({ error: 'Session not found or expired' });
      return;
    }
    res.json(session);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/sessions/user/:userId', requirePermission('admin.sessions.revoke'), async (req: Request, res: Response) => {
  try {
    const { userId: targetUserId } = req.params;
    const actorId = req.user?.userId ?? 'unknown';
    await invalidateSessionsForUser(targetUserId);
    await logAuditEvent({
      event_type: 'session_revoke_user',
      user_id: actorId,
      action: 'session_revoke_all_for_user',
      resource: `user:${targetUserId}`,
      success: true,
      metadata: { targetUserId },
    });
    if (req.user?.userId === targetUserId) {
      const opts = getSessionCookieOptions();
      res.clearCookie('sessionId', { ...opts, maxAge: 0 });
    }
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/sessions/:sessionId', requirePermission('admin.sessions.revoke'), async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.params;
    const actorId = req.user?.userId ?? 'unknown';
    await invalidateSession(sessionId);
    await logAuditEvent({
      event_type: 'session_revoke_one',
      user_id: actorId,
      action: 'session_revoke',
      resource: `session:${sessionId}`,
      success: true,
      metadata: { sessionId },
    });
    if (req.user?.sessionId === sessionId) {
      const opts = getSessionCookieOptions();
      res.clearCookie('sessionId', { ...opts, maxAge: 0 });
    }
    res.status(204).send();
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

