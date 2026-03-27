# Venue Management Backend Readiness

## Database Schema Status

### ✅ Ready
1. **`um.Venues`** - Centralized venue registry
   - Fields: VenueId, Name, Code, CountryCode, Region, IsActive, Description
   - Status: ✅ Created

2. **`um.VenueMappings`** - Maps source system venues to centralized venues
   - Fields: MappingId, VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary
   - Status: ✅ Created
   - Supports mapping to `workforce.Offices` via `SourceVenueId` = `workforce.Offices.SourceKey`

3. **`um.VenueManagers`** - Direct manager assignments (VM/RM/CM/MD)
   - Fields: VenueManagerId, VenueId, UserId, ManagerType, AssignedAt, AssignedByUserId
   - Status: ✅ Created (via `update-venue-management-manager-assignments.sql`)
   - ManagerType: 'VM', 'RM', 'CM', 'MD'

### ⚠️ Needs Migration
Run these SQL scripts in order:
1. `create-venue-management-schema.sql` - Creates base tables
2. `update-venue-management-manager-assignments.sql` - Adds VenueManagers table for direct assignments

### 📋 Source System Tables Available
- **`workforce.Offices`** - Contains offices from Nostradamus
  - `OfficeId` (UNIQUEIDENTIFIER) - Internal ID
  - `SourceKey` (NVARCHAR(100)) - Nostradamus ID (filiaal_id) - **Use this for mapping**
  - `Name` (NVARCHAR(200)) - Office name
  - `SourceSystem` (NVARCHAR(50)) - Always 'nostradamus'

## Frontend Implementation Status

### ✅ Completed
1. **Mapping Tab**
   - Venue list with search/filter
   - Create/Edit venue modal
   - Add/Edit mapping modal with office selection from `workforce.Offices`
   - When "Nostradamus" is selected, dropdown shows offices from `workforce.Offices`
   - Auto-fills `SourceVenueId` and `SourceVenueName` when office is selected

2. **Rights & Management Tab**
   - Venue list with VM/RM/CM/MD columns
   - Assign manager modal (multi-select users)
   - Remove manager functionality

### 🔄 Needs Backend API
The frontend currently uses mock data. Need to implement:

1. **L3 Gateway Routes** (in `L3_gateway/src/routes/`):
   - `GET /api/admin/venues` - List all venues
   - `POST /api/admin/venues` - Create venue
   - `PUT /api/admin/venues/:id` - Update venue
   - `GET /api/admin/venues/:id/mappings` - Get venue mappings
   - `POST /api/admin/venues/:id/mappings` - Add mapping
   - `PUT /api/admin/venues/:id/mappings/:mappingId` - Update mapping
   - `DELETE /api/admin/venues/:id/mappings/:mappingId` - Delete mapping
   - `GET /api/admin/venues/:id/managers` - Get venue managers
   - `POST /api/admin/venues/:id/managers` - Assign managers
   - `DELETE /api/admin/venues/:id/managers/:userId/:managerType` - Remove manager
   - `GET /api/admin/workforce/offices` - List offices from workforce.Offices (for mapping dropdown)

2. **L4a App Services** (in `L4_services/L4a_app_services/`):
   - Venue service with CRUD operations
   - Venue mapping service
   - Venue manager service
   - Workforce office service (read-only for dropdown)

## Database Schema Details

### VenueMappings Table
```sql
-- Maps um.Venues to source systems (e.g., workforce.Offices)
-- For Nostradamus: SourceVenueId should match workforce.Offices.SourceKey
SELECT 
    vm.VenueId,
    vm.SourceSystem,
    vm.SourceVenueId,  -- This matches workforce.Offices.SourceKey
    vm.SourceVenueName,
    vm.IsPrimary
FROM um.VenueMappings vm
WHERE vm.SourceSystem = 'nostradamus'
```

### VenueManagers Table
```sql
-- Direct manager assignments (not role-based)
-- ManagerType: 'VM' (Venue Manager), 'RM' (Regional Manager), 'CM' (Country Manager), 'MD' (Managing Director)
SELECT 
    v.Name AS VenueName,
    u.Email AS UserEmail,
    vm.ManagerType
FROM um.VenueManagers vm
INNER JOIN um.Venues v ON vm.VenueId = v.VenueId
INNER JOIN um.Users u ON vm.UserId = u.UserId
WHERE vm.ManagerType = 'VM'  -- or 'RM', 'CM', 'MD'
```

## Next Steps

1. ✅ Run `create-venue-management-schema.sql`
2. ✅ Run `update-venue-management-manager-assignments.sql`
3. ✅ Run `create-venue-management-permissions.sql`
4. ⏳ Implement L3 Gateway routes with permission checks
5. ⏳ Implement L4a App Services for venue operations
6. ⏳ Connect frontend to real APIs (replace mock data)
7. ⏳ Test end-to-end: Create venue → Map to office → Assign managers

## Notes

- The `um.UserVenueRoles` table from the original schema can remain for role-based venue access if needed
- The new `um.VenueManagers` table is specifically for direct manager assignments (VM/RM/CM/MD)
- When mapping to Nostradamus, use `workforce.Offices.SourceKey` as the `SourceVenueId`
- The frontend modal automatically populates mapping fields when an office is selected

