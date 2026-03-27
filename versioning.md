# 24Indoor Container Versioning

This file tracks container image versions used in this repository and the key change in each version.

## Current Active Tags (deployed in production)

| Container | Active tag | Registry image |
|---|---|---|
| L2 Frontend | `v1.1.0` | `acr24indoorai.azurecr.io/l2-frontend:v1.1.0` |
| L3 Gateway | `v1.1.0` | `acr24indoorai.azurecr.io/l3-gateway:v1.1.0` |
| L4a App Services | `v1.1.0` | `acr24indoorai.azurecr.io/l4a-app-services:v1.1.0` |
| L4b Data Access | `v1.1.0` | `acr24indoorai.azurecr.io/l4b-data-access:v1.1.0` |
| L5e Scheduler | `v1.0.0` | `acr24indoorai.azurecr.io/l5e-scheduler:v1.0.0` |
| L5d Workers | `v1.1.0` | `acr24indoorai.azurecr.io/l5d-workers:v1.1.0` |
| L6 Aggregator API | `v1.0.0` | `acr24indoorai.azurecr.io/l6-aggregator-api:v1.0.0` |

## Pending Versions (not yet built/pushed)

None. Next release will be planned when new features or fixes are ready.

## Latest Pushed Digests

| Container | Tag | Digest |
|---|---|---|
| L2 Frontend | `v1.1.0` | `sha256:6e209aa5635515080b5f309cb53bdd9849314e6b9a677b98889777dc304270c0` |
| L3 Gateway | `v1.1.0` | `sha256:f932c9a167c61378ddefbb375d486b8508ff4a689cf193ad89ebd9dd043205c4` |
| L4a App Services | `v1.1.0` | `sha256:a3a53c55d606ce1f1da9f29b1cac6f54348077d843b55efec4184b1017f75617` |
| L4b Data Access | `v1.1.0` | `sha256:4f78ff1e707375e575f32e33cffafb1c54933fc3ea5c69c9ffee7ff0376f0576` |
| L5e Scheduler | `v1.0.0` | `sha256:aa6c889f49a95be275f3626e4be5625a53472444ecb00ebdf0e44a0739411d2a` |
| L5d Workers | `v1.1.0` | `sha256:2085797574afd07c0e8e331270d87c8aa77e0a005bbdd0607012dd4e4d16e3a0` |
| L6 Aggregator API | `v1.0.0` | `sha256:39932a51f3135df86848788bc1cc8b1dd0fe65af2a7dab6ea99b3b5a09964b29` |

## Release Sets (Rollback Anchors)

Use these sets when rolling back so frontend/backend contracts stay aligned.

| Release set | Date | L2 | L3 | L4a | L4b | L5e | L5d | L6 | Scope |
|---|---|---|---|---|---|---|---|---|---|
| `RS-2026-03-12-a` | 2026-03-12 | `v1.1.0` | `v1.1.0` | `v1.1.0` | `v1.1.0` | `v1.0.0` | `v1.1.0` | `v1.0.0` | Reminders module, BDW franchise scoping, session optimization, permission invalidation, bulk query optimization, standby cost exclusion, TvT filtering, entity routing enrichment |
| `RS-2026-03-11-a` | 2026-03-11 | `v1.0.0` | `v1.0.0` | `v1.0.0` | `v1.0.0` | `v1.0.0` | `v1.0.0` | `v1.0.0` | **v1.0.0 GA release** — Invoice Router system (AI classification, forwarding, auto-close), staff insights batch endpoints + planned costs, planning stale delete, contract extraction/deadline workers |
| `RS-2026-03-04-a` | 2026-03-04 | `v0.0.13` | `v0.0.11` | `v0.0.10` | `v0.0.5` | `v0.0.3` | `v0.0.5` | `v0.0.2` | Contract Register & Management System (upload, DI extraction, CRUD, notes, parties, alerts) |
| `RS-2026-03-02-d` | 2026-03-02 | `v0.0.12` | `v0.0.10` | `v0.0.9` | `v0.0.5` | `v0.0.3` | `v0.0.4` | `v0.0.2` | Hours net-of-breaks, orphan cleanup, SalaryRate costs, deviation % display |
| `RS-2026-03-02-c` | 2026-03-02 | `v0.0.11` | `v0.0.10` | `v0.0.9` | `v0.0.4` | `v0.0.3` | `v0.0.3` | `v0.0.2` | L4a production hardening: pool 20+20, Redis-cached venue access, 2 workers |
| `RS-2026-03-02-b` | 2026-03-02 | `v0.0.11` | `v0.0.10` | `v0.0.8` | `v0.0.4` | `v0.0.3` | `v0.0.3` | `v0.0.2` | Fix L4a pool exhaustion (pool_recycle, pool_timeout, env-configurable pool) |
| `RS-2026-03-02-a` | 2026-03-02 | `v0.0.11` | `v0.0.10` | `v0.0.7` | `v0.0.4` | `v0.0.3` | `v0.0.3` | `v0.0.2` | Fix L4a python-multipart crash + Dockerfile bullseye→bookworm alignment |
| `RS-2026-02-27-a` | 2026-02-27 | `v0.0.11` | `v0.0.10` | `v0.0.6` | `v0.0.4` | `v0.0.2` | `v0.0.2` | `v0.0.2` | Aggregator revenue wiring (L3 venue-scoped routes, L4a analytics, L4b normalization + cache) |
| `RS-2026-02-23-a` | 2026-02-23 | `v0.0.11` | `v0.0.9` | `v0.0.5` | `v0.0.3` | `v0.0.2` | `v0.0.2` | — | i18n completion + profile permission derivation + facilities dashboard analytics flow |

## Version History

### L2 Frontend (`l2-frontend`)

- `v1.1.0`
  - Date: 2026-03-12
  - Root cause:
    - Reminders module, BDW franchise scoping, standby cost exclusion, entity routing enrichment, and permission category updates.
  - Files changed:
    - `src/app/departments/finance/invoice-router/reminders/page.tsx` (rewritten: AG Grid table, right-side drawer with attachments/ticket metadata, global summary cards, Euro formatting)
    - `src/app/departments/finance/invoice-router/config/page.tsx` (entity edit dialog: VAT, CoC, address, aliases fields)
    - `src/app/reporting/dashboards/bureau-de-wit/bdw-layout.tsx` (venue scope toggle: All/24indoor/Franchise based on user permissions)
    - `src/app/reporting/dashboards/bureau-de-wit/*.tsx` (all BDW pages pass `venueScope` to API calls)
    - `src/app/reporting/dashboards/page.tsx` (BDW dashboard card accepts `bdw.franchise.read` alongside `bdw.read`)
    - `src/app/reporting/dashboards/staff-insights/page.tsx` (standby cost exclusion for personnel costs %)
    - `src/app/admin/venue-management/page.tsx` (franchise venue support: IsFranchise toggle, 24indoor/All/Franchise filter on Mapping and Rights tabs)
    - `src/app/admin/role-management/page.tsx` (permission categories: Finance for invoices/contracts, Data & reporting for BDW)
    - `src/app/profile/page.tsx` (updated permission categorization, collapsed by default)
    - `src/lib/api/client.ts` (BDW venue scope params, standby_personnel_costs type, entity routing enrichment types, reminders API)
    - `src/lib/api/types.ts` (is_franchise on Venue types)
  - Runtime impact:
    - **Reminders module**: AG Grid with filtering, right-side drawer showing attachments/ticket details, global summary stats across all filtered reminders.
    - **BDW franchise scoping**: venue scope filter (All/24indoor/Franchise) driven by `bdw.read` and `bdw.franchise.read` permissions.
    - **Standby exclusion**: "Exclude standby" toggle now also excludes standby costs from personnel costs % calculation.
    - **Entity routing enrichment**: edit dialog shows VAT, CoC, address, aliases for improved entity matching.
    - **Venue management**: franchise venues visible with filter, IsFranchise toggle on create/edit.
    - **Permission UI**: Finance and Data & reporting categories in role management and profile view.
  - Related contracts/docs:
    - `docs/devlogs/2026-03-12-reminder-statement-tracking.md`
    - `docs/devlogs/2026-03-12-entity-routing-enrichment.md`
- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA release. Consolidates all v0.0.x changes (v0.0.14 and below) under a single major version for the Invoice Router system launch.
  - Scope:
    - Includes everything from v0.0.14 (staff insights planned costs, efficiency gap, pill styling) and all prior v0.0.x releases.
  - Runtime impact:
    - Version alignment only — no functional changes beyond v0.0.14.
- `v0.0.14`
  - Date: 2026-03-05
  - Root cause:
    - Weekly matrix personnel costs % used budgeted costs (from Data Pull Excel) instead of planned costs for present weeks, misrepresenting actual scheduling expense.
    - Hours vs budget and revenue columns lacked visual status indicators.
    - No metric to surface the gap between revenue growth and hours growth relative to budget.
  - Files changed:
    - `src/app/reporting/dashboards/staff-insights/page.tsx` (personnel costs % now uses `weeklyPlannedPersonnelCostsByOffice` for present; red/green pill styling on revenue, hours vs budget, and personnel costs columns; removed up/down arrows; new "Eff. Gap" metric column for past weeks only with variable-width metric columns per time group)
    - `src/lib/api/types.ts` (added `planned_personnel_costs` to `PlanningDeploymentOffice` interface)
    - `src/locales/{en,nl,de}/common.json` (added `plannedCosts`, `efficiencyGap`, `efficiencyGapTooltip` translation keys)
  - Runtime impact:
    - Personnel costs % for present weeks: `planned costs (planned hours × salary) / prognosis revenue` instead of `budgeted costs / prognosis revenue`.
    - Revenue column (past): green pill when above prognosis, red pill when below.
    - Hours vs budget column (past + present): red pill when hours exceed budget, green pill when under.
    - New "Eff. Gap" column (past only): `revenue_dev% − hours_dev%` with green pill (positive = efficient) or red pill (negative = inefficient). Shows "—" for present/future.
    - Past time groups show 4 metric sub-columns; present groups show 3 (no Eff. Gap).
- `v0.0.13`
  - Date: 2026-03-04
  - Root cause:
    - New Contract Register & Management System feature under Finance department.
  - Files changed:
    - `src/app/departments/finance/contracts/page.tsx` (new: AG Grid contract list with status/extraction badges, expiry color-coding, polling)
    - `src/app/departments/finance/contracts/components/UploadDialog.tsx` (new: drag-and-drop PDF upload with validation)
    - `src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` (new: tabbed detail view with inline-editable fields, parties CRUD, notes thread, audit log, download/re-extract)
    - `src/lib/api/client.ts` (added `contractsApi` with 18 methods)
    - `src/components/layout/Sidebar.tsx` (added Contract Register entry under Finance)
    - `src/app/sitemap.ts` (added `/departments/finance/contracts`)
    - `src/locales/{en,nl,de}/common.json` (added `contracts.*` translation keys)
  - Runtime impact:
    - New `/departments/finance/contracts` page for uploading, viewing, and managing contracts.
    - Contracts with pending/running extraction poll every 5 seconds for status updates.
    - Contract detail drawer supports inline editing of all extracted fields (dates, parties, renewal type, cancellation terms) with automatic audit logging.
    - Threaded notes system for contract annotations.
  - Related contracts/docs:
    - `docs/architecture/_drawer/api-contracts/contracts-api-contract.md`
    - `docs/architecture/core-boundary/api-structure.md`
- `v0.0.12`
  - Date: 2026-03-02
  - Root cause:
    - Daily matrix on staff-insights dashboard showed ratio percentage (actual/budget as %) instead of deviation percentage for revenue and hours metrics.
  - Files changed:
    - `L2_frontend/src/app/reporting/dashboards/staff-insights/page.tsx` (turnoverVsBudget and plannedHoursVsBudget cell rendering)
  - Runtime impact:
    - Revenue and hours columns now display `actual/budget (delta%)` with up/down arrows instead of ratio percentages.
    - Deviation percentage shown in brackets to distinguish from absolute values.
    - `NEXT_PUBLIC_GATEWAY_URL` baked as `https://www.24indoor.ai`.
    - `NEXT_PUBLIC_REDIRECT_URI` baked as `https://www.24indoor.ai/`.
- `v0.0.11`
  - Date: 2026-02-23
  - Root cause:
    - Language switching needed full-app i18n completion and documentation alignment.
    - Profile permissions view needed deterministic grouping and accurate permission-to-role derivation.
    - Sitemap/documentation drift needed cleanup to match current route and API structure.
  - Files changed:
    - `L2_frontend/src/app/**` (i18n rollout across remaining pages and profile updates)
    - `L2_frontend/src/components/**` (shared i18n-affected UI)
    - `L2_frontend/src/locales/{en,nl,de}/common.json`
    - `L2_frontend/src/app/sitemap.ts`
    - `docs/architecture/feature-specific/sitemap.md`
    - `docs/architecture/core-boundary/api-structure.md`
    - `docs/architecture/_drawer/api-contracts/auth-session-api-contract.md`
    - `docs/adrs/ADR-0015-frontend-i18n-integration-and-language-persistence.md`
    - `docs/architecture/{README.md,INDEX.md}`
    - `versioning.md`
  - Runtime impact:
    - Language preference (`pa.language`) now consistently drives translated UI across app branches.
    - Profile page shows app departments and permission sections grouped by category/resource with category dropdowns.
    - Permission source roles are derived from actual role definitions (with explicit degraded-state messaging if derivation is unavailable).
    - Generated sitemap source and related architecture/API docs are synchronized with current implementation.
  - Related contracts/docs:
    - `docs/architecture/_drawer/api-contracts/auth-session-api-contract.md`
    - `docs/architecture/feature-specific/sitemap.md`
    - `docs/adrs/ADR-0015-frontend-i18n-integration-and-language-persistence.md`
