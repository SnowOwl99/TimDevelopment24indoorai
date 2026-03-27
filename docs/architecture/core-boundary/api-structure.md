# L3 Gateway API Structure

## 1. Purpose

This document defines **how the L3 Gateway public API is organized**: path layout, the difference between **API**, **Admin**, and **Internal**, and how to add new domains in a modular, future-proof way. It aligns the API surface with the application sitemap and keeps routing predictable.

---

## 2. Three Namespaces (Not Three “Sections” of the Same Thing)

| Namespace   | Who uses it        | Path prefix | Purpose |
|------------|--------------------|-------------|---------|
| **API**    | L2 (frontend)      | `/api`      | Product features: reporting, workforce, departments (e.g. kanban), profile, data. |
| **Admin API**  | L2 (frontend)      | `/api/admin`    | Platform management APIs: RBAC (roles, users, permissions), job control, venues. |
| **Internal** | L3 only (server) | *(on L4a)* `/internal/*` | Server-to-server: L3 calls L4a with `X-Internal-Token`. **Not exposed to the browser.** |

So:

- **Admin API** and **API** are the two **public** sections of the gateway that the frontend calls.
- **Internal** is not a “section” of the public API; it is the L4a path namespace used when L3 talks to L4a (e.g. identity sync, effective roles). The frontend never sees `/internal`.

---

## 3. Recommended Layout (Modular, Aligned with Sitemap)

### 3.1 Product API — `/api`

Everything under `/api` is **domain-based** and maps to user-facing areas (similar to the sidebar/sitemap):

| Path prefix            | Domain        | L3 route file      | Typical L2 pages |
|------------------------|---------------|--------------------|------------------|
| `/api/me`              | Identity      | api.routes         | Session, profile |
| `/api/dashboards`      | Reporting     | api.routes         | Reporting → Dashboards |
| `/api/data`            | Reporting     | api.routes         | Reporting → Data pull |
| `/api/users/profile`   | Profile       | api.routes         | Profile |
| `/api/workforce`       | Workforce     | workforce.routes   | (future) Workforce |
| `/api/kanban`          | Departments   | kanban.routes      | Departments → Finance → Kanban |
| `/api/facilities`      | Facilities    | facilities.routes  | Facilities → Matrix, Facilities → Tickets |
| `/api/ops/facilities-ticketing` | Ops ticket review | ops-facilities-ticketing.routes | Ops → Facilities Ticketing |
| `/api/aggregator`      | Aggregator Revenue | aggregator.routes | Revenue dashboards |
| `/api/bdw`             | Bureau de Wit | bdw.routes         | Reporting → Dashboards → Bureau de Wit |
| `/api/contracts`       | Contract Register | contracts.routes | Departments → Finance → Contracts |
| `/api/invoices`        | Invoice Router | invoices.routes  | Departments → Finance → Invoice Router |
| `/api/data-pull`       | Data Pull     | data-pull.routes   | Reporting → Budget/Prognosis upload |

Localization/data-flow note:

- UI localization (i18n) is client-side and uses static locale bundles in L2 (`src/locales/*/common.json`).
- Locale switching does not require dedicated L3 API endpoints; the selected language is persisted client-side (`pa.language`).
- API responses (including `/auth/me`) remain language-neutral and are translated in L2.

**Rule:** New product features get a **domain segment** under `/api` (e.g. `/api/reporting/...`, `/api/analytics/...`). One route file per domain (or one router mount) keeps the codebase modular.

Aggregator note:

- `/api/aggregator/*` provides revenue and product data from the external Aggregator DB.
- Direct data endpoints (venues, revenue, products) route L3 → L4b → L6.
- Analytics endpoints (KPIs, trends, deltas, productivity) route L3 → L4a → L4b → L6.
- All endpoints enforce venue scope from the user's access profile.
- Permission: `aggregator.read`.

Data pull note:

- `/api/data-pull/*` handles file-based data ingestion (budget/prognosis Excel uploads).
- Permission: `data-pull.read` (status/sheet-names), `data-pull.manage` (upload).

Bureau de Wit note:

- `/api/bdw/*` provides inspection audit data from Bureau de Wit (external quality auditor).
- Data flows L3 → L4a (venue scope resolution via `um.VenueMappings`) → L4b (read-only queries against `facilities.BureauDeWit*` tables).
- All endpoints enforce venue scope from the user's access profile mapped to BDW LocationIds.
- Permission: `bdw.read`.
- SQL setup: `docs/setup/create-bdw-permissions.sql`.

Contract Register note:

- `/api/contracts/*` provides contract lifecycle management: upload, AI extraction, CRUD, party management, notes, and audit logging.
- Data flows L3 → L4a (service + blob storage + Document Intelligence).
- Async extraction via Service Bus worker (L5d). Upload returns immediately; worker processes in background.
- Permissions: `contracts.read` (list, detail, view URL, download, notes, audit log), `contracts.write` (upload, update, delete, restore, parties, re-extract).
- SQL setup: `docs/setup/create-contracts-schema.sql`, `docs/setup/create-contract-deadline-alert-job.sql`.

Invoice Router note:

- `/api/invoices/*` provides invoice ingestion, AI classification, routing queue management, and routing configuration.
- Data flows L3 → L4a (service + App DB). Worker pipeline (L5d) ingests from Zoho Desk (via L4b), extracts with Document Intelligence, classifies with Azure OpenAI, and resolves routing.
- Permissions: `invoices.read` (health, queue, history), `invoices.write` (resolve queue items), `invoices.config` (entity routing + supplier pattern CRUD).
- SQL setup: `docs/setup/create-invoices-schema.sql`, `docs/setup/create-invoices-permissions.sql`, `docs/setup/create-invoices-job-definitions.sql`.

