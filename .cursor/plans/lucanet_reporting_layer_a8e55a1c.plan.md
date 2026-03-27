---
name: LucaNet Reporting Layer
overview: Build a local reporting database, ingestion pipeline, aggregate tables, and domain-specific API to replace live-querying the 9.4M-row LucaNet Facts heap. All financial reporting traffic will hit pre-indexed, pre-aggregated tables in L5a instead of the source DB.
todos:
  - id: ln-p1a
    content: "Phase 1a: Create lucanet schema in L5a (Facts + staging + dimensions + indexes + SyncLog)"
    status: pending
  - id: ln-p1b
    content: "Phase 1b: Add L6 bulk extraction endpoints (paginated facts + full dimension extract)"
    status: pending
  - id: ln-p1c
    content: "Phase 1c: Add L4b extraction passthrough endpoints"
    status: pending
  - id: ln-p1d
    content: "Phase 1d: Build L5d worker jobs (sync.dimensions, sync.facts, build.aggregates)"
    status: pending
  - id: ln-p1e
    content: "Phase 1e: Create job definitions + schedules SQL script"
    status: pending
  - id: ln-p2a
    content: "Phase 2a: Design and create aggregate tables (PnL, BalanceSheet, BudgetVariance, KPI, CashFlow, CostControl, etc.)"
    status: pending
  - id: ln-p2b
    content: "Phase 2b: Build AccountHierarchy helper table + KpiDefinition mapping"
    status: pending
  - id: ln-p2c
    content: "Phase 2c: Implement aggregate builder SQL in the build.aggregates worker job"
    status: pending
  - id: ln-p3a
    content: "Phase 3a: Build L4a finance API endpoints (overview, PnL, balance sheet, budget variance, KPIs, drill-down, org comparison)"
    status: pending
  - id: ln-p3b
    content: "Phase 3b: Build L3 gateway finance routes with permission + venue scoping"
    status: pending
  - id: ln-p3c
    content: "Phase 3c: Build L2 frontend API client (financeApi)"
    status: pending
  - id: ln-p3d
    content: "Phase 3d: Update API documentation for frontend developers"
    status: pending
  - id: ln-p4
    content: "Phase 4: Deprecate live L6 fact query endpoints, update routing"
    status: pending
isProject: false
---

# LucaNet Financial Reporting Layer

## Problem

The LucaNet `Facts` table is a **9.4M-row heap with no indexes** on an external SQL Server we do not control. Every query is a full table scan (~3-40s). Building live dashboards on top of this is architecturally unsound: many small selective queries are worse than one controlled extraction.

## Architecture

Stop treating the source DB as a query engine. Treat it as a **read-only upstream feed**.

```mermaid
flowchart LR
    subgraph Source ["Source (external, read-only)"]
        LucaNetDB["LucaNet DB\n9.4M rows heap"]
    end

    subgraph L6 ["L6 External DB API"]
        ExtractEndpoint["Extract endpoint\n(paginated by period)"]
        DimEndpoints["Dimension endpoints\n(cached, small tables)"]
    end

    subgraph L5d ["L5d Workers"]
        SyncDims["lucanet.sync.dimensions"]
        SyncFacts["lucanet.sync.facts"]
        BuildAgg["lucanet.build.aggregates"]
    end

    subgraph L5a ["L5a App DB (Azure SQL)"]
        RawFacts["lucanet.Facts\n(indexed, 9.4M rows)"]
        DimTables["lucanet.Dim*\n(small, for joins)"]
        AggTables["lucanet.Agg*\n(pre-aggregated)"]
    end

    subgraph L4a ["L4a App Services"]
        FinanceAPI["Finance API endpoints\n(hit aggregates only)"]
    end

    LucaNetDB --> ExtractEndpoint
    LucaNetDB --> DimEndpoints
    ExtractEndpoint -->|"L4b proxy"| SyncFacts
    DimEndpoints -->|"L4b proxy"| SyncDims
    SyncFacts --> RawFacts
    SyncDims --> DimTables
    RawFacts --> BuildAgg
    DimTables --> BuildAgg
    BuildAgg --> AggTables
    AggTables --> FinanceAPI
```



