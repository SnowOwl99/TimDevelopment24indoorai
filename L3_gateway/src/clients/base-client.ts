/**
 * Base HTTP client for L4 services
 * Provides reusable HTTP communication with retry, error handling, and logging
 */

import fetch from 'node-fetch';
import { ServiceUnavailableError, GatewayError } from '../types/errors';
import { env } from '../config';
import { generateInternalToken, getInternalTokenHeader } from '../utils/s2s-token';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  body?: unknown;
  timeout?: number;
  retries?: number;
}

export interface ClientConfig {
  baseUrl: string;
  timeout?: number;
  defaultRetries?: number;
  serviceName: string; // For logging
}

/**
 * Base HTTP client for communicating with L4 services
 */
export class BaseClient {
  private baseUrl: string;
  private timeout: number;
  private defaultRetries: number;
  private serviceName: string;

  constructor(config: ClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, ''); // Remove trailing slash
    this.timeout = config.timeout || 10000; // 10 seconds default
    this.defaultRetries = config.defaultRetries || 2;
    this.serviceName = config.serviceName;
  }

  /**
   * Make HTTP request with retry logic
   */
  async request<T = unknown>(
    endpoint: string,
    options: RequestOptions = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const method = options.method || 'GET';
    const retries = options.retries ?? this.defaultRetries;
    const timeout = options.timeout ?? this.timeout;

    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);
      try {
        // Generate internal token for:
        // 1. /internal/* endpoints (internal service endpoints)
        // 2. Admin/RBAC endpoints that require S2S auth:
        //    - /roles, /permissions, /departments, /users, /job-control, /venues, /workforce (L4a admin/internal endpoints)
        const isInternalEndpoint = endpoint.startsWith('/internal/') ||
                                   endpoint.startsWith('/roles') ||
                                   endpoint.startsWith('/role-assignment-rules') ||
                                   endpoint.startsWith('/permissions') ||
                                   endpoint.startsWith('/departments') ||
                                   endpoint.startsWith('/users') ||
                                   endpoint.startsWith('/job-control') ||
                                   endpoint.startsWith('/venues') ||
                                   endpoint.startsWith('/workforce') ||
                                   endpoint.startsWith('/facilities') ||
                                   endpoint.startsWith('/kanban') ||
                                   endpoint.startsWith('/aggregator') ||
                                   endpoint.startsWith('/lucanet') ||
                                   endpoint.startsWith('/appdb/') ||
                                   endpoint.startsWith('/contracts') ||
                                   endpoint.startsWith('/invoices') ||
                                   endpoint.startsWith('/hr') ||
                                   endpoint.startsWith('/onboarding') ||
                                   endpoint.startsWith('/email-templates') ||
                                   endpoint.startsWith('/mailing-rules') ||
                                   endpoint.startsWith('/mailing') ||
                                   endpoint.startsWith('/integrations') ||
                                   endpoint.startsWith('/loket') ||
                                   endpoint.startsWith('/email') ||
                                   endpoint.startsWith('/brands') ||
                                   endpoint.startsWith('/email-builder') ||
                                   endpoint.startsWith('/public/email-assets') ||
                                   endpoint.startsWith('/finance') ||
                                   endpoint.startsWith('/exact-analytics');
        const internalToken = isInternalEndpoint ? generateInternalToken() : null;
        
        // Debug logging in development
        if (process.env.NODE_ENV === 'development') {
          console.log(`[BaseClient] ${method} ${endpoint}:`, {
            isInternalEndpoint,
            hasToken: !!internalToken,
            tokenHeader: internalToken ? getInternalTokenHeader() : 'none',
            url,
          });
        }
        
        const fetchOptions: Parameters<typeof fetch>[1] = {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(internalToken && { [getInternalTokenHeader()]: internalToken }),
            ...options.headers,
          },
          signal: controller.signal,
        };

        if (options.body) {
          fetchOptions.body = JSON.stringify(options.body);
        }

        const response = await fetch(url, fetchOptions);

        if (!response.ok) {
          const errorText = await response.text().catch(() => 'Unknown error');
          let errorMessage = `${this.serviceName} error: ${response.status} ${response.statusText}`;
          // Try to parse error details from response (FastAPI returns detail as string or array of validation errors)
          try {
            const errorJson = JSON.parse(errorText);
            const d = errorJson.detail;
            if (d !== undefined && d !== null) {
              errorMessage += typeof d === 'string' ? ` - ${d}` : ` - ${JSON.stringify(d)}`;
            } else if (errorJson.message) {
              errorMessage += ` - ${errorJson.message}`;
            } else if (errorText && errorText.length < 500) {
              errorMessage += ` - ${errorText}`;
            }
          } catch {
            if (errorText && errorText.length < 500) {
              errorMessage += ` - ${errorText}`;
            }
          }
          throw new GatewayError(errorMessage, response.status);
        }

        // 204 No Content (and 205) have no body; parsing JSON would throw
        if (response.status === 204 || response.status === 205) {
          return undefined as T;
        }
        const data = await response.json();
        return data as T;
      } catch (error) {
        // Normalize fetch abort timeouts to a consistent gateway error shape.
        if (error instanceof Error && error.name === 'AbortError') {
          const timeoutError = new GatewayError(
            `${this.serviceName} timeout after ${timeout}ms: ${method} ${endpoint}`,
            504,
            'UPSTREAM_TIMEOUT'
          );
          if (process.env.NODE_ENV === 'development') {
            console.error(`[BaseClient] Request timeout:`, {
              service: this.serviceName,
              endpoint,
              url,
              method,
              timeout: `${timeout}ms`,
              attempt: attempt + 1,
            });
          }
          lastError = timeoutError;
          throw timeoutError;
        }

        lastError = error as Error;

        // Don't retry on client errors (4xx)
        if (
          error instanceof Error &&
          (error instanceof GatewayError && error.statusCode >= 400 && error.statusCode < 500)
        ) {
          throw error;
        }

        // Log retry attempt
        if (attempt < retries) {
          console.warn(
            `${this.serviceName} request failed (attempt ${attempt + 1}/${retries + 1}):`,
            error instanceof Error ? error.message : error
          );
          // Exponential backoff
          await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 100));
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    // All retries exhausted
    throw new ServiceUnavailableError(
      `${this.serviceName} unavailable after ${retries + 1} attempts: ${lastError?.message}`
    );
  }

  /**
   * GET request
   */
  async get<T = unknown>(endpoint: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'GET' });
  }

  /**
   * POST request
   */
  async post<T = unknown>(
    endpoint: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'POST', body });
  }

  /**
   * PUT request
   */
  async put<T = unknown>(
    endpoint: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'PUT', body });
  }

  /**
   * PATCH request
   */
  async patch<T = unknown>(
    endpoint: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'body'>
  ): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'PATCH', body });
  }

  /**
   * DELETE request
   */
  async delete<T = unknown>(endpoint: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'DELETE' });
  }
}

