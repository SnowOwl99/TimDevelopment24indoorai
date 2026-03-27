# ADR-0006: Dashboard Data Flow Architecture

## Status
**Accepted** (data flow). For **async handling of heavy dashboard stats**, see **ADR-0007**.

## Patch (2026-02-06) - Implementation Alignment

This ADR originally favored a live-first interpretation (`L4a -> L4b -> L6`) for Staff Insights dashboard reads.
Current implementation now uses a mixed strategy:

- frequent App DB-backed reads via `L4b /appdb/workforce/*`,
- async heavy compute patterns (`202 + poll`) via job orchestration and workers (see ADR-0007),
- live upstream fetches where endpoint behavior explicitly requires it.

This patch clarifies ADR wording to match runtime behavior.  
It does **not** indicate a SAD routing violation; layer boundaries remain compliant.

## Context

The Staff Insights dashboard requires real-time workforce data from the `workforce.*` tables in the App DB (L5a). According to the System Architecture Design (SAD):

- **L2 Frontend**: CSR-first for dashboards, no direct database access
- **L3 Gateway**: Central security choke point, handles authentication, authorization, and routing
- **L4a App Services**: Business logic and data aggregation, read/write access to App DB
- **L5a App DB**: Stores workforce data (synced by L5d workers from Nostradamus API via L4b)

The dashboard needs:
- **KPI Stats**: Aggregated metrics (total employees, new hires, sickness rate, etc.)
- **Employee Lists**: Recent hires filtered by date range
- **Department Distribution**: Departments with employee counts
- **Sickness Overview**: Active and historical sickness records
- **Leave Requests**: Pending leave requests

All data must respect:
- **Permissions**: Users need `workforce.read` permission
- **Scope Filtering**: Data filtered by user's venue/country/region scope
- **Date Range Filters**: User-selectable date ranges for time-based queries

## Decision

### Data Flow Pattern (Corrected)

**Option A: Query Synced Data from App DB (Recommended for Dashboards)**
```
L2 Frontend → L3 Gateway → L4a App Services → L5a App DB
     ↑              ↑              ↑
  Display      Auth/Scope      Aggregate
  UI           Filter          Calculate
```

**Option B: Query Live Data via L4b (For Real-Time Requirements)**
```
L2 Frontend → L3 Gateway → L4a App Services → L4b Data Access → L6 Nostradamus
     ↑              ↑              ↑              ↑
  Display      Auth/Scope      Transform      Fetch
  UI           Filter          Calculate      Normalize
```

### Architecture Principles (from SAD)

1. **L2 has no direct DB access** - All data via L3 Gateway
2. **L3 Gateway is stateless** - Session-based authentication, permission checks, scope filtering
3. **L4a handles business logic** - Data aggregation, KPI calculations, transformations
4. **L4b is sole interface to upstream APIs** - All Nostradamus access must go through L4b
5. **L4a can query App DB directly** - For synced/cached data (SAD Section 4.3: "Read/write access to the App DB")
6. **L4a must use L4b for upstream data** - Never direct L6 access (SAD Section 4.3, Routing Policy)

### Decision (historical): Use Option B (L4a → L4b → L6) for Dashboard Data

**Corrected Flow**:
```
L2 → L3 (auth/permission check)
  → L4a (realizes it needs workforce data)
    → L4b (sole interface to Nostradamus API)
      → L6 Nostradamus API
    ← L4b (normalized data)
  ← L4a (transforms, calculates KPIs, applies scope filters)
← L3 (verifies returned data is allowed for user, additional scope filtering)
← L2 (displays)
```

**Rationale**:
1. **L4b is the sole interface to upstream APIs** (SAD Section 4.3, L4b responsibilities)
2. **L4a should not access L6 directly** - All upstream access must go through L4b
3. **L4b normalizes and caches** - L4b handles normalization, caching, retries, circuit breakers
4. **L4a handles business logic** - Transformations, KPI calculations, scope filtering
5. **L3 verifies data access** - Final security check before returning to frontend

**Note on App DB (patched)**:
- App DB contains **synced data** from L5d workers (for historical queries, job results)
- For many current workforce/dashboard paths, reads are App DB-backed via `L4b /appdb/workforce/*`
- Heavy dashboard flows use async orchestration and result polling (ADR-0007)
- Live fetches remain valid where explicitly needed, but Staff Insights is no longer strictly live-only

