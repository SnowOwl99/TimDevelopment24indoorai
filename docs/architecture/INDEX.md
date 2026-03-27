# Architecture Documentation Index

Quick reference guide to all architecture documentation.

## 🧭 Topic-First Navigation

| Document | Description | When to Read |
|----------|-------------|--------------|
| [Architecture Topic Map](./topic-map.md) | Fast topic-based navigation without opening `_drawer` first | When you know the topic but not the file |
| [Loose Files Organization](./loose-files-organization.md) | Organized map of top-level architecture markdown files | When folder root feels too crowded |
| [README](./README.md) | High-level architecture orientation and key flows | First entry for new contributors |

## 📚 Core Architecture

| Document | Description | When to Read |
|----------|-------------|--------------|
| [System Architecture Design (SAD)](./SAD.md) | High-level architecture, layers, responsibilities | Start here for overview |
| [Module Network](./core-boundary/module-network.md) | Allowed connections between modules | Before adding new service calls |
| [Routing Policy](./core-boundary/routing-policy.md) | Request routing rules and flows | When implementing new endpoints |
| [API Structure](./core-boundary/api-structure.md) | L3 public API layout: /api vs /admin vs internal | Organizing or adding gateway routes |

## 🔐 Authentication & Security

| Document | Description | When to Read |
|----------|-------------|--------------|
| [RBAC Flow](./security-identity-access/rbac-flow.md) | Complete RBAC authentication and authorization | Understanding permission checks |
| [Permission Mappings](./security-identity-access/permission-mappings.md) | Complete mapping of permissions to routes and features | Adding new permissions or checking existing ones |
| [Identity Sync Flow](./security-identity-access/identity-sync-flow.md) | How identity sync works with Graph API | Implementing identity features |
| [Inter-Service Authentication](./security-identity-access/inter-service-auth.md) | S2S token authentication | Adding internal endpoints |
| [Authentication Setup](./security-identity-access/authentication-setup.md) | Entra ID configuration guide | Setting up authentication |
| [ADR-0024: Frontend loaders vs queries and backend-authoritative security](../adrs/ADR-0024-frontend-loaders-queries-and-backend-authoritative-security.md) | Loaders for routing/auth, queries for page data; backend enforces access | Structuring L2 data loading and permission UX vs enforcement |

## 📊 Data & Infrastructure

| Document | Description | When to Read |
|----------|-------------|--------------|
| [Data Architecture](./data-scope-schema/data-architecture.md) | Database structure and data flow | Working with data |
| [Database Schema Reference](./data-scope-schema/database-schema-reference.md) | Canonical constraints/keys/indexes for runtime behavior | When changing DB schema or worker merge keys |
| [Endpoint Usage Map](./data-scope-schema/endpoint-usage-map.md) | Cross-layer usage map (L2 → L3 → L4) and table touchpoints | Tracing real endpoint usage and impact |
| [Architecture Topic Map](./topic-map.md) | Topic-based map across architecture docs | Jump directly to a domain topic |
| [Loose Files Organization](./loose-files-organization.md) | Grouped view of top-level docs to avoid manual folder scanning | Finding a doc by domain quickly |
| [Architecture File Drawer](./_drawer/file-drawer.md) | Categorized architecture docs for rule-driven development | Navigating standards/rules quickly |
| [Agent Implementation Rules](./_drawer/agent-implementation-rules.md) | Guardrails for agent-generated code | Safe autonomous development |
| [Governance Policy](./_drawer/governance-policy.md) | SAD authority and ADR-driven change control | Architecture governance and review triggers |
| [Swagger and Usage Guide](./_drawer/api-contracts/swagger-and-usage-guide.md) | API contract + usage documentation method | Building rigorous endpoint docs |
| [API Coverage Status](./_drawer/api-contracts/coverage-status.md) | Completeness tracker for endpoint/table docs | Tracking documentation debt |
| [Workforce API Contract](./_drawer/api-contracts/workforce-api-contract.md) | Workforce endpoint contract (permissions, params, behavior) | Building dashboard features safely |
| [Job Control API Contract](./_drawer/api-contracts/job-control-api-contract.md) | Job-control contract for async orchestration endpoints | Building admin orchestration features |
| [UM/RBAC API Contract](./_drawer/api-contracts/um-rbac-api-contract.md) | User/role/permission contract for admin management | Implementing admin RBAC safely |
| [Kanban API Contract](./_drawer/api-contracts/kanban-api-contract.md) | Kanban board/stream/task API contract | Implementing department kanban flows |
| [Facilities Ticketing API Contract](./_drawer/api-contracts/facilities-ticketing-api-contract.md) | Facilities + Ops ticketing contract (split namespaces, shared data model) | Implementing facilities matrix/ticketing and ops review flows |
| [Auth and Session API Contract](./_drawer/api-contracts/auth-session-api-contract.md) | Auth exchange/session/admin-session contract | Working on login/session lifecycle |
| [Aggregator API Contract](./_drawer/api-contracts/aggregator-api-contract.md) | Aggregator revenue endpoint contract (L3 routes, venue scope, caching, examples) | Building revenue dashboard or consuming aggregator data |
| [Data Pull API Contract](./_drawer/api-contracts/data-pull-api-contract.md) | Budget/prognosis Excel upload contract | Working with data-pull upload features |
| [Contract Register API Contract](./_drawer/api-contracts/contracts-api-contract.md) | Contract upload, DI extraction, CRUD, parties, notes, audit trail | Adding contract management endpoints |
| [Unified Error-Code Catalog](./_drawer/api-contracts/error-code-catalog.md) | Current cross-domain error semantics and payload examples | Handling errors consistently |
| [Dataverse Schema](./data-scope-schema/dataverse-schema.md) | Visual mermaid diagrams: layer architecture, data flow, ER relationships, auth layers | Understanding how all layers and databases connect end-to-end |
| [Aggregator Table Reference](./data/aggregator-tables.md) | Column-level schema for Aggregator DB tables (external, read-only) | Working with aggregator revenue data |
| [Kanban Schema and Data Flow](./feature-specific/kanban-schema-and-data-flow.md) | Kanban boards: assignees (Um.Users), recurrence, proposed tables for multi-department | Implementing or persisting kanban |
| [Routing Matrix](./core-boundary/routing-matrix.md) | Detailed routing table | Understanding service connections |

