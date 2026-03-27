/**
 * Aggregator data routes
 *
 * Direct data routes go L3 -> L4b -> L6.
 * Analytics (computed metrics) routes go L3 -> L4a -> L4b -> L6.
 *
 * Venue scope is resolved from the user session:
 *   - scope.all = true  -> unrestricted (no venue filter)
 *   - otherwise         -> getUserAccessibleOfficeIds(userId, 'aggregator')
 * The frontend may further narrow the set via a venue_codes query param;
 * L3 intersects the two before forwarding.
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { L4bClient } from '../clients/l4b-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();
const l4bClient = new L4bClient();

router.use(sessionAuth);

// ---------------------------------------------------------------------------
// Venue scope helpers
// ---------------------------------------------------------------------------

/**
 * Resolve aggregator venue codes the current user may access.
 *
 * @returns `null`  – unrestricted (scope.all), don't filter
 *          `[]`    – user has no aggregator venue assignments -> empty results
 *          `[..]`  – scoped aggregator VenueCodes
 */
async function getUserAggregatorVenueCodes(req: Request): Promise<string[] | null> {
  const scope = req.user?.accessProfile?.scope;
  if (scope?.all) return null;

  const userId = req.user?.userId;
  if (!userId) return [];

  try {
    const codes = await l4aClient.getUserAccessibleOfficeIds(userId, 'aggregator');
    if (codes.length === 0) {
      console.info('[aggregator.routes] user %s has 0 aggregator venue codes', userId);
    }
    return codes.length > 0 ? codes : [];
  } catch (error) {
    console.error('[aggregator.routes] getUserAggregatorVenueCodes failed:', error);
    return [];
  }
}

/**
 * Intersect the user's allowed venue codes with the (optional) frontend filter.
 *
 * @returns `undefined` – no filter (unrestricted or frontend sent nothing)
 *          comma-separated string of venue codes
 *          `'__NONE__'` – intersection is empty (should return empty results)
 */
function intersectVenueCodes(
  allowed: string[] | null,
  requested: string | undefined,
): string | undefined {
  if (!requested) return allowed ? allowed.join(',') : undefined;
  if (allowed === null) return requested;
  const requestedSet = new Set(requested.split(',').map(s => s.trim()));
  const filtered = allowed.filter(c => requestedSet.has(c));
  return filtered.length > 0 ? filtered.join(',') : '__NONE__';
}

const EMPTY_LIST = { data: [], total: 0 };

/**
 * Build the scoped venue_codes string for a request.
 * Returns `null` when the result set is guaranteed to be empty.
 */
async function buildScopedVenueCodes(req: Request): Promise<{ venueCodes: string | undefined } | null> {
  const allowed = await getUserAggregatorVenueCodes(req);
  if (Array.isArray(allowed) && allowed.length === 0) return null;

  const frontendCodes = req.query.venue_codes as string | undefined;
  const venueCodes = intersectVenueCodes(allowed, frontendCodes);
  if (venueCodes === '__NONE__') return null;
  return { venueCodes };
}

function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof Error) {
    console.error('[aggregator.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  res.status(500).json({ error: 'Unknown error occurred' });
}

// ---------------------------------------------------------------------------
// Direct data routes  (L3 -> L4b -> L6)
// ---------------------------------------------------------------------------

router.get('/venues', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const result = await l4bClient.getAggregatorVenues();

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) {
      res.json({ venues: [], total: 0, cached: false });
      return;
    }

    if (scope.venueCodes) {
      const allowedSet = new Set(scope.venueCodes.split(','));
      result.venues = result.venues.filter(v => allowedSet.has(v.venue_code));
      result.total = result.venues.length;
    }

    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/revenue/daily', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to, refresh } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4bClient.getAggregatorDailyRevenueByVenue({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
      refresh: refresh === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/revenue/hourly', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to, refresh } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4bClient.getAggregatorHourlyRevenueByVenue({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
      refresh: refresh === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/revenue/by-venue', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to, country, ownership, refresh } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4bClient.getAggregatorRevenueByVenue({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
      country: country as string | undefined,
      ownership: ownership as string | undefined,
      refresh: refresh === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/revenue/daily-by-category', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to, country, main_category, refresh } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4bClient.getAggregatorDailyByCategory({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
      country: country as string | undefined,
      main_category: main_category as string | undefined,
      refresh: refresh === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/revenue/comparison', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { curr_from, curr_to, prev_from, prev_to, country, refresh } = req.query;
    if (!curr_from || !curr_to || !prev_from || !prev_to) {
      res.status(400).json({ error: 'curr_from, curr_to, prev_from, prev_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4bClient.getAggregatorRevenueComparison({
      curr_from: curr_from as string,
      curr_to: curr_to as string,
      prev_from: prev_from as string,
      prev_to: prev_to as string,
      venue_codes: scope.venueCodes,
      country: country as string | undefined,
      refresh: refresh === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/products/top', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to, country, top_n, main_category, refresh } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4bClient.getAggregatorTopProducts({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
      country: country as string | undefined,
      top_n: top_n ? Number(top_n) : undefined,
      main_category: main_category as string | undefined,
      refresh: refresh === 'true',
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// ---------------------------------------------------------------------------
// Analytics routes  (L3 -> L4a -> L4b -> L6)
// ---------------------------------------------------------------------------

router.get('/analytics/revenue-kpis', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4aClient.getAggregatorRevenueKpis({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/analytics/revenue-trend', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4aClient.getAggregatorRevenueTrend({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/analytics/comparison-deltas', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { curr_from, curr_to, prev_from, prev_to } = req.query;
    if (!curr_from || !curr_to || !prev_from || !prev_to) {
      res.status(400).json({ error: 'curr_from, curr_to, prev_from, prev_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4aClient.getAggregatorComparisonDeltas({
      curr_from: curr_from as string,
      curr_to: curr_to as string,
      prev_from: prev_from as string,
      prev_to: prev_to as string,
      venue_codes: scope.venueCodes,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/analytics/productivity', requirePermission('aggregator.read'), async (req: Request, res: Response) => {
  try {
    const { date_from, date_to } = req.query;
    if (!date_from || !date_to) {
      res.status(400).json({ error: 'date_from and date_to are required' });
      return;
    }

    const scope = await buildScopedVenueCodes(req);
    if (scope === null) { res.json(EMPTY_LIST); return; }

    const result = await l4aClient.getAggregatorProductivity({
      date_from: date_from as string,
      date_to: date_to as string,
      venue_codes: scope.venueCodes,
    });
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

export default router;
