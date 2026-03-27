/**
 * Typed API Client
 * Extends fetch-client with type-safe methods for L3 Gateway
 */

import { fetchFromGateway, postToGateway, postFormToGateway, postFormToGatewayWithProgress, putToGateway, patchToGateway, patchFormToGateway, deleteFromGateway, fetchFromGatewayPublic, postFormToGatewayPublic } from '../fetch-client';
import type {
  DashboardsResponse,
  DashboardResponse,
  UserProfileResponse,
  DataResponse,
  Role,
  RoleListResponse,
  RoleCreateRequest,
  RoleUpdateRequest,
  AssignPermissionsRequest,
  User,
  UserListResponse,
  UserUpdateRequest,
  AssignRoleToUserRequest,
  PermissionListResponse,
  DepartmentListResponse,
  WorkforceOfficeListWithRegionResponse,
  AuthMeResponse,
  RoleAssignmentRule,
  RoleAssignmentRuleListResponse,
  RoleAssignmentRuleCreateRequest,
  RoleAssignmentRuleUpdateRequest,
  JobDefinition,
  JobSchedule,
  JobRun,
  JobRunEvent,
  JobCapacity,
  JobDefinitionCreateRequest,
  JobDefinitionUpdateRequest,
  JobScheduleCreateRequest,
  JobScheduleUpdateRequest,
  JobRunTriggerRequest,
  JobListResponse,
  JobScheduleListResponse,
  JobRunListResponse,
  JobRunDetailResponse,
  WorkerCapacityResponse,
  Venue,
  VenueMapping,
  VenueManager,
  WorkforceOffice,
  VenueCreateRequest,
  VenueUpdateRequest,
  VenueMappingCreateRequest,
  VenueMappingUpdateRequest,
  VenueManagerAssignRequest,
  VenueListResponse,
  VenueMappingListResponse,
  VenueManagerListResponse,
  WorkforceOfficeListResponse,
  DashboardStats,
  EmployeeListResponse,
  SicknessListResponse,
  LeaveListResponse,
  PlanningDeploymentOffice,
  PlanningRecord,
  OfficeAnalyticsDescriptives,
  OutOfHoursRecord,
  EmployeeHoursAnalytics,
  ShiftsSummary,
  StabilityResponse,
  HRDataIssue,
  HRControlSummary,
  SessionListResponse,
  SessionListItem,
  SessionStatsResponse,
  FacilitiesMatrixRule,
  FacilitiesMatrixRuleCreateRequest,
  FacilitiesMatrixRuleUpdateRequest,
  FacilitiesVenueResponderAssignment,
  FacilitiesVenueResponderAssignmentUpsertRequest,
  FacilitiesTicketingMatrixOption,
  FacilitiesTicketCreateRequest,
  FacilitiesTicket,
  FacilitiesTicketApproveRequest,
  FacilitiesTicketListResponse,
  FacilitiesTicketRejectRequest,
  FacilitiesTicketUpdateRequest,
  FacilitiesTicketingVenueListResponse,
  FacilitiesOverviewAnalyticsResponse,
  FacilitiesSlaPerformanceResponse,
  PreventiveSchedule,
  PreventiveScheduleListResponse,
  PreventiveInstanceListResponse,
  PreventiveScheduleCreateRequest,
  PreventiveInstanceContext,
  PreventiveReviewQueueResponse,
  PreventiveInstanceSubmitRequest,
  PreventiveInstanceReviewRequest,
  FacilitiesTicketTimelineResponse,
  FacilitiesTicketMessage,
  FacilitiesTicketMessageCreateRequest,
  FacilitiesTicketInfoRequest,
  FacilitiesTicketInfoRequestCreateRequest,
  FacilitiesTicketInfoRequestAnswerRequest,
  FacilitiesVenueRolesResponse,
  FacilitiesUploadSessionCreateRequest,
  FacilitiesUploadSession,
  FacilitiesUploadSessionPart,
  FacilitiesUploadSessionCompleteResponse,
  HREmployeeRequest,
  HREmployeeRequestListResponse,
  HREmployeeRequestCreateRequest,
  HREmployeeType,
  HRSalaryMapping,
  HRSalaryMappingCreateRequest,
  HRContractTemplate,
  SignatureStatusResponse,
  HRFunctionMapping,
  HRRequestPermission,
  HRDashboardHeadcountItem,
  HRDashboardContractExpiryItem,
  HRDashboardOnboardingItem,
  HRDashboardSalaryItem,
  OnboardingValidateResponse,
  OnboardingSubmitResponse,
  OnboardingMetadataResponse,
} from './types';

const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';

function buildGatewayUrl(endpoint: string): string {
  return new URL(endpoint, GATEWAY_URL).toString();
}

