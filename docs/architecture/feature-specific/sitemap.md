# Application Sitemap

This document tracks both:

1. **Navigation sitemap** (sidebar-oriented UX tree).
2. **Generated SEO sitemap input** in `L2_frontend/src/app/sitemap.ts`.

See [ADR-0010-sitemap-document.md](../adrs/ADR-0010-sitemap-document.md) for sitemap governance.

## Scope

- **Sidebar navigation**: Top-level sections and their children (paths and labels).
- **Department access**: Under **Departments**, the list of departments and tools visible to a user is filtered by [department access](../../L2_frontend/src/hooks/useDepartmentAccess.ts): users see only the department(s) they are allowed to access; **IT & Development** users see all departments. The **Departments** header is always shown; underneath only allowed department(s) appear.
- **Permissions**: Some items (e.g. Admin, role management) are gated by permissions; see [permission-mappings.md](../security-identity-access/permission-mappings.md).

## Navigation Sitemap (Sidebar tree)

Paths and labels as implemented in the sidebar. Indentation indicates hierarchy.

```
/start                                   Start
  /start/faq                             FAQ
  /start/manuals                         Manuals and guidelines
  /start/brand-portal                    Brand portal
  /start/brand-store                     Brand Store

/reporting                               Reporting
  /reporting/dashboards                  Dashboards
    /reporting/dashboards/facilities-tickets
    /reporting/dashboards/facilities-tickets/asset-intelligence
    /reporting/dashboards/facilities-tickets/financials
    /reporting/dashboards/facilities-tickets/preventive-analytics
    /reporting/dashboards/facilities-tickets/sla-performance
    /reporting/dashboards/bureau-de-wit
    /reporting/dashboards/bureau-de-wit/sections
    /reporting/dashboards/bureau-de-wit/issues
    /reporting/dashboards/bureau-de-wit/venues
    /reporting/dashboards/bureau-de-wit/trends
    /reporting/dashboards/kitchen-efficiency
    /reporting/dashboards/staff-insights
    /reporting/dashboards/staff-insights/overview
    /reporting/dashboards/staff-insights/employees
    /reporting/dashboards/staff-insights/departments
    /reporting/dashboards/staff-insights/sickness-leave
    /reporting/dashboards/staff-insights/analysis
      /analysis/administration
      /analysis/compliance
      /analysis/descriptives
      /analysis/hr
      /analysis/planning
      /analysis/productivity
      /analysis/stability
  /reporting/reports
  /reporting/reports/create

/analytics                               Analytics
  /analytics/ai-analytics                AI Analytics
  /analytics/actionable-insights         Actionable insights

/departments                             Departments (header always visible; children filtered by department access)
  /departments/finance
    /departments/finance/budgetting
    /departments/finance/kanban
    /departments/finance/invoice-router
    /departments/finance/invoice-router/history
    /departments/finance/invoice-router/config
  /departments/it-development
    /departments/it-development/kanban
    /departments/it-development/ideas
  /departments/ops
    /departments/ops/kanban
    /departments/ops/facilities-ticketing
  /departments/facilities
    /departments/facilities/kanban
    /departments/facilities/matrix
    /departments/facilities/preventive
    /departments/facilities/tickets
  /departments/marketing
    /departments/marketing/design
    /departments/marketing/design/brand-portal-manager
    /departments/marketing/design/branding-studio
    /departments/marketing/brand-shop-management
  /departments/hr
    /departments/hr/kanban
  /departments/commerce
  /departments/service-centre
  /departments/hq-expansion

/admin                                   Admin (visibility: any of roles.read, users.read, permissions.read, admin.*)
  /admin/role-management
  /admin/user-management
  /admin/venue-management
  /admin/session-management
  /admin/job-control
    /admin/job-control/jobs
    /admin/job-control/schedules
    /admin/job-control/runs
    /admin/job-control/capacity
```

## Generated SEO Sitemap (Next MetadataRoute)

`L2_frontend/src/app/sitemap.ts` provides the generated sitemap payload for Next.js (`MetadataRoute.Sitemap`):

- Includes concrete, indexable pages only.
- Excludes dynamic routes (e.g. `[id]`) and callback-only internals.
- Uses `NEXT_PUBLIC_APP_URL` as canonical base URL (falls back to `http://localhost:3000` in dev).

Current generated sitemap includes these additional non-sidebar pages:

- `/`
- `/auth/callback`
- `/privacy`
- `/terms`
- `/profile`

## Implementation reference

- **Sidebar (source of truth for UI)**: `L2_frontend/src/components/layout/Sidebar.tsx` — `navigation` array and `filterNavItems` (permissions + department access).
- **Department access**: `L2_frontend/src/hooks/useDepartmentAccess.ts` — which department route slugs the user can access; IT & Development can access all.
- **Route guard**: `L2_frontend/src/components/auth/DepartmentGuard.tsx` — redirects to `/departments` when accessing a department path the user is not allowed.

## Alignment and Update Rule

- **API structure**: [api-structure.md](../core-boundary/api-structure.md) — `/api` and `/admin` path layout; product routes under `/api` (e.g. `/api/kanban`) align with Departments usage.
- **Permissions**: [permission-mappings.md](../security-identity-access/permission-mappings.md) — which routes and UI elements require which permissions.
- **Source of truth for generated sitemap**: `L2_frontend/src/app/sitemap.ts`.

When adding/removing pages:

1. Update sidebar/navigation config (if user-facing navigation changes).
2. Update `src/app/sitemap.ts` route list for indexable concrete pages.
3. Update this document to keep tree + generated sitemap notes synchronized.
