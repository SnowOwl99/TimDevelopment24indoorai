# Centralized Venue Management System

## Overview

Instead of directly using `workforce.Offices.OfficeId` as venue identifiers, we'll create a **centralized venue management system** that:
1. Maintains a master venue registry (`um.Venues`)
2. Maps venues from different source systems (Nostradamus, Chief IT DB) to centralized venue IDs
3. Supports venue-level role assignments (RM/VM roles per venue)
4. Provides a stable abstraction layer for scope management

## Architecture

### Database Schema

#### 1. Centralized Venues Table (`um.Venues`)

```sql
CREATE TABLE um.Venues (
    VenueId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    Name NVARCHAR(200) NOT NULL,
    Code NVARCHAR(50) NULL,  -- Short code (e.g., "HQ", "AMS")
    CountryCode NVARCHAR(2) NULL,  -- ISO country code (e.g., "NL", "DE")
    Region NVARCHAR(100) NULL,  -- Region name (e.g., "North", "South")
    IsActive BIT NOT NULL DEFAULT 1,
    Description NVARCHAR(500) NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    
    CONSTRAINT UQ_Venues_Name UNIQUE (Name),
    CONSTRAINT UQ_Venues_Code UNIQUE (Code) WHERE Code IS NOT NULL
);
```

**Purpose**: Master registry of all venues in the system, independent of source systems.

#### 2. Venue Mappings Table (`um.VenueMappings`)

```sql
CREATE TABLE um.VenueMappings (
    MappingId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    VenueId UNIQUEIDENTIFIER NOT NULL,
    SourceSystem NVARCHAR(50) NOT NULL,  -- 'nostradamus', 'chief_it', etc.
    SourceVenueId NVARCHAR(200) NOT NULL,  -- ID from source system (can be UUID or string)
    SourceVenueName NVARCHAR(200) NULL,  -- Name from source system (for reference)
    IsPrimary BIT NOT NULL DEFAULT 0,  -- Primary mapping for this source system
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    
    CONSTRAINT FK_VenueMappings_VenueId 
        FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
    
    -- Ensure one primary mapping per source system per venue
    CONSTRAINT UQ_VenueMappings_SourceSystem_SourceVenueId 
        UNIQUE (SourceSystem, SourceVenueId),
    
    -- Ensure one primary mapping per venue per source system
    CONSTRAINT CK_VenueMappings_OnePrimaryPerSource 
        CHECK (
            IsPrimary = 0 OR 
            (SELECT COUNT(*) FROM um.VenueMappings vm2 
             WHERE vm2.VenueId = VenueMappings.VenueId 
             AND vm2.SourceSystem = VenueMappings.SourceSystem 
             AND vm2.IsPrimary = 1) <= 1
        )
);
```

**Purpose**: Maps venues from different source systems to centralized venue IDs.

**Example**:
```
VenueId: abc-123 (Centralized "HQ Amsterdam")
├─ Mapping: SourceSystem='nostradamus', SourceVenueId='7ADE73EE-DDCD-4668-82D0-2EACB56CBF64', IsPrimary=1
└─ Mapping: SourceSystem='chief_it', SourceVenueId='HQ-AMS-001', IsPrimary=1
```

#### 3. Venue Roles Table (`um.VenueRoles`)

```sql
CREATE TABLE um.VenueRoles (
    VenueRoleId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    VenueId UNIQUEIDENTIFIER NOT NULL,
    RoleId INT NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    
    CONSTRAINT FK_VenueRoles_VenueId 
        FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
    CONSTRAINT FK_VenueRoles_RoleId 
        FOREIGN KEY (RoleId) REFERENCES um.Roles(RoleId),
    
    CONSTRAINT UQ_VenueRoles_VenueId_RoleId 
        UNIQUE (VenueId, RoleId)
);
```

**Purpose**: Assigns roles to specific venues (e.g., "Venue Manager" role for Venue X).

**Use Cases**:
- Venue Manager (VM) role for specific venue
- Regional Manager (RM) role for venues in a region
- Operations Manager role for specific venue

#### 4. User Venue Roles Table (`um.UserVenueRoles`)

