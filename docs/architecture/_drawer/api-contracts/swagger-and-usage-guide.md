# Swagger and Usage Guide

This guide combines API contract documentation with real usage paths.

## Purpose

Swagger/OpenAPI shows endpoint contracts.
Usage docs show where those contracts are called and which tables they affect.
Both are required for safe high-velocity development.

## Contract Layers

1. **L2 -> L3 contract** (frontend API clients, route shapes)
2. **L3 -> L4 contract** (gateway client methods and route proxying)
3. **L4 -> DB contract** (query source and table impact)

## Canonical Sources

- Route usage and cross-layer paths:
  - `docs/architecture/data-scope-schema/endpoint-usage-map.md`
- Table constraints and worker keys:
  - `docs/architecture/data-scope-schema/database-schema-reference.md`
- Route architecture:
  - `docs/architecture/core-boundary/api-structure.md`
- Boundary rules:
  - `docs/architecture/SAD.md`
  - `docs/architecture/core-boundary/module-network.md`

## Agent Build Checklist (Endpoint Work)

Before coding:

1. Identify existing L3 endpoint in `endpoint-usage-map.md`.
2. Verify layer boundary compliance (SAD/module network).
3. Verify table constraints and sync-key implications (if data changes).

After coding:

1. Update endpoint usage map with new or changed route.
2. Update schema reference if constraints/keys changed.
3. Update coverage status in `coverage-status.md`.

## Swagger Completion Strategy

Phase 1 (current):
- endpoint inventory by domain (workforce/jobs/um/kanban/auth)
- cross-layer mapping (L2->L3->L4)
- table touchpoint mapping

Phase 2:
- per-endpoint request/response examples
- auth requirements and permission keys
- idempotency/caching behavior

Phase 3:
- error code catalog
- async job lifecycle contracts
- compatibility and deprecation policy
