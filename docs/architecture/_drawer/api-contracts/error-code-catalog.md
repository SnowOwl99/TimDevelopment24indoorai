# Unified Error-Code Catalog (Current Implementation)

Derived from:

- `L3_gateway/src/types/errors.ts`
- `L3_gateway/src/clients/base-client.ts`
- `L3_gateway/src/middleware/session-auth.ts`
- `L3_gateway/src/middleware/permission-check.ts`
- L3 route-level `handleError` helpers
- L4a global exception handler (`app/main.py`)

## Purpose

Provide one place for current error semantics across domains.  
`code` is not guaranteed on every response today; many endpoints return only `error` and/or `message`.

## Normalized Error Code Set

| Code | Typical HTTP | Source | Notes |
|---|---|---|---|
| `BAD_REQUEST` | 400 | `BadRequestError` | Used where handlers throw typed bad-request errors |
| `UNAUTHORIZED` | 401 | `UnauthorizedError` | Available in shared error types |
| `FORBIDDEN` | 403 | `ForbiddenError` | Available in shared error types |
| `NOT_FOUND` | 404 | `NotFoundError` | Available in shared error types |
| `SERVICE_UNAVAILABLE` | 503 | `ServiceUnavailableError` | Emitted after retries/timeouts in `BaseClient` |
| `null` / omitted | varies | plain JSON errors in middleware/routes | Most current auth/permission and proxied errors |

## Response Shapes in Use

### Shape A: GatewayError payload

```json
{
  "error": "L4a App Services error: 503 Service Unavailable - ...",
  "code": "SERVICE_UNAVAILABLE"
}
```

### Shape B: Auth/permission middleware payload

```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: admin.job_control.read"
}
```

### Shape C: L4a FastAPI error payload (proxied context)

```json
{
  "detail": "internal_error",
  "correlationId": "corr-123"
}
```

## Domain Examples

### Auth / Session

- **401** (`/auth/exchange` invalid token):

```json
{
  "error": "Token validation failed",
  "message": "jwt expired"
}
```

- **401** (`sessionAuth` no cookie):

```json
{
  "error": "Unauthorized: No session cookie found"
}
```

- **503** (`/auth/exchange` L4a identity sync unavailable):

```json
{
  "error": "Identity service unavailable",
  "message": "Unable to sync user identity. Please try again later."
}
```

### UM/RBAC (Admin)

- **403** (permission denied):

```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: roles.read"
}
```

- **400** (invalid path parameter, for example role ID):

```json
{
  "error": "Invalid role ID"
}
```

### Kanban

- **400** (invalid stream ID in L3 route):

```json
{
  "error": "Invalid stream ID"
}
```

- **503** (missing kanban schema in L4a):

```json
{
  "error": "L4a App Services error: 503 Service Unavailable - Kanban schema or tables may be missing. Run docs/setup/create-kanban-schema.sql and create-kanban-permissions.sql against the App DB."
}
```

### Workforce

- **503** (L4b unavailable):

```json
{
  "detail": "Data Access service (L4b) unreachable. Check L4b is running and L4B_DATA_ACCESS_URL in L4a env.",
  "correlationId": "corr-123"
}
```

- **422** (`/workforce/dashboard/stats/result/{job_run_id}` failed/cancelled run):

```json
{
  "detail": "Job failed"
}
```

### Job Control

- **400/404/409/500** are all possible depending on run/schedule state and payload validity.
- L3 normally forwards downstream status/message through `GatewayError` responses.

Example conflict-style response shape:

```json
{
  "error": "L4a App Services error: 409 Conflict - Job cannot be cancelled from current status",
  "code": null
}
```

## Implementation Gap to Track

- Error payloads are not yet fully normalized across all routes.
- Recommend converging to one stable envelope:
  - `error_code` (required),
  - `message` (required),
  - `details` (optional),
  - `correlation_id` (optional but preferred for downstream failures).
