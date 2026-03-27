# Design Principles

This document outlines the core design principles that guide the architecture and implementation of the 24Indoor.AI platform.

## 1. Clear Separation of Concerns

Each layer has a well-defined, single responsibility:

- **L2 (Frontend):** UI rendering and user interaction
- **L3 (Gateway):** Authentication, authorization, routing, and security
- **L4a (App Services):** Business logic and orchestration
- **L4b (Data Access):** Upstream data access and normalization
- **L4c (Audit Viewer):** Audit log access
- **L5 (Runtime):** Background processing and scheduling

**Implementation:**
- No business logic in L2 or L3
- No authentication logic in L4 services
- No direct database access from L2 or L3
- No upstream API calls from L4a (only via L4b)

## 2. Security by Design

Security is built into every layer, not added as an afterthought.

### Authentication
- **L3 Gateway** is the single point of authentication
- All Entra ID token validation happens in L3
- Microsoft Graph API calls happen in L3 (identity responsibility)
- L4 services never validate Entra tokens

### Authorization
- **Three-way security model:**
  1. Frontend: Hide UI elements (UX optimization)
  2. Gateway: Check permissions before forwarding (security boundary)
  3. Gateway: Filter data by scope before returning (data security)

### Service-to-Service Authentication
- All internal endpoints require S2S token authentication
- Tokens are short-lived (5 minutes) to prevent replay attacks
- Network isolation + token authentication = defense in depth

### Audit Logging
- All security-sensitive operations are audited
- Audit events are immutable and append-only
- Audit access itself is audited (meta-audit)

## 3. Single Choke Point

**L3 Gateway** is the only public API surface:
- All user requests enter through L3
- L3 can act as a kill switch for any service or feature
- L3 enforces rate limiting and throttling
- L3 validates all requests before forwarding

**Benefits:**
- Centralized security enforcement
- Easy to implement circuit breakers
- Simple to add monitoring and observability
- Clear audit trail of all requests

## 4. Least Privilege

Each module can access only what it strictly needs:

- **L2:** Can only call L3 Gateway (no direct L4/L5 access)
- **L3:** Can call L4 services and Graph API (no database access)
- **L4a:** Can access App DB and call L4b (no upstream APIs)
- **L4b:** Can access upstream APIs (no business logic)
- **L5d:** Can access L4b and App DB (no frontend access)

**Implementation:**
- Network boundaries enforced via Azure Container Apps
- Service identity permissions scoped to minimum required
- Database access limited to specific schemas/tables
- API access controlled by allowlists and scopes

## 5. Asynchronous by Default

Heavy computation never blocks user requests:

- **Synchronous:** Lightweight reads, simple queries, configuration
- **Asynchronous:** KPI calculations, large data exports, report generation

**Pattern:**
1. User triggers job via L2 → L3 → L4a
2. L4a enqueues job to Azure Service Bus
3. L4a returns job ID immediately
4. Worker processes job asynchronously
5. User polls job status

**Benefits:**
- Fast response times for users
- Scalable background processing
- Fault tolerance (jobs can retry)
- No request timeouts for long operations

## 6. Cloud-Managed Services

Use managed Azure services where possible:

- **Azure SQL Database** - Managed database (backups, scaling, security)
- **Azure Service Bus** - Managed message queue
- **Azure Cache for Redis** - Managed caching
- **Azure Key Vault** - Managed secrets
- **Azure Container Apps** - Managed container hosting
- **Azure Front Door + WAF** - Managed edge protection

**Benefits:**
- Reduced operational overhead
- Built-in security and compliance
- Automatic scaling and high availability
- Focus on business logic, not infrastructure

## 7. Infrastructure as Code

All infrastructure is defined declaratively:

- **Terraform** for infrastructure provisioning
- **Version controlled** infrastructure definitions
- **Reproducible** environments (dev, staging, prod)
- **Reviewable** infrastructure changes

**Benefits:**
- Consistent environments
- Easy disaster recovery
- Clear change history
- Reduced configuration drift

## 8. Observable & Auditable

Everything important is logged and auditable:

### Observability
- **Structured logging** with correlation IDs
- **Metrics** for performance monitoring
- **Distributed tracing** for request flow
- **Health checks** for all services

### Auditability
- **Security events:** Authentication, authorization, access decisions
- **Business events:** Tool execution, data access, configuration changes
- **Data events:** Upstream API calls, data modifications
- **System events:** Job execution, scheduling, errors

**Implementation:**
- All audit events go to append-only audit database
- Events include: user, action, resource, timestamp, success/failure
- Audit access is restricted (L4c only, IT/Security roles)
- Audit access itself is audited

## 9. Fail-Safe Defaults

System defaults to secure, restrictive behavior:

- **Deny by default:** Requests are denied unless explicitly allowed
- **No access by default:** Services have no permissions unless granted
- **Fail closed:** Errors result in denial, not allowance
- **Secure defaults:** All configurations start with secure settings

**Examples:**
- Permission checks fail if permission not found (deny)
- S2S authentication fails if token invalid (deny)
- Scope filtering excludes data not in scope (restrictive)
- Missing configuration fails startup (fail fast)

## 10. Explicit Over Implicit

Make intentions clear and explicit:

- **Explicit permissions:** No implicit or inherited permissions
- **Explicit routing:** Clear rules for which requests go where
- **Explicit dependencies:** All dependencies declared and versioned
- **Explicit errors:** Clear error messages with actionable information

**Implementation:**
- No magic or hidden behavior
- All configuration is explicit
- All relationships are documented
- All errors include context

## 11. Versioning & Compatibility

APIs and data structures are versioned:

- **API versioning:** `/v1/`, `/v2/` endpoints
- **Schema versioning:** Database migrations tracked
- **Backward compatibility:** Old clients continue to work
- **Deprecation policy:** Clear timeline for breaking changes

## 12. Testability

Design for testability:

- **Dependency injection:** Services can be mocked
- **Clear interfaces:** Well-defined contracts between layers
- **Isolated tests:** Tests don't depend on external services
- **Fast tests:** Unit tests run quickly, integration tests are separate

## Application to Identity Sync

The identity sync flow demonstrates these principles:

1. **Separation of Concerns:** L3 handles identity (Graph API), L4a handles storage
2. **Security:** Token validation in L3, S2S auth to L4a
3. **Single Choke Point:** All identity operations go through L3
4. **Least Privilege:** L4a only gets data it needs, no Graph API access
5. **Observable:** All identity syncs are audited
6. **Fail-Safe:** If Graph API fails, login continues (best-effort)
7. **Explicit:** Clear flow documented, no hidden behavior

## Related Documentation

- [System Architecture Design](../SAD.md) - High-level architecture
- [Coding Principles](./coding-principles.md) - Implementation guidelines
- [Module Network](../core-boundary/module-network.md) - Communication rules

