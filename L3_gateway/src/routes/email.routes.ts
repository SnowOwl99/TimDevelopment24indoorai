/**
 * Admin email and mailing routes
 * Email templates, mailing rules, send log, preview/test-send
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
  if (res.headersSent || res.writableEnded) return;
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  if (error instanceof Error) {
    console.error('Unhandled email route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

// ── Email Templates ────────────────────────────────────────────────────────

router.get(
  '/email-templates',
  requirePermission('admin.email.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/email-templates?${qs.toString()}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/email-templates/:id',
  requirePermission('admin.email.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>).toString();
      const result = await l4aClient.get(`/email-templates/${req.params.id}${qs ? `?${qs}` : ''}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/email-templates',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/email-templates', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/email-templates/:id',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/email-templates/${req.params.id}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/email-templates/:id/versions',
  requirePermission('admin.email.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/email-templates/${req.params.id}/versions`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Mailing Rules ────────────────────────────────────────────────────────────

router.get(
  '/mailing-rules',
  requirePermission('admin.mailing.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/mailing-rules?${qs.toString()}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/mailing-rules/:id',
  requirePermission('admin.mailing.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/mailing-rules/${req.params.id}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/mailing-rules',
  requirePermission('admin.mailing.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/mailing-rules', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/mailing-rules/:id',
  requirePermission('admin.mailing.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/mailing-rules/${req.params.id}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/mailing-rules/:id',
  requirePermission('admin.mailing.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/mailing-rules/${req.params.id}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/mailing-rules/:id/toggle',
  requirePermission('admin.mailing.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(`/mailing-rules/${req.params.id}/toggle`, req.body ?? {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/mailing-rules/:id/preview',
  requirePermission('admin.mailing.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(
        `/mailing-rules/${req.params.id}/preview`,
        req.body ?? {},
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Send Log ─────────────────────────────────────────────────────────────────

router.get(
  '/mailing/send-log',
  requirePermission('admin.email.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/mailing/send-log?${qs.toString()}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Preview / Test Send ─────────────────────────────────────────────────────

router.post(
  '/email-templates/:id/preview',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(
        `/email-templates/${req.params.id}/preview`,
        req.body,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/email-templates/:id/test-send',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(
        `/email-templates/${req.params.id}/test-send`,
        req.body,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Email Builder: Image Upload ────────────────────────────────────────────

router.post(
  '/email-templates/upload-image',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      // Multipart passthrough to L4a
      const result = await l4aClient.post('/email-templates/upload-image', req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Email Builder: Saved Sections ─────────────────────────────────────────

router.get(
  '/email-builder/saved-sections',
  requirePermission('admin.email.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/email-builder/saved-sections?${qs.toString()}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/email-builder/saved-sections',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/email-builder/saved-sections', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/email-builder/saved-sections/:id',
  requirePermission('admin.email.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/email-builder/saved-sections/${req.params.id}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

export default router;
