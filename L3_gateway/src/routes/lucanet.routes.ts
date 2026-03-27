/**
 * LucaNet source dimension / discovery routes
 *
 * Data flow: L3 -> L4b -> L6 -> LucaNet DB
 *
 * These routes provide read-only access to LucaNet dimension tables and
 * schema discovery. They are used by the frontend for dropdown population
 * (periods, organisations, workspaces, etc.).
 *
 * Fact queries are no longer served from this file. All financial reporting
 * goes through /api/finance/* which queries pre-aggregated L5a tables.
 * See finance.routes.ts and docs/architecture/data-scope-schema/finance-api-reference.md.
 *
 * Permission: finance.lucanet.read
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4bClient } from '../clients/l4b-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4bClient = new L4bClient();

router.use(sessionAuth);

function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof Error) {
    console.error('[lucanet.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  res.status(500).json({ error: 'Unknown error occurred' });
}

// ===================================================================
// Discovery (no venue scoping needed)
// ===================================================================

router.get('/tables', requirePermission('finance.lucanet.read'), async (_req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetTables());
  } catch (error) { handleError(error, res); }
});

router.get('/columns', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    const { schema_name, table_name } = req.query;
    res.json(await l4bClient.getLucaNetColumns({
      schema_name: schema_name as string | undefined,
      table_name: table_name as string | undefined,
    }));
  } catch (error) { handleError(error, res); }
});

// ===================================================================
// Dimension endpoints (no venue scoping, cached at L4b)
// ===================================================================

router.get('/organisations', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    const refresh = req.query.refresh === 'true';
    res.json(await l4bClient.getLucaNetDimension('organisations', { refresh }));
  } catch (error) { handleError(error, res); }
});

router.get('/accounts', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    const { workspace_id, refresh } = req.query;
    res.json(await l4bClient.getLucaNetDimension('accounts', {
      workspace_id: workspace_id as string | undefined,
      refresh: refresh === 'true',
    }));
  } catch (error) { handleError(error, res); }
});

router.get('/periods', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetDimension('periods', { refresh: req.query.refresh === 'true' }));
  } catch (error) { handleError(error, res); }
});

router.get('/data-levels', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetDimension('data-levels', { refresh: req.query.refresh === 'true' }));
  } catch (error) { handleError(error, res); }
});

router.get('/adjustment-levels', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetDimension('adjustment-levels', { refresh: req.query.refresh === 'true' }));
  } catch (error) { handleError(error, res); }
});

router.get('/workspaces', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetDimension('workspaces', { refresh: req.query.refresh === 'true' }));
  } catch (error) { handleError(error, res); }
});

router.get('/transaction-types', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetDimension('transaction-types', { refresh: req.query.refresh === 'true' }));
  } catch (error) { handleError(error, res); }
});

router.get('/partners', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    res.json(await l4bClient.getLucaNetDimension('partners', { refresh: req.query.refresh === 'true' }));
  } catch (error) { handleError(error, res); }
});

router.get('/exchange-rates', requirePermission('finance.lucanet.read'), async (req: Request, res: Response) => {
  try {
    const { period_from, period_to, refresh } = req.query;
    const qs = new URLSearchParams();
    if (period_from) qs.append('period_from', period_from as string);
    if (period_to) qs.append('period_to', period_to as string);
    if (refresh === 'true') qs.append('refresh', 'true');
    res.json(await l4bClient.get(`/lucanet/exchange-rates?${qs.toString()}`));
  } catch (error) { handleError(error, res); }
});

router.get('/last-export', requirePermission('finance.lucanet.read'), async (_req: Request, res: Response) => {
  try {
    res.json(await l4bClient.get('/lucanet/last-export'));
  } catch (error) { handleError(error, res); }
});

export default router;
