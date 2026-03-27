# Venue Management & Scope Assignment Implementation

## Overview

Before implementing scope filtering for the Staff Insights dashboard, we need to build a venue management system that allows administrators to:
1. View all venues/offices (from `workforce.Offices`)
2. Assign venues to users/roles (via scope in `um.UserRoles.ScopeJson`)
3. Manage venue access permissions

## Current State

### Existing Infrastructure

1. **Venues/Offices Table**: `workforce.Offices`
   - `OfficeId` (UNIQUEIDENTIFIER) - Primary key
   - `Name` (NVARCHAR(200)) - Venue name
   - `AccountantId` (NVARCHAR(100)) - External ID
   - Already synced from Nostradamus API via L5d workers

2. **Scope System**: `um.UserRoles.ScopeJson`
   - Stores scope as JSON string: `{"venues": ["venue-id-1", "venue-id-2"], "countries": [...], "regions": [...]}`
   - Scope is merged from all user's roles via `ScopeService.merge_scopes()`

3. **Scope Model**: `Scope` (Pydantic)
   ```python
   class Scope(BaseModel):
       countries: Optional[List[str]]
       regions: Optional[List[str]]
       venues: Optional[List[str]]  # List of venue identifiers
       all: Optional[bool]  # Full access flag
   ```

## Design Decisions

### Venue Identifier Format

**Decision**: Use `OfficeId` (UUID) as venue identifier in scope, not `Name`

**Rationale**:
- `OfficeId` is stable and unique (primary key)
- `Name` can change (e.g., "HQ" → "Headquarters")
- UUIDs are more reliable for filtering and lookups
- Matches the foreign key relationships in workforce tables

**Implementation**:
- Scope will store: `{"venues": ["<OfficeId-UUID-1>", "<OfficeId-UUID-2>"]}`
- When displaying in UI, we'll join with `workforce.Offices` to show names

## Implementation Plan

### Phase 1: Venue Management API (L4a)

**Location**: `L4_services/L4a_app_services/app/api/v1/admin/venues.py` (new file)

**Endpoints**:

#### 1.1 List All Venues
```
GET /internal/admin/venues
Query Params:
  - search?: string (filter by name)
  - limit?: number
  - offset?: number
```

**Response**:
```typescript
{
  venues: Array<{
    officeId: string;  // UUID
    name: string;
    accountantId?: string;
    lastSyncedAt: string;
  }>;
  total: number;
}
```

**Responsibilities**:
- Query `workforce.Offices` table
- Filter by name if `search` provided
- Return paginated results
- **No permission check needed** (internal endpoint, L3 will handle auth)

#### 1.2 Get Venue by ID
```
GET /internal/admin/venues/:officeId
```

**Response**:
```typescript
{
  officeId: string;
  name: string;
  accountantId?: string;
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
}
```

### Phase 2: Scope Assignment API (L4a)

**Location**: `L4_services/L4a_app_services/app/api/v1/admin/scope.py` (new file)

**Endpoints**:

#### 2.1 Get User's Scope
```
GET /internal/admin/users/:userId/scope
```

**Response**:
```typescript
{
  userId: string;
  scope: {
    venues: string[];  // Array of OfficeId UUIDs
    countries?: string[];
    regions?: string[];
    all?: boolean;
  } | null;
  roleScopes: Array<{
    roleId: number;
    roleKey: string;
    scope: Scope | null;
  }>;
}
```

**Responsibilities**:
- Query `um.UserRoles` for user
- Parse `ScopeJson` from each role
- Merge scopes using `ScopeService.merge_scopes()`
- Return merged scope + individual role scopes

#### 2.2 Update User's Role Scope
```
PUT /internal/admin/users/:userId/roles/:roleId/scope
Body: {
  scope: {
    venues?: string[];
    countries?: string[];
    regions?: string[];
    all?: boolean;
  }
}
```

**Responsibilities**:
- Update `um.UserRoles.ScopeJson` for specific user+role
- Validate scope format
- Validate venue IDs exist in `workforce.Offices`
- Return updated scope

