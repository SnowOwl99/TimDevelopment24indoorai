---
name: LucaNet Reporting Layer v2
overview: "Build a bulletproof financial reporting layer: nightly sync pipeline from LucaNet into L5a Azure SQL with proper indexes, pre-aggregated serving tables, event-driven job chaining, reconciliation, staleness signals, and domain-specific finance API. Incorporates all findings from 3-iteration failure-mode review."
todos:
  - id: ln-p1a
    content: "Phase 1a: Create lucanet reporting schema SQL (Facts with DECIMAL, dimensions, AccountHierarchy, SyncLog, aggregate shadow tables, indexes)"
    status: completed
  - id: ln-p1b
    content: "Phase 1b: Build L6 extraction endpoints (full-period facts, all dimensions, export-info pre-flight) with Decimal-safe serialization"
    status: completed
  - id: ln-p1c
    content: "Phase 1c: Add L4b extraction passthrough (no cache, 300s timeout)"
    status: completed
  - id: ln-p1d
    content: "Phase 1d: Build L5d LucaNetSyncJobBase with event-driven chaining, pre-flight check, SyncLog"
    status: completed
  - id: ln-p1e
    content: "Phase 1e: Build sync.dimensions job (MERGE dimensions, rebuild AccountHierarchy, schema drift detection)"
    status: completed
  - id: ln-p1f
    content: "Phase 1f: Build sync.facts job (DELETE+INSERT per period, 10K-row batches, full-period extraction)"
    status: completed
  - id: ln-p1g
    content: "Phase 1g: Build build.aggregates job (shadow tables + sp_rename swap for all aggregate tables)"
    status: completed
  - id: ln-p1h
    content: "Phase 1h: Build reconcile job (row count + value sum comparison, SyncLog update, alerting)"
    status: completed
  - id: ln-p1i
    content: "Phase 1i: Create job definitions SQL (4 jobs, only sync.dimensions gets CRON schedule)"
    status: completed
  - id: ln-p2a
    content: "Phase 2a: Implement aggregate SQL for PnL, BalanceSheet, BudgetVariance, OrgSummary, KPI, CashFlow, CostControl, RevenueControl, AccountDrill, YTD"
    status: completed
  - id: ln-p2b
    content: "Phase 2b: Create KpiDefinition mapping table + populate with Finance-confirmed account mappings"
    status: completed
  - id: ln-p3a
    content: "Phase 3a: Build L4a finance API (12 router files with FinanceQueryFilters dependency, venue scoping, staleness envelope)"
    status: completed
  - id: ln-p3b
    content: "Phase 3b: Build L3 finance gateway routes (permission, venue scoping, /finance whitelist)"
    status: completed
  - id: ln-p3c
    content: "Phase 3c: Build L2 financeApi client + comprehensive API documentation"
    status: completed
  - id: ln-p4a
    content: "Phase 4a: Remove L6 fact query routes from L3, keep dimension/extraction/discovery"
    status: completed
  - id: ln-p4b
    content: "Phase 4b: Monitoring, alerting, deployment runbook, Finance validation"
    status: completed
isProject: false
---

# LucaNet Financial Reporting Layer (v2 — Bulletproofed)

## Problem

The LucaNet `Facts` table is a **9.4M-row heap with no indexes** on an external SQL Server we do not control. Every query is a full table scan (~3-40s). Building live dashboards on top of this is architecturally unsound and risks contention on a finance-critical operational system.

## v2 Changes from v1

This plan incorporates findings from the 3-iteration failure-mode review (opus/gpt/codex):

| Issue (v1) | Fix (v2) |
|---|---|
| `FLOAT` for financial values | **`DECIMAL(28,6)`** everywhere — prevents rounding errors |
| Paginated `OFFSET/FETCH` on heap | **Full-period extraction** — one SELECT per PeriodID, no ORDER BY on heap |
| `MERGE` for facts ingestion | **`DELETE + INSERT` per period** — simpler, safer for snapshot data |
| `TRUNCATE + INSERT` for aggregates | **Shadow table + `sp_rename` swap** — atomic, zero-downtime rebuild |
| Fixed-time job offsets (06:00, 06:01, 06:20) | **Event-driven chaining** — each job triggers the next via Service Bus |
| No pre-flight check | **MetaInfo.ExportStart check** — skip sync if source unchanged |
| No reconciliation | **Dedicated reconcile job** — row count + value sum comparison |
| No staleness signals | **`data_as_of` + `sync_healthy`** in every API response envelope |
| No schema drift detection | **Column count/name check** during dimension sync |

