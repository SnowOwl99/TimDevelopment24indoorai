# Architecture Governance Policy

## Authority Hierarchy

1. **SAD (`docs/architecture/SAD.md`) is the primary authority.**
2. ADRs define explicit, versioned deviations or refinements.
3. Implementation docs (`routing-*`, usage maps, schema references) must conform to SAD + accepted ADRs.

## Change Control

### SAD changes

- SAD is **not** edited as part of normal implementation.
- SAD can only be changed when a **new accepted ADR** requires it.

### If SAD must change

Before merging a SAD change:

1. Create and accept a new ADR.
2. Run a **full codebase architecture compliance review** across L2/L3/L4/L5.
3. Update:
   - routing and module-network docs,
   - schema/worker key alignment docs,
   - endpoint usage and coverage docs.

## Mandatory Review Triggers

A full architecture review is mandatory when any of the following changes:

1. layer boundaries (L2/L3/L4/L5 communication),
2. authentication or authorization responsibilities,
3. database business keys / unique constraints used by sync logic,
4. async orchestration model (jobs, queues, worker flow),
5. upstream access strategy (L4b responsibilities).

## Documentation Gate (PR Readiness)

PRs touching architecture-sensitive code are not complete until:

- `data-scope-schema/database-schema-reference.md` updated (if constraints/keys changed),
- `data-scope-schema/endpoint-usage-map.md` updated (if route usage changed),
- `_drawer/api-contracts/coverage-status.md` updated,
- SAD/ADR impact checked and noted.
