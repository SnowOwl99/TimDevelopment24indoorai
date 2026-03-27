# ADR-0013: Shared-host route namespace separation for L2 pages and L3 APIs

## Status

Accepted

## Context

L2 (Next.js) and L3 (Gateway) are served behind the same Azure Front Door host. With shared-host path routing, both of these facts were true at the same time:

- L2 page routes use `/admin/*` (for example `/admin/role-management`).
- L3 admin API routes were also mounted under `/admin/*` (for example `/admin/roles`, `/admin/job-control/jobs`).

This created a route-prefix collision in Front Door. A pattern meant for Gateway APIs could also match UI page paths, which caused incorrect origin selection and user-facing `404` responses for admin pages and related `_rsc` requests.

## Decision

Adopt a strict public URL namespace contract for shared-host routing:

1. **L2 owns page/navigation paths**
   - `/*` (including `/admin/*` pages).

2. **L3 owns API/auth-only prefixes**
   - `/api/*`
   - `/auth/*`
   - `/health` and optionally `/health/*`

3. **Gateway admin APIs move to `/api/admin/*`**
   - Replace public `/admin/*` API surface with `/api/admin/*`.
   - Do not expose Gateway APIs on page-like top-level prefixes.

4. **`/internal/*` remains private**
   - Internal service-to-service endpoints stay non-public.

5. **Front Door route policy**
   - L3 route contains only API/auth/health patterns.
   - L2 route remains catch-all `/*`.
   - Specific patterns must be evaluated before catch-all.

## Consequences

### Positive

- Removes ambiguity between UI pages and APIs on a single host.
- Preserves same-host security/session benefits (`SameSite=Strict`, fewer cross-site/CORS issues).
- Makes routing rules easier to reason about and review.

### Neutral

- This is a URL namespace and edge-routing change; business logic is unchanged.

### Risks

- Clients still calling legacy `/admin/*` API paths will fail after cutover.
- Documentation and tests referencing old API paths can become stale.
- Any monitoring/alerts keyed to old path patterns need updates.

## RBAC and permissions impact

RBAC/permission behavior is **not changed by this decision**.

- Gateway authorization is enforced by `requirePermission(...)` and `sessionAuth`.
- Permission evaluation is based on permission keys in `Session.accessProfile.permissions`, not on the URL prefix itself.
- Existing permission keys (for example `roles.read`, `admin.job_control.read`, `admin.venues.read`, `admin.sessions.read`) remain valid.

Operationally, only route mounts and client request paths change.

## Implementation notes

- Update L3 mount from `router.use('/admin', adminRoutes)` to `router.use('/api/admin', adminRoutes)`.
- Update L2 API client calls from `/admin/...` to `/api/admin/...`.
- Keep L2 page links and page file routes under `/admin/...` unchanged.
- Remove `/admin/*` from Front Door route patterns targeting L3.

## Verification checklist

- `/admin/role-management` returns L2 page content (not Gateway 404).
- `/api/admin/roles` resolves to L3 and enforces permissions as before.
- `/auth/me` and `/auth/exchange` resolve to L3.
- `/api/...` feature endpoints resolve to L3.
- No public route exposes `/internal/*`.

