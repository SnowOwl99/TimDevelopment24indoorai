# ADR-0012: Align L3 session/role contracts with AccessProfile model

## Status

Accepted

## Context

`L3_gateway` migrated to a session model where authorization data comes from `Session.accessProfile` (L4a identity profile), while parts of the gateway still referenced legacy fields such as `Session.roles`.

This caused:

- TypeScript build failures in Docker (`npm run build` / `tsc`).
- Inconsistent role-check behavior across handlers and policy middleware.
- Async misuse in auth routes (`getSession`/`renewSession` used as if synchronous).

The build break blocked container sequencing (`l4b -> l4a -> l3 -> l5d -> l5e -> l2`), stopping at `l3`.

## Decision

We standardize L3 role/session reads on the AccessProfile-backed contract and remove legacy type drift.

Implemented decisions:

1. **Role-source canonicalization**
   - Add `getUserRoleKeys(user: Session)` in `src/policy/rbac.ts`.
   - Make `hasRole` / `hasAnyRole` / `hasAllRoles` derive from `user.accessProfile.roles[].role_key`.
   - Replace direct `req.user.roles` usage in handlers/middleware with RBAC helpers.

2. **Auth route async correctness**
   - Make `/auth/logout`, `/auth/me`, and `/auth/debug` handlers async.
   - Await `invalidateSession`, `renewSession`, and `getSession`.

3. **Type-contract cleanup**
   - Remove duplicate `AccessProfile` import in `src/auth/types.ts`.
   - Replace invalid `as const` conditional usage for cookie `sameSite` with explicit union typing.
   - Add `@types/cors` dev dependency.
   - Fix admin job-control debug count to use `result.jobs` shape.
   - Add optional `all?: boolean` to `Scope` for compatibility with existing scope-filter branch.

## Consequences

### Positive

- `L3_gateway` Docker image builds successfully again.
- Role checks now consistently read from AccessProfile role keys.
- Auth route behavior matches async session API contracts.
- Reduced risk of silent auth bugs caused by Promise/object mixups.

### Neutral/Expected

- Authorization semantics remain tied to role key matching.
- Existing `Roles.ADMIN = 'admin'` behavior is unchanged; only the data source is changed.

### Risks

- If role keys in AccessProfile differ from expected constants, admin bypass checks may still not match.
  - Mitigation: keep permission-based middleware (`requirePermission`) as primary gate and validate role constants against real role keys.

## Verification

- Verified by rebuilding `L3_gateway` container:
  - `docker build -t 24indoor/l3-gateway:local -f L3_gateway/Dockerfile L3_gateway`
  - Result: success (`tsc` passes).

