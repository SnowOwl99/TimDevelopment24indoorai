# Staff Insights Dashboard - Data Flow Implementation

## Overview

This document describes how the Staff Insights dashboard data should be fetched, transformed, and secured according to the System Architecture Design (SAD).

## Data Flow Architecture

```
┌─────┐         ┌─────┐         ┌─────┐         ┌─────┐
│ L2  │         │ L3  │         │ L4a │         │ L5a │
│Frontend│      │Gateway│       │App  │         │App DB│
└─────┘         └─────┘         └─────┘         └─────┘
  │               │               │               │
  │ 1. GET /api/workforce/stats  │               │
  │    (with session cookie)     │               │
  │──────────────>│               │               │
  │               │               │               │
  │               │ 2. Validate Session          │
  │               │    Get AccessProfile         │
  │               │               │               │
  │               │ 3. Check Permission          │
  │               │    'workforce.read' or       │
  │               │    'dashboards.read'         │
  │               │               │               │
  │               │ 4. Permission OK?            │
  │               │    ┌───────────────┐         │
  │               │    │ YES: Forward │         │
  │               │    │ NO: 403      │         │
  │               │    └───────────────┘         │
  │               │               │               │
  │               │ 5. GET /internal/workforce/stats
  │               │    (with X-User-Id header)   │
  │               │──────────────>│               │
  │               │               │               │
  │               │               │ 6. Query L5a  │
  │               │               │    workforce.*│
  │               │               │    tables     │
  │               │               │──────────────>│
  │               │               │               │
  │               │               │ 7. Aggregate│
  │               │               │    Calculate │
  │               │               │    KPIs      │
  │               │               │               │
  │               │               │ 8. Return    │
  │               │               │    Stats     │
  │               │               │<──────────────│
  │               │               │               │
  │               │ 9. Filter by Scope           │
  │               │    (country/venue)            │
  │               │    Filter employees,          │
  │               │    departments, etc.          │
  │               │               │               │
  │ 10. Filtered Stats            │               │
  │<──────────────│               │               │
  │               │               │               │
```

## Implementation Steps

### 1. L4a App Services - Workforce API Endpoints

**Location**: `L4_services/L4a_app_services/app/api/v1/workforce/`

**Endpoints to Create**:

#### 1.1 Dashboard Stats Endpoint
```
GET /internal/workforce/dashboard/stats
Query Params:
  - start_date: string (ISO date)
  - end_date: string (ISO date)
  - office_id?: string (optional filter)
```

**Responsibilities**:
- Query `workforce.Employees` table for total/active employees
- Query `workforce.Employees` for new hires in date range
- Query `workforce.Sickness` for sickness rate calculation
- Query `workforce.Leave` for pending leave requests
- Query `workforce.Departments`, `workforce.Teams` for counts
- Calculate average contract hours
- **Transform**: Aggregate raw data into dashboard stats format
- **No business logic** - just data aggregation

**Response Format**:
```typescript
{
  totalEmployees: number;
  activeEmployees: number;
  newHiresThisMonth: number;
  sickLeaveCount: number;
  sickLeavePercentage: number;
  totalDepartments: number;
  totalTeams: number;
  pendingLeaveRequests: number;
  averageContractHours: number;
}
```

#### 1.2 Employees List Endpoint
```
GET /internal/workforce/employees
Query Params:
  - start_date?: string (filter by start date)
  - end_date?: string (filter by end date)
  - limit?: number
  - offset?: number
```

**Responsibilities**:
- Query `workforce.Employees` table
- Filter by date range if provided
- Sort by `StartDate` DESC (most recent first)
- **Transform**: Map database schema to frontend Employee interface

#### 1.3 Departments List Endpoint
```
GET /internal/workforce/departments
Query Params:
  - office_id?: string (optional filter)
```

**Responsibilities**:
- Query `workforce.Departments` table
- Join with `workforce.Employees` to count employees per department
- **Transform**: Add `employeeCount` to each department

#### 1.4 Sickness List Endpoint
```
GET /internal/workforce/sickness
Query Params:
  - start_date: string (ISO date)
  - end_date: string (ISO date)
  - active_only?: boolean
```

**Responsibilities**:
- Query `workforce.Sickness` table
- Filter by date range (overlapping records)
- Filter active (no end_date) if `active_only=true`
- **Transform**: Map database schema to frontend Sickness interface

#### 1.5 Leave List Endpoint
```
GET /internal/workforce/leave
Query Params:
  - start_date?: string
  - end_date?: string
  - status?: 'pending' | 'approved' | 'rejected'
```

**Responsibilities**:
- Query `workforce.Leave` table
- Filter by date range and status
- **Transform**: Map database schema to frontend Leave interface

### 1.6 Display name resolution (de-hashing)

