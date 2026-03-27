# ADR-0019: Daily Batch Endpoints for Matrix Dashboards

## Status

Accepted

## Context

The Staff Insights labor costs dashboard (`FuturePastAnalysisView`) renders a matrix of offices × time buckets (daily, weekly, or monthly). For each time bucket, it requires per-office data from four endpoints:

- `summaries` (revenue/turnover)
- `prognosis-summaries` (prognosis turnover)
- `planning-deployment` (planned vs worked hours)
- `actual-personnel-costs` (costs and worked-hours breakdown)

The existing endpoints accept a date range and return aggregated totals per office (`GROUP BY office_id`, no date dimension). This forced the frontend to call each endpoint once per time bucket — producing ~78 HTTP round-trips in daily mode (21 days × 4 endpoints), ~20 in weekly mode, and ~12 in monthly mode. Each call traverses L2 → L3 → L4a → L4b, amplifying latency and database load.

## Decision

Add `/daily` sibling endpoints at every layer that return per-date, per-office rows for the full requested date range in a single call:

| Layer | Endpoint |
|-------|----------|
| L4b | `GET /appdb/workforce/{summaries,prognosis-summaries,planning-deployment,actual-personnel-costs}/daily` |
| L4a | `GET /workforce/analytics/{summaries,prognosis-summaries,actual-personnel-costs}/daily`, `GET /workforce/planning-deployment/daily` |
| L3 | Same paths under `/api/workforce/` |
| L2 | `getAnalyticsSummariesDaily()`, `getAnalyticsPrognosisSummariesDaily()`, `getPlanningDeploymentDaily()`, `getActualPersonnelCostsDaily()` |

The SQL queries add the date column to `SELECT` and `GROUP BY`. Response shape is a flat array of `{date, office_id, ...metrics}`.

The frontend fetches the full span once, then groups the flat rows into the appropriate time buckets (day/week/month) on the client side.

The original aggregate endpoints are **not** removed — they remain the correct choice for views that need a single range (overview tab, planning tab).

## Consequences

### Positive

- Daily mode: **78 → 4 calls** (95% reduction)
- Weekly mode: **20 → 4 calls**
- Monthly mode: **12 → 4 calls**
- Database load drops proportionally — 4 queries with `GROUP BY date` instead of N separate queries
- Time-to-interactive for the matrix dashboard improves significantly

### Trade-offs

- Four new endpoint pairs across L4b/L4a/L3, increasing surface area
- Client-side bucketing logic added to the frontend (grouping daily rows into week/month buckets)
- Response payloads are larger per call (one response with all daily rows vs. many small responses) — acceptable for the data volumes involved (~20 offices × 21 days = ~420 rows)

### Constraints

- The `/daily` endpoints must apply the same scope filtering (accountant IDs / venue permissions) as their aggregate siblings
- No caching is added — data freshness requirements match the existing endpoints

## Related

- ADR-0006 (Dashboard Data Flow Architecture)
- ADR-0007 (Async Dashboard Compute via Workers)
