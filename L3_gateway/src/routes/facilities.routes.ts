/**
 * Facilities Matrix API routes
 * L2 → L3 (/api/facilities/*, session + permission) → L4a → App DB (facilities schema)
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

router.use(sessionAuth);

const IMPACT_VALUES = new Set(['laag', 'midden', 'hoog', 'critical']);
const RESOLVER_VALUES = new Set(['intern_td', 'extern_expert']);
const RESOLVER_QUEUE_VALUES = new Set(['internal_td_queue', 'external_expert_queue']);

type MatrixRulePayload = {
  category_key?: string;
  category_label?: string;
  sub_category_key?: string;
  sub_category_label?: string;
  requirement_key?: string;
  requirement_question?: string;
  answer_key?: string;
  answer_label?: string;
  pop_up_tip?: string | null;
  impact_level?: string;
  resolver_type?: string;
  supplier?: string | null;
  materials_in_stock?: boolean;
  material_lead_time?: string | null;
  is_active?: boolean;
  sort_order?: number;
  version_no?: number;
  valid_to?: string | null;
};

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

type FacilitiesTicketCreatePayload = {
  venue_id: string;
  matrix_rule_id: string;
  matrix_rule_ids?: string[];
  description: string;
  media_asset_ids?: string[];
  issue_attachments?: InfoRequestAttachmentPayload[];
  // Backward compatibility for legacy JSON callers.
  issue_attachment?: InfoRequestAttachmentPayload;
};

type VenueResponderAssignmentPayload = {
  venue_id: string;
  responder_user_id: string;
  resolver_queue: 'internal_td_queue' | 'external_expert_queue';
  priority?: number;
  is_active?: boolean;
};

type InfoRequestAttachmentPayload = {
  file_name: string;
  content_type?: string;
  file_data_base64: string;
};

type PreventiveScheduleType = 'maintenance' | 'inspection' | 'safety' | 'cleaning' | 'vendor';
type PreventiveFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';

type PreventiveChecklistItemPayload = {
  label: string;
  required: boolean;
};

type PreventiveScheduleCreatePayload = {
  name: string;
  type: PreventiveScheduleType;
  venue_id?: string;
  apply_to_all_venues?: boolean;
  area: string;
  frequency: PreventiveFrequency;
  interval: number;
  start_date: string;
  end_date?: string | null;
  generate_horizon_months: number;
  checklist_template: PreventiveChecklistItemPayload[];
};

const INFO_REQUEST_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024; // 15MB decoded cap in L4a service
const MAX_TICKET_ISSUE_ATTACHMENTS = 20;
const infoRequestUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: INFO_REQUEST_ATTACHMENT_MAX_BYTES, files: 1 },
});
const ticketCreateUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: INFO_REQUEST_ATTACHMENT_MAX_BYTES, files: MAX_TICKET_ISSUE_ATTACHMENTS + 1 },
});
const ticketWorkflowUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: INFO_REQUEST_ATTACHMENT_MAX_BYTES, files: 2 },
});

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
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

function validateStringField(
  data: Record<string, unknown>,
  field: string,
  opts: { required?: boolean; max?: number } = {}
): string | undefined {
  const raw = data[field];
  if (raw === undefined || raw === null) {
    if (opts.required) throw new Error(`Missing required field: ${field}`);
    return undefined;
  }
  if (typeof raw !== 'string') throw new Error(`Field ${field} must be a string`);
  const value = raw.trim();
  if (opts.required && !value) throw new Error(`Field ${field} cannot be empty`);
  if (opts.max && value.length > opts.max) throw new Error(`Field ${field} exceeds max length ${opts.max}`);
  return value;
}

function validateMatrixPayload(input: unknown, partial = false): MatrixRulePayload {
  if (!isRecord(input)) throw new Error('Payload must be an object');
  const payload: MatrixRulePayload = {};

  payload.category_key = validateStringField(input, 'category_key', { required: !partial, max: 100 });
  payload.category_label = validateStringField(input, 'category_label', { required: !partial, max: 200 });
  payload.sub_category_key = validateStringField(input, 'sub_category_key', { required: !partial, max: 100 });
  payload.sub_category_label = validateStringField(input, 'sub_category_label', { required: !partial, max: 200 });
  payload.requirement_key = validateStringField(input, 'requirement_key', { required: !partial, max: 100 });
  payload.requirement_question = validateStringField(input, 'requirement_question', { required: !partial, max: 500 });
  payload.answer_key = validateStringField(input, 'answer_key', { required: !partial, max: 100 });
  payload.answer_label = validateStringField(input, 'answer_label', { required: !partial, max: 300 });

  const popUpTip = input.pop_up_tip;
  if (popUpTip !== undefined) {
    if (popUpTip !== null && typeof popUpTip !== 'string') throw new Error('Field pop_up_tip must be a string or null');
    payload.pop_up_tip = popUpTip as string | null;
  }

  const supplier = input.supplier;
  if (supplier !== undefined) {
    if (supplier !== null && typeof supplier !== 'string') throw new Error('Field supplier must be a string or null');
    payload.supplier = supplier as string | null;
  }

  const impactLevel = input.impact_level;
  if (impactLevel !== undefined) {
    if (typeof impactLevel !== 'string' || !IMPACT_VALUES.has(impactLevel)) {
      throw new Error('Field impact_level must be one of: laag,midden,hoog,critical');
    }
    payload.impact_level = impactLevel;
  } else if (!partial) {
    throw new Error('Missing required field: impact_level');
  }

  const resolverType = input.resolver_type;
  if (resolverType !== undefined) {
    if (typeof resolverType !== 'string' || !RESOLVER_VALUES.has(resolverType)) {
      throw new Error('Field resolver_type must be one of: intern_td,extern_expert');
    }
    payload.resolver_type = resolverType;
  } else if (!partial) {
    throw new Error('Missing required field: resolver_type');
  }

  const materialsInStock = input.materials_in_stock;
  if (materialsInStock !== undefined) {
    if (typeof materialsInStock !== 'boolean') throw new Error('Field materials_in_stock must be a boolean');
    payload.materials_in_stock = materialsInStock;
  } else if (!partial) {
    throw new Error('Missing required field: materials_in_stock');
  }

  const materialLeadTime = input.material_lead_time;
  if (materialLeadTime !== undefined) {
    if (materialLeadTime !== null && typeof materialLeadTime !== 'string') {
      throw new Error('Field material_lead_time must be a string or null');
    }
    payload.material_lead_time = materialLeadTime as string | null;
  }

  const effectiveStock = payload.materials_in_stock;
  if (effectiveStock === true && payload.material_lead_time) {
    throw new Error('material_lead_time must be null/empty when materials_in_stock=true');
  }

  if (input.is_active !== undefined) {
    if (typeof input.is_active !== 'boolean') throw new Error('Field is_active must be a boolean');
    payload.is_active = input.is_active;
  }
  if (input.sort_order !== undefined) {
    if (typeof input.sort_order !== 'number' || input.sort_order < 0) throw new Error('Field sort_order must be a non-negative number');
    payload.sort_order = Math.floor(input.sort_order);
  }
  if (input.version_no !== undefined) {
    if (typeof input.version_no !== 'number' || input.version_no < 1) throw new Error('Field version_no must be a positive number');
    payload.version_no = Math.floor(input.version_no);
  }
  if (input.valid_to !== undefined) {
    if (input.valid_to !== null && typeof input.valid_to !== 'string') throw new Error('Field valid_to must be an ISO datetime string or null');
    payload.valid_to = input.valid_to as string | null;
  }

  return payload;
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

function validateCreateTicketPayload(input: unknown): FacilitiesTicketCreatePayload {
  if (!isRecord(input)) throw new Error('Payload must be an object');
  const venue_id = validateUuid(validateStringField(input, 'venue_id', { required: true, max: 64 })!, 'venue_id');
  const matrix_rule_id_raw = validateStringField(input, 'matrix_rule_id', { required: false, max: 64 });
  const matrix_rule_id = matrix_rule_id_raw ? validateUuid(matrix_rule_id_raw, 'matrix_rule_id') : undefined;
  let matrix_rule_ids: string[] = [];
  if (input.matrix_rule_ids !== undefined) {
    const rawIds = input.matrix_rule_ids;
    let matrixRuleIdValues: unknown[] = [];
    if (Array.isArray(rawIds)) {
      matrixRuleIdValues = rawIds;
    } else if (typeof rawIds === 'string') {
      const trimmed = rawIds.trim();
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (!Array.isArray(parsed)) {
            throw new Error('Field matrix_rule_ids must be an array of UUID strings');
          }
          matrixRuleIdValues = parsed;
        } catch {
          throw new Error('Field matrix_rule_ids must be an array of UUID strings');
        }
      } else if (trimmed.length > 0) {
        matrixRuleIdValues = [trimmed];
      }
    } else {
      throw new Error('Field matrix_rule_ids must be an array of UUID strings');
    }
    matrix_rule_ids = matrixRuleIdValues.map((value, index) => {
      if (typeof value !== 'string') {
        throw new Error(`Field matrix_rule_ids[${index}] must be a UUID string`);
      }
      return validateUuid(value, `matrix_rule_ids[${index}]`);
    });
  }
  const dedupedIds = Array.from(new Set(matrix_rule_ids));
  const resolved_matrix_rule_id = matrix_rule_id ?? dedupedIds[0];
  if (!resolved_matrix_rule_id) {
    throw new Error('Field matrix_rule_id or matrix_rule_ids must be provided');
  }
  const description = validateStringField(input, 'description', { required: true, max: 8000 })!;
  const issue_attachment = validateInfoRequestAttachmentPayload(input.issue_attachment, 'issue_attachment');
  let issue_attachments: InfoRequestAttachmentPayload[] = [];
  if (input.issue_attachments !== undefined && input.issue_attachments !== null) {
    const raw = input.issue_attachments;
    let candidateValues: unknown[] = [];
    if (Array.isArray(raw)) {
      candidateValues = raw;
    } else if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed.length > 0) {
        try {
          const parsed = JSON.parse(trimmed);
          if (!Array.isArray(parsed)) {
            throw new Error('Field issue_attachments must be an array');
          }
          candidateValues = parsed;
        } catch {
          throw new Error('Field issue_attachments must be an array or JSON array');
        }
      }
    } else {
      throw new Error('Field issue_attachments must be an array');
    }
    issue_attachments = candidateValues
      .map((candidate, index) =>
        validateInfoRequestAttachmentPayload(candidate, `issue_attachments[${index}]`)
      )
      .filter((candidate): candidate is InfoRequestAttachmentPayload => Boolean(candidate));
  }
  if (issue_attachment) issue_attachments.unshift(issue_attachment);
  if (issue_attachments.length > MAX_TICKET_ISSUE_ATTACHMENTS) {
    throw new Error(`Maximum ${MAX_TICKET_ISSUE_ATTACHMENTS} issue attachments are allowed`);
  }
  const media_asset_ids = parseUuidArrayField(input.media_asset_ids, 'media_asset_ids', MAX_TICKET_ISSUE_ATTACHMENTS);
  return {
    venue_id,
    matrix_rule_id: resolved_matrix_rule_id,
    ...(dedupedIds.length > 0 ? { matrix_rule_ids: dedupedIds } : {}),
    description,
    ...(media_asset_ids.length > 0 ? { media_asset_ids } : {}),
    ...(issue_attachments.length > 0 ? { issue_attachments } : {}),
  };
}

function validateVenueResponderAssignmentPayload(input: unknown): VenueResponderAssignmentPayload {
  if (!isRecord(input)) throw new Error('Payload must be an object');
  const venue_id = validateUuid(validateStringField(input, 'venue_id', { required: true, max: 64 })!, 'venue_id');
  const responder_user_id = validateUuid(
    validateStringField(input, 'responder_user_id', { required: true, max: 64 })!,
    'responder_user_id'
  );
  const resolverQueueRaw = validateStringField(input, 'resolver_queue', { required: true, max: 64 })!;
  if (!RESOLVER_QUEUE_VALUES.has(resolverQueueRaw)) {
    throw new Error('Field resolver_queue must be one of: internal_td_queue,external_expert_queue');
  }
  const payload: VenueResponderAssignmentPayload = {
    venue_id,
    responder_user_id,
    resolver_queue: resolverQueueRaw as 'internal_td_queue' | 'external_expert_queue',
  };
  if (input.priority !== undefined) {
    if (typeof input.priority !== 'number' || input.priority < 0 || input.priority > 9999) {
      throw new Error('Field priority must be a number between 0 and 9999');
    }
    payload.priority = Math.floor(input.priority);
  }
  if (input.is_active !== undefined) {
    if (typeof input.is_active !== 'boolean') throw new Error('Field is_active must be a boolean');
    payload.is_active = input.is_active;
  }
  return payload;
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

const TICKET_STATUS_VALUES = new Set(['unassigned', 'assigned', 'planned', 'done']);
const TICKET_URGENCY_VALUES = new Set(['low', 'medium', 'high', 'critical']);
const TICKET_WORKFLOW_ACTION_VALUES = new Set(['materials_ordered', 'complication']);
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PREVENTIVE_TYPE_VALUES = new Set(['maintenance', 'inspection', 'safety', 'cleaning', 'vendor']);
const PREVENTIVE_FREQUENCY_VALUES = new Set(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']);

type FacilitiesTicketUpdatePayload = {
  status?: string;
  assigned_to_user_id?: string | null;
  urgency?: string;
  planned_for_date?: string;
  workflow_action?: 'materials_ordered' | 'complication';
  material_order_confirmation_image_data_url?: string;
  material_order_invoice_image_data_url?: string;
  material_order_details?: string;
  material_order_expected_delivery_date?: string;
  complication_type?: string;
  complication_note?: string | null;
  resolution_note?: string | null;
};

function validateUpdateTicketPayload(input: unknown): FacilitiesTicketUpdatePayload {
  if (!isRecord(input)) throw new Error('Payload must be an object');
  const payload: FacilitiesTicketUpdatePayload = {};
  if (input.status !== undefined) {
    if (typeof input.status !== 'string' || !TICKET_STATUS_VALUES.has(input.status)) {
      throw new Error('Field status must be one of: unassigned,assigned,planned,done');
    }
    payload.status = input.status;
  }
  if (input.assigned_to_user_id !== undefined) {
    if (input.assigned_to_user_id !== null && typeof input.assigned_to_user_id !== 'string') {
      throw new Error('Field assigned_to_user_id must be a UUID string or null');
    }
    if (typeof input.assigned_to_user_id === 'string') {
      payload.assigned_to_user_id = validateUuid(input.assigned_to_user_id.trim(), 'assigned_to_user_id');
    } else {
      payload.assigned_to_user_id = null;
    }
  }
  if (input.urgency !== undefined) {
    if (typeof input.urgency !== 'string' || !TICKET_URGENCY_VALUES.has(input.urgency)) {
      throw new Error('Field urgency must be one of: low,medium,high,critical');
    }
    payload.urgency = input.urgency;
  }
  if (input.planned_for_date !== undefined) {
    if (typeof input.planned_for_date !== 'string' || !DATE_ONLY_REGEX.test(input.planned_for_date)) {
      throw new Error('Field planned_for_date must be a YYYY-MM-DD date string');
    }
    payload.planned_for_date = input.planned_for_date;
  }
  if (input.workflow_action !== undefined) {
    if (typeof input.workflow_action !== 'string' || !TICKET_WORKFLOW_ACTION_VALUES.has(input.workflow_action)) {
      throw new Error('Field workflow_action must be one of: materials_ordered,complication');
    }
    payload.workflow_action = input.workflow_action as 'materials_ordered' | 'complication';
  }
  if (input.material_order_confirmation_image_data_url !== undefined) {
    if (typeof input.material_order_confirmation_image_data_url !== 'string') {
      throw new Error('Field material_order_confirmation_image_data_url must be a string');
    }
    const value = input.material_order_confirmation_image_data_url.trim();
    if (!value) throw new Error('Field material_order_confirmation_image_data_url cannot be empty');
    if (value.length > 30_000_000) {
      throw new Error('Field material_order_confirmation_image_data_url exceeds max length 30000000');
    }
    payload.material_order_confirmation_image_data_url = value;
  }
  if (input.material_order_invoice_image_data_url !== undefined) {
    if (typeof input.material_order_invoice_image_data_url !== 'string') {
      throw new Error('Field material_order_invoice_image_data_url must be a string');
    }
    const value = input.material_order_invoice_image_data_url.trim();
    if (!value) throw new Error('Field material_order_invoice_image_data_url cannot be empty');
    if (value.length > 30_000_000) {
      throw new Error('Field material_order_invoice_image_data_url exceeds max length 30000000');
    }
    payload.material_order_invoice_image_data_url = value;
  }
  if (input.material_order_details !== undefined) {
    if (typeof input.material_order_details !== 'string') {
      throw new Error('Field material_order_details must be a string');
    }
    const value = input.material_order_details.trim();
    if (!value) throw new Error('Field material_order_details cannot be empty');
    if (value.length > 4000) {
      throw new Error('Field material_order_details exceeds max length 4000');
    }
    payload.material_order_details = value;
  }
  if (input.material_order_expected_delivery_date !== undefined) {
    if (typeof input.material_order_expected_delivery_date !== 'string' || !DATE_ONLY_REGEX.test(input.material_order_expected_delivery_date)) {
      throw new Error('Field material_order_expected_delivery_date must be a YYYY-MM-DD date string');
    }
    payload.material_order_expected_delivery_date = input.material_order_expected_delivery_date;
  }
  if (input.complication_type !== undefined) {
    if (typeof input.complication_type !== 'string') {
      throw new Error('Field complication_type must be a string');
    }
    const value = input.complication_type.trim();
    if (!value) throw new Error('Field complication_type cannot be empty');
    if (value.length > 100) throw new Error('Field complication_type exceeds max length 100');
    payload.complication_type = value;
  }
  if (input.complication_note !== undefined) {
    if (input.complication_note !== null && typeof input.complication_note !== 'string') {
      throw new Error('Field complication_note must be a string or null');
    }
    const value = input.complication_note == null ? null : input.complication_note.trim();
    if (value != null && value.length > 1000) {
      throw new Error('Field complication_note exceeds max length 1000');
    }
    payload.complication_note = value;
  }
  if (input.resolution_note !== undefined) {
    if (input.resolution_note !== null && typeof input.resolution_note !== 'string') {
      throw new Error('Field resolution_note must be a string or null');
    }
    payload.resolution_note = input.resolution_note as string | null;
    if (payload.resolution_note != null && payload.resolution_note.length > 2000) {
      throw new Error('Field resolution_note exceeds max length 2000');
    }
  }
  return payload;
}

function validatePreventiveChecklistTemplate(
  input: unknown
): PreventiveChecklistItemPayload[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) {
    throw new Error('Field checklist_template must be an array');
  }
  if (input.length > 100) {
    throw new Error('Field checklist_template exceeds max length 100');
  }
  return input.map((row, idx) => {
    if (!isRecord(row)) throw new Error(`Field checklist_template[${idx}] must be an object`);
    if (typeof row.label !== 'string' || row.label.trim().length === 0) {
      throw new Error(`Field checklist_template[${idx}].label is required`);
    }
    if (row.label.trim().length > 500) {
      throw new Error(`Field checklist_template[${idx}].label exceeds max length 500`);
    }
    if (typeof row.required !== 'boolean') {
      throw new Error(`Field checklist_template[${idx}].required must be a boolean`);
    }
    return {
      label: row.label.trim(),
      required: row.required,
    };
  });
}

function validatePreventiveCreatePayload(input: unknown): PreventiveScheduleCreatePayload {
  if (!isRecord(input)) throw new Error('Payload must be an object');
  const name = validateStringField(input, 'name', { required: true, max: 200 })!;
  const type = validateStringField(input, 'type', { required: true, max: 32 })!;
  if (!PREVENTIVE_TYPE_VALUES.has(type)) {
    throw new Error('Field type must be one of: maintenance,inspection,safety,cleaning,vendor');
  }
  const frequency = validateStringField(input, 'frequency', { required: true, max: 32 })!;
  if (!PREVENTIVE_FREQUENCY_VALUES.has(frequency)) {
    throw new Error('Field frequency must be one of: daily,weekly,monthly,quarterly,yearly');
  }
  const area = validateStringField(input, 'area', { required: false, max: 200 }) ?? 'General';

  let venue_id: string | undefined;
  if (input.venue_id !== undefined && input.venue_id !== null && String(input.venue_id).trim().length > 0) {
    venue_id = validateUuid(String(input.venue_id), 'venue_id');
  }
  const apply_to_all_venues = Boolean(input.apply_to_all_venues);
  if (!apply_to_all_venues && !venue_id) {
    throw new Error('Field venue_id is required unless apply_to_all_venues=true');
  }

  if (typeof input.interval !== 'number' || !Number.isFinite(input.interval)) {
    throw new Error('Field interval must be a number');
  }
  const interval = Math.floor(input.interval);
  if (interval < 1 || interval > 99) {
    throw new Error('Field interval must be between 1 and 99');
  }

  const start_date = validateStringField(input, 'start_date', { required: true, max: 10 })!;
  if (!DATE_ONLY_REGEX.test(start_date)) {
    throw new Error('Field start_date must be a YYYY-MM-DD date string');
  }

  let end_date: string | null | undefined = undefined;
  if (input.end_date !== undefined) {
    if (input.end_date === null || String(input.end_date).trim() === '') {
      end_date = null;
    } else {
      const parsed = String(input.end_date).trim();
      if (!DATE_ONLY_REGEX.test(parsed)) {
        throw new Error('Field end_date must be a YYYY-MM-DD date string or null');
      }
      end_date = parsed;
    }
  }

  if (typeof input.generate_horizon_months !== 'number' || !Number.isFinite(input.generate_horizon_months)) {
    throw new Error('Field generate_horizon_months must be a number');
  }
  const generate_horizon_months = Math.floor(input.generate_horizon_months);
  if (generate_horizon_months < 1 || generate_horizon_months > 60) {
    throw new Error('Field generate_horizon_months must be between 1 and 60');
  }

  const checklist_template = validatePreventiveChecklistTemplate(input.checklist_template);
  return {
    name,
    type: type as PreventiveScheduleType,
    ...(venue_id ? { venue_id } : {}),
    apply_to_all_venues,
    area,
    frequency: frequency as PreventiveFrequency,
    interval,
    start_date,
    ...(end_date !== undefined ? { end_date } : {}),
    generate_horizon_months,
    checklist_template,
  };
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

router.get('/matrix/rules', requirePermission('facilities-matrix.read'), async (req: Request, res: Response) => {
  try {
    const rules = await l4aClient.getFacilitiesMatrixRules({
      category_key: typeof req.query.category_key === 'string' ? req.query.category_key : undefined,
      sub_category_key: typeof req.query.sub_category_key === 'string' ? req.query.sub_category_key : undefined,
      requirement_key: typeof req.query.requirement_key === 'string' ? req.query.requirement_key : undefined,
      is_active: req.query.is_active === undefined ? undefined : String(req.query.is_active).toLowerCase() === 'true',
    });
    res.json(rules);
  } catch (error) {
    handleError(error, res);
  }
});

router.post('/matrix/rules', requirePermission('facilities-matrix.write'), async (req: Request, res: Response) => {
  try {
    const payload = validateMatrixPayload(req.body, false);
    const created = await l4aClient.createFacilitiesMatrixRule(payload, req.user?.userId);
    res.status(201).json(created);
  } catch (error) {
    handleError(error, res);
  }
});

router.patch('/matrix/rules/:matrixRuleId', requirePermission('facilities-matrix.write'), async (req: Request, res: Response) => {
  try {
    const payload = validateMatrixPayload(req.body, true);
    const updated = await l4aClient.updateFacilitiesMatrixRule(req.params.matrixRuleId, payload, req.user?.userId);
    res.json(updated);
  } catch (error) {
    handleError(error, res);
  }
});

router.delete('/matrix/rules/:matrixRuleId', requirePermission('facilities-matrix.write'), async (req: Request, res: Response) => {
  try {
    await l4aClient.deleteFacilitiesMatrixRule(req.params.matrixRuleId, req.user?.userId);
    res.status(204).send();
  } catch (error) {
    handleError(error, res);
  }
});

router.get(
  '/matrix/venue-responder-assignments',
  requirePermission('facilities-matrix.read'),
  async (req: Request, res: Response) => {
    try {
      const venueId = typeof req.query.venue_id === 'string' ? validateUuid(req.query.venue_id, 'venue_id') : undefined;
      const resolverQueue = typeof req.query.resolver_queue === 'string' ? req.query.resolver_queue.trim() : undefined;
      if (resolverQueue && !RESOLVER_QUEUE_VALUES.has(resolverQueue)) {
        res.status(400).json({ error: 'resolver_queue must be internal_td_queue or external_expert_queue' });
        return;
      }
      const isActive = req.query.is_active === undefined ? undefined : String(req.query.is_active).toLowerCase() === 'true';
      const rows = await l4aClient.listVenueResponderAssignments({
        venue_id: venueId,
        resolver_queue: resolverQueue as 'internal_td_queue' | 'external_expert_queue' | undefined,
        is_active: isActive,
      });
      res.json(rows);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/matrix/venue-responder-assignments',
  requirePermission('facilities-matrix.write'),
  async (req: Request, res: Response) => {
    try {
      const payload = validateVenueResponderAssignmentPayload(req.body);
      const created = await l4aClient.upsertVenueResponderAssignment(payload, req.user?.userId);
      res.status(201).json(created);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.delete(
  '/matrix/venue-responder-assignments/:assignmentId',
  requirePermission('facilities-matrix.write'),
  async (req: Request, res: Response) => {
    try {
      const assignmentId = validateUuid(req.params.assignmentId, 'assignmentId');
      await l4aClient.deleteVenueResponderAssignment(assignmentId);
      res.status(204).send();
    } catch (error) {
      handleError(error, res);
    }
  }
);

/**
 * Ticketing selection helper:
 * Return only active venues where current user is assigned as VM/RM/CM/MD/ADM.
 * Access is derived from session user via internal venue-access in L4a.
 */