Per SAD, internal IDs (e.g. office UUIDs, employee UUIDs) are kept in L4 for data protection; the frontend must receive human-readable display names rather than raw IDs.

**Where de-hashing occurs**: In **L4a App Services**, after fetching raw data from L4b (which returns internal UUIDs from the app DB). L4a resolves those UUIDs to display names using the same App DB and adds the names to the response payload. The frontend then renders the provided `office_name` and `employee_display_name` (or `office_name` on departments) and does not perform any ID→name lookup itself.

**Implementation**:
- **Resolver**: `L4a_app_services/app/services/workforce/display_resolver.py`
  - `resolve_office_names(db, office_ids)` – looks up `workforce.Offices` by `OfficeId` (UUID), returns `{ office_id: name }`.
  - `resolve_employee_display_names(db, employee_ids)` – looks up `workforce.Employees` by `EmployeeId` (UUID); uses `AccountantNumber` (personnel number) for the label (e.g. "Employee #12345") or "Employee" if missing, since the app DB is privacy-preserving and does not store first/last names.
- **Usage**: In `L4a_app_services/app/api/v1/internal/workforce.py`, the handlers for **departments**, **sickness**, and **leave** (GET and POST) call the resolver after receiving L4b data, then set:
  - **Departments**: `office_name` on each `DepartmentResponse`.
  - **Sickness**: `employee_display_name` and `office_name` on each `SicknessResponse`.
  - **Leave**: `employee_display_name` and `office_name` on each `LeaveResponse`.
- **Frontend**: `L2_frontend` uses these fields directly (e.g. `d.office_name`, `l.employee_display_name`, `l.office_name`, `s.employee_display_name`, `s.office_name`) and only falls back to local lookups or IDs when the API does not provide a name.

### 2. L3 Gateway - Routes and Middleware

**Location**: `L3_gateway/src/routes/workforce.routes.ts` (new file)

**Routes to Create**:

```typescript
// GET /api/workforce/dashboard/stats
router.get('/dashboard/stats',
  sessionAuth,
  requirePermission('workforce.read'), // or 'dashboards.read'
  handleGetDashboardStats
);

// GET /api/workforce/employees
router.get('/employees',
  sessionAuth,
  requirePermission('workforce.read'),
  handleGetEmployees
);

// GET /api/workforce/departments
router.get('/departments',
  sessionAuth,
  requirePermission('workforce.read'),
  handleGetDepartments
);

// GET /api/workforce/sickness
router.get('/sickness',
  sessionAuth,
  requirePermission('workforce.read'),
  handleGetSickness
);

// GET /api/workforce/leave
router.get('/leave',
  sessionAuth,
  requirePermission('workforce.read'),
  handleGetLeave
);
```

**Handlers** (`L3_gateway/src/handlers/workforce.handler.ts`):

**Responsibilities**:
1. **Permission Check**: Already done by middleware
2. **Forward to L4a**: Call L4a with S2S authentication
3. **Scope Filtering**: Filter response data by user's scope (country/venue)
4. **Return to L2**: Send filtered data to frontend

