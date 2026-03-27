# Routing Policy

## 1. Purpose

This document defines **how requests and data flow through the platform**, and **which modules are allowed to communicate with which others**. It is the authoritative reference for:

* Request routing decisions (primarily L3 routing rules)
* Synchronous vs. asynchronous execution rules
* Caching vs. materialization decisions
* Network boundaries and explicit “must not” constraints
* Audit event emission expectations

This routing policy complements the **System Architecture Design (SAD)** by making **allowed and forbidden flows explicit** and enforceable.

---

## 2. Levels and Components in Scope

The routing policy applies to the following architectural levels and components:

* **L0** – Browser
* **L1a** – Microsoft Entra (Identity Provider)
* **L1b** – Azure Front Door + WAF (Edge / Perimeter)
* **L2** – Frontend (Next.js)
* **L3** – Gateway / BFF (TypeScript)
* **L4a** – App Services (FastAPI)
* **L4b** – Data Access Service (FastAPI)
* **L4c** – Audit Viewer Service (FastAPI)
* **L5a** – App Database (Azure SQL)
* **Audit Sink DB** – Audit Database (Azure SQL, append-only)
* **L5b** – Cache (Redis / Azure Cache for Redis)
* **L5c** – Queue (Azure Service Bus)
* **L5d** – Workers (Python)
* **L5e** – Scheduler (Python)
* **L5f** – Blob Storage (Azure Blob, private containers)
* **L6** – Aggregator API (FastAPI + SQLAlchemy + pyodbc) → Aggregator Database (external, read-only)

---

## 3. Global Routing Rules (Hard Constraints)

### 3.1 Single Entry Point

* All client traffic must enter the platform via **L1b → L2** or **L1b → L3**.
* All frontend API requests must be sent to **L3 (Gateway)**.
* **L2 must never call L4 or L5 services directly.**

---

### 3.2 Upstream Isolation

* **Only L4b (Data Access Service)** is allowed to call **L6 (Aggregator API)**.
* **Only L6** connects directly to the external Aggregator Database.
* L4b authenticates to L6 using a **dedicated HMAC** (`X-L6-Token`) separate from the standard S2S token.
* No other module may call L6 or the Aggregator Database directly or indirectly.

---

### 3.3 Data Store Access Boundaries

* Only **L4a** and **L5d** may write to **L5a (App DB)**.
* Only **L4c** may read from the **Audit Sink DB** during normal operation.
* **L3 must never access databases directly.**

---

### 3.4 Asynchronous Execution for Heavy Work

* Heavy computation and large upstream fetch/transform workloads must be executed asynchronously via:

  **L4a → L5c → L5d**

* User-facing requests must not block on long-running compute.

---

### 3.5 Inter-Service Authentication

All service-to-service communication requires **hashed token authentication**:

* **L3 → L4a/L4b/L4c**: All `/internal/*` endpoints require `X-Internal-Token` header
* **Token Format**: `<service_id>:<timestamp>:<hmac_signature>`
* **Validation**: Receiver validates token signature, timestamp, and service ID
* **Failure**: Returns `403 Forbidden` if token is missing/invalid

**Security Principles:**
* Network isolation (private ingress) + Token authentication = Defense in depth
* Tokens are short-lived (5 minutes) to prevent replay attacks
* Shared secret stored in Key Vault (production) or environment variables (dev)
* Constant-time comparison prevents timing attacks

**Implementation:**
* L3 generates token with service ID and HMAC signature
* L4 services validate token before processing requests
* All `/internal/*` endpoints are protected

See [Inter-Service Authentication](../security-identity-access/inter-service-auth.md) for detailed implementation.

---

### 3.6 Audit Coverage (Write-Only)

The following components must emit audit events to the **Audit Sink DB** for security-sensitive or data-sensitive actions:

* **L3** – authentication, authorization, access decisions
* **L4a** – business actions and tool execution
* **L4b** – upstream data access
* **L5d / L5e** – job execution and scheduling

Only **L4c** provides controlled read access to audit data.

---

### 3.7 Binary Upload Boundary (Facilities Collaboration)

