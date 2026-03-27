/**
 * Kanban API routes
 * L2 → L3 (session + kanban.read / kanban.write) → L4a → App DB (kanban schema)
 *
 * Board owner = department. Each department has its own board; tasks belong to a board
 * and are only shown on that department's Kanban. ?department= resolves to the board slug.
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();

router.use(sessionAuth);

/** Map frontend department key to L4a board slug (one board per department = owner) */
const DEPARTMENT_TO_BOARD_SLUG: Record<string, string> = {
  facilities: 'facilities-main',
  finance: 'finance-main',
  hr: 'hr-main',
  'it-development': 'it-development',
  ops: 'ops-main',
  marketing: 'marketing-main',
  commerce: 'commerce-main',
  'service-centre': 'service-centre-main',
  'hq-expansion': 'hq-expansion-main',
};

function getBoardSlugFromDepartment(department: string | undefined): string {
  if (!department || typeof department !== 'string') return 'finance-main';
  const key = department.trim().toLowerCase();
  return DEPARTMENT_TO_BOARD_SLUG[key] ?? `${key}-main`;
}

/** GET /api/kanban/board – get board for department (returns board_id; tasks are scoped to this board) */
router.get('/board', requirePermission('kanban.read'), async (req: Request, res: Response) => {
  try {
    const department = req.query.department as string | undefined;
    const slug = getBoardSlugFromDepartment(department);
    const board = await l4aClient.getKanbanBoardBySlug(slug);
    res.json(board);
  } catch (error) {
    handleError(error, res);
  }
});

/** GET /api/kanban/boards/:boardId/streams */
router.get('/boards/:boardId/streams', requirePermission('kanban.read'), async (req: Request, res: Response) => {
  try {
    const streams = await l4aClient.getKanbanStreams(req.params.boardId);
    res.json(streams);
  } catch (error) {
    handleError(error, res);
  }
});

/** POST /api/kanban/boards/:boardId/streams */
router.post('/boards/:boardId/streams', requirePermission('kanban.write'), async (req: Request, res: Response) => {
  try {
    const stream = await l4aClient.createKanbanStream(req.params.boardId, req.body);
    res.status(201).json(stream);
  } catch (error) {
    handleError(error, res);
  }
});

/** DELETE /api/kanban/boards/:boardId/streams/:streamId */
router.delete('/boards/:boardId/streams/:streamId', requirePermission('kanban.write'), async (req: Request, res: Response) => {
  try {
    const streamId = parseInt(req.params.streamId, 10);
    if (isNaN(streamId)) {
      res.status(400).json({ error: 'Invalid stream ID' });
      return;
    }
    await l4aClient.deleteKanbanStream(req.params.boardId, streamId);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

/** GET /api/kanban/boards/:boardId/tasks */
router.get('/boards/:boardId/tasks', requirePermission('kanban.read'), async (req: Request, res: Response) => {
  try {
    const tasks = await l4aClient.getKanbanTasks(req.params.boardId);
    res.json(tasks);
  } catch (error) {
    handleError(error, res);
  }
});

/** POST /api/kanban/boards/:boardId/tasks */
router.post('/boards/:boardId/tasks', requirePermission('kanban.write'), async (req: Request, res: Response) => {
  try {
    const task = await l4aClient.createKanbanTask(req.params.boardId, req.body);
    res.status(201).json(task);
  } catch (error) {
    handleError(error, res);
  }
});

/** POST /api/kanban/boards/:boardId/tasks/:taskId/generate-recurrence-instances */
router.post(
  '/boards/:boardId/tasks/:taskId/generate-recurrence-instances',
  requirePermission('kanban.write'),
  async (req: Request, res: Response) => {
    try {
      const monthsAhead = Math.min(60, Math.max(1, parseInt(String(req.query.months_ahead || 24), 10) || 24));
      const tasks = await l4aClient.generateKanbanRecurrenceInstances(
        req.params.boardId,
        req.params.taskId,
        monthsAhead
      );
      res.json(tasks);
    } catch (error) {
      handleError(error, res);
    }
  }
);

/** PATCH /api/kanban/tasks/:taskId */
router.patch('/tasks/:taskId', requirePermission('kanban.write'), async (req: Request, res: Response) => {
  try {
    const task = await l4aClient.updateKanbanTask(req.params.taskId, req.body);
    res.json(task);
  } catch (error) {
    handleError(error, res);
  }
});

/** DELETE /api/kanban/tasks/:taskId */
router.delete('/tasks/:taskId', requirePermission('kanban.write'), async (req: Request, res: Response) => {
  try {
    const futureOnly = req.query.future_only === 'true';
    const currentOnly = req.query.current_only === 'true';
    await l4aClient.deleteKanbanTask(req.params.taskId, { futureOnly, currentOnly });
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
    });
  } else if (error instanceof Error) {
    console.error('Unhandled error:', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error.message,
    });
  } else {
    res.status(500).json({ error: 'Unknown error' });
  }
}

export default router;
