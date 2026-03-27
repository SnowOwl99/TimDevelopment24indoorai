/**
 * Ops Facilities Ticketing API routes
 * Separate permission namespace for Ops-owned review workflow.
 */

import express, { Router, Request, Response } from 'express';
import type { Response as FetchResponse } from 'node-fetch';
import multer from 'multer';
import { pipeline } from 'stream/promises';
import { sessionAuth } from '../middleware/session-auth';
import { requireAnyPermission, requirePermission } from '../middleware/permission-check';
import { L4aClient } from '../clients/l4a-client';
import { GatewayError } from '../types/errors';

const router: Router = Router();
const l4aClient = new L4aClient();
const TICKET_STATUS_VALUES = new Set(['unassigned', 'assigned', 'planned', 'done']);
const TICKET_URGENCY_VALUES = new Set(['low', 'medium', 'high', 'critical']);
const TICKET_WORKFLOW_ACTION_VALUES = new Set(['materials_ordered', 'complication']);
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

router.use(sessionAuth);

type AccessibleVenueOption = {
  venue_id: string;
  name: string;
  code?: string | null;
  country_code?: string | null;
  region?: string | null;
  is_active?: boolean;
};

type TicketingMatrixOption = {
  matrix_rule_id: string;
  category_key: string;
  category_label: string;
  sub_category_key: string;
  sub_category_label: string;
  requirement_key: string;
  requirement_question: string;
  answer_key: string;
  answer_label: string;
  pop_up_tip?: string | null;
  impact_level: string;
  resolver_type: string;
  sort_order: number;
};

type FacilitiesOverviewTopOpenVenue = {
  venue_id: string;
  venue_name: string;
  region?: string | null;
  open_count: number;
};

type FacilitiesOverviewAnalyticsPayload = {
  top_open_venues?: FacilitiesOverviewTopOpenVenue[];
};

type FacilitiesSlaPerformancePayload = {
  venue_mttr_ranking?: Array<{ venue_id: string }>;
  longest_aging_open_tickets?: Array<{ venue_id: string }>;
};

type InfoRequestAttachmentPayload = {
  file_name: string;
  content_type?: string;
  file_data_base64: string;
};

const INFO_REQUEST_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024; // 15MB decoded cap in L4a service
const MAX_TICKET_ISSUE_ATTACHMENTS = 20;
const MIN_OPS_TICKET_ISSUE_ATTACHMENTS = 2;
const infoRequestUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: INFO_REQUEST_ATTACHMENT_MAX_BYTES, files: 1 },
});
const ticketCreateUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: INFO_REQUEST_ATTACHMENT_MAX_BYTES, files: MAX_TICKET_ISSUE_ATTACHMENTS + 1 },
});

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateUuid(value: string, fieldName: string): string {
  const v = value.trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
  if (!isUuid) throw new Error(`Field ${fieldName} must be a valid UUID`);
  return v;
}

function parseUuidArrayField(input: unknown, fieldName: string, maxItems = 20): string[] {
  if (input === undefined || input === null || input === '') return [];
  let values: unknown[] = [];
  if (Array.isArray(input)) {
    values = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (!Array.isArray(parsed)) throw new Error();
        values = parsed;
      } catch {
        throw new Error(`Field ${fieldName} must be an array of UUID strings`);
      }
    } else {
      values = [trimmed];
    }
  } else {
    throw new Error(`Field ${fieldName} must be an array of UUID strings`);
  }
  if (values.length > maxItems) {
    throw new Error(`Field ${fieldName} exceeds max length ${maxItems}`);
  }
  return Array.from(
    new Set(
      values.map((value, index) => {
        if (typeof value !== 'string') {
          throw new Error(`Field ${fieldName}[${index}] must be a UUID string`);
        }
        return validateUuid(value, `${fieldName}[${index}]`);
      })
    )
  );
}

function validateInfoRequestAttachmentPayload(
  input: unknown,
  fieldName = 'attachment'
): InfoRequestAttachmentPayload | undefined {
  if (input === undefined || input === null) return undefined;
  if (!isRecord(input)) {
    throw new Error(`Field ${fieldName} must be an object`);
  }
  if (typeof input.file_name !== 'string' || input.file_name.trim().length === 0) {
    throw new Error(`Field ${fieldName}.file_name is required`);
  }
  const file_name = input.file_name.trim();
  if (file_name.length > 255) {
    throw new Error(`Field ${fieldName}.file_name exceeds max length 255`);
  }
  if (typeof input.file_data_base64 !== 'string' || input.file_data_base64.trim().length === 0) {
    throw new Error(`Field ${fieldName}.file_data_base64 is required`);
  }
  const file_data_base64 = input.file_data_base64.trim();
  if (file_data_base64.length > 30_000_000) {
    throw new Error(`Field ${fieldName}.file_data_base64 exceeds max length 30000000`);
  }
  let content_type: string | undefined;
  if (input.content_type !== undefined && input.content_type !== null) {
    if (typeof input.content_type !== 'string') {
      throw new Error(`Field ${fieldName}.content_type must be a string when provided`);
    }
    const normalized = input.content_type.trim();
    if (normalized.length > 255) {
      throw new Error(`Field ${fieldName}.content_type exceeds max length 255`);
    }
    if (normalized) content_type = normalized;
  }
  return {
    file_name,
    file_data_base64,
    ...(content_type ? { content_type } : {}),
  };
}

