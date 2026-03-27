/**
 * Onboarding routes (public, token-based)
 * No sessionAuth — validation and submission use token in query/body
 */

import { Router, Request, Response } from 'express';
import multer from 'multer';
import FormData from 'form-data';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function handleError(error: unknown, res: Response): void {
  if (res.headersSent || res.writableEnded) return;
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  if (error instanceof Error) {
    console.error('Unhandled onboarding route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

// GET /validate?token=...
router.get('/validate', async (req: Request, res: Response) => {
  try {
    const qs = new URLSearchParams(req.query as Record<string, string>);
    const result = await l4aClient.get(`/onboarding/validate?${qs.toString()}`);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// POST /submit (FormData passthrough to L4a)
router.post('/submit', upload.any(), async (req: Request, res: Response) => {
  try {
    const formData = new FormData();
    for (const [key, value] of Object.entries(req.body)) {
      if (value !== undefined && value !== null) {
        formData.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
      }
    }
    const files = req.files as Express.Multer.File[] | undefined;
    if (files?.length) {
      for (const file of files) {
        formData.append(file.fieldname, file.buffer, {
          filename: file.originalname,
          contentType: file.mimetype,
        });
      }
    }
    const result = await l4aClient.postFormData('/onboarding/submit', formData);
    res.status(201).json(result);
  } catch (error) {
    handleError(error, res);
  }
});

// GET /metadata/:type
router.get('/metadata/:type', async (req: Request, res: Response) => {
  try {
    const result = await l4aClient.get(`/onboarding/metadata/${encodeURIComponent(req.params.type)}`);
    res.json(result);
  } catch (error) {
    handleError(error, res);
  }
});

export default router;
