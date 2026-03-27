# Caching Audit: Browser and Redis Opportunities

This document lists places where frequent or expensive data requests could benefit from **client-side (browser)** caching or **server-side (Redis)** caching. Use it to prioritize caching work and to align with `.cursor/rules/caching-guidance.mdc`.

---

## 1. Frontend (L2) – High-request or repeated data

### 1.1 Venue Management – 7 parallel loads on every visit

**File:** `L2_frontend/src/app/admin/venue-management/page.tsx`

**Current behaviour:** When `canRead` is true, the page runs 7 separate API calls on mount (and whenever `canRead` changes):

- `loadUsers()` → `user.getAll({ limit: 1000 })`
- `loadOffices()` → `venue.workforceOffices.getAll({ source_system: 'nostradamus', limit: 1000 })`
- `loadBudgetSheetNames()` → `dataPull.getBudgetPrognosisSheetNames()`
- `loadAggregatorVenues()` → `venue.aggregatorVenues.getAll()`
- `loadBdwLocations()` → `bdw.locations` (or similar)
- `loadSpendcloudAdministrations()` → invoices SpendCloud administrations
- `loadEntityConfigList()` → `invoiceRouter.listEntityConfigs()`

**Recommendation:**

- **Browser:** Use **React Query** (`useQuery`) for these reference lists with a shared `queryKey` (e.g. `['admin', 'venue-refs', 'users']`) and `staleTime` of 5–15 minutes so navigating away and back reuses data. The app already has `QueryProvider` with `staleTime: 5 * 60 * 1000` and `refetchOnWindowFocus: false`; use it here so all admin reference data is cached per tab/session.
- **Server (optional):** If the same reference data is hit by many users, consider short-TTL Redis caching in L4a/L4b for lists like SpendCloud administrations and entity configs (e.g. 5–10 min).

---

### 1.2 Contracts page – 5s polling

**File:** `L2_frontend/src/app/departments/finance/contracts/page.tsx`

**Current behaviour:** When any contract has `extraction_status === 'pending' | 'running'`, the page polls `fetchContracts` every **5 seconds** with no cap.

**Recommendation:**

- **Browser:** Keep polling only while there is at least one pending/running contract; already the case. To reduce server load, consider increasing interval to 10s or 15s, or use exponential back-off (e.g. 5s → 10s → 15s) while still pending.
- **Server:** If `GET /contracts` (or equivalent) is expensive, add a short Redis cache (e.g. 30–60s) keyed by user/session or filter, so rapid polling doesn’t hit the DB every time.

---

### 1.3 Job Control (runs, schedules, capacity) – polling

**Files:**

- `L2_frontend/src/app/admin/job-control/runs/page.tsx` – polls every 5s when there are active runs
- `L2_frontend/src/app/admin/job-control/schedules/page.tsx` – `setInterval` refresh
- `L2_frontend/src/app/admin/job-control/capacity/page.tsx` – `setInterval` refresh

**Current behaviour:** Runs page: 5s polling when `autoRefresh` and `hasActiveRuns`; schedules/capacity: interval-based refresh.

**Recommendation:**

- **Browser:** Acceptable as-is for “live” views; ensure polling stops when tab is hidden (e.g. `document.visibilityState`) to avoid unnecessary requests.
- **Server:** Job run list and run detail are already backed by L4a; if these endpoints get heavy, consider short TTL Redis cache (e.g. 10–30s) for list/detail when no active runs, or only cache “completed” run lists.

---

### 1.4 Profile page – `/auth/me` + roles

**File:** `L2_frontend/src/app/profile/page.tsx`

**Current behaviour:** On load, calls `apiClient.auth.getMe()` then `apiClient.role.getAll({ limit: 1000 })` to build role→permission mapping.

**Recommendation:**

- **Browser:** Session/user is already maintained by `useAuth`; profile could use React Query for `getMe()` and `role.getAll()` with `staleTime` 5–10 min so reopening profile doesn’t refetch every time.
- **Server:** `/auth/me` is session-critical; avoid caching it in Redis (or use very short TTL). Roles list is a good candidate for Redis (e.g. 5–10 min TTL) if the same data is served to many users.

---

### 1.5 Role Management – roles, departments, permissions

