# LucaNet Reporting Layer — Deployment Runbook

## Prerequisites

- Azure SQL (L5a) access with DDL permissions
- LucaNet source DB accessible from L6 (same SQL Server: `77.72.150.27,1433`, DB: `LucaNet`)
- Service Bus queue `jobs-default` configured
- L4a, L4b, L5d, L5e, L6 services deployed

---

## Step 1: Create the lucanet schema

Run `docs/setup/create-lucanet-schema.sql` against L5a (DB_App).

This creates:
- `lucanet` schema
- `Facts` table with `DECIMAL(28,6)` values and covering indexes
- All dimension tables (`DimAccount`, `DimOrganisation`, `DimPeriod`, etc.)
- `AccountHierarchy` (flattened account tree)
- `SyncLog` (audit trail)
- `KpiDefinition` (KPI mapping rules)
- 10 aggregate tables + 10 `_NEW` shadow tables for atomic swap

Verify: `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'lucanet'`

Expected: ~35 tables.

---

## Step 2: Seed KPI definitions

Run `docs/setup/seed-lucanet-kpi-definitions.sql` against L5a.

**Important:** The `AccountFilter` values are placeholders. Have Finance confirm the exact LucaNet account codes that map to each KPI before going live. Until confirmed, the aggregates will use the placeholder filters.

---

## Step 3: Create permissions

Run `docs/setup/create-lucanet-permissions.sql` against L5a.

This creates `finance.lucanet.read` and assigns it to VALAR and SUPER_ADMIN roles.

**Reminder (gotcha #34):** Users must log out and log back in after running this to get the new permission in their session.

---

## Step 4: Create job definitions

Run `docs/setup/create-lucanet-job-definitions.sql` against L5a.

This creates 4 job definitions in `jobs.JobDefinitions`:
- `lucanet.sync.dimensions` (scheduled daily at 06:00 UTC)
- `lucanet.sync.facts` (event-driven, triggered by dimensions)
- `lucanet.build.aggregates` (event-driven, triggered by facts)
- `lucanet.reconcile` (event-driven, triggered by aggregates)

---

## Step 5: Deploy services

Deploy in order:
1. **L6** — new extraction endpoints (`/lucanet/extract/*`)
2. **L4b** — new extraction passthrough routes
3. **L5d** — new LucaNet worker jobs (dimensions, facts, aggregates, reconcile)
4. **L5e** — scheduler picks up the new CRON schedule automatically
5. **L4a** — new finance API router (`/finance/*`)
6. **L3** — new finance routes, updated lucanet routes (facts removed), `/finance` in S2S whitelist
7. **L2** — new `financeApi` client (only needed when frontend pages are built)

---

## Step 6: Verify L6 extraction endpoints

```bash
# Health check
curl http://localhost:8006/health

# Export info (should return latest LucaNet export metadata)
curl -H "X-L6-Token: <hmac_token>" http://localhost:8006/lucanet/extract/export-info

# Schema info (should list all dbo.* tables)
curl -H "X-L6-Token: <hmac_token>" http://localhost:8006/lucanet/extract/schema-info
```

---

## Step 7: Trigger initial sync

From Job Control UI or via API:

```bash
POST /api/admin/job-control/jobs/{lucanet.sync.dimensions_id}/run
Body: {}
```

Or trigger manually from the L5e scheduler.

Monitor in Job Control > Runs. The pipeline should execute:
1. `sync.dimensions` (30s–2min)
2. `sync.facts` (5–15min for 9.4M rows)
3. `build.aggregates` (1–5min)
4. `reconcile` (30s)

---

## Step 8: Validate reconciliation

After the first full sync, check `lucanet.SyncLog`:

```sql
SELECT TOP 5
    JobType, Status, StartedAt, CompletedAt, DurationSeconds,
    SourceRowCount, LocalRowCount, SourceValueSum, LocalValueSum,
    ReconciliationOk
FROM lucanet.SyncLog
ORDER BY StartedAt DESC
```

- `ReconciliationOk = 1` means row count and value sum match within threshold
- If `ReconciliationOk = 0`, check `ErrorMessage` for details

---

## Step 9: Finance validation

Have Finance verify:
1. Total P&L for a known period matches LucaNet reports
2. Balance sheet totals reconcile
3. Budget vs actual variance matches their own reports
4. KPI values are correct (especially after confirming AccountFilter mappings)

---

## Monitoring

### Sync health indicators
- Every API response includes `meta.sync_healthy` and `meta.data_as_of`
- If `sync_healthy = false`, the reconciliation found a mismatch
- If `data_as_of` is more than 24 hours old, the pipeline may have failed

### Alerts to set up
1. **Job failure alert**: if any `lucanet.*` job has status `failed` in `jobs.JobRuns`
2. **Reconciliation mismatch**: if `lucanet.SyncLog.ReconciliationOk = 0`
3. **Stale data**: if `CompletedAt` of the latest successful reconcile is > 36 hours old
4. **Schema drift**: if the dimensions sync logs a warning about unexpected tables/columns

### Key queries for monitoring

```sql
-- Latest sync status
SELECT TOP 1 * FROM lucanet.SyncLog ORDER BY StartedAt DESC

-- Failed syncs in last 7 days
SELECT * FROM lucanet.SyncLog
WHERE Status = 'failed' AND StartedAt > DATEADD(DAY, -7, SYSUTCDATETIME())

-- Row counts per table
SELECT 'Facts' AS TableName, COUNT(*) AS RowCount FROM lucanet.Facts
UNION ALL SELECT 'DimAccount', COUNT(*) FROM lucanet.DimAccount
UNION ALL SELECT 'DimOrganisation', COUNT(*) FROM lucanet.DimOrganisation
UNION ALL SELECT 'DimPeriod', COUNT(*) FROM lucanet.DimPeriod
UNION ALL SELECT 'AggPnlMonthly', COUNT(*) FROM lucanet.AggPnlMonthly
UNION ALL SELECT 'AggKpiMonthly', COUNT(*) FROM lucanet.AggKpiMonthly

-- Aggregate freshness
SELECT
    t.name AS TableName,
    p.rows AS ApproxRows,
    STATS_DATE(t.object_id, 1) AS StatsDate
FROM sys.tables t
JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0,1)
JOIN sys.schemas s ON t.schema_id = s.schema_id
WHERE s.name = 'lucanet' AND t.name LIKE 'Agg%' AND t.name NOT LIKE '%_NEW'
```

---

## Rollback

If the pipeline causes issues:

1. **Disable the schedule**: Set `IsEnabled = 0` for the `lucanet.sync.dimensions` schedule in `jobs.JobSchedules`
2. **API still works**: The aggregate tables retain the last good data; stopping the pipeline doesn't break the API
3. **Full reset**: `TRUNCATE TABLE lucanet.Facts`, truncate all `Agg*` tables, re-run the pipeline
4. **Schema rollback**: `DROP SCHEMA lucanet CASCADE` (destroys all data)