### Route Structure

#### L2 Frontend → L3 Gateway (Public API)
- `GET /api/workforce/dashboard/stats?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&office_id=UUID`
- `GET /api/workforce/employees?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&limit=10&offset=0`
- `GET /api/workforce/departments?office_id=UUID`
- `GET /api/workforce/sickness?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&active_only=true`
- `GET /api/workforce/leave?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&status=pending`

#### L3 Gateway → L4a App Services (Internal API)
- `GET /internal/workforce/dashboard/stats?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&office_id=UUID`
- `GET /internal/workforce/employees?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&limit=10&offset=0`
- `GET /internal/workforce/departments?office_id=UUID`
- `GET /internal/workforce/sickness?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&active_only=true`
- `GET /internal/workforce/leave?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&status=pending`

**Authentication**: S2S token (`X-Internal-Token` header)
**User Context**: `X-User-Id` header (for audit logging)

### Filters

#### Date Range Filters
- **Applied at**: L4a (SQL WHERE clauses)
- **Purpose**: Filter time-based data (new hires, sickness periods, leave dates)
- **Format**: ISO date strings (`YYYY-MM-DD`)
- **Default**: Previous week (Monday to Sunday)

#### Scope Filters (Venue/Country/Region)
- **Applied at**: L4a (SQL WHERE clauses) OR L3 Gateway (post-query filtering)
- **Decision**: Apply at L4a for efficiency (filter in SQL, not in memory)
- **Logic**: 
  - If `scope.all === true`: No filtering
  - If `scope.venues` is set: `WHERE OfficeId IN (scope.venues)`
  - If `scope.countries` is set: `WHERE Office.CountryCode IN (scope.countries)` (requires JOIN)
  - If `scope.regions` is set: `WHERE Office.Region IN (scope.regions)` (requires JOIN)

#### Office Filter
- **Applied at**: L4a (SQL WHERE clause)
- **Purpose**: User-selected office filter in UI
- **Format**: UUID string
- **Combined with**: Scope filters (must be intersection of user scope AND selected office)

### Calculations

All calculations performed in **L4a App Services** (SQL aggregations):

#### Dashboard Stats Endpoint

1. **Total Employees**
   ```sql
   SELECT COUNT(*) FROM workforce.Employees
   WHERE (scope filters)
   ```

2. **Active Employees**
   ```sql
   SELECT COUNT(*) FROM workforce.Employees
   WHERE Status = 'active' AND (EndDate IS NULL OR EndDate > GETUTCDATE())
   AND (scope filters)
   ```

3. **New Hires in Period**
   ```sql
   SELECT COUNT(*) FROM workforce.Employees
   WHERE StartDate >= @start_date AND StartDate <= @end_date
   AND (scope filters)
   ```

4. **Sick Leave Count**
   ```sql
   SELECT COUNT(DISTINCT EmployeeId) FROM workforce.Sickness
   WHERE (
     (StartDate <= @end_date AND (EndDate IS NULL OR EndDate >= @start_date))
   )
   AND (scope filters via OfficeId)
   ```

5. **Sick Leave Percentage**
   ```sql
   -- Calculate: (Sick employees / Active employees) * 100
   -- Done in Python after fetching both counts
   ```

6. **Total Departments**
   ```sql
   SELECT COUNT(DISTINCT DepartmentId) FROM workforce.Departments
   WHERE (scope filters via OfficeId)
   ```

7. **Total Teams**
   ```sql
   SELECT COUNT(DISTINCT TeamId) FROM workforce.Teams
   WHERE (scope filters via OfficeId)
   ```

8. **Pending Leave Requests**
   ```sql
   SELECT COUNT(*) FROM workforce.Leave
   WHERE Status = 'pending'
   AND (StartDate <= @end_date AND EndDate >= @start_date)
   AND (scope filters via OfficeId)
   ```

9. **Average Contract Hours**
   ```sql
   SELECT AVG(ContractHours) FROM workforce.Employees
   WHERE Status = 'active' AND ContractHours IS NOT NULL
   AND (scope filters)
   ```

