# Venue Management Data Flow

## Architecture Overview

According to the SAD, the venue management system follows this flow:

```
L2 Frontend → L3 Gateway → L4a App Services → L5a Database
```

## Request Flow

### 1. Frontend (L2) - User Action
- User interacts with venue management UI (`/admin/venue-management`)
- Frontend calls API client methods (e.g., `apiClient.venue.getAll()`)
- API client makes HTTP requests to L3 Gateway

**Example:**
```typescript
// L2_frontend/src/lib/api/client.ts
const result = await fetchFromGateway<VenueListResponse>('/api/admin/venues', { params });
```

### 2. Gateway (L3) - Authentication & Authorization
- Receives request at `/api/admin/venues`
- **Session Authentication**: Validates user session via `sessionAuth` middleware
- **Permission Check**: Validates user has `admin.venues.read` permission via `requirePermission` middleware
- **S2S Authentication**: Generates internal token for L4a call
- **Forward Request**: Calls L4a App Services with S2S token

**Example:**
```typescript
// L3_gateway/src/routes/admin.routes.ts
router.get('/venues', requirePermission('admin.venues.read'), async (req, res) => {
  const result = await l4aClient.getVenues(filters);
  res.json(result);
});
```

### 3. App Services (L4a) - Business Logic
- Receives request with S2S token in `X-Internal-Token` header
- **S2S Validation**: Validates token via `require_internal_auth` dependency
- **Business Logic**: Performs CRUD operations
- **Database Access**: Reads/writes to `um.Venues`, `um.VenueMappings`, `um.VenueManagers` tables
- **Response**: Returns data to L3 Gateway

**Example:**
```python
# L4_services/L4a_app_services/app/api/v1/admin/venues.py
@router.get("/venues")
async def get_venues(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueListResponse:
    venues = db.query(Venue).all()
    return VenueListResponse(venues=[...])
```

### 4. Database (L5a) - Data Storage
- SQL Server database stores venue data
- Tables: `um.Venues`, `um.VenueMappings`, `um.VenueManagers`
- L4a uses SQLAlchemy ORM for database access

## Response Flow

```
L5a Database → L4a App Services → L3 Gateway → L2 Frontend
```

1. L4a queries database and formats response
2. L3 Gateway forwards response to frontend
3. Frontend updates UI with data

## Endpoints to Implement

### Venue Management

| Method | L3 Route | L4a Route | Permission | Description |
|--------|----------|-----------|------------|-------------|
| GET | `/api/admin/venues` | `/venues` | `admin.venues.read` | List all venues |
| GET | `/api/admin/venues/:id` | `/venues/:id` | `admin.venues.read` | Get single venue |
| POST | `/api/admin/venues` | `/venues` | `admin.venues.create` | Create venue |
| PUT | `/api/admin/venues/:id` | `/venues/:id` | `admin.venues.update` | Update venue |
| DELETE | `/api/admin/venues/:id` | `/venues/:id` | `admin.venues.delete` | Delete venue |

### Venue Mappings

| Method | L3 Route | L4a Route | Permission | Description |
|--------|----------|-----------|------------|-------------|
| GET | `/api/admin/venues/:id/mappings` | `/venues/:id/mappings` | `admin.venues.read` | Get venue mappings |
| POST | `/api/admin/venues/:id/mappings` | `/venues/:id/mappings` | `admin.venues.update` | Add mapping |
| PUT | `/api/admin/venues/:id/mappings/:mappingId` | `/venues/:id/mappings/:mappingId` | `admin.venues.update` | Update mapping |
| DELETE | `/api/admin/venues/:id/mappings/:mappingId` | `/venues/:id/mappings/:mappingId` | `admin.venues.update` | Delete mapping |

### Venue Managers

| Method | L3 Route | L4a Route | Permission | Description |
|--------|----------|-----------|------------|-------------|
| GET | `/api/admin/venues/:id/managers` | `/venues/:id/managers` | `admin.scope.read` | Get venue managers |
| POST | `/api/admin/venues/:id/managers` | `/venues/:id/managers` | `admin.scope.update` | Assign managers |
| DELETE | `/api/admin/venues/:id/managers/:userId/:managerType` | `/venues/:id/managers/:userId/:managerType` | `admin.scope.update` | Remove manager |

### Workforce Offices (for mapping dropdown)

| Method | L3 Route | L4a Route | Permission | Description |
|--------|----------|-----------|------------|-------------|
| GET | `/api/admin/workforce/offices` | `/workforce/offices` | `admin.venues.read` | List offices for mapping |

## Authentication & Authorization

### L3 Gateway
- **Session Auth**: `sessionAuth` middleware validates user session
- **Permission Check**: `requirePermission` middleware checks user has required permission
- **S2S Token**: Generates `X-Internal-Token` header for L4a call

### L4a App Services
- **S2S Validation**: `require_internal_auth` dependency validates token
- **Service ID**: Extracts service ID from token (should be "l3-gateway")
- **No User Context**: L4a doesn't receive user ID directly (L3 handles user context)

## Database Models

### SQLAlchemy Models (L4a)
- `Venue` - Maps to `um.Venues` table
- `VenueMapping` - Maps to `um.VenueMappings` table
- `VenueManager` - Maps to `um.VenueManagers` table

### Pydantic Schemas (L4a)
- Request models: `VenueCreateRequest`, `VenueUpdateRequest`, etc.
- Response models: `VenueResponse`, `VenueListResponse`, etc.

## Error Handling

1. **L3 Gateway**: Catches L4a errors and returns appropriate HTTP status
2. **L4a**: Raises `HTTPException` for validation errors, database errors
3. **Frontend**: Handles errors and displays user-friendly messages

## Implementation Order

1. ✅ Database schema (already created)
2. ✅ Permissions (already created)
3. ⏳ L4a database models (SQLAlchemy)
4. ⏳ L4a Pydantic schemas
5. ⏳ L4a API routes
6. ⏳ L3 Gateway routes
7. ⏳ L3 Gateway client methods
8. ⏳ Frontend API client methods
9. ⏳ Connect frontend to real APIs