For facilities collaboration attachments and material-order evidence:

* **L2 uploads files to L3 via multipart/form-data** (not raw blob access).
* **L3 validates and parses multipart payloads** (size and field controls) and enforces permissions/scope.
* **L3 forwards only validated payloads to L4a** over internal authenticated routes.
* **L2 and L3 never receive L5f credentials** and never connect to blob storage directly.

This preserves the least-access boundary while reducing browser-side payload inflation.

---

## 4. Standard Request Flows

### 4.1 Authentication Flow (Login)

**Goal:** Establish an authenticated session and determine effective application roles.

1. **L0 → L2**: User opens the application
2. **L2 → L1a**: MSAL login with Microsoft Entra (requests `User.Read` scope)
3. Entra returns an identity token (`idToken`) and access token (`accessToken`) to L2
4. **L2 → L3**: `POST /auth/exchange` (both tokens presented)
5. **L3** validates `idToken` (JWKS) and extracts claims (oid, email, groups)
6. **L3 → Microsoft Graph API**: `GET /v1.0/me?$select=department,jobTitle` (using `accessToken`)
   - **L3 responsibility per SAD:** All identity operations, including Graph API calls
   - Fetches user profile data (department, jobTitle) for reliable identity sync
   - Falls back to token claims if Graph API unavailable (best-effort)
7. **L3 → L4a** to resolve effective application roles:
   * `POST /internal/identity/sync` (with `X-Internal-Token` header)
   * Includes Graph API data (department, jobTitle) in request
   * `GET /internal/identity/effective` (with `X-Internal-Token` header)
   
   **L4a validates internal token** before processing request
8. **L4a → L5a**: read/write user profile (including department/jobTitle) and role mappings
9. **L3 → L2**: session cookie + `/api/me` response with AccessProfile
10. **L3 → Audit Sink**: authentication audit event

**Forbidden:**

* L2 may not call L4a directly for login.
* L4a must not validate Entra tokens (this is exclusively L3 responsibility).
* L4a must not call Microsoft Graph API (this is exclusively L3 responsibility).

---

### 4.2 Standard Dashboard Read (Materialized KPI)

**Goal:** Fast dashboard rendering without upstream calls.

1. **L2 → L3**: `GET /api/kpis/paid-visitors?...`
2. **L3** authorizes request (roles + scope)
3. **L3 → L4a**: `GET /kpis/...`
4. **L4a → L5a**: read materialized KPI table
5. Response flows back: **L4a → L3 → L2**

**If data is missing or stale:**

* L4a may return last known data with a “stale” indicator, **or**
* L4a may trigger a refresh job (see 4.4).

---

### 4.3 Ad-hoc Upstream Read (Cache-Only)

**Goal:** Fetch non-standard or light upstream data on demand.

1. **L2 → L3**: `GET /api/upstream/...`
2. **L3** authorizes and forwards a scoped request
3. **L3 → L4b**
4. **L4b → L5b**: check cache
5. Cache miss → **L4b → L6** fetch upstream data and normalize
6. **L4b → L5b**: write cache with TTL
7. Response flows back: **L4b → L3 → L2**
8. **L4b → Audit Sink**: upstream access audit event

**Rule:** All upstream caching logic lives in **L4b**, not in L3.

---

### 4.4 Heavy Compute / KPI Refresh Job (Asynchronous)

**Goal:** Compute KPIs safely without blocking user requests.

1. **L2 → L3**: `POST /api/jobs` or `POST /api/tools/:id/run`
2. **L3 → L4a**: create job definition
3. **L4a → L5c**: enqueue job (Azure Service Bus)
4. **L5d Worker** consumes job
5. Worker fetches upstream data only via **L4b**:

   * **L5d → L4b → L6**
6. Worker writes results:

   * **L5d → L5a** (materialized KPI / result tables)
7. **L5d → Audit Sink**: job execution audit event
8. UI polls job status:

   * **L2 → L3 → L4a → L5a** `GET /jobs/:id`

---

### 4.5 Scheduled Jobs (Cron)

**Goal:** Trigger periodic refreshes without user interaction.

