# Finance Reporting API Reference

> **Data flow:** L2 → L3 (`/api/finance/*`) → L4a → L5a (`lucanet.*` aggregate tables)
>
> **Permission:** `finance.lucanet.read` (enforced at L3 gateway; seed: `docs/setup/create-lucanet-permissions.sql`)
>
> **Venue scoping:** L3 intersects `org_ids` from the query string with the user's accessible LucaNet organisation IDs (resolved from `um.VenueMappings` where `SourceSystem = 'lucanet'`). If no `org_ids` is passed, all accessible organisations are returned.

---

## Common Parameters

All financial endpoints (except `/sync-status`) accept these query parameters:

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `period_from` | string | **yes** | — | Start period inclusive (e.g. `2025-01`) |
| `period_to` | string | **yes** | — | End period inclusive (e.g. `2026-02`) |
| `org_ids` | string | no | all accessible | Comma-separated LucaNet `OrganisationElementID` values |
| `data_level_id` | int | no | `1201` | LucaNet data level (Actual = 1201) |
| `adjustment_level_id` | int | no | `2410875` | LucaNet adjustment level |

## Response Envelope

Every response follows this shape:

```json
{
  "data": [ ... ],
  "meta": {
    "data_as_of": "2026-03-16T06:12:34.000000",
    "last_sync_duration_s": 312,
    "sync_healthy": true
  }
}
```

- `data_as_of` — timestamp of the last successful reconciliation job
- `last_sync_duration_s` — how long the last full pipeline took (seconds)
- `sync_healthy` — `true` if reconciliation passed, `false` if row count or value sum diverged beyond threshold

All monetary values are returned as **string-encoded DECIMAL(28,6)** to prevent floating-point precision loss.

---

## Endpoints

### 1. Overview / Dashboard KPI Cards

#### `GET /api/finance/overview`

Aggregated KPI card values for the given period range. Returns one row per KPI code.

**Response fields:** `KpiCode`, `KpiName`, `KpiCategory`, `Value`, `DisplayCurrency`

**Use case:** Top-level KPI tiles (Revenue, EBITDA, Net Profit, Gross Margin, etc.)

#### `GET /api/finance/overview/trend`

Monthly KPI trend for dashboard line charts.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `KpiCode`, `KpiName`, `Value`, `DisplayCurrency`

**Use case:** Sparkline or line chart in each KPI card showing monthly progression.

---

### 2. P&L (Income Statement)

#### `GET /api/finance/pnl`

Full P&L line items with account hierarchy breakdown.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `AccountLevel3`, `HierarchyPath`, `DataLevelName`, `AdjustmentLevelName`, `DisplayCurrency`, `TotalValue`

**Use case:** P&L statement view with collapsible hierarchy rows.

#### `GET /api/finance/pnl/comparison`

Side-by-side actual vs budget for P&L items.

**Extra note:** Does NOT use `data_level_id` (automatically compares Actual vs Budget data levels).

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `WorkspaceID`, `DisplayCurrency`, `ActualValue`, `BudgetValue`, `VarianceAmount`, `VariancePct`

**Use case:** P&L variance analysis view.

#### `GET /api/finance/pnl/trend`

Monthly P&L trend optionally filtered to a specific account group.

**Extra parameters:**

| Parameter | Type | Description |
|---|---|---|
| `account_level2` | string | Filter to a single AccountLevel2 rollup |

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `AccountLevel2`, `TotalValue`, `DisplayCurrency`

**Use case:** Revenue/OPEX trend charts.

---

### 3. Balance Sheet

#### `GET /api/finance/balance-sheet`

Full balance sheet line items.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `AccountLevel3`, `HierarchyPath`, `DisplayCurrency`, `TotalValue`

**Use case:** Balance sheet table view.

#### `GET /api/finance/balance-sheet/comparison`

Period-over-period comparison for balance sheet items.

**Parameters (replaces `period_from`/`period_to`):**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `period_current` | string | yes | Current period (YYYY-MM) |
| `period_previous` | string | yes | Previous period for comparison |

