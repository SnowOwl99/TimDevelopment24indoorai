---
name: HR Employee Management Rework
overview: "Phased rework of HR Employee Management: Phase A fixes API mismatches and builds request overview + detail panel (L2 only). Phase B adds employee configuration with hierarchical accordion layout and new backend for role permissions + function mappings. Phase C builds full contract template management with Loket integration, master templates, and generation."
todos:
  - id: a1-api-client-fix
    content: "Phase A: Fix hrApi methods in client.ts -- remove getVenues, fix rejectRequest payload, fix response shapes (plain arrays), fix create fields, add getSignatureStatus + convertToEmployee + getFunctionMappings"
    status: completed
  - id: a2-types-fix
    content: "Phase A: Fix HR types in types.ts -- update HREmployeeRequest (first/last name, all missing fields), fix HRSalaryMapping, fix HRContractTemplate, add ContractAction, SignatureStatus, FunctionMapping types"
    status: completed
  - id: a3-constants
    content: "Phase A: Create employee-management/constants.ts with status labels, colors, Loket status pipeline, termination/change labels"
    status: completed
  - id: a4-page-shell
    content: "Phase A: Rework page.tsx as thin shell -- permission guard with skeleton, header, summary cards, three main tabs (Requests / Employee Config / Contract Management)"
    status: completed
  - id: a5-request-overview
    content: "Phase A: Build components/request-overview.tsx -- filter bar (search, venue, status, type, onboarding status, submitted by, date range) + request table matching MVP layout"
    status: completed
  - id: a6-request-detail
    content: "Phase A: Build components/request-detail-panel.tsx -- Sheet slide-over with Loket status timeline stepper, employee details, context-dependent action buttons, contract history"
    status: completed
  - id: a1b-backend-bugfixes
    content: "Phase A: Fix pre-existing L3/L4a bugs -- L3 salary-mappings drops query params, L3 onboarding-pipeline req reference error, L4a db.rollback()+commit() loses loket_status, L4a venue_name missing from EmployeeRequestResponse"
    status: completed
  - id: a7-ops-dashboard-fixes
    content: "Phase A: Fix Ops employee management (replace getVenues, fix types), HR dashboard (replace getVenues), HR landing (add Dashboard tile)"
    status: completed
  - id: b1-function-mapping-api
    content: "Phase B: Add L4a CRUD API for hr.EmployeeTypeFunctionMappings (GET/POST/PUT/DELETE) + L3 route under /api/hr/function-mappings"
    status: completed
  - id: b2-request-permissions-schema
    content: "Phase B: Create hr.EmployeeTypeRequestPermissions schema (employee_type_id, request_type, min_requester_level, min_approver_level) + migration + L4a API + L3 route"
    status: completed
  - id: b3-loket-reference-data
    content: "Phase B: Create loket.* schema (loket.Employers, loket.PayrollAdministrations, loket.Functions, loket.DocumentTemplates) following Exact/SpendCloud pattern + L4b appdb + L4a proxy + L3 routes + add 'loket' as source system in venue management"
    status: completed
  - id: b4-employee-config-ui
    content: "Phase B: Build components/employee-config-panel.tsx -- hierarchical accordion per employee type with role permissions, function mappings (from Loket ref data), salary mappings sections"
    status: completed
  - id: b5-loket-data-fetching
    content: "Phase B: Create L5d async sync jobs for employers + payroll-administrations (extending LoketSyncJobBase), plus on-demand L4a endpoints for functions + document templates (small, no job needed). Wire fetch buttons in UI."
    status: completed
  - id: c1-l4b-template-endpoints
    content: "Phase C: Add L4b Loket client methods for document templates (get_document_templates, upload_document_template, delete_document_template) + L4b router endpoints"
    status: completed
  - id: c2-contract-mapper-schema
    content: "Phase C: Create hr.ContractTypeMappings schema (employee_type_id, venue_id, contract_type, loket_template_id, template_name, age_from, age_to, description, display_order, is_active) + hr.MasterTemplates + hr.GeneratedTemplates"
    status: completed
  - id: c3-contract-mapper-api
    content: "Phase C: Build L4a contract template management service + API (fetch from Loket, mapping CRUD, master template upload, generate from master, push to Loket)"
    status: completed
  - id: c4-contract-mgmt-ui
    content: "Phase C: Build components/contract-management-panel.tsx -- fetch templates, mapping table, master template upload, generation, push to Loket"
    status: completed
  - id: c5-scheduled-triggers
    content: "Phase C: Add scheduled triggers for loket.sync.employers (daily) and loket.sync.payroll-administrations (daily) in create-loket-job-definitions.sql. Functions and document templates stay on-demand only."
    status: completed
isProject: false
---

# HR Employee Management Rework

## Context

The HR Employee Management page is scaffolded but non-functional due to API client mismatches and incomplete UI. The MVP app (screenshots provided) had a rich feature set across separate pages: Employee Requests, Contract Template Mapper, Contract Template Management (with master templates), Employee Types, Salary Mappings, Role Permissions, and Mailing Rules. This plan consolidates all of those (except Mailing Rules, which stays separate) into a single unified HR Employee Management page with three main tabs.

The entire backend for Phase A already exists (L3/L4a/L4b/L5d). Phases B and C require new backend work (L5a schema + L4a/L4b API).

---

## Architecture: Three-Tab Layout

