# API and Usage Coverage Status

Track documentation completeness across contracts, usage, and data impact.

## Coverage Dimensions

- **Endpoint Inventory:** endpoint exists in docs.
- **Cross-Layer Path:** L2 -> L3 -> L4 mapping captured.
- **Table Touchpoints:** primary tables documented.
- **Query Source:** handler/service/query function documented.
- **Rules/Constraints:** key business/uniqueness constraints documented.

## Current Status (2026-03-12)

| Domain | Endpoint Inventory | Cross-Layer Path | Table Touchpoints | Query Source | Rules/Constraints |
|---|---|---|---|---|---|
| Workforce | High | High | High | Medium-High | High |
| Job Control | High | High | High | Medium | Medium |
| UM/RBAC | High | High | High | Medium-High | High |
| Kanban | High | High | High | High | High |
| Facilities Matrix/Ticketing | High | High | High | High | High |
| Ops Facilities Ticketing | High | High | High | High | High |
| Auth/Profile | High | High | Medium | Medium | High |
| Session Mgmt | High | High | Medium | Medium | High |
| Aggregator Revenue | High | High | High | High | High |
| Data Pull | High | High | Medium | Medium | Medium |
| Bureau de Wit | High | High | High | High | High |
| Contract Register | High | High | High | High | High |
| Invoice Router | High | High | High | High | High |

## Gaps to Close Next

1. Add per-endpoint request/response examples (Swagger-style snippets) for UM/RBAC and Kanban.
2. Add permission key mapping per endpoint in usage map (route-level table form).
3. Add explicit async behavior docs (202/poll/result flow) for all long-running paths.
4. Normalize response envelope (`error_code`, `message`, `correlation_id`) across all domains.
5. Add source-file references for every row in L4 query source matrix.
6. Complete L2 caller documentation for Aggregator once revenue dashboard frontend is built.

## Newly Added Coverage (2026-02-27)

- Added Aggregator domain documentation:
  - `aggregator-api-contract.md` — full contract with request/response examples
  - Updated `gateway.yaml` — all L3 `/api/aggregator/*` routes (frontend-facing)
  - Updated `app-services.yaml` — L4a internal aggregator analytics endpoints
  - Updated `endpoint-usage-map.md` — aggregator cross-layer paths and table matrix
  - Updated `data-architecture.md` — Aggregator Database section
  - Created `dataverse-schema.md` — visual mermaid diagrams (layer architecture, data flow, ER diagram, sequence diagrams)
- L4b `data-access.yaml` already had aggregator endpoints documented from build phase
- Documentation audit and refresh:
  - `data-pull-api-contract.md` — new contract for budget/prognosis data upload
  - Updated `api-structure.md` — added `/api/aggregator`, `/api/data-pull`, `/api/admin/sessions`
  - Updated `module-network.md` — added L6 module and L4b→L6 dedicated HMAC connection
  - Updated `routing-matrix.md` — corrected L4b→L6 auth description, added route families
  - Updated `routing-policy.md` — added aggregator data flow (section 4.8), expanded L6 upstream policy
  - Updated `workforce-api-contract.md` — added actual-personnel-costs and budget-prognosis endpoints
  - Updated `um-rbac-api-contract.md` — added venue management and venue mapping endpoints
  - Updated `facilities-ticketing-api-contract.md` — added analytics endpoints

## Newly Added Coverage (2026-03-04)

- Added Contract Register domain documentation:
  - `contracts-api-contract.md` — full contract with 18 endpoints, table touchpoints, extraction flow
  - Updated `gateway.yaml` — all L3 `/api/contracts/*` routes (frontend-facing)
  - Updated `app-services.yaml` — L4a `/contracts` router endpoints
  - Updated `api-structure.md` — added `/api/contracts` domain
  - Updated `database-schema-reference.md` — contracts schema (6 tables, indexes, constraints)
  - Updated `endpoint-usage-map.md` — contract cross-layer paths and table matrix
  - Updated `versioning.md` — L2 v0.0.13, L3 v0.0.11, L4a v0.0.10, L5d v0.0.5
  - SQL setup scripts: `create-contracts-schema.sql`, `create-contract-deadline-alert-job.sql`

## Newly Added Coverage (2026-03-12)

- Added BDW franchise scoping documentation:
  - Updated `permission-mappings.md` — `bdw.franchise.read` permission, updated BDW route guards to `requireAnyPermission`
  - Updated `endpoint-usage-map.md` — BDW venue scope now describes L3 franchise-aware resolution, added `/mapped-location-ids` route
  - Updated `database-schema-reference.md` — `um.Venues.IsFranchise` column