function parseCloseFlag(input: unknown): boolean {
  if (input === undefined || input === null || input === '') return true;
  if (typeof input === 'boolean') return input;
  if (typeof input === 'string') {
    const normalized = input.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  throw new Error('close must be a boolean when provided');
}

function mapVenueOption(v: unknown): AccessibleVenueOption | null {
  if (!isRecord(v)) return null;
  if (typeof v.venue_id !== 'string' || typeof v.name !== 'string') return null;
  return {
    venue_id: v.venue_id,
    name: v.name,
    code: typeof v.code === 'string' ? v.code : null,
    country_code: typeof v.country_code === 'string' ? v.country_code : null,
    region: typeof v.region === 'string' ? v.region : null,
    is_active: typeof v.is_active === 'boolean' ? v.is_active : undefined,
  };
}

function mapTicketingMatrixOption(v: unknown): TicketingMatrixOption | null {
  if (!isRecord(v)) return null;
  if (
    typeof v.matrix_rule_id !== 'string' ||
    typeof v.category_key !== 'string' ||
    typeof v.category_label !== 'string' ||
    typeof v.sub_category_key !== 'string' ||
    typeof v.sub_category_label !== 'string' ||
    typeof v.requirement_key !== 'string' ||
    typeof v.requirement_question !== 'string' ||
    typeof v.answer_key !== 'string' ||
    typeof v.answer_label !== 'string' ||
    typeof v.impact_level !== 'string' ||
    typeof v.resolver_type !== 'string'
  ) {
    return null;
  }

  return {
    matrix_rule_id: v.matrix_rule_id,
    category_key: v.category_key,
    category_label: v.category_label,
    sub_category_key: v.sub_category_key,
    sub_category_label: v.sub_category_label,
    requirement_key: v.requirement_key,
    requirement_question: v.requirement_question,
    answer_key: v.answer_key,
    answer_label: v.answer_label,
    pop_up_tip: typeof v.pop_up_tip === 'string' ? v.pop_up_tip : null,
    impact_level: v.impact_level,
    resolver_type: v.resolver_type,
    sort_order: typeof v.sort_order === 'number' ? v.sort_order : 0,
  };
}

function sanitizeAttachmentForClient(v: unknown): unknown {
  if (!isRecord(v)) return v;
  const { access_url: _ignoredAccessUrl, ...rest } = v;
  return rest;
}

function sanitizeInfoRequestForClient(v: unknown): unknown {
  if (!isRecord(v)) return v;
  const next: Record<string, unknown> = { ...v };
  if (Array.isArray(v.attachments)) {
    next.attachments = v.attachments.map((attachment) => sanitizeAttachmentForClient(attachment));
  }
  return next;
}

function sanitizeTicketForClient(v: unknown): unknown {
  if (!isRecord(v)) return v;
  const next: Record<string, unknown> = { ...v };
  if (Array.isArray(v.issue_attachments)) {
    next.issue_attachments = v.issue_attachments.map((attachment) => sanitizeAttachmentForClient(attachment));
  }
  return next;
}

function sanitizeTicketListForClient(v: unknown): unknown {
  if (!isRecord(v) || !Array.isArray(v.tickets)) return v;
  return {
    ...v,
    tickets: v.tickets.map((ticket) => sanitizeTicketForClient(ticket)),
  };
}

function sanitizeInfoRequestListForClient(v: unknown): unknown {
  if (!Array.isArray(v)) return v;
  return v.map((row) => sanitizeInfoRequestForClient(row));
}

function sanitizeTimelineForClient(v: unknown): unknown {
  if (!isRecord(v)) return v;
  const next: Record<string, unknown> = { ...v };
  if (Array.isArray(v.info_requests)) {
    next.info_requests = v.info_requests.map((row) => sanitizeInfoRequestForClient(row));
  }
  return next;
}

async function proxyAttachmentFromL4Response(
  res: Response,
  upstream: FetchResponse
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
    // Client closed the response while streaming media; this is non-fatal.
    if (isPrematureClose) return;
    throw error;
  }
}

async function getScopedVenueIds(req: Request): Promise<string[]> {
  const userId = req.user?.userId;
  if (!userId) return [];
  const venueIds = await l4aClient.getUserAccessibleVenueIds(userId);
  if (!Array.isArray(venueIds) || venueIds.length === 0) return [];
  return Array.from(new Set(venueIds));
}