## Architecture

```mermaid
flowchart LR
    subgraph Source ["Source (external, read-only)"]
        LucaNetDB["LucaNet DB\n9.4M rows heap"]
    end

    subgraph L6 ["L6 External DB API"]
        ExportInfo["GET /extract/export-info\n(pre-flight check)"]
        ExtractFacts["GET /extract/facts\n(full period, no pagination)"]
        ExtractDims["GET /extract/{dimension}\n(full table dumps)"]
    end

    subgraph L5d ["L5d Workers (event-driven chain)"]
        SyncDims["1. lucanet.sync.dimensions\n(CRON 06:00 UTC)"]
        SyncFacts["2. lucanet.sync.facts\n(triggered by 1)"]
        BuildAgg["3. lucanet.build.aggregates\n(triggered by 2)"]
        Reconcile["4. lucanet.reconcile\n(triggered by 3)"]
    end

    subgraph L5a ["L5a App DB (Azure SQL)"]
        RawFacts["lucanet.Facts\nDECIMAL(28,6), indexed"]
        DimTables["lucanet.Dim*\n(small, for JOINs)"]
        AcctHier["lucanet.AccountHierarchy\n(flattened)"]
        AggTables["lucanet.Agg*\n(pre-aggregated, shadow swap)"]
        SyncLog["lucanet.SyncLog\n(audit trail)"]
    end

    subgraph API ["L4a → L3 → L2"]
        FinanceAPI["GET /api/finance/*\nwith staleness envelope"]
    end

    LucaNetDB --> ExportInfo
    LucaNetDB --> ExtractFacts
    LucaNetDB --> ExtractDims
    ExportInfo -->|"pre-flight"| SyncDims
    ExtractDims -->|"L4b proxy"| SyncDims
    ExtractFacts -->|"L4b proxy"| SyncFacts
    SyncDims -->|"triggers"| SyncFacts
    SyncFacts -->|"triggers"| BuildAgg
    BuildAgg -->|"triggers"| Reconcile
    SyncDims --> DimTables
    SyncDims --> AcctHier
    SyncFacts --> RawFacts
    BuildAgg --> AggTables
    Reconcile --> SyncLog
    AggTables --> FinanceAPI
    SyncLog --> FinanceAPI
```

**Nightly pipeline** (event-driven, not clock-based):

```
06:00  CRON triggers lucanet.sync.dimensions
         → pre-flight: GET /extract/export-info (check MetaInfo.ExportStart)
         → if unchanged since last sync: skip entire pipeline
         → if changed: MERGE 8 dimension tables + rebuild AccountHierarchy (~30s)
         → on success: enqueue lucanet.sync.facts

~06:01 lucanet.sync.facts (triggered by dimensions)
         → for each of 60 periods: full extraction + DELETE+INSERT (~10-15 min)
         → on success: enqueue lucanet.build.aggregates

~06:16 lucanet.build.aggregates (triggered by facts)
         → for each aggregate: INSERT INTO shadow → sp_rename swap (~2-5 min)
         → on success: enqueue lucanet.reconcile

~06:21 lucanet.reconcile (triggered by aggregates)
         → compare row counts + value sums between L5a and source (~1 min)
         → update SyncLog with reconciliation status
```

## Design Decisions

