# ADR-0009: Redis Session Store and Session Management

## Status

Accepted

## Context

The L3 Gateway currently stores user sessions in an **in-memory `Map`** (see `L3_gateway/src/auth/session-manager.ts`). The code explicitly states "use Redis in production." This leads to:

1. **Single-instance only**: With multiple L3 instances behind a load balancer, sessions are not shared; users can get 401s after a request hits a different instance.
2. **Loss on restart**: All sessions are lost when L3 restarts, forcing everyone to re-authenticate.
3. **No observability**: There is no way to list active sessions, link them to users, or revoke them for security or support.

The Admin UI already has a **Session management** tile (Admin → Session management, `/admin/session-management`) but no backend or page exists. The SAD (Section 5.3) defines **Cache (L5b – Redis / Azure Cache for Redis)** for upstream caching, job progress, and temporary caches; session data is temporary and fits this use. The SAD also requires full audit coverage for security-sensitive actions (Section 9); listing and revoking sessions are security-sensitive and must be audited.

## Decision

### Who may access L5b (Redis)

Per **SAD §5.3**, only **L4a**, **L4b**, and **L5d** may connect to L5b. All other apps must go through one of these. Therefore:

- **L3 does not connect to Redis.** L3 uses an **in-memory** session store only (sessions not shared across instances; lost on restart).
- **Persistent session store** (when needed) will be provided by **L4a**: L3 calls L4a for session operations; L4a uses L5b (Redis). Not yet implemented.
- **Why Redis (in L4a when implemented)**:
  - Shared state across L3 instances (L3 → L4a → L5b).
  - Durability across restarts; TTL for expiration.
  - List/revoke via L4a using the same key design below.

### How we will do it

**1. Redis key design**

- **Primary**: `session:{sessionId}` → JSON-serialized session payload. TTL set to session lifetime (seconds). No secondary key needed for lookup by ID; cookie gives `sessionId`.
- **Index (optional but recommended)**: `user_sessions:{userId}` → Redis SET of `sessionId` values. Updated on create/delete so we can list "all sessions for user X" and implement "revoke all sessions for user X" without scanning keys.

**2. Variables stored (session payload)**

Stored in Redis at `session:{sessionId}` (and referenced by `user_sessions:{userId}`):

| Variable            | Type     | Where stored        | Purpose |
|---------------------|----------|---------------------|--------|
| `sessionId`         | string   | Key + payload       | Primary identifier |
| `userId`             | string   | Payload             | App user ID (L5a); links to user |
| `entraOid`           | string   | Payload             | Entra ID; audit/identity |
| `email`              | string   | Payload             | Display and list UI |
| `name`               | string?  | Payload             | Display |
| `groups`             | string[] | Payload             | Entra groups (reference) |
| `accessProfile`      | object   | Payload             | RBAC (roles, permissions, expires_at) |
| `createdAt`          | ISO date | Payload             | Session creation time |
| `expiresAt`          | ISO date | Payload             | Session expiration; TTL derived from this |

Optional for future: `userAgent`, `ip` (for session management UI and audit). Not required for MVP.

**3. Session store in L3 (in-memory only)**

- L3 uses an **in-memory** session store only (no Redis in L3). Session store interface: `get`, `set`, `delete`, `list`, `deleteAllForUser`.
- **Future**: When persistent sessions are required, L4a will expose a session API and use L5b (Redis); L3 will call L4a instead of the in-memory store. Redis key design and payload (below) apply to L4a’s implementation.

**4. Admin API (L3)**

- **GET /api/admin/sessions** – List active sessions. Query params: optional `userId` (filter by user), `limit`, `offset`. Requires permission `admin.sessions.read`. Returns minimal list payload (sessionId, userId, email, name, createdAt, expiresAt) — no full accessProfile in list.
- **GET /api/admin/sessions/stats** – Session stats (revoked_last_24h, expired_last_24h). Requires `admin.sessions.read`. When L4a store is used, proxies to L4a; otherwise returns zeros. See §5.
- **DELETE /api/admin/sessions/:sessionId** – Revoke one session. Requires `admin.sessions.revoke`. Clear cookie if revoking current session (compare sessionId to req.user.sessionId); invalidate in store; audit.
- **DELETE /api/admin/sessions/user/:userId** – Revoke all sessions for a user. Requires `admin.sessions.revoke`. Invalidate all in store (using `user_sessions:{userId}`); audit.

**5. Session stats (revoked / expired last 24h)**

Per SAD §5.3, L3 does not use Redis; L4a owns the session store and any event data for stats.

- **Backend (L4a)**: When a session is revoked (single delete or delete-all-for-user), L4a records a revoke event in Redis (e.g. sorted set `session_events:revoked`, score = timestamp). A `get_stats()` method returns `revoked_last_24h` (count in last 24h) and `expired_last_24h`. Expired count is 0 unless optional expiry logging is implemented (e.g. a scheduled job that records expirations before TTL); Redis does not notify on key expiry.
- **API**: L4a exposes **GET /internal/sessions/stats** (S2S) returning `{ revoked_last_24h, expired_last_24h }`. L3 exposes **GET /api/admin/sessions/stats** (requires `admin.sessions.read`): when `SESSION_STORE_PROVIDER=l4a`, L3 calls L4a and returns the same; when in-memory store is used, L3 returns `{ revoked_last_24h: 0, expired_last_24h: 0 }`.
- **Frontend**: Session management page fetches stats with the session list and displays them in the "Expired (last 24h)" and "Revoked (last 24h)" overview cards. Stats are refreshed after list load and after revoke actions.

