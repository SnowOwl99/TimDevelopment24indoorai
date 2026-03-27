# ADR-0023: Reminder and Statement Tracking (Reconciliation-Ready)

## Status

Accepted

## Context

The Invoice Router classifies incoming email attachments and forwards invoices to the correct entity mailbox. When it encounters **reminders** (payment reminders, aanmaningen) or **statements of account** (rekeningoverzichten), these are classified but not surfaced anywhere in the UI -- operators have no visibility into overdue payment follow-ups.

A future integration with **Exact Online** (the accounting system) will need structured reminder/statement data to reconcile against the purchase ledger. The schema and field model must be designed now so that this reconciliation layer can be added without retrofitting.

## Decision

### Three-layer field ownership model

Each reminder row has fields belonging to one of three ownership layers:

| Layer | Owner | Editable by pipeline? | Editable by user? | Examples |
|-------|-------|-----------------------|--------------------|----------|
| **Document** | Pipeline | Yes (always) | Yes (flagged as `HasUserEdits`) | `Creditor`, `TotalAmount`, `Currency`, `DueDate`, line items |
| **Operational** | User | No | Yes | `IntendedEntity`, `Status`, `Notes` |
| **Reconciliation** | Future system (Exact) | No | No (read-only in UI) | `AccountingMatchStatus`, `PaymentStatus`, `MatchedVendorCode` |

**Reprocessing rule:** The pipeline may only update document-layer fields on existing rows. User-owned and reconciliation-owned fields are never overwritten by the pipeline.

### Operational status vs accounting status

`Status` tracks the operator's workflow state: `open`, `acknowledged`, `disputed`, `closed`. This is separate from the accounting match/payment status (`AccountingMatchStatus`, `PaymentStatus`), which will be populated by the future Exact integration.

### Soft deletion

Reminders are soft-deleted (`IsDeleted`, `DeletedAt`, `DeletedBy`) rather than hard-deleted, as this is finance-adjacent data requiring audit trails. The unique constraint on `AttachmentId` is filtered to allow soft-deleted rows.

### Pipeline auto-population

When the Foundry agent classifies an attachment as `reminder` or `statement`, the worker auto-creates a reminder row via a simple SELECT-then-INSERT/UPDATE pattern (no MERGE). This avoids subtle join-condition bugs common with MERGE statements.

### Line item source tracking

`invoices.ReminderLineItems` has a `Source` column (`pipeline` / `manual`). When reprocessing, only `Source='pipeline'` line items are deleted and replaced. Manually added line items (`Source='manual'`) are always preserved.

### IntendedEntityId linkage

`IntendedEntityId` is a FK to `invoices.EntityRoutingConfig(EntityConfigId)`, resolved automatically by case-insensitive name lookup on create/update. This provides canonical entity linkage for future Exact supplier mapping. `ON DELETE SET NULL` preserves the display text `IntendedEntity` if the config entry is deleted.

### Document-layer editing semantics

Users may edit document-layer fields as manual corrections. When they do, `HasUserEdits` is set to `1` and `LastUserEditAt` is timestamped. This distinguishes AI-extracted truth from corrected values and allows future reporting on extraction quality.

### UpdatedAt behavior

`UpdatedAt` is updated on all modification paths (pipeline update, user edit, soft delete). A separate `LastUserEditAt` tracks user-only edits.

### Foundry agent instructions

The Foundry agent's system prompt must be updated manually alongside code deployment to include extraction instructions for `total_amount`, `currency`, `due_date`, and `invoice_lines`. The code-side prompt extension is a reinforcement, not the sole source of truth. A defensive parser (`_parse_reminder_fields`) ensures partial or malformed AI responses never crash the pipeline.

### Permissions

`invoices.write` is shared with routing decisions for now. A dedicated `invoices.reminders` permission is a follow-up when user roles diverge.

### Invoice number handling

`InvoiceNumber` is stored as raw extracted text. Normalized comparison (trimming, case-folding, prefix matching) is deferred to the Exact integration phase.

## Consequences

- Schema is Exact-ready without retrofit; reconciliation columns are nullable and unused until integration.
- `Creditor` is display text now; future mapping to Exact supplier identity goes through `MatchedVendorCode`.
- The `AttachmentId` unique constraint prevents duplicate reminders per attachment while allowing manual entries (NULL `AttachmentId`).
- No MERGE SQL -- the worker uses SELECT-then-INSERT/UPDATE to avoid subtle upsert bugs.
- Line items have their own `Source` column; reprocessing only replaces `Source='pipeline'` items.
- The Foundry agent system instructions must be updated manually alongside deployment (documented as a manual step).
- Permission granularity is deferred; `invoices.write` is shared for now.

## Files Changed

- `docs/setup/alter-invoices-schema-v8.sql` -- migration creating two new tables
- `L4_services/L4a_app_services/app/models/database/invoices.py` -- 2 new ORM models
- `L4_services/L4a_app_services/app/models/schemas/invoices.py` -- new Pydantic schemas
- `L4_services/L4a_app_services/app/services/invoices/invoice_service.py` -- 8 new service methods
- `L4_services/L4a_app_services/app/api/v1/invoices.py` -- 8 new endpoints
- `L3_gateway/src/routes/invoices.routes.ts` -- 8 new gateway routes
- `L3_gateway/src/clients/l4a-client.ts` -- 8 new client methods
- `L5_runtime/L5d_workers/worker/jobs/invoices/zoho_sync.py` -- prompt extension, parser, auto-populate
- `L2_frontend/src/lib/api/client.ts` -- TypeScript interfaces and API methods
- `L2_frontend/src/app/departments/finance/invoice-router/invoice-router-layout.tsx` -- new tab
- `L2_frontend/src/app/departments/finance/invoice-router/reminders/page.tsx` -- new page
