# ADR-0018: L5d Direct Access to Internal Azure Managed Services

## Status

Accepted

## Context

The Invoice Router feature requires L5d workers to process PDF attachments using Azure Document Intelligence and classify them using Azure OpenAI, in addition to storing artifacts in Azure Blob Storage (L5f).

Prior to this ADR, the SAD forbade L5d from connecting to L5f, Azure DI, and Azure OpenAI directly. All upstream data access was routed through L4b. However, these services are not external business/data APIs — they are internal Azure-managed infrastructure in the same architectural family as L5a (SQL), L5b (Redis), and L5c (Service Bus), which L5d already connects to directly.

Forcing DI and OpenAI calls through L4a or L4b would add latency, complexity, and an unnecessary proxy layer for stateless, idempotent processing tool calls that carry no vendor-specific business semantics.

## Decision

L5d workers may directly access internal Azure managed services used as infrastructure, storage, or processing tools in support of asynchronous job execution. This includes:

- **L5f (Azure Blob Storage)** — read/write for job-scoped containers (e.g. `invoices`, `contracts`)
- **Azure Document Intelligence** — document text extraction tool
- **Azure OpenAI** — classification and structured extraction tool

L5d workers may **not** directly access external business/data APIs. All external SaaS or third-party business integrations remain L4b-only. This includes Zoho Desk, Nostradamus, Bureau de Wit, and the Aggregator Database.

## Guardrails

### Constraint 1 — Job execution only

L5d may use internal Azure services only during job execution (blob read/write, DI extraction, LLM classification, DB result writes). Not for exposing those services to L2/L3 or bypassing domain APIs for interactive user workflows.

### Constraint 2 — L5d is not a second integration layer

L5d is not an alternative to L4b. External source systems remain L4b-only, no exceptions. Once workers can call DI/OpenAI/Blob directly, there is a risk of scope creep. This constraint prevents that.

### Constraint 3 — L5d writes domain state, L4a owns domain behavior

L5d can persist processing results into domain tables (e.g. `invoices.*`), but operator actions, config CRUD, review resolution, and reporting queries must live in L4a.

### Constraint 4 — Least privilege

Worker identities must be scoped narrowly:

- Blob access limited to specific containers (e.g. `invoices`, not account-wide)
- DI/OpenAI access limited to required resources/deployments
- No broad contributor permissions where not needed

### Allowed service roles

L5d direct internal-service access is allowed only when the service is used as:

- **Storage** (Blob read/write)
- **Tooling / transformation** (DI extraction, LLM classification)
- **Queue / orchestration** (ASB — already allowed)
- **Internal persistence** (SQL — already allowed)

And explicitly **not** for:

- External SaaS business data
- User-facing API aggregation
- Cross-domain business orchestration that belongs in L4

## Consequences

### Positive

- L5d can execute heavy processing pipelines (Invoice Router, Contract Extraction) without proxy overhead
- Consistent boundary: all internal Azure platform services treated uniformly (SQL, Redis, ASB, Blob, DI, OpenAI)
- Clean separation preserved: external data through L4b, internal tools used directly

### Trade-offs

- L5d now has more direct dependencies, requiring matching env vars and credentials
- Risk of scope creep if guardrails are not enforced — mitigated by explicit constraints above

## Affected Documents

- `docs/architecture/core-boundary/module-network.md` — add L5d → L5f allowed connection, add Azure cognitive services section
- `docs/architecture/core-boundary/routing-policy.md` — update section 6 (L5f access) and L5d constraints
- `docs/architecture/core-boundary/routing-matrix.md` — add L5d → L5f, DI, OpenAI rows in section F

## Related

- ADR-0014 (Facilities Media Chunked Upload + Worker Processing — established L4a as blob boundary)
- ADR-0007 (Async Dashboard Compute via Workers)
- SAD §5.3 (L5b Redis access rules)