- **Target DB**: Azure SQL (L5a) in `lucanet` schema. 9.4M rows is comfortable with proper indexes.
- **DECIMAL(28,6)**: All financial `Value` columns. Prevents IEEE 754 rounding (gotcha from v1 review).
- **Full-period extraction**: Fetch entire period in one SELECT (no OFFSET/FETCH on heap). ~157K rows per period is well within memory.
- **DELETE + INSERT**: Not MERGE. Source has no reliable composite key for dedup. Delete all rows for a period, insert fresh. Simpler, idempotent, avoids MERGE edge cases.
- **Shadow table swap**: Build aggregates into `AggPnlMonthly_NEW`, then `sp_rename` to swap. Zero window of empty/stale data.
- **Event-driven chaining**: Only `sync.dimensions` has a CRON schedule. Each subsequent job is triggered by its predecessor via Service Bus enqueue.
- **Pre-flight check**: Check `MetaInfo.ExportStart` before syncing. If unchanged since last sync, skip the entire pipeline.
- **Reconciliation**: Dedicated job compares source vs local counts and sums per period. Updates SyncLog.
- **Staleness envelope**: Every API response includes `{ data_as_of, sync_healthy, last_sync_duration_s }`.
- **Freshness**: Nightly. Can tighten to hourly by changing the CRON expression.

---

## Phase 1: Schema + Extraction + Workers

### 1a. L5a Schema (`lucanet`)

New file: `docs/setup/create-lucanet-schema.sql`

**Facts table** (DECIMAL, indexed):

```sql
CREATE SCHEMA lucanet;

CREATE TABLE lucanet.Facts (
    FactId                     BIGINT IDENTITY(1,1) PRIMARY KEY,
    ReportElementID            NVARCHAR(45)    NOT NULL,
    DataLevelID                BIGINT          NOT NULL,
    AdjustmentLevelID          BIGINT          NOT NULL,
    PartnerID                  BIGINT          NOT NULL,
    TransactionTypeID          BIGINT          NOT NULL,
    OrganisationElementID      BIGINT          NOT NULL,
    PeriodID                   NVARCHAR(7)     NOT NULL,
    DisplayCurrency            NVARCHAR(10)    NOT NULL,
    TransactionCurrency        NVARCHAR(255)   NOT NULL,
    StructureTransactionTypeID NVARCHAR(45)    NOT NULL,
    Value                      DECIMAL(28,6)   NULL,
    ReportElementName          NVARCHAR(255)   NULL,
    DataLevelName              NVARCHAR(255)   NULL,
    AdjustmentLevelName        NVARCHAR(255)   NULL,
    OrganisationElementName    NVARCHAR(255)   NULL,
    PartnerName                NVARCHAR(255)   NULL,
    TransactionTypeName        NVARCHAR(255)   NULL,
    SyncBatchId                UNIQUEIDENTIFIER NOT NULL,
    LastSyncedAt               DATETIME2       NOT NULL DEFAULT SYSUTCDATETIME()
);
```

**Indexes**:

```sql
CREATE NONCLUSTERED INDEX IX_LN_Facts_Period_Org_DL
    ON lucanet.Facts (PeriodID, OrganisationElementID, DataLevelID, AdjustmentLevelID)
    INCLUDE (ReportElementID, Value, DisplayCurrency, ReportElementName);

CREATE NONCLUSTERED INDEX IX_LN_Facts_Org_Period
    ON lucanet.Facts (OrganisationElementID, PeriodID, DataLevelID)
    INCLUDE (ReportElementID, Value, DisplayCurrency);

CREATE NONCLUSTERED INDEX IX_LN_Facts_Account_Period
    ON lucanet.Facts (ReportElementID, PeriodID, DataLevelID, OrganisationElementID)
    INCLUDE (Value, DisplayCurrency);
```

**Dimension tables** (small, for JOINs):

- `lucanet.DimAccount` — 6,783 rows. Flattened with `AccountLevel1..Level7`, `WorkspaceID`, `BalanceType`, `IsFormula`, `IsTotalLine`.
- `lucanet.DimOrganisation` — 566 rows. With `OrganisationLevel1..Level6`.
- `lucanet.DimPeriod` — 60 rows. Enriched: `FiscalYear`, `FiscalQuarter`, `FiscalMonth`, `IsCurrentPeriod`, `IsClosedPeriod`.
- `lucanet.DimScenario` — 41 rows. From `DataLevel`.
- `lucanet.DimAdjustment` — 26 rows.
- `lucanet.DimWorkspace` — 7 rows.
- `lucanet.DimTransactionType` — 91 rows.
- `lucanet.DimPartner` — 84 rows.
- `lucanet.DimExchangeRate` — 1,104 rows.

**AccountHierarchy** (flattened once during dimension sync):

