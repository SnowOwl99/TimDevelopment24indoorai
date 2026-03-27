# ADR-0024: Frontend Loaders vs Queries and Backend-Authoritative Security

## Status

Accepted

## Context

The frontend (L2) needs to decide where to put:

- **Access control**: who may see which routes and sections.
- **Page data**: lists, tables, dropdowns, summary cards, filters.

If all heavy data is loaded in route loaders, navigation blocks on slow endpoints, caching and partial loading become awkward, and dropdown/reference data refetches on every navigation. If everything is moved to client-side queries without backend enforcement, security can be weakened because the frontend alone would gate access.

We want:

1. Fast perceived navigation: resolve “may the user be here?” quickly and render the shell; load page data in parallel.
2. Good caching and invalidation: tables, dropdowns, and reference data benefit from React Query (or equivalent) with deliberate keys.
3. No security regression: the backend (L3 Gateway, L4 app services) must remain the single source of truth for authorization and data scope.

## Decision

We adopt a clear separation of concerns:

### Load functions (route loaders, auth, guards)

**Purpose**: Answer *“Is the user allowed to be here, and is the route itself valid?”*

**Use for**:

- Auth (logged in, session valid)
- Roles and permissions checks
- Route guards
- Entity existence checks (e.g. “does this ID exist?”)
- Redirects and deny-access behavior

**Keep minimal and fast** so the route can resolve and the page shell can render without waiting on heavy data.

### Queries (e.g. React Query)

**Purpose**: Answer *“What data should this page show?”*

**Use for**:

- Slow page data
- Table data
- Summary cards
- Dropdown options
- Filters
- Detail panels
- Anything that benefits from caching, refetch, or independent loading/retry

**Use deliberate query keys** so filters, pagination, and selectors do not accidentally share or overwrite caches. Prefer stable keys and appropriate `staleTime` for reference data (e.g. entity lists, venue lists, config-backed selectors).

### Backend as authoritative enforcement

**L3 Gateway and L4 app services** own:

- Whether the user may access the endpoint
- Row- and data-scope filtering (e.g. by venue, region, entity)
- Field visibility and session-aware behavior

**Frontend permission and visibility logic** is **optimistic UX enforcement** only: hide tabs, buttons, or sections to improve flow. It must never be the only source of truth. A user must not be able to obtain data outside their scope by calling APIs directly.

**Mental model**:

- **Loader**: “Should this page exist for this user?”
- **Queries**: “Fetch the data this page needs.”
- **Gateway / app**: “Given this user and scope, what data are they actually allowed to receive?”

## Consequences

### Positive

- Faster perceived navigation: shell renders quickly; heavy data loads in parallel.
- Better caching and invalidation: after create/update/delete, invalidate relevant queries instead of re-running full route loaders.
- Better UX for slow endpoints: skeletons, partial rendering, per-block loading, independent retries.
- Security remains correct: backend still enforces authorization and scope on every request; frontend does not weaken the model.

### Neutral / Expected

- Some pages may still need one critical route-bound record in the loader (e.g. “page is meaningless without this entity”). That remains acceptable when the page is meaningless without it; for most list/filter/config pages, data belongs in queries.
- Permission and role checks may appear in both loaders (for UX) and backend (for enforcement); the backend is authoritative.

### Risks and mitigations

- **Loader as only place permissions are “known”**: Frontend could drift from backend truth. Mitigation: always enforce again in gateway/app; document that frontend checks are for UX only (SAD Section 4.1, Section 9).
- **Overloading loaders with data**: Would reintroduce blocking navigation and poor caching. Mitigation: this ADR and the associated .cursor rule keep loaders focused on access and route validity.

## References

- **SAD**: `docs/architecture/SAD.md` — Section 4.1 (L2 responsibilities, data loading and authorization ownership), Section 9 (Security model, backend-authoritative security).
- **Cursor rule**: `.cursor/rules/loaders-queries-and-backend-security.mdc` — separation of concerns and ownership for loaders vs queries and backend authority.
