/**
 * Workforce dashboard routes
 * These routes provide workforce data for dashboards
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();

// All routes require authentication
router.use(sessionAuth);

// Helper function to get user's accessible office IDs from venue management (L4a internal API)
async function getUserAccessibleOfficeIds(req: Request): Promise<string[] | undefined> {
  const userId = req.user?.userId;
  if (!userId) {
    console.warn('[workforce.routes] getUserAccessibleOfficeIds: no userId on request');
    return undefined;
  }

  try {
    const officeIds = await l4aClient.getUserAccessibleOfficeIds(userId, 'nostradamus');
    if (officeIds.length === 0) {
      console.info('[workforce.routes] getUserAccessibleOfficeIds: user %s has 0 office IDs from venue-access', userId);
    } else {
      console.info('[workforce.routes] getUserAccessibleOfficeIds: user %s has %d office IDs', userId, officeIds.length);
    }
    return officeIds.length > 0 ? officeIds : undefined;
  } catch (error) {
    console.error('[workforce.routes] getUserAccessibleOfficeIds failed (L4a venue-access unreachable or error):', error);
    return undefined;
  }
}

// Helper function to extract scope from user's access profile (legacy, for backward compatibility)
function extractScope(req: Request): {
  venue_ids?: string[];
  country_codes?: string[];
} {
  const scope = req.user?.accessProfile?.scope;
  if (!scope) {
    return {};
  }
  
  return {
    venue_ids: scope.venues && scope.venues.length > 0 ? scope.venues : undefined,
    country_codes: scope.countries && scope.countries.length > 0 ? scope.countries : undefined,
  };
}

// Helper function to handle errors
function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  
  if (error instanceof Error) {
    console.error('[workforce.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  
  res.status(500).json({ error: 'Unknown error occurred' });
}

/**
 * GET /api/workforce/dashboard/stats
 * Get aggregated dashboard statistics
 */
router.get('/dashboard/stats', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    
    // Get user's accessible office IDs from venue management
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    
    // If user has no venue assignments, return empty stats
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({
        total_employees: 0,
        active_employees: 0,
        new_hires_this_month: 0,
        sick_leave_count: 0,
        sick_leave_percentage: 0,
        total_departments: 0,
        total_teams: 0,
        pending_leave_requests: 0,
        average_contract_hours: 0,
      });
      return;
    }
    
    // Filter by accessible office IDs (pass as venue_ids to L4a, which will filter by office_id)
    // Note: L4a expects venue_ids but we're passing office_ids - we need to update L4a to handle this
    // For now, we'll pass office_ids and L4a will filter by matching office_id in the data
    const result = await l4aClient.getWorkforceDashboardStats({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds, // These are actually office IDs from venue mappings
      country_codes: undefined,
    });
    
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/employees
 * Get list of employees
 */
router.get('/employees', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, active_as_of_date, limit, offset, office_id, active_only } = req.query;
    
    // Get user's accessible office IDs from venue management
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    
    // If user has no venue assignments, return empty list
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ employees: [], total: 0 });
      return;
    }
    
    const result = await l4aClient.getWorkforceEmployees({
      start_date: start_date as string | undefined,
      end_date: end_date as string | undefined,
      active_as_of_date: active_as_of_date as string | undefined,
      limit: limit ? parseInt(limit as string) : 10,
      offset: offset ? parseInt(offset as string) : 0,
      office_id: office_id as string | undefined,
      active_only: active_only === 'true' || active_only === '1',
      venue_ids: accessibleOfficeIds, // These are actually office IDs from venue mappings
      country_codes: undefined,
    });
    
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * POST /api/workforce/employees/resolve-export-names
 * Resolve employee source keys to display names for client-side Excel export.
 * Names are processed transiently and are not persisted by our platform.
 * Privacy: only key counts are logged — never name values.
 */