**Scope Filtering Logic**:
- Filter employees by `OfficeId` (must match user's venue scope)
- Filter departments by `OfficeId` (must match user's venue scope)
- Filter sickness/leave by employee's `OfficeId` (must match user's venue scope)
- If user has `scope.all === true`, return all data

**Example Handler**:
```typescript
export async function handleGetDashboardStats(
  req: Request,
  res: Response
): Promise<void> {
  const { start_date, end_date, office_id } = req.query;
  
  // Forward to L4a
  const stats = await l4aClient.getWorkforceStats({
    start_date: start_date as string,
    end_date: end_date as string,
    office_id: office_id as string | undefined,
  });
  
  // Scope filtering (if needed)
  // For stats, we may need to recalculate based on filtered employees
  const filteredStats = filterStatsByScope(
    stats,
    req.user.accessProfile.scope
  );
  
  res.json(filteredStats);
}
```

### 3. L2 Frontend - API Client

**Location**: `L2_frontend/src/lib/api/client.ts`

**Add to `apiClient`**:

```typescript
export const workforceApi = {
  async getDashboardStats(
    startDate: string,
    endDate: string,
    officeId?: string
  ): Promise<DashboardStats> {
    return fetchFromGateway<DashboardStats>('/api/workforce/dashboard/stats', {
      params: {
        start_date: startDate,
        end_date: endDate,
        ...(officeId && { office_id: officeId }),
      },
    });
  },

  async getEmployees(
    startDate?: string,
    endDate?: string
  ): Promise<Employee[]> {
    return fetchFromGateway<Employee[]>('/api/workforce/employees', {
      params: {
        ...(startDate && { start_date: startDate }),
        ...(endDate && { end_date: endDate }),
      },
    });
  },

  async getDepartments(officeId?: string): Promise<Department[]> {
    return fetchFromGateway<Department[]>('/api/workforce/departments', {
      params: {
        ...(officeId && { office_id: officeId }),
      },
    });
  },

  async getSickness(
    startDate: string,
    endDate: string,
    activeOnly?: boolean
  ): Promise<Sickness[]> {
    return fetchFromGateway<Sickness[]>('/api/workforce/sickness', {
      params: {
        start_date: startDate,
        end_date: endDate,
        ...(activeOnly && { active_only: 'true' }),
      },
    });
  },

  async getLeave(
    startDate?: string,
    endDate?: string,
    status?: 'pending' | 'approved' | 'rejected'
  ): Promise<Leave[]> {
    return fetchFromGateway<Leave[]>('/api/workforce/leave', {
      params: {
        ...(startDate && { start_date: startDate }),
        ...(endDate && { end_date: endDate }),
        ...(status && { status }),
      },
    });
  },
};
```

### 4. Permission Requirements

**Required Permissions**:
- `workforce.read` - Read access to workforce data
- OR `dashboards.read` - Read access to dashboards (may include workforce)

**Permission Assignment**:
- Add `workforce.read` permission to appropriate roles
- Assign roles to users who need Staff Insights access

### 5. Data Scoping

**Scope Filtering Rules**:

1. **If `scope.all === true`**: Return all data (no filtering)
2. **If `scope.venues` is set**: Filter by `OfficeId` matching venue IDs
3. **If `scope.countries` is set**: Filter by office's country (requires join)
4. **If `scope.regions` is set**: Filter by office's region (requires join)

**Implementation Location**: `L3_gateway/src/utils/scope-filter.ts`

**Filter Functions**:
```typescript
export function filterEmployeesByScope(
  employees: Employee[],
  scope: Scope | null
): Employee[] {
  if (!scope || scope.all === true) {
    return employees;
  }
  
  if (scope.venues && scope.venues.length > 0) {
    return employees.filter(emp => 
      emp.officeId && scope.venues.includes(emp.officeId)
    );
  }
  
  return employees;
}

export function filterStatsByScope(
  stats: DashboardStats,
  scope: Scope | null
): DashboardStats {
  // For stats, we may need to recalculate based on filtered data
  // This is more complex - may need to re-query L4a with scope filters
  // For now, return as-is if scope.all, otherwise L4a should handle filtering
  return stats;
}
```

## Data Transformation Points

### 1. L5d Workers (Already Implemented)
- **Location**: `L5_runtime/L5d_workers/worker/jobs/workforce/*.py`
- **Transforms**: Nostradamus API format → Internal database schema
- **Stores**: Transformed data in `workforce.*` tables

### 2. L4a App Services (To Implement)
- **Location**: `L4_services/L4a_app_services/app/api/v1/workforce/`
- **Transforms**: Database rows → Aggregated dashboard stats
- **Calculates**: KPIs, counts, percentages, averages

### 3. L3 Gateway (To Implement)
- **Location**: `L3_gateway/src/handlers/workforce.handler.ts`
- **Transforms**: Full dataset → Scope-filtered dataset
- **Filters**: By country/venue/region restrictions

### 4. L2 Frontend (Already Implemented)
- **Location**: `L2_frontend/src/app/reporting/dashboards/staff-insights/page.tsx`
- **Transforms**: API response → UI components
- **Displays**: Charts, lists, KPIs

## Security Checkpoints

### 1. L3 Gateway - Session Authentication
- **Location**: `sessionAuth` middleware
- **Checks**: Valid session, non-expired AccessProfile
- **Action**: Return 401 if invalid

### 2. L3 Gateway - Permission Check
- **Location**: `requirePermission('workforce.read')` middleware
- **Checks**: User has required permission in AccessProfile
- **Action**: Return 403 if missing

### 3. L3 Gateway - Scope Filtering
- **Location**: Handler functions
- **Checks**: Resource is within user's scope (country/venue)
- **Action**: Filter out unauthorized data

### 4. L4a App Services - S2S Authentication
- **Location**: L4a middleware
- **Checks**: Valid S2S token from L3
- **Action**: Return 401 if invalid

## Summary

**Data Flow**:
1. L2 → L3: Frontend requests data with session cookie
2. L3: Validates session, checks permissions, forwards to L4a
3. L4a: Queries L5a database, aggregates data, returns stats
4. L3: Filters data by user's scope (country/venue)
5. L2: Receives filtered data, displays in dashboard

**Transformation Points**:
- L5d Workers: API → Database (already done)
- L4a: Database → Aggregated stats (to implement)
- L3: Full data → Scope-filtered data (to implement)
- L2: API response → UI (already done)

**Security Checkpoints**:
- L3: Session authentication ✅
- L3: Permission check ✅
- L3: Scope filtering (to implement)
- L4a: S2S authentication ✅

