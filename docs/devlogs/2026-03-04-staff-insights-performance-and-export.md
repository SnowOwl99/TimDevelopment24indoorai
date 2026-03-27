# Devlog: Staff Insights — Matrix Performance & Compliance Export

**Date:** 2026-03-04 (batch endpoints), 2026-03-09 (export names hardening), 2026-03-12 (bulk query optimization, standby costs, TvT filtering)  
**Author:** AI-assisted development session  
**Scope:** Labor costs dashboard performance optimization + privacy-compliant name resolution for compliance export + L4b bulk query refactoring + standby cost exclusion + TvT active employee filtering

## What Was Built

### 1. Daily Batch Endpoints (ADR-0019)

The labor costs matrix dashboard (`FuturePastAnalysisView`) was making ~78 individual API calls in daily mode — one per day per metric endpoint. This was replaced with 4 batch `/daily` endpoints that return the full date range in a single call, with per-date granularity.

**Before:** `Promise.all(weekDateRanges.map(w => fetchEndpoint(w.startDate, w.endDate)))` × 4 endpoints  
**After:** `fetchEndpointDaily(spanStart, spanEnd)` × 4 endpoints, with client-side bucketing

| View mode | Before | After |
|-----------|--------|-------|
| Daily (21 days) | ~78 calls | 4 calls |
| Weekly (5 weeks) | ~20 calls | 4 calls |
| Monthly | ~12 calls | 4 calls |

New endpoints added across all layers:

| Metric | L4b | L4a | L3 |
|--------|-----|-----|----|
| Revenue | `/summaries/daily` | `/analytics/summaries/daily` | same |
| Prognosis | `/prognosis-summaries/daily` | `/analytics/prognosis-summaries/daily` | same |
| Planning | `/planning-deployment/daily` | `/planning-deployment/daily` | same |
| Costs | `/actual-personnel-costs/daily` | `/analytics/actual-personnel-costs/daily` | same |

SQL changes: added date column to `GROUP BY` in each query. The original aggregate endpoints remain untouched — they're still used by the overview and planning tabs for single-range calls.

### 2. Transient Employee Name Resolution for Export (ADR-0020)

The compliance export now includes employee names resolved on-demand from Nostradamus, without storing names in the application database. This fulfills the requirement that names are never persisted outside Nostradamus.

**Endpoint:** `POST /workforce/employees/resolve-export-names`

Privacy hardening applied in a follow-up pass:

| Hardening | Detail |
|-----------|--------|
| No PII in logs | All layers log only counts (requested/resolved/unresolved), never name values |
| Batch size limit | Max 1 000 source keys per call (schema + handler + gateway triple-check) |
| Export-scoped naming | Endpoint named `resolve-export-names` to discourage reuse as generic PII API |
| Minimal response | Only `first_name`, `insertion`, `last_name` — no IDs or HR attributes forwarded |
| POST method | Source keys stay out of URLs, proxy logs, and browser history |
| No caching | No server-side name caching |
| Graceful degradation | Export proceeds without names if Nostradamus is unreachable |
| Null → "No" | Empty/null fields in the export filled with "No" to match existing convention |
| Silent error handling | Frontend catch block does not dump error details to console |

## Architecture Decisions

- **ADR-0019:** Daily batch endpoints for matrix dashboards — batch SQL queries with `GROUP BY date` to eliminate N+1 round-trips
- **ADR-0020:** Transient employee name resolution for export — names processed transiently, not persisted by our platform

## Files Changed (by layer)

| Layer | Files |
|-------|-------|
| ADR | `ADR-0019`, `ADR-0020` |
| L4b | `appdb_workforce.py` (4 new `/daily` endpoints + response models) |
| L4a | `l4b_client.py` (4 new fetch methods), `workforce.py` (4 new daily proxy endpoints + hardened `resolve-export-names`), `schemas/workforce.py` (batch limit, updated docstrings) |
| L3 | `l4a-client.ts` (4 daily methods + renamed `resolveEmployeeExportNames`), `workforce.routes.ts` (4 daily routes + renamed export route with count logging) |
| L2 | `client.ts` (4 daily methods + renamed export method + JSDoc hints on old methods), `page.tsx` (replaced 3 per-day loops with batch calls, hardened export error handling, null → "No") |

## Trade-offs

1. **Original endpoints kept:** The aggregate (non-daily) endpoints are not removed. They remain the correct choice for views that need a single date range. The `/daily` variants are for matrix views only.

2. **Client-side bucketing:** The frontend now groups flat daily rows into week/month buckets. This adds ~20 lines of grouping logic but eliminates the N+1 call pattern entirely.

3. **~~Planning-deployment daily is N×M queries~~ (resolved 2026-03-12):** The N×M loop was replaced with 9 bulk SQL queries using conditional aggregation. See "Bulk Query Optimization" section below.

