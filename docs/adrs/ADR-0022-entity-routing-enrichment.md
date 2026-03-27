# ADR-0022: Entity Routing Enrichment with Structured Identifiers

## Status

Accepted

## Context

Entity matching in the invoice router currently relies on the entity name and an optional `Patterns` column (a JSON array of alternative name strings) passed to the AI classification agent. This works when company names are unambiguous, but causes false matches when:

- Multiple entities share similar names (e.g. several "24 Jump" entities in different cities).
- Invoices only show a VAT number or address, not the full legal entity name.
- Vendor naming on invoices is inconsistent or abbreviated.

Stronger identifiers -- VAT number, Chamber of Commerce (KvK) number, and registered address -- are commonly present on invoices and are far more reliable than name similarity alone.

## Decision

Enrich `invoices.EntityRoutingConfig` with three new nullable columns:

| Column | Type | Purpose |
|--------|------|---------|
| `VatNumber` | `NVARCHAR(50)` | EU VAT identification number (e.g. `NL862012345B01`) |
| `CocNumber` | `NVARCHAR(50)` | Chamber of Commerce / KvK number (e.g. `12345678`) |
| `Address` | `NVARCHAR(500)` | Registered street address (e.g. `Warmonderweg 1, 2361 AB Warmond`) |

### Input normalization

Identifiers are normalized at the API boundary (Pydantic validators on create/update) and again before prompt generation to handle legacy data:

- **VAT**: uppercase, strip spaces/dots/hyphens, empty string to `None`
- **CoC**: digits only, empty string to `None`
- **Address**: collapse whitespace, trim, empty string to `None`

### Prompt enrichment

The AI classification prompt is enriched with structured entity cards rather than flat name strings:

```
Known 24 Indoor entities:
  - 24 Jump Warmond B.V.
    VAT: NL862012345B01
    CoC: 12345678
    Address: Warmonderweg 1, 2361 AB Warmond
    Aliases: 24Jump, Jump Warmond
```

Explicit matching priority instructions are appended:

1. VAT number exact match is the strongest signal
2. CoC/KvK number exact match is the next strongest
3. Address + name/alias combination as secondary evidence
4. Do not guess on name similarity alone when identifiers conflict
5. If evidence is weak or contradictory, return null for `likely_entity`

### Aliases

The existing `Patterns` column is reused for alias storage. It continues to hold a JSON array of alternative names. The UI now exposes it as a comma-separated "Aliases" field. This is acknowledged as legacy storage; a future cleanup may rename the column or normalize it into a separate table.

### UI exposure

All four fields (aliases, VAT, CoC, address) are editable in the Edit Entity dialog on the invoice router configuration page.

## Consequences

- Entity matching accuracy improves significantly, especially for entities with similar names.
- Manual review queue volume should decrease as the agent can make higher-confidence matches.
- The `Patterns` column carries acknowledged technical debt (semantically "aliases" but named "patterns").
- Deterministic VAT/CoC pre-matching (bypassing the LLM entirely when an exact identifier match exists) is a natural next step but is deferred to a future iteration.
- No index changes are needed yet since these columns are only loaded into prompt context, not queried for lookup. If deterministic pre-matching is added later, indexes on `VatNumber` and `CocNumber` should be considered.