```sql
CREATE TABLE lucanet.AccountHierarchy (
    ReportElementID  NVARCHAR(45)   NOT NULL PRIMARY KEY,
    AccountName      NVARCHAR(255)  NULL,
    WorkspaceID      NVARCHAR(100)  NULL,
    BalanceType      NVARCHAR(50)   NULL,
    IsLeaf           BIT            NOT NULL DEFAULT 0,
    IsFormula        BIT            NOT NULL DEFAULT 0,
    IsTotalLine      BIT            NOT NULL DEFAULT 0,
    Level1ID         NVARCHAR(45)   NULL, Level1Name NVARCHAR(255) NULL,
    Level2ID         NVARCHAR(45)   NULL, Level2Name NVARCHAR(255) NULL,
    Level3ID         NVARCHAR(45)   NULL, Level3Name NVARCHAR(255) NULL,
    Level4ID         NVARCHAR(45)   NULL, Level4Name NVARCHAR(255) NULL,
    Level5ID         NVARCHAR(45)   NULL, Level5Name NVARCHAR(255) NULL,
    Level6ID         NVARCHAR(45)   NULL, Level6Name NVARCHAR(255) NULL,
    Level7ID         NVARCHAR(45)   NULL, Level7Name NVARCHAR(255) NULL,
    SignMultiplier   SMALLINT       NOT NULL DEFAULT 1,
    HierarchyPath    NVARCHAR(1000) NULL,
    LastSyncedAt     DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
);
```

**SyncLog** (audit trail):

```sql
CREATE TABLE lucanet.SyncLog (
    SyncLogId          BIGINT IDENTITY(1,1) PRIMARY KEY,
    SyncBatchId        UNIQUEIDENTIFIER NOT NULL,
    JobType            NVARCHAR(100)    NOT NULL,
    StartedAt          DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    CompletedAt        DATETIME2        NULL,
    Status             NVARCHAR(20)     NOT NULL DEFAULT 'running',
    SourceExportStart  DATETIME2        NULL,
    SourceExportLines  BIGINT           NULL,
    LocalRowCount      BIGINT           NULL,
    LocalValueSum      DECIMAL(38,6)    NULL,
    SourceRowCount     BIGINT           NULL,
    SourceValueSum     DECIMAL(38,6)    NULL,
    ReconciliationOk   BIT              NULL,
    ErrorMessage       NVARCHAR(MAX)    NULL,
    DurationSeconds    AS DATEDIFF(SECOND, StartedAt, CompletedAt)
);
```

**Aggregate tables** (each has a `_NEW` shadow for atomic swap):

- `lucanet.AggPnlMonthly` + `lucanet.AggPnlMonthly_NEW`
- `lucanet.AggBalanceSheetMonthly` + shadow
- `lucanet.AggBudgetVarianceMonthly` + shadow
- `lucanet.AggKpiMonthly` + shadow
- `lucanet.AggOrgSummaryMonthly` + shadow
- `lucanet.AggCashFlowMonthly` + shadow
- `lucanet.AggCostControlMonthly` + shadow
- `lucanet.AggRevenueControlMonthly` + shadow
- `lucanet.AggAccountDrillMonthly` + shadow
- `lucanet.AggYtdMonthly` + shadow

### 1b. L6 Extraction Endpoints

Modify `L6_aggregator_api/app/routers/lucanet.py` and `queries/lucanet.py`.

**Pre-flight** (new):

```
GET /lucanet/extract/export-info
→ Returns: { export_start, export_end, exported_by, total_lines }
```

**Facts extraction** (full period, no pagination):

```
GET /lucanet/extract/facts?period_id=2025-01
→ Returns all ~157K rows for that period as JSON
→ No ORDER BY, no OFFSET/FETCH (heap-safe)
→ Decimal values serialized as strings (str(v), not float(v))
```

**Dimension extraction** (full dumps):

```
GET /lucanet/extract/accounts
GET /lucanet/extract/organisations
GET /lucanet/extract/periods
GET /lucanet/extract/data-levels
GET /lucanet/extract/adjustment-levels
GET /lucanet/extract/workspaces
GET /lucanet/extract/transaction-types
GET /lucanet/extract/partners
GET /lucanet/extract/exchange-rates
```