**Response fields:** `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `DisplayCurrency`, `CurrentValue`, `PreviousValue`, `ChangeAmount`, `ChangePct`

**Use case:** YoY or MoM balance sheet comparison.

---

### 4. Budget Variance

#### `GET /api/finance/budget-variance`

Actual vs budget with calculated variance.

**Note:** Does NOT use `data_level_id`.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `WorkspaceID`, `DisplayCurrency`, `ActualValue`, `BudgetValue`, `VarianceAmount`, `VariancePct`

**Use case:** Budget variance report with line-by-line breakdown.

#### `GET /api/finance/budget-variance/trend`

Monthly actual vs budget totals for trend charts.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `ActualValue`, `BudgetValue`, `VarianceAmount`

**Use case:** Actual vs Budget area/line chart.

---

### 5. Cash Flow

#### `GET /api/finance/cash-flow`

Cash flow statement line items.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `HierarchyPath`, `DisplayCurrency`, `TotalValue`

**Use case:** Cash flow statement view.

#### `GET /api/finance/cash-flow/trend`

Monthly cash flow trend grouped by top-level category (Operating / Investing / Financing).

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `AccountLevel1`, `TotalValue`, `DisplayCurrency`

**Use case:** Stacked bar or area chart for cash flow categories.

---

### 6. Cost & Revenue Control

#### `GET /api/finance/cost-control`

Cost breakdown by account hierarchy and organisation.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `HierarchyPath`, `DisplayCurrency`, `TotalValue`

**Use case:** Cost management dashboard.

#### `GET /api/finance/revenue-control`

Revenue breakdown by account hierarchy and organisation.

**Response fields:** Same shape as cost-control.

**Use case:** Revenue analysis dashboard.

---

### 7. KPIs

#### `GET /api/finance/kpis`

All KPI values at monthly granularity with org breakdown.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `KpiCode`, `KpiName`, `KpiCategory`, `Value`, `DisplayCurrency`

**Use case:** KPI detail table.

#### `GET /api/finance/kpis/trend`

Monthly KPI trend, optionally filtered to a single KPI.

**Extra parameters:**

| Parameter | Type | Description |
|---|---|---|
| `kpi_code` | string | Filter to a single KPI code (e.g. `REVENUE`) |

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `KpiCode`, `KpiName`, `Value`, `DisplayCurrency`

**Use case:** Single-KPI deep-dive chart.

#### `GET /api/finance/kpis/org-comparison`

KPIs aggregated per organisation for cross-entity comparison.

**Response fields:** `OrganisationElementID`, `OrganisationElementName`, `KpiCode`, `KpiName`, `Value`, `DisplayCurrency`

**Use case:** Entity comparison bar chart or table.

---

### 8. Drill-down

#### `GET /api/finance/drill/accounts`

Account-level drill-down with all hierarchy levels exposed.

**Extra parameters:**

| Parameter | Type | Description |
|---|---|---|
| `workspace_id` | string | Filter by workspace (e.g. Balans, WV, CF) |
| `parent_account` | string | Filter by AccountLevel2 to drill into children |

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `ReportElementID`, `ReportElementName`, `WorkspaceID`, `AccountLevel1`–`AccountLevel5`, `HierarchyPath`, `DisplayCurrency`, `TotalValue`

**Use case:** Interactive account drill-down from top-level to leaf.

#### `GET /api/finance/drill/accounts/{reportElementId}`

Single account time series — detailed fact-level data for one specific account.

**Response fields:** `PeriodID`, `OrganisationElementID`, `OrganisationElementName`, `DataLevelName`, `AdjustmentLevelName`, `DisplayCurrency`, `TotalValue`, `RecordCount`

**Use case:** Click-through from drill-down table to see per-period detail for a specific account.

---

### 9. Organisation

#### `GET /api/finance/org-summary`

High-level financial summary per legal entity (Revenue, COGS, Gross Profit, OPEX, EBITDA, Net Profit, Total Assets/Liabilities/Equity).

**Response fields:** `OrganisationElementID`, `OrganisationElementName`, `DisplayCurrency`, `Revenue`, `COGS`, `GrossProfit`, `OPEX`, `EBITDA`, `NetProfit`, `TotalAssets`, `TotalLiabilities`, `TotalEquity`

**Use case:** Entity overview cards or comparison table.

#### `GET /api/finance/org-comparison`

Monthly financial metrics per organisation for trend comparison.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `DisplayCurrency`, `Revenue`, `COGS`, `GrossProfit`, `OPEX`, `EBITDA`, `NetProfit`, `TotalAssets`, `TotalLiabilities`, `TotalEquity`

**Use case:** Multi-entity financial dashboard with entity selector.

---

### 10. YTD (Year-to-Date)

#### `GET /api/finance/ytd`

Year-to-date cumulative values alongside monthly values.

**Response fields:** `PeriodID`, `FiscalYear`, `FiscalMonth`, `OrganisationElementID`, `OrganisationElementName`, `WorkspaceID`, `ReportElementID`, `ReportElementName`, `AccountLevel1`, `AccountLevel2`, `DisplayCurrency`, `MonthValue`, `YtdValue`

**Use case:** YTD progress charts, YTD vs prior year comparison.

---

### 11. Sync Status

#### `GET /api/finance/sync-status`

Latest pipeline sync metadata. No period/org parameters needed.

**Response fields:** `SyncLogId`, `SyncBatchId`, `JobType`, `StartedAt`, `CompletedAt`, `Status`, `SourceExportStart`, `SourceExportLines`, `LocalRowCount`, `LocalValueSum`, `SourceRowCount`, `SourceValueSum`, `ReconciliationOk`, `DurationSeconds`

**Use case:** Admin sync health dashboard, data freshness indicator.

---

## Available KPI Codes

The following KPI codes are pre-seeded in `lucanet.KpiDefinition` (see `docs/setup/seed-lucanet-kpi-definitions.sql`). Values are populated by the `lucanet.build.aggregates` worker job.

| Code | Name | Category |
|---|---|---|
| `REVENUE` | Total Revenue | P&L |
| `COGS` | Cost of Goods Sold | P&L |
| `GROSS_PROFIT` | Gross Profit | P&L |
| `OPEX` | Operating Expenses | P&L |
| `EBITDA` | EBITDA | P&L |
| `EBIT` | EBIT | P&L |
| `NET_PROFIT` | Net Profit | P&L |
| `GROSS_MARGIN` | Gross Margin % | Margin |
| `EBITDA_MARGIN` | EBITDA Margin % | Margin |
| `NET_MARGIN` | Net Margin % | Margin |
| `TOTAL_ASSETS` | Total Assets | Balance Sheet |
| `TOTAL_LIABILITIES` | Total Liabilities | Balance Sheet |
| `TOTAL_EQUITY` | Total Equity | Balance Sheet |
| `CURRENT_RATIO` | Current Ratio | Ratio |
| `DEBT_TO_EQUITY` | Debt to Equity | Ratio |
| `OP_CASH_FLOW` | Operating Cash Flow | Cash Flow |
| `FREE_CASH_FLOW` | Free Cash Flow | Cash Flow |

---

## L2 Frontend Client

Import from `@/lib/api/finance`:

```typescript
import { financeApi } from '@/lib/api/finance'

