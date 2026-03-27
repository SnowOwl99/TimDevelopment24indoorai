/**
 * L4c Audit Viewer client
 * Handles communication with L4c Audit Viewer (read-only audit logs)
 */

import { BaseClient } from './base-client';
import { env } from '../config';
import type { L4cAuditLog, L4cQueryParams } from '../types/l4-types';

export class L4cClient extends BaseClient {
  constructor() {
    super({
      baseUrl: env.l4cAuditViewerUrl,
      timeout: 15000, // 15 seconds
      defaultRetries: 2,
      serviceName: 'L4c Audit Viewer',
    });
  }

  /**
   * Query audit logs
   * Requires appropriate role (enforced by policy)
   */
  async queryAuditLogs(params: L4cQueryParams): Promise<L4cAuditLog[]> {
    const queryParams = new URLSearchParams();
    if (params.userId) queryParams.append('user_id', params.userId);
    if (params.action) queryParams.append('action', params.action);
    if (params.resource) queryParams.append('resource', params.resource);
    if (params.startDate) queryParams.append('start_date', params.startDate);
    if (params.endDate) queryParams.append('end_date', params.endDate);
    if (params.limit !== undefined) queryParams.append('limit', params.limit.toString());
    if (params.offset !== undefined) queryParams.append('offset', params.offset.toString());

    return this.get<L4cAuditLog[]>(`/audit/logs?${queryParams.toString()}`);
  }

  /**
   * Get a single audit log entry
   */
  async getAuditLog(logId: string): Promise<L4cAuditLog> {
    return this.get<L4cAuditLog>(`/audit/logs/${logId}`);
  }
}

