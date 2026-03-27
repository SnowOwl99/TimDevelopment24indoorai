/**
 * Bureau de Wit (BDW) inspection audit routes.
 * All routes require bdw.read OR bdw.franchise.read permission.
 * Venue scoping is enforced server-side via getUserAccessibleBdwVenueIds.
 * Users with bdw.franchise.read see franchise venues; others have them excluded.
 */

import { Router, Request, Response } from 'express';
import { sessionAuth } from '../middleware/session-auth';
import { requireAnyPermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { L4bClient } from '../clients/l4b-client';
import { GatewayError } from '../types/errors';

const router = Router();
const l4aClient = new L4aClient();
const l4bClient = new L4bClient();

router.use(sessionAuth);

function handleError(error: unknown, res: Response): void {
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof Error) {
    console.error('[bdw.routes] Error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
    return;
  }
  res.status(500).json({ error: 'Unknown error occurred' });
}

type VenueScope = 'all' | 'own' | 'franchise';

function parseVenueScope(req: Request): VenueScope {
  const raw = (req.query.venue_scope as string || '').toLowerCase();
  if (raw === 'own' || raw === '24indoor') return 'own';
  if (raw === 'franchise') return 'franchise';
  return 'all';
}

async function getUserAccessibleBdwVenueIds(req: Request): Promise<string[]> {
  const userId = req.user?.userId;
  if (!userId) return [];

  const perms = req.user?.accessProfile?.permissions ?? [];
  const hasBdwRead = perms.includes('bdw.read');
  const hasFranchisePerm = perms.includes('bdw.franchise.read');
  const scope = parseVenueScope(req);

  let excludeFranchise = false;
  let onlyFranchise = false;

  if (scope === 'own') {
    if (!hasBdwRead) return [];
    excludeFranchise = true;
  } else if (scope === 'franchise') {
    if (!hasFranchisePerm) return [];
    onlyFranchise = true;
  } else {
    if (hasBdwRead && hasFranchisePerm) {
      // sees everything they're assigned to
    } else if (hasBdwRead) {
      excludeFranchise = true;
    } else if (hasFranchisePerm) {
      onlyFranchise = true;
    } else {
      return [];
    }
  }

  try {
    const ids = await l4aClient.getUserAccessibleOfficeIds(userId, 'bureau-de-wit', excludeFranchise, onlyFranchise);
    if (ids.length === 0) {
      console.info('[bdw.routes] user %s has 0 BDW venue IDs (scope=%s, exclude_franchise=%s, only_franchise=%s)', userId, scope, excludeFranchise, onlyFranchise);
    }
    return ids;
  } catch (error) {
    console.error('[bdw.routes] getUserAccessibleBdwVenueIds failed:', error);
    return [];
  }
}

router.get('/mapped-location-ids', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const scopedIds = await getUserAccessibleBdwVenueIds(req);
    if (scopedIds.length === 0) {
      res.json({ location_map: {}, total: 0 });
      return;
    }
    const data = await l4bClient.getBdwMappedLocationIds();
    const scopedSet = new Set(scopedIds);

    const filteredMap: Record<string, unknown> = {};
    if (data?.location_map) {
      for (const [locId, entry] of Object.entries(data.location_map)) {
        if (scopedSet.has(locId)) {
          filteredMap[locId] = entry;
        }
      }
    }
    res.json({ location_map: filteredMap, total: Object.keys(filteredMap).length });
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/audit-reports', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, page, page_size } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], page: 1, page_size: 50, total: 0 });
      return;
    }
    const data = await l4aClient.getBdwAuditReports({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
      page: page ? Number(page) : undefined,
      page_size: page_size ? Number(page_size) : undefined,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/latest-audit-per-venue', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwLatestAuditPerVenue({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/section-scores', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwSectionScores({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/problem-questions', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, colors, action_status, page, page_size } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], page: 1, page_size: 50, total: 0 });
      return;
    }
    const data = await l4aClient.getBdwProblemQuestions({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
      colors: colors ? String(colors) : undefined,
      action_status: action_status ? String(action_status) : undefined,
      page: page ? Number(page) : undefined,
      page_size: page_size ? Number(page_size) : undefined,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/venue-category-matrix', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwVenueCategoryMatrix({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/venue-topic-matrix', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, chapter_key } = req.query;
    if (!start_date || !end_date || !chapter_key) {
      res.status(400).json({ error: 'start_date, end_date, and chapter_key are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwVenueTopicMatrix({
      start_date: String(start_date),
      end_date: String(end_date),
      chapter_key: String(chapter_key),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/venue-question-matrix', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, topic_key } = req.query;
    if (!start_date || !end_date || !topic_key) {
      res.status(400).json({ error: 'start_date, end_date, and topic_key are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwVenueQuestionMatrix({
      start_date: String(start_date),
      end_date: String(end_date),
      topic_key: String(topic_key),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/venue-trend-summary', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { end_date } = req.query;
    if (!end_date) {
      res.status(400).json({ error: 'end_date is required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwVenueTrendSummary({
      end_date: String(end_date),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/score-trend', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, group_by } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwScoreTrend({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
      group_by: group_by ? String(group_by) : undefined,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/color-distribution', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, group_by } = req.query;
    if (!start_date || !end_date) {
      res.status(400).json({ error: 'start_date and end_date are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwColorDistribution({
      start_date: String(start_date),
      end_date: String(end_date),
      venue_ids: venueIds,
      group_by: group_by ? String(group_by) : undefined,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/topic-questions', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, topic_key } = req.query;
    if (!start_date || !end_date || !topic_key) {
      res.status(400).json({ error: 'start_date, end_date, and topic_key are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwTopicQuestions({
      start_date: String(start_date),
      end_date: String(end_date),
      topic_key: String(topic_key),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

router.get('/question-venue-scores', requireAnyPermission(['bdw.read', 'bdw.franchise.read']), async (req: Request, res: Response) => {
  try {
    const { start_date, end_date, question_key } = req.query;
    if (!start_date || !end_date || !question_key) {
      res.status(400).json({ error: 'start_date, end_date, and question_key are required' });
      return;
    }
    const venueIds = await getUserAccessibleBdwVenueIds(req);
    if (venueIds.length === 0) {
      res.json({ items: [], total: 0 });
      return;
    }
    const data = await l4aClient.getBdwQuestionVenueScores({
      start_date: String(start_date),
      end_date: String(end_date),
      question_key: String(question_key),
      venue_ids: venueIds,
    });
    res.json(data);
  } catch (error) {
    handleError(error, res);
  }
});

export default router;