### 1c. L4b Extraction Passthrough

Modify `L4_services/L4b_data_access/app/api/lucanet_db.py` and `clients/lucanet_api.py`.

- Mirror all `/lucanet/extract/*` endpoints
- **No caching** (extraction endpoints are for batch ingestion)
- **300s timeout** (full period extraction can take 30-60s)

### 1d. L5d Worker Base + Job Chaining

New: `L5_runtime/L5d_workers/worker/jobs/lucanet/base.py`

- `LucaNetSyncJobBase(BaseJob)` — extends base with:
  - Pre-flight check: calls `/lucanet/extract/export-info`, compares with last `SyncLog.SourceExportStart`
  - SyncLog integration: creates log entry at start, updates at completion
  - Job chaining: on success, enqueues next job via `_enqueue_next_job(job_type, payload)`
  - Uses L4b for all data access

### 1e. sync.dimensions Job

New: `L5_runtime/L5d_workers/worker/jobs/lucanet/dimensions.py`

- Pre-flight check (skip if export unchanged)
- For each of 9 dimension tables: TRUNCATE + INSERT (small tables, full replace)
- Rebuild `lucanet.AccountHierarchy` (flatten parent-child into Level1..Level7)
- Schema drift detection: compare expected vs actual column lists, log warnings
- On success: enqueue `lucanet.sync.facts`

### 1f. sync.facts Job

New: `L5_runtime/L5d_workers/worker/jobs/lucanet/facts.py`

- Get period list from L5a `lucanet.DimPeriod`
- For each period:
  - `GET /lucanet/extract/facts?period_id=YYYY-MM` (full period, no pagination)
  - `DELETE FROM lucanet.Facts WHERE PeriodID = :period_id`
  - `INSERT` in 10K-row batches (raw SQL, not per-row parameterized)
  - Set `SyncBatchId` on all inserted rows
- On success: enqueue `lucanet.build.aggregates`

### 1g. build.aggregates Job

New: `L5_runtime/L5d_workers/worker/jobs/lucanet/aggregates.py`

- For each aggregate table:
  1. `TRUNCATE TABLE lucanet.AggXxx_NEW`
  2. `INSERT INTO lucanet.AggXxx_NEW SELECT ...` (aggregate SQL)
  3. Atomic swap: `sp_rename 'lucanet.AggXxx' → 'AggXxx_OLD'`, `sp_rename 'lucanet.AggXxx_NEW' → 'AggXxx'`, `sp_rename 'lucanet.AggXxx_OLD' → 'AggXxx_NEW'`
- On success: enqueue `lucanet.reconcile`

### 1h. reconcile Job

New: `L5_runtime/L5d_workers/worker/jobs/lucanet/reconcile.py`

- Compare source vs local:
  - `SELECT COUNT(*), SUM(Value)` from L6 source (via `/extract/export-info`)
  - `SELECT COUNT(*), SUM(Value)` from L5a `lucanet.Facts`
- Update `lucanet.SyncLog` with reconciliation results
- Log alert if mismatch exceeds threshold

### 1i. Job Definitions SQL

New: `docs/setup/create-lucanet-job-definitions.sql`

4 job definitions:
- `lucanet.sync.dimensions` — CRON `0 6 * * *` (06:00 UTC daily)
- `lucanet.sync.facts` — no schedule (triggered by dimensions)
- `lucanet.build.aggregates` — no schedule (triggered by facts)
- `lucanet.reconcile` — no schedule (triggered by aggregates)

---

## Phase 2: Aggregate Tables + KPIs

### 2a. Aggregate SQL

All aggregates computed in SQL within `build.aggregates` job.

**`lucanet.AggPnlMonthly`** — P&L by month, org, account rollup:
- Source: `lucanet.Facts JOIN lucanet.AccountHierarchy WHERE WorkspaceID = 'WV'`
- Grain: `PeriodID + OrganisationElementID + ReportElementID + DataLevelID + AdjustmentLevelID`
- Columns: period info, org info, hierarchy levels, Value as DECIMAL(28,6)

**`lucanet.AggBalanceSheetMonthly`** — Balance sheet:
- Source: `WHERE WorkspaceID = 'Balans'`
- Same grain as PnL

