/**
 * API Types
 * Types matching L3 Gateway API responses
 */

/**
 * Dashboard types
 */
export interface Dashboard {
  id: string;
  name: string;
  description?: string;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  ownerId: string;
}

export interface DashboardResponse {
  data: Dashboard;
  meta?: {
    total?: number;
    limit?: number;
    offset?: number;
  };
}

export interface DashboardsResponse {
  data: Dashboard[];
  meta?: {
    total?: number;
    limit?: number;
    offset?: number;
  };
}

/**
 * User profile types
 */
export interface UserProfile {
  userId: string;
  email: string;
  name?: string;
  roles: string[];
  preferences?: Record<string, unknown>;
  createdAt: string;
  lastLoginAt?: string;
}

export interface UserProfileResponse {
  data: UserProfile;
}

/**
 * Data types
 */
export interface DataRecord {
  [key: string]: unknown;
}

export interface DataResponse {
  data: DataRecord[];
  meta?: {
    total?: number;
    limit?: number;
    offset?: number;
  };
}

/**
 * RBAC Types
 */
export interface Scope {
  countries?: string[];
  venues?: string[];
  regions?: string[];
  /** When true, user has full data access (no venue/country/region restrictions). */
  all?: boolean;
}

export interface Permission {
  permission_id: number;
  permission_key: string;
  resource: string;
  action: string;
  description?: string;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  role_id: number;
  role_key: string;
  department_id: number;
  department_key?: string;
  department_name?: string;
  display_name: string;
  description?: string;
  is_system: boolean;
  is_active: boolean;
  permissions: Permission[];
  created_at: string;
  updated_at: string;
}

export interface RoleListResponse {
  roles: Role[];
  total: number;
}

export interface RoleCreateRequest {
  role_key: string;
  department_id: number;
  display_name: string;
  description?: string;
  is_active?: boolean;
}

export interface RoleUpdateRequest {
  display_name?: string;
  description?: string;
  is_active?: boolean;
}

export interface AssignPermissionsRequest {
  permission_ids: number[];
}

export interface UserRole {
  role_id: number;
  role_key: string;
  role_display_name: string;
  department_key?: string;
  scope?: Scope;
  assigned_at: string;
  assigned_by_user_id?: string;
}

export interface User {
  user_id: string;
  entra_object_id: string;
  email: string;
  display_name?: string;
  department?: string | null;
  department_id?: number | null;
  department_display_name?: string | null;
  job_title?: string | null;
  is_active: boolean;
  roles: UserRole[];
  created_at: string;
  updated_at: string;
  last_login_at?: string;
}

export interface UserListResponse {
  users: User[];
  total: number;
}

export interface UserUpdateRequest {
  display_name?: string;
  is_active?: boolean;
  department_id?: number | null;
}

export interface AssignRoleToUserRequest {
  role_id: number;
  scope?: Scope;
}

export interface PermissionListResponse {
  permissions: Permission[];
  total: number;
}