- `v0.0.10`
  - Date: 2026-02-23
  - Root cause:
    - Ops and Facilities ticketing flows needed end-to-end UI support, including preventive task hand-in and review UX.
  - Files changed:
    - `src/app/departments/ops/facilities-ticketing/*`
    - `src/app/departments/facilities/tickets/*`
    - `src/app/departments/facilities/preventive/*`
    - `src/lib/api/client.ts`
    - `src/lib/api/types.ts`
  - Runtime impact:
    - Adds Facilities/Ops ticketing and preventive checklist review interactions in production UI.
    - Aligns Kanban task mapping with preventive states (`under_review`, `approved`, `overdue` handling).
    - `NEXT_PUBLIC_GATEWAY_URL` baked as `https://24indoor.ai`.
    - `NEXT_PUBLIC_REDIRECT_URI` baked as `https://24indoor.ai/`.
- `v0.0.9`
  - Date: 2026-02-17
  - Root cause:
    - Frontend auth/runtime behavior still had ambiguity around the deployed host values.
  - Files changed:
    - `L2_frontend/.env.local`
    - Build process: explicit Docker `--build-arg` values using Front Door host for gateway and redirect.
    - `versioning.md`
  - Runtime impact:
    - `NEXT_PUBLIC_GATEWAY_URL` baked as `https://fd-24indoor-ai-b4eqh3gdb8amcke4.a01.azurefd.net`.
    - `NEXT_PUBLIC_REDIRECT_URI` baked as `https://fd-24indoor-ai-b4eqh3gdb8amcke4.a01.azurefd.net/`.
    - Entra tenant/client IDs baked from `L2_frontend/.env.local`.
- `v0.0.8`
  - Date: 2026-02-17
  - Root cause:
    - Build-time Entra/public runtime vars were not explicitly baked into the production image.
  - Files changed:
    - `versioning.md` (release + rule update)
    - Build process: explicit Docker `--build-arg` values from deployed `NEXT_PUBLIC_*` config.
  - Runtime impact:
    - Production image is now deterministically built with explicit `NEXT_PUBLIC_GATEWAY_URL`,
      `NEXT_PUBLIC_ENTRA_TENANT_ID`, `NEXT_PUBLIC_ENTRA_CLIENT_ID`, and `NEXT_PUBLIC_REDIRECT_URI`.
- `v0.0.7`
  - Date: 2026-02-17
  - Root cause:
    - Recurring delete UX wording was ambiguous for scope selection.
  - Files changed:
    - `src/app/departments/finance/kanban/components/TaskDrawer.tsx`
    - `src/app/departments/finance/kanban/useFinanceKanban.ts`
    - `src/lib/api/client.ts`
  - Runtime impact:
    - Delete dialog now offers "Current and all future" vs "Only current".
    - Kanban delete API now supports explicit scope flags.
- `v0.0.6`
  - Admin API client namespace migrated from `/admin/*` to `/api/admin/*`.
  - Built with shared Front Door gateway host for `NEXT_PUBLIC_GATEWAY_URL`.
- `v0.0.5`
  - Gateway URL normalized back to shared Front Door host.
- `v0.0.4`
  - Interim build pointing to dedicated L3 Front Door hostname.
- `v0.0.3`
  - Built for unified Front Door host routing model.

### L3 Gateway (`l3-gateway`)

- `v1.1.0`
  - Date: 2026-03-12
  - Root cause:
    - BDW franchise venue scoping, session management optimization, and reminder route support.
  - Files changed:
    - `src/routes/bdw.routes.ts` (franchise-aware venue scoping via `getUserAccessibleBdwVenueIds`; route guards accept `bdw.franchise.read`; filtered `location_map` in `/mapped-location-ids`; consistent empty-result shapes)
    - `src/clients/l4a-client.ts` (`excludeFranchise`/`onlyFranchise` params on `getUserAccessibleOfficeIds`; reminder route methods)
    - `src/middleware/session-auth.ts` (30-second in-memory session cache, 5-minute renewal interval to reduce Redis traffic)
    - `src/routes/auth.routes.ts` (local cache eviction on logout)
    - `src/routes/invoices.routes.ts` (8 new reminder routes)
    - `src/config/env.ts` (prioritize `env/dev/gateway.env` for dotenv)
  - Runtime impact:
    - BDW routes enforce franchise permission: users with only `bdw.read` see non-franchise venues; users with `bdw.franchise.read` see franchise venues; both permissions see all.
    - Session middleware caches access profiles for 30 seconds, reducing L4a session API calls by ~95%. Renewal interval increased from 60s to 5 minutes.
    - 8 new `/api/invoices/reminders/*` routes with permission gating.
- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA release. Consolidates all v0.0.x changes (v0.0.12 and below) under a single major version.
  - Scope:
    - Includes everything from v0.0.12 (planned_personnel_costs pass-through) and all prior v0.0.x releases.
  - Runtime impact:
    - Version alignment only — no functional changes beyond v0.0.12.
- `v0.0.12`
  - Date: 2026-03-05
  - Root cause:
    - Planning deployment response needed `planned_personnel_costs` field for frontend planned cost calculations.
  - Files changed:
    - `src/types/l4-types.ts` (added `planned_personnel_costs: number` to `PlanningDeploymentOffice` interface)
  - Runtime impact:
    - Pass-through only; new field flows from L4b through L4a/L3 to frontend.
- `v0.0.11`
  - Date: 2026-03-04
  - Root cause:
    - Contract Register feature requires new `/api/contracts/*` route family for contract CRUD, party management, notes, and document extraction.
  - Files changed:
    - `src/routes/contracts.routes.ts` (new: 18 routes with session auth, permission checks, 20MB Multer upload)
    - `src/routes/index.ts` (mounted `/api/contracts` routes)
    - `src/clients/l4a-client.ts` (added 20 contract methods + `postMultipart` for file upload)
    - `src/clients/base-client.ts` (added `/contracts` to internal endpoint check for S2S token forwarding)
  - Runtime impact:
    - New `/api/contracts/*` route family (18 endpoints) with session auth and `contracts.read`/`contracts.write` permissions.
    - Multipart file upload capped at 20MB to avoid memory spikes (memoryStorage).
    - All routes proxy to L4a `/contracts/*` endpoints.
  - Related contracts/docs:
    - `docs/architecture/_drawer/api-contracts/contracts-api-contract.md`
    - `docs/architecture/core-boundary/api-structure.md`
- `v0.0.10`
  - Date: 2026-02-27
  - Root cause:
    - Aggregator revenue data needed end-to-end routing with venue-scoped authorization from frontend to L4b/L4a.
    - Data-pull routes needed dedicated route file for budget/prognosis upload flow.
  - Files changed:
    - `src/routes/aggregator.routes.ts` (new: venue scope resolution, direct data + analytics routes)
    - `src/routes/data-pull.routes.ts` (new: budget/prognosis upload, status, sheet-names)
    - `src/routes/admin.routes.ts` (removed obsolete `/aggregator/venues` route)
    - `src/routes/index.ts` (register aggregator and data-pull route mounts)
    - `src/clients/l4b-client.ts` (6 new aggregator data methods)
    - `src/clients/l4a-client.ts` (4 new aggregator analytics methods + getUserAccessibleOfficeIds)
    - `src/clients/base-client.ts` (minor adjustments)
  - Runtime impact:
    - New `/api/aggregator/*` route family (11 endpoints) with session auth, `aggregator.read` permission, and venue-scoped filtering.
    - L3 resolves user's accessible aggregator venue codes via L4a, intersects with frontend `venue_codes` filter.
    - Direct data routes (venues, revenue, products) proxy to L4b; analytics routes (KPIs, trend, deltas, productivity) proxy to L4a.
    - New `/api/data-pull/*` route family (3 endpoints) for budget/prognosis Excel upload.
  - Related contracts/docs:
    - `docs/architecture/_drawer/api-contracts/aggregator-api-contract.md`
    - `docs/architecture/_drawer/api-contracts/data-pull-api-contract.md`
    - `docs/architecture/core-boundary/api-structure.md`
    - `shared/contracts/openapi/gateway.yaml`
