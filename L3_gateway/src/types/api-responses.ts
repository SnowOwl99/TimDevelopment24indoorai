/**
 * API response types
 * Types for responses sent to L2 Frontend
 */

/**
 * Standard API response wrapper
 */
export interface ApiResponse<T = unknown> {
  data: T;
  meta?: {
    total?: number;
    limit?: number;
    offset?: number;
  };
}

/**
 * Error response
 */
export interface ErrorResponse {
  error: string;
  code?: string;
  details?: unknown;
}

/**
 * Dashboard response types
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

export interface DashboardResponse extends ApiResponse<Dashboard> {}
export interface DashboardsResponse extends ApiResponse<Dashboard[]> {}

/**
 * User response types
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

export interface UserProfileResponse extends ApiResponse<UserProfile> {}

/**
 * Data response types
 */
export interface DataRecord {
  [key: string]: unknown;
}

export interface DataResponse extends ApiResponse<DataRecord[]> {}

