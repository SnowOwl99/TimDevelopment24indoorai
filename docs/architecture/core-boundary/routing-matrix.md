# Routing Matrix
## Legend

* **HTTPS (Public)** = internet-facing via Front Door / WAF
* **HTTP/HTTPS (Internal)** = private service-to-service within ACA/VNet
* **DB** = direct database connection using managed identity / credentials (prod via Key Vault)
* **ASB** = Azure Service Bus (queue/topic)
* **Redis** = Azure Cache for Redis

**Auth types**

* **Entra** = Microsoft Entra ID token / OAuth flow
* **Session** = L3-issued session cookie / internal session
* **S2S** = service-to-service auth (managed identity, mTLS, or signed internal token)
* **MI** = managed identity (recommended on Azure)

---

## A) Edge & Identity Routing (L0/L1/L2/L3)

| Source      | Target             | Protocol       | Auth                  | Purpose                        | Policy    |
| ----------- | ------------------ | -------------- | --------------------- | ------------------------------ | --------- |
| L0 Browser  | L1b Front Door/WAF | HTTPS (Public) | —                     | Perimeter protection + routing | ✅ Allowed |
| L0 Browser  | L2 Frontend        | HTTPS (Public) | —                     | Load UI shell / static assets  | ✅ Allowed |
| L0 Browser  | L3 Gateway         | HTTPS (Public) | Session/Token         | All API requests enter here    | ✅ Allowed |
| L2 Frontend | L1a Entra          | HTTPS (Public) | Entra OAuth           | MSAL login + token acquisition | ✅ Allowed |
| L2 Frontend | L3 Gateway         | HTTPS (Public) | Entra Token → Session | `/auth/exchange`, `/api/*`     | ✅ Allowed |
| L2 Frontend | L4* Services       | —              | —                     | Frontend bypass                | ❌ Denied  |
| L2 Frontend | L5* Stores/Queue   | —              | —                     | Direct data/queue access   

>Note: HTTPS via Auth will be done on actions, with RBAC being Tied to said actions (similar to Loket actions being linked to api rights)
---

## B) Gateway Routing (L3 → L4)

| Source     | Target           | Protocol              | Auth            | Purpose                              | Policy                                          |
| ---------- | ---------------- | --------------------- | --------------- | ------------------------------------ | ----------------------------------------------- |
| L3 Gateway | L4a App Services | HTTP/HTTPS (Internal) | S2S             | Business logic, app state, jobs      | ✅ Allowed                                       |
| L3 Gateway | L4b Data Access  | HTTP/HTTPS (Internal) | S2S             | Upstream reads, normalization, cache | ✅ Allowed                                       |
| L3 Gateway | L4c Audit Viewer | HTTP/HTTPS (Internal) | S2S + Role Gate | Audit querying (IT/Sec only)         | ✅ Allowed                                       |
| L3 Gateway | L5a App DB       | DB                    | —               | Direct DB access from gateway        | ❌ Denied                                        |
| L3 Gateway | L5b Redis        | Redis                 | —               | Direct cache access                   | ❌ Denied                                        |
| L3 Gateway | L6 Upstream      | HTTPS                 | —               | Direct upstream access               | ❌ Denied                                        |
| L3 Gateway | Audit Sink DB    | DB                    | —               | Direct audit DB read/write           | ❌ Denied                                        |

Additional product route families currently mounted through this path:

- `/api/facilities/*` (Facilities matrix + ticketing)
- `/api/ops/facilities-ticketing/*` (Ops-owned ticketing flow, separate permission namespace)
- `/api/aggregator/*` (Revenue and product data from Aggregator DB, venue-scoped)
- `/api/data-pull/*` (Budget/prognosis data upload and status)
- `/api/contracts/*` (Contract register: upload, extraction, parties, notes, audit)
- `/api/invoices/*` (Invoice router: health, queue review, venue config, routing decisions)

> Only L4a, L4b, and L5d may access L5b (SAD §5.3). L3 must not connect to Redis. For persistent session store, L3 calls L4a; L4a uses L5b. Until L4a exposes a session API, L3 uses in-memory session store only.

---

## C) App Services Routing (L4a)

| Source           | Target          | Protocol              | Auth | Purpose                                  | Policy                 |
| ---------------- | --------------- | --------------------- | ---- | ---------------------------------------- | ---------------------- |
| L4a App Services | L5a App DB      | DB                    | MI   | Read/write app state, KPIs, job metadata | ✅ Allowed              |
| L4a App Services | L5c Queue (ASB) | ASB                   | MI   | Enqueue background jobs                  | ✅ Allowed              |
| L4a App Services | L5b Redis       | Redis                 | MI   | Optional result cache / temp state       | ✅ Allowed (optional)   |
| L4a App Services | L4b Data Access | HTTP/HTTPS (Internal) | S2S  | Fetch upstream data when needed          | ✅ Allowed              |
| L4a App Services | L6 Upstream     | HTTPS                 | —    | Bypass L4b                               | ❌ Denied               |
| L4a App Services | Audit Sink DB   | DB/HTTP               | MI   | Write audit events (business actions)    | ✅ Allowed (write-only) |
| L4a App Services | L2 Frontend     | —                     | —    | Server initiates client calls            | ❌ Denied               |

---

## D) Data Access Routing (L4b)

