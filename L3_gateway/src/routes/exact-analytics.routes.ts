/**
 * Exact Online analytics routes
 *
 * Data flow: L3 -> L4a -> L5a (synced exact.* tables)
 *
 * Permission: exact.read
 * Division scoping: division_ids intersected with user's Exact divisions
 *   (um.VenueMappings SourceSystem='exact' -> SourceVenueId = DivisionId GUID)
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();

router.use(sessionAuth);

function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof Error) {
    console.error('[exact-analytics.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  res.status(500).json({ error: 'Unknown error occurred' });
}

/**
 * Resolve Exact DivisionId GUIDs the current user may access.
 * Returns null = unrestricted, [] = no access, [...] = scoped GUIDs.
 *
 * Same pattern as workforce/staff-insights: user's venue assignments
 * (um.VenueManagers) -> um.VenueMappings(source_system='exact') -> SourceVenueId.
 */
async function getUserExactDivisionIds(req: Request): Promise<string[] | null> {
  const scope = req.user?.accessProfile?.scope;
  if (scope?.all) return null;

  const userId = req.user?.userId;
  if (!userId) return [];

  try {
    const ids = await l4aClient.getUserAccessibleOfficeIds(userId, 'exact');
    if (ids.length > 0) return ids;
    // No exact venue mappings configured yet — fall through to unrestricted.
    // The exact.read permission (enforced on every route) already gates access.
    return null;
  } catch (error) {
    console.error('[exact-analytics.routes] getUserExactDivisionIds failed:', error);
    return null;
  }
}

/**
 * Intersect requested division_ids with user's scoped division IDs.
 * If user has no access (empty array), returns 'DENY'.
 */
function buildScopedDivisionIds(
  requested: string | undefined,
  userDivisionIds: string[] | null,
): string | undefined | 'DENY' {
  if (userDivisionIds === null) return requested;
  if (userDivisionIds.length === 0) return 'DENY';

  if (!requested) return userDivisionIds.join(',');

  const requestedSet = new Set(requested.split(',').map((s) => s.trim()));
  const intersected = userDivisionIds.filter((id) => requestedSet.has(id));
  if (intersected.length === 0) return 'DENY';
  return intersected.join(',');
}

/**
 * Generic proxy: forward query params to L4a /exact-analytics/* endpoint.
 */
async function proxyToL4a(
  req: Request,
  res: Response,
  l4aPath: string,
): Promise<void> {
  const userDivisionIds = await getUserExactDivisionIds(req);
  const divisionIds = buildScopedDivisionIds(
    req.query.division_ids as string | undefined,
    userDivisionIds,
  );

  if (divisionIds === 'DENY') {
    res.json({ data: [], meta: { data_as_of: null, last_sync_duration_s: null } });
    return;
  }

  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.query)) {
    if (key === 'division_ids') continue;
    if (typeof value === 'string') params[key] = value;
  }
  if (divisionIds) params.division_ids = divisionIds;

  const qs = new URLSearchParams(params).toString();
  const endpoint = qs ? `${l4aPath}?${qs}` : l4aPath;

  const result = await l4aClient.getExactAnalytics(endpoint);
  res.json(result);
}

/**
 * Proxy for routes with a path parameter (e.g. /creditors/:code/transactions).
 */
async function proxyToL4aWithParam(
  req: Request,
  res: Response,
  l4aPathTemplate: string,
  paramName: string,
): Promise<void> {
  const paramValue = req.params[paramName];
  const l4aPath = l4aPathTemplate.replace(`:${paramName}`, paramValue);
  return proxyToL4a(req, res, l4aPath);
}

// ===================================================================
// Route definitions — all require exact.read
// ===================================================================

const PERMISSION = 'exact.read';

// --- Reference Data ---

router.get('/divisions', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/divisions'); } catch (e) { handleError(e, res); }
});

router.get('/gl-accounts', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/gl-accounts'); } catch (e) { handleError(e, res); }
});

router.get('/journals', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/journals'); } catch (e) { handleError(e, res); }
});

router.get('/financial-periods', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/financial-periods'); } catch (e) { handleError(e, res); }
});

// --- Creditor / Debtor Analysis ---

router.get('/creditors', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/creditors'); } catch (e) { handleError(e, res); }
});

router.get('/creditors/:accountCode/transactions', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4aWithParam(req, res, '/exact-analytics/creditors/:accountCode/transactions', 'accountCode'); } catch (e) { handleError(e, res); }
});

router.get('/debtors', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/debtors'); } catch (e) { handleError(e, res); }
});

router.get('/debtors/:accountCode/transactions', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4aWithParam(req, res, '/exact-analytics/debtors/:accountCode/transactions', 'accountCode'); } catch (e) { handleError(e, res); }
});

// --- Transaction Analysis ---

router.get('/transactions', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/transactions'); } catch (e) { handleError(e, res); }
});

router.get('/transactions/by-gl-account', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/transactions/by-gl-account'); } catch (e) { handleError(e, res); }
});

router.get('/transactions/by-period', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/transactions/by-period'); } catch (e) { handleError(e, res); }
});

router.get('/transactions/by-journal', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/transactions/by-journal'); } catch (e) { handleError(e, res); }
});

router.get('/transactions/by-cost-center', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/transactions/by-cost-center'); } catch (e) { handleError(e, res); }
});

// --- Reporting Balance ---

router.get('/reporting-balance', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/reporting-balance'); } catch (e) { handleError(e, res); }
});

router.get('/reporting-balance/summary', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/reporting-balance/summary'); } catch (e) { handleError(e, res); }
});

router.get('/trial-balance', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/trial-balance'); } catch (e) { handleError(e, res); }
});

// --- Aging Analysis ---

router.get('/aging/payables', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/aging/payables'); } catch (e) { handleError(e, res); }
});

router.get('/aging/receivables', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/aging/receivables'); } catch (e) { handleError(e, res); }
});

// --- Open Payables / Receivables (invoice-level) ---

router.get('/open-payables', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/open-payables'); } catch (e) { handleError(e, res); }
});

router.get('/open-receivables', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/open-receivables'); } catch (e) { handleError(e, res); }
});

// --- Aging Buckets (weekly granularity from PayablesList/ReceivablesList) ---

router.get('/aging-buckets/payables', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/aging-buckets/payables'); } catch (e) { handleError(e, res); }
});

router.get('/aging-buckets/receivables', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/aging-buckets/receivables'); } catch (e) { handleError(e, res); }
});

// --- Payment Plan ---

router.get('/payment-plan', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/payment-plan'); } catch (e) { handleError(e, res); }
});

// --- Invoice Analysis ---

router.get('/purchase-invoices', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/purchase-invoices'); } catch (e) { handleError(e, res); }
});

router.get('/sales-invoices', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/sales-invoices'); } catch (e) { handleError(e, res); }
});

// --- Cash Flow ---

router.get('/payments', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/payments'); } catch (e) { handleError(e, res); }
});

router.get('/receivable-entries', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/receivable-entries'); } catch (e) { handleError(e, res); }
});

// --- VAT ---

router.get('/vat-summary', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/exact-analytics/vat-summary'); } catch (e) { handleError(e, res); }
});

export default router;