function enforceTicketScopeInResponse(result: unknown, scopedVenueIds: string[]): { tickets: unknown[]; total: number } {
  if (!isRecord(result) || !Array.isArray(result.tickets)) {
    return { tickets: [], total: 0 };
  }
  const allowed = new Set(scopedVenueIds);
  const scopedTickets = result.tickets.filter((ticket) => {
    if (!isRecord(ticket) || typeof ticket.venue_id !== 'string') return false;
    return allowed.has(ticket.venue_id);
  });
  return { tickets: scopedTickets, total: scopedTickets.length };
}

function enforceOverviewScopeInResponse(
  result: unknown,
  scopedVenueIds: string[]
): FacilitiesOverviewAnalyticsPayload {
  if (!isRecord(result)) return {};
  const allowed = new Set(scopedVenueIds);
  const topOpenVenues = Array.isArray(result.top_open_venues)
    ? result.top_open_venues.filter((venue) => {
        if (!isRecord(venue) || typeof venue.venue_id !== 'string') return false;
        return allowed.has(venue.venue_id);
      })
    : [];
  return {
    ...result,
    top_open_venues: topOpenVenues as FacilitiesOverviewTopOpenVenue[],
  };
}

function enforceSlaScopeInResponse(
  result: unknown,
  scopedVenueIds: string[]
): FacilitiesSlaPerformancePayload {
  if (!isRecord(result)) return {};
  const allowed = new Set(scopedVenueIds);
  const venueMttrRanking = Array.isArray(result.venue_mttr_ranking)
    ? result.venue_mttr_ranking.filter((row) => {
        if (!isRecord(row) || typeof row.venue_id !== 'string') return false;
        return allowed.has(row.venue_id);
      })
    : [];
  const longestAgingOpenTickets = Array.isArray(result.longest_aging_open_tickets)
    ? result.longest_aging_open_tickets.filter((row) => {
        if (!isRecord(row) || typeof row.venue_id !== 'string') return false;
        return allowed.has(row.venue_id);
      })
    : [];
  return {
    ...result,
    venue_mttr_ranking: venueMttrRanking,
    longest_aging_open_tickets: longestAgingOpenTickets,
  };
}

