# Dashboard and Data Scope

This document describes how **data scope** (which data a user can see) is determined and enforced across L2, L3, and L4a.

## Three dimensions of data scope

Data scope is determined by three independent dimensions:

| Dimension | Controls | Meaning |
|-----------|----------|---------|
| **Role** | Data pools / schemas | Which data sources and schemas the user can query (e.g. workforce, finance, ops datasets). |
| **Department** | Dashboards | Which reporting dashboards the user can see (e.g. Ops, Finance, IT&D). |
| **Venue management** | Venues within dashboards | Which venues (offices/locations) the user can see data for *within* the dashboards they have access to. |

So: **role** gates which data pools/schemas you have access to; **department** gates which dashboards; **venue management** gates which venues appear in those dashboards. Enforcement of each dimension is described in the sections below.

## Data scope (venues, countries, regions)

- **Definition**: A user’s *venue-level data scope* is the set of venues, countries, and/or regions they are allowed to see data for. It is derived from **venue management** assignments and/or the **scopes** on their role assignments (merged: union of venues, countries, regions; if any role has `scope.all`, the user has full access).
- **Where it’s shown**: **User Management** (Admin → User Management): each user card and the edit modal show “Data scope” and “Reporting dashboards” (see below). Role-level scope is stored in `um.UserRoles.ScopeJson` and returned in `GET /api/admin/users` and `GET /api/admin/users/:id` (each role has a `scope` field).
- **Enforcement**:
  - **L2**: Does not apply scope to data; it only displays scope in User Management.
  - **L3**: When proxying workforce or other data APIs to L4a, passes the user’s scope (e.g. `venue_ids`, `country_codes`) so L4a can filter results. See `L3_gateway/src/utils/scope-filter.ts` and workforce routes that call `getUserAccessibleOfficeIds` or `extractScope`.
  - **L4a**: Applies scope when returning dashboard/workforce data (e.g. filter by user’s accessible offices/venues). IT & Development is exempt (full access) where department-based rules apply.

## Department-based dashboard access

- **Rule**: Users may only see **reporting dashboards** that belong to their **assigned department(s)**. **IT & Development** is exempt and has **full access** to all departments’ dashboards (as the dev team).
- **Assigned department**: Comes from User Management (`User.department_id` → `um.Departments`), not from Entra. See profile builder and department access logic in L4a and L2.

### Enforcement

1. **L2 (frontend)**  
   - **Reporting → Dashboards**: The list of dashboards and the department filter are restricted using `useDepartmentAccess()`:
     - If `canAccessAllDepartments` (IT&D): all departments and all dashboards are shown.
     - Otherwise: only departments in `allowedDepartmentSlugs` and only dashboards whose `department` is in that set are shown.
   - Each dashboard tile is tagged with a `department` (e.g. `ops`, `finance`, `it-development`). Visibility is filtered by the user’s allowed departments.

2. **L3**  
   - When returning a **list of dashboards** (e.g. `GET /api/dashboards`), L3 should filter the list by the user’s allowed departments (from `accessProfile.user.department` or derived role/department): only return dashboards the user is allowed to see. IT&D: return all.
   - When proxying **dashboard data** (e.g. workforce stats, report data) to L4a, L3 already passes user identity and scope; L4a is responsible for applying scope and, where applicable, department so that returned data is limited to the user’s venues and allowed departments.

3. **L4a**  
   - When returning dashboard metadata or dataset lists, filter by the user’s department(s): only include dashboards/datasets for the user’s assigned department(s). IT&D: include all.
   - When returning **dashboard data** (e.g. workforce aggregates, report results), apply both:
     - **Scope**: restrict to the user’s venues/countries/regions (from merged role scope or venue assignments).
     - **Department**: where the dataset or dashboard is department-specific, restrict to the user’s assigned department(s). IT&D: no department restriction.

## User Management: Data scope and dashboard access display

- **Data scope**: Effective scope (merged from all role scopes) is shown as “Data scope” with a short summary: “Full access”, “Not restricted”, or “N venue(s), …” etc.
- **Reporting dashboards**: Shown as “Dashboards” / “Reporting dashboards”: either “All departments (IT & Development)” for IT&D users, or “&lt;Department name&gt; only” for others, or “No department assigned” if none.

These are derived from the user’s roles (for scope) and assigned department (for dashboard access), and are read-only in User Management.

## Bureau de Wit (BDW) data scope

Bureau de Wit inspection audit dashboards use venue-scoped access similar to workforce:

- **Scope source:** `um.VenueMappings` where `SourceSystem = 'bureau-de-wit'`. Internal venue IDs are mapped to BDW LocationIds.
- **Enforcement point:** L4a resolves venue IDs to BDW LocationIds via `resolve_venue_ids_to_source_ids(db, venue_ids, 'bureau-de-wit')` and passes them to L4b as `location_ids` filters.
- **Department visibility:** BDW dashboard is registered under `ops` department. Only users with Ops department access (or IT&D) see it in the dashboards listing.
- **Permission:** `bdw.read` — required for all 7 BDW endpoints.
- **Venue management integration:** BDW LocationIds are mapped to internal venues in Admin → Venue Management using `source_system = 'bureau-de-wit'`.

## Facilities / Ops ticketing data scope

Facilities ticketing uses venue-scoped access rather than free-form department filters:

- **Scope source:** `um.VenueManagers` and related venue-access resolution from L4 internal endpoints.
- **Enforcement point:** L3 computes/scopes allowed venue IDs per session user, forwards as request scope to L4a.
- **Allowed set behavior:** if a requested `venue_id` is outside scoped venue access, route returns `403`.

Two departmental API surfaces exist for one shared process:

- **Facilities surface:** `/api/facilities/*` with `facilities-*` permissions.
- **Ops surface:** `/api/ops/facilities-ticketing/*` with `ops-facilities-ticketing.*` permissions.

Both surfaces use the same underlying `facilities.*` tables in L4a/AppDB, but are intentionally separated for business ownership and permission assignment.

### Workflow-specific scope behavior

- **Ticketing and preventive list APIs** (`tickets`, `preventive/schedules`, `preventive/instances`) are automatically constrained to the user's scoped venues.
- **Direct entity operations** (for example `PATCH /tickets/:ticketId`, `POST /preventive/instances/:instanceId/submit`, `POST /preventive/instances/:instanceId/review`) validate instance/ticket venue linkage against the same scoped venue set.
- **Attachment streaming endpoints** (issue and info-request attachments) enforce the same venue check before returning binary content.
- **Media upload sessions** are created and completed only when the requesting user has scoped venue access and the relevant create permission.

### Preventive review flow and scope

- Preventive checklist hand-in is venue-bound and available to scoped Ops/Facilities users.
- Submitted instances move to `under_review` and appear in Facilities review queues.
- Review actions (`approve`/`reject`) are permission-gated (`facilities-tickets.review`) and only allowed when the reviewer has access to the instance venue.
- Rejection can return work to `todo` or `in_progress`; approval transitions the instance to `approved`.
