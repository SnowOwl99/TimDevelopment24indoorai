import { Router, Request, Response } from 'express';
import type { Response as FetchResponse } from 'node-fetch';
import { pipeline } from 'stream/promises';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission, requireAnyPermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router: Router = Router();
const l4aClient = new L4aClient();

router.use(sessionAuth);

function handleError(error: unknown, res: Response): void {
  if (res.headersSent || res.writableEnded) return;
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  if (error instanceof Error) {
    console.error('Unhandled invoices route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

// ── Health ──────────────────────────────────────────────────────────────────

router.get(
  '/health',
  requirePermission('invoices.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceHealth();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Queue / Manual Review ──────────────────────────────────────────────────

router.get(
  '/queue',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceQueue({
        route_status: req.query.route_status as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        offset: req.query.offset ? Number(req.query.offset) : undefined,
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/failed-attachments',
  requirePermission('invoices.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceFailedAttachments();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.patch(
  '/failed-attachments/:attachmentId/dismiss',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.dismissInvoiceFailedAttachment(req.params.attachmentId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/explorer',
  requirePermission('invoices.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceExplorer();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

async function proxyAttachmentFromL4Response(
  res: Response,
  upstream: FetchResponse,
): Promise<void> {
  const passHeaders = [
    'content-type',
    'content-range',
    'accept-ranges',
    'etag',
    'last-modified',
    'content-disposition',
    'cache-control',
  ] as const;
  for (const headerName of passHeaders) {
    const headerValue = upstream.headers.get(headerName);
    if (headerValue) {
      res.setHeader(headerName, headerValue);
    }
  }
  if (!res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const bodyStream = upstream.body as unknown as NodeJS.ReadableStream | null;
  if (!bodyStream) {
    res.status(upstream.status).end();
    return;
  }
  res.status(upstream.status);
  try {
    await pipeline(bodyStream, res);
  } catch (error) {
    const maybeError = error as NodeJS.ErrnoException;
    const isPrematureClose =
      maybeError?.code === 'ERR_STREAM_PREMATURE_CLOSE' ||
      maybeError?.code === 'ECONNRESET' ||
      maybeError?.message?.toLowerCase().includes('premature close');
    if (isPrematureClose) return;
    throw error;
  }
}

router.get(
  '/attachments/:attachmentId/content',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const rangeHeader =
        typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const upstream = await l4aClient.getInvoiceAttachmentContentStream(
        req.params.attachmentId,
        rangeHeader,
      );
      await proxyAttachmentFromL4Response(res, upstream);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/attachments/:attachmentId/view-url',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceAttachmentViewUrl(req.params.attachmentId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.patch(
  '/queue/:decisionId',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.resolveInvoiceQueueItem(
        req.params.decisionId,
        req.body,
        req.user!.userId,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── History ────────────────────────────────────────────────────────────────

router.get(
  '/history',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceHistory({
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        offset: req.query.offset ? Number(req.query.offset) : undefined,
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Entity Routing Config ──────────────────────────────────────────────────

router.get(
  '/config/entities',
  requirePermission('invoices.config'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.listInvoiceEntityConfigs();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/config/entities',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.createInvoiceEntityConfig(req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.patch(
  '/config/entities/:entityConfigId',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.updateInvoiceEntityConfig(
        req.params.entityConfigId,
        req.body,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/config/entities/:entityConfigId',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.deleteInvoiceEntityConfig(req.params.entityConfigId);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Supplier Pattern Config ────────────────────────────────────────────────

router.get(
  '/config/patterns',
  requirePermission('invoices.config'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.listInvoiceSupplierPatterns();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/config/patterns',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.createInvoiceSupplierPattern(req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.patch(
  '/config/patterns/:patternId',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.updateInvoiceSupplierPattern(
        req.params.patternId,
        req.body,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/config/patterns/:patternId',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.deleteInvoiceSupplierPattern(req.params.patternId);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Reminders / Statements ─────────────────────────────────────────────────

router.get(
  '/reminders',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.listInvoiceReminders({
        status: req.query.status as string | undefined,
        document_type: req.query.document_type as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        offset: req.query.offset ? Number(req.query.offset) : undefined,
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/reminders/by-invoice',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getRemindersByInvoice({
        status: req.query.status as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        offset: req.query.offset ? Number(req.query.offset) : undefined,
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/reminders/:reminderId/exact-detail',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceReminderExactDetail(req.params.reminderId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/reminders/:reminderId',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getInvoiceReminder(req.params.reminderId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/reminders',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.createInvoiceReminder(req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.patch(
  '/reminders/:reminderId',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.updateInvoiceReminder(req.params.reminderId, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/reminders/:reminderId',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.deleteInvoiceReminder(req.params.reminderId, req.user?.userId);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/reminders/:reminderId/line-items',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.addInvoiceReminderLineItem(req.params.reminderId, req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.patch(
  '/reminders/line-items/:lineItemId',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.updateInvoiceReminderLineItem(req.params.lineItemId, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/reminders/line-items/:lineItemId',
  requirePermission('invoices.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.deleteInvoiceReminderLineItem(req.params.lineItemId);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Reprocess ──────────────────────────────────────────────────────────────

router.post(
  '/reprocess',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.triggerInvoiceReprocess(req.user?.userId);
      res.status(202).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── System Settings ────────────────────────────────────────────────────────

router.get(
  '/config/settings',
  requirePermission('invoices.config'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.listInvoiceSettings();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/config/settings/:settingKey',
  requirePermission('invoices.config'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.upsertInvoiceSetting(
        req.params.settingKey,
        req.body,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── SpendCloud (synced bookkeeping data) ──────────────────────────────────
// SpendCloud data endpoints require spendcloud.read (or invoices.read for backward compatibility).
// Reconcile is part of invoice router reminders, so it stays invoices.read.

router.post(
  '/reminders/reconcile-spendcloud',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const reminderIds = req.query.reminder_ids
        ? (Array.isArray(req.query.reminder_ids)
            ? (req.query.reminder_ids as string[])
            : [req.query.reminder_ids as string])
        : undefined;
      const result = await l4aClient.reconcileRemindersWithSpendcloud(reminderIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/reminders/reconcile-exact',
  requirePermission('invoices.read'),
  async (req: Request, res: Response) => {
    try {
      const reminderIds = req.query.reminder_ids
        ? (Array.isArray(req.query.reminder_ids)
            ? (req.query.reminder_ids as string[])
            : [req.query.reminder_ids as string])
        : undefined;
      const exportedOnly = req.query.exported_only === 'true';
      const result = await l4aClient.reconcileRemindersWithExact(reminderIds, exportedOnly);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/spendcloud/invoices',
  requireAnyPermission(['spendcloud.read', 'invoices.read']),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getSpendcloudInvoices({
        date_from: req.query.date_from as string | undefined,
        date_to: req.query.date_to as string | undefined,
        administration_id: req.query.administration_id ? Number(req.query.administration_id) : undefined,
        status_id: req.query.status_id ? Number(req.query.status_id) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        offset: req.query.offset ? Number(req.query.offset) : undefined,
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/spendcloud/administrations',
  requireAnyPermission(['spendcloud.read', 'invoices.read']),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getSpendcloudAdministrations();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/spendcloud/relations',
  requireAnyPermission(['spendcloud.read', 'invoices.read']),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getSpendcloudRelations({
        search: req.query.search as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/spendcloud/summary',
  requireAnyPermission(['spendcloud.read', 'invoices.read']),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getSpendcloudSummary();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/exact/divisions',
  requireAnyPermission(['exact.read', 'admin.venues.read']),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getExactDivisions();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

export default router;