async function putBinaryToGateway<T>(
  endpoint: string,
  body: Blob | ArrayBuffer | Uint8Array,
  headers: Record<string, string> = {}
): Promise<T> {
  const requestBody: Blob | ArrayBuffer =
    body instanceof Uint8Array
      ? (() => {
          const copied = new Uint8Array(body.byteLength);
          copied.set(body);
          return copied.buffer;
        })()
      : body;
  const response = await fetch(buildGatewayUrl(endpoint), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      ...headers,
    },
    body: requestBody,
    credentials: 'include',
  });
  if (!response.ok) {
    let detail = '';
    try {
      const parsed = await response.json().catch(() => null);
      if (parsed && typeof parsed === 'object') {
        if (typeof (parsed as { error?: unknown }).error === 'string') detail = (parsed as { error: string }).error;
        else if (typeof (parsed as { detail?: unknown }).detail === 'string') detail = (parsed as { detail: string }).detail;
        else if (typeof (parsed as { message?: unknown }).message === 'string') detail = (parsed as { message: string }).message;
      }
    } catch {
      // ignore parse errors for binary endpoints
    }
    const message = detail
      ? `API request failed: ${response.status} ${response.statusText} - ${detail}`
      : `API request failed: ${response.status} ${response.statusText}`;
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

/**
 * Dashboard API methods
 */
export const dashboardApi = {
  /**
   * Get all dashboards for the current user
   */
  async getAll(limit?: number, offset?: number): Promise<DashboardsResponse> {
    const params: Record<string, string> = {};
    if (limit !== undefined) params.limit = limit.toString();
    if (offset !== undefined) params.offset = offset.toString();
    
    return fetchFromGateway<DashboardsResponse>('/api/dashboards', { params });
  },

  /**
   * Get a single dashboard by ID
   */
  async getById(id: string): Promise<DashboardResponse> {
    return fetchFromGateway<DashboardResponse>(`/api/dashboards/${id}`);
  },

  /**
   * Create a new dashboard
   */
  async create(data: { name: string; description?: string; config?: Record<string, unknown> }): Promise<DashboardResponse> {
    return postToGateway<DashboardResponse>('/api/dashboards', data);
  },

  /**
   * Update a dashboard
   */
  async update(id: string, data: { name?: string; description?: string; config?: Record<string, unknown> }): Promise<DashboardResponse> {
    return putToGateway<DashboardResponse>(`/api/dashboards/${id}`, data);
  },

  /**
   * Delete a dashboard
   */
  async delete(id: string): Promise<void> {
    return deleteFromGateway<void>(`/api/dashboards/${id}`);
  },
};

/**
 * Auth API methods
 */
export const authApi = {
  /**
   * Get current user with full AccessProfile
   * Returns user info and complete RBAC profile (roles, permissions, scope)
   */
  async getMe(): Promise<AuthMeResponse> {
    return fetchFromGateway<AuthMeResponse>('/auth/me');
  },
};

/**
 * User API methods
 */
export const userApi = {
  /**
   * Get current user profile
   */
  async getProfile(): Promise<UserProfileResponse> {
    return fetchFromGateway<UserProfileResponse>('/api/users/profile');
  },

  /**
   * Update current user profile
   */
  async updateProfile(data: { name?: string; preferences?: Record<string, unknown> }): Promise<UserProfileResponse> {
    return putToGateway<UserProfileResponse>('/api/users/profile', data);
  },

  /**
   * Get all users (admin)
   */
  async getAll(filters?: { is_active?: boolean; search?: string; department_id?: number; department_key?: string; limit?: number; offset?: number }): Promise<UserListResponse> {
    const params: Record<string, string> = {};
    if (filters?.is_active !== undefined) params.is_active = filters.is_active.toString();
    if (filters?.search) params.search = filters.search;
    if (filters?.department_id !== undefined) params.department_id = filters.department_id.toString();
    if (filters?.department_key) params.department_key = filters.department_key;
    if (filters?.limit !== undefined) params.limit = filters.limit.toString();
    if (filters?.offset !== undefined) params.offset = filters.offset.toString();

    return fetchFromGateway<UserListResponse>('/api/admin/users', { params });
  },

  /**
   * Get a single user by ID (admin)
   */
  async getById(id: string): Promise<User> {
    return fetchFromGateway<User>(`/api/admin/users/${id}`);
  },

  /**
   * Update a user (admin)
   */
  async update(id: string, data: UserUpdateRequest): Promise<User> {
    return putToGateway<User>(`/api/admin/users/${id}`, data);
  },

  /**
   * Assign a role to a user (admin)
   */
  async assignRole(userId: string, data: AssignRoleToUserRequest): Promise<User> {
    return postToGateway<User>(`/api/admin/users/${userId}/roles`, data);
  },

  /**
   * Remove a role from a user (admin)
   */
  async removeRole(userId: string, roleId: number): Promise<User> {
    return deleteFromGateway<User>(`/api/admin/users/${userId}/roles/${roleId}`);
  },
};

/**
 * Data API methods
 */
export const dataApi = {
  /**
   * Get available data sources
   */
  async getSources(): Promise<{ data: string[] }> {
    return fetchFromGateway<{ data: string[] }>('/api/data/sources');
  },

  /**
   * Query data from a source
   */
  async query(source: string, filters?: Record<string, unknown>, limit?: number, offset?: number): Promise<DataResponse> {
    const params: Record<string, string> = { source };
    if (filters) params.filters = JSON.stringify(filters);
    if (limit !== undefined) params.limit = limit.toString();
    if (offset !== undefined) params.offset = offset.toString();
    
    return fetchFromGateway<DataResponse>('/api/data/query', { params });
  },
};

/**
 * RBAC API methods
 */
export const roleApi = {
  /**
   * Get all roles
   */
  async getAll(filters?: { department_id?: number; is_active?: boolean; search?: string; limit?: number; offset?: number }): Promise<RoleListResponse> {
    const params: Record<string, string> = {};
    if (filters?.department_id !== undefined) params.department_id = filters.department_id.toString();
    if (filters?.is_active !== undefined) params.is_active = filters.is_active.toString();
    if (filters?.search) params.search = filters.search;
    if (filters?.limit !== undefined) params.limit = filters.limit.toString();
    if (filters?.offset !== undefined) params.offset = filters.offset.toString();
    
    return fetchFromGateway<RoleListResponse>('/api/admin/roles', { params });
  },

  /**
   * Get a single role by ID
   */
  async getById(id: number): Promise<Role> {
    return fetchFromGateway<Role>(`/api/admin/roles/${id}`);
  },

  /**
   * Create a new role
   */
  async create(data: RoleCreateRequest): Promise<Role> {
    return postToGateway<Role>('/api/admin/roles', data);
  },

  /**
   * Update a role
   */
  async update(id: number, data: RoleUpdateRequest): Promise<Role> {
    return putToGateway<Role>(`/api/admin/roles/${id}`, data);
  },

  /**
   * Delete a role (soft delete)
   */
  async delete(id: number): Promise<void> {
    return deleteFromGateway<void>(`/api/admin/roles/${id}`);
  },

  /**
   * Assign permissions to a role
   */
  async assignPermissions(id: number, permissionIds: number[]): Promise<Role> {
    return postToGateway<Role>(`/api/admin/roles/${id}/permissions`, { permission_ids: permissionIds });
  },
};

export const permissionApi = {
  /**
   * Get all permissions
   */
  async getAll(filters?: { resource?: string; action?: string; search?: string; limit?: number; offset?: number }): Promise<PermissionListResponse> {
    const params: Record<string, string> = {};
    if (filters?.resource) params.resource = filters.resource;
    if (filters?.action) params.action = filters.action;
    if (filters?.search) params.search = filters.search;
    if (filters?.limit !== undefined) params.limit = filters.limit.toString();
    if (filters?.offset !== undefined) params.offset = filters.offset.toString();
    
    return fetchFromGateway<PermissionListResponse>('/api/admin/permissions', { params });
  },
};

export const departmentApi = {
  /**
   * Get all departments
   */
  async getAll(): Promise<DepartmentListResponse> {
    return fetchFromGateway<DepartmentListResponse>('/api/admin/departments');
  },
};

export const roleAssignmentRuleApi = {
  /**
   * Get all role assignment rules
   */
  async getAll(filters?: { role_id?: number; is_active?: boolean; limit?: number; offset?: number }): Promise<RoleAssignmentRuleListResponse> {
    const params: Record<string, string> = {};
    if (filters?.role_id !== undefined) params.role_id = filters.role_id.toString();
    if (filters?.is_active !== undefined) params.is_active = filters.is_active.toString();
    if (filters?.limit !== undefined) params.limit = filters.limit.toString();
    if (filters?.offset !== undefined) params.offset = filters.offset.toString();
    
    return fetchFromGateway<RoleAssignmentRuleListResponse>('/api/admin/role-assignment-rules', { params });
  },

  /**
   * Get a single rule by ID
   */
  async getById(id: number): Promise<RoleAssignmentRule> {
    return fetchFromGateway<RoleAssignmentRule>(`/api/admin/role-assignment-rules/${id}`);
  },

  /**
   * Create a new rule
   */
  async create(data: RoleAssignmentRuleCreateRequest): Promise<RoleAssignmentRule> {
    return postToGateway<RoleAssignmentRule>('/api/admin/role-assignment-rules', data);
  },

  /**
   * Update a rule
   */
  async update(id: number, data: RoleAssignmentRuleUpdateRequest): Promise<RoleAssignmentRule> {
    return putToGateway<RoleAssignmentRule>(`/api/admin/role-assignment-rules/${id}`, data);
  },

  /**
   * Delete a rule
   */
  async delete(id: number): Promise<void> {
    return deleteFromGateway<void>(`/api/admin/role-assignment-rules/${id}`);
  },
};

/**
 * Job Control API methods
 */
export const jobControlApi = {
  /**
   * Jobs (Definitions)
   */
  jobs: {
    async getAll(filters?: { search?: string; is_enabled?: boolean; limit?: number; offset?: number }): Promise<JobListResponse> {
      const params: Record<string, string> = {};
      if (filters?.search) params.search = filters.search;
      if (filters?.is_enabled !== undefined) params.is_enabled = filters.is_enabled.toString();
      if (filters?.limit !== undefined) params.limit = filters.limit.toString();
      if (filters?.offset !== undefined) params.offset = filters.offset.toString();
      return fetchFromGateway<JobListResponse>('/api/admin/job-control/jobs', { params });
    },
    async getById(id: string): Promise<JobDefinition> {
      return fetchFromGateway<JobDefinition>(`/api/admin/job-control/jobs/${id}`);
    },
    async create(data: JobDefinitionCreateRequest): Promise<JobDefinition> {
      return postToGateway<JobDefinition>('/api/admin/job-control/jobs', data);
    },
    async update(id: string, data: JobDefinitionUpdateRequest): Promise<JobDefinition> {
      return putToGateway<JobDefinition>(`/api/admin/job-control/jobs/${id}`, data);
    },
    async delete(id: string): Promise<void> {
      return deleteFromGateway<void>(`/api/admin/job-control/jobs/${id}`);
    },
    async runNow(id: string, data?: JobRunTriggerRequest): Promise<JobRun> {
      return postToGateway<JobRun>(`/api/admin/job-control/jobs/${id}/run`, data || {});
    },
  },

  /**
   * Schedules
   */
  schedules: {
    async getAll(filters?: { job_definition_id?: string; is_enabled?: boolean; limit?: number; offset?: number }): Promise<JobScheduleListResponse> {
      const params: Record<string, string> = {};
      if (filters?.job_definition_id) params.job_definition_id = filters.job_definition_id;
      if (filters?.is_enabled !== undefined) params.is_enabled = filters.is_enabled.toString();
      if (filters?.limit !== undefined) params.limit = filters.limit.toString();
      if (filters?.offset !== undefined) params.offset = filters.offset.toString();
      return fetchFromGateway<JobScheduleListResponse>('/api/admin/job-control/schedules', { params });
    },
    async getById(id: string): Promise<JobSchedule> {
      return fetchFromGateway<JobSchedule>(`/api/admin/job-control/schedules/${id}`);
    },
    async create(data: JobScheduleCreateRequest): Promise<JobSchedule> {
      return postToGateway<JobSchedule>('/api/admin/job-control/schedules', data);
    },
    async update(id: string, data: JobScheduleUpdateRequest): Promise<JobSchedule> {
      return putToGateway<JobSchedule>(`/api/admin/job-control/schedules/${id}`, data);
    },
    async delete(id: string): Promise<void> {
      return deleteFromGateway<void>(`/api/admin/job-control/schedules/${id}`);
    },
    async triggerNow(id: string): Promise<JobRun> {
      return postToGateway<JobRun>(`/api/admin/job-control/schedules/${id}/trigger`, {});
    },
  },

  /**
   * Runs (Execution History)
   */
  runs: {
    async getAll(filters?: {
      status?: string;
      job_definition_id?: string;
      triggered_by?: string;
      time_window?: string;
      search?: string;
      limit?: number;
      offset?: number;
    }): Promise<JobRunListResponse> {
      const params: Record<string, string> = {};
      if (filters?.status) params.status = filters.status;
      if (filters?.job_definition_id) params.job_definition_id = filters.job_definition_id;
      if (filters?.triggered_by) params.triggered_by = filters.triggered_by;
      if (filters?.time_window) params.time_window = filters.time_window;
      if (filters?.search) params.search = filters.search;
      if (filters?.limit !== undefined) params.limit = filters.limit.toString();
      if (filters?.offset !== undefined) params.offset = filters.offset.toString();
      return fetchFromGateway<JobRunListResponse>('/api/admin/job-control/runs', { params });
    },
    async getById(id: string): Promise<JobRunDetailResponse> {
      return fetchFromGateway<JobRunDetailResponse>(`/api/admin/job-control/runs/${id}`);
    },
    async retry(id: string): Promise<JobRun> {
      return postToGateway<JobRun>(`/api/admin/job-control/runs/${id}/retry`, {});
    },
    async cancel(id: string): Promise<void> {
      return postToGateway<void>(`/api/admin/job-control/runs/${id}/cancel`, {});
    },
  },

  /**
   * Capacity
   */
  capacity: {
    async get(): Promise<JobCapacity> {
      return fetchFromGateway<JobCapacity>('/api/admin/job-control/capacity');
    },
    async update(data: Partial<JobCapacity>): Promise<JobCapacity> {
      return putToGateway<JobCapacity>('/api/admin/job-control/capacity', data);
    },
    async getWorkers(): Promise<WorkerCapacityResponse> {
      return fetchFromGateway<WorkerCapacityResponse>('/api/admin/job-control/capacity/workers');
    },
  },
};

/**
 * Venue Management API methods
 */
export const venueApi = {
  /**
   * Venues
   */
  venues: {
    async getAll(filters?: {
      search?: string;
      is_active?: boolean;
      country_code?: string;
      region?: string;
      limit?: number;
      offset?: number;
    }): Promise<VenueListResponse> {
      const params: Record<string, string> = {};
      if (filters?.search) params.search = filters.search;
      if (filters?.is_active !== undefined) params.is_active = filters.is_active.toString();
      if (filters?.country_code) params.country_code = filters.country_code;
      if (filters?.region) params.region = filters.region;
      if (filters?.limit !== undefined) params.limit = filters.limit.toString();
      if (filters?.offset !== undefined) params.offset = filters.offset.toString();
      return fetchFromGateway<VenueListResponse>('/api/admin/venues', { params });
    },
    async getById(id: string): Promise<Venue> {
      return fetchFromGateway<Venue>(`/api/admin/venues/${id}`);
    },
    async create(data: VenueCreateRequest): Promise<Venue> {
      return postToGateway<Venue>('/api/admin/venues', data);
    },
    async update(id: string, data: VenueUpdateRequest): Promise<Venue> {
      return putToGateway<Venue>(`/api/admin/venues/${id}`, data);
    },
    async delete(id: string): Promise<void> {
      return deleteFromGateway<void>(`/api/admin/venues/${id}`);
    },
  },

  /**
   * Venue Mappings
   */
  mappings: {
    async getAll(venueId: string): Promise<VenueMappingListResponse> {
      return fetchFromGateway<VenueMappingListResponse>(`/api/admin/venues/${venueId}/mappings`);
    },
    async create(venueId: string, data: VenueMappingCreateRequest): Promise<VenueMapping> {
      return postToGateway<VenueMapping>(`/api/admin/venues/${venueId}/mappings`, data);
    },
    async update(venueId: string, mappingId: string, data: VenueMappingUpdateRequest): Promise<VenueMapping> {
      return putToGateway<VenueMapping>(`/api/admin/venues/${venueId}/mappings/${mappingId}`, data);
    },
    async delete(venueId: string, mappingId: string): Promise<void> {
      return deleteFromGateway<void>(`/api/admin/venues/${venueId}/mappings/${mappingId}`);
    },
  },

  /**
   * Venue Managers
   */
  managers: {
    async getAll(venueId: string, managerType?: string): Promise<VenueManagerListResponse> {
      const params: Record<string, string> = {};
      if (managerType) params.manager_type = managerType;
      return fetchFromGateway<VenueManagerListResponse>(`/api/admin/venues/${venueId}/managers`, { params });
    },
    async assign(venueId: string, data: VenueManagerAssignRequest): Promise<VenueManagerListResponse> {
      return postToGateway<VenueManagerListResponse>(`/api/admin/venues/${venueId}/managers`, data);
    },
    async remove(venueId: string, userId: string, managerType: string): Promise<void> {
      return deleteFromGateway<void>(`/api/admin/venues/${venueId}/managers/${userId}/${managerType}`);
    },
  },

  /**
   * Workforce Offices (for mapping dropdown)
   */
  workforceOffices: {
    async getAll(filters?: {
      source_system?: string;
      search?: string;
      limit?: number;
      offset?: number;
    }): Promise<WorkforceOfficeListResponse> {
      const params: Record<string, string> = {};
      if (filters?.source_system) params.source_system = filters.source_system;
      if (filters?.search) params.search = filters.search;
      if (filters?.limit !== undefined) params.limit = filters.limit.toString();
      if (filters?.offset !== undefined) params.offset = filters.offset.toString();
      return fetchFromGateway<WorkforceOfficeListResponse>('/api/admin/workforce/offices', { params });
    },
  },

  /**
   * Aggregator venue codes (for mapping dropdown)
   */
  aggregatorVenues: {
    async getAll(): Promise<{
      venues: Array<{ venue_code: string; venue_name: string; venue_city: string; country_code: string }>;
      total: number;
    }> {
      return fetchFromGateway('/api/admin/aggregator/venues');
    },
  },

  /**
   * LucaNet organisations (for mapping dropdown)
   */
  lucanetOrganisations: {
    async getAll(): Promise<{
      organisations: Array<{
        OrganisationElementID: number;
        OrganisationElementName: string;
        AccountingOrConsolidationArea: string;
        SourceType: string;
        DefaultTransactionCurrency: string;
      }>;
      total: number;
    }> {
      return fetchFromGateway('/api/admin/lucanet/organisations');
    },
  },

  /**
   * Bureau de Wit locations (for mapping dropdown)
   */
  bdwLocations: {
    async getAll(): Promise<{
      locations: Array<{ location_id: number; location_name: string | null; city: string | null; last_audit_date: string | null; audit_count: number }>;
      total: number;
    }> {
      return fetchFromGateway('/api/admin/bdw/locations');
    },
  },

  /**
   * SpendCloud administrations (for mapping dropdown — bookkeeping venues)
   */
  spendcloudAdministrations: {
    async getAll(): Promise<{
      data: Array<{ administration_id: string; source_id: string; number: string; export_number?: string | null; name: string }>;
      count: number;
    }> {
      const res = await fetchFromGateway<{ data: Array<{ administration_id: string; source_id: string; number: string; export_number?: string; name: string }>; count: number }>('/api/invoices/spendcloud/administrations');
      return { data: res?.data ?? [], count: res?.count ?? 0 };
    },
  },

  /**
   * Exact Online divisions (for mapping dropdown — bookkeeping divisions)
   */
  exactDivisions: {
    async getAll(): Promise<{
      data: Array<{ division_id: string; source_id: number; division_code: number; division_name?: string | null; description?: string | null; country?: string | null; currency?: string | null; status?: number | null }>;
      count: number;
    }> {
      const res = await fetchFromGateway<{ data: Array<{ division_id: string; source_id: number; division_code: number; division_name?: string; description?: string; country?: string; currency?: string; status?: number }>; count: number }>('/api/invoices/exact/divisions');
      return { data: res?.data ?? [], count: res?.count ?? 0 };
    },
  },
};

/**
 * Workforce Dashboard API methods
 */
export const workforceApi = {
  /**
   * Get dashboard statistics
   */
  async getDashboardStats(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<DashboardStats> {
    const params: Record<string, string> = {
      start_date: startDate,
      end_date: endDate,
    };
    if (officeId) params.office_id = officeId;
    
    return fetchFromGateway<DashboardStats>('/api/workforce/dashboard/stats', { params });
  },

  /**
   * Get list of employees.
   * Use activeAsOfDate for "active in service as of [date]" (same as dashboard KPI); omit for start/end range or activeOnly.
   */
  async getEmployees(
    startDate?: string,
    endDate?: string,
    limit?: number,
    offset?: number,
    officeId?: string,
    activeOnly?: boolean,
    activeAsOfDate?: string
  ): Promise<EmployeeListResponse> {
    const params: Record<string, string> = {};
    if (activeAsOfDate) {
      params.active_as_of_date = activeAsOfDate;
    } else {
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (activeOnly) params.active_only = 'true';
    }
    if (limit !== undefined) params.limit = limit.toString();
    if (offset !== undefined) params.offset = offset.toString();
    if (officeId) params.office_id = officeId;

    return fetchFromGateway<EmployeeListResponse>('/api/workforce/employees', { params });
  },

  /**
   * Get list of departments with employee counts
   */
  async getDepartments(officeId?: string): Promise<DepartmentListResponse> {
    const params: Record<string, string> = {};
    if (officeId) params.office_id = officeId;
    
    return fetchFromGateway<DepartmentListResponse>('/api/workforce/departments', { params });
  },

  /**
   * Get list of offices in scope with name and region (for dashboard grouping)
   */
  async getOffices(officeId?: string): Promise<WorkforceOfficeListWithRegionResponse> {
    const params: Record<string, string> = {};
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<WorkforceOfficeListWithRegionResponse>('/api/workforce/offices', { params });
  },

  /**
   * Get list of sickness records
   */
  async getSickness(
    startDate: string,
    endDate: string,
    activeOnly?: boolean,
    officeId?: string
  ): Promise<SicknessListResponse> {
    const params: Record<string, string> = {
      start_date: startDate,
      end_date: endDate,
    };
    if (activeOnly) params.active_only = 'true';
    if (officeId) params.office_id = officeId;
    
    return fetchFromGateway<SicknessListResponse>('/api/workforce/sickness', { params });
  },

  /**
   * Get list of leave records
   */
  async getLeave(
    startDate?: string,
    endDate?: string,
    status?: 'pending' | 'approved' | 'rejected',
    officeId?: string
  ): Promise<LeaveListResponse> {
    const params: Record<string, string> = {};
    if (startDate) params.start_date = startDate;
    if (endDate) params.end_date = endDate;
    if (status) params.status = status;
    if (officeId) params.office_id = officeId;
    
    return fetchFromGateway<LeaveListResponse>('/api/workforce/leave', { params });
  },

  /**
   * Planning & Deployment analytics: planned vs worked hours per office.
   * For multi-range matrix views, use getPlanningDeploymentDaily() instead.
   */
  async getPlanningDeployment(startDate: string, endDate: string): Promise<PlanningDeploymentOffice[]> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    return fetchFromGateway<PlanningDeploymentOffice[]>('/api/workforce/planning-deployment', { params });
  },

  /**
   * Planning records in date range (used for compliance roster coverage)
   */
  async getPlanning(startDate: string, endDate: string, officeId?: string): Promise<{ planning: PlanningRecord[]; total: number }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{ planning: PlanningRecord[]; total: number }>('/api/workforce/planning', { params });
  },

  /**
   * Descriptives: office-level analytics (out-of-hours %, avg hours/employee)
   */
  async getAnalyticsOffices(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<{ offices: OfficeAnalyticsDescriptives[]; total: number }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{ offices: OfficeAnalyticsDescriptives[]; total: number }>(
      '/api/workforce/analytics/offices',
      { params }
    );
  },

  /**
   * Productivity: per-office total revenue from Nostradamus summaries.
   * For multi-range matrix views, use getAnalyticsSummariesDaily() instead.
   */
  async getAnalyticsSummaries(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<{ summaries: Array<{ office_id: string; total_turnover: number }> }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{ summaries: Array<{ office_id: string; total_turnover: number }> }>(
      '/api/workforce/analytics/summaries',
      { params }
    );
  },

  /**
   * Productivity: per-office prognosis turnover (for actual/prognosis benchmark).
   * For multi-range matrix views, use getAnalyticsPrognosisSummariesDaily() instead.
   */
  async getAnalyticsPrognosisSummaries(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<{ summaries: Array<{ office_id: string; total_prognosis_turnover: number }> }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{ summaries: Array<{ office_id: string; total_prognosis_turnover: number }> }>(
      '/api/workforce/analytics/prognosis-summaries',
      { params }
    );
  },

  // --- Daily batch endpoints (single call → full date range) ---

  async getAnalyticsSummariesDaily(
    startDate: string,
    endDate: string,
  ): Promise<Array<{ date: string; office_id: string; total_turnover: number }>> {
    return fetchFromGateway<Array<{ date: string; office_id: string; total_turnover: number }>>(
      '/api/workforce/analytics/summaries/daily',
      { params: { start_date: startDate, end_date: endDate } }
    );
  },

  async getAnalyticsPrognosisSummariesDaily(
    startDate: string,
    endDate: string,
  ): Promise<Array<{ date: string; office_id: string; total_prognosis_turnover: number }>> {
    return fetchFromGateway<Array<{ date: string; office_id: string; total_prognosis_turnover: number }>>(
      '/api/workforce/analytics/prognosis-summaries/daily',
      { params: { start_date: startDate, end_date: endDate } }
    );
  },

  async getPlanningDeploymentDaily(
    startDate: string,
    endDate: string,
  ): Promise<Array<{
    date: string; office_id: string; office_name: string; accountant_id?: string;
    total_planned_hours: number; stagiaire_hours: number; sick_hours: number; leave_hours: number;
    standby_hours?: number; adjusted_planned_hours: number; total_worked_hours: number;
    planned_personnel_costs: number; standby_personnel_costs?: number;
  }>> {
    return fetchFromGateway('/api/workforce/planning-deployment/daily', {
      params: { start_date: startDate, end_date: endDate },
    });
  },

  async getActualPersonnelCostsDaily(
    startDate: string,
    endDate: string,
  ): Promise<Array<{
    date: string; office_id: string; accountant_id?: string;
    actual_personnel_costs: number; actual_worked_hours: number;
    stagiaire_hours: number; sick_hours: number; leave_hours: number; adjusted_worked_hours: number;
  }>> {
    return fetchFromGateway('/api/workforce/analytics/actual-personnel-costs/daily', {
      params: { start_date: startDate, end_date: endDate },
    });
  },

  /**
   * Descriptives: records before 09:00 or after 18:00
   */
  async getAnalyticsOutOfHours(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<{ records: OutOfHoursRecord[]; total: number }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{ records: OutOfHoursRecord[]; total: number }>(
      '/api/workforce/analytics/out-of-hours',
      { params }
    );
  },

  /**
   * Descriptives: per-employee total hours and out-of-hours activity
   */
  async getAnalyticsEmployeeHours(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<{ employees: EmployeeHoursAnalytics[]; total: number }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{ employees: EmployeeHoursAnalytics[]; total: number }>(
      '/api/workforce/analytics/employee-hours',
      { params }
    );
  },

  /**
   * Descriptives: total shifts and total hours in period
   */
  async getAnalyticsShiftsSummary(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<ShiftsSummary> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<ShiftsSummary>('/api/workforce/analytics/shifts-summary', { params });
  },

  /**
   * Personnel stability: churn = (left in period / avg employees) × 100 over [startDate, endDate].
   */
  async getAnalyticsStability(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<StabilityResponse> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<StabilityResponse>('/api/workforce/analytics/stability', { params });
  },

  /** Administration & HR: data quality issues for active employees as of endDate */
  async getAnalyticsHrIssues(endDate: string, officeId?: string): Promise<HRDataIssue[]> {
    const params: Record<string, string> = { end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<HRDataIssue[]>('/api/workforce/analytics/hr-issues', { params });
  },

  /** Administration & HR: per-office completeness summary */
  async getAnalyticsHrControlSummary(endDate: string, officeId?: string): Promise<HRControlSummary[]> {
    const params: Record<string, string> = { end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<HRControlSummary[]>('/api/workforce/analytics/hr-control-summary', { params });
  },
  async getBudgetPrognosis(startDate: string, endDate: string, officeId?: string): Promise<BudgetPrognosisData> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<BudgetPrognosisData>('/api/workforce/analytics/budget-prognosis', { params });
  },
  /**
   * Actual personnel costs per office (single range).
   * For multi-range matrix views, use getActualPersonnelCostsDaily() instead.
   */
  async getActualPersonnelCosts(startDate: string, endDate: string): Promise<{
    actual_personnel_costs: Record<string, number>;
    actual_worked_hours: Record<string, { total: number; stagiaire: number; sick: number; leave: number; adjusted: number }>;
  }> {
    const params: Record<string, string> = { start_date: startDate, end_date: endDate };
    return fetchFromGateway<{
      actual_personnel_costs: Record<string, number>;
      actual_worked_hours: Record<string, { total: number; stagiaire: number; sick: number; leave: number; adjusted: number }>;
    }>('/api/workforce/analytics/actual-personnel-costs', { params });
  },
  async getCumulativeBalances(officeId?: string): Promise<{
    data: Array<{
      id: string;
      employee_id: string;
      office_id: string;
      period: string;
      cumm_over_hours: number;
      cumm_holiday_hours: number;
      cumm_compensation_hours: number;
      office_name: string;
      accountant_id: string | null;
      personnel_number: string | null;
    }>;
    total: number;
  }> {
    const params: Record<string, string> = {};
    if (officeId) params.office_id = officeId;
    return fetchFromGateway<{
      data: Array<{
        id: string;
        employee_id: string;
        office_id: string;
        period: string;
        cumm_over_hours: number;
        cumm_holiday_hours: number;
        cumm_compensation_hours: number;
        office_name: string;
        accountant_id: string | null;
        personnel_number: string | null;
      }>;
      total: number;
    }>('/api/workforce/analytics/cumulative-balances', { params });
  },
  async resolveEmployeeExportNames(sourceKeys: string[]): Promise<{
    names: Record<string, { first_name?: string; insertion?: string; last_name?: string }>;
  }> {
    return postToGateway<{
      names: Record<string, { first_name?: string; insertion?: string; last_name?: string }>;
    }>('/api/workforce/employees/resolve-export-names', { source_keys: sourceKeys });
  },
};

/** Kanban API (boards, streams, tasks) – L3 → L4a → kanban schema */
export interface KanbanBoard {
  board_id: string;
  department_key: string;
  name: string;
  slug: string | null;
  column_ids: string;
  column_labels: string | null;
  is_active: boolean;
}

export interface KanbanStream {
  stream_id: number;
  board_id: string;
  stream_key: string;
  label: string;
  sort_order: number;
}

export interface KanbanTask {
  task_id: string;
  board_id: string;
  task_type: string;
  parent_task_id: string | null;
  stream_key: string;
  column_id: string;
  title: string;
  context_subtitle: string | null;
  owner_user_id: string | null;
  assignee_user_id: string | null;
  due_date: string | null;
  priority: string;
  blocked: boolean;
  recurrence: string;
  /** Full recurrence rule (anchors, interval, end condition). JSON object when present. */
  recurrence_rule?: unknown;
  /** When set, this task is an instance of the series; points to the template task. */
  recurrence_series_id?: string | null;
  /** For instance tasks: the occurrence date (YYYY-MM-DD). */
  occurrence_date?: string | null;
  /** For instance subtasks: the template subtask this was generated from. */
  template_task_id?: string | null;
  linked_objects: string | null;
  created_at: string;
  updated_at: string;
  batch_id: string | null;
  vendor: string | null;
  amount: string | null;
  pay_period: string | null;
  owner_display_name?: string | null;
  assignee_display_name?: string | null;
}

export const kanbanApi = {
  /** Get board for the given department (e.g. 'finance' | 'it-development'). Omit for default board. */
  getBoard: (departmentKey?: string) =>
    departmentKey
      ? fetchFromGateway<KanbanBoard>(`/api/kanban/board?department=${encodeURIComponent(departmentKey)}`)
      : fetchFromGateway<KanbanBoard>('/api/kanban/board'),
  getStreams: (boardId: string) => fetchFromGateway<KanbanStream[]>(`/api/kanban/boards/${boardId}/streams`),
  createStream: (boardId: string, data: { stream_key: string; label: string }) =>
    postToGateway<KanbanStream>(`/api/kanban/boards/${boardId}/streams`, data),
  deleteStream: (boardId: string, streamId: number) =>
    deleteFromGateway<void>(`/api/kanban/boards/${boardId}/streams/${streamId}`),
  getTasks: (boardId: string) => fetchFromGateway<KanbanTask[]>(`/api/kanban/boards/${boardId}/tasks`),
  createTask: (boardId: string, data: Record<string, unknown>) =>
    postToGateway<KanbanTask>(`/api/kanban/boards/${boardId}/tasks`, data),
  updateTask: (taskId: string, data: Record<string, unknown>) =>
    patchToGateway<KanbanTask>(`/api/kanban/tasks/${taskId}`, data),
  deleteTask: (
    taskId: string,
    options?: { futureOnly?: boolean; currentOnly?: boolean }
  ) => {
    const params = new URLSearchParams()
    if (options?.futureOnly) params.append('future_only', 'true')
    if (options?.currentOnly) params.append('current_only', 'true')
    const suffix = params.toString() ? `?${params.toString()}` : ''
    return deleteFromGateway<void>(`/api/kanban/tasks/${taskId}${suffix}`)
  },
  /** Create instance rows for a recurring project (template). Returns created instance tasks. */
  generateRecurrenceInstances: (boardId: string, taskId: string, monthsAhead?: number) =>
    postToGateway<KanbanTask[]>(
      `/api/kanban/boards/${boardId}/tasks/${taskId}/generate-recurrence-instances?months_ahead=${monthsAhead ?? 24}`,
      {}
    ),
};

/**
 * Facilities Matrix API (L3 /api/facilities/matrix/rules)
 */
export const facilitiesMatrixApi = {
  getRules(filters?: {
    category_key?: string;
    sub_category_key?: string;
    requirement_key?: string;
    is_active?: boolean;
  }): Promise<FacilitiesMatrixRule[]> {
    const params: Record<string, string> = {};
    if (filters?.category_key) params.category_key = filters.category_key;
    if (filters?.sub_category_key) params.sub_category_key = filters.sub_category_key;
    if (filters?.requirement_key) params.requirement_key = filters.requirement_key;
    if (filters?.is_active !== undefined) params.is_active = filters.is_active.toString();
    return fetchFromGateway<FacilitiesMatrixRule[]>('/api/facilities/matrix/rules', { params });
  },
  createRule(data: FacilitiesMatrixRuleCreateRequest): Promise<FacilitiesMatrixRule> {
    return postToGateway<FacilitiesMatrixRule>('/api/facilities/matrix/rules', data);
  },
  updateRule(matrixRuleId: string, data: FacilitiesMatrixRuleUpdateRequest): Promise<FacilitiesMatrixRule> {
    return patchToGateway<FacilitiesMatrixRule>(`/api/facilities/matrix/rules/${matrixRuleId}`, data);
  },
  deleteRule(matrixRuleId: string): Promise<void> {
    return deleteFromGateway<void>(`/api/facilities/matrix/rules/${matrixRuleId}`);
  },
  listVenueResponderAssignments(filters?: {
    venue_id?: string;
    resolver_queue?: 'internal_td_queue' | 'external_expert_queue';
    is_active?: boolean;
  }): Promise<FacilitiesVenueResponderAssignment[]> {
    const params: Record<string, string> = {};
    if (filters?.venue_id) params.venue_id = filters.venue_id;
    if (filters?.resolver_queue) params.resolver_queue = filters.resolver_queue;
    if (filters?.is_active !== undefined) params.is_active = String(filters.is_active);
    return fetchFromGateway<FacilitiesVenueResponderAssignment[]>('/api/facilities/matrix/venue-responder-assignments', { params });
  },
  upsertVenueResponderAssignment(
    data: FacilitiesVenueResponderAssignmentUpsertRequest
  ): Promise<FacilitiesVenueResponderAssignment> {
    return postToGateway<FacilitiesVenueResponderAssignment>('/api/facilities/matrix/venue-responder-assignments', data);
  },
  deleteVenueResponderAssignment(assignmentId: string): Promise<void> {
    return deleteFromGateway<void>(`/api/facilities/matrix/venue-responder-assignments/${assignmentId}`);
  },
};

/**
 * Facilities Ticketing helpers (selection endpoints)
 */
export const facilitiesTicketingApi = {
  getAccessibleVenues(): Promise<FacilitiesTicketingVenueListResponse> {
    return fetchFromGateway<FacilitiesTicketingVenueListResponse>('/api/facilities/ticketing/venues');
  },
  getMatrixOptions(): Promise<FacilitiesTicketingMatrixOption[]> {
    return fetchFromGateway<FacilitiesTicketingMatrixOption[]>('/api/facilities/ticketing/matrix-options');
  },
  listTickets(filters?: {
    venue_id?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<FacilitiesTicketListResponse> {
    const params: Record<string, string> = {};
    if (filters?.venue_id) params.venue_id = filters.venue_id;
    if (filters?.status) params.status = filters.status;
    if (filters?.limit !== undefined) params.limit = String(filters.limit);
    if (filters?.offset !== undefined) params.offset = String(filters.offset);
    return fetchFromGateway<FacilitiesTicketListResponse>('/api/facilities/tickets', { params });
  },
  getOverviewAnalytics(filters: {
    start_date: string;
    end_date: string;
    as_of_date?: string;
    venue_id?: string;
    region?: string;
    top_n?: number;
  }): Promise<FacilitiesOverviewAnalyticsResponse> {
    const params: Record<string, string> = {
      start_date: filters.start_date,
      end_date: filters.end_date,
    };
    if (filters.as_of_date) params.as_of_date = filters.as_of_date;
    if (filters.venue_id) params.venue_id = filters.venue_id;
    if (filters.region) params.region = filters.region;
    if (filters.top_n !== undefined) params.top_n = String(filters.top_n);
    return fetchFromGateway<FacilitiesOverviewAnalyticsResponse>('/api/facilities/analytics/overview', { params });
  },
  getSlaPerformanceAnalytics(filters: {
    start_date: string;
    end_date: string;
    as_of_date?: string;
    venue_id?: string;
    region?: string;
  }): Promise<FacilitiesSlaPerformanceResponse> {
    const params: Record<string, string> = {
      start_date: filters.start_date,
      end_date: filters.end_date,
    };
    if (filters.as_of_date) params.as_of_date = filters.as_of_date;
    if (filters.venue_id) params.venue_id = filters.venue_id;
    if (filters.region) params.region = filters.region;
    return fetchFromGateway<FacilitiesSlaPerformanceResponse>('/api/facilities/analytics/sla-performance', { params });
  },
  createTicket(data: FacilitiesTicketCreateRequest): Promise<FacilitiesTicket> {
    return postToGateway<FacilitiesTicket>('/api/facilities/tickets', data);
  },
  createTicketWithIssueAttachmentFile(
    data: {
      venue_id: string;
      matrix_rule_id: string;
      matrix_rule_ids?: string[];
      description: string;
      issue_attachment_files?: File[];
    }
  ): Promise<FacilitiesTicket> {
    const formData = new FormData();
    formData.append('venue_id', data.venue_id);
    formData.append('matrix_rule_id', data.matrix_rule_id);
    (data.matrix_rule_ids ?? []).forEach((ruleId) => formData.append('matrix_rule_ids', ruleId));
    formData.append('description', data.description);
    (data.issue_attachment_files ?? []).forEach((file) =>
      formData.append('issue_attachment_files', file, file.name)
    );
    return postFormToGateway<FacilitiesTicket>('/api/facilities/tickets', formData);
  },
  updateTicket(ticketId: string, data: FacilitiesTicketUpdateRequest): Promise<FacilitiesTicket> {
    return patchToGateway<FacilitiesTicket>(`/api/facilities/tickets/${ticketId}`, data);
  },
  updateTicketWithMaterialFiles(
    ticketId: string,
    data: {
      workflow_action: 'materials_ordered';
      planned_for_date?: string;
      material_order_expected_delivery_date: string;
      material_order_details: string;
      material_order_confirmation_file: File;
      material_order_invoice_file: File;
    }
  ): Promise<FacilitiesTicket> {
    const formData = new FormData();
    formData.append('workflow_action', data.workflow_action);
    if (data.planned_for_date) {
      formData.append('planned_for_date', data.planned_for_date);
    }
    formData.append('material_order_expected_delivery_date', data.material_order_expected_delivery_date);
    formData.append('material_order_details', data.material_order_details);
    formData.append('material_order_confirmation_file', data.material_order_confirmation_file, data.material_order_confirmation_file.name);
    formData.append('material_order_invoice_file', data.material_order_invoice_file, data.material_order_invoice_file.name);
    return patchFormToGateway<FacilitiesTicket>(`/api/facilities/tickets/${ticketId}`, formData);
  },
  getTicketTimeline(ticketId: string): Promise<FacilitiesTicketTimelineResponse> {
    return fetchFromGateway<FacilitiesTicketTimelineResponse>(`/api/facilities/tickets/${ticketId}/timeline`);
  },
  listTicketMessages(ticketId: string): Promise<FacilitiesTicketMessage[]> {
    return fetchFromGateway<FacilitiesTicketMessage[]>(`/api/facilities/tickets/${ticketId}/messages`);
  },
  createTicketMessage(ticketId: string, data: FacilitiesTicketMessageCreateRequest): Promise<FacilitiesTicketMessage> {
    return postToGateway<FacilitiesTicketMessage>(`/api/facilities/tickets/${ticketId}/messages`, data);
  },
  listTicketInfoRequests(ticketId: string): Promise<FacilitiesTicketInfoRequest[]> {
    return fetchFromGateway<FacilitiesTicketInfoRequest[]>(`/api/facilities/tickets/${ticketId}/info-requests`);
  },
  createTicketInfoRequest(
    ticketId: string,
    data: FacilitiesTicketInfoRequestCreateRequest
  ): Promise<FacilitiesTicketInfoRequest> {
    return postToGateway<FacilitiesTicketInfoRequest>(`/api/facilities/tickets/${ticketId}/info-requests`, data);
  },
  createTicketInfoRequestWithAttachmentFile(
    ticketId: string,
    data: {
      question: string;
      target_user_id?: string;
      attachment_file?: File | null;
    }
  ): Promise<FacilitiesTicketInfoRequest> {
    const formData = new FormData();
    formData.append('question', data.question);
    if (data.target_user_id) formData.append('target_user_id', data.target_user_id);
    if (data.attachment_file) {
      formData.append('attachment_file', data.attachment_file, data.attachment_file.name);
    }
    return postFormToGateway<FacilitiesTicketInfoRequest>(`/api/facilities/tickets/${ticketId}/info-requests`, formData);
  },
  answerTicketInfoRequest(
    ticketId: string,
    infoRequestId: string,
    data: FacilitiesTicketInfoRequestAnswerRequest
  ): Promise<FacilitiesTicketInfoRequest> {
    return postToGateway<FacilitiesTicketInfoRequest>(
      `/api/facilities/tickets/${ticketId}/info-requests/${infoRequestId}/answer`,
      data
    );
  },
  answerTicketInfoRequestWithAttachmentFile(
    ticketId: string,
    infoRequestId: string,
    data: {
      answer: string;
      close?: boolean;
      attachment_file?: File | null;
    }
  ): Promise<FacilitiesTicketInfoRequest> {
    const formData = new FormData();
    formData.append('answer', data.answer);
    formData.append('close', String(data.close ?? true));
    if (data.attachment_file) {
      formData.append('attachment_file', data.attachment_file, data.attachment_file.name);
    }
    return postFormToGateway<FacilitiesTicketInfoRequest>(
      `/api/facilities/tickets/${ticketId}/info-requests/${infoRequestId}/answer`,
      formData
    );
  },
  createMediaUploadSession(data: FacilitiesUploadSessionCreateRequest): Promise<FacilitiesUploadSession> {
    return postToGateway<FacilitiesUploadSession>('/api/facilities/media/upload-sessions', data);
  },
  getMediaUploadSession(sessionId: string): Promise<FacilitiesUploadSession> {
    return fetchFromGateway<FacilitiesUploadSession>(`/api/facilities/media/upload-sessions/${sessionId}`);
  },
  uploadMediaUploadPart(
    sessionId: string,
    partNo: number,
    bytes: Blob | ArrayBuffer | Uint8Array,
    checksumSha256?: string
  ): Promise<FacilitiesUploadSessionPart> {
    return putBinaryToGateway<FacilitiesUploadSessionPart>(
      `/api/facilities/media/upload-sessions/${encodeURIComponent(sessionId)}/parts/${partNo}`,
      bytes,
      checksumSha256 ? { 'x-checksum-sha256': checksumSha256 } : {}
    );
  },
  completeMediaUploadSession(sessionId: string): Promise<FacilitiesUploadSessionCompleteResponse> {
    return postToGateway<FacilitiesUploadSessionCompleteResponse>(
      `/api/facilities/media/upload-sessions/${encodeURIComponent(sessionId)}/complete`,
      {}
    );
  },
  abortMediaUploadSession(sessionId: string): Promise<void> {
    return deleteFromGateway<void>(`/api/facilities/media/upload-sessions/${encodeURIComponent(sessionId)}`);
  },
  getIssueAttachmentContentUrl(ticketId: string, attachmentId: string): string {
    return buildGatewayUrl(
      `/api/facilities/tickets/${encodeURIComponent(ticketId)}/issue-attachments/${encodeURIComponent(attachmentId)}/content`
    );
  },
  getInfoRequestAttachmentContentUrl(ticketId: string, attachmentId: string): string {
    return buildGatewayUrl(
      `/api/facilities/tickets/${encodeURIComponent(ticketId)}/info-request-attachments/${encodeURIComponent(attachmentId)}/content`
    );
  },
  getVenueRoles(venueId: string): Promise<FacilitiesVenueRolesResponse> {
    return fetchFromGateway<FacilitiesVenueRolesResponse>(`/api/facilities/venue-roles?venue_id=${encodeURIComponent(venueId)}`);
  },
  approveTicket(ticketId: string, data: FacilitiesTicketApproveRequest): Promise<FacilitiesTicket> {
    return postToGateway<FacilitiesTicket>(`/api/facilities/tickets/${ticketId}/approve`, data);
  },
  rejectTicket(ticketId: string, data: FacilitiesTicketRejectRequest): Promise<FacilitiesTicket> {
    return postToGateway<FacilitiesTicket>(`/api/facilities/tickets/${ticketId}/reject`, data);
  },
};

export const facilitiesPreventiveApi = {
  listSchedules(filters?: {
    venue_id?: string;
    status?: string;
    type?: string;
    frequency?: string;
  }): Promise<PreventiveScheduleListResponse> {
    const params: Record<string, string> = {};
    if (filters?.venue_id) params.venue_id = filters.venue_id;
    if (filters?.status) params.status = filters.status;
    if (filters?.type) params.type = filters.type;
    if (filters?.frequency) params.frequency = filters.frequency;
    return fetchFromGateway<PreventiveScheduleListResponse>('/api/facilities/preventive/schedules', { params });
  },
  listInstances(filters?: { schedule_id?: string }): Promise<PreventiveInstanceListResponse> {
    const params: Record<string, string> = {};
    if (filters?.schedule_id) params.schedule_id = filters.schedule_id;
    return fetchFromGateway<PreventiveInstanceListResponse>('/api/facilities/preventive/instances', { params });
  },
  getInstanceContext(instanceId: string): Promise<PreventiveInstanceContext> {
    return fetchFromGateway<PreventiveInstanceContext>(`/api/facilities/preventive/instances/${encodeURIComponent(instanceId)}/context`);
  },
  listReviewQueue(): Promise<PreventiveReviewQueueResponse> {
    return fetchFromGateway<PreventiveReviewQueueResponse>('/api/facilities/preventive/review-queue');
  },
  submitInstance(instanceId: string, data: PreventiveInstanceSubmitRequest): Promise<PreventiveInstanceContext> {
    return postToGateway<PreventiveInstanceContext>(`/api/facilities/preventive/instances/${encodeURIComponent(instanceId)}/submit`, data);
  },
  reviewInstance(instanceId: string, data: PreventiveInstanceReviewRequest): Promise<PreventiveInstanceContext> {
    return postToGateway<PreventiveInstanceContext>(`/api/facilities/preventive/instances/${encodeURIComponent(instanceId)}/review`, data);
  },
  createSchedule(data: PreventiveScheduleCreateRequest): Promise<PreventiveSchedule[]> {
    return postToGateway<PreventiveSchedule[]>('/api/facilities/preventive/schedules', data);
  },
};

/**
 * Ops Facilities Ticketing API (separate route + permissions)
 */
export const opsFacilitiesTicketingApi = {
  getAccessibleVenues(): Promise<FacilitiesTicketingVenueListResponse> {
    return fetchFromGateway<FacilitiesTicketingVenueListResponse>('/api/ops/facilities-ticketing/venues');
  },
  getMatrixOptions(): Promise<FacilitiesTicketingMatrixOption[]> {
    return fetchFromGateway<FacilitiesTicketingMatrixOption[]>('/api/ops/facilities-ticketing/matrix-options');
  },
  listTickets(filters?: {
    venue_id?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<FacilitiesTicketListResponse> {
    const params: Record<string, string> = {};
    if (filters?.venue_id) params.venue_id = filters.venue_id;
    if (filters?.status) params.status = filters.status;
    if (filters?.limit !== undefined) params.limit = String(filters.limit);
    if (filters?.offset !== undefined) params.offset = String(filters.offset);
    return fetchFromGateway<FacilitiesTicketListResponse>('/api/ops/facilities-ticketing/tickets', { params });
  },
  getOverviewAnalytics(filters: {
    start_date: string;
    end_date: string;
    as_of_date?: string;
    venue_id?: string;
    region?: string;
    top_n?: number;
  }): Promise<FacilitiesOverviewAnalyticsResponse> {
    const params: Record<string, string> = {
      start_date: filters.start_date,
      end_date: filters.end_date,
    };
    if (filters.as_of_date) params.as_of_date = filters.as_of_date;
    if (filters.venue_id) params.venue_id = filters.venue_id;
    if (filters.region) params.region = filters.region;
    if (filters.top_n !== undefined) params.top_n = String(filters.top_n);
    return fetchFromGateway<FacilitiesOverviewAnalyticsResponse>('/api/ops/facilities-ticketing/analytics/overview', { params });
  },
  getSlaPerformanceAnalytics(filters: {
    start_date: string;
    end_date: string;
    as_of_date?: string;
    venue_id?: string;
    region?: string;
  }): Promise<FacilitiesSlaPerformanceResponse> {
    const params: Record<string, string> = {
      start_date: filters.start_date,
      end_date: filters.end_date,
    };
    if (filters.as_of_date) params.as_of_date = filters.as_of_date;
    if (filters.venue_id) params.venue_id = filters.venue_id;
    if (filters.region) params.region = filters.region;
    return fetchFromGateway<FacilitiesSlaPerformanceResponse>('/api/ops/facilities-ticketing/analytics/sla-performance', { params });
  },
  listPreventiveSchedules(filters?: {
    venue_id?: string;
    status?: string;
    type?: string;
    frequency?: string;
  }): Promise<PreventiveScheduleListResponse> {
    const params: Record<string, string> = {};
    if (filters?.venue_id) params.venue_id = filters.venue_id;
    if (filters?.status) params.status = filters.status;
    if (filters?.type) params.type = filters.type;
    if (filters?.frequency) params.frequency = filters.frequency;
    return fetchFromGateway<PreventiveScheduleListResponse>('/api/ops/facilities-ticketing/preventive/schedules', { params });
  },
  listPreventiveInstances(filters?: { schedule_id?: string }): Promise<PreventiveInstanceListResponse> {
    const params: Record<string, string> = {};
    if (filters?.schedule_id) params.schedule_id = filters.schedule_id;
    return fetchFromGateway<PreventiveInstanceListResponse>('/api/ops/facilities-ticketing/preventive/instances', { params });
  },
  getPreventiveInstanceContext(instanceId: string): Promise<PreventiveInstanceContext> {
    return fetchFromGateway<PreventiveInstanceContext>(`/api/ops/facilities-ticketing/preventive/instances/${encodeURIComponent(instanceId)}/context`);
  },
  submitPreventiveInstance(instanceId: string, data: PreventiveInstanceSubmitRequest): Promise<PreventiveInstanceContext> {
    return postToGateway<PreventiveInstanceContext>(
      `/api/ops/facilities-ticketing/preventive/instances/${encodeURIComponent(instanceId)}/submit`,
      data
    );
  },
  createTicket(data: FacilitiesTicketCreateRequest): Promise<FacilitiesTicket> {
    return postToGateway<FacilitiesTicket>('/api/ops/facilities-ticketing/tickets', data);
  },
  createTicketWithIssueAttachmentFile(
    data: {
      venue_id: string;
      matrix_rule_id: string;
      matrix_rule_ids?: string[];
      description: string;
      issue_attachment_files?: File[];
    }
  ): Promise<FacilitiesTicket> {
    const formData = new FormData();
    formData.append('venue_id', data.venue_id);
    formData.append('matrix_rule_id', data.matrix_rule_id);
    (data.matrix_rule_ids ?? []).forEach((ruleId) => formData.append('matrix_rule_ids', ruleId));
    formData.append('description', data.description);
    (data.issue_attachment_files ?? []).forEach((file) =>
      formData.append('issue_attachment_files', file, file.name)
    );
    return postFormToGateway<FacilitiesTicket>('/api/ops/facilities-ticketing/tickets', formData);
  },
  getIssueAttachmentContentUrl(ticketId: string, attachmentId: string): string {
    return buildGatewayUrl(
      `/api/ops/facilities-ticketing/tickets/${encodeURIComponent(ticketId)}/issue-attachments/${encodeURIComponent(attachmentId)}/content`
    );
  },
  getInfoRequestAttachmentContentUrl(ticketId: string, attachmentId: string): string {
    return buildGatewayUrl(
      `/api/ops/facilities-ticketing/tickets/${encodeURIComponent(ticketId)}/info-request-attachments/${encodeURIComponent(attachmentId)}/content`
    );
  },
  updateTicket(ticketId: string, data: FacilitiesTicketUpdateRequest): Promise<FacilitiesTicket> {
    return patchToGateway<FacilitiesTicket>(`/api/ops/facilities-ticketing/tickets/${ticketId}`, data);
  },
  getTicketTimeline(ticketId: string): Promise<FacilitiesTicketTimelineResponse> {
    return fetchFromGateway<FacilitiesTicketTimelineResponse>(`/api/ops/facilities-ticketing/tickets/${ticketId}/timeline`);
  },
  listTicketMessages(ticketId: string): Promise<FacilitiesTicketMessage[]> {
    return fetchFromGateway<FacilitiesTicketMessage[]>(`/api/ops/facilities-ticketing/tickets/${ticketId}/messages`);
  },
  createTicketMessage(ticketId: string, data: FacilitiesTicketMessageCreateRequest): Promise<FacilitiesTicketMessage> {
    return postToGateway<FacilitiesTicketMessage>(`/api/ops/facilities-ticketing/tickets/${ticketId}/messages`, data);
  },
  listTicketInfoRequests(ticketId: string): Promise<FacilitiesTicketInfoRequest[]> {
    return fetchFromGateway<FacilitiesTicketInfoRequest[]>(`/api/ops/facilities-ticketing/tickets/${ticketId}/info-requests`);
  },
  createTicketInfoRequest(
    ticketId: string,
    data: FacilitiesTicketInfoRequestCreateRequest
  ): Promise<FacilitiesTicketInfoRequest> {
    return postToGateway<FacilitiesTicketInfoRequest>(`/api/ops/facilities-ticketing/tickets/${ticketId}/info-requests`, data);
  },
  answerTicketInfoRequest(
    ticketId: string,
    infoRequestId: string,
    data: FacilitiesTicketInfoRequestAnswerRequest
  ): Promise<FacilitiesTicketInfoRequest> {
    return postToGateway<FacilitiesTicketInfoRequest>(
      `/api/ops/facilities-ticketing/tickets/${ticketId}/info-requests/${infoRequestId}/answer`,
      data
    );
  },
  answerTicketInfoRequestWithAttachmentFile(
    ticketId: string,
    infoRequestId: string,
    data: {
      answer: string;
      close?: boolean;
      attachment_file?: File | null;
    }
  ): Promise<FacilitiesTicketInfoRequest> {
    const formData = new FormData();
    formData.append('answer', data.answer);
    formData.append('close', String(data.close ?? true));
    if (data.attachment_file) {
      formData.append('attachment_file', data.attachment_file, data.attachment_file.name);
    }
    return postFormToGateway<FacilitiesTicketInfoRequest>(
      `/api/ops/facilities-ticketing/tickets/${ticketId}/info-requests/${infoRequestId}/answer`,
      formData
    );
  },
  createMediaUploadSession(data: FacilitiesUploadSessionCreateRequest): Promise<FacilitiesUploadSession> {
    return postToGateway<FacilitiesUploadSession>('/api/ops/facilities-ticketing/media/upload-sessions', data);
  },
  getMediaUploadSession(sessionId: string): Promise<FacilitiesUploadSession> {
    return fetchFromGateway<FacilitiesUploadSession>(`/api/ops/facilities-ticketing/media/upload-sessions/${sessionId}`);
  },
  uploadMediaUploadPart(
    sessionId: string,
    partNo: number,
    bytes: Blob | ArrayBuffer | Uint8Array,
    checksumSha256?: string
  ): Promise<FacilitiesUploadSessionPart> {
    return putBinaryToGateway<FacilitiesUploadSessionPart>(
      `/api/ops/facilities-ticketing/media/upload-sessions/${encodeURIComponent(sessionId)}/parts/${partNo}`,
      bytes,
      checksumSha256 ? { 'x-checksum-sha256': checksumSha256 } : {}
    );
  },
  completeMediaUploadSession(sessionId: string): Promise<FacilitiesUploadSessionCompleteResponse> {
    return postToGateway<FacilitiesUploadSessionCompleteResponse>(
      `/api/ops/facilities-ticketing/media/upload-sessions/${encodeURIComponent(sessionId)}/complete`,
      {}
    );
  },
  abortMediaUploadSession(sessionId: string): Promise<void> {
    return deleteFromGateway<void>(`/api/ops/facilities-ticketing/media/upload-sessions/${encodeURIComponent(sessionId)}`);
  },
  getVenueRoles(venueId: string): Promise<FacilitiesVenueRolesResponse> {
    return fetchFromGateway<FacilitiesVenueRolesResponse>(
      `/api/ops/facilities-ticketing/venue-roles?venue_id=${encodeURIComponent(venueId)}`
    );
  },
  approveTicket(ticketId: string, data: FacilitiesTicketApproveRequest): Promise<FacilitiesTicket> {
    return postToGateway<FacilitiesTicket>(`/api/ops/facilities-ticketing/tickets/${ticketId}/approve`, data);
  },
  rejectTicket(ticketId: string, data: FacilitiesTicketRejectRequest): Promise<FacilitiesTicket> {
    return postToGateway<FacilitiesTicket>(`/api/ops/facilities-ticketing/tickets/${ticketId}/reject`, data);
  },
};

/**
 * Admin session management API (GET /api/admin/sessions, DELETE /api/admin/sessions/:id, etc.)
 * Requires admin.sessions.read to list, admin.sessions.revoke to revoke.
 */
export const adminSessionsApi = {
  async stats(): Promise<SessionStatsResponse> {
    return fetchFromGateway<SessionStatsResponse>('/api/admin/sessions/stats');
  },
  async list(params?: { userId?: string; limit?: number; offset?: number }): Promise<SessionListResponse> {
    const query: Record<string, string> = {};
    if (params?.userId) query.userId = params.userId;
    if (params?.limit != null) query.limit = String(params.limit);
    if (params?.offset != null) query.offset = String(params.offset);
    return fetchFromGateway<SessionListResponse>('/api/admin/sessions', { params: query as Record<string, string> });
  },
  async getById(sessionId: string): Promise<SessionListItem> {
    return fetchFromGateway<SessionListItem>(`/api/admin/sessions/${sessionId}`);
  },
  async revoke(sessionId: string): Promise<void> {
    return deleteFromGateway<void>(`/api/admin/sessions/${sessionId}`);
  },
  async revokeAllForUser(userId: string): Promise<void> {
    return deleteFromGateway<void>(`/api/admin/sessions/user/${userId}`);
  },
};

// ---------------------------------------------------------------------------
// Data Pull API
// ---------------------------------------------------------------------------

export interface BudgetPrognosisUploadResult {
  batch_id: string;
  matched_venues: string[];
  unmatched_venues: string[];
  skipped_venues: string[];
  rows_upserted: number;
  errors: string[];
}

export interface BudgetPrognosisVenueCoverage {
  venue_name: string;
  row_count: number;
  min_date: string | null;
  max_date: string | null;
}

export interface BudgetPrognosisStatus {
  last_upload: {
    batch_id: string | null;
    source_file_name: string | null;
    uploaded_by: string | null;
    last_updated: string | null;
  };
  venue_coverage: BudgetPrognosisVenueCoverage[];
  total_rows: number;
}

export interface BudgetPrognosisEntry {
  date: string;
  budget_hours: number | null;
  personnel_costs: number | null;
}

export interface BudgetPrognosisData {
  budget_prognosis: Record<string, BudgetPrognosisEntry[]>;
}

export interface BudgetPrognosisSheetName {
  sheet_name: string;
  is_matched: boolean;
  matched_office_id: string | null;
  source_file_name: string | null;
  last_seen_at: string | null;
}

const dataPullApi = {
  async uploadBudgetPrognosis(
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<BudgetPrognosisUploadResult> {
    const formData = new FormData();
    formData.append('file', file);
    if (onProgress) {
      return postFormToGatewayWithProgress<BudgetPrognosisUploadResult>(
        '/api/data-pull/budget-prognosis/upload',
        formData,
        { onProgress }
      );
    }
    return postFormToGateway<BudgetPrognosisUploadResult>(
      '/api/data-pull/budget-prognosis/upload',
      formData
    );
  },
  async getBudgetPrognosisStatus(): Promise<BudgetPrognosisStatus> {
    return fetchFromGateway<BudgetPrognosisStatus>(
      '/api/data-pull/budget-prognosis/status'
    );
  },
  async getBudgetPrognosisSheetNames(): Promise<{ sheet_names: BudgetPrognosisSheetName[] }> {
    return fetchFromGateway<{ sheet_names: BudgetPrognosisSheetName[] }>(
      '/api/data-pull/budget-prognosis/sheet-names'
    );
  },
};

// ---------------------------------------------------------------------------
// Bureau de Wit (BDW) Dashboard API
// ---------------------------------------------------------------------------

export interface BdwPaginatedResponse<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface BdwListResponse<T> {
  items: T[];
  total: number;
}

export interface BdwAuditReport {
  audit_id: number;
  location_id: number | null;
  location_name: string | null;
  city: string | null;
  audit_date: string | null;
  score: number | null;
  max_score: number | null;
  score_perc: number | null;
  major_penalty: number | null;
  auditor: string | null;
  link_to_report: string | null;
}

export interface BdwLatestAuditPerVenue {
  location_id: number;
  location_name: string | null;
  city: string | null;
  audit_id: number;
  audit_date: string | null;
  audit_type: string | null;
  score_perc: number | null;
  auditor: string | null;
  link_to_report: string | null;
  green_count: number;
  yellow_count: number;
  red_count: number;
  total_assessed: number;
}

export interface BdwTopicScore {
  topic_key: string;
  topic_name: string;
  topic_nr: string | null;
  green_count: number;
  yellow_count: number;
  red_count: number;
  not_applicable_count: number;
  total_assessed: number;
  pct_green: number;
  audits_count: number;
  total_score: number;
  total_factor: number;
  score_pct: number;
}

export interface BdwTopicQuestion {
  question_key: string;
  question_nr: string | null;
  question_text: string;
  green_count: number;
  yellow_count: number;
  red_count: number;
  total_assessed: number;
  pct_green: number;
  audits_count: number;
  total_score: number;
  total_factor: number;
  score_pct: number;
}

export interface BdwQuestionVenueScore {
  location_id: number;
  location_name: string | null;
  city: string | null;
  audit_date: string | null;
  score_color: 'GREEN' | 'YELLOW' | 'RED' | null;
  score: number | null;
  score_text: string | null;
}

export interface BdwSectionScore {
  chapter_key: string;
  chapter_name: string;
  chapter_nr: string | null;
  green_count: number;
  yellow_count: number;
  red_count: number;
  not_applicable_count: number;
  total_assessed: number;
  pct_green: number;
  audits_count: number;
  total_score: number;
  total_factor: number;
  score_pct: number;
  topics: BdwTopicScore[];
}

export interface BdwProblemQuestion {
  audit_id: number;
  audit_date: string | null;
  location_id: number | null;
  location_name: string | null;
  chapter_name: string;
  topic_name: string | null;
  question_nr: string | null;
  question_text: string;
  score_color: 'GREEN' | 'YELLOW' | 'RED';
  score_text: string | null;
  action: string | null;
  action_responsible: string | null;
  action_deadline: string | null;
  action_status: string | null;
}

export interface BdwMatrixChapter {
  chapter_key: string;
  chapter_name: string;
}

export interface BdwMatrixVenue {
  location_id: number;
  location_name: string | null;
  city: string | null;
}

export interface BdwMatrixCell {
  location_id: number;
  chapter_key: string;
  green: number;
  yellow: number;
  red: number;
}

export interface BdwVenueCategoryMatrix {
  chapters: BdwMatrixChapter[];
  venues: BdwMatrixVenue[];
  cells: BdwMatrixCell[];
}

export interface BdwMatrixTopic {
  topic_key: string;
  topic_name: string;
  topic_nr: string | null;
}

export interface BdwTopicMatrixCell {
  location_id: number;
  topic_key: string;
  green: number;
  yellow: number;
  red: number;
}

export interface BdwVenueTopicMatrix {
  topics: BdwMatrixTopic[];
  venues: BdwMatrixVenue[];
  cells: BdwTopicMatrixCell[];
}

export interface BdwMatrixQuestion {
  question_key: string;
  question_text: string;
  question_nr: string | null;
}

export interface BdwQuestionMatrixCell {
  location_id: number;
  question_key: string;
  green: number;
  yellow: number;
  red: number;
}

export interface BdwVenueQuestionMatrix {
  questions: BdwMatrixQuestion[];
  venues: BdwMatrixVenue[];
  cells: BdwQuestionMatrixCell[];
}

export interface BdwVenueTrendRow {
  location_id: number;
  location_name: string | null;
  city: string | null;
  latest_score: number | null;
  latest_audit_date: string | null;
  ytd_avg_score: number | null;
  audits_ytd: number;
  rolling12_avg_score: number | null;
  audits_rolling12: number;
  recent_avg_score: number | null;
  prior_avg_score: number | null;
  recent_delta_score: number | null;
  current_streak_80_plus: number;
  max_streak_80_plus: number;
  current_streak_below_80: number;
  keurmerk_eligible: boolean;
  keurmerk_retracted: boolean;
  retracted_at: string | null;
}

export interface BdwVenueTrendSummaryResponse {
  items: BdwVenueTrendRow[];
  total: number;
  ytd_start: string;
  rolling12_start: string;
  recent_start: string;
  prior_start: string;
}

export interface BdwScoreTrendPoint {
  period: string;
  location_id: number;
  location_name: string | null;
  avg_score_perc: number;
  audit_count: number;
}

export interface BdwColorDistributionPoint {
  period: string;
  green: number;
  yellow: number;
  red: number;
  total: number;
}

export type BdwVenueScope = 'all' | 'own' | 'franchise';

function _bdwQ(base: Record<string, string>, venueScope?: BdwVenueScope): Record<string, string> {
  if (venueScope && venueScope !== 'all') base.venue_scope = venueScope;
  return base;
}

export const bdwApi = {
  async getMappedLocationIds(venueScope?: BdwVenueScope): Promise<{
    venue_ids: string[];
    location_map: Record<string, { venue_name: string; venue_code: string; region?: string | null; country?: string | null }>;
    total: number;
  }> {
    const q: Record<string, string> = {};
    if (venueScope && venueScope !== 'all') q.venue_scope = venueScope;
    return fetchFromGateway('/api/bdw/mapped-location-ids', { params: q });
  },

  async getAuditReports(params: {
    start_date: string; end_date: string; page?: number; page_size?: number; venue_scope?: BdwVenueScope;
  }): Promise<BdwPaginatedResponse<BdwAuditReport>> {
    const q: Record<string, string> = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    if (params.page) q.page = String(params.page);
    if (params.page_size) q.page_size = String(params.page_size);
    return fetchFromGateway<BdwPaginatedResponse<BdwAuditReport>>('/api/bdw/audit-reports', { params: q });
  },

  async getLatestAuditPerVenue(params: {
    start_date: string; end_date: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwListResponse<BdwLatestAuditPerVenue>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    return fetchFromGateway<BdwListResponse<BdwLatestAuditPerVenue>>('/api/bdw/latest-audit-per-venue', { params: q });
  },

  async getSectionScores(params: {
    start_date: string; end_date: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwListResponse<BdwSectionScore>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    return fetchFromGateway<BdwListResponse<BdwSectionScore>>('/api/bdw/section-scores', { params: q });
  },

  async getProblemQuestions(params: {
    start_date: string; end_date: string; venue_scope?: BdwVenueScope;
    colors?: string; action_status?: string; page?: number; page_size?: number;
  }): Promise<BdwPaginatedResponse<BdwProblemQuestion>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    if (params.colors) q.colors = params.colors;
    if (params.action_status) q.action_status = params.action_status;
    if (params.page) q.page = String(params.page);
    if (params.page_size) q.page_size = String(params.page_size);
    return fetchFromGateway<BdwPaginatedResponse<BdwProblemQuestion>>('/api/bdw/problem-questions', { params: q });
  },

  async getVenueCategoryMatrix(params: {
    start_date: string; end_date: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwVenueCategoryMatrix> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    return fetchFromGateway<BdwVenueCategoryMatrix>('/api/bdw/venue-category-matrix', { params: q });
  },

  async getVenueTopicMatrix(params: {
    start_date: string; end_date: string; chapter_key: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwVenueTopicMatrix> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date, chapter_key: params.chapter_key }, params.venue_scope);
    return fetchFromGateway<BdwVenueTopicMatrix>('/api/bdw/venue-topic-matrix', { params: q });
  },

  async getVenueQuestionMatrix(params: {
    start_date: string; end_date: string; topic_key: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwVenueQuestionMatrix> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date, topic_key: params.topic_key }, params.venue_scope);
    return fetchFromGateway<BdwVenueQuestionMatrix>('/api/bdw/venue-question-matrix', { params: q });
  },

  async getVenueTrendSummary(params: {
    end_date: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwVenueTrendSummaryResponse> {
    const q = _bdwQ({ end_date: params.end_date }, params.venue_scope);
    return fetchFromGateway<BdwVenueTrendSummaryResponse>('/api/bdw/venue-trend-summary', { params: q });
  },

  async getScoreTrend(params: {
    start_date: string; end_date: string; venue_scope?: BdwVenueScope; group_by?: string;
  }): Promise<BdwListResponse<BdwScoreTrendPoint>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    if (params.group_by) q.group_by = params.group_by;
    return fetchFromGateway<BdwListResponse<BdwScoreTrendPoint>>('/api/bdw/score-trend', { params: q });
  },

  async getColorDistribution(params: {
    start_date: string; end_date: string; venue_scope?: BdwVenueScope; group_by?: string;
  }): Promise<BdwListResponse<BdwColorDistributionPoint>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date }, params.venue_scope);
    if (params.group_by) q.group_by = params.group_by;
    return fetchFromGateway<BdwListResponse<BdwColorDistributionPoint>>('/api/bdw/color-distribution', { params: q });
  },

  async getTopicQuestions(params: {
    start_date: string; end_date: string; topic_key: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwListResponse<BdwTopicQuestion>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date, topic_key: params.topic_key }, params.venue_scope);
    return fetchFromGateway<BdwListResponse<BdwTopicQuestion>>('/api/bdw/topic-questions', { params: q });
  },

  async getQuestionVenueScores(params: {
    start_date: string; end_date: string; question_key: string; venue_scope?: BdwVenueScope;
  }): Promise<BdwListResponse<BdwQuestionVenueScore>> {
    const q = _bdwQ({ start_date: params.start_date, end_date: params.end_date, question_key: params.question_key }, params.venue_scope);
    return fetchFromGateway<BdwListResponse<BdwQuestionVenueScore>>('/api/bdw/question-venue-scores', { params: q });
  },
};

// ── Staff Mix Optimizer types ──────────────────────────────────

export type StaffMixGranularity = 'weekly' | 'monthly' | 'quarterly';
export type AgeBand = '14_15' | '16' | '17' | '18' | '19' | '20' | '21_plus';

export interface StaffMixAgeBandData {
  age_band: AgeBand;
  headcount_eop: number;
  fte: number;
  hours_actual: number;
  hours_planned: number;
  cost_actual: number;
  cost_planned: number;
  contract_hours_sum: number;
}

export interface StaffMixPeriodTotals {
  headcount_eop: number;
  fte: number;
  hours_actual: number;
  hours_planned: number;
  cost_actual: number;
  cost_planned: number;
}

export interface StaffMixPeriod {
  period: string;
  period_start: string;
  period_end: string;
  age_bands: StaffMixAgeBandData[];
  totals: StaffMixPeriodTotals;
}

export interface StaffMixSummaryResponse {
  meta: { venue_ids: string[]; start_date: string; end_date: string; granularity: string };
  data: {
    periods: StaffMixPeriod[];
    office_periods?: Array<{
      period: string;
      office_id: string;
      office_name: string;
      age_bands: StaffMixAgeBandData[];
      totals: StaffMixPeriodTotals & { avg_hourly_cost?: number; age_index?: number };
    }>;
    active_snapshot?: { active_headcount: number; active_21_plus: number; pct_21_plus: number };
  };
}

export interface CompliancePeriod {
  period: string;
  compliant: number;
  near_breach: number;
  breach: number;
  total_checks: number;
  source: 'actual' | 'planned' | 'mixed';
  breach_reasons: { missing_16_plus: number; missing_21_plus: number; missing_both: number };
}

export interface ShiftCoverageRule {
  shift_type: string;
  rule_16_plus_pass_rate: number;
  rule_21_plus_pass_rate: number;
  breach_count: number;
  last_breach_date: string | null;
}

export interface UpcomingRiskFlag {
  date: string;
  start_time: string | null;
  end_time: string | null;
  office_name: string;
  reason: string;
}

export interface StaffMixComplianceResponse {
  meta: { venue_ids: string[]; start_date: string; end_date: string; granularity: string };
  data: {
    periods: CompliancePeriod[];
    shift_coverage_matrix: ShiftCoverageRule[];
    simulator_aggregates: { total_shift_blocks: number; total_till_shift_blocks: number };
    upcoming_risk_flags: UpcomingRiskFlag[];
  };
}

export interface HiringMixEntry { period: string; age_band: AgeBand; hired: number }
export interface RetentionCohort { hire_period: string; age_band: AgeBand; hired: number; remaining_1m: number; remaining_3m: number; remaining_6m: number }
export interface AbsenceByAgeBand { age_band: AgeBand; sick_days: number; sick_hours: number; leave_days: number; leave_hours: number; headcount_eop: number; fte: number }

export interface StaffMixRetentionResponse {
  meta: { venue_ids: string[]; start_date: string; end_date: string };
  data: {
    hiring_mix: HiringMixEntry[];
    retention_cohorts: RetentionCohort[];
    absence_by_age_band: AbsenceByAgeBand[];
  };
}

export interface StaffMixEmployee {
  employee_id: string;
  employee_display_name?: string;
  age_at_period_end: number;
  age_band: AgeBand;
  function_name: string;
  department_name: string;
  team_name: string;
  contract_hours: number;
  employment_type: string;
  contract_type: string;
  hours_planned: number;
  hours_actual: number;
  salary_rate: number;
  sick_days: number;
  leave_days: number;
  has_vog: boolean;
  has_bhv: boolean;
  has_sociale_hygiene: boolean;
  is_sleutelhouder: boolean;
  is_coverage_critical: boolean;
  till_capable: boolean;
}

export interface StaffMixEmployeesResponse {
  meta: { venue_ids: string[]; start_date: string; end_date: string };
  data: { rows: StaffMixEmployee[]; total: number; limit: number; offset: number };
}

export const staffMixApi = {
  async getSummary(params: { start_date: string; end_date: string; granularity?: StaffMixGranularity; office_id?: string }): Promise<StaffMixSummaryResponse> {
    const q: Record<string, string> = { start_date: params.start_date, end_date: params.end_date };
    if (params.granularity) q.granularity = params.granularity;
    if (params.office_id) q.office_id = params.office_id;
    return fetchFromGateway<StaffMixSummaryResponse>('/api/workforce/analytics/staff-mix/summary', { params: q });
  },
  async getCompliance(params: { start_date: string; end_date: string; granularity?: StaffMixGranularity; office_id?: string }): Promise<StaffMixComplianceResponse> {
    const q: Record<string, string> = { start_date: params.start_date, end_date: params.end_date };
    if (params.granularity) q.granularity = params.granularity;
    if (params.office_id) q.office_id = params.office_id;
    return fetchFromGateway<StaffMixComplianceResponse>('/api/workforce/analytics/staff-mix/compliance', { params: q });
  },
  async getRetention(params: { start_date: string; end_date: string; office_id?: string }): Promise<StaffMixRetentionResponse> {
    const q: Record<string, string> = { start_date: params.start_date, end_date: params.end_date };
    if (params.office_id) q.office_id = params.office_id;
    return fetchFromGateway<StaffMixRetentionResponse>('/api/workforce/analytics/staff-mix/retention', { params: q });
  },
  async getEmployees(params: {
    start_date: string; end_date: string; office_id?: string;
    limit?: number; offset?: number; sort_by?: string; sort_dir?: string; age_band_filter?: string;
  }): Promise<StaffMixEmployeesResponse> {
    const q: Record<string, string> = { start_date: params.start_date, end_date: params.end_date };
    if (params.office_id) q.office_id = params.office_id;
    if (params.limit) q.limit = String(params.limit);
    if (params.offset !== undefined) q.offset = String(params.offset);
    if (params.sort_by) q.sort_by = params.sort_by;
    if (params.sort_dir) q.sort_dir = params.sort_dir;
    if (params.age_band_filter) q.age_band_filter = params.age_band_filter;
    return fetchFromGateway<StaffMixEmployeesResponse>('/api/workforce/analytics/staff-mix/employees', { params: q });
  },
};

// ── Contracts ────────────────────────────────────────────────────────────────

export const contractsApi = {
  async list(params: {
    status?: string; renewal_type?: string; expiring_before?: string;
    search?: string; limit?: number; offset?: number;
  } = {}) {
    const q: Record<string, string> = {};
    if (params.status) q.status = params.status;
    if (params.renewal_type) q.renewal_type = params.renewal_type;
    if (params.expiring_before) q.expiring_before = params.expiring_before;
    if (params.search) q.search = params.search;
    if (params.limit !== undefined) q.limit = String(params.limit);
    if (params.offset !== undefined) q.offset = String(params.offset);
    return fetchFromGateway<Record<string, unknown>>('/api/contracts', { params: q });
  },
  async getById(id: string) {
    return fetchFromGateway<Record<string, unknown>>(`/api/contracts/${id}`);
  },
  async create(formData: FormData) {
    return postFormToGateway<Record<string, unknown>>('/api/contracts', formData);
  },
  async update(id: string, patch: Record<string, unknown>) {
    return patchToGateway<Record<string, unknown>>(`/api/contracts/${id}`, patch);
  },
  async remove(id: string) {
    return deleteFromGateway<void>(`/api/contracts/${id}`);
  },
  async restore(id: string) {
    return postToGateway<Record<string, unknown>>(`/api/contracts/${id}/restore`, {});
  },
  async getViewUrl(id: string) {
    return fetchFromGateway<{ url: string; expires_in_minutes: number }>(`/api/contracts/${id}/view-url`);
  },
  async getDownloadUrl(id: string) {
    return fetchFromGateway<{ url: string; expires_in_minutes: number }>(`/api/contracts/${id}/download`);
  },
  async addParty(contractId: string, data: Record<string, unknown>) {
    return postToGateway<Record<string, unknown>>(`/api/contracts/${contractId}/parties`, data);
  },
  async updateParty(contractId: string, partyId: string, data: Record<string, unknown>) {
    return patchToGateway<Record<string, unknown>>(`/api/contracts/${contractId}/parties/${partyId}`, data);
  },
  async removeParty(contractId: string, partyId: string) {
    return deleteFromGateway<void>(`/api/contracts/${contractId}/parties/${partyId}`);
  },
  async listNotes(contractId: string) {
    return fetchFromGateway<Record<string, unknown>[]>(`/api/contracts/${contractId}/notes`);
  },
  async addNote(contractId: string, body: string) {
    return postToGateway<Record<string, unknown>>(`/api/contracts/${contractId}/notes`, { body });
  },
  async editNote(contractId: string, noteId: string, body: string) {
    return patchToGateway<Record<string, unknown>>(`/api/contracts/${contractId}/notes/${noteId}`, { body });
  },
  async deleteNote(contractId: string, noteId: string) {
    return deleteFromGateway<void>(`/api/contracts/${contractId}/notes/${noteId}`);
  },
  async reExtract(id: string) {
    return postToGateway<Record<string, unknown>>(`/api/contracts/${id}/re-extract`, {});
  },
  async getExtractions(id: string) {
    return fetchFromGateway<Record<string, unknown>[]>(`/api/contracts/${id}/extractions`);
  },
  async getAuditLog(id: string) {
    return fetchFromGateway<Record<string, unknown>[]>(`/api/contracts/${id}/audit-log`);
  },
};

// ---------------------------------------------------------------------------
// Invoice Router
// ---------------------------------------------------------------------------

export interface InvoiceQueueItem {
  decision_id: string;
  attachment_id: string;
  ticket_id: string;
  zoho_ticket_id: string;
  subject: string | null;
  sender_email: string | null;
  original_file_name: string;
  document_type: string | null;
  confidence: number | null;
  supplier_name: string | null;
  likely_entity: string | null;
  route_status: string;
  reason_code: string;
  reason_detail: string | null;
  destination_email: string | null;
  matched_entity_name: string | null;
  created_at: string;
}

export interface InvoiceQueueResponse {
  items: InvoiceQueueItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface InvoiceHealthResponse {
  total_tickets: number;
  tickets_by_status: Record<string, number>;
  total_attachments: number;
  attachments_by_status: Record<string, number>;
  pending_review_count: number;
  latest_sync_at: string | null;
}

export interface FailedAttachmentItem {
  attachment_id: string;
  ticket_id: string;
  zoho_ticket_id: string;
  subject: string | null;
  sender_email: string | null;
  original_file_name: string;
  failure_reason_code: string | null;
  retry_eligible: boolean;
  failed_at: string | null;
  created_at: string;
}

export interface FailedAttachmentsResponse {
  items: FailedAttachmentItem[];
  total: number;
}

export interface InvoiceHistoryItem {
  ticket_id: string;
  zoho_ticket_id: string;
  subject: string | null;
  sender_email: string | null;
  processing_status: string;
  attachment_count: number;
  thread_count: number;
  created_at: string;
}

export interface InvoiceHistoryResponse {
  items: InvoiceHistoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface InvoiceExplorerRow {
  ticket_id: string;
  zoho_ticket_id: string;
  subject: string | null;
  sender_email: string | null;
  ticket_status: string;
  ticket_created_at: string;
  attachment_id: string | null;
  original_file_name: string | null;
  content_type: string | null;
  file_size_bytes: number | null;
  attachment_status: string | null;
  failure_reason_code: string | null;
  analysis_id: string | null;
  document_type: string | null;
  confidence: number | null;
  supplier_name: string | null;
  invoice_number: string | null;
  likely_entity: string | null;
  model_name: string | null;
  decision_id: string | null;
  route_status: string | null;
  reason_code: string | null;
  reason_detail: string | null;
  matched_entity_name: string | null;
  destination_email: string | null;
  is_final: boolean | null;
  forwarded_at: string | null;
  decision_created_at: string | null;
}

export interface InvoiceExplorerResponse {
  rows: InvoiceExplorerRow[];
  total: number;
}

export interface EntityRoutingConfigItem {
  entity_config_id: string;
  entity_name: string;
  destination_email: string;
  country: string | null;
  patterns: string | null;
  vat_number: string | null;
  coc_number: string | null;
  address: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupplierPatternConfigItem {
  pattern_id: string;
  supplier_pattern: string;
  match_type: string;
  override_entity_name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SystemSettingItem {
  setting_key: string;
  setting_value: string | null;
  description: string | null;
}

export interface ReminderLineItem {
  line_item_id: string;
  reminder_id: string;
  invoice_number: string | null;
  amount: number | null;
  due_date: string | null;
  description: string | null;
  source: string;
  created_at: string;
}

export interface ReminderItem {
  reminder_id: string;
  attachment_id: string | null;
  ticket_id: string | null;
  document_type: string;
  received_date: string | null;
  creditor: string | null;
  intended_entity: string | null;
  intended_entity_id: string | null;
  total_amount: number | null;
  currency: string;
  due_date: string | null;
  source: string;
  last_extracted_at: string | null;
  status: string;
  notes: string | null;
  has_user_edits: boolean;
  last_user_edit_at: string | null;
  accounting_match_status: string | null;
  payment_status: string | null;
  exact_status: string | null;
  matched_vendor_code: string | null;
  matched_invoice_ref: string | null;
  matched_at: string | null;
  match_confidence: number | null;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  line_items: ReminderLineItem[];
  line_item_count: number;
  zoho_ticket_id: string | null;
  ticket_subject: string | null;
  ticket_created_time: string | null;
  attachment_file_name: string | null;
}

export interface RemindersSummary {
  open_count: number;
  acknowledged_count: number;
  disputed_count: number;
  closed_count: number;
  total_outstanding: number;
}

export interface RemindersResponse {
  items: ReminderItem[];
  total: number;
  limit: number;
  offset: number;
  summary: RemindersSummary;
}

export interface ReminderByInvoiceItem {
  invoice_number: string | null;
  intended_entity: string | null;
  creditor: string | null;
  reminder_count: number;
  received_dates: string[];
  total_amount: number | null;
}

export interface RemindersByInvoiceResponse {
  items: ReminderByInvoiceItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ExactLineMatchItem {
  amount_dc: number | null;
  status: number | null;
  exact_line_status: 'received' | 'paid';
  account_name: string | null;
  payment_reference: string | null;
  your_ref: string | null;
  entry_number: number | null;
}
export interface ReminderExactDetailLineItem {
  invoice_number: string | null;
  amount: number | null;
  exact_status: 'received' | 'paid' | null;
  exact_lines: ExactLineMatchItem[];
}
export interface ReminderExactDetailResponse {
  reminder_id: string;
  line_items: ReminderExactDetailLineItem[];
  division_resolved: boolean;
}

export interface ReconcileByInvoiceItem extends ReminderByInvoiceItem {
  spendcloud_found: boolean;
  spendcloud_status: string | null;
  spendcloud_invoice_id: string | null;
  administration_resolved: boolean;
}

export interface ReconcileRemindersResponse {
  matched: number;
  unmatched: number;
  total: number;
  results: Array<{
    reminder_id: string;
    invoice_number: string | null;
    creditor: string | null;
    total_amount: number | null;
    status: string;
    spendcloud_match: boolean;
    spendcloud_invoice: Record<string, unknown> | null;
  }>;
  by_invoice?: ReconcileByInvoiceItem[];
}

export const invoiceRouterApi = {
  getHealth() {
    return fetchFromGateway<InvoiceHealthResponse>('/api/invoices/health');
  },
  getExplorer() {
    return fetchFromGateway<InvoiceExplorerResponse>('/api/invoices/explorer');
  },
  getFailedAttachments() {
    return fetchFromGateway<FailedAttachmentsResponse>('/api/invoices/failed-attachments');
  },
  /** Dismiss a failed attachment so it won't be retried. */
  dismissFailedAttachment(attachmentId: string) {
    return fetchFromGateway<{ attachment_id: string; status: string }>(
      `/api/invoices/failed-attachments/${encodeURIComponent(attachmentId)}/dismiss`,
      { method: 'PATCH' },
    );
  },
  getQueue(params?: { route_status?: string; limit?: number; offset?: number }) {
    const q: Record<string, string> = {};
    if (params?.route_status) q.route_status = params.route_status;
    if (params?.limit != null) q.limit = String(params.limit);
    if (params?.offset != null) q.offset = String(params.offset);
    return fetchFromGateway<InvoiceQueueResponse>('/api/invoices/queue', { params: q });
  },
  resolveQueueItem(decisionId: string, data: { action_type: string; override_entity_name?: string; override_email?: string; notes?: string }) {
    return patchToGateway<Record<string, unknown>>(`/api/invoices/queue/${decisionId}`, data);
  },
  getAttachmentContentUrl(attachmentId: string): string {
    return buildGatewayUrl(`/api/invoices/attachments/${encodeURIComponent(attachmentId)}/content`);
  },
  getAttachmentViewUrl(attachmentId: string) {
    return fetchFromGateway<{ url: string }>(`/api/invoices/attachments/${attachmentId}/view-url`);
  },
  getHistory(params?: { limit?: number; offset?: number }) {
    const q: Record<string, string> = {};
    if (params?.limit != null) q.limit = String(params.limit);
    if (params?.offset != null) q.offset = String(params.offset);
    return fetchFromGateway<InvoiceHistoryResponse>('/api/invoices/history', { params: q });
  },
  listEntityConfigs() {
    return fetchFromGateway<EntityRoutingConfigItem[]>('/api/invoices/config/entities');
  },
  createEntityConfig(data: { entity_name: string; destination_email?: string; country?: string; patterns?: string; vat_number?: string; coc_number?: string; address?: string; is_active?: boolean }) {
    return postToGateway<EntityRoutingConfigItem>('/api/invoices/config/entities', data);
  },
  updateEntityConfig(entityConfigId: string, data: { entity_name?: string; destination_email?: string; country?: string; patterns?: string; vat_number?: string; coc_number?: string; address?: string; is_active?: boolean }) {
    return patchToGateway<EntityRoutingConfigItem>(`/api/invoices/config/entities/${entityConfigId}`, data);
  },
  deleteEntityConfig(entityConfigId: string) {
    return deleteFromGateway<void>(`/api/invoices/config/entities/${entityConfigId}`);
  },
  listSupplierPatterns() {
    return fetchFromGateway<SupplierPatternConfigItem[]>('/api/invoices/config/patterns');
  },
  createSupplierPattern(data: { supplier_pattern: string; match_type?: string; override_entity_name: string; is_active?: boolean }) {
    return postToGateway<SupplierPatternConfigItem>('/api/invoices/config/patterns', data);
  },
  updateSupplierPattern(patternId: string, data: { supplier_pattern?: string; match_type?: string; override_entity_name?: string; is_active?: boolean }) {
    return patchToGateway<SupplierPatternConfigItem>(`/api/invoices/config/patterns/${patternId}`, data);
  },
  deleteSupplierPattern(patternId: string) {
    return deleteFromGateway<void>(`/api/invoices/config/patterns/${patternId}`);
  },
  listSettings() {
    return fetchFromGateway<SystemSettingItem[]>('/api/invoices/config/settings');
  },
  upsertSetting(key: string, value: string) {
    return putToGateway<SystemSettingItem>(`/api/invoices/config/settings/${encodeURIComponent(key)}`, { value });
  },
  triggerReprocess() {
    return postToGateway<{ job_run_id: string; status: string; message: string }>('/api/invoices/reprocess', {});
  },

  listReminders(params?: { status?: string; document_type?: string; limit?: number; offset?: number }) {
    const q: Record<string, string> = {};
    if (params?.status) q.status = params.status;
    if (params?.document_type) q.document_type = params.document_type;
    if (params?.limit != null) q.limit = String(params.limit);
    if (params?.offset != null) q.offset = String(params.offset);
    return fetchFromGateway<RemindersResponse>('/api/invoices/reminders', { params: q });
  },
  getRemindersByInvoice(params?: { status?: string; limit?: number; offset?: number }) {
    const q: Record<string, string> = {};
    if (params?.status) q.status = params.status;
    if (params?.limit != null) q.limit = String(params.limit);
    if (params?.offset != null) q.offset = String(params.offset);
    return fetchFromGateway<RemindersByInvoiceResponse>('/api/invoices/reminders/by-invoice', { params: q });
  },
  reconcileRemindersWithSpendcloud(reminderIds?: string[]) {
    const params = new URLSearchParams();
    reminderIds?.forEach((id) => params.append('reminder_ids', id));
    const url = params.toString() ? `/api/invoices/reminders/reconcile-spendcloud?${params.toString()}` : '/api/invoices/reminders/reconcile-spendcloud';
    return postToGateway<ReconcileRemindersResponse>(url, {});
  },
  reconcileRemindersWithExact(reminderIds?: string[], exportedOnly?: boolean) {
    const params = new URLSearchParams();
    reminderIds?.forEach((id) => params.append('reminder_ids', id));
    if (exportedOnly === true) params.set('exported_only', 'true');
    const url = params.toString() ? `/api/invoices/reminders/reconcile-exact?${params.toString()}` : '/api/invoices/reminders/reconcile-exact';
    return postToGateway<{ updated: number; matched: number; unmatched: number; error: string | null; truncated: boolean; results: Array<{ reminder_id: string; exact_status: string | null }> }>(url, {});
  },
  getReminder(id: string) {
    return fetchFromGateway<ReminderItem>(`/api/invoices/reminders/${encodeURIComponent(id)}`);
  },
  getReminderExactDetail(reminderId: string) {
    return fetchFromGateway<ReminderExactDetailResponse>(`/api/invoices/reminders/${encodeURIComponent(reminderId)}/exact-detail`);
  },
  createReminder(data: {
    document_type: string; received_date?: string; creditor?: string;
    intended_entity?: string; total_amount?: number; currency?: string;
    due_date?: string; notes?: string;
    line_items?: Array<{ invoice_number?: string; amount?: number; due_date?: string; description?: string }>;
  }) {
    return postToGateway<ReminderItem>('/api/invoices/reminders', data);
  },
  updateReminder(id: string, data: {
    intended_entity?: string; status?: string; notes?: string;
    creditor?: string; received_date?: string; due_date?: string;
    total_amount?: number; currency?: string;
  }) {
    return patchToGateway<ReminderItem>(`/api/invoices/reminders/${encodeURIComponent(id)}`, data);
  },
  deleteReminder(id: string) {
    return deleteFromGateway<void>(`/api/invoices/reminders/${encodeURIComponent(id)}`);
  },
  addReminderLineItem(reminderId: string, data: { invoice_number?: string; amount?: number; due_date?: string; description?: string }) {
    return postToGateway<ReminderLineItem>(`/api/invoices/reminders/${encodeURIComponent(reminderId)}/line-items`, data);
  },
  updateReminderLineItem(lineItemId: string, data: { invoice_number?: string; amount?: number; due_date?: string; description?: string }) {
    return patchToGateway<ReminderLineItem>(`/api/invoices/reminders/line-items/${encodeURIComponent(lineItemId)}`, data);
  },
  deleteReminderLineItem(lineItemId: string) {
    return deleteFromGateway<void>(`/api/invoices/reminders/line-items/${encodeURIComponent(lineItemId)}`);
  },
};

/**
 * Integrations API (OAuth providers)
 */
export const integrationsApi = {
  async getAll(): Promise<{ providers: import('./types').OAuthProvider[]; total: number }> {
    return fetchFromGateway('/api/admin/integrations');
  },
  async create(data: import('./types').OAuthProviderCreateRequest): Promise<import('./types').OAuthProvider> {
    return postToGateway('/api/admin/integrations', data);
  },
  async get(provider: string): Promise<import('./types').OAuthProvider> {
    return fetchFromGateway(`/api/admin/integrations/${encodeURIComponent(provider)}`);
  },
  async connect(provider: string): Promise<import('./types').OAuthConnectResponse> {
    return postToGateway(`/api/admin/integrations/${encodeURIComponent(provider)}/connect`, {});
  },
  async disconnect(provider: string): Promise<{ status: string; provider: string }> {
    return postToGateway(`/api/admin/integrations/${encodeURIComponent(provider)}/disconnect`, {});
  },
  async refresh(provider: string): Promise<Record<string, unknown>> {
    return postToGateway(`/api/admin/integrations/${encodeURIComponent(provider)}/refresh`, {});
  },
};

/**
 * Email Templates API
 */
export const emailTemplatesApi = {
  async getAll(params?: { category?: string; locale?: string; limit?: number; offset?: number }): Promise<import('./types').EmailTemplateListResponse> {
    const q: Record<string, string> = {};
    if (params?.category) q.category = params.category;
    if (params?.locale) q.locale = params.locale;
    if (params?.limit !== undefined) q.limit = params.limit.toString();
    if (params?.offset !== undefined) q.offset = params.offset.toString();
    const qs = new URLSearchParams(q).toString();
    return fetchFromGateway(`/api/admin/email-templates${qs ? `?${qs}` : ''}`);
  },
  async get(slug: string, locale = 'nl'): Promise<import('./types').EmailTemplate> {
    return fetchFromGateway(`/api/admin/email-templates/${encodeURIComponent(slug)}?locale=${locale}`);
  },
  async create(data: import('./types').EmailTemplateCreateRequest): Promise<import('./types').EmailTemplate> {
    return postToGateway('/api/admin/email-templates', data);
  },
  async update(id: string, data: import('./types').EmailTemplateUpdateRequest): Promise<import('./types').EmailTemplate> {
    return putToGateway(`/api/admin/email-templates/${id}`, data);
  },
  async preview(slug: string, data: import('./types').EmailTemplatePreviewRequest): Promise<import('./types').EmailTemplatePreviewResponse> {
    return postToGateway(`/api/admin/email-templates/${encodeURIComponent(slug)}/preview`, data);
  },
  async testSend(slug: string, data: import('./types').EmailTestSendRequest): Promise<{ status: string; message: string; send_log_id?: string }> {
    return postToGateway(`/api/admin/email-templates/${encodeURIComponent(slug)}/test-send`, data);
  },
  async getVersions(templateId: string): Promise<import('./types').EmailTemplateVersion[]> {
    return fetchFromGateway(`/api/admin/email-templates/${templateId}/versions`);
  },
};

/**
 * Mailing Rules API
 */
export const mailingRulesApi = {
  async getAll(): Promise<import('./types').MailingRuleListResponse> {
    return fetchFromGateway('/api/admin/mailing-rules');
  },
  async get(id: string): Promise<import('./types').MailingRule> {
    return fetchFromGateway(`/api/admin/mailing-rules/${id}`);
  },
  async create(data: import('./types').MailingRuleCreateRequest): Promise<import('./types').MailingRule> {
    return postToGateway('/api/admin/mailing-rules', data);
  },
  async update(id: string, data: import('./types').MailingRuleUpdateRequest): Promise<import('./types').MailingRule> {
    return putToGateway(`/api/admin/mailing-rules/${id}`, data);
  },
  async delete(id: string): Promise<void> {
    return deleteFromGateway(`/api/admin/mailing-rules/${id}`);
  },
  async toggle(id: string): Promise<import('./types').MailingRule> {
    return postToGateway(`/api/admin/mailing-rules/${id}/toggle`, {});
  },
  async preview(id: string, data: import('./types').MailingRulePreviewRequest): Promise<import('./types').MailingRulePreviewResponse> {
    return postToGateway(`/api/admin/mailing-rules/${id}/preview`, data);
  },
};

/**
 * HR / Loket Employee Management API
 */
export const hrApi = {
  async getRequests(params?: {
    venue_id?: string
    status?: string
    from_date?: string
    to_date?: string
    search?: string
    limit?: number
    offset?: number
  }): Promise<HREmployeeRequestListResponse> {
    const q: Record<string, string> = {}
    if (params?.venue_id) q.venue_id = params.venue_id
    if (params?.status) q.status = params.status
    if (params?.from_date) q.from_date = params.from_date
    if (params?.to_date) q.to_date = params.to_date
    if (params?.search) q.search = params.search
    if (params?.limit !== undefined) q.limit = params.limit.toString()
    if (params?.offset !== undefined) q.offset = params.offset.toString()
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HREmployeeRequestListResponse>(`/api/hr/requests${qs ? `?${qs}` : ''}`)
  },
  async getRequest(id: string): Promise<HREmployeeRequest> {
    return fetchFromGateway<HREmployeeRequest>(`/api/hr/requests/${encodeURIComponent(id)}`)
  },
  async createRequest(data: HREmployeeRequestCreateRequest): Promise<HREmployeeRequest> {
    return postToGateway<HREmployeeRequest>('/api/hr/requests', data)
  },
  async approveRequest(id: string): Promise<HREmployeeRequest> {
    return postToGateway<HREmployeeRequest>(`/api/hr/requests/${encodeURIComponent(id)}/approve`, {})
  },
  async rejectRequest(id: string, reason: string): Promise<HREmployeeRequest> {
    return postToGateway<HREmployeeRequest>(`/api/hr/requests/${encodeURIComponent(id)}/reject`, { rejection_reason: reason })
  },
  async getEmployeeTypes(): Promise<HREmployeeType[]> {
    return fetchFromGateway<HREmployeeType[]>('/api/hr/employee-types')
  },
  async createEmployeeType(data: { name: string; description?: string }): Promise<HREmployeeType> {
    return postToGateway<HREmployeeType>('/api/hr/employee-types', data)
  },
  async updateEmployeeType(typeId: string, data: { name?: string; description?: string; is_active?: boolean }): Promise<HREmployeeType> {
    return putToGateway<HREmployeeType>(`/api/hr/employee-types/${encodeURIComponent(typeId)}`, data)
  },
  async getSalaryMappings(params?: { employee_type_id?: string }): Promise<HRSalaryMapping[]> {
    const q: Record<string, string> = {}
    if (params?.employee_type_id) q.employee_type_id = params.employee_type_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRSalaryMapping[]>(`/api/hr/salary-mappings${qs ? `?${qs}` : ''}`)
  },
  async createSalaryMapping(data: HRSalaryMappingCreateRequest): Promise<HRSalaryMapping> {
    return postToGateway<HRSalaryMapping>('/api/hr/salary-mappings', data)
  },
  async getContractTemplates(): Promise<HRContractTemplate[]> {
    return fetchFromGateway<HRContractTemplate[]>('/api/hr/contract-templates')
  },
  async createContractTemplate(data: { name: string; loket_template_id?: string; employment_type: string }): Promise<HRContractTemplate> {
    return postToGateway<HRContractTemplate>('/api/hr/contract-templates', data)
  },
  async generateContract(requestId: string): Promise<{ status: string; document_id?: string }> {
    return postToGateway<{ status: string; document_id?: string }>(
      `/api/hr/requests/${encodeURIComponent(requestId)}/generate-contract`,
      {}
    )
  },
  async getContractPreview(requestId: string): Promise<Blob> {
    const res = await fetch(`/api/hr/requests/${encodeURIComponent(requestId)}/contract-preview`, { credentials: 'include' })
    if (!res.ok) throw new Error(`Contract preview failed: ${res.status}`)
    return res.blob()
  },
  async sendContract(requestId: string): Promise<{ status: string }> {
    return postToGateway<{ status: string }>(
      `/api/hr/requests/${encodeURIComponent(requestId)}/send-contract`,
      {}
    )
  },
  async getSignatureStatus(requestId: string): Promise<SignatureStatusResponse> {
    return fetchFromGateway<SignatureStatusResponse>(`/api/hr/requests/${encodeURIComponent(requestId)}/signature-status`)
  },
  async convertToEmployee(requestId: string): Promise<{ status: string }> {
    return postToGateway<{ status: string }>(`/api/hr/requests/${encodeURIComponent(requestId)}/convert`, {})
  },
  async getFunctionMappings(params?: { employee_type_id?: string }): Promise<HRFunctionMapping[]> {
    const q: Record<string, string> = {}
    if (params?.employee_type_id) q.employee_type_id = params.employee_type_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRFunctionMapping[]>(`/api/hr/function-mappings${qs ? `?${qs}` : ''}`)
  },
  async createFunctionMapping(data: { employee_type_id: string; venue_id: string; loket_function_key: string; loket_function_name?: string }): Promise<HRFunctionMapping> {
    return postToGateway<HRFunctionMapping>('/api/hr/function-mappings', data)
  },
  async updateFunctionMapping(id: string, data: { loket_function_key: string; loket_function_name?: string }): Promise<HRFunctionMapping> {
    return putToGateway<HRFunctionMapping>(`/api/hr/function-mappings/${encodeURIComponent(id)}`, data)
  },
  async deleteFunctionMapping(id: string): Promise<void> {
    return deleteFromGateway(`/api/hr/function-mappings/${encodeURIComponent(id)}`)
  },
  async getRequestPermissions(params?: { employee_type_id?: string }): Promise<HRRequestPermission[]> {
    const q: Record<string, string> = {}
    if (params?.employee_type_id) q.employee_type_id = params.employee_type_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRRequestPermission[]>(`/api/hr/employee-type-request-permissions${qs ? `?${qs}` : ''}`)
  },
  async createRequestPermission(data: { employee_type_id: string; request_type: string; min_requester_level: string; min_approver_level: string }): Promise<HRRequestPermission> {
    return postToGateway<HRRequestPermission>('/api/hr/employee-type-request-permissions', data)
  },
  async deleteRequestPermission(id: string): Promise<void> {
    return deleteFromGateway(`/api/hr/employee-type-request-permissions/${encodeURIComponent(id)}`)
  },
  async getDashboardHeadcount(params?: { venue_id?: string }): Promise<HRDashboardHeadcountItem[]> {
    const q: Record<string, string> = {}
    if (params?.venue_id) q.venue_id = params.venue_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRDashboardHeadcountItem[]>(`/api/hr/dashboard/headcount${qs ? `?${qs}` : ''}`)
  },
  async getDashboardContractExpiry(params?: { days_ahead?: number }): Promise<HRDashboardContractExpiryItem[]> {
    const q: Record<string, string> = {}
    if (params?.days_ahead !== undefined) q.days_ahead = params.days_ahead.toString()
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRDashboardContractExpiryItem[]>(`/api/hr/dashboard/contract-expiry${qs ? `?${qs}` : ''}`)
  },
  async getDashboardOnboardingPipeline(): Promise<HRDashboardOnboardingItem[]> {
    return fetchFromGateway<HRDashboardOnboardingItem[]>('/api/hr/dashboard/onboarding-pipeline')
  },
  async getDashboardSalaryOverview(params?: { venue_id?: string }): Promise<HRDashboardSalaryItem[]> {
    const q: Record<string, string> = {}
    if (params?.venue_id) q.venue_id = params.venue_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRDashboardSalaryItem[]>(`/api/hr/dashboard/salary-overview${qs ? `?${qs}` : ''}`)
  },

  async getLoketEmployersRef(): Promise<{ data: Array<Record<string, unknown>>; count: number }> {
    return fetchFromGateway(`/api/hr/loket-employers-ref`)
  },
  async getLoketFunctionsRef(employerId?: string): Promise<{ data: Array<Record<string, unknown>>; count: number }> {
    const qs = employerId ? `?employer_id=${encodeURIComponent(employerId)}` : ''
    return fetchFromGateway(`/api/hr/loket-functions-ref${qs}`)
  },
  async getLoketFunctionsForVenue(venueId: string): Promise<{ data: LoketFunction[]; count: number; employer_mapped: boolean }> {
    return fetchFromGateway(`/api/hr/venues/${encodeURIComponent(venueId)}/loket-functions`)
  },
  async getLoketTemplatesForVenue(venueId: string): Promise<{ data: LoketDocumentTemplate[]; count: number; employer_mapped: boolean }> {
    return fetchFromGateway(`/api/hr/venues/${encodeURIComponent(venueId)}/loket-document-templates`)
  },
  async getLoketPayrollAdminsRef(employerId?: string): Promise<{ data: Array<Record<string, unknown>>; count: number }> {
    const qs = employerId ? `?employer_id=${encodeURIComponent(employerId)}` : ''
    return fetchFromGateway(`/api/hr/loket-payroll-administrations-ref${qs}`)
  },
  async getLoketDocumentTemplatesRef(employerId?: string): Promise<{ data: Array<Record<string, unknown>>; count: number }> {
    const qs = employerId ? `?employer_id=${encodeURIComponent(employerId)}` : ''
    return fetchFromGateway(`/api/hr/loket-document-templates-ref${qs}`)
  },

  async fetchLoketFunctions(employerId: string): Promise<{ fetched: number; inserted: number; updated: number }> {
    return postToGateway(`/api/hr/loket-fetch-functions?employer_id=${encodeURIComponent(employerId)}`, {})
  },
  async fetchLoketDocumentTemplates(employerId: string): Promise<{ fetched: number; inserted: number; updated: number }> {
    return postToGateway(`/api/hr/loket-fetch-document-templates?employer_id=${encodeURIComponent(employerId)}`, {})
  },

  async getContractTypeMappings(params?: { employee_type_id?: string; venue_id?: string }): Promise<HRContractTypeMapping[]> {
    const q: Record<string, string> = {}
    if (params?.employee_type_id) q.employee_type_id = params.employee_type_id
    if (params?.venue_id) q.venue_id = params.venue_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRContractTypeMapping[]>(`/api/hr/contract-type-mappings${qs ? `?${qs}` : ''}`)
  },
  async createContractTypeMapping(data: HRContractTypeMappingCreate): Promise<HRContractTypeMapping> {
    return postToGateway('/api/hr/contract-type-mappings', data)
  },
  async updateContractTypeMapping(id: string, data: HRContractTypeMappingCreate): Promise<HRContractTypeMapping> {
    return putToGateway(`/api/hr/contract-type-mappings/${encodeURIComponent(id)}`, data)
  },
  async deleteContractTypeMapping(id: string): Promise<void> {
    return deleteFromGateway(`/api/hr/contract-type-mappings/${encodeURIComponent(id)}`)
  },

  async getMasterTemplates(params?: { contract_type?: string; employee_type_id?: string }): Promise<HRMasterTemplate[]> {
    const q: Record<string, string> = {}
    if (params?.contract_type) q.contract_type = params.contract_type
    if (params?.employee_type_id) q.employee_type_id = params.employee_type_id
    const qs = new URLSearchParams(q).toString()
    return fetchFromGateway<HRMasterTemplate[]>(`/api/hr/master-templates${qs ? `?${qs}` : ''}`)
  },
  async createMasterTemplate(data: HRMasterTemplateCreate): Promise<HRMasterTemplate> {
    return postToGateway('/api/hr/master-templates', data)
  },
  async deleteMasterTemplate(id: string): Promise<void> {
    return deleteFromGateway(`/api/hr/master-templates/${encodeURIComponent(id)}`)
  },

  async getGeneratedTemplates(masterTemplateId?: string): Promise<HRGeneratedTemplate[]> {
    const qs = masterTemplateId ? `?master_template_id=${encodeURIComponent(masterTemplateId)}` : ''
    return fetchFromGateway<HRGeneratedTemplate[]>(`/api/hr/generated-templates${qs}`)
  },
}

/**
 * Onboarding API (public - no auth)
 */
export const onboardingApi = {
  async validate(token: string): Promise<OnboardingValidateResponse> {
    return fetchFromGatewayPublic<OnboardingValidateResponse>('/onboarding/validate', {
      params: { token },
    })
  },
  async submit(token: string, formData: FormData): Promise<OnboardingSubmitResponse> {
    formData.append('token', token)
    return postFormToGatewayPublic<OnboardingSubmitResponse>('/onboarding/submit', formData)
  },
  async getMetadata(type: string): Promise<OnboardingMetadataResponse> {
    return fetchFromGatewayPublic<OnboardingMetadataResponse>(`/onboarding/metadata/${encodeURIComponent(type)}`)
  },
}

/**
 * Send Log API
 */
export const sendLogApi = {
  async get(params?: { limit?: number; offset?: number; template_id?: string; mailing_rule_id?: string; status?: string }): Promise<import('./types').SendLogListResponse> {
    const q: Record<string, string> = {};
    if (params?.limit !== undefined) q.limit = params.limit.toString();
    if (params?.offset !== undefined) q.offset = params.offset.toString();
    if (params?.template_id) q.template_id = params.template_id;
    if (params?.mailing_rule_id) q.mailing_rule_id = params.mailing_rule_id;
    if (params?.status) q.status = params.status;
    const qs = new URLSearchParams(q).toString();
    return fetchFromGateway(`/api/admin/mailing/send-log${qs ? `?${qs}` : ''}`);
  },
};

/**
 * LucaNet financial database API
 */
export const lucanetApi = {
  // --- Dimensions ---
  async getOrganisations(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ organisations: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/organisations${qs}`);
  },
  async getAccounts(params?: { workspace_id?: string; refresh?: boolean }) {
    const qs = new URLSearchParams();
    if (params?.workspace_id) qs.append('workspace_id', params.workspace_id);
    if (params?.refresh) qs.append('refresh', 'true');
    const q = qs.toString();
    return fetchFromGateway<{ accounts: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/accounts${q ? `?${q}` : ''}`);
  },
  async getPeriods(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ periods: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/periods${qs}`);
  },
  async getDataLevels(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ data_levels: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/data-levels${qs}`);
  },
  async getAdjustmentLevels(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ adjustment_levels: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/adjustment-levels${qs}`);
  },
  async getWorkspaces(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ workspaces: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/workspaces${qs}`);
  },
  async getTransactionTypes(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ transaction_types: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/transaction-types${qs}`);
  },
  async getPartners(refresh = false) {
    const qs = refresh ? '?refresh=true' : '';
    return fetchFromGateway<{ partners: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/partners${qs}`);
  },
  async getExchangeRates(params?: { period_from?: string; period_to?: string; refresh?: boolean }) {
    const qs = new URLSearchParams();
    if (params?.period_from) qs.append('period_from', params.period_from);
    if (params?.period_to) qs.append('period_to', params.period_to);
    if (params?.refresh) qs.append('refresh', 'true');
    const q = qs.toString();
    return fetchFromGateway<{ exchange_rates: Array<Record<string, unknown>>; total: number }>(`/api/lucanet/exchange-rates${q ? `?${q}` : ''}`);
  },
  async getLastExport() {
    return fetchFromGateway<{ last_export: Record<string, unknown> | null }>('/api/lucanet/last-export');
  },

  // --- Discovery (kept for admin/debug use) ---
  async getTables() {
    return fetchFromGateway<{ tables: Array<{ schema_name: string; table_name: string; row_count: number }>; total: number }>('/api/lucanet/tables');
  },
  async getColumns(params?: { schema_name?: string; table_name?: string }) {
    return fetchFromGateway<{ columns: Array<{ schema_name: string; table_name: string; column_name: string; data_type: string; max_length: number; is_nullable: boolean }>; total: number }>('/api/lucanet/columns', { params });
  },
};

/**
 * Main API client export
 */
export const apiClient = {
  auth: authApi,
  dashboard: dashboardApi,
  user: userApi,
  data: dataApi,
  role: roleApi,
  permission: permissionApi,
  department: departmentApi,
  roleAssignmentRule: roleAssignmentRuleApi,
  jobControl: jobControlApi,
  venue: venueApi,
  workforce: workforceApi,
  kanban: kanbanApi,
  facilitiesMatrix: facilitiesMatrixApi,
  facilitiesTicketing: facilitiesTicketingApi,
  facilitiesPreventive: facilitiesPreventiveApi,
  opsFacilitiesTicketing: opsFacilitiesTicketingApi,
  sessions: adminSessionsApi,
  dataPull: dataPullApi,
  bdw: bdwApi,
  staffMix: staffMixApi,
  contracts: contractsApi,
  invoiceRouter: invoiceRouterApi,
  integrations: integrationsApi,
  emailTemplates: emailTemplatesApi,
  mailingRules: mailingRulesApi,
  sendLog: sendLogApi,
  hr: hrApi,
  onboarding: onboardingApi,
  lucanet: lucanetApi,
};

