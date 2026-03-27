/**
 * L4a App Services client
 * Handles communication with L4a App Services (business logic, dashboards, etc.)
 */

import { BaseClient } from './base-client';
import { env } from '../config';
import { GatewayError } from '../types/errors';
import fetch, { Response as FetchResponse } from 'node-fetch';
import FormData from 'form-data';
import { generateInternalToken, getInternalTokenHeader } from '../utils/s2s-token';
import type {
  L4aDashboard,
  L4aCreateDashboardRequest,
  AccessProfile,
  IdentitySyncRequest,
  IdentitySyncResponse,
  IdentityEffectiveRequest,
  IdentityEffectiveResponse,
  PlanningDeploymentOffice,
  WorkforcePlanningRecord,
  WorkedHoursBreakdown,
} from '../types/l4-types';

export class L4aClient extends BaseClient {
  constructor() {
    super({
      baseUrl: env.l4aAppServicesUrl,
      timeout: 15000, // 15 seconds for app services
      defaultRetries: 2,
      serviceName: 'L4a App Services',
    });
  }

  private buildL4aUrl(endpoint: string): string {
    const base = env.l4aAppServicesUrl.replace(/\/$/, '');
    return `${base}${endpoint}`;
  }

  private async streamFromL4a(
    endpoint: string,
    headers: Record<string, string>,
  ): Promise<FetchResponse> {
    return fetch(this.buildL4aUrl(endpoint), {
      method: 'GET',
      headers: {
        [getInternalTokenHeader()]: generateInternalToken(),
        ...headers,
      },
    });
  }

  /**
   * Get all dashboards for a user
   */
  async getDashboards(userId: string, limit?: number, offset?: number): Promise<L4aDashboard[]> {
    const params = new URLSearchParams();
    params.append('user_id', userId);
    if (limit !== undefined) params.append('limit', limit.toString());
    if (offset !== undefined) params.append('offset', offset.toString());

    return this.get<L4aDashboard[]>(`/dashboards?${params.toString()}`);
  }

  /**
   * Get a single dashboard by ID
   */
  async getDashboard(dashboardId: string): Promise<L4aDashboard> {
    return this.get<L4aDashboard>(`/dashboards/${dashboardId}`);
  }

  /**
   * Create a new dashboard
   */
  async createDashboard(data: L4aCreateDashboardRequest): Promise<L4aDashboard> {
    return this.post<L4aDashboard>('/dashboards', data);
  }

  /**
   * Update a dashboard
   */
  async updateDashboard(dashboardId: string, data: Partial<L4aCreateDashboardRequest>): Promise<L4aDashboard> {
    return this.put<L4aDashboard>(`/dashboards/${dashboardId}`, data);
  }

  /**
   * Delete a dashboard
   */
  async deleteDashboard(dashboardId: string): Promise<void> {
    return this.delete<void>(`/dashboards/${dashboardId}`);
  }

  /**
   * Get user profile/settings
   */
  async getUserProfile(userId: string): Promise<unknown> {
    return this.get(`/users/${userId}/profile`);
  }

  /**
   * Update user profile/settings
   */
  async updateUserProfile(userId: string, data: Record<string, unknown>): Promise<unknown> {
    return this.put(`/users/${userId}/profile`, data);
  }

  /**
   * Sync identity with L4a
   * Performs full identity sync: user upsert, group sync, role/permission resolution
   * 
   * @param request Identity sync request with Entra data and request context
   * @returns AccessProfile with user, roles, permissions, and scope
   */
  async syncIdentity(request: IdentitySyncRequest): Promise<AccessProfile> {
    // Identity sync can be slow (database operations, group lookups, role resolution)
    // Use a longer timeout: 30 seconds
    const response = await this.post<IdentitySyncResponse>(
      '/internal/identity/sync',
      request,
      { timeout: 30000 } // 30 seconds for identity sync
    );
    return response.access_profile;
  }

  /**
   * Get effective identity without full sync
   * Useful for refreshing roles/permissions mid-session
   * 
   * @param request Identity effective request (user_id or entra_oid required)
   * @returns AccessProfile with current roles, permissions, and scope
   */
  async getEffectiveIdentity(request: IdentityEffectiveRequest): Promise<AccessProfile> {
    const params = new URLSearchParams();
    if (request.user_id) params.append('user_id', request.user_id);
    if (request.entra_oid) params.append('entra_oid', request.entra_oid);
    if (request.correlation_id) params.append('correlation_id', request.correlation_id);
    if (request.ip) params.append('ip', request.ip);
    if (request.user_agent) params.append('user_agent', request.user_agent);

    const response = await this.get<IdentityEffectiveResponse>(
      `/internal/identity/effective?${params.toString()}`
    );
    return response.access_profile;
  }