4. **Full Nostradamus fetch per export:** Each compliance export triggers a full staff list fetch from Nostradamus. Acceptable for ~500 employees, but should be monitored if staff count grows significantly.

## Lessons Learned

1. **Log auditing is a privacy concern:** Even when data is never persisted in a database, it can leak through error logs, `exc_info=True` stack traces, and `console.warn()`. Treating log output as a data channel is essential for privacy-by-design.

2. **Endpoint naming signals intent:** Naming the endpoint `resolve-export-names` instead of `resolve-names` makes its purpose explicit and discourages repurposing as a generic PII endpoint. Naming is a lightweight access control mechanism.

3. **Batch endpoints don't replace aggregate endpoints:** The aggregate (non-daily) endpoints serve a different access pattern. Both coexist cleanly — the JSDoc hints in the frontend client guide developers to the right choice.

## Bulk Query Optimization (2026-03-12)

The daily batch endpoints (introduced 2026-03-04) eliminated the N+1 HTTP call pattern from the frontend, but the **L4b SQL layer** still used N×M loops internally. Under full venue load (~24 offices × 35 days), this caused `httpx.ReadTimeout` errors.

### Planning Deployment (`/planning-deployment/daily`)

**Before:** ~5,880 individual SQL queries (7 queries × 24 offices × 35 days) — one query per metric per office per date for total hours, stagiaire hours, sick hours, leave hours, standby hours, planned personnel costs, and worked hours.

**After:** 9 bulk SQL queries using conditional aggregation (`SUM(CASE WHEN ...)`) with `GROUP BY OfficeId, date`. Results stored in dictionaries for O(1) lookup in the loop.

| Query | What it computes |
|-------|-----------------|
| 1 | Total planned hours (grouped by office + date) |
| 2 | Stagiaire planned hours |
| 3 | Sick planned hours |
| 4 | Leave planned hours |
| 5 | Standby planned hours |
| 6 | Planned personnel costs (`SUM(Hours * SalaryRate)`) |
| 7 | Standby personnel costs |
| 8 | Worked hours from `workforce.Hours` |
| 9 | Office name lookup |

### Actual Personnel Costs (`/actual-personnel-costs/daily`)

**Before:** ~2,520 individual SQL queries (4 queries × 24 offices × ~26 days with data) — aggregate costs, stagiaire worked hours, sick worked hours, leave worked hours.

**After:** 4 bulk SQL queries with `GROUP BY OfficeId, date`.

### Standby Cost Exclusion

Added `standby_personnel_costs` field to the `DailyPlanningDeploymentRow` response model. The frontend's "Exclude standby" toggle now subtracts standby costs from planned personnel costs before computing personnel costs %.

| Layer | Change |
|-------|--------|
| L4b | `standby_personnel_costs: float = 0.0` on `DailyPlanningDeploymentRow`; bulk query #7 computes it |
| L2 | `weeklyPlannedPersonnelCostsByOffice` stores `{ total, standby }`; when `excludeStandby` is on, subtracts `standby` from `total` in the % calculation |

### Files Changed

| Layer | File | Change |
|-------|------|--------|
| L4b | `appdb_workforce.py` | Rewrote `get_planning_deployment_daily` (9 bulk queries) and `get_actual_personnel_costs_daily` (4 bulk queries) |
| L2 | `staff-insights/page.tsx` | `weeklyPlannedPersonnelCostsByOffice` type change; standby subtraction in personnel costs % |
| L2 | `lib/api/client.ts` | Added `standby_personnel_costs` to response type |

## TvT Active Employee Filtering (2026-03-12)

The TvT (Tijd-voor-Tijd) cumulative balances report was showing employees who are no longer active, inflating counts (e.g., Candy Castle showed 41 employees instead of 19).

### Root Cause

The `get_cumulative_balances` query in L4b had two issues:

1. **Insufficient filtering**: Only checked `e.Status = 'active'` but not `EndDate`. Employees marked active but with a past `EndDate` (e.g., contract ended) were still included. The employee overview uses both `Status = 'active' AND (EndDate IS NULL OR EndDate > GETDATE())`.

2. **Historical office grouping**: The query used `cb.OfficeId` (the office recorded on the cumulative balance row) instead of `e.OfficeId` (the employee's current office). Employees who transferred offices appeared under their old office in the TvT report.

### Fix

| Change | Detail |
|--------|--------|
| Employee filter | Added `AND (e.EndDate IS NULL OR e.EndDate > GETDATE())` to match the active employees definition |
| Office selection | Changed from `cb.OfficeId` to `e.OfficeId` and from `o.Name` (balance office) to `cur_o.Name` (current employee office) |
| Scope filter | `scope_where` now filters on `e.OfficeId` instead of `cb.OfficeId` for proper venue access alignment |

### Files Changed

| Layer | File | Change |
|-------|------|--------|
| L4b | `appdb_workforce.py` | `get_cumulative_balances` query: added EndDate filter, switched to `e.OfficeId` for grouping and scope |
