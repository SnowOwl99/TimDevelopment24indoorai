# ADR-0005: Centralized Venue Management System

## Status

Accepted

## Context

The system needs to manage venues (offices, locations) that come from multiple source systems (currently Nostradamus via `workforce.Offices`, potentially others in the future). Additionally, we need to assign specific users as managers for venues at different levels:

- **Venue Manager (VM)**: Manages a specific venue
- **Regional Manager (RM)**: Manages all venues in a region
- **Country Manager (CM)**: Manages all venues in a country
- **Managing Director (MD)**: Executive oversight
- **Administration (ADM)**: Administration assignments for the venue

The requirements are:
1. **Centralized venue registry** that abstracts venues from source systems
2. **Multi-source mapping** to link centralized venues to source system identifiers (e.g., Nostradamus office IDs)
3. **Direct manager assignments** (not role-based) - specific people assigned as managers
4. **UI for mapping management** - ability to create venues and map them to source systems
5. **UI for manager assignments** - ability to assign users as VM/RM/CM/MD/ADM for venues

## Decision

### Database Schema Design

**1. Centralized Venue Registry (`um.Venues`)**
- Stores venue metadata: Name, Code, CountryCode, Region, Description, IsActive
- Provides a single source of truth for venues, independent of source systems
- Supports hierarchical organization (Country → Region → Venue)

**2. Source System Mapping (`um.VenueMappings`)**
- Maps centralized venues to source system identifiers
- Fields: `VenueId`, `SourceSystem`, `SourceVenueId`, `SourceVenueName`, `IsPrimary`
- Supports multiple mappings per venue (one per source system)
- Enforces one primary mapping per venue per source system (via trigger)
- For Nostradamus: `SourceVenueId` matches `workforce.Offices.SourceKey`

**3. Direct Manager Assignments (`um.VenueManagers`)**
- Stores direct user-to-venue manager assignments
- Fields: `VenueId`, `UserId`, `ManagerType` ('VM', 'RM', 'CM', 'MD', 'ADM')
- **Not role-based** - these are specific person assignments, not permissions
- Supports multiple managers per venue per manager type
- Unique constraint on `(UserId, VenueId, ManagerType)` to prevent duplicates

### Frontend Implementation

**1. Two-Tab Interface**
- **Mapping Tab**: Manage venues and their mappings to source systems
  - Venue CRUD operations
  - Add/edit mappings with dropdown selection from `workforce.Offices`
  - Auto-fill mapping fields when office is selected
- **Rights & Management Tab**: Assign users as managers
  - Table showing venues with VM/RM/CM/MD/ADM columns
  - Each column can contain multiple users (displayed as badges)
  - Add/remove managers via modals

**2. Office Selection in Mapping Modal**
- When source system is "Nostradamus", show dropdown of offices from `workforce.Offices`
- Selecting an office auto-fills:
  - `SourceVenueId` = `workforce.Offices.SourceKey`
  - `SourceVenueName` = `workforce.Offices.Name`
  - `SourceSystem` = 'nostradamus'
- Fields become read-only when office is selected (can still manually edit for other source systems)

### Separation of Concerns

**Manager Assignments vs Role-Based Access**
- `um.VenueManagers` is for **specific person assignments** (VM/RM/CM/MD/ADM)
- `um.UserVenueRoles` (existing table) remains for **role-based venue access** if needed
- These serve different purposes and can coexist

## Consequences

### Positive

- **Abstraction**: Centralized venue registry allows adding new source systems without changing core venue structure
- **Flexibility**: Multiple mappings per venue support multi-source scenarios
- **User Experience**: Office selection dropdown prevents manual UUID entry errors
- **Clarity**: Direct manager assignments make it clear who manages what, separate from role-based permissions
- **Scalability**: Schema supports future source systems (Chief IT, etc.) without changes

### Negative

- **Data Synchronization**: Need to keep `um.VenueMappings` in sync with `workforce.Offices` (manual or automated)
- **Complexity**: Two separate systems for venue access (manager assignments vs role-based) may cause confusion
- **Migration**: Existing venue references in other tables may need updates

### Mitigation

- **UI Guidance**: Clear labels and tooltips explain the difference between manager assignments and role-based access
- **Documentation**: ADR and schema documentation clarify when to use each system
- **Validation**: Frontend validates office selection and prevents invalid mappings
- **Future Automation**: Consider automated sync job to create venues from `workforce.Offices` (future enhancement)

## Implementation Details

### Database Tables

1. **`um.Venues`** - Centralized venue registry
   - Primary key: `VenueId` (UNIQUEIDENTIFIER)
   - Unique constraints: `Name`, `Code` (when provided)

2. **`um.VenueMappings`** - Source system mappings
   - Foreign key: `VenueId` → `um.Venues`
   - Unique constraint: `(SourceSystem, SourceVenueId)`
   - Trigger: `TR_VenueMappings_OnePrimaryPerSource` ensures one primary per venue per source

3. **`um.VenueManagers`** - Direct manager assignments
   - Foreign keys: `VenueId` → `um.Venues`, `UserId` → `um.Users`
   - Unique constraint: `(UserId, VenueId, ManagerType)`
   - Check constraint: `ManagerType IN ('VM', 'RM', 'CM', 'MD', 'ADM')`

### Permissions

- `admin.venues.read` - View venues and mappings
- `admin.venues.create` - Create venues
- `admin.venues.update` - Update venues and mappings
- `admin.venues.delete` - Delete venues
- `admin.scope.read` - View manager assignments
- `admin.scope.update` - Assign/remove managers

### API Endpoints (To Be Implemented)

**L3 Gateway Routes:**
- `GET /api/admin/venues` - List venues
- `POST /api/admin/venues` - Create venue
- `PUT /api/admin/venues/:id` - Update venue
- `GET /api/admin/venues/:id/mappings` - Get mappings
- `POST /api/admin/venues/:id/mappings` - Add mapping
- `PUT /api/admin/venues/:id/mappings/:mappingId` - Update mapping
- `DELETE /api/admin/venues/:id/mappings/:mappingId` - Delete mapping
- `GET /api/admin/venues/:id/managers` - Get managers
- `POST /api/admin/venues/:id/managers` - Assign managers
- `DELETE /api/admin/venues/:id/managers/:userId/:managerType` - Remove manager
- `GET /api/admin/workforce/offices` - List offices (for dropdown)

## References

- Database Schema: `docs/setup/create-venue-management-schema.sql`
- Manager Assignments Schema: `docs/setup/update-venue-management-manager-assignments.sql`
- Permissions: `docs/setup/create-venue-management-permissions.sql`
- Backend Readiness: `docs/setup/venue-management-backend-readiness.md`
- Frontend Implementation: `L2_frontend/src/app/admin/venue-management/page.tsx`
- Source System Schema: `docs/setup/create-workforce-schema.sql` (workforce.Offices)

