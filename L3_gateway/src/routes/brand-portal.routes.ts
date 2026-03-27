/**
 * Brand portal routes — view-only, scoped by venue → brand.
 * Any authenticated user sees only brands assigned to their venue(s).
 * No marketing.brands.read required; no management actions.
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();

router.use(sessionAuth);

function handleError(error: unknown, res: Response): void {
  if (res.headersSent || res.writableEnded) return;
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  if (error instanceof Error) {
    console.error('Unhandled brand-portal route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

/** GET /brands — brands the user can see (via their venue assignments). */
router.get('/brands', async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const result = await l4aClient.getBrandsForPortal(userId);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/** GET /brands/:brandId/assets — assets for one brand (only if brand is in user's scope). */
router.get('/brands/:brandId/assets', async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const { brandId } = req.params;
    const userBrands = await l4aClient.getBrandsForPortal(userId);
    const allowed = userBrands.brands.some((b) => b.brand_id === brandId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden', message: 'Brand not in your venue scope' });
      return;
    }
    const qs = new URLSearchParams(req.query as Record<string, string>);
    const result = await l4aClient.get(`/brands/${brandId}/assets?${qs.toString()}`);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

/** GET /brands/:brandId/packs/active — active pack for portal (colors, tokens). */
router.get('/brands/:brandId/packs/active', async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const { brandId } = req.params;
    const userBrands = await l4aClient.getBrandsForPortal(userId);
    const allowed = userBrands.brands.some((b) => b.brand_id === brandId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden', message: 'Brand not in your venue scope' });
      return;
    }
    const result = await l4aClient.get(`/brands/${brandId}/packs/active`);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

export default router;