  // Role Management
  async getRoles(filters?: { department_id?: number; is_active?: boolean; search?: string; limit?: number; offset?: number }): Promise<{ roles: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.department_id) params.append('department_id', filters.department_id.toString());
    if (filters?.is_active !== undefined) params.append('is_active', filters.is_active.toString());
    if (filters?.search) params.append('search', filters.search);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/roles?${params.toString()}`);
  }

  async getRole(roleId: number): Promise<unknown> {
    return this.get(`/roles/${roleId}`);
  }

  async createRole(data: unknown): Promise<unknown> {
    return this.post('/roles', data);
  }

  async updateRole(roleId: number, data: unknown): Promise<unknown> {
    return this.put(`/roles/${roleId}`, data);
  }

  async deleteRole(roleId: number): Promise<void> {
    return this.delete(`/roles/${roleId}`);
  }

  async assignPermissionsToRole(roleId: number, permissionIds: number[]): Promise<unknown> {
    return this.post(`/roles/${roleId}/permissions`, { permission_ids: permissionIds });
  }

  // User Management
  async getUsers(filters?: { is_active?: boolean; search?: string; department_id?: number; department_key?: string; limit?: number; offset?: number }): Promise<{ users: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.is_active !== undefined) params.append('is_active', filters.is_active.toString());
    if (filters?.search) params.append('search', filters.search);
    if (filters?.department_id) params.append('department_id', filters.department_id.toString());
    if (filters?.department_key) params.append('department_key', filters.department_key);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/users?${params.toString()}`);
  }

  async getUser(userId: string): Promise<unknown> {
    return this.get(`/users/${userId}`);
  }

  async updateUser(userId: string, data: unknown): Promise<unknown> {
    return this.put(`/users/${userId}`, data);
  }

  async assignRoleToUser(userId: string, roleId: number, scope?: unknown): Promise<unknown> {
    return this.post(`/users/${userId}/roles`, { role_id: roleId, scope });
  }

  async removeRoleFromUser(userId: string, roleId: number): Promise<unknown> {
    return this.delete(`/users/${userId}/roles/${roleId}`);
  }

  // Kanban
  async getKanbanBoardBySlug(slug: string): Promise<unknown> {
    return this.get(`/kanban/boards/by-slug/${encodeURIComponent(slug)}`);
  }

  async getKanbanStreams(boardId: string): Promise<unknown[]> {
    return this.get<unknown[]>(`/kanban/boards/${boardId}/streams`);
  }

  async createKanbanStream(boardId: string, data: { stream_key: string; label: string }): Promise<unknown> {
    return this.post(`/kanban/boards/${boardId}/streams`, data);
  }

  async deleteKanbanStream(boardId: string, streamId: number): Promise<void> {
    return this.delete(`/kanban/boards/${boardId}/streams/${streamId}`);
  }

  async getKanbanTasks(boardId: string): Promise<unknown[]> {
    return this.get<unknown[]>(`/kanban/boards/${boardId}/tasks`);
  }

  async createKanbanTask(boardId: string, data: unknown): Promise<unknown> {
    return this.post(`/kanban/boards/${boardId}/tasks`, data);
  }

  async updateKanbanTask(taskId: string, data: unknown): Promise<unknown> {
    return this.patch(`/kanban/tasks/${taskId}`, data);
  }

  async deleteKanbanTask(
    taskId: string,
    options?: { futureOnly?: boolean; currentOnly?: boolean }
  ): Promise<void> {
    const params = new URLSearchParams();
    if (options?.futureOnly) params.append('future_only', 'true');
    if (options?.currentOnly) params.append('current_only', 'true');
    const q = params.toString() ? `?${params.toString()}` : '';
    return this.delete(`/kanban/tasks/${taskId}${q}`);
  }

  async generateKanbanRecurrenceInstances(
    boardId: string,
    taskId: string,
    monthsAhead: number = 24
  ): Promise<unknown[]> {
    return this.post<unknown[]>(
      `/kanban/boards/${boardId}/tasks/${taskId}/generate-recurrence-instances?months_ahead=${monthsAhead}`
    );
  }

  // Facilities Matrix
  async getFacilitiesMatrixRules(filters?: {
    category_key?: string;
    sub_category_key?: string;
    requirement_key?: string;
    is_active?: boolean;
  }): Promise<unknown[]> {
    const params = new URLSearchParams();
    if (filters?.category_key) params.append('category_key', filters.category_key);
    if (filters?.sub_category_key) params.append('sub_category_key', filters.sub_category_key);
    if (filters?.requirement_key) params.append('requirement_key', filters.requirement_key);
    if (filters?.is_active !== undefined) params.append('is_active', filters.is_active.toString());
    const q = params.toString() ? `?${params.toString()}` : '';
    return this.get<unknown[]>(`/facilities/matrix/rules${q}`);
  }

  async createFacilitiesMatrixRule(data: unknown, userId?: string): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (userId) headers['X-User-Id'] = userId;
    return this.post('/facilities/matrix/rules', data, { headers });
  }

  async updateFacilitiesMatrixRule(matrixRuleId: string, data: unknown, userId?: string): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (userId) headers['X-User-Id'] = userId;
    return this.patch(`/facilities/matrix/rules/${matrixRuleId}`, data, { headers });
  }

  async deleteFacilitiesMatrixRule(matrixRuleId: string, userId?: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (userId) headers['X-User-Id'] = userId;
    return this.delete(`/facilities/matrix/rules/${matrixRuleId}`, { headers });
  }

  async listVenueResponderAssignments(filters?: {
    venue_id?: string;
    resolver_queue?: 'internal_td_queue' | 'external_expert_queue';
    is_active?: boolean;
  }): Promise<unknown[]> {
    const params = new URLSearchParams();
    if (filters?.venue_id) params.append('venue_id', filters.venue_id);
    if (filters?.resolver_queue) params.append('resolver_queue', filters.resolver_queue);
    if (filters?.is_active !== undefined) params.append('is_active', String(filters.is_active));
    const q = params.toString() ? `?${params.toString()}` : '';
    return this.get<unknown[]>(`/facilities/matrix/venue-responder-assignments${q}`);
  }

  async upsertVenueResponderAssignment(
    data: {
      venue_id: string;
      responder_user_id: string;
      resolver_queue: 'internal_td_queue' | 'external_expert_queue';
      priority?: number;
      is_active?: boolean;
    },
    userId?: string,
  ): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (userId) headers['X-User-Id'] = userId;
    return this.post('/facilities/matrix/venue-responder-assignments', data, { headers });
  }

  async deleteVenueResponderAssignment(assignmentId: string): Promise<void> {
    return this.delete(`/facilities/matrix/venue-responder-assignments/${assignmentId}`);
  }

  async listFacilitiesTickets(
    filters: {
      venue_id?: string;
      status?: string;
      limit?: number;
      offset?: number;
    },
    scopedVenueIds: string[],
  ): Promise<{ tickets: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters.venue_id) params.append("venue_id", filters.venue_id);
    if (filters.status) params.append("status", filters.status);
    if (filters.limit != null) params.append("limit", String(filters.limit));
    if (filters.offset != null) params.append("offset", String(filters.offset));
    const q = params.toString() ? `?${params.toString()}` : "";
    const headers: Record<string, string> = {
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.get<{ tickets: unknown[]; total: number }>(`/facilities/tickets${q}`, { headers });
  }

  async getFacilitiesOverviewAnalytics(
    filters: {
      start_date: string;
      end_date: string;
      as_of_date?: string;
      venue_id?: string;
      region?: string;
      top_n?: number;
    },
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const params = new URLSearchParams();
    params.append('start_date', filters.start_date);
    params.append('end_date', filters.end_date);
    if (filters.as_of_date) params.append('as_of_date', filters.as_of_date);
    if (filters.venue_id) params.append('venue_id', filters.venue_id);
    if (filters.region) params.append('region', filters.region);
    if (filters.top_n != null) params.append('top_n', String(filters.top_n));
    const q = params.toString() ? `?${params.toString()}` : '';
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.get<unknown>(`/facilities/analytics/overview${q}`, { headers });
  }

  async getFacilitiesSlaPerformanceAnalytics(
    filters: {
      start_date: string;
      end_date: string;
      as_of_date?: string;
      venue_id?: string;
      region?: string;
    },
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const params = new URLSearchParams();
    params.append('start_date', filters.start_date);
    params.append('end_date', filters.end_date);
    if (filters.as_of_date) params.append('as_of_date', filters.as_of_date);
    if (filters.venue_id) params.append('venue_id', filters.venue_id);
    if (filters.region) params.append('region', filters.region);
    const q = params.toString() ? `?${params.toString()}` : '';
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.get<unknown>(`/facilities/analytics/sla-performance${q}`, { headers });
  }

  async listPreventiveSchedules(
    filters: {
      venue_id?: string;
      status?: string;
      type?: string;
      frequency?: string;
    },
    scopedVenueIds: string[],
  ): Promise<{ schedules: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters.venue_id) params.append("venue_id", filters.venue_id);
    if (filters.status) params.append("status", filters.status);
    if (filters.type) params.append("type", filters.type);
    if (filters.frequency) params.append("frequency", filters.frequency);
    const q = params.toString() ? `?${params.toString()}` : "";
    const headers: Record<string, string> = {
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.get<{ schedules: unknown[]; total: number }>(`/facilities/preventive/schedules${q}`, { headers });
  }

  async listPreventiveInstances(
    filters: {
      schedule_id?: string;
    },
    scopedVenueIds: string[],
  ): Promise<{ instances: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters.schedule_id) params.append("schedule_id", filters.schedule_id);
    const q = params.toString() ? `?${params.toString()}` : "";
    const headers: Record<string, string> = {
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.get<{ instances: unknown[]; total: number }>(`/facilities/preventive/instances${q}`, { headers });
  }

  async createPreventiveSchedule(
    data: {
      name: string;
      type: "maintenance" | "inspection" | "safety" | "cleaning" | "vendor";
      venue_id?: string;
      apply_to_all_venues?: boolean;
      area: string;
      frequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
      interval: number;
      start_date: string;
      end_date?: string | null;
      generate_horizon_months: number;
      checklist_template: Array<{ label: string; required: boolean }>;
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown[]> {
    const headers: Record<string, string> = {
      "X-User-Id": userId,
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.post<unknown[]>("/facilities/preventive/schedules", data, { headers });
  }

  async getPreventiveInstanceContext(
    instanceId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.get(`/facilities/preventive/instances/${instanceId}/context`, { headers });
  }

  async listPreventiveReviewQueue(scopedVenueIds: string[]): Promise<{ items: unknown[]; total: number }> {
    const headers: Record<string, string> = {
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.get<{ items: unknown[]; total: number }>("/facilities/preventive/review-queue", { headers });
  }

  async submitPreventiveInstance(
    instanceId: string,
    data: {
      checklist_items: Array<{
        checklist_item_id?: string;
        label: string;
        required: boolean;
        checked: boolean;
        note?: string | null;
        sort_order?: number;
      }>;
      comment?: string | null;
      attachments?: Array<{
        file_name: string;
        content_type?: string;
        file_data_url: string;
      }>;
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      "X-User-Id": userId,
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.post(`/facilities/preventive/instances/${instanceId}/submit`, data, { headers });
  }

  async reviewPreventiveInstance(
    instanceId: string,
    data: {
      decision: "approve" | "reject";
      review_comment?: string | null;
      return_to_state?: "todo" | "in_progress";
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      "X-User-Id": userId,
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.post(`/facilities/preventive/instances/${instanceId}/review`, data, { headers });
  }

  async createFacilitiesTicket(
    data: {
      venue_id: string;
      matrix_rule_id: string;
      matrix_rule_ids?: string[];
      description: string;
      media_asset_ids?: string[];
      issue_attachments?: Array<{
        file_name: string;
        content_type?: string;
        file_data_base64: string;
      }>;
      // Backward compatibility (single attachment)
      issue_attachment?: {
        file_name: string;
        content_type?: string;
        file_data_base64: string;
      };
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      "X-User-Id": userId,
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.post("/facilities/tickets", data, { headers });
  }

  async updateFacilitiesTicket(
    ticketId: string,
    data: {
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
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      "X-User-Id": userId,
      "X-Allowed-Venue-Ids": scopedVenueIds.join(","),
    };
    return this.patch(`/facilities/tickets/${ticketId}`, data, { headers });
  }

  async getFacilitiesTicketTimeline(
    ticketId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.get(`/facilities/tickets/${ticketId}/timeline`, { headers });
  }

  async listFacilitiesTicketMessages(
    ticketId: string,
    scopedVenueIds: string[],
  ): Promise<unknown[]> {
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.get<unknown[]>(`/facilities/tickets/${ticketId}/messages`, { headers });
  }

  async createFacilitiesTicketMessage(
    ticketId: string,
    data: { body: string; visibility?: 'public' | 'internal' },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post(`/facilities/tickets/${ticketId}/messages`, data, { headers });
  }

  async listFacilitiesTicketInfoRequests(
    ticketId: string,
    scopedVenueIds: string[],
  ): Promise<unknown[]> {
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.get<unknown[]>(`/facilities/tickets/${ticketId}/info-requests`, { headers });
  }

  async getFacilitiesIssueAttachmentContentStream(
    ticketId: string,
    attachmentId: string,
    scopedVenueIds: string[],
    rangeHeader?: string,
  ): Promise<FetchResponse> {
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    if (rangeHeader) headers.Range = rangeHeader;
    return this.streamFromL4a(
      `/facilities/tickets/${ticketId}/issue-attachments/${attachmentId}/content`,
      headers
    );
  }

  async getFacilitiesInfoRequestAttachmentContentStream(
    ticketId: string,
    attachmentId: string,
    scopedVenueIds: string[],
    rangeHeader?: string,
  ): Promise<FetchResponse> {
    const headers: Record<string, string> = {
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    if (rangeHeader) headers.Range = rangeHeader;
    return this.streamFromL4a(
      `/facilities/tickets/${ticketId}/info-request-attachments/${attachmentId}/content`,
      headers
    );
  }

  async createFacilitiesTicketInfoRequest(
    ticketId: string,
    data: {
      question: string;
      target_user_id?: string;
      media_asset_ids?: string[];
      attachment?: {
        file_name: string;
        content_type?: string;
        file_data_base64: string;
      };
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post(`/facilities/tickets/${ticketId}/info-requests`, data, { headers });
  }

  async answerFacilitiesTicketInfoRequest(
    ticketId: string,
    infoRequestId: string,
    data: {
      answer: string;
      close?: boolean;
      media_asset_ids?: string[];
      attachment?: {
        file_name: string;
        content_type?: string;
        file_data_base64: string;
      };
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post(
      `/facilities/tickets/${ticketId}/info-requests/${infoRequestId}/answer`,
      data,
      { headers }
    );
  }

  // Permissions
  async getPermissions(filters?: { resource?: string; action?: string; search?: string; limit?: number; offset?: number }): Promise<{ permissions: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.resource) params.append('resource', filters.resource);
    if (filters?.action) params.append('action', filters.action);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/permissions?${params.toString()}`);
  }

  // Departments
  async getDepartments(): Promise<{ departments: unknown[]; total: number }> {
    return this.get('/departments');
  }

  // Role Assignment Rules
  async getRoleAssignmentRules(filters?: { role_id?: number; is_active?: boolean; limit?: number; offset?: number }): Promise<{ rules: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.role_id) params.append('role_id', filters.role_id.toString());
    if (filters?.is_active !== undefined) params.append('is_active', filters.is_active.toString());
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/role-assignment-rules?${params.toString()}`);
  }

  async getRoleAssignmentRule(ruleId: number): Promise<unknown> {
    return this.get(`/role-assignment-rules/${ruleId}`);
  }

  async createRoleAssignmentRule(data: unknown): Promise<unknown> {
    return this.post('/role-assignment-rules', data);
  }

  async updateRoleAssignmentRule(ruleId: number, data: unknown): Promise<unknown> {
    return this.put(`/role-assignment-rules/${ruleId}`, data);
  }

  async deleteRoleAssignmentRule(ruleId: number): Promise<void> {
    return this.delete(`/role-assignment-rules/${ruleId}`);
  }

  // Job Control - Job Definitions
  async getJobDefinitions(filters?: { search?: string; is_enabled?: boolean; limit?: number; offset?: number }): Promise<{ jobs: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.search) params.append('search', filters.search);
    if (filters?.is_enabled !== undefined) params.append('is_enabled', filters.is_enabled.toString());
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/job-control/jobs?${params.toString()}`);
  }

  async getJobDefinition(jobDefinitionId: string): Promise<unknown> {
    return this.get(`/job-control/jobs/${jobDefinitionId}`);
  }

  async createJobDefinition(data: unknown): Promise<unknown> {
    return this.post('/job-control/jobs', data);
  }

  async updateJobDefinition(jobDefinitionId: string, data: unknown): Promise<unknown> {
    return this.put(`/job-control/jobs/${jobDefinitionId}`, data);
  }

  async deleteJobDefinition(jobDefinitionId: string): Promise<void> {
    return this.delete(`/job-control/jobs/${jobDefinitionId}`);
  }

  async triggerJobRun(jobDefinitionId: string, data: unknown, userId?: string): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (userId) {
      headers['X-User-Id'] = userId;
    }
    return this.post(`/job-control/jobs/${jobDefinitionId}/run`, data, { headers });
  }

  // Job Control - Schedules
  async getJobSchedules(filters?: { job_definition_id?: string; is_enabled?: boolean; limit?: number; offset?: number }): Promise<{ schedules: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.job_definition_id) params.append('job_definition_id', filters.job_definition_id);
    if (filters?.is_enabled !== undefined) params.append('is_enabled', filters.is_enabled.toString());
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/job-control/schedules?${params.toString()}`);
  }

  async getJobSchedule(jobScheduleId: string): Promise<unknown> {
    return this.get(`/job-control/schedules/${jobScheduleId}`);
  }

  async createJobSchedule(data: unknown): Promise<unknown> {
    return this.post('/job-control/schedules', data);
  }

  async updateJobSchedule(jobScheduleId: string, data: unknown): Promise<unknown> {
    return this.put(`/job-control/schedules/${jobScheduleId}`, data);
  }

  async deleteJobSchedule(jobScheduleId: string): Promise<void> {
    return this.delete(`/job-control/schedules/${jobScheduleId}`);
  }

  async triggerJobSchedule(jobScheduleId: string, userId?: string): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (userId) {
      headers['X-User-Id'] = userId;
    }
    return this.post(`/job-control/schedules/${jobScheduleId}/trigger`, {}, { headers });
  }

  // Job Control - Runs
  async getJobRuns(filters?: { status?: string; job_definition_id?: string; triggered_by?: string; time_window?: string; search?: string; limit?: number; offset?: number }): Promise<{ runs: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.job_definition_id) params.append('job_definition_id', filters.job_definition_id);
    if (filters?.triggered_by) params.append('triggered_by', filters.triggered_by);
    if (filters?.time_window) params.append('time_window', filters.time_window);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/job-control/runs?${params.toString()}`);
  }

  async getJobRun(jobRunId: string): Promise<unknown> {
    return this.get(`/job-control/runs/${jobRunId}`);
  }

  async retryJobRun(jobRunId: string): Promise<unknown> {
    return this.post(`/job-control/runs/${jobRunId}/retry`, {});
  }

  async cancelJobRun(jobRunId: string): Promise<unknown> {
    return this.post(`/job-control/runs/${jobRunId}/cancel`, {});
  }

  async syncDeadLetteredRuns(queueName: string = 'jobs-default'): Promise<unknown> {
    return this.post(`/job-control/runs/sync-dead-lettered?queue_name=${queueName}`, {});
  }

  // Job Control - Capacity
  async getJobCapacity(): Promise<unknown> {
    return this.get('/job-control/capacity');
  }

  async updateJobCapacity(data: unknown): Promise<unknown> {
    return this.put('/job-control/capacity', data);
  }

  // Venue Management - Venues
  async getVenues(filters?: { search?: string; is_active?: boolean; country_code?: string; region?: string; limit?: number; offset?: number }): Promise<{ venues: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.search) params.append('search', filters.search);
    if (filters?.is_active !== undefined) params.append('is_active', filters.is_active.toString());
    if (filters?.country_code) params.append('country_code', filters.country_code);
    if (filters?.region) params.append('region', filters.region);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/venues?${params.toString()}`);
  }

  async getVenue(venueId: string): Promise<unknown> {
    return this.get(`/venues/${venueId}`);
  }

  async createVenue(data: unknown): Promise<unknown> {
    return this.post('/venues', data);
  }

  async updateVenue(venueId: string, data: unknown): Promise<unknown> {
    return this.put(`/venues/${venueId}`, data);
  }

  async deleteVenue(venueId: string): Promise<void> {
    return this.delete(`/venues/${venueId}`);
  }

  // Venue Management - Mappings
  async getVenueMappings(venueId: string): Promise<{ mappings: unknown[]; total: number }> {
    return this.get(`/venues/${venueId}/mappings`);
  }

  async createVenueMapping(venueId: string, data: unknown): Promise<unknown> {
    return this.post(`/venues/${venueId}/mappings`, data);
  }

  async updateVenueMapping(venueId: string, mappingId: string, data: unknown): Promise<unknown> {
    return this.put(`/venues/${venueId}/mappings/${mappingId}`, data);
  }

  async deleteVenueMapping(venueId: string, mappingId: string): Promise<void> {
    return this.delete(`/venues/${venueId}/mappings/${mappingId}`);
  }

  // Venue Management - Managers
  async getVenueManagers(venueId: string, managerType?: string): Promise<{ managers: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (managerType) params.append('manager_type', managerType);
    return this.get(`/venues/${venueId}/managers?${params.toString()}`);
  }

  async assignVenueManagers(venueId: string, data: unknown): Promise<{ managers: unknown[]; total: number }> {
    return this.post(`/venues/${venueId}/managers`, data);
  }

  async removeVenueManager(venueId: string, userId: string, managerType: string): Promise<void> {
    return this.delete(`/venues/${venueId}/managers/${userId}/${managerType}`);
  }

  // Venue Management: workforce offices list (for mapping dropdown)
  async getVenueWorkforceOffices(filters?: { source_system?: string; search?: string; limit?: number; offset?: number }): Promise<{ offices: unknown[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.source_system) params.append('source_system', filters.source_system);
    if (filters?.search) params.append('search', filters.search);
    if (filters?.limit) params.append('limit', filters.limit.toString());
    if (filters?.offset) params.append('offset', filters.offset.toString());
    return this.get(`/venues/workforce/offices?${params.toString()}`);
  }

  // Workforce: dashboard/stats is async (202 + poll). Other workforce POSTs are sync and can be slow.
  private static readonly WORKFORCE_INITIAL_TIMEOUT_MS = 15_000;
  private static readonly WORKFORCE_POST_TIMEOUT_MS = 65_000; // sync workforce POSTs (employees, departments, etc.)
  private static readonly DASHBOARD_POLL_INTERVAL_MS = 2_000;
  private static readonly DASHBOARD_POLL_MAX_WAIT_MS = 120_000; // 2 min max wait for worker to complete
  // Session store calls can be slower in ACA due to network jitter/cold path.
  // Use a higher timeout than local dev defaults to avoid aborting valid exchanges.
  private static readonly SESSION_TIMEOUT_MS = 15_000;
  private static readonly SESSION_LIST_TIMEOUT_MS = 20_000;
  /** Guardrail for reconcile-spendcloud only; if p99 > 10s post-fix, investigate. */
  private static readonly RECONCILE_TIMEOUT_MS = 45_000;

  /**
   * Poll for dashboard stats result. Returns stats on 200, throws on 4xx/5xx.
   * Caller should treat 202 as "still computing" and retry.
   */
  async getWorkforceDashboardStatsResult(jobRunId: string): Promise<{ status: number; body: unknown }> {
    const body = await this.get<unknown>(
      `/workforce/dashboard/stats/result/${encodeURIComponent(jobRunId)}`,
      { timeout: 10_000 }
    );
    return { status: 200, body };
  }

  /**
   * Request dashboard stats (async). L4a returns 202 with job_run_id; we poll until result is ready.
   */
  async getWorkforceDashboardStats(params: {
    start_date: string;
    end_date: string;
    office_id?: string;
    venue_ids?: string[];
    country_codes?: string[];
  }): Promise<unknown> {
    let raw: unknown;
    const usePost = params.venue_ids && params.venue_ids.length > 0;
    if (usePost) {
      raw = await this.post(
        '/workforce/dashboard/stats',
        {
          start_date: params.start_date,
          end_date: params.end_date,
          office_id: params.office_id,
          venue_ids: params.venue_ids,
          country_codes: params.country_codes,
        },
        { timeout: L4aClient.WORKFORCE_INITIAL_TIMEOUT_MS }
      );
    } else {
      const queryParams = new URLSearchParams();
      queryParams.append('start_date', params.start_date);
      queryParams.append('end_date', params.end_date);
      if (params.office_id) queryParams.append('office_id', params.office_id);
      if (params.country_codes) {
        params.country_codes.forEach(code => queryParams.append('country_codes', code));
      }
      raw = await this.get(`/workforce/dashboard/stats?${queryParams.toString()}`, {
        timeout: L4aClient.WORKFORCE_INITIAL_TIMEOUT_MS,
      });
    }

    const accepted = raw as { job_run_id?: string; status?: string };
    if (accepted?.job_run_id && (accepted.status === 'computing' || accepted.status === 'queued' || accepted.status === 'running')) {
      return this.pollDashboardStatsResult(accepted.job_run_id);
    }
    return raw;
  }

  private async pollDashboardStatsResult(jobRunId: string): Promise<unknown> {
    const start = Date.now();
    while (Date.now() - start < L4aClient.DASHBOARD_POLL_MAX_WAIT_MS) {
      const { body } = await this.getWorkforceDashboardStatsResult(jobRunId);
      const result = body as { job_run_id?: string; status?: string; total_employees?: number };
      if (result.total_employees !== undefined || (result.status !== 'computing' && result.status !== 'queued' && result.status !== 'running')) {
        return body;
      }
      await new Promise((r) => setTimeout(r, L4aClient.DASHBOARD_POLL_INTERVAL_MS));
    }
    throw new Error('Dashboard stats timed out waiting for result');
  }

  async getWorkforceEmployees(params: {
    start_date?: string;
    end_date?: string;
    active_as_of_date?: string;
    limit?: number;
    offset?: number;
    office_id?: string;
    active_only?: boolean;
    venue_ids?: string[];
    country_codes?: string[];
  }): Promise<{ employees: unknown[]; total: number }> {
    const usePost = params.venue_ids && params.venue_ids.length > 0;
    if (usePost) {
      return this.post(
        '/workforce/employees',
        {
          start_date: params.start_date,
          end_date: params.end_date,
          active_as_of_date: params.active_as_of_date,
          active_only: params.active_only,
          limit: params.limit ?? 10,
          offset: params.offset ?? 0,
          office_id: params.office_id,
          venue_ids: params.venue_ids,
          country_codes: params.country_codes,
        },
        { timeout: L4aClient.WORKFORCE_POST_TIMEOUT_MS }
      );
    }
    const queryParams = new URLSearchParams();
    if (params.start_date) queryParams.append('start_date', params.start_date);
    if (params.end_date) queryParams.append('end_date', params.end_date);
    if (params.active_as_of_date) queryParams.append('active_as_of_date', params.active_as_of_date);
    if (params.active_only) queryParams.append('active_only', 'true');
    if (params.limit) queryParams.append('limit', params.limit.toString());
    if (params.offset) queryParams.append('offset', params.offset.toString());
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.country_codes) {
      params.country_codes.forEach(code => queryParams.append('country_codes', code));
    }
    return this.get(`/workforce/employees?${queryParams.toString()}`);
  }

  async resolveEmployeeExportNames(sourceKeys: string[]): Promise<{
    names: Record<string, { first_name?: string; insertion?: string; last_name?: string }>;
  }> {
    return this.post('/workforce/employees/resolve-export-names', { source_keys: sourceKeys });
  }

  async getWorkforceDepartments(params?: {
    office_id?: string;
    venue_ids?: string[];
    country_codes?: string[];
  }): Promise<{ departments: unknown[]; total: number }> {
    const usePost = params?.venue_ids && params.venue_ids.length > 0;
    if (usePost) {
      return this.post(
        '/workforce/departments',
        {
          office_id: params?.office_id,
          venue_ids: params?.venue_ids,
          country_codes: params?.country_codes,
        },
        { timeout: L4aClient.WORKFORCE_POST_TIMEOUT_MS }
      );
    }
    const queryParams = new URLSearchParams();
    if (params?.office_id) queryParams.append('office_id', params.office_id);
    if (params?.country_codes) {
      params.country_codes.forEach(code => queryParams.append('country_codes', code));
    }
    return this.get(`/workforce/departments?${queryParams.toString()}`);
  }

  async getWorkforceOffices(params?: {
    office_id?: string;
    venue_ids?: string[];
  }): Promise<{ offices: Array<{ office_id: string; name: string; region?: string | null }>; total: number }> {
    const usePost = params?.venue_ids && params.venue_ids.length > 0;
    if (usePost) {
      return this.post(
        '/workforce/offices',
        { office_id: params?.office_id, venue_ids: params?.venue_ids },
        { timeout: L4aClient.WORKFORCE_POST_TIMEOUT_MS }
      );
    }
    const queryParams = new URLSearchParams();
    if (params?.office_id) queryParams.append('office_id', params.office_id);
    return this.get(`/workforce/offices?${queryParams.toString()}`);
  }

  async getWorkforceSickness(params: {
    start_date: string;
    end_date: string;
    active_only?: boolean;
    office_id?: string;
    venue_ids?: string[];
    country_codes?: string[];
  }): Promise<{ sickness: unknown[]; total: number }> {
    const usePost = params.venue_ids && params.venue_ids.length > 0;
    if (usePost) {
      return this.post(
        '/workforce/sickness',
        {
          start_date: params.start_date,
          end_date: params.end_date,
          active_only: params.active_only,
          office_id: params.office_id,
          venue_ids: params.venue_ids,
          country_codes: params.country_codes,
        },
        { timeout: L4aClient.WORKFORCE_POST_TIMEOUT_MS }
      );
    }
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.active_only) queryParams.append('active_only', 'true');
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.country_codes) {
      params.country_codes.forEach(code => queryParams.append('country_codes', code));
    }
    return this.get(`/workforce/sickness?${queryParams.toString()}`);
  }

  async getWorkforceLeave(params?: {
    start_date?: string;
    end_date?: string;
    status?: string;
    office_id?: string;
    venue_ids?: string[];
    country_codes?: string[];
  }): Promise<{ leave: unknown[]; total: number }> {
    const usePost = params?.venue_ids && params.venue_ids.length > 0;
    if (usePost) {
      return this.post(
        '/workforce/leave',
        {
          start_date: params?.start_date,
          end_date: params?.end_date,
          status: params?.status,
          office_id: params?.office_id,
          venue_ids: params?.venue_ids,
          country_codes: params?.country_codes,
        },
        { timeout: L4aClient.WORKFORCE_POST_TIMEOUT_MS }
      );
    }
    const queryParams = new URLSearchParams();
    if (params?.start_date) queryParams.append('start_date', params.start_date);
    if (params?.end_date) queryParams.append('end_date', params.end_date);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.office_id) queryParams.append('office_id', params.office_id);
    if (params?.country_codes) {
      params.country_codes.forEach(code => queryParams.append('country_codes', code));
    }
    return this.get(`/workforce/leave?${queryParams.toString()}`);
  }

  async getWorkforcePlanningDeployment(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<PlanningDeploymentOffice[]> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<PlanningDeploymentOffice[]>(`/workforce/planning-deployment?${queryParams.toString()}`);
  }

  async getWorkforcePlanning(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ planning: WorkforcePlanningRecord[]; total: number }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ planning: WorkforcePlanningRecord[]; total: number }>(`/workforce/planning?${queryParams.toString()}`);
  }

  /** Descriptives: office-level analytics (out-of-hours %, avg hours/employee) */
  async getWorkforceAnalyticsOffices(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ offices: unknown[]; total: number }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ offices: unknown[]; total: number }>(`/workforce/analytics/offices?${queryParams.toString()}`);
  }

  /** Productivity: per-office total revenue from Nostradamus summaries */
  async getWorkforceAnalyticsSummaries(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ summaries: Array<{ office_id: string; total_turnover: number }> }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ summaries: Array<{ office_id: string; total_turnover: number }> }>(
      `/workforce/analytics/summaries?${queryParams.toString()}`
    );
  }

  /** Productivity: per-office prognosis turnover (actual/prognosis benchmark) */
  async getWorkforceAnalyticsPrognosisSummaries(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ summaries: Array<{ office_id: string; total_prognosis_turnover: number }> }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ summaries: Array<{ office_id: string; total_prognosis_turnover: number }> }>(
      `/workforce/analytics/prognosis-summaries?${queryParams.toString()}`
    );
  }

  // --- Daily batch endpoints ---

  async getWorkforceAnalyticsSummariesDaily(params: {
    start_date: string; end_date: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Array<{ date: string; office_id: string; total_turnover: number }>> {
    const qp = new URLSearchParams();
    qp.append('start_date', params.start_date);
    qp.append('end_date', params.end_date);
    if (params.office_id) qp.append('office_id', params.office_id);
    if (params.venue_ids?.length) params.venue_ids.forEach((id) => qp.append('venue_ids', id));
    return this.get<Array<{ date: string; office_id: string; total_turnover: number }>>(
      `/workforce/analytics/summaries/daily?${qp.toString()}`
    );
  }

  async getWorkforceAnalyticsPrognosisSummariesDaily(params: {
    start_date: string; end_date: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Array<{ date: string; office_id: string; total_prognosis_turnover: number }>> {
    const qp = new URLSearchParams();
    qp.append('start_date', params.start_date);
    qp.append('end_date', params.end_date);
    if (params.office_id) qp.append('office_id', params.office_id);
    if (params.venue_ids?.length) params.venue_ids.forEach((id) => qp.append('venue_ids', id));
    return this.get<Array<{ date: string; office_id: string; total_prognosis_turnover: number }>>(
      `/workforce/analytics/prognosis-summaries/daily?${qp.toString()}`
    );
  }

  async getWorkforcePlanningDeploymentDaily(params: {
    start_date: string; end_date: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Array<{
    date: string; office_id: string; office_name: string; accountant_id?: string;
    total_planned_hours: number; stagiaire_hours: number; sick_hours: number; leave_hours: number;
    adjusted_planned_hours: number; total_worked_hours: number; planned_personnel_costs: number;
  }>> {
    const qp = new URLSearchParams();
    qp.append('start_date', params.start_date);
    qp.append('end_date', params.end_date);
    if (params.office_id) qp.append('office_id', params.office_id);
    if (params.venue_ids?.length) params.venue_ids.forEach((id) => qp.append('venue_ids', id));
    return this.get(`/workforce/planning-deployment/daily?${qp.toString()}`);
  }

  async getWorkforceActualPersonnelCostsDaily(params: {
    start_date: string; end_date: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Array<{
    date: string; office_id: string; accountant_id?: string;
    actual_personnel_costs: number; actual_worked_hours: number;
    stagiaire_hours: number; sick_hours: number; leave_hours: number; adjusted_worked_hours: number;
  }>> {
    const qp = new URLSearchParams();
    qp.append('start_date', params.start_date);
    qp.append('end_date', params.end_date);
    if (params.office_id) qp.append('office_id', params.office_id);
    if (params.venue_ids?.length) params.venue_ids.forEach((id) => qp.append('venue_ids', id));
    return this.get(`/workforce/analytics/actual-personnel-costs/daily?${qp.toString()}`);
  }

  /** Descriptives: records before 09:00 or after 18:00 */
  async getWorkforceAnalyticsOutOfHours(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ records: unknown[]; total: number }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ records: unknown[]; total: number }>(`/workforce/analytics/out-of-hours?${queryParams.toString()}`);
  }

  /** Descriptives: per-employee total hours and out-of-hours activity */
  async getWorkforceAnalyticsEmployeeHours(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ employees: unknown[]; total: number }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ employees: unknown[]; total: number }>(`/workforce/analytics/employee-hours?${queryParams.toString()}`);
  }

  /** Descriptives: total shifts and total hours in period */
  async getWorkforceAnalyticsShiftsSummary(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ total_shifts: number; total_hours: number; date_range: { start: string; end: string } }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ total_shifts: number; total_hours: number; date_range: { start: string; end: string } }>(
      `/workforce/analytics/shifts-summary?${queryParams.toString()}`
    );
  }

  /** Personnel stability: churn %, sickness %, stability score per office (reference date = end_date) */
  async getWorkforceAnalyticsStability(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{
    total_active: number;
    total_inactive: number;
    new_employees_3m: number;
    churn_rate: number;
    sickness_rate: number;
    offices: Array<{
      office_id: string;
      office_name: string;
      accountant_id?: string;
      active: number;
      inactive: number;
      sick: number;
      churn_pct: number;
      sick_pct: number;
      stability_score: number;
    }>;
  }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get(`/workforce/analytics/stability?${queryParams.toString()}`);
  }

  /** HR data quality issues (Administration & HR pillar) */
  async getWorkforceAnalyticsHrIssues(params: {
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<Array<{
    employee_id: string;
    employee_name: string;
    office_id: string;
    office_name: string;
    issue_type: string;
    severity: string;
    field: string;
    current_value?: string;
    expected_value?: string;
    description: string;
  }>> {
    const queryParams = new URLSearchParams();
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get(`/workforce/analytics/hr-issues?${queryParams.toString()}`);
  }

  /** Per-office HR completeness summary (Administration & HR pillar) */
  async getWorkforceAnalyticsHrControlSummary(params: {
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<Array<{
    office_id: string;
    office_name: string;
    accountant_id?: string;
    total_employees: number;
    completeness_score: number;
    critical_issues: number;
    warnings: number;
    info_issues: number;
    missing_department: number;
    missing_function: number;
    missing_contract_hours: number;
    missing_contact: number;
  }>> {
    const queryParams = new URLSearchParams();
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get(`/workforce/analytics/hr-control-summary?${queryParams.toString()}`);
  }

  // Internal session store (L4a → Redis). Used when SESSION_STORE_PROVIDER=l4a.
  async sessionCreate(sessionPayload: Record<string, unknown>, ttlSeconds: number): Promise<void> {
    await this.post('/internal/sessions', { session: sessionPayload, ttl_seconds: ttlSeconds }, { timeout: L4aClient.SESSION_TIMEOUT_MS });
  }

  async sessionGet(sessionId: string): Promise<Record<string, unknown> | null> {
    try {
      return await this.get<Record<string, unknown>>(`/internal/sessions/${encodeURIComponent(sessionId)}`, { timeout: L4aClient.SESSION_TIMEOUT_MS });
    } catch (e) {
      if (e instanceof GatewayError && e.statusCode === 404) return null;
      throw e;
    }
  }

  async sessionSet(sessionId: string, sessionPayload: Record<string, unknown>, ttlSeconds: number): Promise<void> {
    await this.put(`/internal/sessions/${encodeURIComponent(sessionId)}`, { session: sessionPayload, ttl_seconds: ttlSeconds }, { timeout: L4aClient.SESSION_TIMEOUT_MS });
  }

  async sessionDelete(sessionId: string): Promise<void> {
    await this.delete(`/internal/sessions/${encodeURIComponent(sessionId)}`, { timeout: L4aClient.SESSION_TIMEOUT_MS });
  }

  async sessionList(options?: { userId?: string; limit?: number; offset?: number }): Promise<Record<string, unknown>[]> {
    const params = new URLSearchParams();
    if (options?.userId) params.append('user_id', options.userId);
    if (options?.limit != null) params.append('limit', options.limit.toString());
    if (options?.offset != null) params.append('offset', options.offset.toString());
    const res = await this.get<{ sessions: Record<string, unknown>[] }>(`/internal/sessions?${params.toString()}`, { timeout: L4aClient.SESSION_LIST_TIMEOUT_MS });
    return res?.sessions ?? [];
  }

  async sessionDeleteAllForUser(userId: string): Promise<void> {
    await this.delete(`/internal/sessions/user/${encodeURIComponent(userId)}`, { timeout: L4aClient.SESSION_TIMEOUT_MS });
  }

  /** Session stats (revoked_last_24h, expired_last_24h). Only available when L4a session store is used. */
  async sessionStats(): Promise<{ revoked_last_24h: number; expired_last_24h: number }> {
    return this.get<{ revoked_last_24h: number; expired_last_24h: number }>(
      '/internal/sessions/stats',
      { timeout: L4aClient.SESSION_TIMEOUT_MS }
    );
  }

  // Venue Access
  async getUserAccessibleOfficeIds(
    userId: string,
    sourceSystem: string = 'nostradamus',
    excludeFranchise: boolean = false,
    onlyFranchise: boolean = false,
  ): Promise<string[]> {
    const params = new URLSearchParams();
    params.append('source_system', sourceSystem);
    if (excludeFranchise) params.append('exclude_franchise', 'true');
    if (onlyFranchise) params.append('only_franchise', 'true');
    return this.get<string[]>(`/internal/venue-access/user/${userId}/office-ids?${params.toString()}`);
  }

  /**
   * GET /exact-analytics/* — creditors, debtors, divisions, transactions, etc.
   * These queries can be slow with many divisions; use 60s timeout (default L4a timeout is 15s).
   */
  async getExactAnalytics<T = unknown>(endpoint: string): Promise<T> {
    return this.get<T>(endpoint, { timeout: 60_000 });
  }

  async getUserAccessibleVenueIds(userId: string): Promise<string[]> {
    return this.get<string[]>(`/internal/venue-access/user/${userId}/venue-ids`);
  }

  /** Brands the user can see in the brand portal (scope: venue → brand). */
  async getBrandsForPortal(userId: string): Promise<{ brands: Array<{ brand_id: string }> }> {
    return this.get<{ brands: Array<{ brand_id: string }> }>(`/internal/brand-portal/user/${userId}/brands`);
  }

  /** Venue addresses resolved via entity_routing_config mappings. */
  async getVenueAddresses(): Promise<{ venues: Array<{ venue_id: string; venue_name: string; country_code: string | null; address: string | null; brand_id: string | null; brand_name: string | null }> }> {
    return this.get(`/internal/brand-portal/venue-addresses`);
  }

  async getUserManagerTypesForVenue(userId: string, venueId: string): Promise<string[]> {
    return this.get<string[]>(`/internal/venue-access/user/${userId}/venue/${venueId}/manager-types`);
  }

  async approveFacilitiesTicket(
    ticketId: string,
    data: { role: 'vm' | 'rm'; vm_review_outcome?: 'happy' | 'unhappy'; vm_review_note?: string | null },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post(`/facilities/tickets/${ticketId}/approve`, data, { headers });
  }

  async rejectFacilitiesTicket(
    ticketId: string,
    data: { role: 'vm' | 'rm'; comment: string },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post(`/facilities/tickets/${ticketId}/reject`, data, { headers });
  }

  // Facilities Media Upload
  async createFacilitiesMediaUploadSession(
    data: {
      context_type: 'ticket_issue' | 'info_request_request' | 'info_request_answer';
      ticket_id?: string;
      info_request_id?: string;
      venue_id: string;
      file_name: string;
      mime_type: string;
      size_bytes: number;
      media_kind: 'image' | 'video' | 'document';
      checksum_sha256: string;
    },
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post('/facilities/media/upload-sessions', data, { headers });
  }

  async getFacilitiesMediaUploadSession(
    sessionId: string,
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.get(`/facilities/media/upload-sessions/${sessionId}`, { headers });
  }

  async uploadFacilitiesMediaUploadPart(
    sessionId: string,
    partNo: number,
    contentBytes: Buffer | Uint8Array,
    userId: string,
    scopedVenueIds: string[],
    checksumSha256?: string,
    extraHeaders?: Record<string, string>,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
      'Content-Type': 'application/octet-stream',
    };
    if (checksumSha256) {
      headers['x-checksum-sha256'] = checksumSha256;
    }
    // Forward optional headers (content-range, content-md5, idempotency-key, x-checksum-sha256)
    if (extraHeaders) {
      const forwardedHeaders = ['content-range', 'content-md5', 'idempotency-key', 'x-checksum-sha256'];
      for (const key of forwardedHeaders) {
        if (extraHeaders[key]) {
          headers[key] = extraHeaders[key];
        }
      }
    }
    // Use fetch directly for binary body
    const url = this.buildL4aUrl(`/facilities/media/upload-sessions/${sessionId}/parts/${partNo}`);
    const bodyBuffer = Buffer.isBuffer(contentBytes) ? contentBytes : Buffer.from(contentBytes);
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        [getInternalTokenHeader()]: generateInternalToken(),
        ...headers,
      },
      body: bodyBuffer,
    });
    if (!response.ok) {
      const errorText = await response.text();
      throw new GatewayError(
        `Failed to upload part: ${response.statusText}${errorText ? ` - ${errorText}` : ''}`,
        response.status,
        'UPLOAD_PART_ERROR',
      );
    }
    return response.json();
  }

  async completeFacilitiesMediaUploadSession(
    sessionId: string,
    userId: string,
    scopedVenueIds: string[],
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.post(`/facilities/media/upload-sessions/${sessionId}/complete`, {}, { headers });
  }

  async abortFacilitiesMediaUploadSession(
    sessionId: string,
    userId: string,
    scopedVenueIds: string[],
  ): Promise<void> {
    const headers: Record<string, string> = {
      'X-User-Id': userId,
      'X-Allowed-Venue-Ids': scopedVenueIds.join(','),
    };
    return this.delete(`/facilities/media/upload-sessions/${sessionId}`, { headers });
  }

  async getJobCapacityWorkers(): Promise<unknown> {
    return this.get('/job-control/capacity/workers');
  }

  // ---------------------------------------------------------------------------
  // Data Pull: Budget Prognosis
  // ---------------------------------------------------------------------------

  async getBudgetPrognosisStatus(): Promise<unknown> {
    return this.get('/internal/data-pull/budget-prognosis/status');
  }

  async getBudgetPrognosisSheetNames(): Promise<{ sheet_names: Array<{ sheet_name: string; is_matched: boolean; matched_office_id: string | null }> }> {
    return this.get('/internal/data-pull/budget-prognosis/sheet-names');
  }

  /** Actual personnel costs per office: SUM(hours x hourly_salary) keyed by accountant_id */
  async getWorkforceActualPersonnelCosts(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ actual_personnel_costs: Record<string, number>; actual_worked_hours: Record<string, WorkedHoursBreakdown> }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ actual_personnel_costs: Record<string, number>; actual_worked_hours: Record<string, WorkedHoursBreakdown> }>(
      `/workforce/analytics/actual-personnel-costs?${queryParams.toString()}`
    );
  }

  async getWorkforceBudgetPrognosis(params: {
    start_date: string;
    end_date: string;
    venue_ids?: string[];
    office_id?: string;
  }): Promise<{ budget_prognosis: Record<string, Array<{ date: string; budget_hours: number | null; personnel_costs: number | null }>> }> {
    const queryParams = new URLSearchParams();
    queryParams.append('start_date', params.start_date);
    queryParams.append('end_date', params.end_date);
    if (params.office_id) queryParams.append('office_id', params.office_id);
    if (params.venue_ids?.length) {
      params.venue_ids.forEach((id) => queryParams.append('venue_ids', id));
    }
    return this.get<{ budget_prognosis: Record<string, Array<{ date: string; budget_hours: number | null; personnel_costs: number | null }>> }>(
      `/workforce/analytics/budget-prognosis?${queryParams.toString()}`
    );
  }

  // ---------------------------------------------------------------------------
  // Aggregator analytics (L3 -> L4a -> L4b -> L6)
  // ---------------------------------------------------------------------------

  async getAggregatorRevenueKpis(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    return this.get(`/internal/aggregator-analytics/revenue-kpis?${qs.toString()}`);
  }

  async getAggregatorRevenueTrend(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    return this.get(`/internal/aggregator-analytics/revenue-trend?${qs.toString()}`);
  }

  async getAggregatorComparisonDeltas(params: {
    curr_from: string;
    curr_to: string;
    prev_from: string;
    prev_to: string;
    venue_codes?: string;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('curr_from', params.curr_from);
    qs.append('curr_to', params.curr_to);
    qs.append('prev_from', params.prev_from);
    qs.append('prev_to', params.prev_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    return this.get(`/internal/aggregator-analytics/comparison-deltas?${qs.toString()}`);
  }

  async getAggregatorProductivity(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    return this.get(`/internal/aggregator-analytics/productivity?${qs.toString()}`);
  }

  // ---------------------------------------------------------------------------
  // Bureau de Wit analytics (L3 -> L4a -> L4b -> App DB)
  // ---------------------------------------------------------------------------

  private _bdwQs(params: { start_date: string; end_date: string; venue_ids?: string[] }): URLSearchParams {
    const qs = new URLSearchParams();
    qs.append('start_date', params.start_date);
    qs.append('end_date', params.end_date);
    if (params.venue_ids && params.venue_ids.length > 0) {
      for (const v of params.venue_ids) qs.append('venue_ids', v);
    }
    return qs;
  }

  async getBdwAuditReports(params: {
    start_date: string; end_date: string; venue_ids?: string[];
    page?: number; page_size?: number;
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    if (params.page) qs.append('page', String(params.page));
    if (params.page_size) qs.append('page_size', String(params.page_size));
    return this.get(`/internal/bdw-analytics/audit-reports?${qs.toString()}`, { timeout: 30_000 });
  }

  async getBdwLatestAuditPerVenue(params: {
    start_date: string; end_date: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    return this.get(`/internal/bdw-analytics/latest-audit-per-venue?${qs.toString()}`, { timeout: 30_000 });
  }

  async getBdwSectionScores(params: {
    start_date: string; end_date: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    return this.get(`/internal/bdw-analytics/section-scores?${qs.toString()}`, { timeout: 30_000 });
  }

  async getBdwProblemQuestions(params: {
    start_date: string; end_date: string; venue_ids?: string[];
    colors?: string; action_status?: string; page?: number; page_size?: number;
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    if (params.colors) qs.append('colors', params.colors);
    if (params.action_status) qs.append('action_status', params.action_status);
    if (params.page) qs.append('page', String(params.page));
    if (params.page_size) qs.append('page_size', String(params.page_size));
    return this.get(`/internal/bdw-analytics/problem-questions?${qs.toString()}`, { timeout: 30_000 });
  }

  async getBdwVenueCategoryMatrix(params: {
    start_date: string; end_date: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    return this.get(`/internal/bdw-analytics/venue-category-matrix?${qs.toString()}`, { timeout: 60_000 });
  }

  async getBdwVenueTopicMatrix(params: {
    start_date: string; end_date: string; chapter_key: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    qs.append('chapter_key', params.chapter_key);
    return this.get(`/internal/bdw-analytics/venue-topic-matrix?${qs.toString()}`, { timeout: 60_000 });
  }

  async getBdwVenueQuestionMatrix(params: {
    start_date: string; end_date: string; topic_key: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    qs.append('topic_key', params.topic_key);
    return this.get(`/internal/bdw-analytics/venue-question-matrix?${qs.toString()}`, { timeout: 60_000 });
  }

  async getBdwVenueTrendSummary(params: {
    end_date: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('end_date', params.end_date);
    if (params.venue_ids && params.venue_ids.length > 0) {
      for (const v of params.venue_ids) qs.append('venue_ids', v);
    }
    return this.get(`/internal/bdw-analytics/venue-trend-summary?${qs.toString()}`, { timeout: 60_000 });
  }

  async getBdwScoreTrend(params: {
    start_date: string; end_date: string; venue_ids?: string[]; group_by?: string;
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    if (params.group_by) qs.append('group_by', params.group_by);
    return this.get(`/internal/bdw-analytics/score-trend?${qs.toString()}`, { timeout: 60_000 });
  }

  async getBdwColorDistribution(params: {
    start_date: string; end_date: string; venue_ids?: string[]; group_by?: string;
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    if (params.group_by) qs.append('group_by', params.group_by);
    return this.get(`/internal/bdw-analytics/color-distribution?${qs.toString()}`, { timeout: 60_000 });
  }

  async getBdwTopicQuestions(params: {
    start_date: string; end_date: string; topic_key: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    qs.append('topic_key', params.topic_key);
    return this.get(`/internal/bdw-analytics/topic-questions?${qs.toString()}`, { timeout: 30_000 });
  }

  async getBdwQuestionVenueScores(params: {
    start_date: string; end_date: string; question_key: string; venue_ids?: string[];
  }): Promise<Record<string, unknown>> {
    const qs = this._bdwQs(params);
    qs.append('question_key', params.question_key);
    return this.get(`/internal/bdw-analytics/question-venue-scores?${qs.toString()}`, { timeout: 30_000 });
  }

  // ── Staff Mix Optimizer ──────────────────────────────────────────

  private _staffMixQs(params: { start_date: string; end_date: string; venue_ids?: string[]; office_id?: string; granularity?: string }): URLSearchParams {
    const qs = new URLSearchParams();
    qs.append('start_date', params.start_date);
    qs.append('end_date', params.end_date);
    if (params.granularity) qs.append('granularity', params.granularity);
    if (params.office_id) qs.append('office_id', params.office_id);
    if (params.venue_ids?.length) qs.append('venue_ids', params.venue_ids.join(','));
    return qs;
  }

  async getCumulativeBalances(params: {
    venue_ids?: string[]; office_id?: string;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params.office_id) qs.append('office_id', params.office_id);
    if (params.venue_ids?.length) qs.append('venue_ids', params.venue_ids.join(','));
    return this.get(`/workforce/cumulative-balances?${qs.toString()}`, { timeout: 30_000 });
  }

  async getStaffMixSummary(params: {
    start_date: string; end_date: string; granularity?: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Record<string, unknown>> {
    const qs = this._staffMixQs(params);
    return this.get(`/workforce/analytics/staff-mix/summary?${qs.toString()}`, { timeout: 60_000 });
  }

  async getStaffMixCompliance(params: {
    start_date: string; end_date: string; granularity?: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Record<string, unknown>> {
    const qs = this._staffMixQs(params);
    return this.get(`/workforce/analytics/staff-mix/compliance?${qs.toString()}`, { timeout: 60_000 });
  }

  async getStaffMixRetention(params: {
    start_date: string; end_date: string; venue_ids?: string[]; office_id?: string;
  }): Promise<Record<string, unknown>> {
    const qs = this._staffMixQs(params);
    return this.get(`/workforce/analytics/staff-mix/retention?${qs.toString()}`, { timeout: 60_000 });
  }

  async getStaffMixEmployees(params: {
    start_date: string; end_date: string; venue_ids?: string[]; office_id?: string;
    limit?: number; offset?: number; sort_by?: string; sort_dir?: string; age_band_filter?: string;
  }): Promise<Record<string, unknown>> {
    const qs = this._staffMixQs(params);
    if (params.limit) qs.append('limit', String(params.limit));
    if (params.offset !== undefined) qs.append('offset', String(params.offset));
    if (params.sort_by) qs.append('sort_by', params.sort_by);
    if (params.sort_dir) qs.append('sort_dir', params.sort_dir);
    if (params.age_band_filter) qs.append('age_band_filter', params.age_band_filter);
    return this.get(`/workforce/analytics/staff-mix/employees?${qs.toString()}`, { timeout: 60_000 });
  }

  // ── Invoices ──────────────────────────────────────────────────────

  async getInvoiceHealth(): Promise<Record<string, unknown>> {
    return this.get('/invoices/health');
  }

  async getInvoiceQueue(params: {
    route_status?: string;
    limit?: number;
    offset?: number;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params.route_status) qs.append('route_status', params.route_status);
    if (params.limit != null) qs.append('limit', String(params.limit));
    if (params.offset != null) qs.append('offset', String(params.offset));
    return this.get(`/invoices/queue?${qs.toString()}`);
  }

  async getInvoiceFailedAttachments(): Promise<Record<string, unknown>> {
    return this.get('/invoices/failed-attachments');
  }

  async dismissInvoiceFailedAttachment(attachmentId: string): Promise<Record<string, unknown>> {
    return this.patch(`/invoices/failed-attachments/${encodeURIComponent(attachmentId)}/dismiss`, {});
  }

  async getInvoiceExplorer(): Promise<Record<string, unknown>> {
    return this.get('/invoices/explorer');
  }

  async getInvoiceAttachmentContentStream(
    attachmentId: string,
    rangeHeader?: string,
  ): Promise<import('node-fetch').Response> {
    const headers: Record<string, string> = {};
    if (rangeHeader) headers.Range = rangeHeader;
    return this.streamFromL4a(
      `/invoices/attachments/${attachmentId}/content`,
      headers,
    );
  }

  async getInvoiceAttachmentViewUrl(attachmentId: string): Promise<Record<string, unknown>> {
    return this.get(`/invoices/attachments/${attachmentId}/view-url`);
  }

  async resolveInvoiceQueueItem(
    decisionId: string,
    data: Record<string, unknown>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    return this.patch(`/invoices/queue/${decisionId}?user_id=${encodeURIComponent(userId)}`, data);
  }

  async getInvoiceHistory(params: {
    limit?: number;
    offset?: number;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params.limit != null) qs.append('limit', String(params.limit));
    if (params.offset != null) qs.append('offset', String(params.offset));
    return this.get(`/invoices/history?${qs.toString()}`);
  }

  async listInvoiceEntityConfigs(): Promise<unknown[]> {
    return this.get<unknown[]>('/invoices/config/entities');
  }

  async createInvoiceEntityConfig(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.post('/invoices/config/entities', data);
  }

  async updateInvoiceEntityConfig(entityConfigId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.patch(`/invoices/config/entities/${entityConfigId}`, data);
  }

  async deleteInvoiceEntityConfig(entityConfigId: string): Promise<void> {
    return this.delete(`/invoices/config/entities/${entityConfigId}`);
  }

  async listInvoiceSupplierPatterns(): Promise<unknown[]> {
    return this.get<unknown[]>('/invoices/config/patterns');
  }

  async createInvoiceSupplierPattern(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.post('/invoices/config/patterns', data);
  }

  async updateInvoiceSupplierPattern(patternId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.patch(`/invoices/config/patterns/${patternId}`, data);
  }

  async deleteInvoiceSupplierPattern(patternId: string): Promise<void> {
    return this.delete(`/invoices/config/patterns/${patternId}`);
  }

  async listInvoiceSettings(): Promise<unknown[]> {
    return this.get<unknown[]>('/invoices/config/settings');
  }

  async upsertInvoiceSetting(key: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.put(`/invoices/config/settings/${encodeURIComponent(key)}`, data);
  }

  async triggerInvoiceReprocess(userId?: string): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = {};
    if (userId) headers['X-User-Id'] = userId;
    return this.post('/invoices/reprocess', {}, { headers });
  }

  async listInvoiceReminders(params: {
    status?: string; document_type?: string; limit?: number; offset?: number;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params.status) qs.append('status', params.status);
    if (params.document_type) qs.append('document_type', params.document_type);
    if (params.limit != null) qs.append('limit', String(params.limit));
    if (params.offset != null) qs.append('offset', String(params.offset));
    return this.get(`/invoices/reminders?${qs.toString()}`);
  }

  async getRemindersByInvoice(params?: { status?: string; limit?: number; offset?: number }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params?.status) qs.append('status', params.status);
    if (params?.limit != null) qs.append('limit', String(params.limit));
    if (params?.offset != null) qs.append('offset', String(params.offset));
    return this.get(`/invoices/reminders/by-invoice?${qs.toString()}`);
  }

  async getInvoiceReminder(reminderId: string): Promise<Record<string, unknown>> {
    return this.get(`/invoices/reminders/${encodeURIComponent(reminderId)}`);
  }

  async getInvoiceReminderExactDetail(reminderId: string): Promise<Record<string, unknown>> {
    return this.get(`/invoices/reminders/${encodeURIComponent(reminderId)}/exact-detail`);
  }

  async createInvoiceReminder(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.post('/invoices/reminders', data);
  }

  async updateInvoiceReminder(reminderId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.patch(`/invoices/reminders/${encodeURIComponent(reminderId)}`, data);
  }

  async deleteInvoiceReminder(reminderId: string, userId?: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (userId) headers['X-User-Id'] = userId;
    return this.delete(`/invoices/reminders/${encodeURIComponent(reminderId)}`, { headers });
  }

  async addInvoiceReminderLineItem(reminderId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.post(`/invoices/reminders/${encodeURIComponent(reminderId)}/line-items`, data);
  }

  async updateInvoiceReminderLineItem(lineItemId: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.patch(`/invoices/reminders/line-items/${encodeURIComponent(lineItemId)}`, data);
  }

  async deleteInvoiceReminderLineItem(lineItemId: string): Promise<void> {
    return this.delete(`/invoices/reminders/line-items/${encodeURIComponent(lineItemId)}`);
  }

  async reconcileRemindersWithSpendcloud(reminderIds?: string[]): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (reminderIds?.length) {
      reminderIds.forEach(id => qs.append('reminder_ids', id));
    }
    return this.post(`/invoices/reminders/reconcile-spendcloud?${qs.toString()}`, {}, {
      timeout: L4aClient.RECONCILE_TIMEOUT_MS,
      retries: 0,
    });
  }

  async reconcileRemindersWithExact(reminderIds?: string[], exportedOnly?: boolean): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (reminderIds?.length) {
      reminderIds.forEach(id => qs.append('reminder_ids', id));
    }
    if (exportedOnly === true) qs.set('exported_only', 'true');
    return this.post(`/invoices/reminders/reconcile-exact?${qs.toString()}`, {}, {
      timeout: L4aClient.RECONCILE_TIMEOUT_MS,
      retries: 0,
    });
  }

  // ── SpendCloud (synced data) ──────────────────────────────────────

  async getSpendcloudInvoices(params: {
    date_from?: string;
    date_to?: string;
    administration_id?: number;
    status_id?: number;
    limit?: number;
    offset?: number;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params.date_from) qs.append('date_from', params.date_from);
    if (params.date_to) qs.append('date_to', params.date_to);
    if (params.administration_id != null) qs.append('administration_id', String(params.administration_id));
    if (params.status_id != null) qs.append('status_id', String(params.status_id));
    if (params.limit != null) qs.append('limit', String(params.limit));
    if (params.offset != null) qs.append('offset', String(params.offset));
    return this.get(`/invoices/spendcloud/invoices?${qs.toString()}`);
  }

  async getSpendcloudAdministrations(): Promise<Record<string, unknown>> {
    return this.get('/invoices/spendcloud/administrations');
  }

  async getSpendcloudRelations(params: { search?: string; limit?: number }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params.search) qs.append('search', params.search);
    if (params.limit != null) qs.append('limit', String(params.limit));
    return this.get(`/invoices/spendcloud/relations?${qs.toString()}`);
  }

  async getSpendcloudSummary(): Promise<Record<string, unknown>> {
    return this.get('/invoices/spendcloud/summary');
  }

  async getExactDivisions(): Promise<Record<string, unknown>> {
    return this.get('/invoices/exact/divisions');
  }

  // ── Contracts ──────────────────────────────────────────────────────

  private async postMultipart<T = unknown>(endpoint: string, formData: FormData): Promise<T> {
    const url = this.buildL4aUrl(endpoint);
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        [getInternalTokenHeader()]: generateInternalToken(),
        ...formData.getHeaders(),
      },
      body: formData,
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      let errorMessage = `L4a App Services error: ${response.status} ${response.statusText}`;
      try {
        const errorJson = JSON.parse(errorText);
        if (errorJson.detail) {
          errorMessage += typeof errorJson.detail === 'string'
            ? ` - ${errorJson.detail}`
            : ` - ${JSON.stringify(errorJson.detail)}`;
        }
      } catch {
        if (errorText && errorText.length < 500) errorMessage += ` - ${errorText}`;
      }
      throw new GatewayError(errorMessage, response.status);
    }
    if (response.status === 204 || response.status === 205) {
      return undefined as T;
    }
    return response.json() as Promise<T>;
  }

  async createContract(formData: FormData): Promise<Record<string, unknown>> {
    return this.postMultipart('/contracts/', formData);
  }

  /** POST FormData to an arbitrary L4a endpoint (e.g. onboarding submit) */
  async postFormData<T = unknown>(endpoint: string, formData: FormData): Promise<T> {
    return this.postMultipart<T>(endpoint, formData);
  }

  async listContracts(params: Record<string, string>): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams(params);
    return this.get(`/contracts/?${qs.toString()}`);
  }

  async getContract(contractId: string): Promise<Record<string, unknown>> {
    return this.get(`/contracts/${contractId}`);
  }

  async updateContract(contractId: string, data: Record<string, unknown>, userId: string): Promise<Record<string, unknown>> {
    return this.patch(`/contracts/${contractId}?user_id=${userId}`, data);
  }

  async deleteContract(contractId: string, userId: string): Promise<void> {
    return this.delete(`/contracts/${contractId}?user_id=${userId}`);
  }

  async restoreContract(contractId: string, userId: string): Promise<Record<string, unknown>> {
    return this.post(`/contracts/${contractId}/restore?user_id=${userId}`, {});
  }

  async getContractViewUrl(contractId: string): Promise<Record<string, unknown>> {
    return this.get(`/contracts/${contractId}/view-url`);
  }

  async getContractDownloadUrl(contractId: string): Promise<Record<string, unknown>> {
    return this.get(`/contracts/${contractId}/download`);
  }

  async addContractParty(contractId: string, data: Record<string, unknown>, userId: string): Promise<Record<string, unknown>> {
    return this.post(`/contracts/${contractId}/parties?user_id=${userId}`, data);
  }

  async updateContractParty(contractId: string, partyId: string, data: Record<string, unknown>, userId: string): Promise<Record<string, unknown>> {
    return this.patch(`/contracts/${contractId}/parties/${partyId}?user_id=${userId}`, data);
  }

  async removeContractParty(contractId: string, partyId: string, userId: string): Promise<void> {
    return this.delete(`/contracts/${contractId}/parties/${partyId}?user_id=${userId}`);
  }

  async listContractNotes(contractId: string): Promise<Record<string, unknown>> {
    return this.get(`/contracts/${contractId}/notes`);
  }

  async addContractNote(contractId: string, data: Record<string, unknown>, userId: string): Promise<Record<string, unknown>> {
    return this.post(`/contracts/${contractId}/notes?user_id=${userId}`, data);
  }

  async editContractNote(contractId: string, noteId: string, data: Record<string, unknown>, userId: string): Promise<Record<string, unknown>> {
    return this.patch(`/contracts/${contractId}/notes/${noteId}?user_id=${userId}`, data);
  }

  async deleteContractNote(contractId: string, noteId: string, userId: string): Promise<void> {
    return this.delete(`/contracts/${contractId}/notes/${noteId}?user_id=${userId}`);
  }

  async reExtractContract(contractId: string, userId: string): Promise<Record<string, unknown>> {
    return this.post(`/contracts/${contractId}/re-extract?user_id=${userId}`, {});
  }

  async getContractExtractions(contractId: string): Promise<Record<string, unknown>> {
    return this.get(`/contracts/${contractId}/extractions`);
  }

  async getContractAuditLog(contractId: string): Promise<Record<string, unknown>> {
    return this.get(`/contracts/${contractId}/audit-log`);
  }

  async getHRContractPreviewStream(requestId: string): Promise<FetchResponse> {
    return this.streamFromL4a(`/hr/requests/${requestId}/contract-preview`, {});
  }
}