Facilities note:

- `/api/facilities/*` is the Facilities-owned ticketing/matrix route family.
- `/api/ops/facilities-ticketing/*` is a separate Ops-owned API surface for the same business process with independent permission keys.

Facilities attachment/media upload note:

- For large media (including video), facilities and ops now support **chunked upload sessions**:
  - `POST /api/facilities/media/upload-sessions` and `POST /api/ops/facilities-ticketing/media/upload-sessions`
  - `PUT .../parts/:partNo`
  - `POST .../complete`
  - `DELETE .../:sessionId`
- Ticket/info-request business payloads can link uploaded media via `media_asset_ids`.
- Multipart remains available for selected compatibility paths and small-file workflows.
- Facilities material-order evidence can still be submitted through multipart ticket update payloads.
- Gateway validates upload fields, permissions, and scope before forwarding to internal services.
- L2 upload UX now tracks per-file progress from chunk completion callbacks and shows upload status
  (`uploading`, `done`, `error`) in create/reply forms.
- Chunk upload requests are retried client-side with bounded retries and short backoff before
  surfacing an upload error to the user.

### 3.2 Platform Admin API — `/api/admin`

Everything under `/api/admin` is **platform management API** (RBAC, jobs, venues). Structure mirrors the Admin area in the sitemap:

| Path prefix                          | Purpose           | L2 pages |
|-------------------------------------|-------------------|----------|
| `/api/admin/roles`                      | Role CRUD         | Admin → Role management |
| `/api/admin/permissions`                | Permission list   | Role management |
| `/api/admin/departments`                | Department list   | Role / scope config |
| `/api/admin/role-assignment-rules`      | Auto-assignment   | Role management |
| `/api/admin/users`                      | User CRUD + roles | Admin → User management |
| `/api/admin/job-control/jobs`           | Job definitions   | Admin → Job control → Jobs |
| `/api/admin/job-control/schedules`      | Schedules         | Job control → Schedules |
| `/api/admin/job-control/runs`           | Run history       | Job control → Runs |
| `/api/admin/job-control/capacity`       | Worker capacity   | Job control → Capacity |
| `/api/admin/job-control/capacity/workers` | Worker load monitoring | Job control → Capacity |
| `/api/admin/venues`                     | Venue CRUD        | Admin → Venue management |
| `/api/admin/workforce/offices`          | Workforce config  | (admin-side config) |
| `/api/admin/sessions`                   | Session management | Admin → Sessions |

**Rule:** New platform/back-office API capabilities get a subpath under `/api/admin` (e.g. `/api/admin/email-rules` when that feature exists). Keep one route file (`admin.routes.ts`) that mounts sub-routers or groups by concern (roles, users, job-control, venues) so the file stays maintainable.

### 3.3 Internal (L4a) — Not a Public Section

L3 calls L4a at paths like:

- `POST /internal/identity/sync`
- `GET /internal/identity/effective`
- `GET /internal/venue-access/user/:userId/...`

These are **only** used by L3 server-side. The base client adds `X-Internal-Token` for these. No frontend route or API client should reference `/internal`.

---

## 4. Why This Split (API vs Admin)

- **Clear intent:** Product features live under `/api`; platform and safety (RBAC, jobs, venues) live under `/api/admin`. Easier to apply different middleware or audit rules later (e.g. stricter logging on admin APIs).
- **Aligns with sitemap:** Sidebar has “Reporting”, “Departments”, “Admin”. `/api` covers product features; `/api/admin` covers admin APIs behind those pages.
- **Modular and scalable:** New domains under `/api` get their own route file (e.g. `reporting.routes.ts`, `analytics.routes.ts`). Admin stays under one namespace with clear subpaths.
- **Future-proof:** If you add API versioning later, you can do `/api/v1/...` and `/api/admin/v1/...` without renaming the whole surface.

---

## 5. Adding a New Domain (Checklist)

1. **Product feature (e.g. new department or reporting tool)**  
   - Add under **`/api`** with a clear segment (e.g. `/api/analytics/...`).  
   - Prefer a **dedicated route file** (e.g. `analytics.routes.ts`) and mount in `routes/index.ts` at `/api/analytics`.  
   - Document the new segment in this doc (section 3.1).

2. **Platform / back-office feature**  
   - Add under **`/api/admin`** (e.g. `/api/admin/email-rules`).  
   - Implement in `admin.routes.ts` (or a sub-router) and document in section 3.2.

3. **L3 → L4a server-only call**  
   - Implement on L4a under **`/internal/...`**; call from L3 with internal token.  
   - Do **not** expose as a public path; do not add to the L2 API client.

4. **Permissions**  
   - Use the existing permission model: require the right permission on each route (e.g. `requirePermission('analytics.read')`).  
   - See [Permission Mappings](../security-identity-access/permission-mappings.md) and [Routing Policy](./routing-policy.md).

---

## 6. Summary

| Question | Answer |
|----------|--------|
| Do we have different “sections” of the API like the sitemap? | Yes: **`/api`** (product) and **`/api/admin`** (platform admin APIs). They are the two public sections. |
| Is “internal” a third section? | No. **Internal** is the L4a path namespace for L3→L4a server calls; it is not part of the public API. |
| How to keep it modular and clear? | Use **domain-based paths** under `/api` (one route file per domain when it grows), keep **admin APIs** under `/api/admin` with clear subpaths, and document new segments here. |
| How to keep it future-proof? | One prefix per concern (`/api`, `/api/admin`), add new domains as new segments or files, and reserve the option to add versioning (`/api/v1/...`) later. |

For request routing rules and which layer (L4a vs L4b) handles what, see [Routing Policy](./routing-policy.md).
