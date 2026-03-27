/**
 * HR routes
 * Employee requests, config (employee-types, salary-mappings, contract-templates, function-mappings)
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission, requireAnyPermission } from '../middleware/permission-check';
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
    console.error('Unhandled HR route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

// ── Employee Requests ────────────────────────────────────────────────────────

router.get(
  '/requests',
  requireAnyPermission(['hr-employee-management.read', 'hr-overview.read']),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/hr/requests?${qs.toString()}`, {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/requests',
  requirePermission('hr-employee-management.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/requests', req.body, {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/requests/:id',
  requireAnyPermission(['hr-employee-management.read', 'hr-overview.read']),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/hr/requests/${req.params.id}`, {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/requests/:id/approve',
  requirePermission('hr-employee-management.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(
        `/hr/requests/${req.params.id}/approve`,
        req.body,
        { headers: { 'X-User-Id': req.user?.userId ?? '' } },
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/requests/:id/reject',
  requirePermission('hr-employee-management.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(
        `/hr/requests/${req.params.id}/reject`,
        req.body,
        { headers: { 'X-User-Id': req.user?.userId ?? '' } },
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Contract lifecycle ────────────────────────────────────────────────────────

router.post(
  '/requests/:id/generate-contract',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(`/hr/requests/${req.params.id}/generate-contract`, {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/requests/:id/contract-preview',
  requirePermission('hr-employee-management.read'),
  async (req: Request, res: Response) => {
    try {
      const upstream = await l4aClient.getHRContractPreviewStream(req.params.id);
      const passHeaders = [
        'content-type',
        'content-disposition',
        'content-length',
        'cache-control',
      ] as const;
      for (const h of passHeaders) {
        const v = upstream.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (!res.getHeader('Cache-Control')) {
        res.setHeader('Cache-Control', 'private, no-store');
      }
      const bodyStream = upstream.body as unknown as NodeJS.ReadableStream | null;
      if (!bodyStream) {
        res.status(upstream.status).end();
        return;
      }
      res.status(upstream.status);
      const { pipeline } = await import('stream/promises');
      await pipeline(bodyStream, res);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/requests/:id/send-contract',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(`/hr/requests/${req.params.id}/send-contract`, {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/requests/:id/signature-status',
  requirePermission('hr-employee-management.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/hr/requests/${req.params.id}/signature-status`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/requests/:id/convert',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(`/hr/requests/${req.params.id}/convert`, {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Employee Types ───────────────────────────────────────────────────────────

router.get(
  '/employee-types',
  requirePermission('hr-config.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.get('/hr/employee-types');
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/employee-types',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/employee-types', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/employee-types/:typeId',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/hr/employee-types/${req.params.typeId}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Salary Mappings ──────────────────────────────────────────────────────────

router.get(
  '/salary-mappings',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/salary-mappings${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/salary-mappings',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/salary-mappings', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Contract Templates ───────────────────────────────────────────────────────

router.get(
  '/contract-templates',
  requirePermission('hr-config.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.get('/hr/contract-templates');
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/contract-templates',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/contract-templates', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── HR Dashboard ──────────────────────────────────────────────────────────────

router.get(
  '/dashboard/headcount',
  requirePermission('hr-overview.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/hr/dashboard/headcount?${qs.toString()}`, {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/dashboard/contract-expiry',
  requirePermission('hr-overview.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/hr/dashboard/contract-expiry?${qs.toString()}`, {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/dashboard/onboarding-pipeline',
  requirePermission('hr-overview.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get('/hr/dashboard/onboarding-pipeline', {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/dashboard/salary-overview',
  requirePermission('hr-overview.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/hr/dashboard/salary-overview?${qs.toString()}`, {
        headers: { 'X-User-Id': req.user?.userId ?? '' },
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Venue-scoped Loket lookups (resolution is internal in L4a) ───────────────

router.get(
  '/venues/:venueId/loket-functions',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/hr/venues/${req.params.venueId}/loket-functions`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/venues/:venueId/loket-document-templates',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/hr/venues/${req.params.venueId}/loket-document-templates`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Loket Reference Data (proxy) ─────────────────────────────────────────────

router.get(
  '/loket-employers-ref',
  requirePermission('hr-config.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.get('/hr/loket-employers-ref');
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/loket-functions-ref',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/loket-functions-ref${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/loket-payroll-administrations-ref',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/loket-payroll-administrations-ref${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/loket-document-templates-ref',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/loket-document-templates-ref${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── On-demand Loket fetch (external API → loket.* tables) ───────────────────

router.post(
  '/loket-fetch-functions',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.post(`/hr/loket-fetch-functions${qs ? `?${qs}` : ''}`, {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/loket-fetch-document-templates',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.post(`/hr/loket-fetch-document-templates${qs ? `?${qs}` : ''}`, {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Function Mappings ────────────────────────────────────────────────────────

router.get(
  '/function-mappings',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/function-mappings${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/function-mappings',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/function-mappings', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/function-mappings/:id',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/hr/function-mappings/${req.params.id}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/function-mappings/:id',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/hr/function-mappings/${req.params.id}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Employee Type Request Permissions ────────────────────────────────────────

router.get(
  '/employee-type-request-permissions',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/employee-type-request-permissions${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/employee-type-request-permissions',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/employee-type-request-permissions', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/employee-type-request-permissions/:id',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/hr/employee-type-request-permissions/${req.params.id}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Contract Type Mappings ────────────────────────────────────────────────────

router.get(
  '/contract-type-mappings',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/contract-type-mappings${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/contract-type-mappings',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/contract-type-mappings', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/contract-type-mappings/:id',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/hr/contract-type-mappings/${req.params.id}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/contract-type-mappings/:id',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/hr/contract-type-mappings/${req.params.id}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Master Templates ─────────────────────────────────────────────────────────

router.get(
  '/master-templates',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/master-templates${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/master-templates',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/hr/master-templates', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/master-templates/:id',
  requirePermission('hr-config.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/hr/master-templates/${req.params.id}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Generated Templates ──────────────────────────────────────────────────────

router.get(
  '/generated-templates',
  requirePermission('hr-config.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/hr/generated-templates${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

export default router;
