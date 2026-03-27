# Module Network & Communication Model

## 1. Purpose

This document defines **which modules are allowed to communicate with each other**, **how they communicate**, and **why those connections exist**.
It is the authoritative reference for enforcing network boundaries, least-privilege access, and service isolation.

No module may communicate outside the relationships defined here.

---

## 2. High-Level Dependency Graph

```
L2_frontend
    ↓
L3_gateway
    ↓
    ├── L4a_app_services
    ├── L4b_data_access
    └── L4c_audit_viewer

L4a_app_services
    ↓
L4b_data_access

L4a_app_services
    ↓
L5f_blob_storage

L4b_data_access
    ↓
    ├── L6_aggregator_api  →  Aggregator DB (external)
    ├── Loket.nl API (external, OAuth 2.0)
    └── Microsoft Graph API (external, client credentials)

L5d_workers
    ↓
L4b_data_access
```

---

## 3. Allowed Module Connections

### L2 → L3 (Frontend → Gateway)

**Purpose**

* All user-initiated actions
* Data requests
* Tool execution
* Audit viewing (via gateway routing)

**Protocol**

* HTTPS (REST)

**Security**

* Entra-authenticated session or token
* No direct access to L4 or L5
* No direct access to databases or queues

---

### L3 → L4a (Gateway → App Services)

**Purpose**

* Business logic execution
* App configuration retrieval
* Job orchestration
* Permission-aware data access
* Identity sync (user upsert, role resolution)
* Facilities and Ops ticketing flows (`/api/facilities/*` and `/api/ops/facilities-ticketing/*`) to shared L4a facilities handlers

**Protocol**

* Internal HTTP/REST
* Identity context forwarded from L3
* Includes user profile data from Microsoft Graph API

**Security**

* Strict service-to-service authentication
* RBAC/ABAC enforced before request execution

---

### L3 → Microsoft Graph API (Gateway → External Identity Service)

**Purpose**

* Fetch user profile data (department, jobTitle)
* Part of L3's identity responsibilities per SAD

**Protocol**

* HTTPS (REST)
* OAuth 2.0 access token authentication

**Security**

* Access token validated by Graph API
* Scope: `User.Read` required
* Errors don't block authentication (best-effort sync)

**Note:** This is the only external API call L3 makes directly. All other external calls go through L4b.

---

### L3 → L4b (Gateway → Data Access)

**Purpose**

* Lightweight, read-only upstream data requests
* Data previews or validation
* Controlled exposure of upstream data

**Protocol**

* Internal HTTP/REST

**Security**

* Only non-business, read-only operations allowed
* Rate limits and allowlists enforced in L4b

---

### L3 → L4c (Gateway → Audit Viewer)

**Purpose**

* Audit log querying
* Security and compliance review

**Protocol**

* Internal HTTP/REST

**Security**

* Entra role-gated (IT/Security only)
* All access events are themselves audited

---

### L4a → L4b (App Services → Data Access)

**Purpose**

* Fetch upstream data required for business logic
* Normalize and validate upstream data before use

**Protocol**

* Internal HTTP/REST

**Security**

* No direct upstream API credentials in L4a
* All upstream access mediated by L4b

---

### L4b → Loket.nl API (Data Access → External HR/Payroll)

**Purpose**

* Concept employee CRUD, document management, contract generation (Qwoater), signature initiation, employee conversion
* OAuth 2.0 with refresh token rotation (managed by generic OAuthTokenManager)

**Protocol**

* HTTPS (REST)

**Security**

* OAuth 2.0 access token (stored in Azure Key Vault, cached in-memory)
* Distributed lock in `integrations.OAuthProviders` prevents concurrent refresh races
* All Loket API access is mediated by L4b; L4a and L5d never call Loket directly

---

### L4b → Microsoft Graph API (Data Access → Email Sending)

**Purpose**

* Send platform emails via `no-reply@24indoor.com` (or other configured sender)
* Client credentials flow (application permission `Mail.Send`)

**Protocol**

* HTTPS (REST)

**Security**

* Azure AD client credentials (tenant/client/secret in env vars)
* `Mail.Send` application permission with admin consent
* Sender address restricted by Entra ID app policy

---

### L4b → L6 (Data Access → Aggregator API)

**Purpose**

* Execute SQL queries against the external Aggregator Database
* Revenue, product, and venue data retrieval
* Only authorized access path to the Aggregator DB

**Protocol**

* Internal HTTP/REST

**Security**

* Dedicated HMAC authentication (separate from standard S2S)
* L4b sends `X-L6-Token` header with caller ID, timestamp, and HMAC-SHA256 signature
* HMAC message includes HTTP method, path, and canonical query string
* L6 validates token before executing any query
* Shared secret: `L6_API_SECRET` (distinct from `INTERNAL_S2S_SECRET`)

**Note:** L6 is the only module with direct access to the external Aggregator Database. No other module may connect to the Aggregator DB. See [ADR-0017](../../adrs/ADR-0017-aggregator-api-custom-sql-replacement.md).

---

### L5d → L4b (Workers → Data Access)

**Purpose**

* Fetch upstream data for background jobs (Zoho, Nostradamus, BDW, Aggregator, Loket)
* Send emails via L4b Graph email client

**Protocol**

* Internal HTTP/REST

**Security**

* Workers never access external business APIs directly (always via L4b)
* Workers inherit job-scoped identity/context

---

### L5d → L5f (Workers → Blob Storage)

**Purpose**

* Read/write binary artifacts during job execution (invoices, contracts, DI raw output)
* Container-scoped access (e.g. `invoices`, `contracts-processed`)