- `v0.0.9`
  - Date: 2026-02-23
  - Root cause:
    - Facilities and Ops required dedicated namespaces for full ticketing, preventive, media upload, review workflows, and facilities intelligence analytics pass-through.
  - Files changed:
    - `src/routes/facilities.routes.ts`
    - `src/routes/ops-facilities-ticketing.routes.ts`
    - `src/clients/l4a-client.ts`
    - `src/routes/index.ts`
  - Runtime impact:
    - Exposes new `/api/facilities/*` and `/api/ops/facilities-ticketing/*` endpoints with venue-scoped authorization.
    - Enables preventive submit/review queue and media streaming/upload pass-through.
    - Exposes facilities analytics routes used by the reporting dashboards (overview and SLA performance) under both Facilities and Ops namespaces.
  - Related contracts/docs:
    - `docs/architecture/_drawer/api-contracts/facilities-ticketing-api-contract.md`
    - `docs/architecture/core-boundary/api-structure.md`
- `v0.0.8`
  - Date: 2026-02-17
  - Root cause:
    - Missing S2S header on role-assignment-rules calls.
    - Kanban task delete needed explicit scope pass-through.
    - Session list should include current session as safety net.
  - Files changed:
    - `src/clients/base-client.ts`
    - `src/clients/l4a-client.ts`
    - `src/routes/admin.routes.ts`
    - `src/routes/kanban.routes.ts`
  - Runtime impact:
    - Fixes 403 on auto assignment rules.
    - Enables scoped recurring delete flags end-to-end.
    - Improves session visibility resilience in admin session management.
- `v0.0.7`
  - Public admin API moved under `/api/admin/*` mount to avoid `/admin/*` collision with L2 pages.
- `v0.0.6`
  - Session store resilience update:
    - Increased L3 -> L4a session API timeouts.
    - Improved `/auth/exchange` upstream timeout/unavailable mapping to `503`.

### L4a App Services (`l4a-app-services`)

- `v1.1.0`
  - Date: 2026-03-12
  - Root cause:
    - Franchise venue support, permission invalidation on admin changes, BDW scope fixes, reminders backend, and entity routing enrichment.
  - Files changed:
    - `app/models/database/venue.py` (added `is_franchise` column on `um.Venues`)
    - `app/models/database/invoices.py` (Reminder + ReminderLineItem ORM models; `VatNumber`, `CocNumber`, `Address` on EntityRoutingConfig)
    - `app/models/schemas/venue.py` (`is_franchise` on VenueCreateRequest, VenueUpdateRequest, VenueResponse)
    - `app/models/schemas/invoices.py` (6 reminder schemas, RemindersSummary, entity enrichment validators)
    - `app/services/venue/venue_service.py` (`is_franchise` in list/get/create/update)
    - `app/services/invoices/invoice_service.py` (8 reminder service methods; reminders list joins Tickets/Attachments for metadata)
    - `app/services/invoices/config_service.py` (entity routing CRUD with VAT/CoC/address)
    - `app/api/v1/invoices.py` (8 reminder endpoints; entity enrichment fields in config endpoints)
    - `app/api/v1/internal/venue_access.py` (`exclude_franchise`/`only_franchise` filtering; cache key includes franchise flags)
    - `app/api/v1/internal/bdw_analytics.py` (fixed double-resolution: pass through BDW LocationIds from L3)
    - `app/integrations/l4b_client.py` (`if location_ids is not None:` to correctly pass empty lists)
    - `app/services/session_store/redis_store.py` (`expire_access_profiles_for_user`)
    - `app/services/session_store/profile_invalidation.py` (new: `invalidate_access_profile`, `invalidate_access_profiles_for_role`, `invalidate_access_profiles_for_venue`)
    - `app/api/v1/admin/users.py`, `roles.py`, `venues.py` (invalidate sessions after admin changes)
  - Runtime impact:
    - **Franchise venues**: `IsFranchise` column support throughout venue CRUD and access resolution.
    - **Permission invalidation**: role/venue/manager changes immediately invalidate affected user sessions — no logout required.
    - **BDW scoping fix**: empty venue lists return empty results instead of unfiltered data; double-resolution eliminated.
    - **Reminders backend**: 8 new endpoints for reminder CRUD, line items, and summary stats.
    - **Entity routing enrichment**: VAT, CoC, address, aliases stored and normalized for improved AI matching.
  - Related contracts/docs:
    - `docs/devlogs/2026-03-12-reminder-statement-tracking.md`
    - `docs/devlogs/2026-03-12-entity-routing-enrichment.md`
    - `docs/adrs/ADR-0022-entity-routing-enrichment.md`
    - `docs/adrs/ADR-0023-reminder-statement-tracking.md`
- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA release. Consolidates all v0.0.x changes (v0.0.11 and below) under a single major version.
  - Scope:
    - Includes everything from v0.0.11 (venue access cache invalidation on manager assign/remove) and all prior v0.0.x releases.
  - Runtime impact:
    - Version alignment only — no functional changes beyond v0.0.11.
- `v0.0.11`
  - Date: 2026-03-05
  - Root cause:
    - Venue access Redis cache (10 min TTL) was never invalidated when venue manager roles were assigned or removed, causing users to see stale venue scopes for up to 10 minutes after role changes.
  - Files changed:
    - `app/api/v1/internal/venue_access.py` (added `_cache_del` helper and `invalidate_user_venue_cache(user_id)` function that clears both `office_ids` and `venue_ids` cache keys)
    - `app/api/v1/admin/venues.py` (assign_managers: queries previous user IDs before replacement, invalidates cache for both old and new users after commit; remove_manager: invalidates cache for removed user after deletion)
  - Runtime impact:
    - Venue manager role changes (assign/remove) now take effect immediately instead of being delayed up to 10 minutes by stale Redis cache.
    - Cache invalidation is best-effort; if Redis is unavailable the next request after TTL expiry still picks up the correct state.