**6. Session management UI (L2)**

- **Page**: `/admin/session-management` (already linked from Admin tile). Permission-gated with `admin.sessions.read`; revoke actions require `admin.sessions.revoke`.
- **Content**: Overview cards (active sessions, users with sessions, expired last 24h, revoked last 24h); table of active sessions (user email/name, userId, createdAt, expiresAt, last seen, IP, user-agent). Actions: Revoke one session; Revoke all sessions for user. Optional: filter by user (search or dropdown). Optional: "My sessions" view (filter by current user) so users can revoke their own sessions.

**7. Audit (stub then real)**

- **Stub**: Use existing `logAuditEvent` in L3 (currently console). Add event types: `session_list`, `session_revoke_one`, `session_revoke_user`. Include `user_id` (actor), `action`, `resource` (e.g. `session:{id}` or `user:{userId}`), `success`, `metadata` (e.g. sessionId, target userId, count).
- **Later**: When audit sink is implemented (ADR-0003), send these events to the sink; no change to call sites beyond possibly adding fields.

**8. Permissions**

- **admin.sessions.read** – View session management page and list sessions.
- **admin.sessions.revoke** – Revoke one session or all sessions for a user.

Assign to appropriate admin role (e.g. SUPER_ADMIN or Security) via SQL script; gate Session management tile on `admin.sessions.read`.

## Consequences

### Positive

- L3 can scale horizontally; sessions are shared and survive restarts.
- Admins can see active sessions and revoke them (single session or all for a user), improving security and support.
- Session store aligns with SAD: Redis as cache (L5b), L3 stateless, audit for security-sensitive actions.
- Same Redis instance as other caches keeps infrastructure simple.

### Negative

- L3 in-memory store: sessions not shared across instances; lost on restart. Mitigation: when needed, L4a session API + L5b will provide persistent store.
- When L4a uses Redis for sessions: Redis must be secured (TLS, access control); L4a holds the Redis connection, not L3.

### Neutral

- L3 has no Redis dependency. Redis connection and access key live in L4a (and L4b, L5d) only, per SAD §5.3.

---

## Implementation order (step-by-step)

Implementation follows this order so the UI can be built against stubbed APIs, then wired to the real store and admin routes.

1. **Permissions and types (L4a/DB + L2/L3)**  
   Add `admin.sessions.read` and `admin.sessions.revoke` in DB; add session list/revoke types in L2 API types; extend L3 audit stub with `session_list`, `session_revoke_one`, `session_revoke_user`.

2. **Frontend: Session management page (L2)**  
   Build `/admin/session-management`: permission gate (`admin.sessions.read`), table (columns: user, email, createdAt, expiresAt, actions); revoke-one and revoke-all-for-user buttons; call L3 admin session APIs (stubbed responses until step 4). Gate Session management tile on `admin.sessions.read`.

3. **L3 admin session routes (stubbed)**  
   Implement `GET /api/admin/sessions` and `DELETE /api/admin/sessions/:sessionId`, `DELETE /api/admin/sessions/user/:userId` that return stub data / 204, and call `logAuditEvent` for revoke actions. Use in-memory store only for "list" (read from current in-memory Map) so the page works end-to-end with current store.

4. **Redis session store (L4a when implemented)**  
   L4a connects to L5b and implements session store (key design as above); L4a exposes internal session API; L3 calls L4a for session operations. Until then, L3 uses in-memory store only.

5. **Wire session management to real store**  
   Ensure list and revoke use the same store as auth (memory or Redis); add optional "My sessions" filter and any UI polish.

6. **Session stats (revoked / expired last 24h)**  
   L4a records revoke events in Redis when sessions are deleted; exposes GET /internal/sessions/stats. L3 exposes GET /api/admin/sessions/stats (proxies to L4a when using L4a store). Frontend session management page fetches and displays these counts in the overview cards. Expired count remains 0 unless optional expiry logging (e.g. scheduled job) is added later.

---

## Department / tag creation and user tagging (in accordance with SAD)

Where to implement “tag” (department) creation, tagging (assigning users to departments), and the user management table changes:

- **Tag creation module**: Implement in **L4a** (entity: Department CRUD already exists via GET /departments etc.). Expose admin routes in **L3** for create/update/delete department if not already present. Frontend: add a **Department management** page (e.g. `/admin/department-management` or under Admin) for listing, creating, and editing departments (name, code, optional parent). Per SAD, L4a owns RBAC and organisational data; L3 is the gateway and admin API.

- **Tagging module**: Implement **in user management**. Assigning users to department(s) is an attribute of the user. In **L4a**, the User entity (or user–department association) stores department_id(s). In **L3**, admin user routes (e.g. PATCH /api/admin/users/:id) accept department. In the frontend **User management** page, the user edit form (and create form if applicable) includes a department field (single or multi-select). So “tagging” is done in the same place as role assignment: the user edit screen.

- **User management table**: Add a **Department** column to the user list table (e.g. “Department” or “Departments”). The value is resolved from the user’s department_id(s) (e.g. department name from GET /departments). No separate “tagging” table is required; the upend is the existing user management table plus the department field in the user create/edit form and in the list columns.

This keeps a single place where “who is in which department” is set (user management), aligns with the SAD (L4a = app services and RBAC, L3 = gateway, L2 = admin UI), and avoids duplicating assignment logic.
