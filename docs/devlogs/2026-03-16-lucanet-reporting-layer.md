# 2026-03-16 — LucaNet Reporting Layer

## Summary

Built a complete financial reporting layer that ingests data from LucaNet (the finance backbone for planning and management) into a local L5a reporting schema, pre-aggregates it for rapid API serving, and exposes domain-specific finance endpoints.

## Why

LucaNet's source database has a 9.4M-row `dbo.Facts` heap table (no indexes). Querying it directly creates contention on a finance-critical operational system and results in unpredictable performance. This reporting layer offloads all product/reporting workloads into a safe, indexed, pre-aggregated read-only serving model.

## What changed

### L5a Schema (`lucanet.*`)
- `Facts` table with `DECIMAL(28,6)` for financial values and covering indexes
- 9 dimension tables mirroring LucaNet source (`DimAccount`, `DimOrganisation`, `DimPeriod`, etc.)
- `AccountHierarchy` — flattened 7-level account tree for instant hierarchy lookups
- `SyncLog` — audit trail with reconciliation results
- `KpiDefinition` — Finance-configurable KPI mapping rules
- 10 aggregate tables (`AggPnlMonthly`, `AggBalanceSheetMonthly`, `AggBudgetVarianceMonthly`, `AggKpiMonthly`, `AggOrgSummaryMonthly`, `AggCashFlowMonthly`, `AggCostControlMonthly`, `AggRevenueControlMonthly`, `AggAccountDrillMonthly`, `AggYtdMonthly`)
- 10 shadow `_NEW` tables for atomic `sp_rename` swap during aggregate rebuilds

### L6 — Extraction endpoints
- `/lucanet/extract/export-info` — pre-flight check (latest export metadata)
- `/lucanet/extract/facts?period_id=...` — full-period extraction with Decimal-as-string serialization
- `/lucanet/extract/facts-count` — row count + value sum for reconciliation
- `/lucanet/extract/{accounts,organisations,periods,...}` — full dimension dumps
- `/lucanet/extract/schema-info` — schema drift detection

### L4b — Extraction passthrough
- New routes under `/lucanet/extract/*` — no caching, 300s timeout

### L5d — Worker pipeline (event-driven chain)
- `lucanet.sync.dimensions` — TRUNCATE+INSERT dimensions, rebuild `AccountHierarchy`, schema drift check; triggers `sync.facts`
- `lucanet.sync.facts` — DELETE+INSERT per period in 10K-row batches; triggers `build.aggregates`
- `lucanet.build.aggregates` — shadow table + `sp_rename` atomic swap for all 10 aggregates; triggers `reconcile`
- `lucanet.reconcile` — row count + value sum comparison, updates `SyncLog`

### L4a — Finance API (`/finance/*`)
- 22 endpoints covering: Overview, P&L, Balance Sheet, Budget Variance, Cash Flow, Cost Control, Revenue Control, KPIs, Drill-down, Organisation Summary, YTD, Sync Status
- Every response includes staleness envelope (`data_as_of`, `sync_healthy`, `last_sync_duration_s`)

### L3 — Gateway
- New `finance.routes.ts` with permission check (`finance.lucanet.read`) and venue scoping
- `/finance` added to S2S whitelist in `base-client.ts`
- Old fact query endpoints removed from `lucanet.routes.ts` (discovery + dimensions retained)

### L2 — Frontend client
- `financeApi` client in `L2_frontend/src/lib/api/finance.ts`

### Documentation
- `docs/architecture/data-scope-schema/finance-api-reference.md` — comprehensive API reference
- `docs/setup/lucanet-deployment-runbook.md` — step-by-step deployment and monitoring guide
- `docs/setup/create-lucanet-schema.sql` — full DDL
- `docs/setup/create-lucanet-job-definitions.sql` — job definitions and schedule
- `docs/setup/seed-lucanet-kpi-definitions.sql` — initial KPI mapping seeds

## Design decisions

1. **DECIMAL(28,6) everywhere** — prevents floating-point precision loss for financial values
2. **DELETE+INSERT per period** — safer than MERGE for heap source data with no unique key
3. **Atomic table swap** — `sp_rename` ensures zero-downtime aggregate rebuilds
4. **Event-driven chaining** — each job triggers the next on success (no fixed time offsets)
5. **Pre-flight check** — compares LucaNet `MetaInfo.ExportStart` to skip unnecessary syncs
6. **Reconciliation as first-class** — every pipeline run validates against source totals
7. **Staleness envelope** — every API response tells the frontend how fresh the data is

## Files added/modified

| Action | Path |
|---|---|
| Created | `docs/setup/create-lucanet-schema.sql` |
| Created | `docs/setup/create-lucanet-job-definitions.sql` |
| Created | `docs/setup/seed-lucanet-kpi-definitions.sql` |
| Created | `docs/setup/lucanet-deployment-runbook.md` |
| Created | `docs/architecture/data-scope-schema/finance-api-reference.md` |
| Created | `L6_aggregator_api/app/queries/lucanet.py` (extraction queries) |
| Created | `L6_aggregator_api/app/routers/lucanet.py` (extraction endpoints) |
| Created | `L4_services/L4b_data_access/app/clients/lucanet_api.py` |
| Created | `L4_services/L4b_data_access/app/api/lucanet_db.py` |
| Created | `L5_runtime/L5d_workers/worker/jobs/lucanet/base.py` |
| Created | `L5_runtime/L5d_workers/worker/jobs/lucanet/dimensions.py` |
| Created | `L5_runtime/L5d_workers/worker/jobs/lucanet/facts.py` |
| Created | `L5_runtime/L5d_workers/worker/jobs/lucanet/aggregates.py` |
| Created | `L5_runtime/L5d_workers/worker/jobs/lucanet/reconcile.py` |
| Created | `L5_runtime/L5d_workers/worker/jobs/lucanet/__init__.py` |
| Created | `L4_services/L4a_app_services/app/api/v1/finance.py` |
| Created | `L3_gateway/src/routes/finance.routes.ts` |
| Created | `L2_frontend/src/lib/api/finance.ts` |
| Modified | `L5_runtime/L5d_workers/worker/main.py` (register LucaNet jobs) |
| Modified | `L4_services/L4a_app_services/app/main.py` (register finance router) |
| Modified | `L3_gateway/src/routes/index.ts` (register finance routes) |
| Modified | `L3_gateway/src/routes/lucanet.routes.ts` (removed fact queries) |
| Modified | `L3_gateway/src/clients/base-client.ts` (`/finance` S2S whitelist) |