#### 2.3 Get Role's Default Scope
```
GET /internal/admin/roles/:roleId/scope
```

**Response**:
```typescript
{
  roleId: number;
  roleKey: string;
  defaultScope: Scope | null;  // Scope from EntraGroupRoleMap or default
}
```

#### 2.4 Update Role's Default Scope
```
PUT /internal/admin/roles/:roleId/scope
Body: {
  scope: {
    venues?: string[];
    countries?: string[];
    regions?: string[];
    all?: boolean;
  }
}
```

**Responsibilities**:
- Update default scope for role (stored in `um.EntraGroupRoleMap.ScopeJson` or new table)
- Apply to all users with this role (if no user-specific scope)

### Phase 3: L3 Gateway Routes

**Location**: `L3_gateway/src/routes/admin.routes.ts` (add to existing)

**Routes**:

```typescript
// Venue management
router.get('/api/admin/venues',
  sessionAuth,
  requirePermission('admin.venues.read'),
  handleGetVenues
);

router.get('/api/admin/venues/:officeId',
  sessionAuth,
  requirePermission('admin.venues.read'),
  handleGetVenue
);

// Scope management
router.get('/api/admin/users/:userId/scope',
  sessionAuth,
  requirePermission('admin.users.read'),  // or 'admin.scope.read'
  handleGetUserScope
);

router.put('/api/admin/users/:userId/roles/:roleId/scope',
  sessionAuth,
  requirePermission('admin.users.update'),  // or 'admin.scope.update'
  handleUpdateUserRoleScope
);

router.get('/api/admin/roles/:roleId/scope',
  sessionAuth,
  requirePermission('admin.roles.read'),
  handleGetRoleScope
);

router.put('/api/admin/roles/:roleId/scope',
  sessionAuth,
  requirePermission('admin.roles.update'),
  handleUpdateRoleScope
);
```

**Handlers** (`L3_gateway/src/handlers/admin.handler.ts`):

**Responsibilities**:
1. **Permission Check**: Already done by middleware
2. **Forward to L4a**: Call L4a with S2S authentication
3. **Scope Filtering**: For venue list, filter by user's own scope (users can only see venues they have access to)
4. **Return to L2**: Send data to frontend

### Phase 4: Frontend UI Components

**Location**: `L2_frontend/src/app/admin/venues/` (new directory)

#### 4.1 Venues List Page
**File**: `L2_frontend/src/app/admin/venues/page.tsx`

**Features**:
- Table of all venues (OfficeId, Name, AccountantId, Last Synced)
- Search/filter by name
- Pagination
- Link to venue detail page

#### 4.2 Venue Detail Page
**File**: `L2_frontend/src/app/admin/venues/[officeId]/page.tsx`

**Features**:
- Display venue details
- Show users/roles with access to this venue
- Link to edit scope assignments

#### 4.3 User Scope Management Page
**File**: `L2_frontend/src/app/admin/users/[userId]/scope/page.tsx`

**Features**:
- Display user's merged scope (all venues they can access)
- List of roles with individual scopes
- Edit scope for each role
- Multi-select venue picker (with search)
- Visual indication of merged scope vs role-specific scope

#### 4.4 Role Scope Management Page
**File**: `L2_frontend/src/app/admin/roles/[roleId]/scope/page.tsx`

**Features**:
- Display role's default scope
- Edit default scope
- Multi-select venue picker
- Show all users affected by this role's scope

### Phase 5: Database Schema Updates

**No new tables needed**, but we should add:

1. **Index on `um.UserRoles.ScopeJson`** (for faster lookups):
   ```sql
   CREATE NONCLUSTERED INDEX IX_UserRoles_ScopeJson 
   ON um.UserRoles (ScopeJson) 
   WHERE ScopeJson IS NOT NULL;
   ```

2. **Check constraint** to validate ScopeJson format (optional):
   ```sql
   ALTER TABLE um.UserRoles
   ADD CONSTRAINT CK_UserRoles_ScopeJson_Valid
   CHECK (
     ScopeJson IS NULL OR
     (ISJSON(ScopeJson) = 1 AND 
      JSON_VALUE(ScopeJson, '$.venues') IS NOT NULL OR
      JSON_VALUE(ScopeJson, '$.countries') IS NOT NULL OR
      JSON_VALUE(ScopeJson, '$.regions') IS NOT NULL OR
      JSON_VALUE(ScopeJson, '$.all') = 'true')
   );
   ```