**`lucanet.AggBudgetVarianceMonthly`** — Actuals vs Budget:
- Pivot: Actuals (DataLevelID=1201) vs Budget data levels
- Columns: ActualValue, BudgetValue, VarianceAmount, VariancePct

**`lucanet.AggKpiMonthly`** — Derived KPIs:
- Uses `lucanet.KpiDefinition` mapping
- KPIs: Revenue, COGS, GrossProfit, GrossMarginPct, OPEX, EBITDA, EBITDAMarginPct, NetProfit, NetProfitMarginPct, TotalAssets, TotalLiabilities, TotalEquity, DebtToEquityRatio, WorkingCapital, CurrentRatio, QuickRatio

**`lucanet.AggOrgSummaryMonthly`** — Dashboard cards per org/month

**`lucanet.AggCashFlowMonthly`** — Workspace 'CF'

**`lucanet.AggCostControlMonthly`** — Workspace '2.1 Cost Control'

**`lucanet.AggRevenueControlMonthly`** — Workspace '2.2 Revenue Control'

**`lucanet.AggAccountDrillMonthly`** — Leaf-level detail for drill-down

**`lucanet.AggYtdMonthly`** — Year-to-date cumulative totals

### 2b. KpiDefinition Mapping Table

```sql
CREATE TABLE lucanet.KpiDefinition (
    KpiCode          NVARCHAR(50)   NOT NULL PRIMARY KEY,
    KpiName          NVARCHAR(100)  NOT NULL,
    KpiCategory      NVARCHAR(50)   NOT NULL,
    ComputationType  NVARCHAR(20)   NOT NULL,
    WorkspaceFilter  NVARCHAR(100)  NULL,
    AccountFilter    NVARCHAR(500)  NULL,
    SignConvention    SMALLINT       NOT NULL DEFAULT 1,
    SortOrder        INT            NOT NULL DEFAULT 0,
    Description      NVARCHAR(500)  NULL
);
```

Populated with initial KPI definitions. Exact account mappings require Finance confirmation.

---

## Phase 3: Serving API

### 3a. L4a Finance Endpoints

New router: `L4_services/L4a_app_services/app/api/v1/finance.py`

Permission: `finance.lucanet.read`
Venue scoping: `um.VenueMappings WHERE SourceSystem = 'lucanet'` → `OrganisationElementID` set

**Staleness envelope** (every response):

```json
{
  "data": [...],
  "meta": {
    "data_as_of": "2026-03-16T06:25:00Z",
    "sync_healthy": true,
    "last_sync_duration_s": 1245,
    "period_range": { "from": "2025-01", "to": "2026-03" }
  }
}
```

**Endpoints** (all hit aggregate tables only):

| Endpoint | Table | Description |
|---|---|---|
| `GET /finance/overview` | AggKpiMonthly | KPI cards for current period |
| `GET /finance/overview/trend` | AggKpiMonthly | Monthly KPI trend (12-month) |
| `GET /finance/pnl` | AggPnlMonthly | P&L line items |
| `GET /finance/pnl/comparison` | AggBudgetVarianceMonthly | Actual vs budget |
| `GET /finance/pnl/trend` | AggPnlMonthly | Monthly P&L trend |
| `GET /finance/balance-sheet` | AggBalanceSheetMonthly | Balance sheet |
| `GET /finance/balance-sheet/comparison` | AggBalanceSheetMonthly | YoY comparison |
| `GET /finance/budget-variance` | AggBudgetVarianceMonthly | Variance report |
| `GET /finance/budget-variance/trend` | AggBudgetVarianceMonthly | Variance trend |
| `GET /finance/cash-flow` | AggCashFlowMonthly | Cash flow statement |
| `GET /finance/cash-flow/trend` | AggCashFlowMonthly | Monthly cash flow trend |
| `GET /finance/cost-control` | AggCostControlMonthly | Cost breakdown |
| `GET /finance/revenue-control` | AggRevenueControlMonthly | Revenue breakdown |
| `GET /finance/kpis` | AggKpiMonthly | All KPIs for period+org |
| `GET /finance/kpis/trend` | AggKpiMonthly | KPI time series |
| `GET /finance/kpis/org-comparison` | AggKpiMonthly | Cross-org KPI comparison |
| `GET /finance/drill/accounts` | AggAccountDrillMonthly | Leaf account detail |
| `GET /finance/drill/accounts/{id}` | Facts (indexed L5a) | Single account time series |
| `GET /finance/org-summary` | AggOrgSummaryMonthly | Org-level summary table |
| `GET /finance/org-comparison` | AggOrgSummaryMonthly | Side-by-side org comparison |
| `GET /finance/ytd` | AggYtdMonthly | Year-to-date totals |
| `GET /finance/sync-status` | SyncLog | Last sync metadata |

