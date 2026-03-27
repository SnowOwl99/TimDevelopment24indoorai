# Data Architecture

## Overview

This document summarizes where operational data lives, which services own write/read paths, and how domain data moves across layers.

## Core Data Stores

### Application Database (AppDB / L5a)

Primary SQL database for application state and operational workflows.

Main schemas in current use:

- `um.*` - identity, RBAC, venues, and venue-manager relationships
- `workforce.*` - normalized workforce domain data used by reporting/analytics
- `jobs.*` - job-control metadata (definitions, schedules, runs, run events)
- `kanban.*` - board/stream/task planning and execution model
- `facilities.*` - facilities matrix, ticketing process data, and Bureau de Wit inspection audit data

Write owners:

- `L4a` (application APIs)
- `L5d` workers (background processing outputs)

Read owners:

- `L4a` (business APIs)
- `L5e` scheduler (read-only schedules)

### Audit Database (Audit Sink)

Append-only audit store.

- Read path: `L4c` only
- Write path: `L3`, `L4a`, `L4b`, `L5d`, `L5e`

### Aggregator Database (External — Chief IT)

External SQL Server database owned and managed by Chief IT. We have **read-only** access.

Schema: `analytics`

Tables:
- `analytics.DnaReportProductSalesDaily` — daily aggregated sales per venue/category (~1M+ rows)
- `analytics.DnaReportProductSalesHourly` — hourly granularity (~10M+ rows)
- `analytics.DnaReportProductDetailDaily` — product-level detail (~5M+ rows)

Access path:
- `L6 Aggregator API` (FastAPI + SQLAlchemy + pyodbc) connects directly to the Aggregator DB
- `L4b Data Access` calls L6 via dedicated HMAC auth (X-L6-Token), normalizes venue codes via `um.VenueMappings`, and caches in Redis
- `L4a App Services` computes analytics/KPIs from L4b responses

Read owners:
- `L6` (raw SQL queries)
- `L4b` (via L6, with caching)
- `L4a` (via L4b, for computed metrics)

Write owners:
- Chief IT (we have no write access)

See also:
- [Aggregator table reference](../data/aggregator-tables.md)
- [ADR-0017](../../adrs/ADR-0017-aggregator-api-custom-sql-replacement.md)

## Cache and Queue

### Redis (L5b)

- Primary usage: response caching and temporary state
- Direct access allowed only for `L4a`, `L4b`, and `L5d`

### Azure Service Bus (L5c)

- Used for async orchestration (`L4a`/`L5e` enqueue, `L5d` consume)

### Blob Storage (L5f)

- Private Azure Blob container for facilities media (images/documents/videos)
- Direct access allowed only for `L4a`
- SQL stores blob metadata and linkage (for example `facilities.MediaAssets`, ticket/info-request attachment metadata tables)
- Content is delivered through internal proxy streaming (`L5f -> L4a -> L3 -> L2`) with scoped access
- Current facilities container key: `L5F_BLOB_CONTAINER_FACILITIES` (default `facilities-ticket-images`)

## Domain Data Flows

### Aggregator Revenue

1. `L6` executes optimized SQL queries against the external Aggregator DB.
2. `L4b` calls L6 with dedicated HMAC auth, normalizes venue codes using `um.VenueMappings`, and caches results in Redis (L5b).
3. `L4a` computes KPIs, trends, and cross-domain metrics from L4b data.
4. `L3` resolves venue scope from user session and routes to L4b (direct data) or L4a (computed metrics).

### Workforce and Reporting

1. `L4b` normalizes upstream (`L6`) data into canonical structures.
2. `L5d` workers materialize and sync to `workforce.*`.
3. `L4a` and `L3` serve scoped reporting reads to `L2`.

### Facilities Matrix and Ticketing

Facilities process is shared in data model (`facilities.*`) but split at API/permission layer:

- Facilities department path: `/api/facilities/*`
- Ops department path: `/api/ops/facilities-ticketing/*`

Data model highlights:

- `facilities.MatrixRules` - decision matrix
- `facilities.VenueResponderAssignments` - creation-time default assignment map
- `facilities.Tickets` - operational ticket records
- `facilities.TicketEvents` - timeline and approval/rejection events
- `facilities.TicketMaterialOrders` - materials-ordered evidence records (order details, dates, evidence fields)
- `facilities.TicketInfoRequests` - request/answer workflow items
- `facilities.TicketInfoRequestAttachments` - attachment metadata with blob paths (binary stored in L5f)
- `facilities.MediaAssets` - canonical uploaded media metadata
- `facilities.UploadSessions` / `facilities.UploadParts` - chunked upload session lifecycle
- `facilities.MediaDerivatives` - derived media artifacts (thumbnail/transcode/probe outputs)

Attachment/media storage model:

- L2 starts chunked upload sessions via L3; L4a writes chunks and final blobs to L5f.
- L2 uploads file chunks sequentially and tracks per-file progress in UI state for ticket create,
  info-request create, and info-request answer flows.
- L2 retries failed chunk uploads with bounded retries/backoff before failing the operation.
- Business payloads (`tickets`, `info-requests`, `answer`) link uploaded media using `media_asset_ids`.
- L5d workers process heavy media tasks asynchronously (scan/probe/thumbnail/transcode family).
- Media bytes are streamed through L4a/L3; frontend does not receive storage credentials or direct blob links.
- Material-order evidence currently remains in `facilities.TicketMaterialOrders` evidence fields through existing ticket update flow.

### Bureau de Wit (Inspection Audits)

1. `L5d` workers sync Bureau de Wit audit data from external BDW API into `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, and `facilities.BureauDeWitAuditQuestionAssessments` via `usp_BureauDeWit_MergeAuditEtl`.
2. `L4b` queries the curated BDW tables with read-only SQL (latest-version-per-audit via `ROW_NUMBER()`, `Definitive = 1`, `Deleted = 0/NULL`, `IsLeaf = 1`).
3. `L4a` resolves venue scope (internal venue IDs → BDW LocationIds via `um.VenueMappings` where `source_system = 'bureau-de-wit'`) and proxies to L4b.
4. `L3` enforces `bdw.read` permission and routes to L4a.

## Scope and Security Coupling

Data scope enforcement combines:

- RBAC permission checks in `L3`
- venue-scoped filtering (from manager/access relations)
- route-family separation for Facilities vs Ops workflows

See:

- `dashboard-and-data-scope.md`
- `permission-mappings.md`
- `endpoint-usage-map.md`