**Protocol**

* Azure Blob API (HTTPS)

**Security**

* Container-scoped credentials (least privilege)
* No broad account-level access
* See [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md)

---

### L5d → Azure Cognitive Services (Workers → DI, Azure OpenAI)

**Purpose**

* Document text extraction via Azure Document Intelligence
* Classification and structured extraction via Azure OpenAI

**Protocol**

* HTTPS (Azure SDK)

**Security**

* API key or managed identity scoped to specific resources/deployments
* Used only during job execution, not for user-facing interactive flows
* See [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md)

---

### L4a → L5f (App Services → Blob Storage)

**Purpose**

* Persist binary attachments for facilities ticket information requests
* Generate short-lived read-only SAS links for attachment viewing

**Protocol**

* Azure Blob API (HTTPS)

**Security**

* Only `L4a` holds L5f credentials
* Private blob containers (no anonymous access)
* L2 and L3 do not connect to L5f directly

---

## 4. Asynchronous Communication

### L4 / L5 → L5c (Azure Service Bus)

**Purpose**

* Decouple request handling from heavy computation
* Enable retries and dead-letter handling

**Pattern**

* L4a and L5e enqueue jobs to `jobs-default` queue
* L4a enqueues pre-rendered emails to `email-send` queue
* L5d workers consume from both queues (separate consumer threads)

**Queues**

* `jobs-default` — Standard async job processing (workforce sync, Exact sync, invoice router, HR signature polling, scheduled email evaluation)
* `email-send` — Dedicated email sending queue (pre-rendered emails dispatched to L4b Graph client)

**Security**

* No frontend access
* Queue access scoped by role and purpose

---

## 5. Access to L5b (Redis / Azure Cache for Redis)

Only **L4a**, **L4b**, and **L5d** may connect to L5b. All other apps must go through one of these to reach the cache (see [SAD §5.3](SAD.md) and [routing-matrix](routing-matrix.md)):

* **L4b** – Upstream response caching (primary).
* **L4a** – Result cache, temporary state, and session store (L3 obtains session storage via L4a; L4a uses L5b).
* **L5d** – Job progress markers.

L3 Gateway, L4c Audit Viewer, and L2 Frontend do not have direct access to L5b.

---

## 5.5 Access to L5f (Azure Blob Storage)

**L4a** and **L5d** may connect to L5f. See [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md).

Allowed:

* **L4a** — Upload blobs, persist blob paths, generate short-lived read URLs for ticket attachment and contract PDF rendering.
* **L5d** — Read/write blobs during job execution (e.g. invoice attachments, contract PDFs, raw DI JSON output). Access is container-scoped (least privilege).

Not allowed (direct):

* **L2**, **L3**, **L4b**, **L4c**, **L5e**

All user-facing attachment/document access remains L2 → L3 → L4a.

---

## 5.6 Access to Azure Cognitive / AI Services (Document Intelligence, Azure OpenAI)

**L4a** and **L5d** may connect directly to internal Azure cognitive services used as processing tools. See [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md).

Allowed:

* **L4a** — Synchronous or inline extraction/classification during API request handling (e.g. contract re-extract)
* **L5d** — Extraction, classification, and structured analysis during background job execution (e.g. Invoice Router pipeline, contract extraction worker)

Not allowed (direct):

* **L2**, **L3**, **L4b**, **L4c**, **L5e**

These services are internal Azure infrastructure, not external business APIs. They follow the same access pattern as L5a (SQL) and L5b (Redis).

---

## 6. Disallowed Communications (Explicitly Forbidden)

The following are **never allowed**:

* L2 → L4 or L5 (frontend bypass)
* L3 → databases directly
* L4a / L5d → external business APIs directly (must go through L4b)
* L3 / L4a / L4c / L5d / L5e → L6 Aggregator API (only L4b may connect)
* L3 / L4a / L4b / L4c / L5d / L5e → Aggregator DB directly (only L6 connects)
* L2/L3/L4b/L4c/L5e → L5f (only L4a and L5d may connect, per ADR-0018)
* Any service → audit DB except L4c (RO)
* Workers → frontend
* Scheduler → upstream APIs
* Any module → another unless listed in this document

These constraints enforce:

* clear trust boundaries
* blast-radius reduction
* auditable data access paths

---

## 7. Communication Patterns Summary

| Pattern                 | Usage                   |
| ----------------------- | ----------------------- |
| Synchronous (HTTP/REST) | L2 → L3 → L4            |
| Asynchronous (Queue)    | L4/L5 → Workers         |
| Read-only DB access     | Scheduler, Audit Viewer |
| Write-only audit        | L3, L4, L5              |

---

## 8. Shared Libraries

To ensure consistency and avoid duplication, shared logic lives in the `shared/` directory.

### TypeScript

`shared/libs/ts/`

* HTTP clients
* Auth context forwarding
* Logging and tracing utilities

Used by:

* L2 Frontend
* L3 Gateway

---

### Python

`shared/libs/py/`

* Auth context validation
* Retry and circuit-breaker utilities
* Logging
* Input validation

Used by:

* L4 services
* L5 workers and scheduler

---

## 8. Enforcement

* Network boundaries are enforced via:

  * Azure Container Apps environment
  * Private networking rules
  * Service identity permissions
* Violations of this model are considered **architecture defects**

---

## 10. Summary

This module network enforces:

* a single secure entry point
* strict separation of concerns
* safe upstream access
* controlled audit visibility
* scalable asynchronous processing

It is a core part of the platform’s **security, reliability, and maintainability guarantees**.

---