**File:** `L2_frontend/src/app/admin/role-management/page.tsx`

**Current behaviour:** `loadData()` fetches roles, departments, and permissions on mount (when `canRead` and `userPermissions.length > 0`). When editing a role, `loadRoleRules(roleId)` is called.

**Recommendation:**

- **Browser:** Use React Query for `roles.getAll()`, `department.getAll()`, and `permission.getAll()` with `staleTime` of 5–15 min and stable keys so other admin pages (e.g. user management) can reuse the same cache.
- **Server:** Roles/permissions are classic reference data; consider Redis cache in L4a with 5–10 min TTL, invalidated on role/permission create/update/delete.

---

### 1.6 Invoice Router (config, reminders, history, explorer)

**Files:** e.g. `config/page.tsx`, `reminders/page.tsx`, `history/page.tsx`, `explorer/page.tsx`

**Current behaviour:** Each page uses `useEffect` + `loadData()` (or similar) on mount/deps; no shared client cache.

**Recommendation:**

- **Browser:** Use React Query for list endpoints (config list, reminders list, history, explorer filters) so that switching between Invoice Router tabs or returning to the page reuses data for the configured `staleTime`.
- **Server:** Reminder reconciliation and “by invoice” aggregations can be expensive; consider short Redis TTL (e.g. 1–2 min) for “by invoice” and reconcile results keyed by user/filter.

---

### 1.7 Staff Insights / Bureau de Wit dashboards

**Files:** `reporting/dashboards/staff-insights/page.tsx`, `reporting/dashboards/bureau-de-wit/**/*.tsx`

**Current behaviour:** Staff Insights uses multiple `useQuery` calls (offices, office names, revenue, budget, planned, costs) with dependency on `activeTab`, `analysisSubView`, `endDate`. Bureau de Wit uses `useQuery` for venues, sections, etc.

**Recommendation:**

- **Browser:** Already using React Query; ensure `staleTime` is set (e.g. 2–5 min for heavy dashboard data) so date/filter changes don’t over-refetch; `refetchOnWindowFocus: false` is already set in provider.
- **Server:** L4b aggregator already uses Redis for `venues/distinct` (1h) and revenue/aggregated (15 min). No change needed unless new endpoints are added; then follow same pattern (see `L4b_data_access/app/cache` and `aggregator_db.py`).

---

## 2. Backend (L4a / L4b) – Expensive or frequent queries

### 2.1 Already cached (no change)

- **Venue access (L4a):** `internal/venue_access.py` – office IDs and venue IDs per user cached in Redis with `VENUE_ACCESS_CACHE_TTL` (default 10 min). Invalidated on venue/assignment changes.
- **Job control live workers (L4a):** `_get_live_workers_from_redis()` with in-memory fallback (30s TTL) when Redis is unavailable.
- **L4b Aggregator API:** `app/cache` + `aggregator_db.py` – Redis for `venues/distinct` (1h), revenue/aggregated (15 min). Raw data not cached.

---

### 2.2 Good candidates for Redis (server-side)

| Location | Endpoint / operation | Suggestion |
|----------|----------------------|------------|
| L4a `invoices.py` | `GET /invoices/spendcloud/administrations` | Cache full list in Redis, TTL 5–10 min. Same list for all callers (venue management, invoice explorer). |
| L4a `invoices.py` | `GET /invoices/spendcloud/relations` (search) | Optional: cache by `search` + `limit` with short TTL (2–5 min) if used heavily in dropdowns. |
| L4a `admin/venues.py` | `GET /admin/venues` (list_venues) | If called often (e.g. many tabs or quick navigation), consider caching list by `search`/`is_active`/`country_code`/`limit`/`offset` with 1–2 min TTL. |
| L4a `venue_service.list_venues` | N+1: per-venue mappings and managers | Prefer `joinedload`/eager loading for VenueMapping and VenueManager to reduce round-trips; then consider short Redis cache for the full list response if needed. |
| L4a invoice reminders | `GET /reminders/by-invoice`, `POST /reminders/reconcile-spendcloud` | Reconcile is expensive (SpendCloud lookups). Consider caching reconcile result by reminder filter key with TTL 1–2 min. |
| L4a admin roles/permissions | `GET /admin/roles`, `GET /admin/permissions`, `GET /admin/departments` | Strong candidates: same reference data for many users. Cache in Redis with 5–10 min TTL; invalidate on create/update/delete. |