**Common query params**: `period_from`, `period_to`, `org_ids`, `data_level_id` (default 1201), `adjustment_level_id` (default 2410875), `workspace_id`, `currency`.

### 3b. L3 Gateway Routes

New: `L3_gateway/src/routes/finance.routes.ts`

- Maps `/api/finance/*` to L4a `/finance/*`
- `sessionAuth` + `requirePermission('finance.lucanet.read')`
- Venue scoping: intersects `org_ids` with user's accessible LucaNet orgs
- Add `/finance` to S2S whitelist in `base-client.ts`

### 3c. L2 Frontend API Client + Docs

Extend `apiClient.finance` in `L2_frontend/src/lib/api/client.ts`.

Update `docs/api/lucanet-api-reference.md` with the new architecture, all endpoints, request/response schemas.

---

## Phase 4: Cleanup + Validation

### 4a. Deprecate Live L6 Fact Queries

- **Keep**: L6 dimension endpoints (admin dropdowns)
- **Keep**: L6 extraction endpoints (sync pipeline)
- **Remove from L3**: L6 fact query routes (`/facts/by-organisation-period`, etc.)
- **Keep**: L6 discovery endpoints (schema exploration)

### 4b. Monitoring + Finance Validation

- SyncLog dashboard (API: `GET /finance/sync-status`)
- Reconciliation alerts (log + optional webhook)
- Finance team validates: totals, line mappings, period treatment, scenario logic

---

## Files to Create/Modify

| Layer | File | Action |
|---|---|---|
| L5a | `docs/setup/create-lucanet-schema.sql` | **Create** — schema, facts, dims, hierarchy, synclog, aggregates, indexes |
| L5a | `docs/setup/create-lucanet-job-definitions.sql` | **Create** — 4 job definitions, 1 schedule |
| L6 | `L6_aggregator_api/app/queries/lucanet.py` | **Modify** — add extraction + export-info queries |
| L6 | `L6_aggregator_api/app/routers/lucanet.py` | **Modify** — add `/extract/*` endpoints |
| L4b | `L4_services/L4b_data_access/app/api/lucanet_db.py` | **Modify** — add extraction passthrough |
| L4b | `L4_services/L4b_data_access/app/clients/lucanet_api.py` | **Modify** — add extraction methods |
| L5d | `L5_runtime/L5d_workers/worker/jobs/lucanet/` | **Create** — base, dimensions, facts, aggregates, reconcile, __init__ |
| L5d | `L5_runtime/L5d_workers/worker/main.py` | **Modify** — register lucanet jobs |
| L4a | `L4_services/L4a_app_services/app/api/v1/finance.py` | **Create** — finance endpoints |
| L4a | `L4_services/L4a_app_services/app/services/finance/` | **Create** — query helpers |
| L4a | `L4_services/L4a_app_services/app/main.py` | **Modify** — register finance router |
| L3 | `L3_gateway/src/routes/finance.routes.ts` | **Create** — gateway routes |
| L3 | `L3_gateway/src/routes/index.ts` | **Modify** — register finance routes |
| L3 | `L3_gateway/src/clients/base-client.ts` | **Modify** — add `/finance` to S2S whitelist |
| L3 | `L3_gateway/src/clients/l4a-client.ts` | **Modify** — add finance methods |
| L2 | `L2_frontend/src/lib/api/client.ts` | **Modify** — add `financeApi` |
| Docs | `docs/api/lucanet-api-reference.md` | **Modify** — update with v2 architecture |
| Docs | `docs/architecture/data-scope-schema/endpoint-usage-map.md` | **Modify** — add finance section |
