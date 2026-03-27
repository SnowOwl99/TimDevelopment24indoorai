import { Router, Request, Response } from 'express';
import multer from 'multer';
import FormData from 'form-data';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router: Router = Router();
const l4aClient = new L4aClient();

router.use(sessionAuth);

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
    console.error('Unhandled contracts route error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

// POST / — upload contract (multipart: file + title + description)
router.post(
  '/',
  requirePermission('contracts.write'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'File is required' });
        return;
      }
      const formData = new FormData();
      formData.append('file', req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });
      formData.append('title', req.body.title || '');
      if (req.body.description) formData.append('description', req.body.description);
      formData.append('user_id', req.user!.userId);
      const result = await l4aClient.createContract(formData);
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET / — list contracts
router.get(
  '/',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const params: Record<string, string> = {};
      for (const key of ['status', 'renewal_type', 'expiring_before', 'search', 'limit', 'offset']) {
        const val = req.query[key];
        if (typeof val === 'string' && val.trim()) params[key] = val.trim();
      }
      const result = await l4aClient.listContracts(params);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET /:contractId — get contract detail
router.get(
  '/:contractId',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getContract(req.params.contractId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// PATCH /:contractId — update contract
router.patch(
  '/:contractId',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.updateContract(
        req.params.contractId,
        req.body,
        req.user!.userId,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// DELETE /:contractId — soft delete
router.delete(
  '/:contractId',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.deleteContract(req.params.contractId, req.user!.userId);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// POST /:contractId/restore — restore
router.post(
  '/:contractId/restore',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.restoreContract(req.params.contractId, req.user!.userId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET /:contractId/view-url — get PDF view URL
router.get(
  '/:contractId/view-url',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getContractViewUrl(req.params.contractId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET /:contractId/download — get download URL
router.get(
  '/:contractId/download',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getContractDownloadUrl(req.params.contractId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// POST /:contractId/parties — add party
router.post(
  '/:contractId/parties',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.addContractParty(
        req.params.contractId,
        req.body,
        req.user!.userId,
      );
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// PATCH /:contractId/parties/:partyId — update party
router.patch(
  '/:contractId/parties/:partyId',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.updateContractParty(
        req.params.contractId,
        req.params.partyId,
        req.body,
        req.user!.userId,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// DELETE /:contractId/parties/:partyId — remove party
router.delete(
  '/:contractId/parties/:partyId',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.removeContractParty(
        req.params.contractId,
        req.params.partyId,
        req.user!.userId,
      );
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET /:contractId/notes — list notes
router.get(
  '/:contractId/notes',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.listContractNotes(req.params.contractId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// POST /:contractId/notes — add note
router.post(
  '/:contractId/notes',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.addContractNote(
        req.params.contractId,
        req.body,
        req.user!.userId,
      );
      res.status(201).json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// PATCH /:contractId/notes/:noteId — edit note
router.patch(
  '/:contractId/notes/:noteId',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.editContractNote(
        req.params.contractId,
        req.params.noteId,
        req.body,
        req.user!.userId,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// DELETE /:contractId/notes/:noteId — delete note
router.delete(
  '/:contractId/notes/:noteId',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      await l4aClient.deleteContractNote(
        req.params.contractId,
        req.params.noteId,
        req.user!.userId,
      );
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  },
);

// POST /:contractId/re-extract — re-extract
router.post(
  '/:contractId/re-extract',
  requirePermission('contracts.write'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.reExtractContract(
        req.params.contractId,
        req.user!.userId,
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET /:contractId/extractions — extraction history
router.get(
  '/:contractId/extractions',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getContractExtractions(req.params.contractId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

// GET /:contractId/audit-log — audit log
router.get(
  '/:contractId/audit-log',
  requirePermission('contracts.read'),
  async (req: Request, res: Response) => {
    try {
      const result = await l4aClient.getContractAuditLog(req.params.contractId);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  },
);

export default router;
