/**
 * Dashboard request handlers
 * Handles all dashboard-related API requests
 */

import { Request } from 'express';
import { L4aClient } from '../clients/l4a-client';
import { hasRole, requireRole, Roles } from '../policy/rbac';
import { requireFeature } from '../policy/kill-switch';
import { requireOwnership } from '../policy/abac';
import type {
  GetDashboardsRequest,
  CreateDashboardRequest,
  UpdateDashboardRequest,
  DeleteDashboardRequest,
} from '../types/api-requests';
import type {
  DashboardsResponse,
  DashboardResponse,
  Dashboard,
} from '../types/api-responses';
import { NotFoundError } from '../types/errors';

/**
 * Get all dashboards for the authenticated user
 */
export async function getDashboardsHandler(
  req: GetDashboardsRequest
): Promise<DashboardsResponse> {
  // Check kill switch
  requireFeature('dashboards');

  // Check role
  requireRole(req.user, Roles.DASHBOARD_READ);

  // Get query parameters
  const limit = req.query?.limit ? parseInt(req.query.limit, 10) : undefined;
  const offset = req.query?.offset ? parseInt(req.query.offset, 10) : undefined;

  // Call L4a service
  const client = new L4aClient();
  const l4Dashboards = await client.getDashboards(req.user.userId, limit, offset);

  // Transform L4 response to API response format
  const dashboards: Dashboard[] = l4Dashboards.map((d) => ({
    id: d.id,
    name: d.name,
    description: d.description,
    config: d.config,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    ownerId: d.owner_id,
  }));

  return {
    data: dashboards,
    meta: {
      total: dashboards.length,
      limit,
      offset,
    },
  };
}

/**
 * Get a single dashboard by ID
 */
export async function getDashboardHandler(
  req: Request & { params: { id: string }; user: GetDashboardsRequest['user'] }
): Promise<DashboardResponse> {
  requireFeature('dashboards');
  requireRole(req.user, Roles.DASHBOARD_READ);

  const client = new L4aClient();
  const l4Dashboard = await client.getDashboard(req.params.id);

  // Check ownership (users can only view their own dashboards unless admin)
  if (!hasRole(req.user, Roles.ADMIN)) {
    requireOwnership(req.user, l4Dashboard.owner_id);
  }

  const dashboard: Dashboard = {
    id: l4Dashboard.id,
    name: l4Dashboard.name,
    description: l4Dashboard.description,
    config: l4Dashboard.config,
    createdAt: l4Dashboard.created_at,
    updatedAt: l4Dashboard.updated_at,
    ownerId: l4Dashboard.owner_id,
  };

  return { data: dashboard };
}

/**
 * Create a new dashboard
 */
export async function createDashboardHandler(
  req: CreateDashboardRequest
): Promise<DashboardResponse> {
  requireFeature('dashboards');
  requireRole(req.user, Roles.DASHBOARD_WRITE);

  if (!req.body || !req.body.name) {
    throw new Error('Dashboard name is required');
  }

  const client = new L4aClient();
  const l4Dashboard = await client.createDashboard({
    name: req.body.name,
    description: req.body.description,
    config: req.body.config,
  });

  const dashboard: Dashboard = {
    id: l4Dashboard.id,
    name: l4Dashboard.name,
    description: l4Dashboard.description,
    config: l4Dashboard.config,
    createdAt: l4Dashboard.created_at,
    updatedAt: l4Dashboard.updated_at,
    ownerId: l4Dashboard.owner_id,
  };

  return { data: dashboard };
}

/**
 * Update a dashboard
 */
export async function updateDashboardHandler(
  req: UpdateDashboardRequest
): Promise<DashboardResponse> {
  requireFeature('dashboards');
  requireRole(req.user, Roles.DASHBOARD_WRITE);

  const client = new L4aClient();

  // First, get the dashboard to check ownership
  const existing = await client.getDashboard(req.params.id);
  if (!hasRole(req.user, Roles.ADMIN)) {
    requireOwnership(req.user, existing.owner_id);
  }

  const l4Dashboard = await client.updateDashboard(req.params.id, {
    name: req.body.name,
    description: req.body.description,
    config: req.body.config,
  });

  const dashboard: Dashboard = {
    id: l4Dashboard.id,
    name: l4Dashboard.name,
    description: l4Dashboard.description,
    config: l4Dashboard.config,
    createdAt: l4Dashboard.created_at,
    updatedAt: l4Dashboard.updated_at,
    ownerId: l4Dashboard.owner_id,
  };

  return { data: dashboard };
}

/**
 * Delete a dashboard
 */
export async function deleteDashboardHandler(
  req: DeleteDashboardRequest
): Promise<void> {
  requireFeature('dashboards');
  requireRole(req.user, Roles.DASHBOARD_DELETE);

  const client = new L4aClient();

  // Check ownership before deleting
  const existing = await client.getDashboard(req.params.id);
  if (!hasRole(req.user, Roles.ADMIN)) {
    requireOwnership(req.user, existing.owner_id);
  }

  await client.deleteDashboard(req.params.id);
}