#### Department Distribution
```sql
SELECT 
  d.DepartmentId,
  d.Name,
  COUNT(e.EmployeeId) AS EmployeeCount
FROM workforce.Departments d
LEFT JOIN workforce.Employees e ON e.DepartmentId = d.DepartmentId
  AND e.Status = 'active'
WHERE (scope filters via d.OfficeId)
GROUP BY d.DepartmentId, d.Name
ORDER BY EmployeeCount DESC
```

### Data Transformation

#### L4a → L3 Gateway
- **Input**: SQLAlchemy model instances or raw SQL results
- **Output**: Pydantic schema (JSON-serializable)
- **Transformations**:
  - Map database column names to frontend field names (snake_case → camelCase)
  - Calculate derived fields (e.g., `sickLeavePercentage`)
  - Format dates (ISO strings)
  - Handle NULL values (convert to appropriate defaults)

#### L3 Gateway → L2 Frontend
- **Input**: Pydantic schema (JSON)
- **Output**: TypeScript interfaces
- **Transformations**:
  - Scope filtering (if not done at L4a)
  - Additional client-side filtering (if needed)

### Fetch Strategy

#### Frontend (L2)
- **Pattern**: Parallel fetching with `Promise.all()` for independent data
- **Loading States**: Separate loading states per data section
- **Error Handling**: Per-endpoint error handling with user-friendly messages
- **Caching**: None (always fresh data from database)

**Example**:
```typescript
useEffect(() => {
  const fetchData = async () => {
    try {
      const [stats, employees, departments, sickness] = await Promise.all([
        apiClient.workforce.getDashboardStats(startDate, endDate),
        apiClient.workforce.getEmployees(startDate, endDate),
        apiClient.workforce.getDepartments(),
        apiClient.workforce.getSickness(startDate, endDate, true), // active_only
      ]);
      // Update state
    } catch (error) {
      // Handle error
    }
  };
  fetchData();
}, [startDate, endDate]);
```

#### L3 Gateway
- **Pattern**: Forward request to L4a with S2S authentication
- **Scope Filtering**: Pass scope information to L4a via query params or headers
- **Error Handling**: Forward L4a errors to frontend with appropriate status codes

#### L4a App Services
- **Pattern**: Call L4b endpoints for workforce data (never direct L6 access)
- **Transformations**: 
  - Normalize L4b response format
  - Calculate KPIs and aggregations
  - Apply business logic transformations
- **Scope Filtering**: Filter data by user's scope (venues/countries/regions)
- **Error Handling**: Return appropriate HTTP status codes

#### L4b Data Access
- **Pattern**: Fetch from Nostradamus API (L6)
- **Normalization**: Normalize upstream data into internal schemas
- **Caching**: Cache upstream responses (per SAD Section 5.3)
- **Error Handling**: Retries, circuit breakers, allowlists (400 for bad params, 500 for DB errors)

## Implementation Details

### L4a Endpoints

**File**: `L4_services/L4a_app_services/app/api/v1/internal/workforce.py`

```python
@router.get("/dashboard/stats")
async def get_dashboard_stats(
    start_date: date,
    end_date: date,
    office_id: Optional[UUID] = None,
    venue_ids: Optional[List[UUID]] = Query(None),  # From scope
    country_codes: Optional[List[str]] = Query(None),  # From scope
    service_id: str = Depends(require_internal_auth),
) -> DashboardStatsResponse:
    """Get aggregated dashboard statistics."""
    # Fetch data from L4b (sole interface to Nostradamus)
    from app.integrations.l4b_client import L4bClient
    
    l4b_client = L4bClient(
        base_url=settings.l4b_data_access_url,
        s2s_secret=settings.internal_s2s_secret,
    )
    
    # Fetch workforce data from L4b
    employees_data = await l4b_client.get_staff(start_date=start_date, end_date=end_date)
    sickness_data = await l4b_client.get_sickness(start_date=start_date, end_date=end_date)
    leave_data = await l4b_client.get_freedays(start_date=start_date, end_date=end_date)
    departments_data = await l4b_client.get_departments()
    
    # Build scope filters
    scope_filters = build_scope_filters(venue_ids, country_codes, office_id)
    
    # Transform and calculate stats
    stats = WorkforceDashboardService.calculate_stats(
        employees_data=employees_data,
        sickness_data=sickness_data,
        leave_data=leave_data,
        departments_data=departments_data,
        start_date=start_date,
        end_date=end_date,
        scope_filters=scope_filters,
    )
    return DashboardStatsResponse(**stats)
```