router.post('/employees/resolve-export-names', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { source_keys } = req.body;
    if (!Array.isArray(source_keys) || source_keys.length === 0) {
      res.json({ names: {} });
      return;
    }
    if (source_keys.length > 1000) {
      res.status(400).json({ error: `Maximum 1 000 source_keys per request (received ${source_keys.length})` });
      return;
    }
    console.log(`[resolve-export-names] ${source_keys.length} keys requested`);
    const result = await l4aClient.resolveEmployeeExportNames(source_keys);
    const resolvedCount = Object.keys(result?.names ?? {}).length;
    console.log(`[resolve-export-names] ${resolvedCount} resolved, ${source_keys.length - resolvedCount} unresolved`);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/departments
 * Get list of departments with employee counts
 */
router.get('/departments', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { office_id } = req.query;
    
    // Get user's accessible office IDs from venue management
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    
    // If user has no venue assignments, return empty list
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ departments: [], total: 0 });
      return;
    }
    
    const result = await l4aClient.getWorkforceDepartments({
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds, // These are actually office IDs from venue mappings
      country_codes: undefined,
    });
    
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/offices
 * Get list of offices in scope with name and region (for dashboard grouping)
 */
router.get('/offices', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { office_id } = req.query;

    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);

    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ offices: [], total: 0 });
      return;
    }

    const result = await l4aClient.getWorkforceOffices({
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });

    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/sickness
 * Get list of sickness records
 */
router.get('/sickness', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, active_only, office_id } = req.query;
    
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    
    // Get user's accessible office IDs from venue management
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    
    // If user has no venue assignments, return empty list
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ sickness: [], total: 0 });
      return;
    }
    
    const result = await l4aClient.getWorkforceSickness({
      start_date: start_date as string,
      end_date: end_date as string,
      active_only: active_only === 'true',
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds, // These are actually office IDs from venue mappings
      country_codes: undefined,
    });
    
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/leave
 * Get list of leave records
 */
router.get('/leave', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, status, office_id } = req.query;

    // Get user's accessible office IDs from venue management (via L4a internal API)
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);

    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      console.warn('[workforce.routes] leave: no office IDs for user, returning empty (user may have no venue assignments or venue-access failed)');
      res.json({ leave: [], total: 0 });
      return;
    }

    console.info('[workforce.routes] leave: calling L4a with venue_ids=%d start_date=%s end_date=%s', accessibleOfficeIds.length, start_date, end_date);
    const result = await l4aClient.getWorkforceLeave({
      start_date: start_date as string | undefined,
      end_date: end_date as string | undefined,
      status: status as string | undefined,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
      country_codes: undefined,
    });
    console.info('[workforce.routes] leave: L4a returned leave=%d', result.leave?.length ?? 0);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/planning-deployment
 * Planning & Deployment analytics: planned vs worked hours per office
 */
