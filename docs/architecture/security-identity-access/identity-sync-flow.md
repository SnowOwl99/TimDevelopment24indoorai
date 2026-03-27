# Identity Sync Flow with Microsoft Graph API

## Overview

This document describes how user identity is synchronized from Microsoft Entra ID to the application database, including fetching user profile data (department, job title) from Microsoft Graph API.

## Architecture Decision

**L3 Gateway calls Microsoft Graph API** as part of its identity responsibilities per SAD:
- L3 Gateway is responsible for all identity/authentication operations
- Microsoft Graph API is part of the Entra/identity ecosystem
- This keeps identity operations centralized in L3, not scattered across services

## Complete Flow

```
┌─────┐         ┌─────┐         ┌──────────┐         ┌─────┐         ┌─────┐
│ L2  │         │ L3  │         │ Graph    │         │ L4a │         │ L5a │
│     │         │     │         │ API      │         │     │         │     │
└─────┘         └─────┘         └──────────┘         └─────┘         └─────┘
  │               │               │                   │               │
  │ 1. MSAL Login │               │                   │               │
  │──────────────>│               │                   │               │
  │               │               │                   │               │
  │ 2. idToken +  │               │                   │               │
  │    accessToken│               │                   │               │
  │<──────────────│               │                   │               │
  │               │               │                   │               │
  │ 3. POST /auth/exchange        │                   │               │
  │    {idToken, accessToken}     │                   │               │
  │──────────────>│               │                   │               │
  │               │               │                   │               │
  │               │ 4. Validate idToken (JWKS)        │               │
  │               │    Extract: oid, email, groups   │               │
  │               │               │                   │               │
  │               │ 5. GET /v1.0/me                  │               │
  │               │    ?$select=department,jobTitle   │               │
  │               │    Authorization: Bearer {accessToken}│           │
  │               │──────────────>│                   │               │
  │               │               │                   │               │
  │               │ 6. User Profile                  │               │
  │               │    {department, jobTitle, ...}   │               │
  │               │<──────────────│                   │               │
  │               │               │                   │               │
  │               │ 7. POST /internal/identity/sync  │               │
  │               │    X-Internal-Token: {s2s_token} │               │
  │               │    {entra: {                      │               │
  │               │      object_id, email, groups,    │               │
  │               │      department, job_title        │               │
  │               │    }}                             │               │
  │               │──────────────────────────────────>│               │
  │               │               │                   │               │
  │               │               │ 8. Upsert User     │               │
  │               │               │    Store: email,   │               │
  │               │               │    display_name,   │               │
  │               │               │    department,     │               │
  │               │               │    job_title      │               │
  │               │               │───────────────────>│               │
  │               │               │                   │               │
  │               │               │ 9. Sync Entra Groups│              │
  │               │               │───────────────────>│               │
  │               │               │                   │               │
  │               │               │ 10. Resolve Roles  │               │
  │               │               │     (from groups + direct)│        │
  │               │               │<───────────────────│               │
  │               │               │                   │               │
  │               │               │ 11. Resolve Permissions│           │
  │               │               │      Merge Scopes │               │
  │               │               │                   │               │
  │               │ 12. AccessProfile                │               │
  │               │     {user: {department, job_title},│            │
  │               │      roles, permissions, scope}   │               │
  │               │<──────────────────────────────────│               │
  │               │               │                   │               │
  │               │ 13. Create Session                │               │
  │               │      Store AccessProfile         │               │
  │               │               │                   │               │
  │ 14. Session Cookie + AccessProfile                │               │
  │<──────────────│               │                   │               │
```

## Step-by-Step Details

### Step 1-3: Frontend Login
- User logs in via MSAL (Microsoft Authentication Library)
- MSAL redirects to Microsoft Entra ID
- Entra ID returns `idToken` (for authentication) and `accessToken` (for Graph API)
- Frontend sends both tokens to L3 Gateway: `POST /auth/exchange`

### Step 4: Token Validation (L3)
- L3 Gateway validates `idToken` using JWKS (JSON Web Key Set)
- Extracts claims: `oid`, `email`, `groups`, `tid`, etc.
- This is **L3's exclusive responsibility** per SAD

### Step 5-6: Microsoft Graph API Call (L3)
- L3 Gateway uses `accessToken` to call Microsoft Graph API
- Endpoint: `GET https://graph.microsoft.com/v1.0/me?$select=department,jobTitle,displayName`
- Graph API returns user profile with `department` and `jobTitle`
- **Why L3?** This is an identity operation, which is L3's responsibility per SAD

**Error Handling:**
- If Graph API fails, L3 falls back to token claims (if available)
- Login continues even if Graph API is unavailable (best-effort sync)
- Errors are logged but don't block authentication