```mermaid
flowchart TB
    subgraph page [HR Employee Management]
        tab1["Tab 1: Requests"]
        tab2["Tab 2: Employee Configuration"]
        tab3["Tab 3: Contract Management"]
    end

    subgraph tab1_content [Request Overview]
        filters["Filter Bar"]
        reqTable["Request Table"]
        detailPanel["Detail Slide-over"]
        timeline["Loket Status Timeline"]
        actions["Action Buttons"]
    end

    subgraph tab2_content [Employee Configuration]
        accordion["Accordion per Employee Type"]
        rolePerms["Role Permissions"]
        funcMap["Function Mappings per Venue"]
        salaryMap["Salary Mappings per Age"]
    end

    subgraph tab3_content [Contract Management]
        loketTemplates["Fetched Loket Templates"]
        contractMapper["Contract Type Mappings"]
        masterTemplates["Master Templates"]
        generated["Generated Templates"]
    end

    tab1 --> tab1_content
    tab2 --> tab2_content
    tab3 --> tab3_content
    filters --> reqTable
    reqTable -->|"click row"| detailPanel
    detailPanel --> timeline
    detailPanel --> actions
    accordion --> rolePerms
    accordion --> funcMap
    accordion --> salaryMap
```



---

## Phase A: Request Overview + API Fixes (L2 only)

All backend exists. Frontend-only changes + targeted L3/L4a bug fixes discovered in review.

### A1: Fix API client ([L2_frontend/src/lib/api/client.ts](L2_frontend/src/lib/api/client.ts))

Lines 2805-2903, the `hrApi` object:

- **Remove** `getVenues()` (calls non-existent `/api/hr/venues`). Pages use `apiClient.venue.venues.getAll()` instead.
- **Fix** `rejectRequest(id, reason)`: send `{ rejection_reason: reason }` not `{ reason }`.
- **Fix** `getEmployeeTypes()`: return type is `HREmployeeType[]` (plain array), not `{ types: [] }`.
- **Fix** `getSalaryMappings(params)`: return type is `HRSalaryMapping[]`, filter param is `employee_type_id` not `venue_id`.
- **Fix** `getContractTemplates()`: return type is `HRContractTemplate[]`, not `{ templates: [] }`.
- **Fix** `getLoketEmployers()`: return type is `LoketEmployerMapping[]`, not `{ employers: [] }`.
- **Fix** `createSalaryMapping(data)`: fields are `{ employee_type_id, age_from, age_to, base_salary, holiday_money, holiday_pay }`.
- **Fix** `createContractTemplate(data)`: fields are `{ name, loket_template_id?, employment_type }`.
- **Add** `getSignatureStatus(requestId)`: GET `/api/hr/requests/${id}/signature-status`.
- **Add** `convertToEmployee(requestId)`: POST `/api/hr/requests/${id}/convert`.
- **IMPORTANT**: When changing return types from wrapper objects to plain arrays, search ALL call sites for destructuring patterns (`{ types }`, `{ mappings }`, `{ templates }`, `{ employers }`) and update them. Use TypeScript strict mode to catch these at compile time.

### A2: Fix frontend types ([L2_frontend/src/lib/api/types.ts](L2_frontend/src/lib/api/types.ts))

`**HREmployeeRequest`** -- replace `employee_name` with actual L4a fields:

- **Keep** `request_id` as the primary key accessor (L4a uses `serialization_alias="request_id"` in `EmployeeRequestResponse`). Do NOT switch to `employee_request_id`.
- Add: `employee_first_name`, `employee_last_name`, `rejection_reason`, `birth_date`, `end_date`, `change_type`, `change_old_value`, `change_new_value`, `termination_type`, `loket_concept_employee_id`, `loket_employee_id`, `approver_user_id`, `loket_employer_id`, `approved_at`, `rejected_at`, `completed_at`
- **Add** `venue_name?: string` (currently missing from L4a `EmployeeRequestResponse` -- must also be added there, or resolved client-side from venue list)
- Remove: `employee_name` (compute as `${first} ${last}` in UI helper)
- **Fix** `LoketEmployerMapping` field naming: frontend `loket_employer_id` maps to backend `loket_employer_external_id`, frontend `mapping_id` maps to backend `loket_employer_id`

`**HRSalaryMapping`** -- align with `SalaryMappingResponse`:

```typescript
{ salary_mapping_id: string; employee_type_id: string; age_from: number; age_to: number;
  base_salary: number; holiday_money: number; holiday_pay: number; is_active: boolean }
```

`**HRContractTemplate**` -- align with `ContractTemplateResponse`:

```typescript
{ contract_template_id: string; name: string; loket_template_id?: string;
  employment_type: string; is_active: boolean }
```

**Add** `ContractAction` and `SignatureStatusResponse` types.

### A1b: L3/L4a bug fixes discovered in review

These are pre-existing bugs in the backend that will impact the HR rework:

- **L3 salary-mappings drops query params** ([L3_gateway/src/routes/hr.routes.ts](L3_gateway/src/routes/hr.routes.ts) lines 197-207): Handler uses `_req` and never forwards `employee_type_id` filter to L4a. Fix: forward query params like the `/requests` route does.
- **L3 onboarding-pipeline `req` reference error** ([L3_gateway/src/routes/hr.routes.ts](L3_gateway/src/routes/hr.routes.ts) lines 285-297): Handler parameter is `_req` but body references `req.user?.userId`. Change `_req` to `req`.
- **L4a `db.rollback()` then `db.commit()` silently loses loket_status** ([L4_services/L4a_app_services/app/services/hr/employee_request_service.py](L4_services/L4a_app_services/app/services/hr/employee_request_service.py) lines 342-346, 389-391, 432-434, 480-482): When Loket calls fail, `loket_status = "failed"` is set then immediately rolled back. Fix: rollback first, re-fetch the object, then set status and commit.
- **L4a venue_name missing from EmployeeRequestResponse** ([L4_services/L4a_app_services/app/models/schemas/hr.py](L4_services/L4a_app_services/app/models/schemas/hr.py)): Add `venue_name: Optional[str] = None` and populate it from the venue relationship in the service layer.

