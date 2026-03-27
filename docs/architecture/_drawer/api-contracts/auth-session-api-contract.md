# Auth and Session API Contract

Derived from:

- `L3_gateway/src/routes/auth.routes.ts`
- `L3_gateway/src/routes/admin.routes.ts` (session admin)
- `L3_gateway/src/auth/exchange-handler.ts`
- `L3_gateway/src/auth/session-manager.ts`
- `L4_services/L4a_app_services/app/api/v1/internal/sessions.py`

## Contract Scope

This contract spans three related surfaces:

1. Public auth/session routes: `/auth/*`
2. Convenience alias: `/api/me`
3. Admin session operations: `/api/admin/sessions*`

It also documents the internal L3 -> L4a session store API used when `SESSION_STORE_PROVIDER=l4a`.

## Public Auth Routes

| Route | Method | Auth required | Purpose |
|---|---|---|---|
| `/auth/exchange` | POST | No session cookie required | Validate Entra token, sync identity via L4a, create session cookie |
| `/auth/logout` | POST | No (idempotent) | Invalidate session if present and always clear cookie |
| `/auth/me` | GET | Yes (`sessionAuth`) | Return current user + full access profile |
| `/auth/debug` | GET | No, but dev-only | Cookie/session diagnostics (`NODE_ENV=development`) |

### `/auth/exchange` request/response

Request body:

```json
{
  "idToken": "<entra-id-token>",
  "accessToken": "<optional-graph-token>"
}
```

Successful response includes user summary, `sessionId`, and `accessProfile`.

## `/api/me` Alias

- `GET /api/me` mirrors `/auth/me` payload.
- Requires valid session cookie.

### `/auth/me` / `/api/me` response fields used by profile and permissions UI

The profile page consumes these `accessProfile` fields directly:

- `accessProfile.user.department` (Entra department)
- `accessProfile.user.departments[]` (app-department entitlements; multi-department support)
- `accessProfile.user.job_title`
- `accessProfile.roles[]` (`role_key`, `display_name`, `department_key`, `source`, `scope`)
- `accessProfile.permissions[]` (flattened permission keys, e.g. `roles.read`)

Important contract note:

- `accessProfile.permissions[]` is flattened and does **not** include role-per-permission mapping.
- Profile UI may fetch role definitions from `/api/admin/roles` to derive exact permission source roles.
- When role definition data is unavailable, UI should not claim exact derivation and should show a degraded-state message instead.

## Admin Session Routes

All require `sessionAuth`.

| Route | Method | Permission | Purpose |
|---|---|---|---|
| `/api/admin/sessions/stats` | GET | `admin.sessions.read` | Read revoke/expire counters (when L4a-backed store is enabled) |
| `/api/admin/sessions` | GET | `admin.sessions.read` | List sessions (`userId`, `limit`, `offset`) |
| `/api/admin/sessions/:sessionId` | GET | `admin.sessions.read` | Session detail |
| `/api/admin/sessions/user/:userId` | DELETE | `admin.sessions.revoke` | Revoke all sessions for a user |
| `/api/admin/sessions/:sessionId` | DELETE | `admin.sessions.revoke` | Revoke one session |

## Session Cookie Contract

- Cookie name: `sessionId`
- Flags:
  - `httpOnly: true`
  - `secure: true` in production, `false` in development
  - `sameSite: strict` in production, `lax` in development
  - `path: /`
- TTL: bounded by both configured session max-age and `accessProfile.expires_at`
- Renewal: session middleware renews on authenticated requests

## Internal Session Store API (L3 -> L4a)

Used only when `SESSION_STORE_PROVIDER=l4a`:

| L3 usage | L4 endpoint | Method | Notes |
|---|---|---|---|
| create | `/internal/sessions` | POST | body includes `session` + `ttl_seconds` |
| read one | `/internal/sessions/{session_id}` | GET | `404` if missing/expired |
| update/renew | `/internal/sessions/{session_id}` | PUT | enforces ID match |
| delete one | `/internal/sessions/{session_id}` | DELETE | revoke |
| list | `/internal/sessions` | GET | optional `user_id`, `limit`, `offset` |
| delete by user | `/internal/sessions/user/{user_id}` | DELETE | revoke all for user |
| stats | `/internal/sessions/stats` | GET | revoke/expire counters |

## Common Error Contract

- `400`: malformed request (for example missing `idToken` or invalid session payload)
- `401`: token validation failed or missing/invalid session cookie
- `403`: missing required admin permission
- `404`: session not found (admin detail / internal session API)
- `503`: identity/session dependency unavailable (`/auth/exchange` identity sync, missing Redis config in L4a session API)
- `500`: unhandled server error

Example (`/auth/exchange` when L4a identity sync is unavailable):

```json
{
  "error": "Identity service unavailable",
  "message": "Unable to sync user identity. Please try again later."
}
```