- `v0.0.10`
  - Date: 2026-03-04
  - Root cause:
    - Contract Register system requires new data models, service layer, extraction integration, and API endpoints.
  - Files changed:
    - `app/models/database/contracts.py` (new: 6 SQLAlchemy models — Contract, ContractParty, ContractExtraction, ContractAlert, ContractNote, ContractAuditLog)
    - `app/models/database/__init__.py` (re-exported contract models)
    - `app/models/schemas/contracts.py` (new: 15+ Pydantic request/response schemas)
    - `app/integrations/doc_intelligence.py` (new: Azure Document Intelligence SDK wrapper for PDF text extraction)
    - `app/services/contracts/contract_service.py` (new: 18 service methods — CRUD, blob upload, soft delete, notes, parties, audit logging, extraction, alerts)
    - `app/services/contracts/field_extractor.py` (new: heuristic-based contract field extraction from raw text)
    - `app/api/v1/contracts.py` (new: 18 FastAPI endpoints under `/contracts`)
    - `app/core/config.py` (added blob container configs + Azure Document Intelligence endpoint/key)
    - `app/main.py` (imported contract models + registered router)
    - `pyproject.toml` (added `azure-ai-documentintelligence>=1.0.0`)
  - Runtime impact:
    - New `/contracts` API router with 18 endpoints (upload, list, detail, update, soft delete, restore, view URL, download, parties CRUD, notes CRUD, re-extract, extraction history, audit log).
    - Azure Document Intelligence integration for automated PDF text extraction (prebuilt-layout model).
    - Two-layer extraction architecture: raw DI call + structured field extraction (designed for future LLM swap).
    - Contract lifecycle: upload → queue → extract → persist → alert.
    - Soft delete with full audit trail.
    - New `contracts` database schema (6 tables, 10+ indexes, CHECK constraints).
  - Related contracts/docs:
    - `docs/setup/create-contracts-schema.sql`
    - `docs/architecture/_drawer/api-contracts/contracts-api-contract.md`
- `v0.0.9`
  - Date: 2026-03-02
  - Root cause:
    - Pool exhaustion persisted because `getUserAccessibleOfficeIds` hit the DB on every single L3 request (18+ workforce endpoints + all aggregator endpoints).
    - Pool defaults (10+20) too conservative for burst traffic from L3.
    - Single Uvicorn worker limited request throughput.
  - Files changed:
    - `app/api/v1/internal/venue_access.py` (Redis-cached office-ids and venue-ids lookups, 10 min TTL, graceful degradation)
    - `app/core/config.py` (pool defaults bumped to 20+20, added `DATABASE_POOL_TIMEOUT`, `DATABASE_CONNECT_TIMEOUT`, `VENUE_ACCESS_CACHE_TTL`, `pool_recycle` lowered to 1500s)
    - `app/db/base.py` (engine uses `connect_args={"timeout": 10}`, `pool_timeout` from config)
    - `Dockerfile` (2 Uvicorn workers by default, configurable via `UVICORN_WORKERS` env var)
  - Runtime impact:
    - Venue access lookups served from Redis on cache hit — eliminates ~80-90% of DB calls for permission resolution.
    - Pool: 20 base + 20 overflow = 40 max connections (up from 30). Configurable via env.
    - `pool_recycle=1500` stays ahead of Azure SQL idle timeout (~30 min).
    - `connect_args timeout=10` prevents hung login attempts.
    - 2 Uvicorn workers doubles request throughput.
- `v0.0.8`
  - Date: 2026-03-02
  - Root cause:
    - `QueuePool limit of size 10 overflow 20 reached, connection timed out` — pool exhaustion under burst load after container restart.
    - No `pool_recycle` meant stale Azure SQL connections were never replaced.
    - Pool size/overflow not configurable via environment variables.
  - Files changed:
    - `app/core/config.py` (pool_size, max_overflow, pool_recycle now env-configurable via `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW`, `DATABASE_POOL_RECYCLE`)
    - `app/db/base.py` (added `pool_recycle` and `pool_timeout=20` to engine)
  - Runtime impact:
    - Stale connections recycled every 30 minutes (`pool_recycle=1800`).
    - Pool checkout timeout reduced from 30s to 20s for faster failure signaling.
    - Pool sizing tunable via env vars without rebuilding image.
- `v0.0.7`
  - Date: 2026-03-02
  - Root cause:
    - Container crashed on startup: `RuntimeError: Form data requires "python-multipart" to be installed.`
    - Dockerfile referenced Debian 11 (bullseye) ODBC repo but base image `python:3.11-slim` is now Debian 12 (bookworm).
  - Files changed:
    - `pyproject.toml` (added `python-multipart>=0.0.6`)
    - `Dockerfile` (ODBC repo updated from `debian/11/prod bullseye` to `debian/12/prod bookworm`)
  - Runtime impact:
    - Fixes startup crash that prevented all L4a endpoints from responding in production.
    - ODBC driver installation is now aligned with the base image's Debian version.
- `v0.0.6`
  - Date: 2026-02-27
  - Root cause:
    - Aggregator analytics needed a compute layer to derive KPIs, trends, period deltas, and cross-domain productivity metrics from raw L4b data.
  - Files changed:
    - `app/api/v1/internal/aggregator_analytics.py` (new: 4 internal endpoints for revenue-kpis, revenue-trend, comparison-deltas, productivity)
    - `app/services/aggregator/analytics_service.py` (new: compute_revenue_kpis, compute_revenue_trend, compute_comparison_deltas, compute_productivity)
    - `app/integrations/l4b_client.py` (3 new methods: fetch_aggregator_daily_revenue, fetch_aggregator_revenue_comparison, fetch_aggregator_revenue_by_venue)
    - `app/main.py` (register aggregator_analytics router)
  - Runtime impact:
    - New `/internal/aggregator-analytics/*` endpoints called by L3 for computed aggregator metrics.
    - KPIs compute total/net revenue, averages, venue/day counts from daily-by-venue data.
    - Revenue trend computes daily totals with rolling N-day moving average.
    - Comparison deltas aggregate current vs previous period revenue/orders with absolute and percentage change.
    - Productivity combines aggregator revenue with workforce dashboard stats for revenue-per-employee and revenue-per-FTE.
  - Related contracts/docs:
    - `shared/contracts/openapi/app-services.yaml`
    - `docs/architecture/_drawer/api-contracts/aggregator-api-contract.md`
- `v0.0.5`
  - Date: 2026-02-23
  - Root cause:
    - Facilities ticketing, preventive maintenance workflow, and facilities intelligence analytics required new persistence models, endpoints, and review lifecycle support.
  - Files changed:
    - `app/api/v1/facilities.py`
    - `app/services/facilities/analytics_service.py`
    - `app/models/database/facilities_ticket.py`
    - `app/models/database/facilities_preventive.py`
    - `app/models/schemas/facilities_ticket.py`
    - `app/models/schemas/facilities_preventive.py`
    - `app/services/facilities/*`
  - Runtime impact:
    - Adds Facilities ticket collaboration and preventive submission/review state machine in App DB-backed APIs.
    - Supports Ops/Facilities shared workflow over common `facilities.*` data with strict scoped venue enforcement.
    - Provides analytics responses consumed by facilities reporting dashboards (overview/SLA performance).
  - Related contracts/docs:
    - `docs/architecture/_drawer/api-contracts/facilities-ticketing-api-contract.md`
    - `docs/implementation/staff-insights-data-flow.md`
- `v0.0.4`
  - Date: 2026-02-17
  - Root cause:
    - Session listing failed on Redis Cluster due to cross-slot `MGET`.
    - Recurring delete produced server errors when template deletion left FK-linked past instances.
  - Files changed:
    - `app/services/session_store/redis_store.py`
    - `app/api/v1/kanban.py`
    - `app/services/kanban/kanban_service.py`
  - Runtime impact:
    - Session listing is cluster-safe and no longer crashes with cross-slot errors.
    - Recurring task delete handles current-only/future scopes without FK failures.