- Added Reminder & Statement module documentation:
  - Updated `endpoint-usage-map.md` — 8 reminder CRUD routes, table-centric matrix rows, L4 query source matrix
  - Updated `database-schema-reference.md` — `invoices.Reminders` and `invoices.ReminderLineItems` tables with constraints and worker mapping
  - Updated `permission-mappings.md` — 8 reminder routes under `invoices.read`/`invoices.write`
- Added Entity Routing Enrichment documentation:
  - Updated `database-schema-reference.md` — `VatNumber`, `CocNumber`, `Address`, `Patterns` columns on `invoices.EntityRoutingConfig`
- Added Staff Insights batch endpoint documentation:
  - Updated `endpoint-usage-map.md` — 4 daily batch endpoints + cumulative balances (TvT)
- Added gotchas 18–22 to `.cursorrules`

## Newly Added Coverage (2026-03-04, Invoice Router)

- Added Invoice Router domain documentation:
  - Updated `api-structure.md` — added `/api/invoices` domain with notes
  - Updated `sitemap.md` — added invoice-router routes under Finance
  - Updated `endpoint-usage-map.md` — invoice router cross-layer paths, table-centric matrix, L4 query source matrix
  - Updated `database-schema-reference.md` — invoices schema (8 tables, indexes, constraints, worker mapping)
  - Updated `permission-mappings.md` — `invoices.read`, `invoices.write`, `invoices.config` permissions
  - Updated `routing-matrix.md` — added `/api/invoices/*` route family
  - SQL setup: `create-invoices-schema.sql`, `create-invoices-permissions.sql`, `create-invoices-job-definitions.sql`

## Newly Added Coverage (2026-02-27, BDW)

- Added Bureau de Wit domain documentation:
  - `bdw-api-contract.md` — full contract with 7 endpoints, request/response shapes, venue scope, permission
  - Updated `permission-mappings.md` — `bdw.read` permission, L3 routes, L2 UI features
  - Updated `api-structure.md` — added `/api/bdw` domain
  - Updated `endpoint-usage-map.md` — BDW cross-layer paths, table-centric matrix, L4 query source matrix
  - Updated `sitemap.md` — BDW dashboard routes (overview, sections, issues, venues, trends)
  - Updated `data-architecture.md` — BDW data flow section
  - Updated `dashboard-and-data-scope.md` — BDW venue scope rules
  - Updated `database-schema-reference.md` — BDW table schema and worker mapping

## Previously Added Coverage

- Added domain contract docs:
  - `workforce-api-contract.md`
  - `job-control-api-contract.md`
  - `um-rbac-api-contract.md`
  - `kanban-api-contract.md`
  - `facilities-ticketing-api-contract.md`
  - `auth-session-api-contract.md`
  - `error-code-catalog.md`
- Added governance lock:
  - `../governance-policy.md` (SAD authority, ADR-required SAD changes, full-codebase review trigger)
- Added table-centric usage matrix and L4 query source matrix in `endpoint-usage-map.md`.
- Added topic-first architecture map: `../../topic-map.md`.
- Added top-level doc grouping map: `../../loose-files-organization.md`.

## Updated Status Snapshot

| Domain | Endpoint Inventory | Cross-Layer Path | Table Touchpoints | Query Source | Rules/Constraints |
|---|---|---|---|---|---|
| Workforce | High | High | High | High | High |
| Job Control | High | High | High | High | High |
| UM/RBAC | High | High | High | Medium-High | High |
| Kanban | High | High | High | High | High |
| Facilities Matrix/Ticketing | High | High | High | High | High |
| Ops Facilities Ticketing | High | High | High | High | High |
| Auth/Profile | High | High | Medium | Medium | High |
| Session Mgmt | High | High | Medium | Medium | High |
| Aggregator Revenue | High | High | High | High | High |
| Data Pull | High | High | Medium | Medium | Medium |
| Bureau de Wit | High | High | High | High | High |
| Contract Register | High | High | High | High | High |
| Invoice Router | High | High | High | High | High |

## Definition of Done for "Fully Documented"

An endpoint is fully documented when all are present:

1. Route and method
2. L2 caller(s) if user-facing
3. L3 gateway route and permission
4. L4 handler/service function
5. query source/table impact
6. request/response example
7. error cases and retry semantics
8. relevant constraints/business keys
