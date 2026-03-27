/**
 * API request types
 * Types for requests coming from L2 Frontend
 */

import { Session } from '../auth/types';

/**
 * Authenticated request (extends Express Request with user session)
 */
export interface AuthenticatedRequest {
  user: Session;
  body?: unknown;
  query?: Record<string, string | undefined>;
  params?: Record<string, string>;
}

/**
 * Dashboard request types
 */
export interface GetDashboardsRequest extends AuthenticatedRequest {
  query?: {
    limit?: string;
    offset?: string;
  };
}

export interface CreateDashboardRequest extends AuthenticatedRequest {
  body: {
    name: string;
    description?: string;
    config?: Record<string, unknown>;
  };
}

export interface UpdateDashboardRequest extends AuthenticatedRequest {
  params: {
    id: string;
  };
  body: {
    name?: string;
    description?: string;
    config?: Record<string, unknown>;
  };
}

export interface DeleteDashboardRequest extends AuthenticatedRequest {
  params: {
    id: string;
  };
}

/**
 * User profile request types
 */
export interface GetUserProfileRequest extends AuthenticatedRequest {
  params?: {
    userId?: string; // If not provided, returns current user
  };
}

export interface UpdateUserProfileRequest extends AuthenticatedRequest {
  body: {
    name?: string;
    preferences?: Record<string, unknown>;
  };
}

/**
 * Data access request types
 */
export interface GetDataRequest extends AuthenticatedRequest {
  query: {
    source: string;
    filters?: string; // JSON string
    limit?: string;
    offset?: string;
  };
}