## 🎨 Design & Development

| Document | Description | When to Read |
|----------|-------------|--------------|
| [Design Principles](./engineering-practice/design-principles.md) | Core design principles and guidelines | Making architectural decisions |
| [Coding Principles](./engineering-practice/coding-principles.md) | Coding standards and best practices | Writing code |
| [Frontend UX Principles](./engineering-practice/frontend-ux-principles.md) | UX guardrails for L2 pages, states, and visualization consistency | Building new frontend/reporting pages |
| [Frontend Reporting Page Template](./engineering-practice/frontend-reporting-page-template.md) | Step-by-step build template for new reporting pages | Implementing a reporting page from minimal requirements |
| [README](./README.md) | Architecture documentation overview | Getting started |

## 🔄 Development & Operations

| Document | Description | When to Read |
|----------|-------------|--------------|
| [CI/CD Release Process](./runtime-operations/cicd-release-process.md) | Deployment procedures | Releasing code |
| [ADR-0011: Public assets minimal + blob storage](../adrs/ADR-0011-public-assets-minimal-and-blob-storage.md) | Decision to keep `L2_frontend/public` minimal and externalize non-core media | When adding or migrating frontend media assets |
| [ADR-0015: Frontend i18n integration and language persistence](../adrs/ADR-0015-frontend-i18n-integration-and-language-persistence.md) | Localization architecture and language-switch data flow in L2 | Working on translations, locale resources, or language UX |

## 🗺️ Navigation by Task

### I want to...

**Understand the overall architecture**
→ Start with [SAD](./SAD.md), then [Module Network](./core-boundary/module-network.md)

**Add a new API endpoint**
→ Read [Routing Policy](./core-boundary/routing-policy.md), check [Module Network](./core-boundary/module-network.md) for allowed connections

**Find docs by topic quickly**
→ Open [Architecture Topic Map](./topic-map.md)

**Find top-level docs without scanning the folder**
→ Open [Loose Files Organization](./loose-files-organization.md)

**Implement authentication**
→ Read [Identity Sync Flow](./security-identity-access/identity-sync-flow.md), [RBAC Flow](./security-identity-access/rbac-flow.md), [Auth and Session API Contract](./_drawer/api-contracts/auth-session-api-contract.md)

**Add a new service**
→ Read [SAD](./SAD.md) layer responsibilities, [Module Network](./core-boundary/module-network.md) for connections

**Understand security model**
→ Read [RBAC Flow](./security-identity-access/rbac-flow.md), [Inter-Service Authentication](./security-identity-access/inter-service-auth.md)

**Write code**
→ Read [Coding Principles](./engineering-practice/coding-principles.md), [Design Principles](./engineering-practice/design-principles.md)

**Build a new frontend reporting page**
→ Read [Frontend Reporting Page Template](./engineering-practice/frontend-reporting-page-template.md), then confirm routing and permissions in [Routing Policy](./core-boundary/routing-policy.md) and [Permission Mappings](./security-identity-access/permission-mappings.md)

**Deploy changes**
→ Read [CI/CD Release Process](./runtime-operations/cicd-release-process.md)

## 📋 Quick Reference

### Layer Responsibilities

- **L2 (Frontend):** UI rendering, user interaction
- **L3 (Gateway):** Authentication, authorization, routing, **Graph API calls**
- **L4a (App Services):** Business logic, database access
- **L4b (Data Access):** Upstream API access
- **L4c (Audit Viewer):** Audit log access

### Key Rules

1. **L2 never calls L4/L5 directly** - All requests go through L3
2. **L3 calls Microsoft Graph API** - Identity responsibility
3. **L4a never validates Entra tokens** - L3's exclusive responsibility
4. **All internal endpoints require S2S auth** - `/internal/*` endpoints
5. **No direct database access from L2/L3** - Only L4a/L5d can access DB

### Common Flows

**Authentication:**
L2 → L3 (exchange) → Graph API → L4a (sync) → L5a (store)

**API Request:**
L2 → L3 (auth + permission check) → L4a/L4b → L3 (scope filter) → L2

**Aggregator Data (direct):**
L2 → L3 (session + scope) → L4b (normalize + cache) → L6 → Aggregator DB

**Aggregator Analytics (computed):**
L2 → L3 (session + scope) → L4a (compute) → L4b (normalize + cache) → L6 → Aggregator DB

**Background Job:**
L2 → L3 → L4a (enqueue) → L5c (queue) → L5d (worker) → L4b → L5a

## 🔗 Related Documentation

- [Setup Guide](../setup/README.md) - Development environment
- [ADRs](../adrs/) - Architecture Decision Records