### Step 7: Identity Sync Request (L3 → L4a)
- L3 Gateway calls L4a: `POST /internal/identity/sync`
- Includes S2S token: `X-Internal-Token` header
- Request includes:
  - Entra identity data (from token)
  - Graph API data (department, jobTitle)
  - Request context (correlation ID, IP, user agent)

### Step 8-9: User Upsert and Group Sync (L4a → L5a)
- L4a upserts user in database:
  - Creates new user if doesn't exist
  - Updates existing user if fields changed
  - **Stores `department` and `jobTitle` in `um.Users` table**
- L4a syncs Entra group membership

### Step 10-11: Role and Permission Resolution (L4a)
- L4a resolves effective roles:
  - Direct roles (from `um.UserRoles`)
  - Group-based roles (from `um.EntraGroupRoleMap`)
- L4a resolves effective permissions (from roles)
- L4a merges scopes (geographic/organizational restrictions)

### Step 12: AccessProfile Response (L4a → L3)
- L4a returns `AccessProfile` with:
  - User info (including `department`, optional `departments`, and `job_title`)
  - Effective roles
  - Effective permissions
  - Merged scope
- **Multi-department access:** When a user has roles in more than one department (e.g. head of operations who leads Facilities, Operations, and HR), L4a sets `user.departments` to the list of department display names they may access. The frontend uses this list for department-based route access; normal users have a single department and no `departments` list.

### Step 13-14: Session Creation (L3 → L2)
- L3 Gateway creates session with `AccessProfile`
- Sets session cookie (`sessionId`)
- Returns session info and `AccessProfile` to frontend

## Data Persistence

### Database Schema
```sql
-- um.Users table
CREATE TABLE um.Users (
    UserId UNIQUEIDENTIFIER PRIMARY KEY,
    EntraObjectId UNIQUEIDENTIFIER UNIQUE NOT NULL,
    Email NVARCHAR(320) UNIQUE NOT NULL,
    DisplayName NVARCHAR(200) NULL,
    Department NVARCHAR(200) NULL,      -- From Graph API
    JobTitle NVARCHAR(200) NULL,         -- From Graph API
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME2 NOT NULL,
    UpdatedAt DATETIME2 NOT NULL,
    LastLoginAt DATETIME2 NULL
);
```

### Update Behavior
- **First Login:** Creates new user record with Graph data
- **Subsequent Logins:** Updates `department` and `jobTitle` if changed in Entra ID
- **Always Updates:** `LastLoginAt` timestamp

## Microsoft Graph API Requirements

### Required Scope
- `User.Read` - Required to read user profile from Graph API

### Frontend MSAL Configuration
```typescript
// L2_frontend/src/lib/auth/msalConfig.ts
export const loginRequest = {
  scopes: ['openid', 'profile', 'email', 'User.Read'], // User.Read for Graph API
};
```

### Graph API Endpoint
```
GET https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,department,jobTitle
Authorization: Bearer {accessToken}
```

## Error Handling

### Graph API Unavailable
- **Behavior:** Login continues, uses token claims as fallback
- **Logging:** Warning logged, not treated as critical error
- **User Experience:** User can still log in, but department/jobTitle may be missing

### Graph API Returns Empty Data
- **Behavior:** Uses `undefined` for missing fields
- **Database:** Stores `NULL` in database (fields are nullable)
- **AccessProfile:** Includes `null` for missing fields

### Access Token Missing
- **Behavior:** Skips Graph API call, uses token claims only
- **Logging:** Info logged (not all flows may have access token)

## Security Considerations

1. **Token Validation:** L3 validates `idToken` before using `accessToken`
2. **Scope Validation:** Graph API validates `accessToken` has `User.Read` scope
3. **S2S Authentication:** L3 → L4a uses hashed token authentication
4. **Audit Logging:** All identity sync operations are audited
5. **Error Handling:** Failures don't expose sensitive information

## Benefits of This Approach

1. **Follows SAD:** L3 handles all identity operations
2. **Reliable Data:** Graph API is more reliable than optional token claims
3. **Automatic Sync:** Happens on every login automatically
4. **Persistent Storage:** Data is stored in database for role assignment logic
5. **Fallback Support:** Works even if Graph API is unavailable

## Related Documentation

- [RBAC Flow](./rbac-flow.md) - Complete RBAC authentication and authorization flow
- [Inter-Service Authentication](./inter-service-auth.md) - S2S token authentication
- [System Architecture Design](../SAD.md) - Layer responsibilities and principles
- [Routing Policy](../core-boundary/routing-policy.md) - Request routing and flow rules