| Source          | Target          | Protocol | Auth        | Purpose                             | Policy                               |
| --------------- | --------------- | -------- | ----------- | ----------------------------------- | ------------------------------------ |
| L4b Data Access | L6 Aggregator API | HTTPS (Internal) | Dedicated HMAC (`X-L6-Token`) | Aggregator DB query access via custom API (ADR-0017) | ✅ Allowed |
| L4b Data Access | L5b Redis       | Redis    | MI          | Cache upstream responses (TTL)      | ✅ Allowed                            |
| L4b Data Access | L5a App DB      | DB       | MI          | Optional read-only lookups/mappings | ✅ Allowed (RO only; prefer avoid)    |
| L4b Data Access | L5c Queue       | ASB      | —           | Data service enqueues jobs          | ❌ Denied (keep orchestration in L4a) |
| L4b Data Access | Audit Sink DB   | DB/HTTP  | MI          | Write upstream access audit events  | ✅ Allowed (write-only)               |
| L4b Data Access | L2 Frontend     | —        | —           | Direct exposure                     | ❌ Denied                             |

---

## E) Audit Viewer Routing (L4c)

| Source           | Target        | Protocol | Auth | Purpose                            | Policy                                |
| ---------------- | ------------- | -------- | ---- | ---------------------------------- | ------------------------------------- |
| L4c Audit Viewer | Audit Sink DB | DB       | MI   | Read audit events (RO) + redaction | ✅ Allowed (read-only)                 |
| L4c Audit Viewer | L5a App DB    | DB       | —    | Use app DB for audit viewing       | ❌ Denied (unless explicitly required) |
| L4c Audit Viewer | L5b Redis     | Redis    | —    | Caching audit queries              | ❌ Denied (default)                    |
| L4c Audit Viewer | Audit Sink DB | DB/HTTP  | MI   | Write meta-audit (“audit viewed”)  | ✅ Allowed (write-only append)         |
| L4c Audit Viewer | L6 Upstream   | HTTPS    | —    | Upstream access                    | ❌ Denied                              |

---

## F) Runtime Routing / Storage & Compute (L5)

### L5d Workers

| Source      | Target          | Protocol              | Auth | Purpose                    | Policy                 |
| ----------- | --------------- | --------------------- | ---- | -------------------------- | ---------------------- |
| L5d Workers | L5c Queue (ASB) | ASB                   | MI   | Consume jobs               | ✅ Allowed              |
| L5d Workers | L4b Data Access | HTTP/HTTPS (Internal) | S2S  | Fetch external upstream data (Zoho, Nostradamus, BDW) | ✅ Allowed |
| L5d Workers | L5a App DB      | DB                    | MI   | Write results + job status | ✅ Allowed              |
| L5d Workers | L5b Redis       | Redis                 | MI   | Optional progress cache    | ✅ Allowed (optional)   |
| L5d Workers | L5f Blob Storage | Azure Blob (HTTPS)   | MI/Key | Read/write job artifacts (invoices, contracts, DI output) | ✅ Allowed (ADR-0018) |
| L5d Workers | Azure DI        | HTTPS (Azure SDK)    | Key/MI | Document text extraction   | ✅ Allowed (ADR-0018)  |
| L5d Workers | Azure OpenAI    | HTTPS (Azure SDK)    | Key/MI | Classification / structured extraction | ✅ Allowed (ADR-0018) |
| L5d Workers | L6 Upstream     | HTTPS                 | —    | Direct upstream access     | ❌ Denied               |
| L5d Workers | External APIs   | HTTPS                 | —    | Direct external business API access | ❌ Denied        |
| L5d Workers | Audit Sink DB   | DB/HTTP               | MI   | Write job audit events     | ✅ Allowed (write-only) |
| L5d Workers | L2 Frontend     | —                     | —    | Workers call UI            | ❌ Denied               |

### L5e Scheduler

| Source        | Target           | Protocol              | Auth | Purpose                                | Policy                 |
| ------------- | ---------------- | --------------------- | ---- | -------------------------------------- | ---------------------- |
| L5e Scheduler | L5a App DB       | DB                    | MI   | Read schedules (RO)                    | ✅ Allowed (read-only)  |
| L5e Scheduler | L5c Queue (ASB)  | ASB                   | MI   | Enqueue scheduled jobs                 | ✅ Allowed              |
| L5e Scheduler | L6 Upstream      | HTTPS                 | —    | Direct upstream access                 | ❌ Denied               |
| L5e Scheduler | Audit Sink DB    | DB/HTTP               | MI   | Write scheduling audit events          | ✅ Allowed (write-only) |

---

## G) Datastores & External Systems (L5a/L5b/L5c/Audit/L6)

| Source     | Target          | Protocol | Auth        | Purpose                          | Policy                |
| ---------- | --------------- | -------- | ----------- | -------------------------------- | --------------------- |
| Any module | L5a App DB      | DB       | MI          | Only allowed modules (see above) | ✅/❌ As specified      |
| Any module | L5b Redis       | Redis    | MI          | Only allowed modules (see above) | ✅/❌ As specified      |
| Any module | L5c Service Bus | ASB      | MI          | Only allowed modules (see above) | ✅/❌ As specified      |
| Any module | Audit Sink DB   | DB       | MI          | Write-only except L4c RO         | ✅/❌ As specified      |
| Any module | L6 Aggregator API | HTTPS | Dedicated HMAC | Only L4b may call (ADR-0017) | ❌ Denied (except L4b) |

---

## H) Break-glass Access (Emergency Only)

| Actor       | Target        | Method               | Policy                     |
| ----------- | ------------- | -------------------- | -------------------------- |
| IT/Security | Audit Sink DB | Direct DB/SSH tunnel | ✅ Allowed (emergency only) |
| IT/Security | App DB        | Direct DB/SSH tunnel | ✅ Allowed (emergency only) |

Break-glass access must be logged and, where possible, recorded as an audit event.