- `v0.0.3`
  - Redis cluster compatibility fix in session store by using non-transactional pipelines (`transaction=False`).

### L4b Data Access (`l4b-data-access`)

- `v1.1.0`
  - Date: 2026-03-12
  - Root cause:
    - Bulk query optimization for planning deployment and actual personnel costs, standby cost separation, and TvT active employee filtering.
  - Files changed:
    - `app/api/appdb_workforce.py` (planning-deployment: refactored from ~5,880 individual queries to 9 bulk queries; added `standby_personnel_costs` field; actual-personnel-costs: refactored from ~2,520 to 4 bulk queries; TvT cumulative-balances: filter `e.Status = 'active' AND (e.EndDate IS NULL OR e.EndDate > GETDATE())`; use `e.OfficeId` instead of `cb.OfficeId` for current-office grouping)
  - Runtime impact:
    - **Planning deployment**: ~650x fewer SQL queries, eliminates timeout under full venue load.
    - **Actual personnel costs**: ~630x fewer SQL queries.
    - **Standby costs**: `standby_personnel_costs` returned per office for frontend exclusion toggle.
    - **TvT report**: only active employees with no past EndDate; grouped by current office assignment instead of historical balance office.
- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA release. Consolidates all v0.0.x changes (v0.0.7 and below) under a single major version.
  - Scope:
    - Includes everything from v0.0.7 (Zoho forwarding fix, close ticket, error logging) and all prior v0.0.x releases.
  - Runtime impact:
    - Version alignment only — no functional changes beyond v0.0.7.
- `v0.0.7`
  - Date: 2026-03-09
  - Root cause:
    - Zoho Desk forwarding returned `422 Unprocessable Entity` due to `isForward` being sent as string `"true"` instead of boolean `True`, missing required `fromEmailAddress`, and absent `cc`/`bcc`/`isPrivate` fields.
    - Zoho API errors logged only HTTP status code, not response body, making debugging difficult.
    - Auto-close feature needed a new endpoint to close tickets in Zoho Desk.
    - 422 errors from Zoho were masked as 502 by L4b's error handler.
  - Files changed:
    - `app/clients/zoho_desk.py` (fixed `send_forward`: `isForward` boolean, mandatory `fromEmailAddress`, added `cc`/`bcc`/`isPrivate`; added `_put` method and `close_ticket`; added response body logging on errors for `_get`, `_post`, `_put`, `_get_bytes`)
    - `app/api/zoho_desk.py` (`from_email` now required in `ForwardRequest`; added `POST /tickets/{id}/close`; added 422 to `_FORWARDED_STATUS_CODES`)
  - Runtime impact:
    - Forwarding now succeeds against Zoho Desk `sendReply` endpoint.
    - All Zoho API errors log the first 1000 chars of the response body for faster debugging.
    - New `POST /zoho-desk/tickets/{id}/close` endpoint for auto-close feature.
    - 422 errors from Zoho are propagated as-is instead of being masked as 502.
- `v0.0.6`
  - Date: 2026-03-05
  - Root cause:
    - Planning deployment endpoint only returned hours; frontend needed planned personnel costs (planned hours × salary rate) to calculate present-week cost percentages.
  - Files changed:
    - `app/api/appdb_workforce.py` (added `planned_personnel_costs` field to `PlanningDeploymentOffice` model; new SQL query `SUM(p.Hours * e.SalaryRate)` joining workforce.Planning with workforce.Employees)
  - Runtime impact:
    - `/appdb/workforce/planning-deployment` response now includes `planned_personnel_costs` per office (float, default 0.0).
    - Only employees with non-null, positive `SalaryRate` are included in the cost sum.
- `v0.0.5`
  - Date: 2026-03-02
  - Root cause:
    - Actual personnel costs calculation used `HourlySalary` (bruto loon) instead of `SalaryRate` (tarief including social costs), understating true labor cost.
  - Files changed:
    - `L4_services/L4b_data_access/app/api/appdb_workforce.py` (get_actual_personnel_costs SQL: `e.HourlySalary` replaced with `e.SalaryRate`)
  - Runtime impact:
    - Personnel costs per office now reflect the full employer rate (tarief) rather than gross wage only.
    - Filter changed from `AND e.HourlySalary IS NOT NULL` to `AND e.SalaryRate IS NOT NULL`.
- `v0.0.4`
  - Date: 2026-02-27
  - Root cause:
    - Aggregator endpoints needed venue code normalization using internal venue mappings, and Redis caching needed to be enabled.
  - Files changed:
    - `app/api/aggregator_db.py` (venue normalization applied to get_revenue_by_venue, get_revenue_comparison, get_revenue_daily_by_category; response models updated with venue_mapping_loaded field)
    - `env/dev/data-access.env` (uncommented REDIS_URL)
  - Runtime impact:
    - All aggregator revenue endpoints now enrich response rows with internal `venue_code`, `venue_name`, and `region` from `um.VenueMappings` / `um.Venues`.
    - Response models include `venue_mapping_loaded: bool` so consumers know if normalization was applied.
    - Redis caching active when `REDIS_URL` is reachable (graceful degradation in local dev).
  - Related contracts/docs:
    - `shared/contracts/openapi/data-access.yaml`
    - `docs/architecture/_drawer/api-contracts/aggregator-api-contract.md`
- `v0.0.3`
  - Added Microsoft SQL Server ODBC driver package (`msodbcsql18`) to the container image.
  - Fixes runtime errors:
    - `[unixODBC][Driver Manager] Can't open lib 'ODBC Driver 18 for SQL Server'`
- `v0.0.2`
  - Runtime dependency partial fix for pyodbc:
    - Added `unixodbc` in Docker image so `libodbc.so.2` is available at runtime.
  - This removed the base unixODBC shared-library error but still required the SQL Server driver package.
- `v0.0.1`
  - Baseline implementation.

### L5e Scheduler (`l5e-scheduler`)

- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA version alignment. No functional changes beyond v0.0.3.
  - Runtime impact:
    - Re-tagged for v1.0.0 release set consistency.
- `v0.0.3`
  - Date: 2026-03-02
  - Root cause:
    - Dockerfile referenced Debian 11 (bullseye) ODBC repo but base image is Debian 12 (bookworm).
  - Files changed:
    - `Dockerfile` (ODBC repo updated from `debian/11/prod bullseye` to `debian/12/prod bookworm`)
  - Runtime impact:
    - ODBC driver installation is now aligned with the base image's Debian version.
- `v0.0.2`
  - Date: 2026-02-23
  - Root cause:
    - Scheduler image needed explicit semantic versioning alignment for release tracking.
  - Files changed:
    - `versioning.md`
  - Runtime impact:
    - Release tracking now pins Scheduler to `v0.0.2` instead of floating `latest`.

### L5d Workers (`l5d-workers`)

