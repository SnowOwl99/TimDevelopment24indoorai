# Exact Online Step 1 & Venue UI

**Date:** 2026-03-13  
**Status:** Implementation complete, pending deployment

## Summary

Added **Exact Online** as a new source system (Step 1), following the same pattern used for SpendCloud: schema, L4b client and routers, L5d sync job, job definitions and schedules, permissions, and venue management UI. Job Control was updated so the **exact** job group is recognised and the running order is explained when that group is selected.

## Architecture (Exact Step 1)

**Pattern:** Same as SpendCloud — external API → L4b proxy + appdb reads; L5d workers sync into local DB; L4a/L3/L2 for business logic and UI.

```
Exact Online REST API (Chief Token Manager auth)
    ↓  (L4b: /exact/* proxy endpoints)
L5d Workers (exact.sync.divisions, triggered by L5e)
    ↓  (upsert into App DB)
Azure SQL - exact.Divisions (L5a)
    ↑  (L4b: /appdb/exact/divisions read)
L4a → L3 Gateway → L2 Frontend (venue management)
```

## Changes

### SQL

- **`docs/setup/create-exact-schema.sql`** — `exact` schema, `exact.Divisions` table (DivisionCode, Name, Country, etc.; SourceSystem/SourceKey/LastSyncedAt).
- **`docs/setup/create-exact-permissions.sql`** — Creates `exact.read` permission; assigns to VALAR and SUPER_ADMIN (DB_App, um.Permissions, um.RolePermissions).
- **`docs/setup/create-exact-job-definitions.sql`** — One job: `exact.sync.divisions` with **JobGroup = 'exact'**, schedule daily 03:00 UTC (24Indoor DB, jobs.JobDefinitions, jobs.JobSchedules).

### L4b Data Access

- **Config:** EXACT_API_KEY, EXACT_BASE_URL, CHIEF_TOKEN_BASE_URL, EXACT_CHIEF_TOKEN_ID, EXACT_DEFAULT_DIVISION (config + env).
- **Client:** `app/clients/exact_online.py` — CTM token exchange, sync httpx client, pagination, `get_divisions()`.
- **Routers:**
  - `app/api/exact_online.py` — proxy: health, divisions (for L5d workers).
  - `app/api/appdb_exact.py` — appdb: GET `/appdb/exact/divisions` (for frontend).
- Both routers registered in `main.py`.

### L5d Workers

- **Base:** `worker/jobs/exact/base.py` — `ExactSyncJobBase` (L4b proxy base URL, CTM token handling).
- **Job:** `worker/jobs/exact/divisions.py` — `exact.sync.divisions` handler; fetches from L4b, upserts into exact.Divisions.
- **Registration:** `worker/jobs/exact/__init__.py` registers exact jobs; `worker/main.py` calls `register_exact_jobs()`.

### L4a App Services

- **L4b client:** `fetch_exact_divisions()` in `l4b_client.py`.
- **Endpoint:** GET `/invoices/exact/divisions` in invoices router (pass-through to L4b appdb).

### L3 Gateway

- **Route:** GET `/exact/divisions` with `requireAnyPermission(['exact.read', 'admin.venues.read'])`.
- **L4a client:** `getExactDivisions()` in l4a-client.

### L2 Frontend

- **API client:** `apiClient.venue.exactDivisions.getAll()` → `/api/invoices/exact/divisions`.
- **Venue management:** "Exact Online (Divisions)" in SOURCE_SYSTEM_OPTIONS; Exact division SearchableSelect; sourceVenueId/sourceVenueName handling for source system `exact`.
- **Job Control — Jobs page:**
  - `inferGroup()` extended so `exact.*` job types map to group **exact** (and DB JobGroup `exact` is already set in SQL).
  - When group **exact** is selected, an info card is shown: **"Exact Online Sync (Job Group: exact)"** with running order (schedule times; link to Schedules tab for day view). Step 1 documents `exact.sync.divisions` (daily 03:00 UTC).

### Documentation

- **`docs/plans/exact-online-source-system-step1.md`** — Step 1 summary and full entity inventory table for future steps (GL accounts, journals, transaction lines, etc.).

## Permissions

- **exact.read** — Read access to Exact Online data (divisions and future entities). Assigned to VALAR and SUPER_ADMIN. Used by venue management and any UI that lists Exact divisions.

## Job Group and Running Order

- All Exact jobs use **JobGroup = 'exact'** in job definitions SQL.
- Frontend Jobs page: group filter includes **exact**; when selected, only Exact jobs are listed and the info card explains that running order is determined by schedule times and points to the Schedules tab for the day view (execution order on a given day).
- Schedules page and ScheduleDayView already show all schedules and run times; no change required there for “running order” when viewing by day.

## Relation to SpendCloud

- Exact Step 1 was implemented following the same approach as SpendCloud: new schema, L4b client + proxy + appdb routers, L5d job package with base and one sync job, job definitions with a dedicated job group, permissions, and L4a/L3/L2 wiring for one read endpoint used in venue management.

## Deployment Checklist

- [ ] Run `create-exact-schema.sql` on App DB (24Indoor)
- [ ] Run `create-exact-permissions.sql` on DB_App
- [ ] Run `create-exact-job-definitions.sql` on 24Indoor
- [ ] Set Exact env vars in L4b (EXACT_API_KEY, EXACT_CHIEF_TOKEN_ID, etc.)
- [ ] Rebuild L4b, L5d, L4a, L3, L2 as needed
- [ ] Trigger initial `exact.sync.divisions` run and verify exact.Divisions populated
- [ ] Verify venue management shows Exact Online option and division list

## Lint / Compile

- Lint was run on edited/new code (L2 job-control and venue-management, L3 routes and l4a-client, L4b exact client and routers, L4a l4b_client and invoices, L5d exact jobs). No issues reported.
