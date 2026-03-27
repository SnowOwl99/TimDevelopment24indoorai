/**
 * Exact Online Analytics API client
 *
 * Data flow: L2 -> L3 (/api/exact-analytics/*) -> L4a -> L5a (exact.* synced tables)
 *
 * All endpoints return { data: T[], meta: SyncMeta }.
 * Permission: exact.read (enforced at L3)
 * Division scoping: division_ids intersected at L3 with user's Exact divisions
 */

import { fetchFromGateway } from '../fetch-client'

// ── Response Types ──

export interface SyncMeta {
  data_as_of: string | null
  last_sync_duration_s: number | null
}

export interface ExactResponse<T = Record<string, unknown>> {
  data: T[]
  meta: SyncMeta
}

// ── Filter Types ──

export interface DivisionFilter {
  division_ids?: string
}

export interface PaginationFilter {
  limit?: number
  offset?: number
}

export interface TransactionFilters extends DivisionFilter, PaginationFilter {
  financial_year?: number
  financial_period?: number
  gl_account_code?: string
  account_code?: string
  journal_code?: string
  type?: number
  status?: number
  date_from?: string
  date_to?: string
  search?: string
}

export interface GLAccountFilters extends DivisionFilter {
  balance_type?: string
  type?: number
  search?: string
}

export interface InvoiceFilters extends DivisionFilter, PaginationFilter {
  financial_year?: number
  status?: number
  supplier?: string
  date_from?: string
  date_to?: string
  search?: string
}

// ── Entity Types ──

export interface ExactDivision {
  DivisionCode: number
  DivisionName: string
  Description: string
  Country: string
  Currency: string
  VATNumber: string | null
  Status: number
  AccountCount: number
  TransactionCount: number
  LastSyncedAt: string | null
}

export interface ExactGLAccount {
  DivisionCode: number
  Code: string
  Description: string
  BalanceSide: string
  BalanceType: string
  Type: number
  TypeDescription: string
  IsBlocked: boolean
  Costcenter: string | null
  Costunit: string | null
  VATCode: string | null
  SearchCode: string | null
}

export interface ExactAccount {
  DivisionCode: number
  Code: string
  Name: string
  SearchCode: string | null
  VATNumber: string | null
  City: string | null
  Country: string | null
  Status: string
  Blocked: boolean
  TotalDebit: string
  TotalCredit: string
  OpenBalance: string
  TransactionCount: number
}

export interface ExactTransactionLine {
  DivisionCode: number
  EntryID: string
  EntryNumber: number
  Date: string
  FinancialYear: number
  FinancialPeriod: number
  GLAccountCode: string
  GLAccountDescription: string
  AccountCode: string | null
  AccountName: string | null
  AmountDC: string
  AmountFC: string
  AmountVATFC: string | null
  Currency: string
  ExchangeRate: string | null
  JournalCode: string
  JournalDescription: string
  LineNumber: number
  LineType: number
  Type: number
  Status: number
  Description: string | null
  InvoiceNumber: string | null
  DueDate: string | null
  PaymentReference: string | null
  YourRef: string | null
  CostCenter: string | null
  CostUnit: string | null
  VATCode: string | null
  VATPercentage: string | null
}

export interface GLAccountSummary {
  DivisionCode: number
  GLAccountCode: string
  GLAccountDescription: string
  TotalDebit: string
  TotalCredit: string
  NetAmount: string
  LineCount: number
}

export interface PeriodSummary {
  DivisionCode: number
  FinancialYear: number
  FinancialPeriod: number
  TotalDebit: string
  TotalCredit: string
  NetAmount: string
  LineCount: number
}

export interface AgingEntry {
  DivisionCode: number
  AccountCode: string
  AccountName: string
  AgeGroup1Amount: string
  AgeGroup1Description: string
  AgeGroup2Amount: string
  AgeGroup2Description: string
  AgeGroup3Amount: string
  AgeGroup3Description: string
  AgeGroup4Amount: string
  AgeGroup4Description: string
  TotalAmount: string
  CurrencyCode: string
  SnapshotDate: string
}

export interface ReportingBalanceEntry {
  DivisionCode: number
  ReportingYear: number
  ReportingPeriod: number
  GLAccountCode: string
  GLAccountDescription: string
  BalanceType: string
  Amount: string
  AmountCredit: string
  AmountDebit: string
  Count: number
}

