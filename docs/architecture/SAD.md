# System Architecture Design (SAD)

## 1. Purpose

This document describes the system architecture for the **24Indoor.AI** platform. It explains the architectural structure, responsibilities of each layer and module, technology choices, deployment model, and core design principles. The goal is to provide a clear, shared reference for implementation, operations, and future evolution.

---

## 2. Architectural Principles

The architecture is guided by the following principles:

1. **Clear Separation of Concerns** – UI, security, business logic, data access, and background processing are isolated.
2. **Least Privilege & Security by Design** – Each module can access only what it strictly needs.
3. **Single Choke Point** – All user-facing traffic flows through a central Gateway (L3) that can act as a kill switch.
4. **Asynchronous by Default for Heavy Work** – Long-running or heavy computations never block request paths.
5. **Cloud-Managed Where Sensible** – Databases, queues, edge, and secrets are managed services.
6. **Infrastructure as Code** – All infrastructure is defined declaratively using Terraform.
7. **Observable & Auditable** – All critical actions emit audit events into an append-only audit sink.

---

## 3. High-Level Architecture Overview

The platform is organized into distinct layers:

* **L2 – Frontend**: Next.js application providing the user interface
* **L3 – Gateway / BFF**: API Gateway handling authentication, authorization, routing, and kill switches
* **L4 – Services**: Internal backend services

  * **L4a App Services** – Business logic and orchestration
  * **L4b Data Access Service** – Controlled access to upstream data sources
  * **L4c Audit Viewer Service** – Read-only access to audit data
* **L5 – Runtime**: Asynchronous processing layer, also referred to as Storage & Compute

  * **L5d Workers** – Background job execution
  * **L5e Scheduler** – Scheduled job triggering
  * **L5f Blob Storage** – Private binary object storage for facilities ticket attachments
* **L6 – Upstream**: Chief IT API and Aggregator Database (external)
* **Audit Sink**: Separate append-only audit database

---

## 4. Layer Responsibilities

### 4.1 L2 – Frontend (Next.js)

**Responsibilities**:

* Render dashboards, tools, and visualizations
* Render departmental operational consoles (including Facilities and Ops ticketing flows)
* Trigger data fetches and background jobs via the Gateway
* Handle client-side routing and state

**Characteristics**:

* CSR-first for dashboards and heavy data pages
* SSR used selectively for shell, routing, and auth gating
* No direct access to databases or internal services

**Data loading and authorization ownership** (see [ADR-0024](../adrs/ADR-0024-frontend-loaders-queries-and-backend-authoritative-security.md)):

* **Load functions** (route loaders, auth checks, guards) answer: *“Is the user allowed to be here, and is the route valid?”*  
  Use for: auth, roles/permissions checks, route guards, entity-existence checks, redirects, deny access. Keep these minimal and fast so the route can resolve quickly and the page shell can render.

* **Queries** (e.g. React Query) answer: *“What data should this page show?”*  
  Use for: slow page data, table data, summary cards, dropdown options, filters, detail panels—anything that benefits from caching, refetch, or independent loading/retry. Use deliberate query keys (filters, pagination, selectors) so caches do not stomp each other.

* **Backend (L3 Gateway, L4 services) is the authoritative enforcement.**  
  The gateway and app layers decide what data a user is allowed to receive (authorization, row/data-scope filtering, field visibility, session-aware behavior). Frontend permission and visibility checks are **optimistic UX enforcement** only; they must never be the only source of truth. A user must not be able to obtain data outside their scope by calling endpoints directly.

This separation yields: faster perceived navigation (shell first, data in parallel), better caching and invalidation for tables/dropdowns, and per-block loading/retries without blocking the whole route—while security remains enforced at the backend.

---

### 4.2 L3 – Gateway / BFF (TypeScript, Node.js)

**Responsibilities**:

* Validate Microsoft Entra identity (tokens/sessions)
* **Call Microsoft Graph API for user profile data** (department, jobTitle) - identity responsibility
* Enforce RBAC/ABAC and per-tool permissions
* Act as global and per-tool kill switch
* Validate, throttle, and route requests
* Validate and parse multipart upload payloads for supported public API routes before forwarding internally
* Serve as the only public API surface
* Emit security and access audit events

**Key Properties**:

* High-concurrency, I/O-bound
* Stateless
* Central security choke point
* **All identity operations centralized** (token validation, Graph API calls)

---

### 4.3 L4 – Internal Services (Python FastAPI)

#### L4a – App Services

**Responsibilities**:

* Core business logic
* App configuration and rules
* Departmental workflow APIs (including facilities matrix/ticketing and ops review flow)
* Binary attachment orchestration for facilities information-request flows (L4a-managed access to L5f)
* Job orchestration (enqueue, status, results)
* Read/write access to the App DB
* Emit business audit events

---

#### L4b – Data Access Service

**Responsibilities**:

* Sole interface to the Chief IT API
* Normalize upstream data into internal schemas
* Enforce allowlists, limits, retries, and circuit breakers
* Cache upstream responses
* Emit upstream access audit events

**Constraints**:

* No business logic
* No access to frontend

---

#### L4c – Audit Viewer Service

**Responsibilities**:

* Controlled, read-only access to audit data
* Strict role-based access (IT/Security only)
* Redaction of sensitive fields by default
* Search, filtering, and drill-down capabilities
* Emit meta-audit events (audit access itself is audited)

---

### 4.4 L5 – Runtime Layer

#### L5d – Workers

**Responsibilities**:

* Execute background jobs (KPIs, exports, reports)
* Perform heavy computations asynchronously
* Fetch upstream data via L4b only
* Write results to App DB
* Emit job-level audit events

**Technology**:

* Python for orchestration
* Optional C++ extensions for performance-critical workloads