---

### 2.3 Not recommended to cache (or only with care)

- **`/auth/me`** – Session and permissions; keep authoritative in session store; avoid or minimal Redis TTL.
- **Invoice queue (manual review list)** – Frequently changing; avoid long TTL; short (30–60s) cache only if needed for polling.
- **Contract list** – Same as above if polling; short TTL if cached at all.

---

## 3. Summary table

| Area | Client-side (browser) | Server-side (Redis) |
|------|----------------------|----------------------|
| Venue management refs (users, offices, BDW, SpendCloud, entity config) | ✅ React Query, 5–15 min staleTime | ✅ Optional: administrations + entity config 5–10 min |
| Contracts list (polling) | ✅ Keep polling; optional back-off | Optional: 30–60s cache for list |
| Job runs/schedules/capacity | Optional: pause when tab hidden | Optional: short TTL for completed runs |
| Profile (getMe + roles) | ✅ React Query for getMe + roles | ✅ Roles list 5–10 min |
| Role management (roles, depts, perms) | ✅ React Query, shared keys | ✅ Roles/permissions/departments 5–10 min |
| Invoice Router lists | ✅ React Query for lists | ✅ Reconcile/by-invoice 1–2 min |
| Staff Insights / BdW | Already useQuery; tune staleTime | Already cached in L4b where applicable |
| SpendCloud administrations/relations | — | ✅ Administrations 5–10 min; relations optional |
| Venue list (admin) | — | Optional: 1–2 min if heavy traffic |
| Venue access (office/venue IDs) | — | ✅ Already cached (L4a) |
| Job live workers | — | ✅ Already Redis + in-memory (L4a) |
| Aggregator venues/revenue | — | ✅ Already cached (L4b) |

---

## 4. Implementation order (suggested)

1. **High impact, low risk:** Use React Query for venue management reference data (users, offices, budget sheets, aggregator, BDW, SpendCloud, entity config) so one visit fills the cache for 5–15 min.
2. **High impact, low risk:** Use React Query for role management (roles, departments, permissions) and profile (getMe + roles) with shared query keys where applicable.
3. **Server:** Add Redis for SpendCloud administrations in L4a (single list, many callers).
4. **Server:** Add Redis for admin roles/permissions/departments with invalidation on write.
5. **Medium impact:** React Query for Invoice Router list endpoints; optional Redis for reconcile/by-invoice with short TTL.
6. **Polish:** Contracts polling back-off or 30–60s Redis cache; job runs optional cache when no active runs; list_venues N+1 fix + optional cache.

---

---

## 5. Permissions and routing (SAD alignment)

- **SpendCloud data** (administrations, relations, invoices, summary) is gated by `spendcloud.read` or `invoices.read` in L3 (see `docs/architecture/security-identity-access/permission-mappings.md` and `docs/setup/create-spendcloud-permissions.sql`). When adding Redis cache for these endpoints, cache keys do not need to include user ID if the response is the same for all callers; permission is enforced at the gateway before the cache is read.
- **Venue Management (L2):** Reference data (users, offices, budget sheets, aggregator, BDW, SpendCloud, entity config) is loaded only when `admin.venues.read` is true (`enabled: canRead`). React Query cache is per-tab and same-user; L3 enforces admin and SpendCloud/invoice permissions. No cross-user or cross-role data in cache.
- **Role Management / Profile:** Roles, departments, permissions, and getMe are gated by `roles.read` / `permissions.read` / session; use React Query with `enabled` when the user has the required permission so cache is only filled for allowed users.
- **Invoice Router lists:** Gated by `invoices.read` or `invoices.config`; same principle—query runs only when user has access.
- **Redis (L4a):** Only cache responses that are identical for all callers who pass the gateway check (e.g. list of administrations, list of roles). Do not cache user-scoped or venue-scoped list endpoints under a global key; use a key that includes scope or skip cache.

---

*Last updated: 2025-03-12. See `.cursor/rules/caching-guidance.mdc` for when to apply browser vs Redis caching.*