**Nightly pipeline**: LucaNet exports at ~05:00 UTC. Our sync runs at 06:00 UTC.

```
06:00  lucanet.sync.dimensions  (~30s, 8 small tables)
06:01  lucanet.sync.facts       (~10-15 min, 60 period chunks x ~157K rows)
06:20  lucanet.build.aggregates (~2-5 min, SQL transforms)
06:25  Ready for dashboard queries (<100ms per aggregate endpoint)
```

## Design Decisions

- **Target DB**: Azure SQL (L5a) in a new `lucanet` schema. 9.4M rows is comfortable for SQL Server with proper indexes. No need for Postgres/ClickHouse at this scale.
- **Ingestion**: Full snapshot replacement per period. No incremental sync (source has no watermark/CDC). Chunk by `PeriodID` (60 periods).
- **Dimensions**: Sync into L5a for JOIN capability. Keep existing L6 cached endpoints for dropdowns.
- **Existing L6 fact endpoints**: Demote to debug/ad-hoc use. Production traffic hits L4a aggregates.
- **Freshness**: Nightly. Can tighten to hourly if needed later.

---

## Phase 1: Schema + Extraction Infrastructure

### 1a. L5a Schema (`lucanet`)

New file: `docs/setup/create-lucanet-schema.sql`

**Raw facts table** (mirrors source, but with indexes):

```sql
CREATE SCHEMA lucanet;

CREATE TABLE lucanet.Facts (
    FactId           BIGINT IDENTITY(1,1) PRIMARY KEY,
    ReportElementID  NVARCHAR(45)  NOT NULL,
    DataLevelID      BIGINT        NOT NULL,
    AdjustmentLevelID BIGINT       NOT NULL,
    PartnerID        BIGINT        NOT NULL,
    TransactionTypeID BIGINT       NOT NULL,
    OrganisationElementID BIGINT   NOT NULL,
    PeriodID         NVARCHAR(7)   NOT NULL,
    DisplayCurrency  NVARCHAR(10)  NOT NULL,
    TransactionCurrency NVARCHAR(255) NOT NULL,
    StructureTransactionTypeID NVARCHAR(45) NOT NULL,
    Value            FLOAT         NULL,
    ReportElementName NVARCHAR(255) NULL,
    DataLevelName    NVARCHAR(255) NULL,
    AdjustmentLevelName NVARCHAR(255) NULL,
    OrganisationElementName NVARCHAR(255) NULL,
    PartnerName      NVARCHAR(255) NULL,
    TransactionTypeName NVARCHAR(255) NULL,
    SyncBatchId      UNIQUEIDENTIFIER NOT NULL,
    LastSyncedAt     DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
);
```

**Critical indexes** (this is what makes the reporting layer fast):

