/**
 * Brand management routes — brands, brand packs, brand assets
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';
import multer from 'multer';

const router = Router();
const l4aClient = new L4aClient();

router.use(sessionAuth);

const ALLOWED_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'font/woff', 'font/woff2', 'font/ttf', 'font/otf',
  'application/pdf', 'video/mp4', 'video/webm',
  'application/font-woff', 'application/font-woff2',
  'application/x-font-ttf', 'application/x-font-opentype',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'image/svg+xml') {
      return cb(new Error('SVG files are not allowed'));
    }
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new Error(`File type ${file.mimetype} is not allowed`));
    }
    cb(null, true);
  },
});

function handleError(error: unknown, res: Response): void {
  if (res.headersSent || res.writableEnded) return;
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  if (error instanceof multer.MulterError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof Error) {
    console.error('Unhandled brand route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

// ── Brand CRUD ──────────────────────────────────────────────────────────

router.get(
  '/brands',
  requirePermission('marketing.brands.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/brands?${qs.toString()}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/brands/:brandId',
  requirePermission('marketing.brands.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/brands/${req.params.brandId}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/brands',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post('/brands', req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/brands/:brandId',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/brands/${req.params.brandId}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/brands/:brandId',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/brands/${req.params.brandId}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Brand Pack Lifecycle ────────────────────────────────────────────────

router.get(
  '/brands/:brandId/packs',
  requirePermission('marketing.brands.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/brands/${req.params.brandId}/packs`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.get(
  '/brands/:brandId/packs/active',
  requirePermission('marketing.brands.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.get(`/brands/${req.params.brandId}/packs/active`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/brands/:brandId/packs',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(`/brands/${req.params.brandId}/packs`, req.body);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.put(
  '/brands/packs/:packId',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.put(`/brands/packs/${req.params.packId}`, req.body);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/brands/packs/:packId/publish',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.post(`/brands/packs/${req.params.packId}/publish`, {});
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Brand Assets ────────────────────────────────────────────────────────

router.get(
  '/brands/:brandId/assets',
  requirePermission('marketing.brands.read'),
  async (req: Request, res: Response) => {
    try {
      const qs = new URLSearchParams(req.query as Record<string, string>);
      const result = await l4aClient.get(`/brands/${req.params.brandId}/assets?${qs.toString()}`);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.post(
  '/brands/:brandId/assets',
  requirePermission('marketing.brands.write'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'File is required' });
      }
      const FormData = (await import('form-data')).default;
      const formData = new FormData();
      formData.append('file', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });
      for (const [key, value] of Object.entries(req.body)) {
        if (value !== undefined && value !== null) {
          formData.append(key, String(value));
        }
      }
      const result = await l4aClient.postFormData(
        `/brands/${req.params.brandId}/assets`,
        formData,
      );
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

router.delete(
  '/brands/assets/:assetId',
  requirePermission('marketing.brands.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.delete(`/brands/assets/${req.params.assetId}`);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// ── Venue addresses (resolved via entity_routing_config) ────────────

router.get(
  '/venue-addresses',
  requirePermission('marketing.brands.read'),
  async (_req: Request, res: Response) => {
    try {
      const result = await l4aClient.getVenueAddresses();
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

export default router;