### L3 Gateway Routes

**File**: `L3_gateway/src/routes/workforce.routes.ts`

```typescript
router.get('/dashboard/stats',
  sessionAuth,
  requirePermission('workforce.read'),
  async (req: Request, res: Response) => {
    const { start_date, end_date, office_id } = req.query;
    const scope = req.user?.accessProfile?.scope;
    
    // Extract scope filters
    const venueIds = scope?.venues || [];
    const countryCodes = scope?.countries || [];
    
    // Forward to L4a (L4a will call L4b internally)
    const stats = await l4aClient.getWorkforceDashboardStats({
      start_date: start_date as string,
      end_date: end_date as string,
      office_id: office_id as string | undefined,
      venue_ids: venueIds.length > 0 ? venueIds : undefined,
      country_codes: countryCodes.length > 0 ? countryCodes : undefined,
    });
    
    // Verify returned data is within user's scope (additional security check)
    const verifiedStats = verifyStatsScope(stats, scope);
    
    res.json(verifiedStats);
  }
);
```

### Frontend API Client

**File**: `L2_frontend/src/lib/api/client.ts`

```typescript
workforce: {
  async getDashboardStats(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<DashboardStats> {
    const params = new URLSearchParams({
      start_date: startDate,
      end_date: endDate,
    });
    if (officeId) params.append('office_id', officeId);
    return fetchFromGateway<DashboardStats>(
      `/api/workforce/dashboard/stats?${params.toString()}`
    );
  },
  // ... other methods
}
```

## Consequences

### Positive
- ✅ Aligns with SAD architecture boundaries (L2 → L3 → L4a with controlled L4b integration)
- ✅ Centralized security (L3 Gateway)
- ✅ Proper separation of concerns (L4b handles upstream, L4a handles business logic)
- ✅ L4b caching reduces upstream API load
- ✅ Type-safe data flow (Pydantic → TypeScript)
- ✅ Flexible data strategy (live-capable plus App DB-backed and async paths)

### Negative
- ⚠️ Additional API layers (L3 → L4a → L4b) add latency
- ⚠️ Scope filtering complexity (multiple filter types)
- ⚠️ Mixed data path behavior increases documentation/operational complexity

### Risks
- **Performance variance**: Live and App DB/async paths can have different latency profiles
- **Documentation drift**: ADR wording can lag implementation if mixed path changes are not patched
- **Scope Filtering**: Complex scope logic (venues, countries, regions) requires careful implementation
- **Date Range Queries**: Overlapping date ranges (sickness periods) require careful filtering

### Mitigations
- L4b caching reduces upstream API calls
- Implement request batching in L4a (fetch multiple endpoints in parallel)
- Add circuit breakers in L4b to handle upstream failures gracefully
- Consider fallback to App DB synced data if L4b is unavailable (future enhancement)

## Alternatives Considered

### Alternative 1: L2 → L4a Direct (Rejected)
- **Why**: Violates SAD - L2 should not access L4 services directly
- **Security**: No centralized authentication/authorization
- **Scope**: No scope filtering layer

### Alternative 2: Scope Filtering at L3 (Rejected)
- **Why**: Less efficient - fetch all data, then filter in memory
- **Performance**: Wastes bandwidth and memory
- **Scalability**: Doesn't scale with large datasets

### Alternative 3: Caching Layer (Deferred)
- **Why**: Not needed initially - workforce data changes infrequently but dashboard needs fresh data
- **Future**: Can add Redis caching layer if performance becomes an issue

## References

- **SAD**: `docs/architecture/SAD.md` - Sections 4.1 (L2), 4.2 (L3), 4.3 (L4a), 5.1 (L5a)
- **ADR-0007**: Async Dashboard Compute via Workers (202 + job queue + L5d; what counts as "heavy" dashboard; queue/worker recommendation)
- **Endpoint Usage Map**: `docs/architecture/data-scope-schema/endpoint-usage-map.md` - current L4 endpoint/query-source mapping and alignment note
- **Staff Insights Mockup**: Staff Insights V2 design
- **Workforce Schema**: `docs/setup/create-workforce-schema.sql`
- **Existing Data Flow**: `docs/implementation/staff-insights-data-flow.md`