```sql
-- Primary query path: period + org + data level
CREATE NONCLUSTERED INDEX IX_LN_Facts_Period_Org_DL
    ON lucanet.Facts (PeriodID, OrganisationElementID, DataLevelID, AdjustmentLevelID)
    INCLUDE (ReportElementID, Value, DisplayCurrency, ReportElementName);

-- Org drilldown path
CREATE NONCLUSTERED INDEX IX_LN_Facts_Org_Period
    ON lucanet.Facts (OrganisationElementID, PeriodID, DataLevelID)
    INCLUDE (ReportElementID, Value, DisplayCurrency);

-- Account drilldown path
CREATE NONCLUSTERED INDEX IX_LN_Facts_Account_Period
    ON lucanet.Facts (ReportElementID, PeriodID, DataLevelID, OrganisationElementID)
    INCLUDE (Value, DisplayCurrency);

-- Staging table (for MERGE ingestion)
CREATE TABLE lucanet.FactsStaging (
    ReportElementID  NVARCHAR(45)  NOT NULL,
    DataLevelID      BIGINT        NOT NULL,
    AdjustmentLevelID BIGINT       NOT NULL,
    PartnerID        BIGINT        NOT NULL,
    TransactionTypeID BIGINT       NOT NULL,
    OrganisationElementID BIGINT   NOT NULL,
    PeriodID         NVARCHAR(7)   NOT NULL,
    DisplayCurrency  NVARCHAR(10)  NOT NULL,
    TransactionCurrency NVARCHAR(255) NOT NULL,
    StructureTransactionTypeID NVARCHAR(45) NOT NULL,
    Value            FLOAT         NULL,
    ReportElementName NVARCHAR(255) NULL,
    DataLevelName    NVARCHAR(255) NULL,
    AdjustmentLevelName NVARCHAR(255) NULL,
    OrganisationElementName NVARCHAR(255) NULL,
    PartnerName      NVARCHAR(255) NULL,
    TransactionTypeName NVARCHAR(255) NULL
);
CREATE NONCLUSTERED INDEX IX_LN_FactsStaging_Key
    ON lucanet.FactsStaging (PeriodID, OrganisationElementID, ReportElementID, DataLevelID);
```

**Dimension tables** (small, for JOINs in aggregate queries):

- `lucanet.DimAccount` — flattened from `AccountStructure` (6,783 rows). Columns: `ReportElementID`, `AccountName`, `WorkspaceID`, `BalanceType`, `IsFormula`, `IsTotalLine`, `AccountLevel1` through `AccountLevel7` (flattened).
- `lucanet.DimOrganisation` — from `OrganisationStructure` (566 rows). Columns: `OrganisationElementID`, `OrganisationElementName`, `SourceType`, `DefaultTransactionCurrency`, `OrganisationLevel1` through `OrganisationLevel6`.
- `lucanet.DimPeriod` — from `Period` (60 rows). Enriched with `FiscalYear`, `FiscalQuarter`, `IsCurrentPeriod`, `IsClosedPeriod`.
- `lucanet.DimScenario` — from `DataLevel` (41 rows). `DataLevelID`, `DataLevelName`, `DataLevelType`, `PeriodFrom`, `PeriodTo`.
- `lucanet.DimAdjustment` — from `AdjustmentLevel` (26 rows).
- `lucanet.DimWorkspace` — from `Workspace` (7 rows).
- `lucanet.SyncLog` — tracks each sync run (batch ID, start/end, row counts, status).

### 1b. L6 Bulk Extraction Endpoint

New endpoint in [L6_aggregator_api/app/routers/lucanet.py](L6_aggregator_api/app/routers/lucanet.py):

```
GET /lucanet/extract/facts?period_id=2025-01&offset=0&limit=50000
```

Returns raw (non-aggregated) facts for one period, paginated. This is the only endpoint the ingestion worker calls for facts. Each call returns up to 50K rows as JSON (~40MB). Worker iterates: offset 0, 50000, 100000... until fewer rows than limit.

New SQL query in [L6_aggregator_api/app/queries/lucanet.py](L6_aggregator_api/app/queries/lucanet.py):

```sql
SELECT ReportElementID, DataLevelID, AdjustmentLevelID, PartnerID,
       TransactionTypeID, OrganisationElementID, PeriodID,
       DisplayCurrency, TransactionCurrency, StructureTransactionTypeID,
       Value, ReportElementName, DataLevelName, AdjustmentLevelName,
       OrganisationElementName, PartnerName, TransactionTypeName
FROM dbo.Facts
WHERE PeriodID = :period_id
ORDER BY ReportElementID, OrganisationElementID
OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
```

Also add dimension extraction endpoints (return full table, no pagination needed):

```
GET /lucanet/extract/accounts      -- all 6,783 rows
GET /lucanet/extract/organisations -- all 566 rows
GET /lucanet/extract/periods       -- all 60 rows
GET /lucanet/extract/data-levels   -- all 41 rows
GET /lucanet/extract/adjustment-levels -- all 26 rows
GET /lucanet/extract/workspaces    -- all 7 rows
```

