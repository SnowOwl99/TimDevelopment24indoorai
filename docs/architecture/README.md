# Architecture Documentation

This directory contains comprehensive documentation of the 24Indoor.AI platform architecture, design principles, and implementation guidelines.

## Structure

### Topic-First Navigation

- **[Architecture Topic Map](./topic-map.md)** - quickest way to navigate by topic when file location is unknown
- **[Loose Files Organization](./loose-files-organization.md)** - grouped map for top-level markdown files
- **[Index](./INDEX.md)** - broad categorized index of all architecture docs

### Core Architecture Documents

- **[System Architecture Design (SAD)](./SAD.md)** - High-level architecture, layer responsibilities, and design principles
- **[Module Network & Communication Model](./core-boundary/module-network.md)** - Allowed module connections and communication patterns
- **[Routing Policy](./core-boundary/routing-policy.md)** - Request routing rules, flows, and constraints

### Authentication & Security

- **[RBAC Flow](./security-identity-access/rbac-flow.md)** - Complete Role-Based Access Control flow and three-way security model
- **[Identity Sync Flow](./security-identity-access/identity-sync-flow.md)** - How user identity is synchronized from Entra ID, including Microsoft Graph API integration
- **[Inter-Service Authentication](./security-identity-access/inter-service-auth.md)** - Service-to-service authentication using hashed tokens
- **[Authentication Setup](./security-identity-access/authentication-setup.md)** - Configuration guide for Microsoft Entra ID integration

### Data & Infrastructure

- **[Data Architecture](./data-scope-schema/data-architecture.md)** - Database structure, caching, and data flow
- **L5f Blob Access Rule** - attachment binaries are stored in L5f Blob and accessed only by L4a
- **[Routing Matrix](./core-boundary/routing-matrix.md)** - Detailed routing table showing all allowed connections
- **[Endpoint Usage Map](./data-scope-schema/endpoint-usage-map.md)** - Cross-layer endpoint usage and table touchpoints

### API Contracts

- **[Workforce API Contract](./_drawer/api-contracts/workforce-api-contract.md)**
- **[Job Control API Contract](./_drawer/api-contracts/job-control-api-contract.md)**
- **[UM/RBAC API Contract](./_drawer/api-contracts/um-rbac-api-contract.md)**
- **[Kanban API Contract](./_drawer/api-contracts/kanban-api-contract.md)**
- **[Facilities Ticketing API Contract](./_drawer/api-contracts/facilities-ticketing-api-contract.md)**
- **[Auth and Session API Contract](./_drawer/api-contracts/auth-session-api-contract.md)**
- **[Unified Error-Code Catalog](./_drawer/api-contracts/error-code-catalog.md)**

### Development & Operations

- **[CI/CD Release Process](./runtime-operations/cicd-release-process.md)** - Continuous integration and deployment procedures
- **[ADR-0011: Public assets minimal + blob storage](../adrs/ADR-0011-public-assets-minimal-and-blob-storage.md)** - decision to keep `L2_frontend/public` minimal and move non-core media to blob storage

### Frontend UX

- **[Frontend UX Principles](./engineering-practice/frontend-ux-principles.md)** - UI/UX guardrails for L2 pages, states, and visualization consistency
- **[Frontend Reporting Page Template](./engineering-practice/frontend-reporting-page-template.md)** - implementation template for new reporting pages
- **[ADR-0015: Frontend i18n integration](../adrs/ADR-0015-frontend-i18n-integration-and-language-persistence.md)** - localization architecture, language persistence, and client-side data flow

## Architecture Principles

The platform follows these core principles (from SAD):

1. **Clear Separation of Concerns** – UI, security, business logic, data access, and background processing are isolated
2. **Least Privilege & Security by Design** – Each module can access only what it strictly needs
3. **Single Choke Point** – All user-facing traffic flows through a central Gateway (L3) that can act as a kill switch
4. **Asynchronous by Default for Heavy Work** – Long-running or heavy computations never block request paths
5. **Cloud-Managed Where Sensible** – Databases, queues, edge, and secrets are managed services
6. **Infrastructure as Code** – All infrastructure is defined declaratively using Terraform
7. **Observable & Auditable** – All critical actions emit audit events into an append-only audit sink

