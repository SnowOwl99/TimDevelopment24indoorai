# RBAC Flow and Three-Way Security Model

## Overview

The 24Indoor.AI platform implements Role-Based Access Control (RBAC) with a **three-way security enforcement model** to ensure comprehensive access control at every layer of the application stack.

## Three-Way Security Model

RBAC is enforced at three distinct layers:

### 1. Frontend Layer (L2) - UI Visibility Control
**Purpose:** Prevent users from seeing UI elements they don't have access to.

**Implementation:**
- L2 frontend receives `AccessProfile` from `GET /api/me`
- UI components check permissions before rendering
- Buttons, menu items, and entire pages are hidden based on role/permissions
- This is a **user experience optimization** - not a security boundary

**Status:** Partially implemented (key navigation/menu and some page-level controls are permission-gated; backend remains authoritative).

**Example:**
```typescript
// Frontend component
const { accessProfile } = useAuth();

if (accessProfile.permissions.some(p => p.permission_key === 'dashboards.create')) {
  return <CreateDashboardButton />;
}
```

---

### 2. Gateway Layer (L3) - Request Authorization
**Purpose:** Prevent unauthorized API requests from being forwarded to backend services.

**Implementation:**
- L3 receives request from L2
- L3 checks session and `AccessProfile`
- L3 validates required permission before forwarding to L4a/L4b
- Returns `403 Forbidden` if permission check fails
- This is a **security boundary** - unauthorized requests never reach backend

**Status:** Current implementation focus

**Example:**
```typescript
// L3 route with permission check
router.get('/api/dashboards',
  sessionAuth,
  requirePermission('dashboards.read'),
  handleGetDashboards
);
```

---

### 3. Data Scope Layer (L3) - Response Filtering
**Purpose:** Filter data returned from backend services based on user's scope (country/venue restrictions).

**Implementation:**
- L4a/L4b returns data to L3
- L3 checks `AccessProfile.scope` (countries, venues, regions)
- L3 filters response data to only include items within user's scope
- Returns filtered data to L2
- This ensures users only see data they're authorized to access

**Status:** To be implemented after request authorization

**Example:**
```typescript
// L3 handler filters data by scope
async function handleGetDashboards(req: Request, res: Response) {
  const dashboards = await l4aClient.getDashboards();
  const filtered = filterByScope(dashboards, req.user.accessProfile.scope);
  res.json(filtered);
}
```

---

## Complete RBAC Flow

### Authentication and Identity Sync

```
┌─────┐         ┌─────┐         ┌─────┐         ┌─────┐
│ L2  │         │ L3  │         │ L4a │         │ L5a │
└─────┘         └─────┘         └─────┘         └─────┘
  │               │               │               │
  │ 1. MSAL Login │               │               │
  │──────────────>│               │               │
  │               │               │               │
  │ 2. idToken    │               │               │
  │<──────────────│               │               │
  │               │               │               │
  │ 3. POST /auth/exchange        │               │
  │    {idToken, accessToken}     │               │
  │──────────────>│               │               │
  │               │               │               │
  │               │ 4. Validate Token (JWKS)      │
  │               │    Extract: oid, email, groups│
  │               │               │               │
  │               │ 5. Call Microsoft Graph API   │
  │               │    GET /v1.0/me              │
  │               │    (with accessToken)        │
  │               │──────────────>│               │
  │               │    (Graph API)               │
  │               │               │               │
  │               │ 6. Get: department, jobTitle │
  │               │<──────────────│               │
  │               │    (Graph API)               │
  │               │               │               │
  │               │ 7. POST /internal/identity/sync
  │               │    {entra: {...}, request_context: {...}}
  │               │    (includes Graph data)     │
  │               │──────────────>│               │
  │               │               │               │
  │               │               │ 8. Upsert User│
  │               │               │    (store department/jobTitle)│
  │               │               │    Sync Groups│
  │               │               │──────────────>│
  │               │               │               │
  │               │               │ 9. Resolve Roles│
  │               │               │    (from groups + direct)│
  │               │               │<──────────────│
  │               │               │               │
  │               │               │ 10. Resolve Permissions│
  │               │               │     Merge Scopes│
  │               │               │               │
  │               │ 11. AccessProfile             │
  │               │     {user, roles, permissions, scope}
  │               │     (user includes department/jobTitle)│
  │               │<──────────────│               │
  │               │               │               │
  │               │ 12. Create Session           │
  │               │      Store AccessProfile     │
  │               │               │               │
  │ 13. Session Cookie + User Info                │
  │<──────────────│               │               │
  │               │               │               │
```

### Request Authorization Flow

