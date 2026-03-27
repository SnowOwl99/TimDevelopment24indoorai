# Architecture File Drawer Map

This map organizes architecture documentation into operational categories.
It is designed so human and agent contributors can quickly locate governing rules.

## 1) Principles and Standards

- `engineering-practice/design-principles.md`
- `engineering-practice/coding-principles.md`
- `engineering-practice/frontend-ux-principles.md`
- `engineering-practice/frontend-reporting-page-template.md`
- `README.md` (architecture overview)
- `topic-map.md` (topic-first navigation)
- `loose-files-organization.md` (top-level docs grouped by domain)

## 2) System Topology and Routing

- `SAD.md`
- `core-boundary/module-network.md`
- `core-boundary/routing-policy.md`
- `core-boundary/routing-matrix.md`
- `core-boundary/api-structure.md`
- `feature-specific/sitemap.md`

## 3) Security, Identity, and Access Control

- `security-identity-access/rbac-flow.md`
- `security-identity-access/permission-mappings.md`
- `security-identity-access/identity-sync-flow.md`
- `security-identity-access/authentication-setup.md`
- `security-identity-access/inter-service-auth.md`
- `security-identity-access/automatic-role-assignment-flow.md`
- `security-identity-access/session-management-roadmap.md`

## 4) Data and Schema Governance

- `data-scope-schema/data-architecture.md`
- `data-scope-schema/database-schema-reference.md`
- `data-scope-schema/dashboard-and-data-scope.md`

## 5) Runtime, Async, and Job Execution

- `runtime-operations/l5d-workers.md`
- `runtime-operations/l5e-scheduler.md`
- `runtime-operations/cicd-release-process.md`

## 6) Feature-Specific Architecture

- `feature-specific/kanban-schema-and-data-flow.md`
- `feature-specific/recurrence-module-spec.md`

## 7) API Contracts, Usage, and Agent Build Guidance

- `data-scope-schema/endpoint-usage-map.md`
- `_drawer/agent-implementation-rules.md`
- `_drawer/governance-policy.md`
- `_drawer/api-contracts/swagger-and-usage-guide.md`
- `_drawer/api-contracts/coverage-status.md`
- `_drawer/api-contracts/workforce-api-contract.md`
- `_drawer/api-contracts/job-control-api-contract.md`
- `_drawer/api-contracts/um-rbac-api-contract.md`
- `_drawer/api-contracts/kanban-api-contract.md`
- `_drawer/api-contracts/auth-session-api-contract.md`
- `_drawer/api-contracts/contracts-api-contract.md` — Contract Register (upload, extraction, CRUD, parties, notes, audit)
- `_drawer/api-contracts/error-code-catalog.md`

## 8) Status and Performance Tracking

- `runtime-operations/performance-optimization-status.md`

## Classification Notes

- If a doc defines architecture boundaries, place it under categories 1-4.
- If a doc explains execution/runtime behavior, place it under category 5.
- If a doc is endpoint or table usage-oriented, place it under category 7.