router.get(
  '/ticketing/matrix-options',
  requireAnyPermission(['facilities-tickets.create', 'facilities-tickets.read', 'facilities-tickets.review']),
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
});

/**
 * Ticketing selection helper:
 * Return only active venues where current user is assigned as VM/RM/CM/MD.
 * Access is derived from session user via internal venue-access in L4a.
 */
router.get(
  '/ticketing/venues',
  requireAnyPermission(['facilities-tickets.create', 'facilities-tickets.read', 'facilities-tickets.review']),
  async (req: Request, res: Response) => {
  try {
    const scopedVenueIds = await getScopedVenueIds(req);
    if (scopedVenueIds.length === 0) {
      res.json({ venues: [], total: 0 });
      return;
    }
    if (!req.user?.userId) {
      res.status(401).json({ error: 'Unauthorized: missing user session' });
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
});

router.get(
  '/preventive/schedules',
  requireAnyPermission(['facilities-tickets.create', 'facilities-tickets.read', 'facilities-tickets.review']),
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
        {
          venue_id,
          status: statusFilter,
          type: typeFilter,
          frequency: frequencyFilter,
        },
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
  requireAnyPermission(['facilities-tickets.create', 'facilities-tickets.read', 'facilities-tickets.review']),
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

router.post(
  '/preventive/schedules',
  requireAnyPermission(['facilities-tickets.create', 'facilities-tickets.review']),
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
      const payload = validatePreventiveCreatePayload(req.body);
      if (payload.venue_id && !scopedVenueIds.includes(payload.venue_id)) {
        res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
        return;
      }
      const created = await l4aClient.createPreventiveSchedule(payload, userId, scopedVenueIds);
      res.status(201).json(created);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/preventive/instances/:instanceId/context',
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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

router.get(
  '/preventive/review-queue',
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.json({ items: [], total: 0 });
        return;
      }
      const result = await l4aClient.listPreventiveReviewQueue(scopedVenueIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/preventive/instances/:instanceId/submit',
  requireAnyPermission(['facilities-tickets.review', 'facilities-tickets.create']),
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

router.post(
  '/preventive/instances/:instanceId/review',
  requireAnyPermission(['facilities-tickets.review']),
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
      const payload = req.body as {
        decision: 'approve' | 'reject';
        review_comment?: string;
        return_to_state?: 'todo' | 'in_progress';
      };
      const result = await l4aClient.reviewPreventiveInstance(instanceId, payload, userId, scopedVenueIds);
      res.json(result);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets',
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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

      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
      const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
      const offsetRaw = typeof req.query.offset === 'string' ? Number(req.query.offset) : undefined;
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, Math.floor(limitRaw!))) : 100;
      const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw!)) : 0;

      const result = await l4aClient.listFacilitiesTickets(
        {
          venue_id,
          status: statusFilter,
          limit,
          offset,
        },
        scopedVenueIds
      );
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
    'facilities-insights.read',
    'facilities-tickets.read',
    'facilities-tickets.review',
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
    'facilities-insights.read',
    'facilities-tickets.read',
    'facilities-tickets.review',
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
  requirePermission('facilities-tickets.create'),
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

    const payload = validateCreateTicketPayload(req.body);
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
    const issue_attachments =
      multipartIssueAttachments.length > 0
        ? multipartIssueAttachments
        : (payload.issue_attachments ?? []);
    if (!scopedVenueIds.includes(payload.venue_id)) {
      res.status(403).json({ error: 'Forbidden: venue is outside your scoped venue access' });
      return;
    }

    const created = await l4aClient.createFacilitiesTicket(
      {
        ...payload,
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
  requirePermission('facilities-tickets.review'),
  ticketWorkflowUpload.fields([
    { name: 'material_order_confirmation_file', maxCount: 1 },
    { name: 'material_order_invoice_file', maxCount: 1 },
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
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const payload = validateUpdateTicketPayload(req.body);
      const uploadedFiles = req.files as Record<string, Express.Multer.File[]> | undefined;
      const confirmationFile = uploadedFiles?.material_order_confirmation_file?.[0];
      if (confirmationFile) {
        const mimeType = confirmationFile.mimetype || 'application/octet-stream';
        payload.material_order_confirmation_image_data_url = `data:${mimeType};base64,${confirmationFile.buffer.toString('base64')}`;
      }
      const invoiceFile = uploadedFiles?.material_order_invoice_file?.[0];
      if (invoiceFile) {
        const mimeType = invoiceFile.mimetype || 'application/octet-stream';
        payload.material_order_invoice_image_data_url = `data:${mimeType};base64,${invoiceFile.buffer.toString('base64')}`;
      }
      const updated = await l4aClient.updateFacilitiesTicket(ticketId, payload, userId, scopedVenueIds);
      res.json(sanitizeTicketForClient(updated));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.get(
  '/tickets/:ticketId/timeline',
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
  async (req: Request, res: Response) => {
    try {
      const scopedVenueIds = await getScopedVenueIds(req);
      if (scopedVenueIds.length === 0) {
        res.status(403).json({ error: 'Forbidden: no scoped venues assigned to your user' });
        return;
      }
      const ticketId = validateUuid(req.params.ticketId, 'ticketId');
      const messages = await l4aClient.listFacilitiesTicketMessages(ticketId, scopedVenueIds);
      res.json(messages);
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets/:ticketId/messages',
  requireAnyPermission(['facilities-tickets.review', 'facilities-tickets.communicate']),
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
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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
  requireAnyPermission(['facilities-tickets.review', 'facilities-tickets.request-info']),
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
      const body = req.body as unknown;
      if (!isRecord(body) || typeof body.question !== 'string' || body.question.trim().length === 0) {
        res.status(400).json({ error: 'question is required' });
        return;
      }
      const uploadedFile = req.file;
      const target_user_id =
        body.target_user_id == null ? undefined : validateUuid(String(body.target_user_id), 'target_user_id');
      const media_asset_ids = parseUuidArrayField(body.media_asset_ids, 'media_asset_ids', 20);
      const attachment =
        uploadedFile != null
          ? {
              file_name: uploadedFile.originalname || 'attachment',
              ...(uploadedFile.mimetype ? { content_type: uploadedFile.mimetype } : {}),
              file_data_base64: uploadedFile.buffer.toString('base64'),
            }
          : validateInfoRequestAttachmentPayload(body.attachment, 'attachment');
      const created = await l4aClient.createFacilitiesTicketInfoRequest(
        ticketId,
        {
          question: body.question.trim(),
          ...(target_user_id ? { target_user_id } : {}),
          ...(media_asset_ids.length > 0 ? { media_asset_ids } : {}),
          ...(attachment ? { attachment } : {}),
        },
        userId,
        scopedVenueIds
      );
      res.status(201).json(sanitizeInfoRequestForClient(created));
    } catch (error) {
      handleError(error, res);
    }
  }
);

router.post(
  '/tickets/:ticketId/info-requests/:infoRequestId/answer',
  requireAnyPermission(['facilities-tickets.review', 'facilities-tickets.request-info']),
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
  requireAnyPermission(['facilities-tickets.read', 'facilities-tickets.review']),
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
  requirePermission('facilities-tickets.review'),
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
  requirePermission('facilities-tickets.review'),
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
  requirePermission('facilities-tickets.create'),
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
  requireAnyPermission(['facilities-tickets.create', 'facilities-tickets.read', 'facilities-tickets.review']),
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
  requirePermission('facilities-tickets.create'),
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
  requirePermission('facilities-tickets.create'),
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
  requirePermission('facilities-tickets.create'),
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
    console.error('Unhandled facilities route error:', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error.message,
    });
    return;
  }
  res.status(500).json({ error: 'Unknown error' });
}

export default router;
