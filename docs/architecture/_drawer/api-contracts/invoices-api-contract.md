# Invoice Router API Contract

## Overview

The Invoice Router API manages the lifecycle of invoices ingested from Zoho Desk: pipeline health monitoring, manual review queue, ticket history, and routing configuration (entity-to-email mapping, supplier pattern overrides).

**Base path:** `/api/invoices`  
**L3 route file:** `L3_gateway/src/routes/invoices.routes.ts`  
**L4a router:** `L4_services/L4a_app_services/app/api/v1/invoices.py`  
**Permissions:** `invoices.read`, `invoices.write`, `invoices.config`

---

## Endpoints

### GET /api/invoices/health

**Permission:** `invoices.read`

Returns pipeline health metrics.

**Response:**
```json
{
  "total_tickets": 42,
  "tickets_by_status": { "completed": 35, "processing": 5, "new": 2 },
  "total_attachments": 87,
  "attachments_by_status": { "resolved": 70, "classifying": 10, "new": 7 },
  "pending_review_count": 8,
  "latest_sync_at": "2026-03-04T14:30:00Z"
}
```

### GET /api/invoices/queue

**Permission:** `invoices.read`

Lists items in the manual review queue.

**Query params:**
| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `route_status` | string | — | Filter by status (`pending_review`, `auto_routed`, `manual_resolved`, `failed`) |
| `limit` | int | 50 | Page size (1–200) |
| `offset` | int | 0 | Offset |

**Response:**
```json
{
  "items": [
    {
      "decision_id": "uuid",
      "attachment_id": "uuid",
      "ticket_id": "uuid",
      "zoho_ticket_id": "123456789",
      "subject": "Invoice from Supplier X",
      "sender_email": "supplier@example.com",
      "original_file_name": "invoice_202603.pdf",
      "document_type": "invoice",
      "confidence": 0.72,
      "supplier_name": "Supplier X",
      "likely_entity": "24 Indoor BV",
      "route_status": "pending_review",
      "reason_code": "low_confidence",
      "reason_detail": "Confidence below threshold",
      "destination_email": null,
      "matched_entity_name": null,
      "created_at": "2026-03-04T10:00:00Z"
    }
  ],
  "total": 8,
  "limit": 50,
  "offset": 0
}
```

### PATCH /api/invoices/queue/:decisionId

**Permission:** `invoices.write`

Resolves a queue item with a manual decision.

**Request body:**
```json
{
  "action_type": "approved|rerouted|skipped|retried",
  "override_entity_name": "24 Indoor NL BV",
  "override_email": "finance-nl@24indoor.nl",
  "notes": "Manually verified supplier"
}
```

**Response:**
```json
{
  "decision_id": "uuid",
  "status": "resolved"
}
```

### GET /api/invoices/history

**Permission:** `invoices.read`

Lists all processed Zoho Desk tickets.

**Query params:** `limit` (1–500, default 50), `offset` (default 0)

**Response:**
```json
{
  "items": [
    {
      "ticket_id": "uuid",
      "zoho_ticket_id": "123456789",
      "subject": "Factuur Supplier X",
      "sender_email": "supplier@example.com",
      "processing_status": "completed",
      "attachment_count": 2,
      "thread_count": 3,
      "created_at": "2026-03-03T08:15:00Z"
    }
  ],
  "total": 42,
  "limit": 50,
  "offset": 0
}
```

### GET /api/invoices/config/entities

**Permission:** `invoices.config`

Lists all entity routing configurations.

**Response:**
```json
[
  {
    "entity_config_id": "uuid",
    "entity_name": "24 Indoor BV",
    "destination_email": "finance@24indoor.nl",
    "country": "NL",
    "is_active": true,
    "created_at": "2026-02-01T00:00:00Z",
    "updated_at": "2026-02-01T00:00:00Z"
  }
]
```

### POST /api/invoices/config/entities

**Permission:** `invoices.config`

Creates an entity routing config.

**Request body:**
```json
{
  "entity_name": "24 Indoor BV",
  "destination_email": "finance@24indoor.nl",
  "country": "NL"
}
```

### PATCH /api/invoices/config/entities/:entityConfigId

**Permission:** `invoices.config`

Updates an entity routing config (partial).

### DELETE /api/invoices/config/entities/:entityConfigId

**Permission:** `invoices.config`

Deletes an entity routing config.

### GET /api/invoices/config/patterns

**Permission:** `invoices.config`

Lists all supplier pattern configurations.

**Response:**
```json
[
  {
    "pattern_id": "uuid",
    "supplier_pattern": "Schoonmaak",
    "match_type": "contains",
    "override_entity_name": "24 Indoor Services BV",
    "is_active": true,
    "created_at": "2026-02-15T00:00:00Z",
    "updated_at": "2026-02-15T00:00:00Z"
  }
]
```

### POST /api/invoices/config/patterns

**Permission:** `invoices.config`

Creates a supplier pattern config.

**Request body:**
```json
{
  "supplier_pattern": "Schoonmaak",
  "match_type": "contains",
  "override_entity_name": "24 Indoor Services BV"
}
```

### PATCH /api/invoices/config/patterns/:patternId

**Permission:** `invoices.config`

Updates a supplier pattern config (partial).

### DELETE /api/invoices/config/patterns/:patternId

**Permission:** `invoices.config`

Deletes a supplier pattern config.

---

## Data Flow

```
Zoho Desk → L4b (zoho_desk.py) → L5d Worker (zoho_sync.py)
  → Azure Blob Storage (attachment storage)
  → Azure Document Intelligence (text extraction)
  → Azure OpenAI (classification)
  → App DB (invoices.* tables)
  → L4a (invoices.py) → L3 (invoices.routes.ts) → L2 (Invoice Router dashboard)
```

## Table Touchpoints

| Table | Read endpoints | Write endpoints |
|-------|---------------|----------------|
| `invoices.Tickets` | health, history | L5d worker |
| `invoices.ThreadMessages` | history (count) | L5d worker |
| `invoices.Attachments` | health, queue, history | L5d worker |
| `invoices.Analyses` | queue (join) | L5d worker |
| `invoices.RoutingDecisions` | health, queue | L5d worker, PATCH queue |
| `invoices.EntityRoutingConfig` | config/entities, L5d resolve | config/entities CRUD |
| `invoices.SupplierPatternConfig` | config/patterns, L5d resolve | config/patterns CRUD |
| `invoices.ManualReviewActions` | (audit) | PATCH queue |

## Worker Pipeline

Job: `invoices.router.zoho-sync`

Stages: FETCH → DISCOVER+DEDUP → INGEST → REGISTER → EXTRACT (DI) → CLASSIFY (LLM) → RESOLVE → SUMMARIZE

See `L5_runtime/L5d_workers/worker/jobs/invoices/zoho_sync.py` for implementation.