```sql
CREATE TABLE um.UserVenueRoles (
    UserVenueRoleId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    UserId UNIQUEIDENTIFIER NOT NULL,
    VenueId UNIQUEIDENTIFIER NOT NULL,
    RoleId INT NOT NULL,
    AssignedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    AssignedByUserId UNIQUEIDENTIFIER NULL,
    
    CONSTRAINT FK_UserVenueRoles_UserId 
        FOREIGN KEY (UserId) REFERENCES um.Users(UserId) ON DELETE CASCADE,
    CONSTRAINT FK_UserVenueRoles_VenueId 
        FOREIGN KEY (VenueId) REFERENCES um.Venues(VenueId) ON DELETE CASCADE,
    CONSTRAINT FK_UserVenueRoles_RoleId 
        FOREIGN KEY (RoleId) REFERENCES um.Roles(RoleId),
    CONSTRAINT FK_UserVenueRoles_AssignedByUserId 
        FOREIGN KEY (AssignedByUserId) REFERENCES um.Users(UserId),
    
    CONSTRAINT UQ_UserVenueRoles_UserId_VenueId_RoleId 
        UNIQUE (UserId, VenueId, RoleId)
);
```

**Purpose**: Assigns users to specific venue+role combinations (e.g., "User X is Venue Manager for Venue Y").

**Alternative Approach**: Instead of a separate table, we could store this in `um.UserRoles.ScopeJson` with venue-specific role assignments. But a dedicated table is cleaner for:
- Querying "who manages venue X?"
- Querying "which venues does user Y manage?"
- Venue-level permissions

## Scope Resolution Flow

### Current Scope (from `um.UserRoles.ScopeJson`)

```json
{
  "venues": ["venue-uuid-1", "venue-uuid-2"],
  "countries": ["NL", "DE"],
  "regions": ["North"],
  "all": false
}
```

### Enhanced Scope Resolution

When resolving a user's scope, we need to:

1. **Merge scopes from `um.UserRoles`** (existing logic)
2. **Add venues from `um.UserVenueRoles`** (user has role at specific venue)
3. **Add venues from role's venue assignments** (role is assigned to venue via `um.VenueRoles`)

**New Scope Resolution Logic**:

```python
def resolve_user_scope(db: Session, user_id: UUID) -> Scope:
    # 1. Get scopes from UserRoles (existing)
    user_roles = db.query(UserRole).filter(UserRole.user_id == user_id).all()
    role_scopes = [parse_scope_json(ur.scope_json) for ur in user_roles if ur.scope_json]
    merged_scope = ScopeService.merge_scopes(role_scopes)
    
    # 2. Get venues from UserVenueRoles (user has role at specific venue)
    user_venue_roles = db.query(UserVenueRole).filter(
        UserVenueRole.user_id == user_id
    ).all()
    venue_ids_from_assignments = [uvr.venue_id for uvr in user_venue_roles]
    
    # 3. Get venues from role's venue assignments (role is assigned to venue)
    role_ids = [ur.role_id for ur in user_roles]
    venue_roles = db.query(VenueRole).filter(
        VenueRole.role_id.in_(role_ids),
        VenueRole.is_active == True
    ).all()
    venue_ids_from_role_assignments = [vr.venue_id for vr in venue_roles]
    
    # 4. Merge all venue IDs
    all_venue_ids = set()
    if merged_scope and merged_scope.venues:
        all_venue_ids.update(merged_scope.venues)
    all_venue_ids.update(venue_ids_from_assignments)
    all_venue_ids.update(venue_ids_from_role_assignments)
    
    # 5. Return merged scope
    return Scope(
        venues=sorted(list(all_venue_ids)) if all_venue_ids else None,
        countries=merged_scope.countries if merged_scope else None,
        regions=merged_scope.regions if merged_scope else None,
        all=merged_scope.all if merged_scope else False,
    )
```

## Data Flow: Venue Sync

### Initial Venue Creation from Nostradamus

When `workforce.sync.offices` runs:

1. **L5d Worker** syncs offices from Nostradamus → `workforce.Offices`
2. **New Job**: `workforce.sync.venues` (or part of offices sync)
   - For each office in `workforce.Offices`:
     - Check if mapping exists in `um.VenueMappings` (SourceSystem='nostradamus', SourceVenueId=OfficeId)
     - If not, create:
       - New venue in `um.Venues` (Name from office, Country/Region if available)
       - Mapping in `um.VenueMappings` (link to centralized VenueId)

