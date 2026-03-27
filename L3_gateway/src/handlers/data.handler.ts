/**
 * Data access request handlers
 */

import { L4bClient } from '../clients/l4b-client';
import { requireRole, Roles } from '../policy/rbac';
import { requireFeature } from '../policy/kill-switch';
import type { GetDataRequest } from '../types/api-requests';
import type { DataResponse } from '../types/api-responses';
import { BadRequestError } from '../types/errors';

/**
 * Query data from a source
 */
export async function getDataHandler(req: GetDataRequest): Promise<DataResponse> {
  requireFeature('dataAccess');
  requireRole(req.user, Roles.DATA_READ);

  if (!req.query.source) {
    throw new BadRequestError('Data source is required');
  }

  // Parse filters if provided
  let filters: Record<string, unknown> | undefined;
  if (req.query.filters) {
    try {
      filters = JSON.parse(req.query.filters);
    } catch (error) {
      throw new BadRequestError('Invalid filters format (must be valid JSON)');
    }
  }

  const limit = req.query.limit ? parseInt(req.query.limit, 10) : undefined;
  const offset = req.query.offset ? parseInt(req.query.offset, 10) : undefined;

  const client = new L4bClient();
  const data = await client.queryData({
    source: req.query.source,
    filters,
    limit,
    offset,
  });

  return {
    data,
    meta: {
      total: data.length,
      limit,
      offset,
    },
  };
}

/**
 * Get available data sources
 */
export async function getDataSourcesHandler(): Promise<{ data: string[] }> {
  requireFeature('dataAccess');
  // No role required - anyone authenticated can see available sources

  const client = new L4bClient();
  const sources = await client.getDataSources();

  return { data: sources };
}