export interface Department {
  department_id: number;
  department_key: string;
  display_name: string;
  description?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DepartmentListResponse {
  departments: Department[];
  total: number;
}

/**
 * Session management (admin) – list item from GET /api/admin/sessions
 */
export interface SessionListItem {
  sessionId: string;
  userId: string;
  email: string;
  name?: string | null;
  createdAt: string;
  expiresAt: string;
  lastSeenAt?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  isCurrentSession?: boolean;
}

export interface SessionListResponse {
  sessions: SessionListItem[];
  total?: number;
}

/** Response from GET /api/admin/sessions/stats (revoked/expired counts in last 24h) */
export interface SessionStatsResponse {
  revoked_last_24h: number;
  expired_last_24h: number;
}

/**
 * Access Profile Types (from L3 Gateway /auth/me)
 */
export interface RoleInfo {
  role_key: string;
  display_name: string;
  department_key: string;
  source: 'entra_group' | 'direct';
  scope: Scope | null;
}

export interface AccessProfile {
  user: {
    user_id: string;
    entra_oid: string;
    email: string;
    display_name: string | null;
    department: string | null;
    /** All departments the user may access (multi-department heads). When set, use for route access. */
    departments?: string[] | null;
    job_title: string | null;
    is_active: boolean;
  };
  roles: RoleInfo[];
  permissions: string[]; // Flattened permission keys (e.g., "roles.read")
  scope: Scope | null;
  policy_version: string;
  computed_at: string;
  expires_at: string;
}

export interface AuthMeResponse {
  user: {
    userId: string;
    email: string;
    name?: string;
    roles: string[]; // Role keys for backward compatibility
  };
  accessProfile: AccessProfile;
}

// Role Assignment Rule Types
export interface RoleAssignmentRule {
  rule_id: number;
  role_id: number;
  role_key: string;
  role_display_name: string;
  department: string | null;
  job_title: string | null;
  priority: number;
  is_active: boolean;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoleAssignmentRuleCreateRequest {
  role_id: number;
  department?: string | null;
  job_title?: string | null;
  priority?: number;
  is_active?: boolean;
  description?: string | null;
}

export interface RoleAssignmentRuleUpdateRequest {
  role_id?: number;
  department?: string | null;
  job_title?: string | null;
  priority?: number;
  is_active?: boolean;
  description?: string | null;
}

export interface RoleAssignmentRuleListResponse {
  rules: RoleAssignmentRule[];
  total: number;
}

/**
 * Job Control Types
 */
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type JobTriggeredBy = 'user' | 'schedule' | 'system';
export type EventLevel = 'info' | 'warning' | 'error' | 'debug';
export type EventType = 'progress' | 'checkpoint' | 'log' | 'metric' | 'status_change';

export interface JobDefinition {
  job_group?: string | null;  // e.g., "workforce", "finance", "hr"
  job_definition_id: string;
  name: string;
  job_type: string;
  is_enabled: boolean;
  default_priority: number;
  timeout_seconds: number;
  max_attempts: number;
  default_queue_name: string;
  schema_version: number;
  description?: string;
  created_by_user_id?: string;
  created_at: string;
  updated_at: string;
  // Derived fields
  last_run_at?: string;
  last_status?: JobStatus;
}

export interface JobSchedule {
  job_schedule_id: string;
  job_definition_id: string;
  job_name?: string; // From definition
  cron_expression: string;
  timezone: string;
  next_run_at_utc?: string;
  last_run_at_utc?: string;
  is_enabled: boolean;
  schedule_payload_json?: string;
  description?: string;
  created_by_user_id?: string;
  created_at: string;
  updated_at: string;
  // Derived fields
  last_result?: JobStatus;
  average_succeeded_duration_seconds?: number | null;
}

export interface JobRun {
  job_run_id: string;
  job_definition_id: string;
  job_schedule_id?: string;
  job_name?: string; // From definition
  triggered_by: JobTriggeredBy;
  triggered_by_user_id?: string;
  triggered_by_user_name?: string;
  scheduled_for_utc?: string;
  enqueued_at_utc?: string;
  started_at_utc?: string;
  finished_at_utc?: string;
  status: JobStatus;
  attempt: number;
  priority: number;
  idempotency_key?: string;
  payload_json?: string;
  result_summary_json?: string;
  error_code?: string;
  error_message?: string;
  worker_instance_id?: string;
  correlation_id?: string;
  created_at: string;
  updated_at: string;
  // Computed
  duration_seconds?: number;
}

export interface JobRunEvent {
  job_run_event_id: number;
  job_run_id: string;
  event_at_utc: string;
  level: EventLevel;
  event_type: EventType;
  message?: string;
  data_json?: string;
}

export interface JobCapacity {
  global_max_concurrent_jobs: number;
  max_concurrent_per_job_type: Record<string, number>;
  max_concurrent_per_queue: Record<string, number>;
  queue_metrics?: Array<{
    queue_name: string;
    active_message_count: number;
    dead_letter_count: number;
    oldest_queued_job_age_seconds: number;
    probe_status: 'ok' | 'error';
    note?: string;
  }>;
  rate_limit_per_minute: number;
  queue_depth: number;
  worker_count: number;
  job_failure_rate_1h: number;
  job_failure_rate_24h: number;
  failed_runs_24h: number;
  total_runs_24h: number;
  oldest_queued_job_age_seconds: number;
}

export interface WorkerLoadMetrics {
  worker_instance_id: string;
  busy: boolean;
  available: boolean;
  current_running_jobs: number;
  running_task_types: string[];
  total_jobs_24h: number;
  total_jobs_all_time: number;
  time_under_load_seconds_24h: number;
  load_total_percent_24h: number;
}

export interface WorkerCapacitySummary {
  total_workers: number;
  busy_workers: number;
  available_workers: number;
  total_running_jobs: number;
  total_jobs_24h: number;
  total_jobs_all_time: number;
  total_time_under_load_seconds_24h: number;
  average_load_total_percent_24h: number;
  task_family_counts: Record<string, number>;
}

export interface WorkerCapacityResponse {
  workers: WorkerLoadMetrics[];
  summary: WorkerCapacitySummary;
}

export interface JobDefinitionCreateRequest {
  job_group?: string | null;  // e.g., "workforce", "finance", "hr"
  name: string;
  job_type: string;
  description?: string;
  is_enabled?: boolean;
  default_queue_name?: string;
  default_priority?: number;
  timeout_seconds?: number;
  max_attempts?: number;
  schema_version?: number;
}

export interface JobDefinitionUpdateRequest {
  job_group?: string | null;  // e.g., "workforce", "finance", "hr"
  name?: string;
  description?: string;
  is_enabled?: boolean;
  default_queue_name?: string;
  default_priority?: number;
  timeout_seconds?: number;
  max_attempts?: number;
  schema_version?: number;
}

export interface JobScheduleCreateRequest {
  job_definition_id: string;
  cron_expression: string;
  timezone?: string;
  is_enabled?: boolean;
  schedule_payload_json?: string;
  description?: string;
}

export interface JobScheduleUpdateRequest {
  cron_expression?: string;
  timezone?: string;
  is_enabled?: boolean;
  schedule_payload_json?: string;
  description?: string;
}

export interface JobRunTriggerRequest {
  payload_json?: string | Record<string, unknown> | null;
  priority?: number;
  idempotency_key?: string | null;
  scheduled_for_utc?: string; // Phase 1: Future scheduled run (backend Phase 3)
}

export interface JobListResponse {
  jobs: JobDefinition[];
  total: number;
}

export interface JobScheduleListResponse {
  schedules: JobSchedule[];
  total: number;
}

export interface JobRunListResponse {
  runs: JobRun[];
  total: number;
}

export interface JobRunDetailResponse {
  run: JobRun;
  events: JobRunEvent[];
}

/**
 * Venue Management types
 */
export interface Venue {
  venue_id: string;
  name: string;
  code?: string | null;
  country_code?: string | null;
  region?: string | null;
  is_active: boolean;
  is_franchise: boolean;
  description?: string | null;
  brand_id?: string | null;
  brand_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  created_at: string;
  updated_at: string;
  mappings: VenueMapping[];
  managers: VenueManager[];
}

export interface VenueMapping {
  mapping_id: string;
  venue_id: string;
  source_system: string;
  source_venue_id: string;
  source_venue_name?: string | null;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface VenueManager {
  venue_manager_id: string;
  venue_id: string;
  user_id: string;
  user_email?: string | null;
  user_display_name?: string | null;
  manager_type: 'VM' | 'RM' | 'CM' | 'MD' | 'ADM';
  assigned_at: string;
  assigned_by_user_id?: string | null;
}

export interface WorkforceOffice {
  office_id: string;
  name: string;
  source_key: string;
  source_system: string;
}

export interface VenueCreateRequest {
  name: string;
  code?: string;
  country_code?: string;
  region?: string;
  description?: string;
  is_active?: boolean;
  is_franchise?: boolean;
}

export interface VenueUpdateRequest {
  name?: string;
  code?: string;
  country_code?: string;
  region?: string;
  description?: string;
  is_active?: boolean;
  is_franchise?: boolean;
  brand_id?: string | null;
}

export interface VenueMappingCreateRequest {
  source_system: string;
  source_venue_id: string;
  source_venue_name?: string;
  is_primary?: boolean;
}

export interface VenueMappingUpdateRequest {
  source_venue_name?: string;
  is_primary?: boolean;
}

export interface VenueManagerAssignRequest {
  user_ids: string[];
  manager_type: 'VM' | 'RM' | 'CM' | 'MD' | 'ADM';
}

export interface VenueListResponse {
  venues: Venue[];
  total: number;
}

export interface VenueMappingListResponse {
  mappings: VenueMapping[];
  total: number;
}

export interface VenueManagerListResponse {
  managers: VenueManager[];
  total: number;
}

export interface WorkforceOfficeListResponse {
  offices: WorkforceOffice[];
  total: number;
}

/**
 * Workforce Dashboard types
 */
export interface DashboardStats {
  total_employees: number;
  active_employees: number;
  new_hires_this_month: number;
  sick_leave_count: number;
  sick_leave_percentage: number;
  total_departments: number;
  total_teams: number;
  pending_leave_requests: number;
  average_contract_hours: number;
}

export interface Employee {
  id: string;
  first_name?: string;
  insertion?: string;
  last_name?: string;
  start_date?: string;
  status: 'active' | 'inactive';
  office_id?: string;
  /** Office display name (venue; de-hashed from backend); use for Name / Venue column */
  office_name?: string | null;
  department_id?: string;
  department_name?: string;
  function?: string;
  personnel_number?: string;
  /** Compliance: VOG yes/no (from DB column Vog) */
  vog?: string | null;
  /** @deprecated Use vog (yes/no) */
  vog_date?: string | null;
  /** Compliance: Bedrijfshulpverlener certification */
  bhv?: string | null;
  /** Compliance: Sociale Hygiene certification */
  sociale_hygiene?: string | null;
  /** Compliance: Sleutelhouder (key holder) status */
  sleutelhouder?: string | null;
}

export interface EmployeeListResponse {
  employees: Employee[];
  total: number;
}

export interface Department {
  id: string;
  name: string;
  office_id: string;
  /** Office display name (de-hashed from backend); use for UI instead of office_id */
  office_name?: string | null;
  employee_count: number;
}

export interface DepartmentListResponse {
  departments: Department[];
  total: number;
}

export interface WorkforceOfficeWithRegion {
  office_id: string;
  name: string;
  region?: string | null;
}

export interface WorkforceOfficeListWithRegionResponse {
  offices: WorkforceOfficeWithRegion[];
  total: number;
}

export interface Sickness {
  id: string;
  employee_id: string;
  /** Employee display label (de-hashed from backend); use for UI instead of employee_id */
  employee_display_name?: string | null;
  start_date: string;
  end_date?: string;
  days?: number;
  hours?: number;
  type?: string;
  type_name?: string;
  department_id?: string;
  office_id?: string;
  /** Office display name (de-hashed from backend); use for UI instead of office_id */
  office_name?: string | null;
}

export interface SicknessListResponse {
  sickness: Sickness[];
  total: number;
}

export interface Leave {
  id: string;
  employee_id: string;
  /** Employee display label (de-hashed from backend); use for UI instead of employee_id */
  employee_display_name?: string | null;
  start_date: string;
  end_date: string;
  days?: number;
  hours?: number;
  type?: string;
  status: 'pending' | 'approved' | 'rejected';
  department_id?: string;
  office_id?: string;
  /** Office display name (de-hashed from backend); use for UI instead of office_id */
  office_name?: string | null;
}

export interface LeaveListResponse {
  leave: Leave[];
  total: number;
}

/** Planning & Deployment analytics: planned vs worked hours per office */
export interface PlanningDeploymentOffice {
  office_id: string;
  office_name: string;
  accountant_id?: string;
  total_planned_hours: number;
  stagiaire_hours: number;
  sick_hours: number;
  leave_hours: number;
  adjusted_planned_hours: number;
  total_worked_hours: number;
  planned_personnel_costs: number;
  planning_efficiency: number | null;
  variance_hours: number;
}

export interface PlanningRecord {
  source_key: string;
  office_id: string;
  office_name?: string | null;
  employee_id: string;
  date: string;
  start_time?: string | null;
  end_time?: string | null;
  hours?: number | null;
}

/** Descriptives: per-office analytics (out-of-hours %, avg hours/employee) */
export interface OfficeAnalyticsDescriptives {
  office_id: string;
  office_name: string;
  total_worked_hours: number;
  out_of_hours_count: number;
  out_of_hours_percentage: number;
  active_employees: number;
  average_hours_per_employee: number;
}

/** Descriptives: single record for shift before 09:00 or after 18:00 */
export interface OutOfHoursRecord {
  office_id: string;
  office_name: string;
  employee_id: string;
  employee_name: string;
  personnel_number?: string | null;
  function_name?: string | null;
  department_name?: string | null;
  date: string;
  enter_time: string | null;
  exit_time: string | null;
  hours: number;
  hours_before_opening: number;
  hours_after_closing: number;
  reason: string;
}

/** Descriptives: per-employee totals for anomaly checks */
export interface EmployeeHoursAnalytics {
  employee_id: string;
  employee_name: string;
  personnel_number?: string | null;
  office_id: string;
  office_name: string;
  department_name?: string | null;
  function_name?: string | null;
  total_hours: number;
  total_records: number;
  out_of_hours_records: number;
  out_of_hours_hours: number;
}

/** Descriptives: total shifts and hours in period */
export interface ShiftsSummary {
  total_shifts: number;
  total_hours: number;
  date_range: { start: string; end: string };
}

/** Personnel stability: per-office row. Churn = (left in period / avg employees) × 100. */
export interface StabilityOfficeRow {
  office_id: string;
  office_name: string;
  accountant_id?: string;
  active: number; // active at end_date
  /** Number who left in the selected period (EndDate in [period_start, period_end]) */
  inactive: number;
  sick: number;
  churn_pct: number;
  sick_pct: number;
  stability_score: number;
}

/** Personnel stability analytics. Churn measured over period_start–period_end. */
export interface StabilityResponse {
  total_active: number;
  /** Total number who left in the selected period */
  total_inactive: number;
  new_employees_3m: number;
  churn_rate: number;
  sickness_rate: number;
  offices: StabilityOfficeRow[];
  period_start?: string;
  period_end?: string;
}

/** Administration & HR: single data quality issue (Mockup Staff-Insight-V2) */
export interface HRDataIssue {
  employee_id: string;
  employee_name: string;
  office_id: string;
  office_name: string;
  issue_type: string;
  severity: 'critical' | 'warning' | 'info';
  field: string;
  current_value?: string | null;
  expected_value?: string | null;
  description: string;
  /** Job/function title when assigned (for open-issues table) */
  function_name?: string | null;
}

/** Administration & HR: per-office completeness summary */
export interface HRControlSummary {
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
}

/**
 * Facilities Matrix (facilities.MatrixRules)
 */
export type MatrixImpactLevel = 'laag' | 'midden' | 'hoog' | 'critical';
export type MatrixResolverType = 'intern_td' | 'extern_expert';

export interface FacilitiesMatrixRule {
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
  impact_level: MatrixImpactLevel;
  resolver_type: MatrixResolverType;
  supplier?: string | null;
  materials_in_stock: boolean;
  material_lead_time?: string | null;
  is_active: boolean;
  sort_order: number;
  version_no: number;
  valid_from: string;
  valid_to?: string | null;
  created_at: string;
  updated_at: string;
  created_by_user_id?: string | null;
  updated_by_user_id?: string | null;
}

export interface FacilitiesMatrixRuleCreateRequest {
  category_key: string;
  category_label: string;
  sub_category_key: string;
  sub_category_label: string;
  requirement_key: string;
  requirement_question: string;
  answer_key: string;
  answer_label: string;
  pop_up_tip?: string | null;
  impact_level: MatrixImpactLevel;
  resolver_type: MatrixResolverType;
  supplier?: string | null;
  materials_in_stock: boolean;
  material_lead_time?: string | null;
  is_active?: boolean;
  sort_order?: number;
  version_no?: number;
  valid_to?: string | null;
}

export type FacilitiesMatrixRuleUpdateRequest = Partial<FacilitiesMatrixRuleCreateRequest>;

export type FacilitiesResolverQueue = 'internal_td_queue' | 'external_expert_queue';

export interface FacilitiesVenueResponderAssignment {
  assignment_id: string;
  venue_id: string;
  responder_user_id: string;
  resolver_queue: FacilitiesResolverQueue;
  priority: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by_user_id?: string | null;
  updated_by_user_id?: string | null;
}

export interface FacilitiesVenueResponderAssignmentUpsertRequest {
  venue_id: string;
  responder_user_id: string;
  resolver_queue: FacilitiesResolverQueue;
  priority?: number;
  is_active?: boolean;
}

export interface FacilitiesTicketingVenueOption {
  venue_id: string;
  name: string;
  code?: string | null;
  country_code?: string | null;
  region?: string | null;
}

export interface FacilitiesTicketingVenueListResponse {
  venues: FacilitiesTicketingVenueOption[];
  total: number;
}

export type PreventiveScheduleStatus = 'active' | 'paused' | 'archived';
export type PreventiveScheduleType = 'maintenance' | 'inspection' | 'safety' | 'cleaning' | 'vendor';
export type PreventiveFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type PreventiveInstanceStatus =
  | 'scheduled'
  | 'due'
  | 'overdue'
  | 'todo'
  | 'in_progress'
  | 'under_review'
  | 'approved'
  | 'completed';

export interface PreventiveChecklistItem {
  id: string;
  label: string;
  required: boolean;
  sort_order?: number;
}

export interface PreventiveSchedule {
  id: string;
  name: string;
  type: PreventiveScheduleType;
  venue_id: string;
  venue_name?: string | null;
  area: string;
  frequency: PreventiveFrequency;
  interval: number;
  recurrence_rule: string;
  region?: string | null;
  status: PreventiveScheduleStatus;
  start_date: string;
  end_date?: string | null;
  checklist_template: PreventiveChecklistItem[];
  assigned_to_name?: string | null;
  created_at: string;
}

export interface PreventiveInstance {
  id: string;
  schedule_id: string;
  due_date: string;
  status: PreventiveInstanceStatus;
  completed_at?: string | null;
  completed_by_name?: string | null;
  ticket_id?: string | null;
  schedule_name?: string | null;
  venue_id?: string | null;
  venue_name?: string | null;
  area?: string | null;
  submitted_at?: string | null;
  submitted_by_name?: string | null;
}

export interface PreventiveScheduleListResponse {
  schedules: PreventiveSchedule[];
  total: number;
}

export interface PreventiveInstanceListResponse {
  instances: PreventiveInstance[];
  total: number;
}

export interface PreventiveSubmissionChecklistItem {
  checklist_item_id?: string | null;
  label: string;
  required: boolean;
  checked: boolean;
  note?: string | null;
  sort_order?: number;
}

export interface PreventiveSubmissionAttachment {
  file_name: string;
  content_type?: string;
  file_data_url: string;
}

export interface PreventiveInstanceSubmitRequest {
  checklist_items: PreventiveSubmissionChecklistItem[];
  comment?: string;
  attachments?: PreventiveSubmissionAttachment[];
}

export interface PreventiveInstanceReviewRequest {
  decision: 'approve' | 'reject';
  review_comment?: string;
  return_to_state?: 'todo' | 'in_progress';
}

export interface PreventiveInstanceSubmissionChecklistItem {
  submission_item_id: string;
  checklist_item_id?: string | null;
  label: string;
  required: boolean;
  checked: boolean;
  note?: string | null;
  sort_order: number;
}

export interface PreventiveInstanceSubmissionAttachment {
  attachment_id: string;
  file_name: string;
  content_type?: string | null;
  file_data_url: string;
  uploaded_by_user_id: string;
  uploaded_by_name?: string | null;
  uploaded_at: string;
}

export interface PreventiveInstanceSubmission {
  submission_id: string;
  instance_id: string;
  submission_status: 'submitted' | 'approved' | 'rejected';
  submitted_by_user_id: string;
  submitted_by_name?: string | null;
  submitted_at: string;
  submit_comment?: string | null;
  reviewed_by_user_id?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_comment?: string | null;
  return_to_state?: 'todo' | 'in_progress' | null;
  checklist_items: PreventiveInstanceSubmissionChecklistItem[];
  attachments: PreventiveInstanceSubmissionAttachment[];
}

export interface PreventiveInstanceContext {
  instance: PreventiveInstance;
  checklist_template: PreventiveChecklistItem[];
  latest_submission?: PreventiveInstanceSubmission | null;
}

export interface PreventiveReviewQueueResponse {
  items: PreventiveInstanceContext[];
  total: number;
}

export interface PreventiveScheduleCreateRequest {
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
  checklist_template: Array<{
    label: string;
    required: boolean;
  }>;
}

export interface FacilitiesTicketingMatrixOption {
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
  impact_level: MatrixImpactLevel;
  resolver_type: MatrixResolverType;
  sort_order: number;
}

export type FacilitiesTicketStatus = 'unassigned' | 'assigned' | 'planned' | 'done';
export type FacilitiesTicketUrgency = 'low' | 'medium' | 'high' | 'critical';
export type FacilitiesTicketAutoAssignmentQueue = 'internal_td_queue' | 'external_expert_queue';
export type FacilitiesTicketWorkflowAction = 'materials_ordered' | 'complication';

export interface FacilitiesTicketSelectedAnswer {
  ticket_requirement_answer_id: string;
  matrix_rule_id: string;
  requirement_key: string;
  requirement_question_snapshot: string;
  answer_key: string;
  answer_label_snapshot: string;
  pop_up_tip?: string | null;
  impact_level: MatrixImpactLevel;
  resolver_type: MatrixResolverType;
  sort_order: number;
  created_at: string;
}

export interface FacilitiesTicketIssueAttachment {
  attachment_id: string;
  ticket_id: string;
  blob_path: string;
  original_file_name: string;
  content_type?: string | null;
  file_size_bytes: number;
  uploaded_by_user_id: string;
  uploaded_by_display_name?: string | null;
  uploaded_by_email?: string | null;
  uploaded_at: string;
  access_url?: string | null;
}

export interface FacilitiesTicket {
  ticket_id: string;
  venue_id: string;
  venue_name?: string | null;
  matrix_rule_id?: string | null;
  category_key: string;
  sub_category_key: string;
  requirement_key: string;
  answer_key: string;
  category_label_snapshot: string;
  sub_category_label_snapshot: string;
  requirement_question_snapshot: string;
  answer_label_snapshot: string;
  description: string;
  review_notes?: string | null;
  status: FacilitiesTicketStatus;
  urgency: FacilitiesTicketUrgency;
  auto_assignment_queue: FacilitiesTicketAutoAssignmentQueue;
  assigned_to_user_id?: string | null;
  assigned_to_display_name?: string | null;
  assigned_to_email?: string | null;
  requested_by_user_id: string;
  requested_by_display_name?: string | null;
  requested_by_email?: string | null;
  planned_for_date?: string | null;
  has_materials_ordered?: boolean;
  has_complication?: boolean;
  latest_material_delivery_date?: string | null;
  complication_types?: string[];
  selected_answers?: FacilitiesTicketSelectedAnswer[];
  issue_attachments?: FacilitiesTicketIssueAttachment[];
  sla_due_at?: string | null;
  closed_at?: string | null;
  vm_approved_at?: string | null;
  vm_approved_by_user_id?: string | null;
  vm_review_outcome?: 'happy' | 'unhappy' | null;
  vm_review_note?: string | null;
  rm_approved_at?: string | null;
  rm_approved_by_user_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FacilitiesVenueRolesResponse {
  manager_types: string[];
}

export interface FacilitiesTicketListResponse {
  tickets: FacilitiesTicket[];
  total: number;
}

export interface FacilitiesOverviewKpis {
  open_tickets_as_of: number;
  closed_tickets_period: number;
  open_with_complication: number;
  open_with_materials_ordered: number;
  critical_open_over_8h: number;
}

export interface FacilitiesOverviewImpactCount {
  impact: 'critical' | 'high' | 'medium' | 'low';
  count: number;
}

export interface FacilitiesOverviewAgingBucket {
  bucket: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface FacilitiesOverviewMonthlyFlow {
  month: string;
  open_on_first: number;
  new_tickets: number;
  closed_tickets: number;
}

export interface FacilitiesOverviewRegionalImpact {
  region: string;
  impacts: FacilitiesOverviewImpactCount[];
}

export interface FacilitiesOverviewTopVenue {
  venue_id: string;
  venue_name: string;
  region?: string | null;
  open_count: number;
}

export interface FacilitiesOverviewAnalyticsResponse {
  start_date: string;
  end_date: string;
  as_of_date: string;
  kpis: FacilitiesOverviewKpis;
  impact_open_distribution: FacilitiesOverviewImpactCount[];
  aging_by_urgency_buckets: FacilitiesOverviewAgingBucket[];
  monthly_flow: FacilitiesOverviewMonthlyFlow[];
  regional_impact_open: FacilitiesOverviewRegionalImpact[];
  top_open_venues: FacilitiesOverviewTopVenue[];
}

export interface FacilitiesSlaKpis {
  sla_breaches_open: number;
  breaching_in_3_days: number;
  stuck_awaiting_materials_over_7_days: number;
  mtta_hours: number;
  mttr_hours: number;
}

export interface FacilitiesSlaTrendPoint {
  month: string;
  breach_rate_pct: number;
  closed_count: number;
  breaches_count: number;
}

export interface FacilitiesMttrByRegionPoint {
  region: string;
  mttr_hours: number;
}

export interface FacilitiesMttrByRegionUrgencyPoint {
  region: string;
  urgency: string;
  mttr_hours: number;
  resolved_count: number;
}

export interface FacilitiesSlaPerformanceResponse {
  start_date: string;
  end_date: string;
  as_of_date: string;
  kpis: FacilitiesSlaKpis;
  monthly_sla_trend: FacilitiesSlaTrendPoint[];
  mttr_by_region: FacilitiesMttrByRegionPoint[];
  mttr_by_region_urgency: FacilitiesMttrByRegionUrgencyPoint[];
  breach_heatmap: Array<{
    category_key: string;
    sub_category_key: string;
    urgency: string;
    closed_count: number;
    breaches_count: number;
    breach_rate_pct: number;
  }>;
  venue_mttr_ranking: Array<{
    venue_id: string;
    venue_name: string;
    mttr_hours: number;
    resolved_count: number;
  }>;
  longest_aging_open_tickets: Array<{
    ticket_id: string;
    venue_id: string;
    venue_name: string;
    region: string;
    status: string;
    urgency: string;
    impact: string;
    category_key: string;
    assigned_to_display_name?: string | null;
    age_hours: number;
    sla_breached: boolean;
    has_complication: boolean;
  }>;
  status_stagnation: Array<{
    status_key: string;
    threshold_hours: number;
    open_count: number;
    breached_count: number;
    sla_breached_open_count: number;
  }>;
  complication_analytics: {
    open_with_complication: number;
    avg_open_complication_age_hours: number;
    mttr_hours_with_complication: number;
    mttr_hours_without_complication: number;
    breach_rate_with_complication_pct: number;
    breach_rate_without_complication_pct: number;
  };
}

export interface FacilitiesTicketCreateRequest {
  venue_id: string;
  matrix_rule_id?: string;
  matrix_rule_ids?: string[];
  description: string;
  media_asset_ids?: string[];
  issue_attachments?: Array<{
    file_name: string;
    content_type?: string;
    file_data_base64: string;
  }>;
  // Backward compatibility for legacy callers.
  issue_attachment?: {
    file_name: string;
    content_type?: string;
    file_data_base64: string;
  };
}

export interface FacilitiesTicketUpdateRequest {
  status?: FacilitiesTicketStatus;
  assigned_to_user_id?: string | null;
  urgency?: FacilitiesTicketUrgency;
  planned_for_date?: string;
  workflow_action?: FacilitiesTicketWorkflowAction;
  material_order_confirmation_image_data_url?: string;
  material_order_invoice_image_data_url?: string;
  material_order_details?: string;
  material_order_expected_delivery_date?: string;
  complication_type?: string;
  complication_note?: string | null;
  resolution_note?: string | null;
}

export interface FacilitiesTicketApproveRequest {
  role: 'vm' | 'rm';
  vm_review_outcome?: 'happy' | 'unhappy';
  vm_review_note?: string | null;
}

export interface FacilitiesTicketRejectRequest {
  role: 'vm' | 'rm';
  comment: string;
}

export type FacilitiesTicketMessageVisibility = 'public' | 'internal';
export type FacilitiesTicketInfoRequestStatus = 'open' | 'answered' | 'closed';
export type FacilitiesTicketTimelineKind = 'event' | 'message' | 'info_request';

export interface FacilitiesTicketMessage {
  message_id: string;
  ticket_id: string;
  author_user_id: string;
  author_display_name?: string | null;
  author_email?: string | null;
  body: string;
  visibility: FacilitiesTicketMessageVisibility;
  created_at: string;
  edited_at?: string | null;
}

export interface FacilitiesTicketMessageCreateRequest {
  body: string;
  visibility?: FacilitiesTicketMessageVisibility;
}

export interface FacilitiesTicketInfoRequest {
  info_request_id: string;
  ticket_id: string;
  requested_by_user_id: string;
  requested_by_display_name?: string | null;
  requested_by_email?: string | null;
  target_user_id?: string | null;
  target_user_display_name?: string | null;
  target_user_email?: string | null;
  question: string;
  status: FacilitiesTicketInfoRequestStatus;
  answer_text?: string | null;
  answered_by_user_id?: string | null;
  answered_by_display_name?: string | null;
  answered_by_email?: string | null;
  requested_at: string;
  answered_at?: string | null;
  closed_at?: string | null;
  attachments?: FacilitiesTicketInfoRequestAttachment[];
}

export interface FacilitiesTicketInfoRequestAttachment {
  attachment_id: string;
  info_request_id: string;
  ticket_id: string;
  attachment_scope: 'request' | 'answer';
  blob_path: string;
  original_file_name: string;
  content_type?: string | null;
  file_size_bytes: number;
  uploaded_by_user_id: string;
  uploaded_by_display_name?: string | null;
  uploaded_by_email?: string | null;
  uploaded_at: string;
  access_url?: string | null;
}

export interface FacilitiesTicketInfoRequestCreateRequest {
  question: string;
  target_user_id?: string;
  media_asset_ids?: string[];
  attachment?: {
    file_name: string;
    content_type?: string;
    file_data_base64: string;
  };
}

export interface FacilitiesTicketInfoRequestAnswerRequest {
  answer: string;
  close?: boolean;
  media_asset_ids?: string[];
  attachment?: {
    file_name: string;
    content_type?: string;
    file_data_base64: string;
  };
}

export type FacilitiesMediaKind = 'image' | 'video' | 'document';
export type FacilitiesUploadSessionContextType = 'ticket_issue' | 'info_request_request' | 'info_request_answer';
export type FacilitiesUploadSessionStatus = 'active' | 'completed' | 'aborted' | 'expired';

export interface FacilitiesUploadSessionPart {
  upload_part_id: string;
  upload_session_id: string;
  part_no: number;
  size_bytes: number;
  checksum_sha256: string;
  created_at: string;
}

export interface FacilitiesUploadSession {
  upload_session_id: string;
  context_type: FacilitiesUploadSessionContextType;
  ticket_id?: string | null;
  info_request_id?: string | null;
  venue_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  media_kind: FacilitiesMediaKind;
  checksum_sha256: string;
  part_size_bytes: number;
  parts_expected: number;
  status: FacilitiesUploadSessionStatus;
  upload_blob_path: string;
  media_asset_id?: string | null;
  created_by_user_id: string;
  expires_at: string;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  parts: FacilitiesUploadSessionPart[];
}

export interface FacilitiesUploadSessionCreateRequest {
  context_type: FacilitiesUploadSessionContextType;
  ticket_id?: string;
  info_request_id?: string;
  venue_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  media_kind: FacilitiesMediaKind;
  checksum_sha256: string;
}

export interface FacilitiesUploadSessionCompleteResponse {
  upload_session_id: string;
  media_asset_id: string;
  status: FacilitiesUploadSessionStatus;
  processing_job_run_id?: string | null;
}

export interface FacilitiesTicketTimelineItem {
  kind: FacilitiesTicketTimelineKind;
  occurred_at: string;
  title: string;
  detail?: string | null;
  created_by_user_id?: string | null;
  created_by_display_name?: string | null;
  created_by_email?: string | null;
  reference_id?: string | null;
}

export interface FacilitiesTicketMaterialOrder {
  material_order_id: string;
  ticket_id: string;
  order_details: string;
  expected_delivery_date: string;
  order_confirmation_image_data_url: string;
  invoice_image_data_url: string;
  created_at: string;
  created_by_user_id?: string | null;
  created_by_display_name?: string | null;
}

export interface FacilitiesTicketTimelineResponse {
  items: FacilitiesTicketTimelineItem[];
  info_requests: FacilitiesTicketInfoRequest[];
  messages: FacilitiesTicketMessage[];
  material_orders?: FacilitiesTicketMaterialOrder[];
}

// --- Integrations (OAuth providers) ---
export interface OAuthProvider {
  provider_id: string;
  provider_name: string;
  display_name: string;
  token_url: string;
  authorize_url?: string | null;
  scopes?: string | null;
  environment: string;
  status: string;
  last_refreshed_at?: string | null;
  token_expires_at?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OAuthProviderCreateRequest {
  provider_name: string;
  display_name: string;
  token_url: string;
  authorize_url?: string | null;
  scopes?: string | null;
  environment?: 'production' | 'acceptance' | 'development';
}

export interface OAuthProviderListResponse {
  providers: OAuthProvider[];
  total: number;
}

export interface OAuthConnectResponse {
  authorize_url: string;
  state: string;
}

// --- Email Templates ---
export interface EmailTemplate {
  template_id: string;
  slug: string;
  display_name: string;
  description?: string | null;
  category: string;
  from_address: string;
  subject_template: string;
  body_html: string;
  variables_schema?: string | null;
  is_active: boolean;
  version: number;
  locale: string;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmailTemplateListResponse {
  templates: EmailTemplate[];
  total: number;
}

export interface EmailTemplateCreateRequest {
  slug: string;
  display_name: string;
  description?: string | null;
  category?: string;
  from_address?: string;
  subject_template: string;
  body_html: string;
  variables_schema?: string | null;
  locale?: string;
}

export interface EmailTemplateUpdateRequest {
  display_name?: string;
  description?: string | null;
  category?: string;
  from_address?: string;
  subject_template?: string;
  body_html?: string;
  variables_schema?: string | null;
  is_active?: boolean;
}

export interface EmailTemplatePreviewRequest {
  variables?: Record<string, string>;
  locale?: string;
}

export interface EmailTemplatePreviewResponse {
  subject: string;
  body_html: string;
  from_address: string;
}

export interface EmailTestSendRequest {
  to: string;
  variables?: Record<string, string>;
  locale?: string;
}

export interface EmailTemplateVersion {
  template_version_id: string;
  template_id: string;
  version: number;
  subject_template: string;
  body_html: string;
  variables_schema?: string | null;
  created_by?: string | null;
  created_at: string;
}

// --- Mailing Rules ---
export interface RecipientConfig {
  type: 'static' | 'role' | 'variable' | 'venue_role' | 'all_users';
  emails?: string[];
  roles?: string[];
  variable?: string;
  venue_roles?: string[];
}

export interface MailingRule {
  mailing_rule_id: string;
  rule_name: string;
  description?: string | null;
  is_active: boolean;
  template_id?: string | null;
  inline_subject?: string | null;
  inline_body_html?: string | null;
  from_address?: string | null;
  recipients_config: string;
  cc_recipients_config?: string | null;
  trigger_type: string;
  event_type?: string | null;
  event_filters?: string | null;
  schedule_config?: string | null;
  next_run_at?: string | null;
  last_run_at?: string | null;
  scope: string;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MailingRuleListResponse {
  rules: MailingRule[];
  total: number;
}

export interface MailingRuleCreateRequest {
  rule_name: string;
  description?: string | null;
  template_id?: string | null;
  inline_subject?: string | null;
  inline_body_html?: string | null;
  from_address?: string | null;
  recipients_config: RecipientConfig[];
  cc_recipients_config?: RecipientConfig[] | null;
  trigger_type: 'event' | 'scheduled';
  event_type?: string | null;
  event_filters?: Record<string, unknown> | null;
  schedule_config?: Record<string, unknown> | null;
  scope?: string;
}

export interface MailingRuleUpdateRequest {
  rule_name?: string;
  description?: string | null;
  is_active?: boolean;
  template_id?: string | null;
  inline_subject?: string | null;
  inline_body_html?: string | null;
  from_address?: string | null;
  recipients_config?: RecipientConfig[] | null;
  cc_recipients_config?: RecipientConfig[] | null;
  trigger_type?: 'event' | 'scheduled';
  event_type?: string | null;
  event_filters?: Record<string, unknown> | null;
  schedule_config?: Record<string, unknown> | null;
  scope?: string;
}

export interface MailingRulePreviewRequest {
  sample_context?: Record<string, string>;
}

export interface MailingRulePreviewResponse {
  subject: string;
  body_html: string;
  from_address: string;
  resolved_to: string[];
  resolved_cc: string[];
}

// --- Send Log ---
export interface SendLogEntry {
  send_log_id: string;
  mailing_rule_id?: string | null;
  template_id?: string | null;
  template_version?: number | null;
  from_address: string;
  to_addresses: string;
  cc_addresses?: string | null;
  subject_rendered: string;
  status: string;
  graph_message_id?: string | null;
  error_message?: string | null;
  context_type?: string | null;
  context_id?: string | null;
  event_type?: string | null;
  queued_at?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface SendLogListResponse {
  entries: SendLogEntry[];
  total: number;
}

// --- HR / Loket Employee Management ---
export type HREmployeeRequestStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'processing'
  | 'completed'
  | 'failed'

export type HREmployeeRequestType = 'new' | 'extension' | 'change' | 'ending'

export type HREmploymentType = 'fulltime' | 'parttime' | 'zero_hours'

export interface HREmployeeRequest {
  request_id: string
  requester_user_id: string
  approver_user_id?: string | null
  employee_first_name: string
  employee_last_name: string
  employee_email?: string | null
  birth_date?: string | null
  request_type: HREmployeeRequestType
  employment_type?: HREmploymentType | null
  venue_id: string
  venue_name?: string | null
  loket_employer_id?: string | null
  status: HREmployeeRequestStatus
  rejection_reason?: string | null
  employee_type_id?: string | null
  start_date?: string | null
  end_date?: string | null
  hours_per_week?: number | null
  change_type?: string | null
  change_old_value?: string | null
  change_new_value?: string | null
  termination_type?: string | null
  loket_concept_employee_id?: string | null
  loket_employee_id?: string | null
  loket_status?: string | null
  approved_at?: string | null
  rejected_at?: string | null
  completed_at?: string | null
  created_at: string
  updated_at?: string | null
  onboarding_form_submitted_at?: string | null
}

export interface HREmployeeRequestListResponse {
  requests: HREmployeeRequest[]
  total: number
}

export interface HREmployeeRequestCreateRequest {
  employee_first_name: string
  employee_last_name: string
  employee_email: string
  birth_date?: string
  venue_id: string
  request_type: HREmployeeRequestType
  employee_type_id?: string
  employment_type?: HREmploymentType
  start_date?: string
  hours_per_week?: number
}

export interface HREmployeeType {
  employee_type_id: string
  name: string
  description?: string | null
  is_active?: boolean
  created_at?: string
}

export interface HRSalaryMapping {
  salary_mapping_id: string
  employee_type_id: string
  age_from: number
  age_to: number
  base_salary: number
  holiday_money: number
  holiday_pay: number
  is_active: boolean
}

export interface HRSalaryMappingCreateRequest {
  employee_type_id: string
  age_from: number
  age_to: number
  base_salary: number
  holiday_money?: number
  holiday_pay?: number
}

export interface HRContractTemplate {
  contract_template_id: string
  name: string
  loket_template_id?: string | null
  employment_type: string
  is_active: boolean
}

export interface ContractActionRecord {
  contract_action_id: string
  employee_request_id: string
  action_type: string
  loket_document_id?: string | null
  signature_status?: string | null
  error_message?: string | null
  created_at: string
  completed_at?: string | null
}

export interface SignatureStatusResponse {
  signature_status?: string | null
  loket_status?: string | null
  signers: Array<Record<string, unknown>>
  raw?: Record<string, unknown> | null
  message?: string | null
}

export interface HRFunctionMapping {
  mapping_id: string
  employee_type_id: string
  venue_id: string
  loket_function_key: string
  loket_function_name?: string | null
}

export interface HRRequestPermission {
  permission_id: string
  employee_type_id: string
  request_type: string
  min_requester_level: string
  min_approver_level: string
  is_active: boolean
  created_at: string
}

// --- Contract Type Mappings ---

export interface HRContractTypeMapping {
  mapping_id: string
  employee_type_id: string
  venue_id: string
  contract_type: string
  age_from: number
  age_to: number
  loket_template_id?: string | null
  template_name?: string | null
  description?: string | null
  is_active: boolean
}

export interface HRContractTypeMappingCreate {
  employee_type_id: string
  venue_id: string
  contract_type: string
  age_from?: number
  age_to?: number
  loket_template_id?: string | null
  template_name?: string | null
  description?: string | null
}

export interface LoketFunction {
  function_id: string
  external_function_id: string
  employer_id: string
  name: string
  code?: string | null
  employer_name: string
  is_active: boolean
}

export interface LoketDocumentTemplate {
  template_id: string
  external_template_id: string
  employer_id: string
  description: string | null
  target_category: string | null
  year: number | null
  employer_name: string
  is_active: boolean
}

// --- Master Templates ---

export interface HRMasterTemplate {
  master_template_id: string
  name: string
  blob_path: string
  contract_type: string
  employee_type_id?: string | null
  category?: string | null
  description?: string | null
  is_active: boolean
  created_at: string
}

export interface HRMasterTemplateCreate {
  name: string
  contract_type: string
  employee_type_id?: string | null
  category?: string | null
  description?: string | null
}

// --- Generated Templates ---

export interface HRGeneratedTemplate {
  generated_template_id: string
  master_template_id: string
  salary_mapping_id: string
  version_label: string
  blob_path: string
  age_from: number
  age_to: number
  base_salary: number
  holiday_money: number
  holiday_pay: number
  total_salary_hourly: number
  pushed_to_loket_at?: string | null
  loket_template_id?: string | null
  is_active: boolean
  created_at: string
}

// --- HR Dashboard ---
export interface HRDashboardHeadcountItem {
  venue_id: string | null
  venue_name: string | null
  contract_type: string | null
  employment_type: string | null
  headcount: number
}

export interface HRDashboardContractExpiryItem {
  loket_employee_id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  end_date: string | null
  venue_id: string | null
  venue_name: string | null
  contract_type: string | null
  employment_type: string | null
}

export interface HRDashboardOnboardingItem {
  loket_status: string
  count: number
}

export interface HRDashboardSalaryItem {
  venue_id: string | null
  venue_name: string | null
  employment_type: string | null
  function_name: string | null
  employee_count: number
}

// --- Onboarding (public) ---
export interface OnboardingValidateResponse {
  is_valid: boolean
  employee_first_name?: string
  employee_last_name?: string
  venue_name?: string
  expires_at?: string
}

export interface OnboardingSubmitResponse {
  success: boolean
  message?: string
  error?: string
}

export interface OnboardingMetadataResponse {
  options?: string[]
  labels?: Record<string, string>
}

// --- Brand Management ---

export interface Brand {
  brand_id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
  updated_at: string
  active_pack_version?: number | null
  asset_count?: number | null
}

export interface BrandListResponse {
  brands: Brand[]
}

export interface DesignTokens {
  colors: Record<string, string>
  typography: Record<string, { fontFamily: string; fontWeight: string }>
  spacing: Record<string, string>
  radii: Record<string, string>
  borders: Record<string, string>
}

export interface ComponentPresets {
  [blockType: string]: Record<string, Record<string, string>>
}

export interface BrandConfig {
  sender?: { defaultFromAddress?: string; defaultFromName?: string }
  legal?: { companyName?: string; address?: string; unsubscribeText?: string; privacyUrl?: string }
  social?: Record<string, string>
  defaultLogoAssetId?: string | null
  localesSupported?: string[]
}

export interface BrandPack {
  brand_pack_id: string
  brand_id: string
  version: number
  status: 'draft' | 'published' | 'archived'
  tokens_json: string
  component_presets_json?: string | null
  config_json?: string | null
  published_at?: string | null
  published_by?: string | null
  created_at: string
  created_by?: string | null
}

export interface BrandPackListResponse {
  packs: BrandPack[]
}

export interface BrandAsset {
  asset_id: string
  brand_id: string
  asset_type: string
  category?: string | null
  name: string
  description?: string | null
  blob_path: string
  content_type: string
  size_bytes?: number | null
  width?: number | null
  height?: number | null
  alt_text?: string | null
  variant?: string | null
  locale?: string | null
  approval_status: string
  ops_tags?: string | null
  social_tags?: string | null
  created_by?: string | null
  created_at: string
  sas_url?: string | null
}

export interface BrandAssetListResponse {
  assets: BrandAsset[]
}

export interface BrandCreateRequest {
  name: string
  slug: string
}

export interface BrandPackCreateRequest {
  tokens_json: string
  component_presets_json?: string | null
  config_json?: string | null
  clone_from_latest?: boolean
}

export interface BrandPackUpdateRequest {
  tokens_json?: string
  component_presets_json?: string
  config_json?: string
}

// --- Email Builder (Saved Sections) ---

export interface SavedSection {
  section_id: string
  name: string
  description?: string | null
  category?: string | null
  body_json: string
  brand_id?: string | null
  thumbnail_url?: string | null
  created_by?: string | null
  created_at: string
  updated_at: string
}

export interface SavedSectionListResponse {
  sections: SavedSection[]
  total: number
}