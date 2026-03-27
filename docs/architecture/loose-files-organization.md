# Architecture Folder Organization

This page documents how architecture docs are grouped into folders for clearer navigation.

## Why this exists

- The architecture docs are now grouped by domain folders.
- Top-level remains focused on entry points (`README.md`, `INDEX.md`, `topic-map.md`, `SAD.md`).
- New docs should be placed in the appropriate domain folder from the start.

## `core-boundary/`

- `SAD.md`
- `core-boundary/module-network.md`
- `core-boundary/routing-policy.md`
- `core-boundary/routing-matrix.md`
- `core-boundary/api-structure.md`

## `security-identity-access/`

- `security-identity-access/rbac-flow.md`
- `security-identity-access/permission-mappings.md`
- `security-identity-access/identity-sync-flow.md`
- `security-identity-access/inter-service-auth.md`
- `security-identity-access/authentication-setup.md`
- `security-identity-access/automatic-role-assignment-flow.md`
- `security-identity-access/session-management-roadmap.md`

## `data-scope-schema/`

- `data-scope-schema/data-architecture.md`
- `data-scope-schema/database-schema-reference.md`
- `data-scope-schema/dashboard-and-data-scope.md`
- `data-scope-schema/endpoint-usage-map.md`

## `runtime-operations/`

- `runtime-operations/l5d-workers.md`
- `runtime-operations/l5e-scheduler.md`
- `runtime-operations/cicd-release-process.md`
- `runtime-operations/performance-optimization-status.md`

## `feature-specific/`

- `feature-specific/kanban-schema-and-data-flow.md`
- `feature-specific/recurrence-module-spec.md`
- `feature-specific/sitemap.md`

## `engineering-practice/`

- `engineering-practice/design-principles.md`
- `engineering-practice/coding-principles.md`
- `engineering-practice/frontend-ux-principles.md`
- `engineering-practice/frontend-reporting-page-template.md`

## Drawer-Managed Docs (already structured)

- `_drawer/README.md`
- `_drawer/file-drawer.md`
- `_drawer/governance-policy.md`
- `_drawer/agent-implementation-rules.md`
- `_drawer/api-contracts/*`

## Placement Rule Going Forward

- Keep only high-value entry docs at top-level (`README.md`, `INDEX.md`, `topic-map.md`, `SAD.md`).
- Put new endpoint/contract docs in `_drawer/api-contracts/`.
- Put governance/rules docs in `_drawer/`.
- Put new architecture-domain docs into one of the domain folders listed above.
- Update `INDEX.md`, `topic-map.md`, and this file whenever navigation changes.