### 1c. L4b Extraction Passthrough

New endpoints in [L4_services/L4b_data_access/app/api/lucanet_db.py](L4_services/L4b_data_access/app/api/lucanet_db.py):

```
GET /lucanet/extract/facts?period_id=...&offset=...&limit=...
GET /lucanet/extract/accounts
GET /lucanet/extract/organisations
... (same set)
```

No caching on extraction endpoints (they're for batch ingestion, not serving).

### 1d. L5d Worker Jobs

Three new jobs following the Exact Online `ExactSyncJobBase` pattern:

**Base class**: New file `L5_runtime/L5d_workers/worker/jobs/lucanet/base.py`

- `LucaNetSyncJobBase(BaseJob)` — fetches from L4b `/lucanet/extract/*`, writes to L5a `lucanet.*`.

**Job 1: `lucanet.sync.dimensions`**
File: `L5_runtime/L5d_workers/worker/jobs/lucanet/dimensions.py`

- Fetches all 8 dimension tables from L4b
- For each: TRUNCATE target, INSERT fresh (they're small enough for full replace)
- ~30 seconds total

**Job 2: `lucanet.sync.facts`**
File: `L5_runtime/L5d_workers/worker/jobs/lucanet/facts.py`

- Iterates over all 60 periods (from `lucanet.DimPeriod`)
- For each period: paginated extraction from L4b, batch INSERT into `lucanet.FactsStaging`, then per-period MERGE into `lucanet.Facts`
- Uses deterministic composite key for MERGE: `(PeriodID, OrganisationElementID, ReportElementID, DataLevelID, AdjustmentLevelID, PartnerID, TransactionTypeID, DisplayCurrency, TransactionCurrency, StructureTransactionTypeID)`
- Chunk size: 5,000 rows per INSERT batch (16 columns x 5000 < 80K params, well under SQL Server limits since we use raw SQL not parameterized per-value)
- **Optimization**: Only sync periods that have changed since last sync. Compare `MetaInfo.ExportStart` with our `lucanet.SyncLog.LastExportStart` — if same, skip the sync entirely. If different, re-sync all periods (LucaNet does full re-exports).

**Job 3: `lucanet.build.aggregates`**
File: `L5_runtime/L5d_workers/worker/jobs/lucanet/aggregates.py`

- Runs after facts sync
- Executes SQL to rebuild aggregate tables (TRUNCATE + INSERT SELECT)
- ~2-5 minutes

**Registration**: `L5_runtime/L5d_workers/worker/jobs/lucanet/__init__.py` registers all three.
**Config**: Add to `worker/main.py` registration block.

**Schedule** (new SQL script: `docs/setup/create-lucanet-job-definitions.sql`):

- `lucanet.sync.dimensions` — daily at 06:00 UTC
- `lucanet.sync.facts` — daily at 06:01 UTC (depends on dimensions)
- `lucanet.build.aggregates` — daily at 06:20 UTC (depends on facts)

---

## Phase 2: Aggregate Tables + KPIs

### 2a. Aggregate Tables

All in the `lucanet` schema. Each is rebuilt nightly by the `lucanet.build.aggregates` job.

`**lucanet.AggPnlMonthly`** — P&L by month, org, account rollup

```sql
-- Source: lucanet.Facts JOIN lucanet.DimAccount WHERE WorkspaceID = 'WV'
-- Grain: PeriodID + OrganisationElementID + AccountLevel3 + DataLevelID
-- Columns: PeriodID, Year, Month, Quarter,
--          OrganisationElementID, OrganisationElementName,
--          DataLevelID, DataLevelName,
--          AccountLevel1, AccountLevel2, AccountLevel3,
--          ReportElementID, ReportElementName,
--          DisplayCurrency, TotalValue,
--          AdjustmentLevelID, AdjustmentLevelName
```

`**lucanet.AggBalanceSheetMonthly**` — Balance sheet at month-end

```sql
-- Source: lucanet.Facts JOIN lucanet.DimAccount WHERE WorkspaceID = 'Balans'
-- Same grain as PnL but for balance sheet accounts
```

`**lucanet.AggBudgetVarianceMonthly**` — Actuals vs Budget with variance

```sql
-- Pivots Facts for Actuals (DataLevelID=1201) and each Budget DataLevel
-- Columns: PeriodID, OrganisationElementID, ReportElementID,
--          ActualValue, BudgetValue, VarianceAmount, VariancePct
```

`**lucanet.AggKpiMonthly**` — Key financial KPIs per org per month

```sql
-- Derived from PnL and Balance Sheet aggregates using account hierarchy mapping
-- KPIs: Revenue, COGS, GrossProfit, GrossMarginPct, OPEX, EBITDA,
--        EBITDAMarginPct, NetProfit, NetProfitMarginPct,
--        TotalAssets, TotalLiabilities, TotalEquity,
--        DebtToEquityRatio, WorkingCapital
-- Columns: PeriodID, OrganisationElementID, KpiCode, KpiName, Value, Currency
```

`**lucanet.AggOrgSummaryMonthly**` — Organisation-level totals for dashboard cards

```sql
-- One row per org per month with key totals
-- Columns: PeriodID, OrganisationElementID, OrganisationElementName,
--          Revenue, GrossProfit, EBITDA, NetProfit, TotalAssets
```

`**lucanet.AggCashFlowMonthly**` — Cash flow by month (Workspace = 'CF')

`**lucanet.AggCostControlMonthly**` — Cost control (Workspace = '2.1 Cost Control')

`**lucanet.AggRevenueControlMonthly**` — Revenue control (Workspace = '2.2 Revenue Control')

`**lucanet.AggAccountDrillMonthly**` — Leaf-level accounts for drill-down

```sql
-- Full leaf-account detail (IsFormula=0, IsTotalLine=0)
-- With flattened hierarchy path for breadcrumb navigation
-- Columns: PeriodID, OrganisationElementID, ReportElementID,
--          AccountName, WorkspaceID, AccountLevel1..Level5,
--          DataLevelID, Value, DisplayCurrency
```

### 2b. Account Hierarchy Helper

`**lucanet.AccountHierarchy**` — flattened once during dimension sync:

```sql
-- Columns: ReportElementID, AccountName, WorkspaceID, BalanceType,
--          IsLeaf, Level1ID, Level1Name, Level2ID, Level2Name, ..., Level7ID, Level7Name,
--          SignMultiplier (1 for Debit normal, -1 for Credit normal),
--          HierarchyPath (e.g. "Balans > PASSIVA > Capital Base > Equity > Share Premium")
```

This eliminates runtime hierarchy resolution. Every aggregate query JOINs to this instead of raw `AccountStructure`.

### 2c. KPI Mapping Table

`**lucanet.KpiDefinition**` — maps KPI codes to account hierarchy rules:


| KpiCode        | KpiName            | Computation               | AccountFilter                                           |
| -------------- | ------------------ | ------------------------- | ------------------------------------------------------- |
| `REVENUE`      | Revenue            | SUM(Value)                | WV workspace, revenue accounts (Level2 or configurable) |
| `COGS`         | Cost of Goods Sold | SUM(Value)                | WV workspace, COGS accounts                             |
| `GROSS_PROFIT` | Gross Profit       | `REVENUE - COGS`          | Derived                                                 |
| `EBITDA`       | EBITDA             | Gross Profit - OPEX + D&A | Derived                                                 |
| `NET_PROFIT`   | Net Profit         | Bottom line of WV         | WV total                                                |
| `TOTAL_ASSETS` | Total Assets       | SUM(Value)                | Balans, ACTIVA                                          |
| `TOTAL_EQUITY` | Total Equity       | SUM(Value)                | Balans, Equity accounts                                 |


This table is manually maintained (small, static). The aggregate builder uses it to compute KPIs.

**Note**: The exact account-to-KPI mapping depends on 24 Indoor's specific chart of accounts. This will require a one-time mapping exercise with Finance to confirm which `AccountLevel2/Level3` codes map to Revenue, COGS, OPEX, etc. The infrastructure supports any mapping — the table just needs to be populated.

---

## Phase 3: Serving API

### 3a. L4a Finance Endpoints

New router: `L4_services/L4a_app_services/app/api/v1/finance.py`

Permission: `finance.lucanet.read`
Venue scoping: `um.VenueMappings WHERE SourceSystem = 'lucanet'` (resolved to `OrganisationElementID` set)

**Overview / Dashboard cards:**

- `GET /finance/overview` — KPI cards for current period (revenue, EBITDA, margin, net profit)
- `GET /finance/overview/trend` — monthly trend for key KPIs (12-month default)

**P&L (Income Statement):**

- `GET /finance/pnl` — P&L line items for period range + org scope
- `GET /finance/pnl/comparison` — P&L actual vs budget (side-by-side with variance)
- `GET /finance/pnl/trend` — monthly P&L trend for one or more accounts

**Balance Sheet:**

- `GET /finance/balance-sheet` — balance sheet at a point in time
- `GET /finance/balance-sheet/comparison` — YoY or period-over-period comparison

**Budget vs Actual:**

- `GET /finance/budget-variance` — variance report (actual, budget, delta, delta %)
- `GET /finance/budget-variance/trend` — variance trend over time

**Cash Flow:**

- `GET /finance/cash-flow` — cash flow statement (operating/investing/financing)
- `GET /finance/cash-flow/trend` — monthly cash flow trend

**Cost & Revenue Control:**

- `GET /finance/cost-control` — cost breakdown from workspace 2.1
- `GET /finance/revenue-control` — revenue breakdown from workspace 2.2

**KPIs:**

- `GET /finance/kpis` — all computed KPIs for a period + org
- `GET /finance/kpis/trend` — KPI time series (for dashboard line charts)
- `GET /finance/kpis/org-comparison` — compare KPIs across organisations

**Drill-down:**

- `GET /finance/drill/accounts` — leaf account detail for a parent account + period + org
- `GET /finance/drill/accounts/{report_element_id}` — single account time series

**Organisation:**

- `GET /finance/org-summary` — summary per org for a period (dashboard table)
- `GET /finance/org-comparison` — side-by-side org comparison

**Sync metadata:**

- `GET /finance/sync-status` — last sync time, row counts, source export time

**Common query parameters** (all fact endpoints):


| Param                 | Type   | Required | Description                                           |
| --------------------- | ------ | -------- | ----------------------------------------------------- |
| `period_from`         | string | Yes      | YYYY-MM                                               |
| `period_to`           | string | Yes      | YYYY-MM                                               |
| `org_ids`             | string | No       | Comma-separated (gateway intersects with venue scope) |
| `data_level_id`       | int    | No       | Default: 1201 (Actuals)                               |
| `adjustment_level_id` | int    | No       | Default: 2410875 (Rapportage)                         |
| `workspace_id`        | string | No       | Filter by workspace                                   |
| `currency`            | string | No       | Default: EUR                                          |


**All endpoints hit aggregate tables only.** No query touches `lucanet.Facts` directly except the drill-down endpoints, which hit the indexed raw facts table in L5a (not the source DB).

### 3b. L3 Gateway Routes

New file: `L3_gateway/src/routes/finance.routes.ts`

- Maps `/api/finance/`* to L4a `/finance/*`
- Permission: `finance.lucanet.read`
- Venue scoping: intersects `org_ids` with user's accessible LucaNet orgs

### 3c. L2 Frontend API Client

Extend `apiClient.finance` in [L2_frontend/src/lib/api/client.ts](L2_frontend/src/lib/api/client.ts):

```typescript
const financeApi = {
  getOverview(params),
  getOverviewTrend(params),
  getPnl(params),
  getPnlComparison(params),
  getBalanceSheet(params),
  getBudgetVariance(params),
  getKpis(params),
  getKpisTrend(params),
  getOrgSummary(params),
  getDrillAccounts(params),
  // ... etc
};
```

### 3d. Permissions

Reuse existing `finance.lucanet.read`. No new permissions needed unless write operations are added later.

---

## Phase 4: Deprecate Live L6 Fact Queries

After Phase 3 is deployed:

1. **Keep**: L6 dimension endpoints (organisations, accounts, periods, etc.) — still useful for admin dropdowns and are fast (cached 1h).
2. **Keep**: L6 extraction endpoints (new) — used by the sync pipeline.
3. **Deprecate**: L6 fact query endpoints (`/facts/by-organisation-period`, `/facts/aggregated-by-organisation`, etc.) — mark as debug-only in docs, remove from L3 production routes. All production traffic goes through `GET /api/finance/`* hitting L5a aggregates.
4. **Keep**: L6 discovery endpoints (`/tables`, `/columns`, `/preview`) — useful for schema exploration.

---

## What This Gives the Frontend Developer

Instead of slow, heap-scanning queries, every financial report page can be built with:

- **<100ms response times** on aggregate endpoints (indexed SQL Server, pre-computed)
- **Consistent data** (all queries hit the same nightly snapshot)
- **No timeout risk** (no 40-second full table scans)
- **Full venue scoping** (same pattern as workforce, aggregator, etc.)
- **Drill-down capability** (from KPI card to P&L line to leaf account detail)
- **Budget vs Actual** with variance % built-in
- **KPI dashboard** with trend charts ready to render

---

## Files to Create/Modify


| Layer | File                                                        | Action                                                                              |
| ----- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| L5a   | `docs/setup/create-lucanet-schema.sql`                      | **Create** — schema, tables, indexes                                                |
| L5a   | `docs/setup/create-lucanet-job-definitions.sql`             | **Create** — 3 job definitions + schedules                                          |
| L6    | `L6_aggregator_api/app/queries/lucanet.py`                  | **Modify** — add extraction queries                                                 |
| L6    | `L6_aggregator_api/app/routers/lucanet.py`                  | **Modify** — add `/extract/`* endpoints                                             |
| L4b   | `L4_services/L4b_data_access/app/api/lucanet_db.py`         | **Modify** — add extraction passthrough                                             |
| L4b   | `L4_services/L4b_data_access/app/clients/lucanet_api.py`    | **Modify** — add extraction methods                                                 |
| L5d   | `L5_runtime/L5d_workers/worker/jobs/lucanet/`               | **Create** — `base.py`, `dimensions.py`, `facts.py`, `aggregates.py`, `__init__.py` |
| L5d   | `L5_runtime/L5d_workers/worker/main.py`                     | **Modify** — register lucanet jobs                                                  |
| L5d   | `L5_runtime/L5d_workers/worker/config.py`                   | **Modify** — no new config needed (uses L4B_DATA_ACCESS_URL)                        |
| L4a   | `L4_services/L4a_app_services/app/api/v1/finance.py`        | **Create** — all finance endpoints                                                  |
| L4a   | `L4_services/L4a_app_services/app/services/finance/`        | **Create** — query logic for aggregates                                             |
| L3    | `L3_gateway/src/routes/finance.routes.ts`                   | **Create** — gateway routes                                                         |
| L3    | `L3_gateway/src/routes/index.ts`                            | **Modify** — register finance routes                                                |
| L3    | `L3_gateway/src/clients/l4a-client.ts`                      | **Modify** — add finance methods                                                    |
| L2    | `L2_frontend/src/lib/api/client.ts`                         | **Modify** — add `financeApi`                                                       |
| Docs  | `docs/api/lucanet-api-reference.md`                         | **Modify** — update with new architecture                                           |
| Docs  | `docs/architecture/data-scope-schema/endpoint-usage-map.md` | **Modify** — add finance section                                                    |
| Rules | `.cursor/rules/gotchas.mdc`                                 | **Modify** — add LucaNet reporting gotchas                                          |