router.get('/planning-deployment', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;

    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }

    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);

    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json([]);
      return;
    }

    const result = await l4aClient.getWorkforcePlanningDeployment({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/planning
 * Planning records in date range (for compliance roster coverage)
 */
router.get('/planning', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;

    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }

    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ planning: [], total: 0 });
      return;
    }

    const result = await l4aClient.getWorkforcePlanning({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/offices
 * Descriptives: office-level analytics (out-of-hours %, avg hours/employee)
 */
router.get('/analytics/offices', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ offices: [], total: 0 });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsOffices({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/summaries
 * Productivity: per-office total revenue from Nostradamus summaries
 */
router.get('/analytics/summaries', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ summaries: [] });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsSummaries({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/prognosis-summaries
 * Productivity: per-office prognosis turnover (for actual/prognosis benchmark)
 */
router.get('/analytics/prognosis-summaries', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ summaries: [] });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsPrognosisSummaries({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// ---------------------------------------------------------------------------
// Daily batch endpoints (single call → per-date × per-office data)
// ---------------------------------------------------------------------------

router.get('/analytics/summaries/daily', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) { res.json([]); return; }
    const result = await l4aClient.getWorkforceAnalyticsSummariesDaily({
      start_date: start_date as string, end_date: end_date as string,
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

router.get('/analytics/prognosis-summaries/daily', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) { res.json([]); return; }
    const result = await l4aClient.getWorkforceAnalyticsPrognosisSummariesDaily({
      start_date: start_date as string, end_date: end_date as string,
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

router.get('/planning-deployment/daily', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) { res.json([]); return; }
    const result = await l4aClient.getWorkforcePlanningDeploymentDaily({
      start_date: start_date as string, end_date: end_date as string,
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

router.get('/analytics/actual-personnel-costs/daily', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) { res.json([]); return; }
    const result = await l4aClient.getWorkforceActualPersonnelCostsDaily({
      start_date: start_date as string, end_date: end_date as string,
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

/**
 * GET /api/workforce/analytics/out-of-hours
 * Descriptives: records before 09:00 or after 18:00
 */
router.get('/analytics/out-of-hours', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ records: [], total: 0 });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsOutOfHours({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/employee-hours
 * Descriptives: per-employee total hours and out-of-hours activity
 */
router.get('/analytics/employee-hours', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ employees: [], total: 0 });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsEmployeeHours({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/shifts-summary
 * Descriptives: total shifts and total hours in period
 */
router.get('/analytics/shifts-summary', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ total_shifts: 0, total_hours: 0, date_range: { start: '', end: '' } });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsShiftsSummary({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/stability
 * Personnel stability: churn = (left in period / avg employees) × 100 over [start_date, end_date]
 */
router.get('/analytics/stability', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({
        total_active: 0,
        total_inactive: 0,
        new_employees_3m: 0,
        churn_rate: 0,
        sickness_rate: 0,
        offices: [],
      });
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsStability({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/hr-issues
 * HR data quality issues for active employees (Administration & HR pillar)
 */
router.get('/analytics/hr-issues', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { end_date, office_id } = req.query;
    if (!end_date) {
      res.status(400).json({ error: 'end_date is required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json([]);
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsHrIssues({
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/hr-control-summary
 * Per-office HR completeness summary (Administration & HR pillar)
 */
router.get('/analytics/hr-control-summary', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { end_date, office_id } = req.query;
    if (!end_date) {
      res.status(400).json({ error: 'end_date is required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json([]);
      return;
    }
    const result = await l4aClient.getWorkforceAnalyticsHrControlSummary({
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/actual-personnel-costs
 * Actual personnel costs per office: SUM(worked_hours * hourly_salary)
 */
router.get('/analytics/actual-personnel-costs', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ actual_personnel_costs: {} });
      return;
    }
    const result = await l4aClient.getWorkforceActualPersonnelCosts({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/**
 * GET /api/workforce/analytics/budget-prognosis
 * Per-office budget hours and personnel costs from manually uploaded Excel data.
 */
router.get('/analytics/budget-prognosis', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ budget_prognosis: {} });
      return;
    }
    const result = await l4aClient.getWorkforceBudgetPrognosis({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// ── Cumulative Balances (TvT) ──────────────────────────────────

router.get('/analytics/cumulative-balances', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { office_id } = req.query;
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ data: [], total: 0 }); return;
    }
    const result = await l4aClient.getCumulativeBalances({
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

// ── Staff Mix Optimizer routes ──────────────────────────────────

router.get('/analytics/staff-mix/summary', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, granularity, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ meta: {}, data: { periods: [] } }); return;
    }
    const result = await l4aClient.getStaffMixSummary({
      start_date: start_date as string, end_date: end_date as string,
      granularity: (granularity as string) || 'monthly',
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

router.get('/analytics/staff-mix/compliance', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, granularity, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ meta: {}, data: { periods: [], shift_coverage_matrix: [], simulator_aggregates: {}, upcoming_risk_flags: [] } }); return;
    }
    const result = await l4aClient.getStaffMixCompliance({
      start_date: start_date as string, end_date: end_date as string,
      granularity: (granularity as string) || 'monthly',
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

router.get('/analytics/staff-mix/retention', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ meta: {}, data: { hiring_mix: [], retention_cohorts: [], absence_by_age_band: [] } }); return;
    }
    const result = await l4aClient.getStaffMixRetention({
      start_date: start_date as string, end_date: end_date as string,
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

router.get('/analytics/staff-mix/employees', requirePermission('workforce.read'), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, office_id, limit, offset, sort_by, sort_dir, age_band_filter } = req.query;
    if (!start_date || !end_date) { res.status(400).json({ error: 'start_date and end_date are required' }); return; }
    const accessibleOfficeIds = await getUserAccessibleOfficeIds(req);
    if (accessibleOfficeIds === undefined || accessibleOfficeIds.length === 0) {
      res.json({ meta: {}, data: { rows: [], total: 0, limit: 200, offset: 0 } }); return;
    }
    const result = await l4aClient.getStaffMixEmployees({
      start_date: start_date as string, end_date: end_date as string,
      office_id: office_id as string | undefined, venue_ids: accessibleOfficeIds,
      limit: limit ? Number(limit) : undefined, offset: offset ? Number(offset) : undefined,
      sort_by: sort_by as string | undefined, sort_dir: sort_dir as string | undefined,
      age_band_filter: age_band_filter as string | undefined,
    });
    res.json(result);
  } catch (error) { handleError(error, res); }
});

export default router;