### Future: Chief IT DB Integration

When Chief IT DB is integrated:

1. **L4b** fetches venues from Chief IT DB
2. **L4a** creates/updates venues:
   - Check if venue exists in `um.Venues` (by name or code)
   - If exists, create mapping in `um.VenueMappings` (SourceSystem='chief_it')
   - If not, create new venue + mapping

## API Design

### Venue Management APIs

#### 1. List Venues
```
GET /internal/admin/venues
Query: search?, country?, region?, is_active?, limit?, offset?
```

**Response**:
```typescript
{
  venues: Array<{
    venueId: string;  // Centralized UUID
    name: string;
    code?: string;
    countryCode?: string;
    region?: string;
    isActive: boolean;
    mappings: Array<{
      sourceSystem: string;
      sourceVenueId: string;
      sourceVenueName?: string;
      isPrimary: boolean;
    }>;
  }>;
  total: number;
}
```

#### 2. Create/Update Venue
```
POST /internal/admin/venues
PUT /internal/admin/venues/:venueId
```

#### 3. Create Venue Mapping
```
POST /internal/admin/venues/:venueId/mappings
Body: {
  sourceSystem: string;
  sourceVenueId: string;
  sourceVenueName?: string;
  isPrimary?: boolean;
}
```

#### 4. Assign Role to Venue
```
POST /internal/admin/venues/:venueId/roles
Body: {
  roleId: number;
}
```

#### 5. Assign User to Venue Role
```
POST /internal/admin/users/:userId/venue-roles
Body: {
  venueId: string;
  roleId: number;
}
```

## Benefits of This Approach

### 1. **Abstraction Layer**
- Scope uses centralized venue IDs, not source-specific IDs
- Can map multiple source systems to same venue
- Venue names/codes can be standardized

### 2. **Venue-Level Role Management**
- Assign roles to venues (e.g., "VM role for Venue X")
- Assign users to venue+role combinations
- Query "who manages this venue?" easily

### 3. **Future-Proof**
- Easy to add new source systems (just add mappings)
- Can merge venues from different sources
- Supports venue hierarchy (regions, countries)

### 4. **Better Scope Resolution**
- Scope can come from:
  - Direct role assignments (existing)
  - Venue role assignments (new)
  - User venue role assignments (new)

### 5. **Data Consistency**
- Single source of truth for venue names/codes
- Can update venue info without touching source systems
- Supports venue deactivation/reactivation

## Migration Strategy

### Phase 1: Create Schema
1. Create `um.Venues` table
2. Create `um.VenueMappings` table
3. Create `um.VenueRoles` table
4. Create `um.UserVenueRoles` table

### Phase 2: Initial Data Load
1. Create sync job or script to:
   - Read all offices from `workforce.Offices`
   - Create venues in `um.Venues` (one per office)
   - Create mappings in `um.VenueMappings` (link to OfficeId)

### Phase 3: Update Scope Resolution
1. Update `ScopeService.resolve_user_scope()` to include venue role assignments
2. Update identity sync to use new scope resolution

### Phase 4: Build Management UI
1. Venue list page
2. Venue detail page (with mappings)
3. Venue role assignment page
4. User venue role assignment page

### Phase 5: Update Existing Scope Assignments
1. Migrate existing `um.UserRoles.ScopeJson` to use centralized venue IDs
2. Or keep both systems (backward compatible)

## Comparison: Direct vs Centralized

| Aspect | Direct (OfficeId) | Centralized (VenueId) |
|--------|------------------|----------------------|
| **Simplicity** | ✅ Simpler | ❌ More complex |
| **Source Independence** | ❌ Tied to Nostradamus | ✅ Independent |
| **Multi-Source Support** | ❌ Difficult | ✅ Easy |
| **Venue-Level Roles** | ❌ Not supported | ✅ Supported |
| **Data Consistency** | ❌ Depends on source | ✅ Controlled |
| **Future-Proof** | ❌ Limited | ✅ Extensible |

## Recommendation

**Use Centralized Venue Management** because:
1. You mentioned "later also from the upstream chief it db" - this requires abstraction
2. Venue-level role assignments (RM/VM) are important
3. Better long-term maintainability
4. Supports venue hierarchy and relationships

The added complexity is worth it for the flexibility and future-proofing.