- `v1.1.0`
  - Date: 2026-03-12
  - Root cause:
    - Extended AI classification pipeline with reminder/statement extraction and entity routing enrichment (VAT, CoC, address, aliases).
  - Files changed:
    - `worker/jobs/invoices/zoho_sync.py` (prompt includes reminder extraction instructions + structured entity cards with VAT/CoC/address; `_parse_reminder_fields` defensive parser; `_upsert_reminder()` auto-population; `_DOC_TYPE_MAP` extended with `statement_of_account`/`rekeningoverzicht`)
  - Runtime impact:
    - Reminders and statements of account auto-extracted from classified attachments and persisted to `invoices.Reminders` + `invoices.ReminderLineItems`.
    - Entity matching prompt now includes VAT, CoC, address, and alias identifiers with priority instructions (VAT > CoC > address+alias > name alone).
  - Related contracts/docs:
    - `docs/devlogs/2026-03-12-reminder-statement-tracking.md`
    - `docs/devlogs/2026-03-12-entity-routing-enrichment.md`
    - `docs/adrs/ADR-0022-entity-routing-enrichment.md`
    - `docs/adrs/ADR-0023-reminder-statement-tracking.md`
- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA release. Consolidates all v0.0.x changes (v0.0.6 and below) plus v0.0.7 scope (forwarding fixes, auto-close, credit note routing) which was folded directly into v1.0.0 without a separate ACR tag.
  - Scope:
    - Includes everything from v0.0.7 (documented below) and all prior v0.0.x releases.
  - Runtime impact:
    - See v0.0.7 entry below for the delta beyond v0.0.6.
- `v0.0.7`
  - Date: 2026-03-09
  - Root cause:
    - Forwarding failed silently when `INVOICE_ROUTER_FROM_EMAIL` was not set (sent `null` to Zoho).
    - `RetryEligible = NULL` on success paths violated NOT NULL constraint.
    - Pending routing decisions from dry-run were never promoted to `ready_to_route` on live runs.
    - Credit notes were skipped instead of being routed like invoices.
    - Scanner-originated tickets (`scanner@24indoor.com`) were processed unnecessarily.
    - No auto-close of Zoho tickets after all attachments are forwarded.
  - Files changed:
    - `worker/jobs/invoices/zoho_sync.py` (guard for missing `FROM_EMAIL`; `RetryEligible = 0` on success; `_promote_pending_decisions` for dry-run recovery; credit note routing; scanner email skip; `_auto_close_tickets` in rollup stage; `_is_auto_close_enabled` setting check; `_load_attachments_with_analysis` now includes `SenderEmail`)
    - `worker/config.py` (deduplicated `invoice_router_from_email`; added `invoice_router_auto_close_enabled`)
  - Runtime impact:
    - Forward stage fails fast with clear error if `INVOICE_ROUTER_FROM_EMAIL` is not configured.
    - Upload and extract success paths set `RetryEligible = 0` instead of `NULL`.
    - `pending` routing decisions (from previous dry runs) are promoted to `ready_to_route` at the start of each live forward stage.
    - Credit notes (`credit_note`) are now entity-matched and forwarded using the same logic as invoices.
    - Tickets from `scanner@24indoor.com` are skipped with `reason_code = 'scanner_origin'`.
    - Auto-close: tickets with ALL routing decisions `routed` are closed in Zoho Desk (gated by `INVOICE_ROUTER_AUTO_CLOSE_ENABLED`, default `false`).
  - Related contracts/docs:
    - `docs/adrs/ADR-0021-invoice-router-auto-close-tickets.md`
    - `docs/devlogs/2026-03-04-invoice-router.md`
- `v0.0.6`
  - Date: 2026-03-05
  - Root cause:
    - PlanningSyncJob lacked stale record cleanup: when a planning record was removed in Nostradamus, the corresponding row in `workforce.Planning` was never deleted, causing ghost hours to accumulate (25.5% inflation observed).
    - Sync job result logging did not include `records_deleted` count.
  - Files changed:
    - `worker/jobs/workforce/planning.py` (added `finalize_bulk_upsert` method: repopulates staging table, extracts date range, deletes Planning rows not present in staging for the synced date window and source system)
    - `worker/jobs/workforce/base.py` (extracts `records_deleted` from stats; adds to log breakdown as "stale deleted"; includes in `result_summary` dict)
  - Runtime impact:
    - After each planning sync, stale records (present in DB but absent from Nostradamus response) are deleted for the synced date range.
    - Job run results now report `records_deleted` count alongside inserted/updated/skipped.
    - Log lines show e.g. `Upsert breakdown for workforce.Planning: 809 inserted, 0 updated, 286 stale deleted`.
- `v0.0.5`
  - Date: 2026-03-04
  - Root cause:
    - Contract Register requires async extraction worker and scheduled deadline alert worker.
  - Files changed:
    - `worker/jobs/contracts/__init__.py` (new: package init)
    - `worker/jobs/contracts/extraction.py` (new: ContractExtractionJob — downloads PDF, calls Document Intelligence, extracts fields, updates DB)
    - `worker/jobs/contracts/deadline_alerts.py` (new: ContractDeadlineAlertsJob — generates idempotent expiration alerts)
  - Runtime impact:
    - New `contracts.extract` job type: consumes Service Bus messages, runs DI extraction with retry (3x via Service Bus max_delivery_count), stores raw JSON in blob, derives structured fields, updates contract metadata.
    - New `contracts.deadline-alert` job type: daily scheduled job that generates alerts for contracts expiring within 30/14/7 days.
    - Failed extractions dead-letter after 3 retries; contract shows `extraction_status=failed` in UI.
  - Related contracts/docs:
    - `docs/setup/create-contract-deadline-alert-job.sql`
- `v0.0.4`
  - Date: 2026-03-02
  - Root cause:
    - Worked hours included unpaid break time, inflating totals. Orphaned hour records persisted when Nostradamus changed source keys for the same shift.
  - Files changed:
    - `L5_runtime/L5d_workers/worker/jobs/workforce/hours.py` (transform_record: subtract break_hours from gross duration; upsert_bulk: post-MERGE delete of stale records within sync window)
  - Runtime impact:
    - `workforce.Hours` values now represent net hours (clock-to-clock minus breaks). Records with zero or negative net hours are skipped.
    - After each MERGE upsert, any `workforce.Hours` rows in the sync date window whose SourceKey is absent from the incoming Nostradamus batch are deleted, preventing orphan accumulation.
- `v0.0.3`
  - Date: 2026-03-02
  - Root cause:
    - Dockerfile referenced Debian 11 (bullseye) ODBC repo but base image is Debian 12 (bookworm).
  - Files changed:
    - `Dockerfile` (ODBC repo updated from `debian/11/prod bullseye` to `debian/12/prod bookworm`)
  - Runtime impact:
    - ODBC driver installation is now aligned with the base image's Debian version.
- `v0.0.2`
  - Date: 2026-02-23
  - Root cause:
    - Worker image needed explicit semantic versioning alignment for release tracking.
  - Files changed:
    - `versioning.md`
  - Runtime impact:
    - Release tracking now pins Workers to `v0.0.2` instead of floating `latest`.

### L6 Aggregator API (`l6-aggregator-api`)

- `v1.0.0`
  - Date: 2026-03-11
  - Root cause:
    - GA version alignment. No functional changes beyond v0.0.2.
  - Runtime impact:
    - Re-tagged for v1.0.0 release set consistency.
