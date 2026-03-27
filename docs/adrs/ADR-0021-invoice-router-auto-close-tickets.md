# ADR-0021: Invoice Router Auto-Close Tickets

## Status

Accepted

## Context

The invoice router forwards individual attachments from Zoho Desk tickets to entity-specific email addresses. After all attachments are forwarded, the source ticket in Zoho Desk remains open. Finance staff would need to manually close these tickets, adding unnecessary operational overhead.

A single ticket can contain multiple attachments, each routed independently — potentially to different entities. Some attachments may be skipped (not an invoice), fail processing, or require manual review. This creates several edge cases for when it is safe to close the ticket.

## Decision

Auto-close a ticket in Zoho Desk **only when all routing decisions for that ticket are `routed`** (i.e., every attachment has been successfully forwarded).

### Rules

1. **Close condition**: Every `RoutingDecision` for the ticket has `RouteStatus = 'routed'`.
2. **Do not close** if any decision is `skipped`, `manual_review`, `pending`, or `failed`.
3. **Tickets without attachments** are excluded (inner join in the rollup query).
4. **Gated independently** from forwarding via `INVOICE_ROUTER_AUTO_CLOSE_ENABLED` (DB setting in `invoices.SystemSettings` or env var, default `false`).
5. **Skipped in dry_run** mode.
6. **Non-blocking**: A failed close attempt logs a warning but does not crash the pipeline.

### Where in the pipeline

Closing happens in **Stage 9 (ROLL UP)** immediately after a ticket's `ProcessingStatus` transitions to `routed`. This is the natural point where aggregate status is already being evaluated, and it avoids premature closure during individual attachment forwards.

### API

- L4b: `POST /zoho-desk/tickets/{ticket_id}/close` (internal S2S)
- Zoho: `PUT /api/v1/tickets/{ticket_id}` with `{"status": "Closed"}`

## Consequences

- Finance staff no longer need to manually close fully-processed tickets.
- Tickets with mixed outcomes (e.g., forwarded invoices + skipped reminders) remain open for manual attention.
- The feature can be enabled independently after verifying that forwarding works correctly.
- Future refinement: handling tickets without attachments, auto-closing all-skipped tickets, and handling other document types (reminders, statements) are deferred.