```
┌─────┐         ┌─────┐         ┌─────┐
│ L2  │         │ L3  │         │ L4a │
└─────┘         └─────┘         └─────┘
  │               │               │
  │ 1. GET /api/dashboards       │
  │    (with session cookie)     │
  │──────────────>│               │
  │               │               │
  │               │ 2. Validate Session│
  │               │    Get AccessProfile│
  │               │               │
  │               │ 3. Check Permission│
  │               │    'dashboards.read'│
  │               │    in AccessProfile.permissions│
  │               │               │
  │               │ 4. Permission OK?  │
  │               │    ┌───────────────┐│
  │               │    │ YES: Forward ││
  │               │    │ NO: 403      ││
  │               │    └───────────────┘│
  │               │               │
  │               │ 5. GET /dashboards │
  │               │──────────────>│
  │               │               │
  │               │ 6. Dashboards Data │
  │               │<──────────────│
  │               │               │
  │               │ 7. Filter by Scope│
  │               │    (country/venue)│
  │               │               │
  │ 8. Filtered Data              │
  │<──────────────│               │
  │               │               │
```

### Permission Check Details

**Permission Format:**
```
permission_key: "dashboards.read"
resource: "dashboards"
action: "read"
```

**Scope Format:**
```json
{
  "countries": ["NL", "DE"],
  "venues": ["Breda", "Eindhoven"],
  "regions": ["South"]
}
```

**Permission Check Logic:**
1. Check if `AccessProfile.permissions` contains required `permission_key`
2. If scope is required, validate that requested resource is within user's scope
3. Allow request if both checks pass

---

## AccessProfile Structure

```typescript
interface AccessProfile {
  user: {
    user_id: string;           // App user ID (UUID from L5a)
    entra_oid: string;          // Entra object ID
    email: string;
    display_name: string;
    is_active: boolean;
  };
  roles: Array<{
    role_key: string;           // e.g., "OPS_NL_MANAGER"
    display_name: string;
    department_key: string;     // e.g., "OPS_NL"
    source: "entra_group" | "direct";
    scope: Scope | null;
  }>;
  permissions: Array<{
    permission_key: string;     // e.g., "dashboards.read"
    resource: string;            // e.g., "dashboards"
    action: string;              // e.g., "read"
  }>;
  scope: {
    countries: string[];
    venues?: string[];
    regions?: string[];
  } | null;
  policy_version: string;       // e.g., "2026-01-21"
  computed_at: string;          // ISO timestamp
  expires_at: string;           // ISO timestamp
}
```

---

## Session Structure

```typescript
interface Session {
  sessionId: string;
  userId: string;               // App user_id (from L5a)
  entraOid: string;             // Entra object ID
  email: string;
  name: string;
  groups: string[];              // Entra group IDs (for reference)
  accessProfile: AccessProfile; // Full RBAC profile
  createdAt: Date;
  expiresAt: Date;              // Min of session TTL and AccessProfile.expires_at
}
```

---

## Error Handling

### L4a Unavailable During Login
- **Action:** Log error, create session without AccessProfile
- **Fallback:** Basic auth (user can log in but no RBAC)
- **Audit:** Log authentication failure

### Permission Check Fails
- **Action:** Return `403 Forbidden`
- **Audit:** Log permission denial event
- **Response:** `{ error: "Forbidden", message: "Insufficient permissions" }`

### AccessProfile Expired
- **Action:** Call L4a `GET /internal/identity/effective` to refresh
- **Update:** Refresh session with new AccessProfile
- **Continue:** Process request with updated profile

### Scope Filtering Returns Empty
- **Action:** Return empty array `[]` (not an error)
- **Audit:** Log scope filtering event (optional)

---

## Security Principles

1. **Defense in Depth:** Three layers of enforcement ensure unauthorized access is prevented even if one layer fails
2. **Principle of Least Privilege:** Users only see and access what their roles/permissions allow
3. **Scope-Based Filtering:** Data is filtered by country/venue restrictions at the gateway layer
4. **Audit Trail:** All permission checks and access denials are logged (stubbed for now)
5. **No Direct Database Access:** L3 never accesses L5a directly - all RBAC logic lives in L4a

---

## Implementation Status

- ✅ **L4a Identity Services:** Complete
- ✅ **L4a Identity Endpoints:** Complete
- ✅ **L3 Identity Client:** Complete (syncIdentity, getEffectiveIdentity)
- ✅ **L3 Exchange Handler Integration:** Complete (calls L4a, stores AccessProfile)
- ✅ **L3 Session Manager:** Complete (stores AccessProfile in session)
- ✅ **L3 Permission Middleware:** Complete (requirePermission, requireAnyPermission, requireAllPermissions)
- ✅ **L3 GET /auth/me Endpoint:** Complete (returns full AccessProfile)
- ✅ **L3 Audit Logging:** Stubbed (logAuditEvent function)
- ⏳ **L3 Scope Filtering:** To be implemented (helper functions ready)
- ✅ **L2 Frontend Permission Checks:** Implemented for key navigation and admin surfaces (including Facilities vs Ops ticketing entries)
- ✅ **Facilities/Ops Permission Split:** Separate permission namespaces active (`facilities-*` and `ops-facilities-ticketing.*`) with dedicated L3 route guards

---

## Related Documentation

- [Routing Policy](../core-boundary/routing-policy.md) - Service-to-service communication rules
- [Authentication Setup](./authentication-setup.md) - Entra ID configuration
- [Data Architecture](../data-scope-schema/data-architecture.md) - Database schema and relationships