### A3: Constants file

**New file:** `L2_frontend/src/app/departments/hr/employee-management/constants.ts`

Note: No other page in the codebase uses a separate `constants.ts` -- the inline pattern is more common. However, these constants are shared across 4+ components in this directory (request-overview, request-detail-panel, employee-config-panel, page shell), so a shared file is justified here.

- `REQUEST_TYPE_LABELS`: `{ new: 'New Employee', extension: 'Extension', change: 'Change', ending: 'Ending' }`
- `STATUS_BADGE_VARIANTS`: status -> badge color mapping. Also provide a helper `statusBadgeClass(status: string)` to avoid duplicating the map in multiple components.
- `LOKET_STATUS_PIPELINE`: ordered array of all Loket statuses
- `LOKET_STATUS_LABELS`: Dutch display labels for each Loket status stage
- `TERMINATION_TYPE_LABELS`, `CHANGE_TYPE_LABELS`, `EMPLOYMENT_TYPE_LABELS`

### A4: Page shell

**Rewrite:** `L2_frontend/src/app/departments/hr/employee-management/page.tsx` (~200 lines)

- Permission guard with loading skeleton (use `isLoading` from `usePermissions()`, same fix as brand mapping)
- Header: "Employee Management" with `UserCog` icon, subtitle
- Summary cards: Total requests, Pending approval, In progress (processing), Completed this month
- Three tabs: **Requests** (default) | **Employee Configuration** (`hr-config.read`) | **Contract Management** (`hr-config.read`)
- Top-level data fetching: venues list (from `apiClient.venue.venues.getAll()`), requests (from `apiClient.hr.getRequests()`)

### A5: Request overview

**New file:** `L2_frontend/src/app/departments/hr/employee-management/components/request-overview.tsx` (~300 lines)

Based on MVP screenshot layout:

- **Filter bar** (2 rows matching MVP):
  - Row 1: Search, Request Type select, Approval Status select, Onboarding Status select
  - Row 2: Venue select, Submitted By select, Date From, Date To
  - "Poll Signature Status" button (calls batch poll), "Reset Filters" button
- **Request table** columns (matching MVP): Employee Name, Request Type (badge), Venue, Submitted By, Approval Status (colored badge), Onboarding Status (colored badge), Submitted Date, Actions (View Details link)
- Employee name computed as `${employee_first_name} ${employee_last_name}`

### A6: Request detail panel

**Prerequisite:** Create `L2_frontend/src/components/ui/sheet.tsx` (shadcn/ui Sheet component). No Sheet component currently exists in the project -- this will be the first use, built as a shared component for reuse by other pages.

**New file:** `L2_frontend/src/app/departments/hr/employee-management/components/request-detail-panel.tsx` (~400 lines)

Uses shadcn `Sheet` (slide-over from right):

- **Header**: Employee full name, request type badge, venue name
- **Loket Status Timeline**: Vertical stepper based on `LOKET_STATUS_PIPELINE`. Each step: status label, timestamp if completed, checkmark if done, highlighted if current, dimmed if future. Statuses: `pending_approval` -> `approved` -> `sent_to_loket` -> `invulformulier_verstuurd` -> `invulformulier_ingevuld` -> `contract_aangemaakt` -> `contract_verstuurd` -> `bij_werknemer` -> `bij_werkgever` -> `ondertekend` -> `werknemer_aangemaakt`
- **Details grid**: Fields vary by request type:
  - New: email, birth date, employment type, employee type, start date, hours/week
  - Extension: current end date, new end date
  - Change: change type, old value, new value
  - Ending: termination type, end date
- **Action buttons** (guarded by permissions, context-dependent):
  - `pending_approval`: Approve + Reject (with reason textarea)
  - After approval, needs contract: Generate Contract
  - After contract generated: Send Contract (initiate signature)
  - After signature sent: Check Signature Status (show signer details)
  - After signed: Convert to Employee
- **Contract Actions history**: Small table of `ContractAction` records
- **Timestamps**: created, approved, rejected, completed

### A7: Ops page + Dashboard + Landing fixes

- **Ops** ([L2_frontend/src/app/departments/ops/employee-management/page.tsx](L2_frontend/src/app/departments/ops/employee-management/page.tsx)): Replace `apiClient.hr.getVenues()` with `apiClient.venue.venues.getAll()`, update type references (`employee_first_name`/`employee_last_name`), fix `getEmployeeTypes()` response shape, add permission loading guard.
- **Dashboard** ([L2_frontend/src/app/departments/hr/dashboard/page.tsx](L2_frontend/src/app/departments/hr/dashboard/page.tsx)): Replace `apiClient.hr.getVenues()`.
- **HR Landing** ([L2_frontend/src/app/departments/hr/page.tsx](L2_frontend/src/app/departments/hr/page.tsx)): Add Dashboard tile with permission `hr-overview.read`.

---

## Phase B: Employee Configuration (L5a + L4a + L3 + L2)