## Layer Responsibilities

### L2 – Frontend (Next.js)
- Render dashboards, tools, and visualizations
- Trigger data fetches and background jobs via the Gateway
- Handle client-side routing and state
- **No direct access to databases or internal services**

### L3 – Gateway / BFF (TypeScript, Node.js)
- Validate Microsoft Entra identity (tokens/sessions)
- **Call Microsoft Graph API for user profile data** (identity responsibility)
- Enforce RBAC/ABAC and per-tool permissions
- Act as global and per-tool kill switch
- Validate, throttle, and route requests
- Serve as the only public API surface
- Emit security and access audit events

### L4a – App Services (Python FastAPI)
- Core business logic
- App configuration and rules
- Job orchestration (enqueue, status, results)
- Read/write access to the App DB
- Emit business audit events

### L4b – Data Access Service (Python FastAPI)
- Sole interface to the Chief IT API
- Normalize upstream data into internal schemas
- Enforce allowlists, limits, retries, and circuit breakers
- Cache upstream responses

### L4c – Audit Viewer Service (Python FastAPI)
- Controlled, read-only access to audit data
- Strict role-based access (IT/Security only)

## Key Flows

### Authentication Flow
1. L2 → L1a (MSAL login)
2. L2 → L3 (`POST /auth/exchange` with tokens)
3. L3 validates token, calls Microsoft Graph API
4. L3 → L4a (identity sync with Graph data)
5. L4a stores user data, resolves roles/permissions
6. L3 creates session, returns to L2

See [Identity Sync Flow](./security-identity-access/identity-sync-flow.md) for detailed flow.

### Request Authorization Flow
1. L2 → L3 (request with session cookie)
2. L3 validates session, checks permissions
3. L3 → L4a/L4b (if authorized)
4. L3 filters response data by user scope
5. L3 → L2 (filtered data)

See [RBAC Flow](./security-identity-access/rbac-flow.md) for detailed flow.

## Design Principles

See [Design Principles](./engineering-practice/design-principles.md) for detailed guidelines on:
- Code organization
- Error handling
- Security practices
- Performance considerations
- Testing strategies

## Coding Principles

See [Coding Principles](./engineering-practice/coding-principles.md) for detailed guidelines on:
- Code style and conventions
- Type safety
- Documentation standards
- Git workflow
- Code review practices

## Quick Reference

### Which Layer Does What?

| Operation | Layer | Reason |
|-----------|-------|--------|
| Validate Entra token | L3 | Identity responsibility |
| Call Microsoft Graph API | L3 | Identity responsibility |
| Store user data | L4a | Business logic + database access |
| Resolve roles/permissions | L4a | Business logic |
| Check permissions | L3 | Security boundary |
| Filter data by scope | L3 | Security boundary |
| Execute business logic | L4a | Business logic |
| Access upstream APIs | L4b | Data access responsibility |

### Communication Rules

- **L2 → L3:** All API requests (HTTPS, session auth)
- **L3 → L4a:** Business logic requests (internal HTTP, S2S auth)
- **L3 → L4b:** Upstream data requests (internal HTTP, S2S auth)
- **L3 → Graph API:** Identity operations (HTTPS, access token)
- **L4a → L4b:** Upstream data for business logic (internal HTTP)
- **L4a → L5f Blob Storage:** Private facilities attachment upload/read-link generation
- **Never:** L2 → L4, L3 → Database, L4a → Upstream APIs directly
- **Never:** L2/L3 direct access to L5f Blob storage

See [Module Network](./core-boundary/module-network.md) for complete rules.

## Related Documentation

- [Setup Guide](../setup/README.md) - Development environment setup
- [ADRs](../adrs/) - Architecture Decision Records
- [Testing](../testing/) - Testing strategies and guidelines