router.get(
  '/matrix-options',
  requireAnyPermission([
    'ops-facilities-ticketing.create',
    'ops-facilities-ticketing.read',
    'ops-facilities-ticketing.review',
  ]),
  async (req: Request, res: Response) => {
    try {
      const rules = await l4aClient.getFacilitiesMatrixRules({ is_active: true });
      const options = rules
        .map((rule) => mapTicketingMatrixOption(rule))
        .filter((rule): rule is TicketingMatrixOption => Boolean(rule))
        .sort((a, b) => {
          const aKey = `${a.category_label}|${a.sub_category_label}|${a.requirement_question}|${a.sort_order}|${a.answer_label}`;
          const bKey = `${b.category_label}|${b.sub_category_label}|${b.requirement_question}|${b.sort_order}|${b.answer_label}`;
          return aKey.localeCompare(bKey);
        });
      res.json(options);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/venues',
  requireAnyPermission([
    'ops-facilities-ticketing.create',
    'ops-facilities-ticketing.read',
    'ops-facilities-ticketing.review',
  ]),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({ venues: [], total: 0 });
        return;
      }
      const settled = await Promise.allSettled(scopedVenueIds.map((venueId) => l4aClient.getVenue(venueId)));
      const venues = settled
        .filter((result): result is PromiseFulfilledResult<unknown> => result.status === 'fulfilled')
        .map((result) => mapVenueOption(result.value))
        .filter((venue): venue is AccessibleVenueOption => Boolean(venue))
        .filter((venue) => venue.is_active !== false)
        .map(({ is_active, ...venue }) => venue)
        .sort((a, b) => a.name.localeCompare(b.name));

      res.json({ venues, total: venues.length });
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/preventive/schedules',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({ schedules: [], total: 0 });
        return;
      }
      const venue_id = typeof req.query.venue_id === 'string' ? req.query.venue_id.trim() : undefined;
      if (venue_id && !scopedVenueIds.includes(venue_id)) {
        res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
        return;
      }
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
      const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim() : undefined;
      const frequencyFilter = typeof req.query.frequency === 'string' ? req.query.frequency.trim() : undefined;
      const result = await l4aClient.listPreventiveSchedules(
        { venue_id, status: statusFilter, type: typeFilter, frequency: frequencyFilter },
        scopedVenueIds
      );
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/preventive/instances',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({ instances: [], total: 0 });
        return;
      }
      const schedule_id = typeof req.query.schedule_id === 'string' ? req.query.schedule_id.trim() : undefined;
      const result = await l4aClient.listPreventiveInstances({ schedule_id }, scopedVenueIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/preventive/instances/:instanceId/context',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const instanceId = validateUuid(req.params.instanceId, 'instanceId');
      const result = await l4aClient.getPreventiveInstanceContext(instanceId, scopedVenueIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/preventive/instances/:instanceId/submit',
  requireAnyPermission(['ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const instanceId = validateUuid(req.params.instanceId, 'instanceId');
      const rawPayload = req.body as {
        checklist_items?: Array<{
          checklist_item_id?: string;
          label: string;
          required: boolean;
          checked: boolean;
          note?: string;
          sort_order?: number;
        }>;
        comment?: string;
        attachments?: Array<{
          file_name: string;
          content_type?: string;
          file_data_url: string;
        }>;
      };
      const payload = {
        checklist_items: rawPayload.checklist_items ?? [],
        comment: rawPayload.comment,
        attachments: rawPayload.attachments,
      };
      const result = await l4aClient.submitPreventiveInstance(instanceId, payload, userId, scopedVenueIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({ tickets: [], total: 0 });
        return;
      }

      const venue_id = typeof req.query.venue_id === 'string' ? req.query.venue_id.trim() : undefined;
      if (venue_id && !scopedVenueIds.includes(venue_id)) {
        res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
        return;
      }
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
      const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
      const offsetRaw = typeof req.query.offset === 'string' ? Number(req.query.offset) : undefined;
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, Math.floor(limitRaw!))) : 100;
      const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw!)) : 0;

      const result = await l4aClient.listFacilitiesTickets({ venue_id, status, limit, offset }, scopedVenueIds);
      const scopedResult = enforceTicketScopeInResponse(result, scopedVenueIds);
      res.json(sanitizeTicketListForClient(scopedResult));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/analytics/overview',
  requireAnyPermission([
    'ops-facilities-insights.read',
    'ops-facilities-ticketing.read',
    'ops-facilities-ticketing.review',
  ]),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({
          kpis: {
            open_tickets_as_of: 0,
            closed_tickets_period: 0,
            open_with_complication: 0,
            open_with_materials_ordered: 0,
            critical_older_than_14_days: 0,
          },
          impact_open_distribution: [],
          aging_by_urgency_buckets: [],
          monthly_flow: [],
          regional_impact_open: [],
          top_open_venues: [],
        });
        return;
      }

      const start_date = typeof req.query.start_date === 'string' ? req.query.start_date.trim() : '';
      const end_date = typeof req.query.end_date === 'string' ? req.query.end_date.trim() : '';
      if (!DATE_ONLY_REGEX.test(start_date) || !DATE_ONLY_REGEX.test(end_date)) {
        res.status(400).json({ error: 'start_date and end_date are required in YYYY-MM-DD format' });
        return;
      }
      const as_of_date =
        typeof req.query.as_of_date === 'string' && req.query.as_of_date.trim()
          ? req.query.as_of_date.trim()
          : undefined;
      if (as_of_date && !DATE_ONLY_REGEX.test(as_of_date)) {
        res.status(400).json({ error: 'as_of_date must be YYYY-MM-DD when provided' });
        return;
      }
      const venue_id = typeof req.query.venue_id === 'string' ? req.query.venue_id.trim() : undefined;
      if (venue_id && !scopedVenueIds.includes(venue_id)) {
        res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
        return;
      }
      const region = typeof req.query.region === 'string' ? req.query.region.trim() : undefined;
      const top_n_raw = typeof req.query.top_n === 'string' ? Number(req.query.top_n) : undefined;
      const top_n = Number.isFinite(top_n_raw) ? Math.max(1, Math.min(20, Math.floor(top_n_raw!))) : 5;

      const result = await l4aClient.getFacilitiesOverviewAnalytics(
        { start_date, end_date, as_of_date, venue_id, region, top_n },
        scopedVenueIds
      );
      res.json(enforceOverviewScopeInResponse(result, scopedVenueIds));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/analytics/sla-performance',
  requireAnyPermission([
    'ops-facilities-insights.read',
    'ops-facilities-ticketing.read',
    'ops-facilities-ticketing.review',
  ]),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({
          kpis: {
            sla_breaches_open: 0,
            breaching_in_3_days: 0,
            stuck_awaiting_materials_over_7_days: 0,
            mtta_hours: 0,
            mttr_hours: 0,
          },
          monthly_sla_trend: [],
          mttr_by_region: [],
        });
        return;
      }

      const start_date = typeof req.query.start_date === 'string' ? req.query.start_date.trim() : '';
      const end_date = typeof req.query.end_date === 'string' ? req.query.end_date.trim() : '';
      if (!DATE_ONLY_REGEX.test(start_date) || !DATE_ONLY_REGEX.test(end_date)) {
        res.status(400).json({ error: 'start_date and end_date are required in YYYY-MM-DD format' });
        return;
      }
      const as_of_date =
        typeof req.query.as_of_date === 'string' && req.query.as_of_date.trim()
          ? req.query.as_of_date.trim()
          : undefined;
      if (as_of_date && !DATE_ONLY_REGEX.test(as_of_date)) {
        res.status(400).json({ error: 'as_of_date must be YYYY-MM-DD when provided' });
        return;
      }
      const venue_id = typeof req.query.venue_id === 'string' ? req.query.venue_id.trim() : undefined;
      if (venue_id && !scopedVenueIds.includes(venue_id)) {
        res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
        return;
      }
      const region = typeof req.query.region === 'string' ? req.query.region.trim() : undefined;

      const result = await l4aClient.getFacilitiesSlaPerformanceAnalytics(
        { start_date, end_date, as_of_date, venue_id, region },
        scopedVenueIds
      );
      res.json(enforceSlaScopeInResponse(result, scopedVenueIds));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets',
  requirePermission('ops-facilities-ticketing.create'),
  ticketCreateUpload.fields([
    { name: 'issue_attachment_file', maxCount: 1 },
    { name: 'issue_attachment_files', maxCount: MAX_TICKET_ISSUE_ATTACHMENTS },
  ]),
  async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized: missing user session' });
      return;
    }
    const scopedVenueIds = await getScopedVenueIds(req);
    if (scopedVenueIds.length === 0) {
      res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
      return;
    }
    if (!isRecord(req.body)) {
      res.status(400).json({ error: 'Payload must be an object' });
      return;
    }
    const venue_id = validateUuid(String(req.body.venue_id ?? ''), 'venue_id');
    const matrix_rule_id_raw =
      req.body.matrix_rule_id === undefined || req.body.matrix_rule_id === null
        ? undefined
        : validateUuid(String(req.body.matrix_rule_id), 'matrix_rule_id');
    let matrix_rule_ids: string[] = [];
    if (req.body.matrix_rule_ids !== undefined) {
      const rawIds = req.body.matrix_rule_ids;
      let matrixRuleIdValues: unknown[] = [];
      if (Array.isArray(rawIds)) {
        matrixRuleIdValues = rawIds;
      } else if (typeof rawIds === 'string') {
        const trimmed = rawIds.trim();
        if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (!Array.isArray(parsed)) {
              throw new Error('matrix_rule_ids must be an array of UUID strings');
            }
            matrixRuleIdValues = parsed;
          } catch {
            res.status(400).json({ error: 'matrix_rule_ids must be an array of UUID strings' });
            return;
          }
        } else if (trimmed.length > 0) {
          matrixRuleIdValues = [trimmed];
        }
      } else {
        res.status(400).json({ error: 'matrix_rule_ids must be an array of UUID strings' });
        return;
      }
      matrix_rule_ids = matrixRuleIdValues.map((value, index) => {
        if (typeof value !== 'string') {
          throw new Error(`Field matrix_rule_ids[${index}] must be a UUID string`);
        }
        return validateUuid(value, `matrix_rule_ids[${index}]`);
      });
    }
    matrix_rule_ids = Array.from(new Set(matrix_rule_ids));
    const matrix_rule_id = matrix_rule_id_raw ?? matrix_rule_ids[0];
    if (!matrix_rule_id) {
      res.status(400).json({ error: 'Either matrix_rule_id or matrix_rule_ids is required' });
      return;
    }
    const description = String(req.body.description ?? '').trim();
    if (!description) {
      res.status(400).json({ error: 'description is required' });
      return;
    }
    const uploadedFiles = req.files as Record<string, Express.Multer.File[]> | undefined;
    const singleIssueFile = uploadedFiles?.issue_attachment_file ?? [];
    const multiIssueFiles = uploadedFiles?.issue_attachment_files ?? [];
    const allIssueFiles = [...singleIssueFile, ...multiIssueFiles].slice(
      0,
      MAX_TICKET_ISSUE_ATTACHMENTS
    );
    const multipartIssueAttachments = allIssueFiles.map((file) => ({
      file_name: file.originalname || 'attachment',
      ...(file.mimetype ? { content_type: file.mimetype } : {}),
      file_data_base64: file.buffer.toString('base64'),
    }));
    let issue_attachments: InfoRequestAttachmentPayload[] = [];
    const singleIssueAttachment = validateInfoRequestAttachmentPayload(
      req.body.issue_attachment,
      'issue_attachment'
    );
    if (singleIssueAttachment) {
      issue_attachments.push(singleIssueAttachment);
    }
    if (req.body.issue_attachments !== undefined && req.body.issue_attachments !== null) {
      const raw = req.body.issue_attachments;
      let values: unknown[] = [];
      if (Array.isArray(raw)) {
        values = raw;
      } else if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed.length > 0) {
          try {
            const parsed = JSON.parse(trimmed);
            if (!Array.isArray(parsed)) {
              throw new Error('issue_attachments must be an array');
            }
            values = parsed;
          } catch {
            res.status(400).json({ error: 'issue_attachments must be an array or JSON array' });
            return;
          }
        }
      } else {
        res.status(400).json({ error: 'issue_attachments must be an array' });
        return;
      }
      issue_attachments.push(
        ...values
          .map((value, index) =>
            validateInfoRequestAttachmentPayload(value, `issue_attachments[${index}]`)
          )
          .filter((value): value is InfoRequestAttachmentPayload => Boolean(value))
      );
    }
    if (multipartIssueAttachments.length > 0) {
      issue_attachments = multipartIssueAttachments;
    }
    const media_asset_ids = parseUuidArrayField(req.body.media_asset_ids, 'media_asset_ids', MAX_TICKET_ISSUE_ATTACHMENTS);
    if (issue_attachments.length > MAX_TICKET_ISSUE_ATTACHMENTS) {
      res.status(400).json({
        error: `Maximum ${MAX_TICKET_ISSUE_ATTACHMENTS} issue attachments are allowed`,
      });
      return;
    }
    const totalIssueMediaCount = issue_attachments.length + media_asset_ids.length;
    if (totalIssueMediaCount < MIN_OPS_TICKET_ISSUE_ATTACHMENTS) {
      res.status(400).json({
        error: `At least ${MIN_OPS_TICKET_ISSUE_ATTACHMENTS} issue photos are required when creating an Ops ticket`,
      });
      return;
    }
    if (!scopedVenueIds.includes(venue_id)) {
      res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
      return;
    }
    const created = await l4aClient.createFacilitiesTicket(
      {
        venue_id,
        matrix_rule_id,
        ...(matrix_rule_ids.length > 0 ? { matrix_rule_ids } : {}),
        description,
        ...(media_asset_ids.length > 0 ? { media_asset_ids } : {}),
        ...(issue_attachments.length > 0 ? { issue_attachments } : {}),
      },
      userId,
      scopedVenueIds
    );
    res.status(201).json(sanitizeTicketForClient(created));
  } catch (error) {
    handleError(error, res);
  }
});

