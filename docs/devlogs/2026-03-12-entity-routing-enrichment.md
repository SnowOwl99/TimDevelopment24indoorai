# Devlog: Entity Routing Enrichment

**Date:** 2026-03-12  
**Author:** AI-assisted development session  
**Scope:** Enrich invoice router entity matching with structured identifiers (VAT, CoC, address, aliases)

## What Was Built

Entity matching in the invoice router previously relied on the entity name and an optional `Patterns` column (JSON array of alternative name strings) passed to the AI classification agent. This caused false matches when company names were similar or when invoices only showed a VAT number or address.

This change adds three new columns to `invoices.EntityRoutingConfig` -- `VatNumber`, `CocNumber`, and `Address` -- and exposes the existing `Patterns` column as a user-facing "Aliases" field. All four identifiers are:

- Editable in the UI via the Edit Entity dialog.
- Normalized at the API layer (Pydantic validators: VAT uppercase + strip punctuation, CoC digits-only, address whitespace normalization, empty string to null).
- Fed into the AI classification prompt as structured entity cards with explicit matching priority instructions (VAT > CoC > address+alias > name alone; abstain if evidence is weak).

## Architecture Decisions

### ADR-0022: Entity Routing Enrichment

See [ADR-0022](../adrs/ADR-0022-entity-routing-enrichment.md) for the full decision record. Key points:

- Nullable columns are appropriate since not all entities will have all identifiers populated immediately.
- Input normalization is applied at the API boundary and again before prompt generation to handle legacy data.
- The existing `Patterns` column is reused for alias storage (acknowledged as legacy; cleanup deferred).
- Matching priority instructions are appended to the prompt so the LLM prefers VAT/CoC exact matches over name similarity.

## Trade-offs

1. **Aliases stored in legacy `Patterns` column**: Semantically these are aliases, not patterns. Accepted as short-term storage; planned for rename or normalization in a future cleanup.
2. **Prompt-only matching**: Identifiers are currently only used as LLM prompt context. Deterministic VAT/CoC pre-matching (bypassing the LLM when an exact identifier match exists) is deferred but is the natural next step for higher reliability and lower token cost.
3. **No indexes on new columns**: Not needed while values are only loaded into prompt context. Should be added if deterministic lookup is implemented.

## Files Changed (by layer)

| Layer | Files |
|-------|-------|
| SQL | `alter-invoices-schema-v7.sql` |
| L4a models | `models/database/invoices.py` (ORM), `models/schemas/invoices.py` (Pydantic + validators) |
| L4a service | `services/invoices/config_service.py` |
| L4a API | `api/v1/invoices.py` |
| L2 frontend | `lib/api/client.ts` (types + API), `departments/finance/invoice-router/config/page.tsx` (dialog) |
| L5d worker | `jobs/invoices/zoho_sync.py` (entity query + prompt builder) |
| Docs | ADR-0022, this devlog |

## Lessons Learned

1. **Stronger identifiers beat better prompts**: VAT and CoC numbers are near-unique identifiers. Even with improved prompts, deterministic pre-matching on these fields would give better precision than any LLM-based approach. This is the clear next step.

2. **Normalize early, normalize often**: VAT numbers alone can appear as `NL862012345B01`, `NL 8620.12.345 B01`, or `nl862012345b01` on different invoices. Normalizing at both the write path (API) and the read path (prompt builder) catches both new and legacy data.

3. **Harden JSON parsing for legacy columns**: The `Patterns` column could contain malformed data. Wrapping `JSON.parse` in try/catch with array verification prevents UI crashes on dirty data.
