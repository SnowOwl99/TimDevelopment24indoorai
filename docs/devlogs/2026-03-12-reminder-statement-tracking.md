# 2026-03-12: Reminder and Statement Tracking

**Date:** 2026-03-12 (initial module), 2026-03-12 (UI overhaul)  
**Author:** AI-assisted development session  
**Scope:** Full-stack reminder/statement module + AG Grid and drawer UI overhaul

## What was built

Added a full reconciliation-ready **Reminders & Statements** feature to the Invoice Router. This surfaces payment reminders and statements of account that were previously classified but hidden, and provides the foundation for future Exact Online ledger matching.

### Components delivered

1. **Database** (`alter-invoices-schema-v8.sql`): Two new tables -- `invoices.Reminders` (three-layer schema with 30+ columns) and `invoices.ReminderLineItems` (with source tracking).

2. **Backend ORM + API**: `InvoiceReminder` and `InvoiceReminderLineItem` SQLAlchemy models, 6 new Pydantic schemas, 8 new service methods, 8 new REST endpoints under `/invoices/reminders`.

3. **L3 Gateway**: 8 new routes with permission gating (`invoices.read` / `invoices.write`), 8 new L4a client methods.

4. **Worker pipeline**: Extended AI classification prompt with reminder/statement extraction instructions. Added `_parse_reminder_fields` defensive parser (never raises -- best-effort extraction). Added `_upsert_reminder()` auto-population using SELECT-then-INSERT/UPDATE pattern. Extended `_DOC_TYPE_MAP` with `statement_of_account` and `rekeningoverzicht` mappings.

5. **Frontend**: New "Reminders" tab in Invoice Router layout. Full reminders page with summary cards (Open, Disputed, Total Outstanding), filter bar, paginated table with expandable rows, inline line item management, add/edit dialog with line items sub-form, and soft-delete with confirmation.

## Design rationale

### Three-layer field ownership

Fields are partitioned into document (pipeline), operational (user), and reconciliation (future Exact) layers. This prevents the pipeline from overwriting user corrections or future accounting data, while still allowing reprocessing to update extracted fields.

### No MERGE

The worker uses a simple SELECT-then-INSERT/UPDATE pattern instead of MERGE. MERGE statements on MSSQL have subtle bugs around concurrent execution and join conditions that are hard to debug. The two-query approach in a single transaction is safer and easier to maintain.

### Source-aware line items

Line items have a `Source` column (`pipeline`/`manual`). Reprocessing only replaces pipeline-sourced lines, preserving any manually added items. This prevents user work from being destroyed on re-extraction.

### Soft deletion

Finance-adjacent data needs audit trails. Reminders use soft delete (`IsDeleted`, `DeletedAt`, `DeletedBy`) rather than hard delete. The unique index on `AttachmentId` is filtered to only apply to non-deleted rows.

### IntendedEntityId

An FK to `EntityRoutingConfig` is auto-resolved from entity name, providing canonical linkage for future Exact supplier matching. `ON DELETE SET NULL` ensures display text survives entity config cleanup.

## Trade-offs

- **Raw vs normalized invoice numbers**: Stored as-is from extraction. Normalized comparison deferred to Exact integration to avoid premature optimization.
- **Nullable reconciliation columns**: Add schema overhead but avoid a future migration.
- **Shared `invoices.write` permission**: Simpler now but may need splitting when roles diverge.
- **Defensive parser overhead**: Extra validation on every extraction, but prevents any single malformed AI response from crashing the pipeline.

## Manual step required

The Foundry agent's system instructions in Azure AI Foundry must be updated to include the new extraction fields (`total_amount`, `currency`, `due_date`, `invoice_lines`). The code-side prompt is a reinforcement only.

## Files changed

| Layer | File | Change |
|-------|------|--------|
| DB | `docs/setup/alter-invoices-schema-v8.sql` | New migration |
| L4 ORM | `L4_services/.../models/database/invoices.py` | 2 new models |
| L4 Schema | `L4_services/.../models/schemas/invoices.py` | 6 new schemas |
| L4 Service | `L4_services/.../services/invoices/invoice_service.py` | 8 new methods |
| L4 API | `L4_services/.../api/v1/invoices.py` | 8 new endpoints |
| L3 Routes | `L3_gateway/src/routes/invoices.routes.ts` | 8 new routes |
| L3 Client | `L3_gateway/src/clients/l4a-client.ts` | 8 new methods |
| L5 Worker | `L5_runtime/.../invoices/zoho_sync.py` | Prompt + parser + auto-populate |
| L2 API | `L2_frontend/src/lib/api/client.ts` | Interfaces + methods |
| L2 Layout | `L2_frontend/.../invoice-router-layout.tsx` | New tab |
| L2 Page | `L2_frontend/.../reminders/page.tsx` | New page |
| Docs | `docs/adrs/ADR-0023-reminder-statement-tracking.md` | ADR |

## UI Overhaul (2026-03-12)

The initial frontend used a basic paginated table with a bottom fold-out for details. This was replaced with a production-grade UI matching the Invoice Explorer pattern:

### AG Grid Table

Replaced the paginated HTML table with `AgGridReact`. Benefits:
- Column-level filtering and sorting out of the box.
- Consistent UX with the Invoice Explorer/History page.
- Cell renderers for status badges, currency formatting, and date display.

### Right-Side Drawer

Replaced the bottom fold-out with a right-hand slide-in drawer (same pattern as Invoice Explorer). The drawer shows:
- **Ticket metadata**: Zoho ticket ID, subject line, creation date ("Date Received" = email/ticket creation time, not processing time).
- **Attachments**: actual attachment filenames from the linked `invoices.Attachments` records.
- **Line items**: full line item table with descriptions, amounts, and source indicators.

### Global Summary Cards

The summary cards (Open, Disputed, Total Outstanding) previously only counted items on the currently displayed page. Fixed to compute stats across **all** reminders matching the active filters, independent of pagination. The backend now returns a `summary` object alongside the paginated `items`.

### Currency Formatting

Changed currency display from `$` to `€` (Euro) to match the business context.

### Backend Changes for UI

| Change | Detail |
|--------|--------|
| `ReminderItem` schema | Added `zoho_ticket_id`, `ticket_subject`, `ticket_created_time`, `attachment_file_name` |
| `RemindersResponse` schema | Added `summary` field with `RemindersSummary` (open/disputed/total counts and amounts) |
| `get_reminders` service | Joins `invoices.Tickets` and `invoices.Attachments` for metadata; computes global summary before pagination |
| `received_date` fallback | Uses `ticket_created_time` (email receipt date) instead of processing timestamp |

### Files Changed

| Layer | File | Change |
|-------|------|--------|
| L4 Schema | `models/schemas/invoices.py` | `RemindersSummary`, ticket/attachment fields on `ReminderItem` |
| L4 Service | `services/invoices/invoice_service.py` | Ticket/Attachment join, global summary computation |
| L4 API | `api/v1/invoices.py` | Returns `summary` in response |
| L2 Page | `reminders/page.tsx` | Rewritten: AG Grid, drawer, global stats, Euro formatting |
| L2 API | `lib/api/client.ts` | Updated `ReminderItem` and `RemindersResponse` interfaces |