- `v0.0.2`
  - Date: 2026-02-27
  - Root cause:
    - DAB (Data API Builder) proved non-viable at scale: pathological ORDER BY on composite keys caused 120s+ timeouts, no DISTINCT support, unreliable date filtering, ARM64 crashes. Replaced entirely with custom SQL API per ADR-0017.
  - Files changed:
    - `L6_aggregator_api/app/` (new FastAPI service: config, db/connection, security/hmac_auth, routers/*, queries/*)
    - `L6_aggregator_api/Dockerfile` (Python 3.13 + pyodbc + ODBC Driver 18)
    - `L6_aggregator_api/docker-compose.yml` (single service, replaces DAB + custom-api)
    - `L6_aggregator_api/requirements.txt` (fastapi, uvicorn, pyodbc, sqlalchemy, pydantic)
    - `L6_aggregator_api/README.md`
    - `L6_aggregator_api/scripts/export_openapi.py`
    - `L6_aggregator_api/app/extensions/README.md` (sidecar compute module architecture)
    - `L4_services/L4b_data_access/app/clients/aggregator_api.py` (new unified client with L6 HMAC auth)
    - `L4_services/L4b_data_access/app/cache/__init__.py` (Redis caching layer)
    - `L4_services/L4b_data_access/app/api/aggregator_db.py` (rewritten endpoints)
    - `L4_services/L4b_data_access/app/core/config.py` (AGGREGATOR_API_URL, L6_API_SECRET)
    - `env/dev/aggregator-api.env` (L6_API_SECRET, pool config)
    - `env/dev/data-access.env` (AGGREGATOR_API_URL, L6_API_SECRET)
    - `docs/adrs/ADR-0017-aggregator-api-custom-sql-replacement.md`
    - `docs/adrs/ADR-0016-aggregator-database-dab-wrapper.md` (marked superseded)
    - `docs/architecture/data/aggregator-tables.md` (table reference)
    - `shared/contracts/openapi/data-access.yaml` (updated L4b spec)
  - Files deleted:
    - `L6_aggregator_api/dab-config.json`
    - `L6_aggregator_api/Dockerfile.arm64`
    - `L6_aggregator_api/custom-api/` (entire directory)
    - `L4_services/L4b_data_access/app/clients/aggregator_db.py` (old DAB client)
    - `L4_services/L4b_data_access/app/clients/aggregator_sql.py` (old custom SQL client)
  - Runtime impact:
    - SQLAlchemy + pyodbc replaces DAB; sub-second queries on operations that previously timed out (120s+).
    - Server-side GROUP BY for all aggregated endpoints (revenue/daily, hourly, by-venue, comparison, by-category, products/top).
    - Dedicated L6 HMAC auth guard (X-L6-Token, method+path+query in signature, 90s window).
    - Redis caching in L4b (venues 1h TTL, aggregated 15min TTL, `?refresh=true` bypass).
    - Paginated raw data endpoints with hard caps (max 31 day range, max 10K page size).
    - Native ARM64 support (Python, no QEMU).
    - Extension architecture for future compiled sidecar modules (Rust/C#).
  - Related contracts/docs:
    - `docs/adrs/ADR-0017-aggregator-api-custom-sql-replacement.md`
    - `docs/architecture/data/aggregator-tables.md`
    - `L6_aggregator_api/README.md`
    - `shared/contracts/openapi/data-access.yaml`
- `v0.0.1`
  - Date: 2026-02-27
  - Root cause:
    - Chief IT API delivery delayed; platform needs read access to Aggregator Database analytics tables.
  - Runtime impact:
    - Initial DAB-based wrapper (superseded by v0.0.2).

## Emergency Deactivation Policy

When a critical bug is detected in a worker container (L5d/L5e) or any change is made to worker logic that has not yet been pushed to ACR, the running ACA container **must be deactivated immediately** to prevent further data corruption or loss.

**During testing** it is common to power down the L5d workers container in ACA so it does not consume job messages (e.g. while validating L4b or other upstream changes). Use the same deactivation procedure below.

**Scripts (recommended):** From repo root:
```powershell
.\infra\deploy\power-down-l5d.ps1   # stop L5d (deactivate active revision)
.\infra\deploy\power-up-l5d.ps1     # start L5d (reactivate most recent revision)
```
Both default to app `l5d-workers` in resource group `RG_24indoor_AI`. Override with `-AppName` / `-ResourceGroup` if needed.

**Manual procedure:**
1. Identify the active revision: `az containerapp revision list --name <app> --resource-group RG_24indoor_AI`
2. Deactivate it: `az containerapp revision deactivate --name <app> --resource-group RG_24indoor_AI --revision <revision>`
3. Fix the issue locally, push a new image to ACR, then reactivate by deploying the new revision.

Jobs queued in Azure Service Bus while the worker is inactive will be picked up automatically once a new revision is activated. No messages are lost.

### Deactivation Log

| Date | Container | Revision | Reason | Reactivated |
|---|---|---|---|---|
| 2026-03-04 | `l5d-workers` | `l5d-workers--0000009` | Batched `NOT IN` stale-delete in `hours.py` wiped entire `workforce.Hours` date range on every sync run | Yes — reactivated with `v1.0.0` (2026-03-11) |

## Versioning Scheme

Releases follow a **Major.Minor.Patch** convention:

| Segment | Bumped when | Example |
|---|---|---|
| **Major** (`X.0.0`) | A new system or module is introduced (e.g., Invoice Router, Contract Register) | `v1.0.0` → `v2.0.0` |
| **Minor** (`1.X.0`) | Significant feature additions or large updates to existing modules (e.g., Reminders module, BDW franchise scoping) | `v1.0.0` → `v1.1.0` |
| **Patch** (`1.0.X`) | Bug fixes and small corrections | `v1.1.0` → `v1.1.1` |

**Round-up rule:** if a release contains a mix of changes at different levels (e.g., one minor feature + several bug fixes), bump to the highest applicable segment. A single minor-level change in the batch makes it a minor release, not a patch.

## Notes

- Use lowercase semantic tags (for example `v1.1.0`) consistently for new releases.
- L2 frontend release rule (mandatory):
  - Do **not** rely on `.env.local` for production image builds.
  - Always pass `NEXT_PUBLIC_*` values explicitly via Docker `--build-arg` and bake them during `next build`.
  - Required build args for L2:
    - `NEXT_PUBLIC_GATEWAY_URL`
    - `NEXT_PUBLIC_ENTRA_TENANT_ID`
    - `NEXT_PUBLIC_ENTRA_CLIENT_ID`
    - `NEXT_PUBLIC_REDIRECT_URI`
- Dependency ownership:
  - Python app dependencies belong in `pyproject.toml` (for example `pyodbc`).
  - OS/runtime dependencies belong in Dockerfiles (for example `unixodbc`, `msodbcsql18`).
  - `package.json` is only for Node/TypeScript services (`L2_frontend`, `L3_gateway`), not Python services like `L4b_data_access`.
- For each new release, append:
  - Date
  - Root cause
  - Files changed
  - Runtime impact
  - Related contracts/docs
- For rollback readiness:
  - add/update a **Release Set** row whenever contract-coupled changes span L2/L3/L4a.
