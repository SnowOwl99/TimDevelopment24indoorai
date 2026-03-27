/**
 * Data Pull routes (product feature under /api/data-pull)
 *
 * Handles budget prognosis Excel uploads and status queries.
 * Permission: data-pull.read (view), data-pull.manage (upload).
 */

import { Router, Request, Response } from 'express';
import multer from 'multer';
import fetch from 'node-fetch';
import { Blob } from 'node:buffer';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';
import { env } from '../config';
import { generateInternalToken, getInternalTokenHeader } from '../utils/s2s-token';

const router = Router();
const l4aClient = new L4aClient();

// All routes require authentication
router.use(sessionAuth);

const EXCEL_MAX_SIZE = 50 * 1024 * 1024; // 50 MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: EXCEL_MAX_SIZE, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type: ${file.mimetype}. Only .xlsx files are accepted.`));
    }
  },
});

function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof Error) {
    console.error('[data-pull.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  res.status(500).json({ error: 'Unknown error occurred' });
}

/**
 * POST /api/data-pull/budget-prognosis/upload
 * Upload a budget prognosis Excel file.
 * Three-way check:
 *   L2: hasPermission('data-pull.manage') hides/shows upload button
 *   L3: requirePermission('data-pull.manage') guards this route
 *   L3: X-User-Id and X-Allowed-Venue-Ids forwarded for scope filtering in L4a
 */
router.post(
  '/budget-prognosis/upload',
  requirePermission('data-pull.manage'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file uploaded. Please attach an .xlsx file.' });
        return;
      }

      const userId = req.user?.userId || '';
      const scopedVenueIds = req.user?.accessProfile?.scope?.venues || [];

      // Build multipart/form-data to forward to L4a
      const formData = new FormData();
      const blob = new Blob([file.buffer], {
        type: file.mimetype || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      formData.append('file', blob, file.originalname || 'upload.xlsx');

      const l4aBase = env.l4aAppServicesUrl.replace(/\/$/, '');
      const l4aUrl = `${l4aBase}/internal/data-pull/budget-prognosis/upload`;

      const headers: Record<string, string> = {
        [getInternalTokenHeader()]: generateInternalToken(),
      };
      if (userId) headers['X-User-Id'] = userId;
      if (scopedVenueIds.length > 0) headers['X-Allowed-Venue-Ids'] = scopedVenueIds.join(',');

      const l4aResponse = await fetch(l4aUrl, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!l4aResponse.ok) {
        const errorText = await l4aResponse.text().catch(() => 'Unknown error');
        console.error('[data-pull.routes] L4a upload failed:', l4aResponse.status, errorText);
        res.status(l4aResponse.status).json({
          error: `Upload processing failed: ${l4aResponse.statusText}`,
          detail: errorText,
        });
        return;
      }

      const result = await l4aResponse.json();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

/**
 * GET /api/data-pull/budget-prognosis/status
 * Get the status of the latest budget prognosis upload.
 * Three-way check:
 *   L2: hasPermission('data-pull.read') gates visibility
 *   L3: requirePermission('data-pull.read') guards this route
 */
router.get(
  '/budget-prognosis/status',
  requirePermission('data-pull.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getBudgetPrognosisStatus();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

/**
 * GET /api/data-pull/budget-prognosis/sheet-names
 * Returns known Excel sheet names from previous uploads.
 * Used by venue management to populate the budget_prognosis mapping dropdown.
 */
router.get(
  '/budget-prognosis/sheet-names',
  requirePermission('data-pull.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getBudgetPrognosisSheetNames();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

export default router;
