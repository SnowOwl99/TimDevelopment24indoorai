/**
 * Route registration
 *
 * Public API is split into two sections (see docs/architecture/api-structure.md):
 * - /api        – product features (reporting, workforce, departments e.g. kanban, profile)
 * - /api/admin  – platform management (RBAC, job-control, venues)
 * "Internal" is L4a server-side only (L3→L4a with X-Internal-Token); not exposed here.
 */

import { Router } from 'express';
import authRoutes from './auth.routes';
import apiRoutes from './api.routes';
import adminRoutes from './admin.routes';
import emailRoutes from './email.routes';
import hrRoutes from './hr.routes';
import onboardingRoutes from './onboarding.routes';
import kanbanRoutes from './kanban.routes';
import healthRoutes from './health.routes';
import workforceRoutes from './workforce.routes';
import facilitiesRoutes from './facilities.routes';
import opsFacilitiesTicketingRoutes from './ops-facilities-ticketing.routes';
import dataPullRoutes from './data-pull.routes';
import aggregatorRoutes from './aggregator.routes';
import lucanetRoutes from './lucanet.routes';
import bdwRoutes from './bdw.routes';
import contractsRoutes from './contracts.routes';
import invoicesRoutes from './invoices.routes';
import brandRoutes from './brand.routes';
import brandPortalRoutes from './brand-portal.routes';
import financeRoutes from './finance.routes';
import exactAnalyticsRoutes from './exact-analytics.routes';

const router: Router = Router();

// --- Unauthenticated ---
router.use('/health', healthRoutes);

// --- Auth (session establishment) ---
router.use('/auth', authRoutes);

// --- Public onboarding (token-based, no session) ---
router.use('/onboarding', onboardingRoutes);

// --- Public email asset proxy (unauthenticated, for images in sent emails) ---
router.get('/api/public/email-assets/:assetId', async (req, res) => {
  try {
    const { L4aClient } = await import('../clients/l4a-client');
    const client = new L4aClient();
    const result = await client.get(`/public/email-assets/${req.params.assetId}`);
    if (result && typeof result === 'object' && 'url' in result) {
      return res.redirect(302, (result as { url: string }).url);
    }
    res.status(404).json({ error: 'Asset not found' });
  } catch {
    res.status(404).json({ error: 'Asset not found' });
  }
});

// --- Public API: product features (/api) ---
router.use('/api', apiRoutes);
router.use('/api/hr', hrRoutes);
router.use('/api/workforce', workforceRoutes);
router.use('/api/kanban', kanbanRoutes);
router.use('/api/facilities', facilitiesRoutes);
router.use('/api/ops/facilities-ticketing', opsFacilitiesTicketingRoutes);
router.use('/api/data-pull', dataPullRoutes);
router.use('/api/aggregator', aggregatorRoutes);
router.use('/api/lucanet', lucanetRoutes);
router.use('/api/bdw', bdwRoutes);
router.use('/api/contracts', contractsRoutes);
router.use('/api/invoices', invoicesRoutes);
router.use('/api/brand-portal', brandPortalRoutes);
router.use('/api/finance', financeRoutes);
router.use('/api/exact-analytics', exactAnalyticsRoutes);

// --- Public API: platform admin (/api/admin) ---
router.use('/api/admin', adminRoutes);
router.use('/api/admin', emailRoutes);
router.use('/api/admin', brandRoutes);

export default router;