const { data, meta } = await financeApi.getPnl({
  period_from: '2025-01',
  period_to: '2025-12',
  org_ids: '12345,67890',
})
```

All methods return `Promise<FinanceResponse<T>>` with `data` (array) and `meta` (staleness envelope).

---

## Data Freshness & Staleness

The pipeline runs daily at 06:00 UTC (configurable via `jobs.JobSchedules`):

1. `lucanet.sync.dimensions` — pulls dimension tables + rebuilds account hierarchy
2. `lucanet.sync.facts` — extracts facts per-period with DELETE+INSERT
3. `lucanet.build.aggregates` — rebuilds all aggregate tables using atomic swap
4. `lucanet.reconcile` — validates row count + value sum against source

Each API response includes the staleness envelope so the frontend can display:
- "Data as of: 16 Mar 2026 06:12"
- A warning if `sync_healthy` is `false`
- Last sync duration for operational visibility

---

## Venue Scoping / Multi-Tenancy

LucaNet organisations map to internal venues via `um.VenueMappings` (`SourceSystem = 'lucanet'`, `SourceIdentifier = OrganisationElementID`).

L3 gateway resolves the user's accessible LucaNet org IDs and intersects with any `org_ids` from the request. If the user has no accessible LucaNet organisations, the gateway returns `403 Forbidden`.

To map a new LucaNet organisation to a venue:
1. Go to Admin > Venue Management
2. Select the venue
3. Add a mapping with `Source System = lucanet`, `Source Identifier = <OrganisationElementID>`

---

## Error Handling

| HTTP Status | Meaning |
|---|---|
| 200 | Success |
| 400 | Missing required parameters |
| 401 | Not authenticated (no session) |
| 403 | Insufficient permissions or no accessible organisations |
| 500 | Internal server error (check L4a logs) |