Touches 3+ layers. Builds the hierarchical employee type configuration panel.

### B1: Function Mapping CRUD API

The `hr.EmployeeTypeFunctionMappings` table already exists (employee_type_id + venue_id -> loket_function_key, loket_function_name). Just needs API exposure.

- **L4a**: Add endpoints. If `hr.py` exceeds ~500 lines after adding B1+B2+B3 endpoints, extract configuration CRUD into a new `L4_services/L4a_app_services/app/api/v1/hr_config.py` sub-router (same `/hr` prefix). Follow the existing `@staticmethod` service pattern used in `EmployeeRequestService`.
  - `GET /hr/function-mappings?employee_type_id=...` -> list mappings
  - `POST /hr/function-mappings` -> create mapping
  - `PUT /hr/function-mappings/{id}` -> update
  - `DELETE /hr/function-mappings/{id}` -> delete
- **L4a schemas**: `FunctionMappingResponse`, `FunctionMappingCreateRequest` (employee_type_id, venue_id, loket_function_key, loket_function_name)
- **L3**: Add routes under `/api/hr/function-mappings` with `hr-config.read`/`hr-config.write` permissions (dash-separated, matching existing HR convention). If `hr.routes.ts` exceeds ~500 lines, extract into `hr-config.routes.ts`.
- **L2 client**: Add `hrApi.getFunctionMappings()`, `createFunctionMapping()`, `updateFunctionMapping()`, `deleteFunctionMapping()`

### B2: Employee Type Request Permissions schema + API

**New schema** `hr.EmployeeTypeRequestPermissions` (NOT `hr.RolePermissions` -- that name collides conceptually with `um.RolePermissions` which maps system permissions to roles):

```sql
CREATE TABLE hr.EmployeeTypeRequestPermissions (
    PermissionId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    EmployeeTypeId UNIQUEIDENTIFIER NOT NULL REFERENCES hr.EmployeeTypes,
    RequestType VARCHAR(20) NOT NULL CHECK (RequestType IN ('new','extension','change','ending')),
    MinRequesterLevel VARCHAR(10) NOT NULL CHECK (MinRequesterLevel IN ('VM','AVM','RM','CM','MD')),
    MinApproverLevel VARCHAR(10) NOT NULL CHECK (MinApproverLevel IN ('RM','CM','MD')),
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (EmployeeTypeId, RequestType)
);
```

**Review corrections applied:**

- Renamed from `hr.RolePermissions` to `hr.EmployeeTypeRequestPermissions` to avoid confusion with `um.RolePermissions` (system permission assignments).
- Level values use **UPPERCASE** (`'VM'`, `'RM'`, `'CM'`, `'MD'`) to match the existing `VenueManagers.manager_type` convention. `'AVM'` (Assistant Venue Manager) is a new level -- if it doesn't exist in `VenueManagers` yet, it must be added there first.
- **L4a**: CRUD endpoints under `/hr/employee-type-request-permissions` (in new `hr_config.py` sub-router if `hr.py` exceeds 500 lines)
- **L3**: Routes with `hr-config.read`/`hr-config.write` (dash-separated, matching existing HR permission convention)
- **L2 client**: Add `hrApi.getEmployeeTypeRequestPermissions()`, `createEmployeeTypeRequestPermission()`, `deleteEmployeeTypeRequestPermission()`

### B3: Loket Reference Data + Source System in Venue Management

Just like Exact has `divisions` and SpendCloud has `administrations` as fetched reference data, Loket needs the same pattern -- but with MORE reference tables because it's a full bidirectional integration.

