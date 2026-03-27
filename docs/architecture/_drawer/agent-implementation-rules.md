# Agent Implementation Rules

Use these rules when agents generate or modify product code.

## Hard Routing Rules

1. L2 never calls L4 or databases directly.
2. L2 uses L3 routes only (`/api/*`, `/admin/*`, `/auth/*`).
3. L3 is the only public API surface.
4. L4a and L5d call upstream only via L4b.
5. L3 identity responsibilities stay in L3 (token/session/Graph profile handling).

## Data and Sync Rules

1. For every sync table, keep these aligned:
   - DB unique constraints
   - worker dedupe key
   - worker merge `ON` key
   - setup/migration SQL scripts
2. Never change a DB business key without updating worker logic and docs.
3. Prefer explicit skip reasons for bad records over silent drops.

## Endpoint Rules

1. New frontend feature must document:
   - L2 caller
   - L3 route
   - L4 endpoint
   - tables touched
2. Heavy analytics should be async job-backed when response can exceed normal request budget.
3. New admin actions must be permission-gated and auditable.

## Documentation Rules

Any PR that changes endpoint behavior, table constraints, or worker merge keys must update:

- `docs/architecture/data-scope-schema/endpoint-usage-map.md`
- `docs/architecture/data-scope-schema/database-schema-reference.md`
- `docs/architecture/_drawer/api-contracts/coverage-status.md`

## Safe Defaults for Non-Technical Builders

1. Build pages against existing L3 endpoints first.
2. Do not invent new DB access paths.
3. Reuse typed clients/contracts before adding new transport code.
4. Prefer additive changes; avoid schema changes unless explicitly approved.
