# Architecture Topic Map

Use this page when you know the topic but not the file location.  
It is intentionally top-level so navigation does not depend on opening `_drawer` first.

## 1) Start Here

- `SAD.md` - system layers, core responsibilities, governing boundaries.
- `INDEX.md` - broad index of all architecture docs.
- `README.md` - orientation and quick flow references.
- `loose-files-organization.md` - grouped map of top-level markdown files.

## 2) Security, Identity, Access

- `security-identity-access/rbac-flow.md`
- `security-identity-access/permission-mappings.md`
- `security-identity-access/identity-sync-flow.md`
- `security-identity-access/inter-service-auth.md`
- `security-identity-access/authentication-setup.md`
- `_drawer/api-contracts/um-rbac-api-contract.md`
- `_drawer/api-contracts/auth-session-api-contract.md`

## 3) API Contracts and Runtime Usage

- `data-scope-schema/endpoint-usage-map.md` (cross-layer usage + table touchpoints)
- `_drawer/api-contracts/workforce-api-contract.md`
- `_drawer/api-contracts/job-control-api-contract.md`
- `_drawer/api-contracts/kanban-api-contract.md`
- `_drawer/api-contracts/um-rbac-api-contract.md`
- `_drawer/api-contracts/auth-session-api-contract.md`
- `_drawer/api-contracts/aggregator-api-contract.md`
- `_drawer/api-contracts/data-pull-api-contract.md`
- `_drawer/api-contracts/contracts-api-contract.md`
- `_drawer/api-contracts/error-code-catalog.md`
- `_drawer/api-contracts/coverage-status.md`

## 4) Data, Schema, and Query Paths

- `data-scope-schema/data-architecture.md`
- `data-scope-schema/dataverse-schema.md` (visual mermaid diagrams: layers, data flows, ER relationships)
- `data-scope-schema/database-schema-reference.md`
- `data-scope-schema/dashboard-and-data-scope.md`
- `data-scope-schema/endpoint-usage-map.md` (L4 endpoint -> query source matrix)
- `data/aggregator-tables.md` (external Aggregator DB table reference)

## 5) Routing and Service Boundaries

- `core-boundary/module-network.md`
- `core-boundary/routing-policy.md`
- `core-boundary/routing-matrix.md`
- `core-boundary/api-structure.md`
- `feature-specific/sitemap.md`

## 6) Runtime and Operations

- `runtime-operations/l5d-workers.md`
- `runtime-operations/l5e-scheduler.md`
- `runtime-operations/cicd-release-process.md`
- `runtime-operations/performance-optimization-status.md`

## 7) Feature-Specific Architecture

- `feature-specific/kanban-schema-and-data-flow.md`
- `feature-specific/recurrence-module-spec.md`
- `security-identity-access/automatic-role-assignment-flow.md`
- `security-identity-access/session-management-roadmap.md`

## 8) Governance and Rules

- `_drawer/governance-policy.md`
- `_drawer/agent-implementation-rules.md`
- `_drawer/file-drawer.md`

## 9) Frontend UX Guidance

- `engineering-practice/frontend-ux-principles.md`
- `engineering-practice/frontend-reporting-page-template.md`