### Phase 6: Permissions

**New Permissions to Create**:

```sql
-- Venue management permissions
INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description)
VALUES 
  ('admin.venues.read', 'venues', 'read', 'View venues/offices'),
  ('admin.venues.update', 'venues', 'update', 'Update venue information'),
  ('admin.scope.read', 'scope', 'read', 'View user/role scope assignments'),
  ('admin.scope.update', 'scope', 'update', 'Update user/role scope assignments');
```

**Assign to Roles**:
- `ADMIN` role: All permissions
- `OPS_MANAGER` role: `admin.venues.read`, `admin.scope.read` (view only)
- `HR_MANAGER` role: `admin.venues.read`, `admin.scope.read`, `admin.scope.update` (can assign venues)

## Data Flow for Scope Assignment

```
┌─────┐         ┌─────┐         ┌─────┐         ┌─────┐
│ L2  │         │ L3  │         │ L4a │         │ L5a │
└─────┘         └─────┘         └─────┘         └─────┘
  │               │               │               │
  │ 1. PUT /api/admin/users/:id/roles/:roleId/scope
  │    { scope: { venues: ["uuid1", "uuid2"] } }
  │──────────────>│               │               │
  │               │               │               │
  │               │ 2. Validate Permission        │
  │               │    'admin.scope.update'       │
  │               │               │               │
  │               │ 3. PUT /internal/admin/users/:id/roles/:roleId/scope
  │               │──────────────>│               │
  │               │               │               │
  │               │               │ 4. Validate venue IDs
  │               │               │    Query workforce.Offices
  │               │               │──────────────>│
  │               │               │               │
  │               │               │ 5. Update um.UserRoles.ScopeJson
  │               │               │    WHERE UserId = :id AND RoleId = :roleId
  │               │               │──────────────>│
  │               │               │               │
  │               │               │ 6. Return updated scope
  │               │               │<──────────────│
  │               │               │               │
  │               │ 7. Return success            │
  │               │<──────────────│               │
  │               │               │               │
  │ 8. Refresh UI                                │
  │<──────────────│               │               │
  │               │               │               │
```

## Scope Filtering Implementation

Once venue management is in place, scope filtering in L3 Gateway will work as follows:

```typescript
// In workforce handler
export async function handleGetEmployees(
  req: Request,
  res: Response
): Promise<void> {
  // Forward to L4a
  const employees = await l4aClient.getEmployees();
  
  // Filter by user's scope
  const userScope = req.user.accessProfile.scope;
  const filteredEmployees = employees.filter(emp => {
    if (!userScope || userScope.all === true) {
      return true;  // Full access
    }
    
    // Check if employee's office is in user's venue scope
    if (userScope.venues && userScope.venues.length > 0) {
      return emp.officeId && userScope.venues.includes(emp.officeId);
    }
    
    return true;  // No venue restriction
  });
  
  res.json(filteredEmployees);
}
```

## Summary

**What We're Building**:
1. ✅ Venue list API (L4a) - Read from `workforce.Offices`
2. ✅ Scope assignment API (L4a) - Update `um.UserRoles.ScopeJson`
3. ✅ L3 Gateway routes - With permission checks
4. ✅ Frontend UI - Venue management and scope assignment pages
5. ✅ Permissions - `admin.venues.*` and `admin.scope.*`

**Key Design Decisions**:
- Use `OfficeId` (UUID) as venue identifier in scope
- Store scope as JSON in `um.UserRoles.ScopeJson`
- Merge scopes from all roles (already implemented)
- Filter data at L3 Gateway based on merged scope

**Next Steps After This**:
1. Implement venue management APIs
2. Build frontend UI for venue/scope management
3. Test scope assignment and filtering
4. Then implement Staff Insights dashboard with scope filtering