**Loket API hierarchy** (from [developer.loket.nl](https://developer.loket.nl)):

```mermaid
flowchart TB
    ProviderNode["Provider (24Indoor)"]
    ProviderNode --> Emp1["Employer (BV entity, ~22 entities)"]
    Emp1 --> PA1["Payroll Administrations"]
    Emp1 --> Func1["Functions (per employer)"]
    Emp1 --> Dept1["Departments (per employer)"]
    Emp1 --> DocT1["Document Templates (per employer, ~691 total)"]
    Emp1 --> CE1["Concept Employees"]
    PA1 --> PP1["Payroll Periods"]
    Emp1 --> RealEmp["Employees"]
    RealEmp --> Employments["Employments"]
```



**Reference data tables** (in a new `loket` schema, following the Exact/SpendCloud pattern):


| Table                          | Loket Source                                      | Used for                                        |
| ------------------------------ | ------------------------------------------------- | ----------------------------------------------- |
| `loket.Employers`              | `GET /providers/employers`                        | Venue mapping dropdown (like `exact.Divisions`) |
| `loket.PayrollAdministrations` | Per employer                                      | Contract template target selection              |
| `loket.Functions`              | Employer metadata                                 | Employee type function mapping                  |
| `loket.DocumentTemplates`      | `GET /providers/employers/{id}/documenttemplates` | Contract template mapper                        |


Pattern: L4b upstream fetch -> L5d sync job (staging + MERGE) -> `loket.`* tables -> L4b appdb read -> L4a proxy -> L3 route -> L2 dropdown. Same as Exact divisions and SpendCloud administrations.

**Full stack for Loket reference data** (mirroring `exact.Divisions` / `spendcloud.Administrations`):

- **L5a schema**: `docs/setup/create-loket-schema.sql` with `loket.Employers`, `loket.PayrollAdministrations`, `loket.Functions`, `loket.DocumentTemplates`
- **L4b upstream**: Existing `GET /loket/employers` in `L4b/app/api/loket.py` calls `loket_client.get_employers()`. Add similar for functions, payroll administrations, document templates.
- **L4b appdb**: New `L4b/app/api/appdb_loket.py` with `GET /appdb/loket/employers`, `GET /appdb/loket/functions`, etc. reading from `loket.`* tables.
- **L4a proxy**: `GET /hr/loket-employers-ref`, `GET /hr/loket-functions-ref` etc. calling L4b appdb (same pattern as `GET /invoices/exact/divisions` in `invoices.py`).
- **L3 routes**: New routes with `hr-config.read` or `admin.venues.read` permissions.
- **L2 client**: Add `apiClient.venue.loketEmployers.getAll()` for venue management dropdown.

**Venue Management** ([L2_frontend/src/app/admin/venue-management/page.tsx](L2_frontend/src/app/admin/venue-management/page.tsx)):

- Add `{ value: 'loket', label: 'Loket (Employers / HR)' }` to `SOURCE_SYSTEM_OPTIONS`
- Add `SearchableSelect` in Edit Mapping modal for `source_system === 'loket'`, populated from `loket.Employers` via reference data endpoint
- **Remove** the separate "Loket Employer Mapping" tab
- Mappings stored in `um.VenueMappings` with `source_system='loket'`, `source_venue_id=Loket employer UUID`

**Migration**: SQL script to move existing `hr.LoketEmployers` rows into `um.VenueMappings`.

**Review correction**: Column name is `LoketEmployerExternalId` (not `ExternalEmployerId`), per `database/hr.py` line 18.

```sql
INSERT INTO um.VenueMappings (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
SELECT VenueId, 'loket', LoketEmployerExternalId, EmployerName, 0
FROM hr.LoketEmployers WHERE IsActive = 1
AND NOT EXISTS (SELECT 1 FROM um.VenueMappings WHERE VenueId = hr.LoketEmployers.VenueId AND SourceSystem = 'loket');
```

**Deployment safety**: The migration has FK implications -- `employee_request_service.py` currently resolves Loket employer from `hr.LoketEmployers`. The safe order is:

1. Deploy migration (INSERT into VenueMappings)
2. Deploy updated L4a code (read from VenueMappings)
3. Do NOT drop `hr.LoketEmployers` until all services are confirmed reading from VenueMappings

**L4a update**: `employee_request_service.py` resolves Loket employer from `um.VenueMappings WHERE source_system = 'loket'`.

### B5: Loket Data Fetching (two patterns)

Not all Loket reference data needs full scheduled sync jobs. Employers and payroll administrations are foundational and change independently of HR actions, so they benefit from actual jobs. Functions and document templates are small, employer-scoped, and only needed when HR is actively configuring -- simple on-demand buttons are sufficient.

**Pattern 1: Scheduled async jobs** (Employers + Payroll Administrations)

These run as proper L5d jobs (same code path for manual trigger and scheduled run):

1. Button click -> `POST /api/hr/loket/sync-employers` -> L4a enqueues `loket.sync.employers` job to Service Bus -> returns `{ jobRunId }`
2. UI shows spinner/progress indicator and polls `GET /api/job-control/runs/{id}` for status
3. L5d worker picks up the job, calls L4b, stages + MERGEs into `loket.Employers`
4. On completion, UI refreshes data from appdb

Jobs (extend `LoketSyncJobBase` from `L5d_workers/worker/jobs/hr/base.py`):

- `**loket.sync.employers`** (`jobs/hr/employers_sync.py` -- already exists as reference): L5d calls L4b `GET /loket/employers` -> staging + MERGE into `loket.Employers`
- `**loket.sync.payroll-administrations`** (`jobs/hr/administrations_sync.py` -- new): L5d calls L4b (new endpoint) per employer -> staging + MERGE into `loket.PayrollAdministrations`

Register in `worker/jobs/hr/__init__.py` (existing `register_hr_jobs` function), `worker/main.py`, and `worker/config.py` per gotcha #3.

**Pattern 2: On-demand L4a buttons** (Functions + Document Templates)

These are small, fast fetches (a few dozen functions per employer, templates paginated but scoped). They run as direct L4a -> L4b calls, not queued jobs. The data volume is trivial, so the L3 timeout concern doesn't apply here:

- **Fetch Functions**: `POST /api/hr/loket/fetch-functions?employer_id=...` -> L4a calls L4b `get_concept_employee_metadata(employer_id)` -> extracts function keys -> upserts into `loket.Functions`. Button in Employee Config > Function Mappings section per employee type.
- **Fetch Document Templates**: `POST /api/hr/loket/fetch-templates?employer_id=...` -> L4a calls L4b `get_document_templates(employer_id)` (paginated) -> upserts into `loket.DocumentTemplates`. Button in Contract Management tab.

These endpoints live in the L4a HR router (or `hr_config.py` sub-router). They return the upserted count and the UI refreshes the relevant table.

### B4: Employee Configuration UI

**New file:** `L2_frontend/src/app/departments/hr/employee-management/components/employee-config-panel.tsx` (~500 lines, may split further)

Hierarchical accordion layout, one card per employee type:

```
[AllRound Medewerker]  [Active badge]  [Edit] [Delete]
  Description: All-Round Medewerker op Vestiging
  
  > Role Permissions
    | Request Type     | Min. Requester Level | Min. Approver Level |
    | New Employee     | VM and up            | RM and up           |
    | Extension        | VM and up            | RM and up           |
    | Change           | RM and up            | CM and up           |
    | Ending           | RM and up            | CM and up           |
    [+ Add Permission]

  > Function Mappings (NL non-franchise only)
    | Venue            | Loket Function Key                      |
    | MT Almelo        | 9ebd69be-efe9-45ac-b4ad-81a9ac930391   |
    | MT Dieren        | 9ebd69be-efe9-45ac-b4ad-81a9ac930391   |
    [+ Add Mapping]

  > Salary Mappings
    | Age Range | Base Salary | Holiday Money | Holiday Pay | Currency | Status |
    | 14-15     | EUR 4.85    | EUR 0.43      | EUR 0.47    | EUR      | Active |
    | 16-16     | EUR 6.08    | EUR 0.53      | EUR 0.59    | EUR      | Active |
    ...
    [+ Add Salary Mapping]
```

- Uses shadcn `Accordion` or `Collapsible` for each employee type
- Each section fetches its data lazily on expand
- CRUD dialogs for adding/editing items in each section
- "Add Employee Type" button at top level
- **Note**: Loket Employer mappings are NOT shown here -- they are managed in Admin > Venue Management as a source system mapping (step B3), consistent with Exact and SpendCloud

---

## Phase C: Contract Template Management (L4b + L4a + L5a + L2)

Touches 4 layers. Builds the full contract management system from the MVP.

### C1: L4b Loket template endpoints

**Update:** [L4_services/L4b_data_access/app/clients/loket.py](L4_services/L4b_data_access/app/clients/loket.py)

Add methods (matching MVP's `loket_client.py`):

- `get_document_templates(employer_id, page_number=1, page_size=250, filter_query=None)` -> GET `/providers/employers/{id}/documenttemplates` (paginated, OData filterable by `targetCategory eq 'Arbeidsovereenkomst'`)
- `upload_document_template(employer_id, description, year, attribute, date_of_alert, target_category, filename, file_content_base64)` -> POST `/providers/employers/{id}/documenttemplates`
- `delete_document_template(employer_id, document_id)` -> DELETE `/providers/employers/{id}/documenttemplates/{docId}`

**Update:** L4b router `loket.py` to expose these as S2S endpoints.

### C2: Contract management schema

**New tables:**

`hr.ContractTypeMappings` -- maps employee type + venue + contract type + age range to a specific Loket template:

```sql
CREATE TABLE hr.ContractTypeMappings (
    MappingId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    EmployeeTypeId UNIQUEIDENTIFIER NOT NULL REFERENCES hr.EmployeeTypes,
    VenueId UNIQUEIDENTIFIER NULL REFERENCES um.Venues,
    ContractType VARCHAR(20) NOT NULL CHECK (ContractType IN ('fulltime','parttime','zero_hours')),
    LoketTemplateId VARCHAR(100) NULL,
    TemplateName NVARCHAR(500) NOT NULL,
    AgeFrom INT NULL,
    AgeTo INT NULL,
    Description NVARCHAR(1000) NULL,
    DisplayOrder INT NOT NULL DEFAULT 0,
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
-- Review correction: add unique constraint to prevent duplicate mappings
CREATE UNIQUE INDEX UQ_ContractTypeMappings_Key
    ON hr.ContractTypeMappings (EmployeeTypeId, ContractType, ISNULL(VenueId, '00000000-0000-0000-0000-000000000000'))
    WHERE IsActive = 1;
```

`hr.MasterTemplates` -- uploaded DOCX templates with salary placeholders:

```sql
CREATE TABLE hr.MasterTemplates (
    MasterTemplateId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    Name NVARCHAR(500) NOT NULL,
    FileName NVARCHAR(255) NOT NULL,
    BlobPath NVARCHAR(1000) NOT NULL UNIQUE,
    Category NVARCHAR(100) NOT NULL DEFAULT 'Arbeidsovereenkomst',
    ContractType VARCHAR(20) NOT NULL CHECK (ContractType IN ('fulltime','parttime','zero_hours')),
    EmployeeTypeId UNIQUEIDENTIFIER NULL REFERENCES hr.EmployeeTypes,
    AgeFrom INT NULL,
    AgeTo INT NULL,
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedBy UNIQUEIDENTIFIER NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
```

`hr.GeneratedTemplates` -- generated from master templates with resolved salary values:

```sql
CREATE TABLE hr.GeneratedTemplates (
    GeneratedTemplateId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    MasterTemplateId UNIQUEIDENTIFIER NOT NULL REFERENCES hr.MasterTemplates,
    Name NVARCHAR(500) NOT NULL,
    FileName NVARCHAR(255) NOT NULL,
    BlobPath NVARCHAR(1000) NOT NULL UNIQUE,
    AgeFrom INT NULL,  -- Review correction: nullable (master may not specify age range)
    AgeTo INT NULL,     -- Review correction: nullable (matches MasterTemplates)
    SalarySnapshot NVARCHAR(MAX) NULL,
    LoketTemplateId VARCHAR(100) NULL,
    PushedToLoketAt DATETIME2 NULL,
    Version NVARCHAR(20) NULL,
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (MasterTemplateId, ISNULL(AgeFrom, -1), ISNULL(AgeTo, -1))
);
```

**Review corrections applied to all three tables:**

- Added unique constraint on `ContractTypeMappings` to prevent duplicate mappings
- Added `UNIQUE (BlobPath)` on both `MasterTemplates` and `GeneratedTemplates`
- Made `GeneratedTemplates.AgeFrom`/`AgeTo` nullable to match `MasterTemplates` (a master with NULL ages generates one template with NULL ages)
- Added `UNIQUE (MasterTemplateId, AgeFrom, AgeTo)` on `GeneratedTemplates` to prevent duplicate generation

### C3: Contract management L4a service + API

**New service:** `L4a_app_services/app/services/hr/contract_template_service.py`

- `fetch_loket_templates(venue_id?)` -- calls L4b to get templates from Loket for all employers (or filtered by venue's employer), returns unified list
- `map_contract_type(mapping_data)` -- create/update a mapping in `hr.ContractTypeMappings`
- `upload_master_template(file, metadata)` -- save DOCX to Azure Blob, create `hr.MasterTemplates` row
- `generate_from_master(master_template_id, age_ranges?)` -- for each age range, resolve salary values from `hr.SalaryMappings`, replace `{{baseSalary}}`, `{{holidayPay}}`, `{{holidayMoney}}`, `{{TotalSalaryHourly}}` in DOCX using `python-docx-template` library (NOT raw string replacement -- DOCX is XML and needs proper handling to avoid corruption from `&`, `<`, `>` in values), save generated template to blob + DB. Format decimal values with explicit locale (dot separator) before substitution.
- `push_to_loket(generated_template_id, employer_ids)` -- upload generated DOCX to selected Loket administrations via L4b
- `get_mapping_progress()` -- count mapped vs total templates

**L4a router:** New endpoints under `/hr/contract-management/`*

**L3 routes:** New routes with `hr-config.read`/`hr-config.write`

### C4: Contract Management UI

**New file:** `L2_frontend/src/app/departments/hr/employee-management/components/contract-management-panel.tsx` (~500 lines, may split)

Three sub-tabs matching MVP:

**Sub-tab 1: Contract Type Mappings** (main view)

- Header buttons: "Fetch Templates" (from Loket), "Clear Templates", "+ Add Contract Type", "Contract Management" (opens modal)
- Filter bar: Contract Type, Employee Type, Venue, Age From, Age To
- Mapping Progress bar (X of Y mapped, Z%)
- "Fetched Loket Templates" section: table of templates from Loket (Template Name, Category, Template ID)
- "Mapped Contract Types" table: Employee Type, Venue badge, Contract Type, Template Name, Loket Template (green linked badge), Age Range, Description, Status, Actions (Edit, Delete)

**Sub-tab 2: Master Templates**

- Upload DOCX button with metadata form (name, category, contract type, employee type, age range)
- Table of uploaded master templates
- "Generate Templates" button per master template (generates for all salary mapping age ranges)
- Placeholder reference panel ({{baseSalary}}, {{holidayPay}}, etc.)

**Sub-tab 3: Generated Templates**

- Table of generated templates (from master templates + salary data)
- Per template: "Push to Loket" button (select target administrations)
- Status column: Generated / Pushed (with date)

### C5: Scheduled Triggers for Loket Sync Jobs

The job classes are created in B5. This step only adds scheduled triggers for the two jobs that warrant automatic refresh. Functions and document templates are on-demand only (B5 Pattern 2).

Job schedule definitions in `docs/setup/create-loket-job-definitions.sql`:

- `**loket.sync.employers`**: Daily 04:00 UTC. Keeps `loket.Employers` fresh for venue mapping dropdowns.
- `**loket.sync.payroll-administrations`**: Daily 04:30 UTC. Keeps `loket.PayrollAdministrations` fresh for contract template target selection.

Functions and document templates are NOT scheduled -- they are fetched on-demand via buttons in the HR pages (B5 Pattern 2). They're small, employer-scoped, and only relevant when HR is actively configuring.

---

## Implementation Order

The phases are ordered for progressive buildout:

1. **Phase A** (L2 only + targeted L3/L4a bug fixes): Build the full frontend UI -- page shell, request overview, request detail, all tabs. Wire to existing L4a endpoints where available. Where backend doesn't exist yet, use placeholder state/disabled buttons. Fix pre-existing L3/L4a bugs discovered in review.
2. **Phase B** (L5a + L4a + L3 + L5d + L2): Create reference data tables, add Loket as source system, build employee config accordion, create async sync jobs that also serve as manual fetch triggers.
3. **Phase C** (L4b + L4a + L5a + L2): Build the full contract management system -- template fetching, mapping, master templates with generation, push to Loket. Add scheduled triggers for sync jobs.

Within each phase, the order is: **frontend first** (see the shape of the data), **then backend wiring** (make the buttons work), **then jobs** (automate what was manual).

**Deployment order for Phase B** (CRITICAL -- schema must precede service deployments):

1. Run `create-loket-schema.sql` (create `loket.`* tables)
2. Run `hr.EmployeeTypeRequestPermissions` migration
3. Deploy L4b (new appdb endpoints)
4. Deploy L4a (new proxy + CRUD endpoints)
5. Deploy L3 (new routes)
6. Deploy L5d (new sync jobs + registration)
7. Deploy L2 (UI referencing new endpoints)
8. Run `hr.LoketEmployers` -> `um.VenueMappings` migration
9. Verify all services read from VenueMappings, then deprecate `hr.LoketEmployers`

---

## Onboarding Token Race Condition Fix

The MVP had a known issue where tokens would appear "already used" when they weren't. The current L4a `onboarding_service.py` has the same vulnerability:

**Root cause:** `validate_token()` and `submit_form()` both check `token_used_at` independently without a DB-level lock. Two concurrent requests can both pass validation before either commits the "used" flag.

**Fix (in Phase A, as part of the L4a onboarding service):**

Use optimistic concurrency with **raw SQL** (not ORM attribute assignment). The current code uses `onboarding.token_used_at = now; db.commit()` which generates `UPDATE ... SET TokenUsedAt = :val WHERE OnboardingRequestId = :id` -- this has NO `AND TokenUsedAt IS NULL` clause, so the race persists with ORM-level fixes.

```python
result = db.execute(
    text("UPDATE hr.OnboardingRequests SET TokenUsedAt = :now WHERE Token = :token AND TokenUsedAt IS NULL"),
    {"now": now, "token": token}
)
if result.rowcount != 1:
    raise HTTPException(400, "Token already used")
db.commit()
```

Then `db.refresh(onboarding)` to get the updated ORM object. This is the only correct approach -- ORM attribute assignment cannot express the conditional WHERE clause needed for atomicity.

---

## File structure (final)

```
L2_frontend/src/app/departments/hr/employee-management/
  page.tsx                                    -- Shell (Phase A)
  constants.ts                                -- Shared constants (Phase A)
  components/
    request-overview.tsx                       -- Filters + table (Phase A)
    request-detail-panel.tsx                   -- Slide-over detail (Phase A)
    employee-config-panel.tsx                  -- Accordion config (Phase B)
    contract-management-panel.tsx              -- Contract mgmt (Phase C)
```

---

## Key MVP patterns to preserve

From the screenshots:

- **Request Overview**: Two-row filter bar, "Poll Signature Status" button, colored badges for both Approval Status and Onboarding Status as separate columns
- **Employee Types**: Type Name, Description, Loket Function, Display Order, Status, Edit/Delete
- **Salary Mappings**: Employee Type, Age Range, Base Salary (EUR formatted), Holiday Money, Holiday Pay, Currency, Status, Edit/Delete
- **Role Permissions**: Role, Employee Type, Request Type, Status, Delete
- **Contract Template Mapper**: Filter bar with progress, split view (Loket templates above, mapped types below), venue badges
- **Contract Management modal**: Tabs for Loket Templates / Master Templates / Generated Templates

---

## Bulletproof Review Findings (consolidated)

Three-lens review completed. All CRITICAL and HIGH findings have been incorporated into the plan above. Remaining items to track during implementation:

### Addressed in plan (corrections applied above)


| #   | Finding                                       | Lens  | Resolution                                                |
| --- | --------------------------------------------- | ----- | --------------------------------------------------------- |
| 1   | Token race fix must use raw SQL, not ORM      | Code  | Explicit raw SQL example added to onboarding section      |
| 2   | `serialization_alias="request_id"` renames PK | Code  | A2 now specifies keeping `request_id` as primary accessor |
| 3   | `venue_name` missing from response            | Code  | A1b adds L4a schema fix                                   |
| 4   | Migration SQL uses wrong column name          | Code  | B3 migration corrected to `LoketEmployerExternalId`       |
| 5   | `db.rollback()`+`commit()` loses status       | Code  | A1b adds L4a bug fix                                      |
| 6   | L3 salary-mappings drops query params         | Code  | A1b adds L3 bug fix                                       |
| 7   | L3 onboarding-pipeline `req` ref error        | Code  | A1b adds L3 bug fix                                       |
| 8   | `hr.RolePermissions` naming collision         | Arch  | Renamed to `hr.EmployeeTypeRequestPermissions`            |
| 9   | Level values case mismatch                    | Code  | B2 now uses UPPERCASE (`'VM'`, `'RM'`)                    |
| 10  | Sync fetch must be async                      | Arch  | B5 converted to async job pattern                         |
| 11  | No Sheet component                            | Reuse | A6 prerequisite added                                     |
| 12  | `LoketSyncJobBase` exists                     | Reuse | B5/C5 specify extending it                                |
| 13  | Router size limits                            | Reuse | B1 mentions `hr_config.py` split                          |
| 14  | Phase C tables lack unique constraints        | Code  | C2 schemas updated with UNIQUE indexes                    |
| 15  | `GeneratedTemplates` age NOT NULL mismatch    | Code  | C2 made nullable                                          |
| 16  | DOCX template needs proper library            | Code  | C3 specifies `python-docx-template`                       |
| 17  | Deployment order                              | Arch  | Explicit 9-step deployment order added                    |
| 18  | Migration FK safety                           | Arch  | B3 includes safe migration order                          |


### Track during implementation (not requiring plan changes)

- **Return shape breaking**: When A1 changes wrapper objects to plain arrays, grep for destructuring patterns (`{ types }`, `{ mappings }`) across all call sites
- `**LoketEmployerMapping` field naming**: Frontend `loket_employer_id` = backend `loket_employer_external_id` -- verify during A2
- **Salary mapping `.first()` non-deterministic**: Add `ORDER BY` when querying salary mappings in `loket_mapper_service.py`
- **Contract template default `"parttime"`**: Make the default explicit or raise error if NULL in `contract_lifecycle_service.py`
- **L4a CRUD error handling**: Consider `handle_db_error` context manager to deduplicate try/except across new endpoints
- **React Query keys**: Use `['hr', 'loket-functions']` etc. with `staleTime: 5 * 60 * 1000` for reference data
- **Venue list reuse**: A5 filter bar should reuse the same `venuesQuery` as the page shell, not make a separate call
- `**Accordion` component**: B4 is the first real usage in app pages -- verify it works with dynamic content + lazy loading

