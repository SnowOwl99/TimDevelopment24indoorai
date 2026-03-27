/**
 * Types for L4 service responses
 * These match the structure returned by L4 services
 */

/**
 * L4a App Services types
 */
export interface L4aDashboard {
  id: string;
  name: string;
  description?: string;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  owner_id: string;
}

export interface L4aCreateDashboardRequest {
  name: string;
  description?: string;
  config?: Record<string, unknown>;
}

/**
 * Planning & Deployment analytics (per office)
 */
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

export interface WorkedHoursBreakdown {
  total: number;
  stagiaire: number;
  sick: number;
  leave: number;
  adjusted: number;
}

export interface WorkforcePlanningRecord {
  source_key: string;
  office_id: string;
  office_name?: string;
  employee_id: string;
  date: string;
  start_time?: string | null;
  end_time?: string | null;
  hours?: number | null;
}

/**
 * L4b Data Access types
 */
export interface L4bDataRecord {
  [key: string]: unknown;
}

export interface L4bQueryParams {
  source: string;
  filters?: Record<string, unknown>;
  limit?: number;
  offset?: number;
}

/**
 * L4c Audit Viewer types
 */
export interface L4cAuditLog {
  id: string;
  timestamp: string;
  userId: string;
  action: string;
  resource: string;
  details?: Record<string, unknown>;
}

export interface L4cQueryParams {
  userId?: string;
  action?: string;
  resource?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

/**
 * L4a Identity Service types
 * These match the Pydantic schemas in L4a
 */
export interface Scope {
  // Legacy compatibility: some policy code treats this as unrestricted scope.
  all?: boolean;
  countries?: string[];
  venues?: string[];
  regions?: string[];
}

export interface RoleInfo {
  role_key: string;
  display_name: string;
  department_key: string;
  source: 'entra_group' | 'direct';
  scope: Scope | null;
}

export interface PermissionInfo {
  permission_key: string;
  resource: string;
  action: string;
}

// L4a returns permissions as flattened strings in AccessProfile
// But we also support PermissionInfo objects for internal use
export type Permission = string | PermissionInfo;

export interface AccessProfile {
  user: {
    user_id: string;
    entra_oid: string;
    email: string;
    display_name: string | null;
    department: string | null;
    job_title: string | null;
    is_active: boolean;
  };
  roles: RoleInfo[];
  permissions: string[]; // Flattened permission keys (e.g., "dashboards.read")
  scope: Scope | null;
  policy_version: string;
  computed_at: string;
  expires_at: string;
}

export interface IdentitySyncRequest {
  entra: {
    tenant_id: string;
    object_id: string;
    email: string;
    display_name: string;
    department?: string;
    job_title?: string;
    groups: string[];
    token_issued_at: string;
  };
  request_context: {
    correlation_id: string;
    ip: string | null;
    user_agent: string | null;
  };
}

export interface IdentitySyncResponse {
  access_profile: AccessProfile;
}

export interface IdentityEffectiveRequest {
  user_id?: string;
  entra_oid?: string;
  correlation_id?: string;
  ip?: string;
  user_agent?: string;
}

export interface IdentityEffectiveResponse {
  access_profile: AccessProfile;
}

