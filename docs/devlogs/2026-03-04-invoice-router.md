# Devlog: Invoice Router

**Date:** 2026-03-04 (implementation), 2026-03-06 (fixes & hardening), 2026-03-09 (forwarding fix, auto-close)  
**Author:** AI-assisted development session  
**Scope:** Full-stack implementation of the Invoice Router system

## What Was Built

An end-to-end invoice ingestion, AI classification, and routing system that:
- Fetches open tickets from Zoho Desk (via L4b, per ADR-0018)
- Downloads and stores PDF attachments in Azure Blob Storage
- Extracts text with Azure Document Intelligence
- Classifies invoices (type, supplier, entity, confidence) via an Azure AI Foundry agent
- Resolves routing decisions based on configurable entity and supplier pattern rules
- Provides a manual review queue for low-confidence or unmatched items
- Exposes health monitoring, history, and configuration management via dashboards

## Architecture Decisions

### ADR-0018: L5d Direct Azure Service Access
Formalized that L5d workers may directly access internal Azure managed services (Blob Storage, Document Intelligence, Azure OpenAI) for job execution, while external business APIs (Zoho Desk) must go through L4b. This avoids unnecessary round-trips through L4b for internal services while maintaining the security boundary for external APIs.

### Azure AI Foundry Agent (not inline prompts)
Classification uses a dedicated **Invoice Intelligence** Foundry agent — a separate resource from the Contract Intelligence agent. The system prompt / instructions live in Foundry, not in code. The worker sends only the user message (document text, thread context, known entities). This follows the same pattern established by the contract extraction system. The full agent instructions are documented in `docs/architecture/feature-specific/invoice-router-rollout.md`.

### Multi-Stage Pipeline
The worker implements a 9-stage pipeline rather than a monolithic job. Each stage is independently trackable, and the pipeline is designed for future extension (e.g., enabling the FORWARD stage to actually send emails).

### Separate Config Tables
Entity routing and supplier pattern overrides are stored in dedicated config tables rather than in-code constants. This allows operators to modify routing rules without code deployment. The `Patterns` column on `EntityRoutingConfig` stores a JSON array of alternative name patterns used to help the LLM match entities.

### Two-Layer Extraction
Azure Document Intelligence handles raw text/layout extraction, followed by the Foundry agent for structured classification. This separation of concerns allows upgrading either model independently.

## Trade-offs

1. **Forwarding implemented, gated**: The FORWARD stage sends each routable attachment as a separate Zoho Desk forward (via `sendReply` with `isForward: true`). Each forward includes a branded HTML summary card and the original attachment. Forwarding is gated by a `forward_enabled` flag in `invoices.SystemSettings`, controllable from the Configuration page in the finance dashboard. The env-var `INVOICE_ROUTER_FORWARD_ENABLED` serves as a fallback when no DB setting exists. As of 2026-03-09, the 422 error was resolved and forwarding is operational.

2. **Retry implemented for upload and extraction failures**: Failed attachments with `RetryEligible = 1` are automatically retried on subsequent pipeline runs. Upload failures (`upload_failed`) are retried in Stage 4, extraction failures (`di_extraction_failed`, `di_throttled`) in Stage 5. Permanently failed items (`RetryEligible = 0`) are excluded.

3. **No venue scoping**: Unlike workforce or facilities endpoints, invoice router endpoints don't filter by venue scope. This is by design — invoice routing is a centralized finance function, not a per-venue operation.

4. **Confidence threshold configurable via env var**: `INVOICE_ROUTER_CONFIDENCE_THRESHOLD` (default 0.6). A future iteration could make this per-entity or stored in a settings table.

## Post-Implementation Fixes (2026-03-06)

Several gaps were identified and fixed after the initial implementation:

| Issue | Fix |
|-------|-----|
| L3 gateway returned 403 for invoice endpoints | Added `/invoices` to the S2S token whitelist in `base-client.ts` |
| Finance department page had no Invoice Router card | Added tile to `departments/finance/page.tsx` |
| SQL schema missing columns vs plan spec | Created `alter-invoices-schema-v2.sql` migration for: `Patterns`, `DiExtractedText`, `ClassifierInputText`, `FailureReasonCode`, `RetryEligible`, `LastProcessedAtUtc`, `Classification`, `ForwardedTo`, ThreadMessages columns |
| Worker shared contract agent deployment | Separated to `INVOICE_ROUTER_OPENAI_*` env vars for dedicated Foundry agent |
| Worker had inline system prompt | Removed — instructions now live in Foundry agent configuration |
| Confidence threshold hardcoded | Made configurable via `INVOICE_ROUTER_CONFIDENCE_THRESHOLD` |
| LLM output not normalized | Added `_normalize_doc_type()` for Dutch/German variants (factuur, herinnering, etc.) |
| Entity knowledge not in LLM prompt | Entity names + patterns loaded from `EntityRoutingConfig` and passed in user message |
| Worker dependencies missing | Added `azure-storage-blob`, `azure-ai-documentintelligence`, `openai` to `pyproject.toml` |
| Worker config missing | Added DI, Blob, Foundry agent, and Invoice Router config fields to `worker/config.py` |

## Files Changed (by layer)

