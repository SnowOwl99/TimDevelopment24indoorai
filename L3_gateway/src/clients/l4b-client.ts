/**
 * L4b Data Access client
 * Handles communication with L4b Data Access (external data, normalization)
 */

import { BaseClient } from './base-client';
import { env } from '../config';
import type { L4bDataRecord, L4bQueryParams } from '../types/l4-types';

export class L4bClient extends BaseClient {
  constructor() {
    super({
      baseUrl: env.l4bDataAccessUrl,
      timeout: 20000, // 20 seconds for data access (may be slower)
      defaultRetries: 3,
      serviceName: 'L4b Data Access',
    });
  }

  /**
   * Query data from a source
   */
  async queryData(params: L4bQueryParams): Promise<L4bDataRecord[]> {
    const queryParams = new URLSearchParams();
    queryParams.append('source', params.source);
    if (params.filters) {
      queryParams.append('filters', JSON.stringify(params.filters));
    }
    if (params.limit !== undefined) {
      queryParams.append('limit', params.limit.toString());
    }
    if (params.offset !== undefined) {
      queryParams.append('offset', params.offset.toString());
    }

    return this.get<L4bDataRecord[]>(`/data/query?${queryParams.toString()}`);
  }

  /**
   * Get available data sources
   */
  async getDataSources(): Promise<string[]> {
    return this.get<string[]>('/data/sources');
  }

  /**
   * Get data source metadata
   */
  async getDataSourceMetadata(source: string): Promise<Record<string, unknown>> {
    return this.get<Record<string, unknown>>(`/data/sources/${source}/metadata`);
  }

  /**
   * List distinct venue codes from the Aggregator Database.
   * Used by venue management to populate the aggregator source mapping dropdown.
   */
  async getAggregatorVenues(): Promise<{
    venues: Array<{ venue_code: string; venue_name: string; venue_city: string; country_code: string }>;
    total: number;
    cached: boolean;
  }> {
    return this.get('/aggregator/venues', { timeout: 120_000, retries: 1 });
  }

  /**
   * List distinct BDW locations from the App Database audit reports.
   * Used by venue management to populate the BDW source mapping dropdown.
   */
  async getBdwLocations(): Promise<{
    locations: Array<{ location_id: number; location_name: string | null; city: string | null; last_audit_date: string | null; audit_count: number }>;
    total: number;
  }> {
    return this.get('/appdb/bdw/locations', { timeout: 30_000, retries: 1 });
  }

  /**
   * BDW LocationIds mapped to internal venues in um.VenueMappings.
   */
  async getBdwMappedLocationIds(): Promise<{
    venue_ids: string[];
    location_map: Record<string, { venue_name: string; venue_code: string; region?: string | null; country?: string | null }>;
    total: number;
  }> {
    return this.get('/appdb/bdw/mapped-location-ids', { timeout: 15_000, retries: 1 });
  }

  // ---------------------------------------------------------------------------
  // Aggregator revenue & product endpoints
  // ---------------------------------------------------------------------------

  async getAggregatorDailyRevenueByVenue(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    if (params.refresh) qs.append('refresh', 'true');
    return this.get(`/aggregator/revenue/daily-by-venue?${qs.toString()}`, { timeout: 60_000 });
  }

  async getAggregatorHourlyRevenueByVenue(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    if (params.refresh) qs.append('refresh', 'true');
    return this.get(`/aggregator/revenue/hourly-by-venue?${qs.toString()}`, { timeout: 60_000 });
  }

  async getAggregatorRevenueComparison(params: {
    curr_from: string;
    curr_to: string;
    prev_from: string;
    prev_to: string;
    venue_codes?: string;
    country?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('curr_from', params.curr_from);
    qs.append('curr_to', params.curr_to);
    qs.append('prev_from', params.prev_from);
    qs.append('prev_to', params.prev_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    if (params.country) qs.append('country', params.country);
    if (params.refresh) qs.append('refresh', 'true');
    return this.get(`/aggregator/revenue/comparison?${qs.toString()}`, { timeout: 60_000 });
  }

  async getAggregatorRevenueByVenue(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
    country?: string;
    ownership?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    if (params.country) qs.append('country', params.country);
    if (params.ownership) qs.append('ownership', params.ownership);
    if (params.refresh) qs.append('refresh', 'true');
    return this.get(`/aggregator/revenue/by-venue?${qs.toString()}`, { timeout: 60_000 });
  }

  async getAggregatorDailyByCategory(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
    country?: string;
    main_category?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    if (params.country) qs.append('country', params.country);
    if (params.main_category) qs.append('main_category', params.main_category);
    if (params.refresh) qs.append('refresh', 'true');
    return this.get(`/aggregator/revenue/daily-by-category?${qs.toString()}`, { timeout: 60_000 });
  }

  async getAggregatorTopProducts(params: {
    date_from: string;
    date_to: string;
    venue_codes?: string;
    country?: string;
    top_n?: number;
    main_category?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    qs.append('date_from', params.date_from);
    qs.append('date_to', params.date_to);
    if (params.venue_codes) qs.append('venue_codes', params.venue_codes);
    if (params.country) qs.append('country', params.country);
    if (params.top_n !== undefined) qs.append('top_n', params.top_n.toString());
    if (params.main_category) qs.append('main_category', params.main_category);
    if (params.refresh) qs.append('refresh', 'true');
    return this.get(`/aggregator/products/top?${qs.toString()}`, { timeout: 60_000 });
  }

  // ---------------------------------------------------------------------------
  // LucaNet database endpoints
  // ---------------------------------------------------------------------------

  async getLucaNetTables(): Promise<{
    tables: Array<{ schema_name: string; table_name: string; row_count: number }>;
    total: number;
  }> {
    return this.get('/lucanet/tables', { timeout: 30_000 });
  }

  async getLucaNetColumns(params?: {
    schema_name?: string;
    table_name?: string;
  }): Promise<{
    columns: Array<{
      schema_name: string;
      table_name: string;
      column_name: string;
      data_type: string;
      max_length: number;
      is_nullable: boolean;
    }>;
    total: number;
  }> {
    const qs = new URLSearchParams();
    if (params?.schema_name) qs.append('schema_name', params.schema_name);
    if (params?.table_name) qs.append('table_name', params.table_name);
    const query = qs.toString();
    return this.get(`/lucanet/columns${query ? `?${query}` : ''}`, { timeout: 30_000 });
  }

  /**
   * Generic dimension endpoint call for LucaNet.
   * dimension: 'organisations' | 'accounts' | 'periods' | 'data-levels' |
   *            'adjustment-levels' | 'workspaces' | 'transaction-types' | 'partners'
   */
  async getLucaNetDimension(dimension: string, params?: {
    workspace_id?: string;
    refresh?: boolean;
  }): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams();
    if (params?.workspace_id) qs.append('workspace_id', params.workspace_id);
    if (params?.refresh) qs.append('refresh', 'true');
    const query = qs.toString();
    return this.get(`/lucanet/${dimension}${query ? `?${query}` : ''}`, { timeout: 30_000 });
  }
}

