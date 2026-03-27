/**
 * Finance Reporting API client
 *
 * Data flow: L2 -> L3 (/api/finance/*) -> L4a -> L5a (lucanet.* aggregates)
 *
 * All endpoints return { data: T[], meta: StalenessEnvelope }.
 * Permission: finance.lucanet.read (enforced at L3)
 * Venue scoping: org_ids intersected at L3 with user's accessible LucaNet orgs
 */

import { fetchFromGateway } from '../fetch-client'

export interface StalenessEnvelope {
  data_as_of: string | null
  last_sync_duration_s: number | null
  sync_healthy: boolean | null
}

export interface FinanceResponse<T = Record<string, unknown>> {
  data: T[]
  meta: StalenessEnvelope
}

export interface FinanceFilters {
  period_from: string
  period_to: string
  org_ids?: string
  data_level_id?: number
  adjustment_level_id?: number
}

function buildQs(filters: Record<string, string | number | boolean | undefined>): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value))
    }
  }
  const str = qs.toString()
  return str ? `?${str}` : ''
}

export const financeApi = {
  // ── Overview / Dashboard Cards ──

  async getOverview(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/overview${buildQs(filters)}`)
  },

  async getOverviewTrend(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/overview/trend${buildQs(filters)}`)
  },

  // ── P&L ──

  async getPnl(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/pnl${buildQs(filters)}`)
  },

  async getPnlComparison(filters: Omit<FinanceFilters, 'data_level_id'>): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/pnl/comparison${buildQs(filters)}`)
  },

  async getPnlTrend(filters: FinanceFilters & { account_level2?: string }): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/pnl/trend${buildQs(filters)}`)
  },

  // ── Balance Sheet ──

  async getBalanceSheet(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/balance-sheet${buildQs(filters)}`)
  },

  async getBalanceSheetComparison(params: {
    period_current: string
    period_previous: string
    org_ids?: string
    data_level_id?: number
    adjustment_level_id?: number
  }): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/balance-sheet/comparison${buildQs(params)}`)
  },

  // ── Budget Variance ──

  async getBudgetVariance(filters: Omit<FinanceFilters, 'data_level_id'>): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/budget-variance${buildQs(filters)}`)
  },

  async getBudgetVarianceTrend(filters: Omit<FinanceFilters, 'data_level_id'>): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/budget-variance/trend${buildQs(filters)}`)
  },

  // ── Cash Flow ──

  async getCashFlow(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/cash-flow${buildQs(filters)}`)
  },

  async getCashFlowTrend(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/cash-flow/trend${buildQs(filters)}`)
  },

  // ── Cost & Revenue Control ──

  async getCostControl(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/cost-control${buildQs(filters)}`)
  },

  async getRevenueControl(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/revenue-control${buildQs(filters)}`)
  },

  // ── KPIs ──

  async getKpis(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/kpis${buildQs(filters)}`)
  },

  async getKpisTrend(filters: FinanceFilters & { kpi_code?: string }): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/kpis/trend${buildQs(filters)}`)
  },

  async getKpisOrgComparison(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/kpis/org-comparison${buildQs(filters)}`)
  },

  // ── Drill-down ──

  async getDrillAccounts(filters: FinanceFilters & {
    workspace_id?: string
    parent_account?: string
  }): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/drill/accounts${buildQs(filters)}`)
  },

  async getDrillAccountDetail(
    reportElementId: string,
    filters: FinanceFilters,
  ): Promise<FinanceResponse> {
    return fetchFromGateway(
      `/api/finance/drill/accounts/${encodeURIComponent(reportElementId)}${buildQs(filters)}`,
    )
  },

  // ── Organisation ──

  async getOrgSummary(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/org-summary${buildQs(filters)}`)
  },

  async getOrgComparison(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/org-comparison${buildQs(filters)}`)
  },

  // ── YTD ──

  async getYtd(filters: FinanceFilters): Promise<FinanceResponse> {
    return fetchFromGateway(`/api/finance/ytd${buildQs(filters)}`)
  },

  // ── Sync Status ──

  async getSyncStatus(): Promise<FinanceResponse> {
    return fetchFromGateway('/api/finance/sync-status')
  },
}