export interface OpenInvoice {
  DivisionCode: number
  /** From exact.Divisions join; use for display/filter when present. */
  DivisionName?: string | null
  AccountCode: string
  AccountName: string
  Amount: number
  AmountInTransit: number | null
  CurrencyCode: string
  Description: string | null
  DueDate: string | null
  InvoiceDate: string | null
  EntryNumber: number | null
  InvoiceNumber: number | null
  YourRef: string | null
  DaysOverdue: number | null
  SnapshotDate: string
}

export interface AgingBucketsResponse {
  data: {
    arrears_labels: string[]
    future_labels: string[]
    trade: Record<string, number>
    ic: Record<string, number>
    total: Record<string, number>
  }
  meta: SyncMeta
}

export interface PaymentPlanBucket {
  label: string
  week_start: string | null
  week_end?: string
  invoices: OpenInvoice[]
  total: number
}

export interface PaymentPlanResponse {
  data: PaymentPlanBucket[]
  grand_total: number
  weeks_shown: number
  meta: SyncMeta
}

// ── Helpers ──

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

const BASE = '/api/exact-analytics'

// ── API Client ──

export const exactAnalyticsApi = {
  // ── Reference Data ──

  async getDivisions(filters: DivisionFilter = {}): Promise<ExactResponse<ExactDivision>> {
    return fetchFromGateway(`${BASE}/divisions${buildQs(filters)}`)
  },

  async getGLAccounts(filters: GLAccountFilters = {}): Promise<ExactResponse<ExactGLAccount>> {
    return fetchFromGateway(`${BASE}/gl-accounts${buildQs(filters)}`)
  },

  async getJournals(filters: DivisionFilter = {}): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/journals${buildQs(filters)}`)
  },

  async getFinancialPeriods(filters: DivisionFilter & { year?: number } = {}): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/financial-periods${buildQs(filters)}`)
  },

  // ── Creditor / Debtor Analysis ──

  async getCreditors(filters: DivisionFilter & PaginationFilter & { search?: string } = {}): Promise<ExactResponse<ExactAccount>> {
    return fetchFromGateway(`${BASE}/creditors${buildQs(filters)}`)
  },

  async getCreditorTransactions(
    accountCode: string,
    filters: TransactionFilters = {},
  ): Promise<ExactResponse<ExactTransactionLine>> {
    return fetchFromGateway(`${BASE}/creditors/${encodeURIComponent(accountCode)}/transactions${buildQs(filters)}`)
  },

  async getDebtors(filters: DivisionFilter & PaginationFilter & { search?: string } = {}): Promise<ExactResponse<ExactAccount>> {
    return fetchFromGateway(`${BASE}/debtors${buildQs(filters)}`)
  },

  async getDebtorTransactions(
    accountCode: string,
    filters: TransactionFilters = {},
  ): Promise<ExactResponse<ExactTransactionLine>> {
    return fetchFromGateway(`${BASE}/debtors/${encodeURIComponent(accountCode)}/transactions${buildQs(filters)}`)
  },

  // ── Transaction Analysis ──

  async getTransactions(filters: TransactionFilters = {}): Promise<ExactResponse<ExactTransactionLine>> {
    return fetchFromGateway(`${BASE}/transactions${buildQs(filters)}`)
  },

  async getTransactionsByGLAccount(
    filters: DivisionFilter & {
      financial_year?: number
      financial_period_from?: number
      financial_period_to?: number
      balance_type?: string
    } = {},
  ): Promise<ExactResponse<GLAccountSummary>> {
    return fetchFromGateway(`${BASE}/transactions/by-gl-account${buildQs(filters)}`)
  },

  async getTransactionsByPeriod(
    filters: DivisionFilter & {
      financial_year?: number
      gl_account_code?: string
      account_code?: string
    } = {},
  ): Promise<ExactResponse<PeriodSummary>> {
    return fetchFromGateway(`${BASE}/transactions/by-period${buildQs(filters)}`)
  },

  async getTransactionsByJournal(
    filters: DivisionFilter & { financial_year?: number } = {},
  ): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/transactions/by-journal${buildQs(filters)}`)
  },

  async getTransactionsByCostCenter(
    filters: DivisionFilter & { financial_year?: number } = {},
  ): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/transactions/by-cost-center${buildQs(filters)}`)
  },

  // ── Reporting Balance ──

  async getReportingBalance(
    filters: DivisionFilter & {
      reporting_year?: number
      reporting_period?: number
      gl_account_code?: string
    } = {},
  ): Promise<ExactResponse<ReportingBalanceEntry>> {
    return fetchFromGateway(`${BASE}/reporting-balance${buildQs(filters)}`)
  },

  async getReportingBalanceSummary(
    filters: DivisionFilter & { reporting_year?: number } = {},
  ): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/reporting-balance/summary${buildQs(filters)}`)
  },

  async getTrialBalance(
    reportingYear: number,
    reportingPeriod: number,
    filters: DivisionFilter = {},
  ): Promise<ExactResponse<ReportingBalanceEntry>> {
    return fetchFromGateway(
      `${BASE}/trial-balance${buildQs({
        ...filters,
        reporting_year: reportingYear,
        reporting_period: reportingPeriod,
      })}`,
    )
  },

  // ── Aging Analysis ──

  async getAgingPayables(filters: DivisionFilter & { search?: string } = {}): Promise<ExactResponse<AgingEntry>> {
    return fetchFromGateway(`${BASE}/aging/payables${buildQs(filters)}`)
  },

  async getAgingReceivables(filters: DivisionFilter & { search?: string } = {}): Promise<ExactResponse<AgingEntry>> {
    return fetchFromGateway(`${BASE}/aging/receivables${buildQs(filters)}`)
  },

  // ── Open Payables / Receivables (invoice-level from PayablesList) ──

  async getOpenPayables(
    filters: DivisionFilter & PaginationFilter & { search?: string; intercompany?: string } = {},
  ): Promise<ExactResponse<OpenInvoice>> {
    return fetchFromGateway(`${BASE}/open-payables${buildQs(filters)}`)
  },

  async getOpenReceivables(
    filters: DivisionFilter & PaginationFilter & { search?: string; intercompany?: string } = {},
  ): Promise<ExactResponse<OpenInvoice>> {
    return fetchFromGateway(`${BASE}/open-receivables${buildQs(filters)}`)
  },

  // ── Aging Buckets (weekly granularity) ──

  async getAgingBucketsPayables(
    filters: DivisionFilter & { intercompany?: string } = {},
  ): Promise<AgingBucketsResponse> {
    return fetchFromGateway(`${BASE}/aging-buckets/payables${buildQs(filters)}`)
  },

  async getAgingBucketsReceivables(
    filters: DivisionFilter & { intercompany?: string } = {},
  ): Promise<AgingBucketsResponse> {
    return fetchFromGateway(`${BASE}/aging-buckets/receivables${buildQs(filters)}`)
  },

  // ── Payment Plan ──

  async getPaymentPlan(
    filters: DivisionFilter & { intercompany?: string; weeks?: number } = {},
  ): Promise<PaymentPlanResponse> {
    return fetchFromGateway(`${BASE}/payment-plan${buildQs(filters)}`)
  },

  // ── Invoice Analysis ──

  async getPurchaseInvoices(filters: InvoiceFilters = {}): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/purchase-invoices${buildQs(filters)}`)
  },

  async getSalesInvoices(filters: InvoiceFilters = {}): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/sales-invoices${buildQs(filters)}`)
  },

  // ── Cash Flow ──

  async getPayments(
    filters: DivisionFilter & PaginationFilter & {
      date_from?: string
      date_to?: string
      account_code?: string
      status?: number
    } = {},
  ): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/payments${buildQs(filters)}`)
  },

  async getReceivableEntries(
    filters: DivisionFilter & PaginationFilter & {
      date_from?: string
      date_to?: string
      account_code?: string
      is_fully_paid?: boolean
    } = {},
  ): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/receivable-entries${buildQs(filters)}`)
  },

  // ── VAT ──

  async getVatSummary(
    filters: DivisionFilter & { financial_year?: number } = {},
  ): Promise<ExactResponse> {
    return fetchFromGateway(`${BASE}/vat-summary${buildQs(filters)}`)
  },
}