1. **L5e Scheduler** wakes on schedule
2. **L5e → L5a**: read schedules (read-only)
3. **L5e → L5c**: enqueue job(s)
4. **L5d Workers** process jobs (same flow as 4.4)
5. **L5e → Audit Sink**: “job triggered” audit event

**Rule:** Scheduler is intentionally “dumb” — it triggers jobs but does not execute business logic or upstream access.

---

### 4.6 Audit Viewing (IT / Security Only)

**Goal:** Provide controlled access to audit data.

1. **L2 → L3**: `GET /api/audit?...` (IT/Security-only route)
2. **L3** authorizes with strict Entra role gating
3. **L3 → L4c**: `GET /audit/events?...`
4. **L4c → Audit Sink DB**: read-only query + redaction
5. Response flows back: **L4c → L3 → L2**
6. **L4c → Audit Sink**: “audit viewed” meta-audit event

---

### 4.7 Facilities Ticketing Flow (Facilities + Ops split)

**Goal:** Support one process across two departments with separate API namespaces and permission domains.

1. **Facilities authoring / triage path**
   - **L2 Facilities pages** call **`/api/facilities/*`** (matrix, assignment map, ticket console)
   - **L3** enforces `facilities-matrix.*` and `facilities-tickets.*`
   - **L3 → L4a** routes to `/facilities/*`
2. **Ops review / approval path**
   - **L2 Ops page** calls **`/api/ops/facilities-ticketing/*`**
   - **L3** enforces `ops-facilities-ticketing.*`
   - **L3 → L4a** still routes to shared `/facilities/*` domain handlers
3. **Collaboration/media behavior**
   - Info-request attachments are uploaded from L2 to L3 via multipart and then handled by L4a.
   - L4a writes info-request binaries to **L5f** and stores only metadata/blob paths in SQL.
   - Material-order evidence currently enters via multipart at L3 and is persisted through existing L4a ticket-update fields.
4. **Data behavior**
   - Ticket creation derives `AutoAssignmentQueue` from matrix rule resolver type.
   - If queue is `internal_td_queue`, assignee default is resolved from `facilities.VenueResponderAssignments` (creation-time only).
   - Assignee can be manually overridden later in ticket operations.
   - Two-step done approval uses VM then RM/CM checks; rejection reopens ticket to `assigned`/`unassigned` (based on assignee) and clears approval fields.

This keeps ownership and permission boundaries departmental while preserving one shared data model in L4a/L5a.

---

### 4.8 Aggregator Revenue Data Flow

**Goal:** Serve venue-scoped revenue and product data from the external Aggregator Database.

Two routing paths based on data type:

**Direct data (read-through, no computation):**
1. **L2 → L3**: `GET /api/aggregator/revenue/daily` (with session cookie)
2. **L3**: `sessionAuth` validates session; `requirePermission('aggregator.read')` enforces RBAC
3. **L3**: resolves user's accessible aggregator venue codes via L4a (`getUserAccessibleOfficeIds`), intersects with frontend-supplied `venue_codes` filter
4. **L3 → L4b**: `GET /aggregator/revenue/daily-by-venue?venue_codes=...` (with `X-Internal-Token`)
5. **L4b → L5b**: check Redis cache
6. Cache miss → **L4b → L6**: `GET /revenue/daily?venue_codes=...` (with `X-L6-Token`, dedicated HMAC)
7. **L6 → Aggregator DB**: parameterized SQL query
8. **L4b**: normalizes venue codes using `um.VenueMappings`, caches result in Redis
9. Response flows back: **L4b → L3 → L2**

**Computed analytics (requires business logic):**
1. **L2 → L3**: `GET /api/aggregator/analytics/revenue-kpis`
2. **L3**: session + permission + venue scope (same as above)
3. **L3 → L4a**: `GET /internal/aggregator-analytics/revenue-kpis?venue_codes=...`
4. **L4a → L4b**: fetch normalized daily revenue data
5. **L4a**: compute KPIs (totals, averages, counts)
6. Response flows back: **L4a → L3 → L2**

**Forbidden:**