router.patch(
  '/tickets/:ticketId',
  requirePermission('ops-facilities-ticketing.review'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      if (!isRecord(req.body)) {
        res.status(400).json({ error: 'Payload must be an object' });
        return;
      }
      const payload: {
        status?: string;
        assigned_to_user_id?: string | null;
        urgency?: string;
        planned_for_date?: string;
        workflow_action?: 'materials_ordered' | 'complication';
        material_order_invoice_image_data_url?: string;
        material_order_details?: string;
        material_order_expected_delivery_date?: string;
        complication_type?: string;
        complication_note?: string | null;
        resolution_note?: string | null;
      } = {};
      if (req.body.status !== undefined) {
        const statusValue = String(req.body.status).trim();
        if (!TICKET_STATUS_VALUES.has(statusValue)) {
          res.status(400).json({ error: 'status must be one of: unassigned, assigned, planned, done' });
          return;
        }
        payload.status = statusValue;
      }
      if (req.body.assigned_to_user_id !== undefined) {
        payload.assigned_to_user_id = req.body.assigned_to_user_id == null ? null : validateUuid(String(req.body.assigned_to_user_id), 'assigned_to_user_id');
      }
      if (req.body.urgency !== undefined) {
        const urgencyValue = String(req.body.urgency).trim();
        if (!TICKET_URGENCY_VALUES.has(urgencyValue)) {
          res.status(400).json({ error: 'urgency must be one of: low, medium, high, critical' });
          return;
        }
        payload.urgency = urgencyValue;
      }
      if (req.body.planned_for_date !== undefined) {
        const plannedDate = String(req.body.planned_for_date).trim();
        if (!DATE_ONLY_REGEX.test(plannedDate)) {
          res.status(400).json({ error: 'planned_for_date must be a YYYY-MM-DD date string' });
          return;
        }
        payload.planned_for_date = plannedDate;
      }
      if (req.body.workflow_action !== undefined) {
        const workflowAction = String(req.body.workflow_action).trim();
        if (!TICKET_WORKFLOW_ACTION_VALUES.has(workflowAction)) {
          res.status(400).json({ error: 'workflow_action must be one of: materials_ordered, complication' });
          return;
        }
        payload.workflow_action = workflowAction as 'materials_ordered' | 'complication';
      }
      if (req.body.material_order_invoice_image_data_url !== undefined) {
        const value = String(req.body.material_order_invoice_image_data_url).trim();
        if (!value) {
          res.status(400).json({ error: 'material_order_invoice_image_data_url cannot be empty' });
          return;
        }
        payload.material_order_invoice_image_data_url = value;
      }
      if (req.body.material_order_details !== undefined) {
        const value = String(req.body.material_order_details).trim();
        if (!value) {
          res.status(400).json({ error: 'material_order_details cannot be empty' });
          return;
        }
        payload.material_order_details = value;
      }
      if (req.body.material_order_expected_delivery_date !== undefined) {
        const value = String(req.body.material_order_expected_delivery_date).trim();
        if (!DATE_ONLY_REGEX.test(value)) {
          res.status(400).json({ error: 'material_order_expected_delivery_date must be a YYYY-MM-DD date string' });
          return;
        }
        payload.material_order_expected_delivery_date = value;
      }
      if (req.body.complication_type !== undefined) {
        const value = String(req.body.complication_type).trim();
        if (!value) {
          res.status(400).json({ error: 'complication_type cannot be empty' });
          return;
        }
        payload.complication_type = value;
      }
      if (req.body.complication_note !== undefined) {
        payload.complication_note = req.body.complication_note == null ? null : String(req.body.complication_note);
      }
      if (req.body.resolution_note !== undefined) payload.resolution_note = req.body.resolution_note == null ? null : String(req.body.resolution_note);
      const updated = await l4aClient.updateFacilitiesTicket(ticketId, payload, userId, scopedVenueIds);
      res.json(sanitizeTicketForClient(updated));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets/:ticketId/timeline',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const timeline = await l4aClient.getFacilitiesTicketTimeline(ticketId, scopedVenueIds);
      res.json(sanitizeTimelineForClient(timeline));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets/:ticketId/messages',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const rows = await l4aClient.listFacilitiesTicketMessages(ticketId, scopedVenueIds);
      res.json(rows);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets/:ticketId/messages',
  requireAnyPermission(['ops-facilities-ticketing.review', 'ops-facilities-ticketing.communicate']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const body = req.body as unknown;
      if (!isRecord(body) || typeof body.body !== 'string' || body.body.trim().length === 0) {
        res.status(400).json({ error: 'Message body is required' });
        return;
      }
      const visibilityRaw = body.visibility === undefined ? 'internal' : String(body.visibility).trim();
      if (!['public', 'internal'].includes(visibilityRaw)) {
        res.status(400).json({ error: 'visibility must be "public" or "internal"' });
        return;
      }
      const created = await l4aClient.createFacilitiesTicketMessage(
        ticketId,
        { body: body.body.trim(), visibility: visibilityRaw as 'public' | 'internal' },
        userId,
        scopedVenueIds
      );
      res.status(201).json(created);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets/:ticketId/info-requests',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const rows = await l4aClient.listFacilitiesTicketInfoRequests(ticketId, scopedVenueIds);
      res.json(sanitizeInfoRequestListForClient(rows));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets/:ticketId/issue-attachments/:attachmentId/content',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const attachmentId = validateUuid(req.params.attachmentId, 'attachmentId');
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const upstream = await l4aClient.getFacilitiesIssueAttachmentContentStream(
        ticketId,
        attachmentId,
        scopedVenueIds,
        rangeHeader
      );
      await proxyAttachmentFromL4Response(res, upstream);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets/:ticketId/info-request-attachments/:attachmentId/content',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const attachmentId = validateUuid(req.params.attachmentId, 'attachmentId');
      const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const upstream = await l4aClient.getFacilitiesInfoRequestAttachmentContentStream(
        ticketId,
        attachmentId,
        scopedVenueIds,
        rangeHeader
      );
      await proxyAttachmentFromL4Response(res, upstream);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets/:ticketId/info-requests',
  requireAnyPermission(['ops-facilities-ticketing.review', 'ops-facilities-ticketing.request-info']),
  async (req: Request, res: Response) => {
    res.status(403).json({
      error:
        'Ops cannot create information requests. Ops can only answer existing information requests.',
    });
  }
);

router.post(
  '/tickets/:ticketId/info-requests/:infoRequestId/answer',
  requireAnyPermission(['ops-facilities-ticketing.review', 'ops-facilities-ticketing.request-info']),
  infoRequestUpload.single('attachment_file'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const infoRequestId = validateUuid(req.params.infoRequestId, 'infoRequestId');
      const body = req.body as unknown;
      if (!isRecord(body) || typeof body.answer !== 'string' || body.answer.trim().length === 0) {
        res.status(400).json({ error: 'answer is required' });
        return;
      }
      let close: boolean;
      try {
        close = parseCloseFlag(body.close);
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : 'close must be a boolean when provided' });
        return;
      }
      const uploadedFile = req.file;
      const media_asset_ids = parseUuidArrayField(body.media_asset_ids, 'media_asset_ids', 20);
      const attachment =
        uploadedFile != null
          ? {
              file_name: uploadedFile.originalname || 'attachment',
              ...(uploadedFile.mimetype ? { content_type: uploadedFile.mimetype } : {}),
              file_data_base64: uploadedFile.buffer.toString('base64'),
            }
          : validateInfoRequestAttachmentPayload(body.attachment, 'attachment');
      const updated = await l4aClient.answerFacilitiesTicketInfoRequest(
        ticketId,
        infoRequestId,
        {
          answer: body.answer.trim(),
          close,
          ...(media_asset_ids.length > 0 ? { media_asset_ids } : {}),
          ...(attachment ? { attachment } : {}),
        },
        userId,
        scopedVenueIds
      );
      res.json(sanitizeInfoRequestForClient(updated));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/venue-roles',
  requireAnyPermission(['ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const venueId = typeof req.query.venue_id === 'string' ? req.query.venue_id.trim() : undefined;
      if (!venueId) {
        res.status(400).json({ error: 'Missing venue_id query parameter' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (!scopedVenueIds.includes(venueId)) {
        res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
        return;
      }
      const managerTypes = await l4aClient.getUserManagerTypesForVenue(userId, venueId);
      res.json({ manager_types: managerTypes });
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets/:ticketId/approve',
  requirePermission('ops-facilities-ticketing.review'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const body = req.body as unknown;
      if (!isRecord(body) || typeof body.role !== 'string' || !['vm', 'rm'].includes(body.role)) {
        res.status(400).json({ error: 'Field role must be "vm" or "rm"' });
        return;
      }
      const payload: { role: 'vm' | 'rm'; vm_review_outcome?: 'happy' | 'unhappy'; vm_review_note?: string | null } = {
        role: body.role as 'vm' | 'rm',
      };
      if (body.role === 'vm') {
        if (typeof body.vm_review_outcome !== 'string' || !['happy', 'unhappy'].includes(body.vm_review_outcome)) {
          res.status(400).json({ error: 'VM approval requires vm_review_outcome: "happy" or "unhappy"' });
          return;
        }
        payload.vm_review_outcome = body.vm_review_outcome as 'happy' | 'unhappy';
        payload.vm_review_note = body.vm_review_note != null ? String(body.vm_review_note).slice(0, 1000) : null;
      }
      const updated = await l4aClient.approveFacilitiesTicket(ticketId, payload, userId, scopedVenueIds);
      res.json(sanitizeTicketForClient(updated));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets/:ticketId/reject',
  requirePermission('ops-facilities-ticketing.review'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const body = req.body as unknown;
      if (!isRecord(body) || typeof body.comment !== 'string' || body.comment.trim().length === 0) {
        res.status(400).json({ error: 'Rejection requires a non-empty comment' });
        return;
      }
      if (typeof body.role !== 'string' || !['vm', 'rm'].includes(body.role)) {
        res.status(400).json({ error: 'Field role must be "vm" or "rm"' });
        return;
      }
      const comment = body.comment.trim().slice(0, 2000);
      const updated = await l4aClient.rejectFacilitiesTicket(ticketId, { role: body.role as 'vm' | 'rm', comment }, userId, scopedVenueIds);
      res.json(sanitizeTicketForClient(updated));
    } catch (error) {
      handleError(error, res);
    }
  }
);

// Media Upload Routes
router.post(
  '/media/upload-sessions',
  requirePermission('ops-facilities-ticketing.create'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const created = await l4aClient.createFacilitiesMediaUploadSession(req.body, userId, scopedVenueIds);
      res.status(201).json(created);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/media/upload-sessions/:sessionId',
  requireAnyPermission(['ops-facilities-ticketing.create', 'ops-facilities-ticketing.read', 'ops-facilities-ticketing.review']),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const sessionId = validateUuid(req.params.sessionId, 'sessionId');
      const session = await l4aClient.getFacilitiesMediaUploadSession(sessionId, userId, scopedVenueIds);
      res.json(session);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.put(
  '/media/upload-sessions/:sessionId/parts/:partNo',
  requirePermission('ops-facilities-ticketing.create'),
  express.raw({ type: 'application/octet-stream', limit: '100mb' }),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const sessionId = validateUuid(req.params.sessionId, 'sessionId');
      const partNo = parseInt(req.params.partNo, 10);
      if (isNaN(partNo) || partNo < 0) {
        res.status(400).json({ error: 'Invalid part number' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Request body must be non-empty binary data' });
        return;
      }
      const checksumSha256 = typeof req.headers['x-checksum-sha256'] === 'string' ? req.headers['x-checksum-sha256'] : undefined;
      const part = await l4aClient.uploadFacilitiesMediaUploadPart(
        sessionId,
        partNo,
        req.body,
        userId,
        scopedVenueIds,
        checksumSha256
      );
      res.json(part);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/media/upload-sessions/:sessionId/complete',
  requirePermission('ops-facilities-ticketing.create'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const sessionId = validateUuid(req.params.sessionId, 'sessionId');
      const result = await l4aClient.completeFacilitiesMediaUploadSession(sessionId, userId, scopedVenueIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.delete(
  '/media/upload-sessions/:sessionId',
  requirePermission('ops-facilities-ticketing.create'),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized: missing user session' });
        return;
      }
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const sessionId = validateUuid(req.params.sessionId, 'sessionId');
      await l4aClient.abortFacilitiesMediaUploadSession(sessionId, userId, scopedVenueIds);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  }
);

function handleError(error: unknown, res: Response): void {
  if (res.headersSent || res.writableEnded) {
    return;
  }
  if (error instanceof GatewayError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
    });
    return;
  }
  if (error instanceof Error) {
    const isValidationError = error.message.startsWith('Field ') || error.message.startsWith('Missing required field') || error.message.includes('Payload must');
    if (isValidationError) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('Unhandled ops facilities ticketing route error:', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error.message,
    });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

export default router;