| Layer | Files |
|-------|-------|
| ADR/SAD | `ADR-0018`, `module-network.md`, `routing-policy.md`, `routing-matrix.md` |
| SQL | `create-invoices-schema.sql`, `create-invoices-permissions.sql`, `create-invoices-job-definitions.sql`, `alter-invoices-schema-v2.sql` |
| L4b | `zoho_desk.py` (client + router), `config.py`, `main.py` |
| L5d | `invoices/__init__.py`, `invoices/zoho_sync.py`, `main.py`, `config.py`, `pyproject.toml` |
| L4a | `models/database/invoices.py`, `models/schemas/invoices.py`, `services/invoices/invoice_service.py`, `services/invoices/config_service.py`, `api/v1/invoices.py`, `core/config.py`, `main.py` |
| L3 | `l4a-client.ts` (12 methods), `base-client.ts` (S2S whitelist), `invoices.routes.ts`, `routes/index.ts` |
| L2 | `client.ts` (types + API), `Sidebar.tsx`, `departments/finance/page.tsx`, 3 locale files, 5 new page/layout files |
| Docs | 7 architecture docs updated, 1 API contract, 1 devlog, 1 rollout plan |

## Forwarding Hardening & Auto-Close (2026-03-09)

### Forwarding Fix (422 → Success)

The Zoho Desk `sendReply` endpoint was returning `422 Unprocessable Entity`. Root cause analysis against the working mockup (`Mockup/zoho_desk_router/zoho_ticket_forwarder.py`) revealed three discrepancies in the L4b Zoho client:

| Issue | Fix |
|-------|-----|
| `isForward` sent as string `"true"` | Changed to boolean `True` |
| `fromEmailAddress` conditionally included | Made mandatory — always included |
| Missing `cc`, `bcc`, `isPrivate` fields | Added `cc: ""`, `bcc: ""`, `isPrivate: false` |

Also added response body logging on all Zoho API errors (`_get`, `_post`, `_put`, `_get_bytes`) for faster future debugging — previously only the HTTP status code was logged.

### NOT NULL Constraint Fix

`RetryEligible` column has `NOT NULL DEFAULT 1`. The success paths in `_stage_upload` and `_stage_extract` were setting `RetryEligible = NULL`, causing `IntegrityError`. Fixed to `RetryEligible = 0`.

### Pending Decision Promotion

Dry-run mode sets routing decisions to `RouteStatus = 'pending'` instead of `'ready_to_route'`. On subsequent live runs, these were never picked up because the resolve stage doesn't re-process already-resolved attachments. Added `_promote_pending_decisions()` to the forward stage: promotes `pending` decisions with a destination email to `ready_to_route` before loading forward candidates.

### Credit Note Routing

Credit notes (`credit_note`) are now routed using the same entity-matching logic as invoices. Previously, anything that wasn't classified as `invoice` was skipped with `not_invoice`. The resolve stage now checks `doc_type not in ("invoice", "credit_note")` for the skip condition.

### Scanner Email Skip

All tickets originating from `scanner@24indoor.com` are now skipped regardless of document type classification. These are internal scan-to-email documents that don't need forwarding. Marked with `reason_code = 'scanner_origin'`.

### Auto-Close (ADR-0021)

Implemented gated auto-close of Zoho Desk tickets after forwarding. See ADR-0021 for the full decision record. Key points:
- Gated by `INVOICE_ROUTER_AUTO_CLOSE_ENABLED` (DB setting or env var, default `false`)
- Runs in Stage 9 (ROLL UP) for tickets that just transitioned to `routed`
- Only closes if ALL routing decisions on the ticket are `routed` — any skipped, manual_review, pending, or failed decision prevents closure
- Tickets without attachments are not affected (inner join in rollup query excludes them)
- Uses new L4b endpoint `POST /zoho-desk/tickets/{id}/close` → Zoho `PUT /tickets/{id}` with `{"status": "Closed"}`

### Configuration Changes

| Setting | Location | Default |
|---------|----------|---------|
| `INVOICE_ROUTER_FROM_EMAIL` | `env/dev/workers.env` | `admin@monkeytown.eu` |
| `INVOICE_ROUTER_AUTO_CLOSE_ENABLED` | `env/dev/workers.env`, DB `invoices.SystemSettings` | `false` |

### Files Changed

| Layer | Files |
|-------|-------|
| L4b client | `clients/zoho_desk.py` — fixed `send_forward`, added `_put`, `close_ticket`, error body logging |
| L4b API | `api/zoho_desk.py` — `from_email` required, added `/tickets/{id}/close`, 422 forwarded |
| L5d worker | `jobs/invoices/zoho_sync.py` — promote pending, credit note routing, scanner skip, auto-close |
| L5d config | `worker/config.py` — deduplicated `from_email` field, added `auto_close_enabled` |
| Env | `env/dev/workers.env` — added `FROM_EMAIL`, `AUTO_CLOSE_ENABLED` |
| Docs | ADR-0021, devlog update |

## Lessons Learned

1. **Schema design first**: Designing the SQL schema before writing any code made the implementation smoother. The schema's constraints (unique ZohoTicketId, processing status enums) naturally guided the worker's deduplication logic.

2. **Run the DDL against the real database early**: Adding columns to the schema file without running them against the live DB caused runtime errors. The `alter-invoices-schema-v2.sql` migration was needed to fix the gap between code and DB state.

3. **S2S token whitelist is easy to miss**: The L3 base client has a hardcoded endpoint prefix whitelist for attaching the internal token. New API domains must be added to it — this is a common gotcha. Consider switching to an opt-out pattern.

4. **Foundry agents vs inline prompts**: Keeping LLM instructions in Azure AI Foundry (not in code) makes prompt iteration faster and separates concerns. The code just sends the user message with context — no system prompt management.

5. **Config-driven routing is essential**: Even in v1, having entity and supplier pattern config tables avoided the need for code changes when adding new entity routing rules. The LLM classifies, but the final routing decision is rule-based.

6. **Pipeline stage pattern**: Breaking the worker into named stages with a summary dict that accumulates counts made debugging and monitoring straightforward. Each stage's output feeds the next, and the final summary is persisted as the job result.