* L2 may not call L4b or L6 directly.
* L3 may not call L6.
* L4a may not call L6 (must go through L4b).
* No module may query the Aggregator DB directly (only L6 holds credentials).

---

## 5. L3 Routing Decision Policy

L3 routes requests according to intent:

### Route to **L4a** when the request concerns:

* Application-owned state or configuration (roles, rules, feature flags, tool registry)
* Job creation, job status, or job results
* Serving materialized KPIs from the App DB
* Business operations (run tool, generate report, send export)
* Computed analytics from aggregator data (KPIs, trends, deltas, productivity)

### Route to **L4b** when the request concerns:

* Upstream data retrieval (read-only)
* Ad-hoc drilldowns requiring upstream API access
* Normalization, sanitization, and caching of upstream responses
* Direct aggregator data (venues, revenue breakdowns, product rankings)

### Route to **L4c** when the request concerns:

* Audit search, filtering, or drill-down
* IT/Security-only audit access

---

## 6. Storage and Compute Routing Policy (L5 Components)

### L5a – App DB (Azure SQL)

* Read/Write: **L4a**, **L5d**
* Read-only: **L5e** (schedules only)
* Optional read-only: **L4b** (lookup tables only; discouraged)

### L5b – Cache (Redis)

* Read/Write: **L4b** (primary)
* Optional: **L4a**, **L5d**
* Never accessed by **L0** or **L2**

### L5c – Queue (Azure Service Bus)

* Enqueue: **L4a**, **L5e**
* Consume: **L5d** only

### L5f – Blob Storage (Azure Blob)

* Direct access: **L4a** and **L5d** (per [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md))
* Primary use: facilities attachments, contract PDFs, invoice attachments, DI raw output
* Container policy: private containers only (no anonymous/public reads)
* UI reads: short-lived SAS links generated by L4a
* Forbidden: L2, L3, L4b, L4c, L5e direct L5f access

### Azure Cognitive / AI Services (Document Intelligence, Azure OpenAI)

* Direct access: **L4a** and **L5d** (per [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md))
* Primary use: document text extraction (DI), classification and structured extraction (OpenAI)
* These are internal Azure infrastructure tools, same access pattern as SQL/Redis/ASB
* Forbidden: L2, L3, L4b, L4c, L5e direct access

### L5d – Workers

* Call external business APIs only via **L4b** (Zoho, Nostradamus, BDW, Aggregator)
* May directly access internal Azure managed services: L5f, DI, Azure OpenAI (per ADR-0018)
* Write App DB results
* Emit audit events
* Must not expose public HTTP endpoints

### L5e – Scheduler

* Read schedules
* Enqueue jobs
* Emit audit events
* Must not perform compute or upstream access

---

## 7. Upstream Routing Policy (L6)

* L6 (Aggregator API) is accessed **exclusively** via **L4b**
* L6 connects to the external Aggregator Database using SQLAlchemy + pyodbc (read-only)
* L4b authenticates to L6 using dedicated HMAC (`X-L6-Token`) separate from standard S2S
* L4b enforces:

  * parameter allowlists and venue code scoping
  * date/range limits
  * retries and circuit breakers
  * Redis caching strategy (TTL 15m for aggregated data, 1h for venues)
* L6 enforces:

  * column whitelists (only allowed SQL columns)
  * parameterized queries (no SQL injection)
  * HMAC token validation (caller, timestamp, method+path+query in signature)

---

## 8. Explicit “Must Not” List

* L0/L2 must not call L4, L5, or L6 directly
* L3 must not query databases directly
* L4a must not call L6 directly
* L5d must not call L6 directly (always via L4b)
* L5d must not call external business APIs directly (always via L4b)
* Any service except L4c must not read from the Audit Sink DB (normal operation)
* Scheduler must not perform business writes or upstream access
* Any service except L4a and L5d must not connect directly to L5f (ADR-0018)

---

## 9. Notes on L0 / L1 Inclusion

L0 and L1 are included to explicitly define **edge entry constraints** and the **identity handshake flow**. While the SAD explains responsibilities, the routing policy specifies **which traffic may enter where** and **how authentication propagates into L3**.

