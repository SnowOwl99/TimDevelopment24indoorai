/**
 * Finance reporting routes
 *
 * Data flow: L3 -> L4a -> L5a (pre-aggregated lucanet.* tables)
 *
 * Permission: finance.lucanet.read
 * Venue scoping: org_ids intersected with user's LucaNet organisations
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
    console.error('[finance.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  res.status(500).json({ error: 'Unknown error occurred' });
}

/**
 * Resolve LucaNet organisation IDs the current user may access.
 * Returns null = unrestricted, [] = no access, [...] = scoped IDs.
 */
async function getUserLucaNetOrgIds(req: Request): Promise<string[] | null> {
  const scope = req.user?.accessProfile?.scope;
  if (scope?.all) return null;

  const userId = req.user?.userId;
  if (!userId) return [];

  try {
    const ids = await l4aClient.getUserAccessibleOfficeIds(userId, 'lucanet');
    return ids.length > 0 ? ids : [];
  } catch (error) {
    console.error('[finance.routes] getUserLucaNetOrgIds failed:', error);
    return [];
  }
}

/**
 * Intersect requested org_ids with user's scoped org IDs.
 * If user has no access (empty array), returns 'DENY'.
 */
function buildScopedOrgIds(
  requested: string | undefined,
  userOrgIds: string[] | null,
): string | undefined | 'DENY' {
  if (userOrgIds === null) return requested;
  if (userOrgIds.length === 0) return 'DENY';

  if (!requested) return userOrgIds.join(',');

  const requestedSet = new Set(requested.split(',').map((s) => s.trim()));
  const intersected = userOrgIds.filter((id) => requestedSet.has(id));
  if (intersected.length === 0) return 'DENY';
  return intersected.join(',');
}

/**
 * Generic proxy: forward query params to L4a /finance/* endpoint.
 */
async function proxyToL4a(
  req: Request,
  res: Response,
  l4aPath: string,
): Promise<void> {
  const userOrgIds = await getUserLucaNetOrgIds(req);
  const orgIds = buildScopedOrgIds(req.query.org_ids as string | undefined, userOrgIds);

  if (orgIds === 'DENY') {
    res.status(403).json({ error: 'No accessible LucaNet organisations' });
    return;
  }

  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.query)) {
    if (key === 'org_ids') continue;
    if (typeof value === 'string') params[key] = value;
  }
  if (orgIds) params.org_ids = orgIds;

  const qs = new URLSearchParams(params).toString();
  const endpoint = qs ? `${l4aPath}?${qs}` : l4aPath;

  const result = await l4aClient.get(endpoint);
  res.json(result);
}

// ===================================================================
// Route definitions — all require finance.lucanet.read
// ===================================================================

const PERMISSION = 'finance.lucanet.read';

// Overview
router.get('/overview', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/overview'); } catch (e) { handleError(e, res); }
});

router.get('/overview/trend', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/overview/trend'); } catch (e) { handleError(e, res); }
});

// P&L
router.get('/pnl', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/pnl'); } catch (e) { handleError(e, res); }
});

router.get('/pnl/comparison', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/pnl/comparison'); } catch (e) { handleError(e, res); }
});

router.get('/pnl/trend', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/pnl/trend'); } catch (e) { handleError(e, res); }
});

// Balance Sheet
router.get('/balance-sheet', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/balance-sheet'); } catch (e) { handleError(e, res); }
});

router.get('/balance-sheet/comparison', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/balance-sheet/comparison'); } catch (e) { handleError(e, res); }
});

// Budget Variance
router.get('/budget-variance', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/budget-variance'); } catch (e) { handleError(e, res); }
});

router.get('/budget-variance/trend', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/budget-variance/trend'); } catch (e) { handleError(e, res); }
});

// Cash Flow
router.get('/cash-flow', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/cash-flow'); } catch (e) { handleError(e, res); }
});

router.get('/cash-flow/trend', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/cash-flow/trend'); } catch (e) { handleError(e, res); }
});

// Cost & Revenue Control
router.get('/cost-control', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/cost-control'); } catch (e) { handleError(e, res); }
});

router.get('/revenue-control', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/revenue-control'); } catch (e) { handleError(e, res); }
});

// KPIs
router.get('/kpis', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/kpis'); } catch (e) { handleError(e, res); }
});

router.get('/kpis/trend', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/kpis/trend'); } catch (e) { handleError(e, res); }
});

router.get('/kpis/org-comparison', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/kpis/org-comparison'); } catch (e) { handleError(e, res); }
});

// Drill-down
router.get('/drill/accounts', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/drill/accounts'); } catch (e) { handleError(e, res); }
});

router.get('/drill/accounts/:reportElementId', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try {
    const { reportElementId } = req.params;
    const userOrgIds = await getUserLucaNetOrgIds(req);
    const orgIds = buildScopedOrgIds(req.query.org_ids as string | undefined, userOrgIds);
    if (orgIds === 'DENY') {
      res.status(403).json({ error: 'No accessible LucaNet organisations' });
      return;
    }

    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.query)) {
      if (key === 'org_ids') continue;
      if (typeof value === 'string') params[key] = value;
    }
    if (orgIds) params.org_ids = orgIds;

    const qs = new URLSearchParams(params).toString();
    const endpoint = `/finance/drill/accounts/${encodeURIComponent(reportElementId)}${qs ? '?' + qs : ''}`;
    const result = await l4aClient.get(endpoint);
    res.json(result);
  } catch (e) { handleError(e, res); }
});

// Organisation
router.get('/org-summary', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/org-summary'); } catch (e) { handleError(e, res); }
});

router.get('/org-comparison', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/org-comparison'); } catch (e) { handleError(e, res); }
});

// YTD
router.get('/ytd', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/ytd'); } catch (e) { handleError(e, res); }
});

// Sync Status
router.get('/sync-status', requirePermission(PERMISSION), async (req: Request, res: Response) => {
  try { await proxyToL4a(req, res, '/finance/sync-status'); } catch (e) { handleError(e, res); }
});

export default router;