---

#### L5e – Scheduler

**Responsibilities**:

* Trigger jobs based on time schedules
* Read schedules read-only from App DB
* Enqueue jobs into the queue
* Emit scheduling audit events

---

## 5. Data & Storage Architecture

### 5.1 App Database (L5a – Azure SQL)

Stores:

* Application state
* Job metadata and results
* KPI definitions and materialized outputs
* Scheduling configuration

Access:

* Read/Write by L4a and Workers
* Read-only by Scheduler

---

### 5.2 Audit Sink (Azure SQL – Separate DB)

**Characteristics**:

* Append-only
* Not used for application logic
* Write-only for most services

Access:

* Write: L3, L4a, L4b, L5d, L5e
* Read-only: L4c Audit Viewer
* Break-glass direct DB access for emergencies only

---

### 5.3 Cache (L5b – Redis / Azure Cache for Redis)

Used for:

* Upstream response caching
* Job progress markers
* Temporary computation caches
* Session store (when provided via L4a; L3 does not access L5b directly)

Access (only these services may connect to L5b; all others must go through one of them):

* **L4b Data Access** – Cache upstream responses (TTL); primary cache user
* **L4a App Services** – Result cache, temporary state, and session store (L3 calls L4a for session operations; L4a uses L5b)
* **L5d Workers** – Job progress markers

L3 Gateway, L4c Audit Viewer, and L2 Frontend do not have direct access to L5b. For persistent session store, L3 uses L4a; L4a uses L5b.

---

### 5.4 Queue (L5c – Azure Service Bus)

Used for:

* Decoupling request handling from heavy computation
* Durable job execution
* Dead-letter handling

---

### 5.5 Blob Storage (L5f - Azure Blob Storage)

Used for:

* Facilities ticketing media attachments (images/documents/videos)
* Storing binary payloads outside the App DB while persisting only blob paths in SQL

Container and configuration:

* Facilities attachment container is configured via **`L5F_BLOB_CONTAINER_FACILITIES`** (default: `facilities-ticket-images`)
* Storage account access uses **`L5F_BLOB_CONNECTION_STRING`**
* Read-link lifetime setting **`L5F_BLOB_SAS_TTL_MINUTES`** remains available for controlled internal use

Access model:

* **L4a and L5d** may connect directly to L5f (L5d access per [ADR-0018](../../adrs/ADR-0018-l5d-internal-azure-service-access.md) for invoice/contract blobs and job artifacts)
* L2 and L3 never receive storage credentials
* L4a writes blobs and stores blob paths/asset metadata in `facilities.*`; L5d writes job artifacts (e.g. invoice attachments, contract PDFs, DI output) and reads as needed for processing
* Public UI content retrieval flows via internal proxy streaming (`L5f -> L4a -> L3 -> L2`) with scoped access checks

Current implementation notes:

* Chunked upload sessions are used for large media ingestion and resumable uploads.
* Media assets are linked to ticket/info-request flows via `media_asset_ids`.
* Info-request and ticket issue media are persisted as blob objects in L5f with SQL metadata/path linkage.
* Material-order evidence is currently handled through existing ticket update fields and remains outside the L5f metadata table path.
* Public API upload ingress supports multipart compatibility and chunked upload session APIs; boundary enforcement remains at L3 and L4a.

Security requirements:

* Container access is private (no anonymous/public access)
* Blob storage remains private; no direct storage credentials are exposed to frontend clients
* Secrets for L5f connection are managed via Key Vault in production

---

## 6. Infrastructure & Deployment

### 6.1 Container Hosting

* All application components run as containers on **Azure Container Apps (ACA)**
* Each layer/module runs in its own container for isolation and stability

Containers:

* Frontend (if not static)
* L3 Gateway
* L4a App Services
* L4b Data Access
* L4c Audit Viewer
* Workers
* Scheduler

---

### 6.2 Managed Azure Services

* **Azure Front Door + WAF** – Edge routing and protection
* **Azure SQL Database** – App DB and Audit DB
* **Azure Service Bus** – Job queue
* **Azure Cache for Redis** – Caching
* **Azure Storage Account (Blob)** – L5f attachment storage (private containers)
* **Azure Key Vault** – Secret management
* **Azure Container Registry (ACR)** – Container images

---

## 7. Configuration & Secrets

* Local development uses `.env` files (gitignored)
* Production secrets are stored exclusively in Azure Key Vault
* Services retrieve secrets at runtime (preferably via managed identity)

---

## 8. CI/CD & Release Model

* CI validates pull requests (linting, tests)
* Merges to `main` build Docker images and push them to **Azure Container Registry (ACR)**
* CI/CD updates **Azure Container Apps (ACA)** to deploy new image revisions
* Staging deployments are automatic
* Production deployments require approval or release tagging
* Azure Container Apps revisions enable safe rollout and rollback
* Terraform manages infrastructure only; CI/CD manages application deployments

---

## 9. Security Model

* Microsoft Entra for authentication
* Centralized authorization and kill switch in L3
* No direct DB or upstream access from frontend
* No direct L5f blob access from frontend or gateway; only L4a and L5d (per ADR-0018) connect to L5f
* Strict network and access boundaries between layers
* Full audit coverage for security- and data-sensitive actions
* **Backend-authoritative security**: L3 and L4 enforce permissions, scope, and data filtering on every request. Frontend checks (loaders, permission-based UI) are for flow and UX only; they do not replace gateway/app enforcement. See ADR-0024 and Section 4.1 (Data loading and authorization ownership).

---

## 10. Summary

This architecture provides a secure, scalable, and maintainable foundation for the 24Indoor.AI platform. By combining strict layering, managed cloud services, and strong auditability, it enables rapid iteration while preserving safety, control, and long-term operability.
