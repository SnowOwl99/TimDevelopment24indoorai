# Endpoint Usage Map

Cross-layer usage map: which frontend modules call which gateway routes, and where they land in L4.

This is a practical companion to Swagger/OpenAPI: it documents *where endpoints are used* and *why*.

## L2 → L3 → L4 (Current high-value paths)

## Reporting / Staff Insights

`L2`: `reporting/dashboards/staff-insights/page.tsx`

- `GET /api/workforce/dashboard/stats` → `L4 /workforce/dashboard/stats`
- `GET /api/workforce/employees` → `L4 /workforce/employees`
- `GET /api/workforce/departments` → `L4 /workforce/departments`
- `GET /api/workforce/offices` → `L4 /workforce/offices`
- `GET /api/workforce/sickness` → `L4 /workforce/sickness`
- `GET /api/workforce/leave` → `L4 /workforce/leave`
- `GET /api/workforce/planning` → `L4 /workforce/planning`
- `GET /api/workforce/planning-deployment` → `L4 /workforce/planning-deployment`
- `GET /api/workforce/analytics/offices` → `L4 /workforce/analytics/offices`
- `GET /api/workforce/analytics/summaries` → `L4 /workforce/analytics/summaries`
- `GET /api/workforce/analytics/prognosis-summaries` → `L4 /workforce/analytics/prognosis-summaries`
- `GET /api/workforce/analytics/out-of-hours` → `L4 /workforce/analytics/out-of-hours`
- `GET /api/workforce/analytics/employee-hours` → `L4 /workforce/analytics/employee-hours`
- `GET /api/workforce/analytics/shifts-summary` → `L4 /workforce/analytics/shifts-summary`
- `GET /api/workforce/analytics/stability` → `L4 /workforce/analytics/stability`
- `GET /api/workforce/analytics/hr-issues` → `L4 /workforce/analytics/hr-issues`
- `GET /api/workforce/analytics/hr-control-summary` → `L4 /workforce/analytics/hr-control-summary`
- `GET /api/workforce/analytics/summaries/daily` → `L4 /workforce/analytics/summaries/daily`
- `GET /api/workforce/analytics/prognosis-summaries/daily` → `L4 /workforce/analytics/prognosis-summaries/daily`
- `GET /api/workforce/planning-deployment/daily` → `L4 /workforce/planning-deployment/daily`
- `GET /api/workforce/analytics/actual-personnel-costs/daily` → `L4 /workforce/analytics/actual-personnel-costs/daily`
- `GET /api/workforce/cumulative-balances` → `L4 /workforce/cumulative-balances` (TvT report)

## Admin / Job Control

`L2`: `admin/job-control/*`

- `GET/POST/PUT /api/admin/job-control/jobs*` → `L4 /job-control/jobs*`
- `GET/POST/PUT/DELETE /api/admin/job-control/schedules*` → `L4 /job-control/schedules*`
- `GET /api/admin/job-control/runs` and `GET /api/admin/job-control/runs/:id` → `L4 /job-control/runs*`
- `POST /api/admin/job-control/runs/:id/{retry|cancel}` → `L4 /job-control/runs/:id/{retry|cancel}`
- `GET/PUT /api/admin/job-control/capacity` → `L4 /job-control/capacity`

## Kanban

`L2`: `departments/*/kanban` (via `useFinanceKanban.ts`)

- `GET /api/kanban/board?department=...` → `L4 /kanban/boards/by-slug/{slug}`
- `GET/POST/DELETE /api/kanban/boards/:boardId/streams*` → `L4 /kanban/boards/:boardId/streams*`
- `GET/POST /api/kanban/boards/:boardId/tasks*` → `L4 /kanban/boards/:boardId/tasks*`
- `PATCH/DELETE /api/kanban/tasks/:taskId` → `L4 /kanban/tasks/:taskId`

## Facilities (Facilities department)

`L2`: `departments/facilities/matrix/page.tsx`, `departments/facilities/tickets/page.tsx`

- `GET /api/facilities/matrix/rules` → `L3 facilities.routes` → `L4 /facilities/matrix/rules`
- `POST /api/facilities/matrix/rules` → `L4 /facilities/matrix/rules`
- `PATCH /api/facilities/matrix/rules/:matrixRuleId` → `L4 /facilities/matrix/rules/:matrix_rule_id`
- `DELETE /api/facilities/matrix/rules/:matrixRuleId` → `L4 /facilities/matrix/rules/:matrix_rule_id`
- `GET /api/facilities/matrix/venue-responder-assignments` → `L4 /facilities/matrix/venue-responder-assignments`
- `POST /api/facilities/matrix/venue-responder-assignments` → `L4 /facilities/matrix/venue-responder-assignments`
- `DELETE /api/facilities/matrix/venue-responder-assignments/:assignmentId` → `L4 /facilities/matrix/venue-responder-assignments/{assignment_id}`
- `GET /api/facilities/ticketing/venues` → `L4 /facilities/ticketing/venues`
- `GET /api/facilities/ticketing/matrix-options` → `L4 /facilities/ticketing/matrix-options`
- `GET /api/facilities/tickets` → `L4 /facilities/tickets`
- `POST /api/facilities/tickets` → `L4 /facilities/tickets`
- `PATCH /api/facilities/tickets/:ticketId` → `L4 /facilities/tickets/{ticket_id}`
- `GET /api/facilities/venue-roles` → `L4 /facilities/venue-roles`
- `POST /api/facilities/tickets/:ticketId/approve` → `L4 /facilities/tickets/{ticket_id}/approve`
- `POST /api/facilities/tickets/:ticketId/reject` → `L4 /facilities/tickets/{ticket_id}/reject`

## Ops Facilities Ticketing (Ops department)

`L2`: `departments/ops/facilities-ticketing/page.tsx`

- `GET /api/ops/facilities-ticketing/venues` → `L3 ops-facilities-ticketing.routes` → `L4 /facilities/ticketing/venues`
- `GET /api/ops/facilities-ticketing/matrix-options` → `L4 /facilities/ticketing/matrix-options`
- `GET /api/ops/facilities-ticketing/tickets` → `L4 /facilities/tickets`
- `POST /api/ops/facilities-ticketing/tickets` → `L4 /facilities/tickets`
- `PATCH /api/ops/facilities-ticketing/tickets/:ticketId` → `L4 /facilities/tickets/{ticket_id}`
- `GET /api/ops/facilities-ticketing/venue-roles` → `L4 /facilities/venue-roles`
- `POST /api/ops/facilities-ticketing/tickets/:ticketId/approve` → `L4 /facilities/tickets/{ticket_id}/approve`
- `POST /api/ops/facilities-ticketing/tickets/:ticketId/reject` → `L4 /facilities/tickets/{ticket_id}/reject`

## Aggregator / Revenue

`L2`: `reporting/dashboards/revenue/page.tsx` (planned), `admin/venue-management/page.tsx` (venue dropdown)

**Direct data routes (L3 -> L4b -> L6):**
- `GET /api/aggregator/venues` → `L4b /aggregator/venues` → `L6 /venues/distinct`
- `GET /api/aggregator/revenue/daily` → `L4b /aggregator/revenue/daily-by-venue` → `L6 /revenue/daily`
- `GET /api/aggregator/revenue/hourly` → `L4b /aggregator/revenue/hourly-by-venue` → `L6 /revenue/hourly`
- `GET /api/aggregator/revenue/by-venue` → `L4b /aggregator/revenue/by-venue` → `L6 /revenue/by-venue`
- `GET /api/aggregator/revenue/daily-by-category` → `L4b /aggregator/revenue/daily-by-category` → `L6 /revenue/daily-by-category`
- `GET /api/aggregator/revenue/comparison` → `L4b /aggregator/revenue/comparison` → `L6 /revenue/comparison`
- `GET /api/aggregator/products/top` → `L4b /aggregator/products/top` → `L6 /products/top`

**Analytics routes (L3 -> L4a -> L4b -> L6):**
- `GET /api/aggregator/analytics/revenue-kpis` → `L4a /internal/aggregator-analytics/revenue-kpis` → `L4b /aggregator/revenue/daily-by-venue`
- `GET /api/aggregator/analytics/revenue-trend` → `L4a /internal/aggregator-analytics/revenue-trend` → `L4b /aggregator/revenue/daily-by-venue`
- `GET /api/aggregator/analytics/comparison-deltas` → `L4a /internal/aggregator-analytics/comparison-deltas` → `L4b /aggregator/revenue/comparison`
- `GET /api/aggregator/analytics/productivity` → `L4a /internal/aggregator-analytics/productivity` → `L4b /aggregator/revenue/daily-by-venue` + `L4b /appdb/workforce/dashboard/stats`

**Venue scope:** L3 resolves user's accessible aggregator venue codes via `getUserAccessibleOfficeIds(userId, 'aggregator')` and intersects with frontend `venue_codes` filter.

**Permission:** `aggregator.read`

## Bureau de Wit (BDW) Inspection Audits

`L2`: `reporting/dashboards/bureau-de-wit/*` (Overview, Sections, Issues, Venues, Trends tabs)

**Analytics routes (L3 -> L4a -> L4b -> App DB):**
- `GET /api/bdw/audit-reports` → `L4a /internal/bdw-analytics/audit-reports` → `L4b /appdb/bdw/audit-reports`
- `GET /api/bdw/latest-audit-per-venue` → `L4a /internal/bdw-analytics/latest-audit-per-venue` → `L4b /appdb/bdw/latest-audit-per-venue`
- `GET /api/bdw/section-scores` → `L4a /internal/bdw-analytics/section-scores` → `L4b /appdb/bdw/section-scores`
- `GET /api/bdw/problem-questions` → `L4a /internal/bdw-analytics/problem-questions` → `L4b /appdb/bdw/problem-questions`
- `GET /api/bdw/venue-category-matrix` → `L4a /internal/bdw-analytics/venue-category-matrix` → `L4b /appdb/bdw/venue-category-matrix`
- `GET /api/bdw/score-trend` → `L4a /internal/bdw-analytics/score-trend` → `L4b /appdb/bdw/score-trend`
- `GET /api/bdw/color-distribution` → `L4a /internal/bdw-analytics/color-distribution` → `L4b /appdb/bdw/color-distribution`

**Venue scope:** L3 resolves user's accessible BDW LocationIds via `getUserAccessibleBdwVenueIds` (checks `bdw.read` and `bdw.franchise.read` permissions, calls L4a `getUserAccessibleOfficeIds` with excludeFranchise/onlyFranchise flags). Scoped IDs passed to L4a as `venue_ids` query params.

**Permission:** `bdw.read`, `bdw.franchise.read` (franchise venues require `bdw.franchise.read`)

- `GET /api/bdw/mapped-location-ids` → `L4a /internal/bdw-analytics/mapped-location-ids` → `um.VenueMappings` (filtered by user scope)

## Contract Register (Finance department)

`L2`: `departments/finance/contracts/page.tsx` (contract list), upload dialog, detail drawer

**CRUD + document routes (L3 -> L4a -> App DB + Blob Storage):**
- `GET /api/contracts` → `L3 contracts.routes` → `L4a /contracts` → `contracts.Contracts`
- `POST /api/contracts` → `L3 contracts.routes` → `L4a /contracts` (multipart upload) → `contracts.Contracts` + Blob Storage
- `GET /api/contracts/:contractId` → `L4a /contracts/{contractId}` → `contracts.Contracts`, `contracts.ContractParties`, `contracts.ContractNotes`
- `PATCH /api/contracts/:contractId` → `L4a /contracts/{contractId}` → `contracts.Contracts`
- `DELETE /api/contracts/:contractId` → `L4a /contracts/{contractId}` (soft delete) → `contracts.Contracts`
- `POST /api/contracts/:contractId/restore` → `L4a /contracts/{contractId}/restore` → `contracts.Contracts`

**Document access routes:**
- `GET /api/contracts/:contractId/view-url` → `L4a /contracts/{contractId}/view-url` → Blob Storage (SAS URL)
- `GET /api/contracts/:contractId/download` → `L4a /contracts/{contractId}/download` → Blob Storage (SAS URL)

**Party management routes:**
- `POST /api/contracts/:contractId/parties` → `L4a /contracts/{contractId}/parties` → `contracts.ContractParties`
- `PATCH /api/contracts/:contractId/parties/:partyId` → `L4a /contracts/{contractId}/parties/{partyId}` → `contracts.ContractParties`
- `DELETE /api/contracts/:contractId/parties/:partyId` → `L4a /contracts/{contractId}/parties/{partyId}` → `contracts.ContractParties`

**Notes routes:**
- `GET /api/contracts/:contractId/notes` → `L4a /contracts/{contractId}/notes` → `contracts.ContractNotes`
- `POST /api/contracts/:contractId/notes` → `L4a /contracts/{contractId}/notes` → `contracts.ContractNotes`
- `PATCH /api/contracts/:contractId/notes/:noteId` → `L4a /contracts/{contractId}/notes/{noteId}` → `contracts.ContractNotes`
- `DELETE /api/contracts/:contractId/notes/:noteId` → `L4a /contracts/{contractId}/notes/{noteId}` → `contracts.ContractNotes`

**Extraction routes:**
- `POST /api/contracts/:contractId/re-extract` → `L4a /contracts/{contractId}/re-extract` → `contracts.ContractExtractions` + L5c Queue
- `GET /api/contracts/:contractId/extractions` → `L4a /contracts/{contractId}/extractions` → `contracts.ContractExtractions`

**Audit log:**
- `GET /api/contracts/:contractId/audit-log` → `L4a /contracts/{contractId}/audit-log` → `contracts.ContractAuditLog`

**Permission:** `contracts.read`, `contracts.write`

## Invoice Router (Finance department)

`L2`: `departments/finance/invoice-router/page.tsx` (queue), `history/page.tsx`, `config/page.tsx`

**Health + Queue routes (L3 -> L4a -> App DB):**
- `GET /api/invoices/health` → `L3 invoices.routes` → `L4a /invoices/health` → `invoices.Tickets`, `invoices.Attachments`, `invoices.RoutingDecisions`
- `GET /api/invoices/queue` → `L4a /invoices/queue` → `invoices.RoutingDecisions`, `invoices.Attachments`, `invoices.Analyses`, `invoices.Tickets`
- `PATCH /api/invoices/queue/:decisionId` → `L4a /invoices/queue/{decision_id}` → `invoices.RoutingDecisions`, `invoices.ManualReviewActions`

**History route:**
- `GET /api/invoices/history` → `L4a /invoices/history` → `invoices.Tickets`, `invoices.Attachments`, `invoices.ThreadMessages`

**Entity routing config CRUD:**
- `GET /api/invoices/config/entities` → `L4a /invoices/config/entities` → `invoices.EntityRoutingConfig`
- `POST /api/invoices/config/entities` → `L4a /invoices/config/entities` → `invoices.EntityRoutingConfig`
- `PATCH /api/invoices/config/entities/:entityConfigId` → `L4a /invoices/config/entities/{entity_config_id}` → `invoices.EntityRoutingConfig`
- `DELETE /api/invoices/config/entities/:entityConfigId` → `L4a /invoices/config/entities/{entity_config_id}` → `invoices.EntityRoutingConfig`

**Supplier pattern config CRUD:**
- `GET /api/invoices/config/patterns` → `L4a /invoices/config/patterns` → `invoices.SupplierPatternConfig`
- `POST /api/invoices/config/patterns` → `L4a /invoices/config/patterns` → `invoices.SupplierPatternConfig`
- `PATCH /api/invoices/config/patterns/:patternId` → `L4a /invoices/config/patterns/{pattern_id}` → `invoices.SupplierPatternConfig`
- `DELETE /api/invoices/config/patterns/:patternId` → `L4a /invoices/config/patterns/{pattern_id}` → `invoices.SupplierPatternConfig`

**Reminder CRUD routes:**
- `GET /api/invoices/reminders` → `L4a /invoices/reminders` → `invoices.Reminders`, `invoices.Tickets`, `invoices.Attachments`
- `GET /api/invoices/reminders/:reminderId` → `L4a /invoices/reminders/{reminder_id}` → `invoices.Reminders`, `invoices.ReminderLineItems`
- `POST /api/invoices/reminders` → `L4a /invoices/reminders` → `invoices.Reminders`
- `PATCH /api/invoices/reminders/:reminderId` → `L4a /invoices/reminders/{reminder_id}` → `invoices.Reminders`
- `DELETE /api/invoices/reminders/:reminderId` → `L4a /invoices/reminders/{reminder_id}` → `invoices.Reminders`
- `POST /api/invoices/reminders/:reminderId/line-items` → `L4a /invoices/reminders/{reminder_id}/line-items` → `invoices.ReminderLineItems`
- `PATCH /api/invoices/reminders/:reminderId/line-items/:lineItemId` → `L4a /invoices/reminders/{reminder_id}/line-items/{line_item_id}` → `invoices.ReminderLineItems`
- `DELETE /api/invoices/reminders/:reminderId/line-items/:lineItemId` → `L4a /invoices/reminders/{reminder_id}/line-items/{line_item_id}` → `invoices.ReminderLineItems`

**Permission:** `invoices.read`, `invoices.write`, `invoices.config`

## HR Employee Management (Ops department)

`L2`: `departments/ops/employee-management/page.tsx`

- `GET /api/hr/requests` → `L3 hr.routes` → `L4 /hr/requests`
- `POST /api/hr/requests` → `L4 /hr/requests`
- `GET /api/hr/requests/:id` → `L4 /hr/requests/{request_id}`
- `POST /api/hr/requests/:id/approve` → `L4 /hr/requests/{request_id}/approve`
- `POST /api/hr/requests/:id/reject` → `L4 /hr/requests/{request_id}/reject`

**Permission:** `hr-employee-management.read`, `hr-employee-management.write`

## HR Employee Management (HR department)

`L2`: `departments/hr/employee-management/page.tsx`

- `GET /api/hr/requests` → `L4 /hr/requests` (cross-venue overview)
- `POST /api/hr/requests/:id/generate-contract` → `L4 /hr/requests/{request_id}/generate-contract`
- `POST /api/hr/requests/:id/send-contract` → `L4 /hr/requests/{request_id}/send-contract`
- `GET /api/hr/requests/:id/signature-status` → `L4 /hr/requests/{request_id}/signature-status`
- `POST /api/hr/requests/:id/convert` → `L4 /hr/requests/{request_id}/convert`
- `GET /api/hr/employee-types` → `L4 /hr/employee-types`
- `POST /api/hr/employee-types` → `L4 /hr/employee-types`
- `GET /api/hr/salary-mappings` → `L4 /hr/salary-mappings`
- `POST /api/hr/salary-mappings` → `L4 /hr/salary-mappings`
- `GET /api/hr/contract-templates` → `L4 /hr/contract-templates`
- `POST /api/hr/contract-templates` → `L4 /hr/contract-templates`
- `GET /api/hr/loket-employers` → `L4 /hr/loket-employers`
- `POST /api/hr/loket-employers` → `L4 /hr/loket-employers`

**Permission:** `hr-overview.read`, `hr-config.read`, `hr-config.write`

## HR Dashboard

`L2`: `departments/hr/dashboard/page.tsx`

- `GET /api/hr/dashboard/headcount` → `L3 hr.routes` → `L4 /hr/dashboard/headcount`
- `GET /api/hr/dashboard/contract-expiry` → `L4 /hr/dashboard/contract-expiry`
- `GET /api/hr/dashboard/onboarding-pipeline` → `L4 /hr/dashboard/onboarding-pipeline`
- `GET /api/hr/dashboard/salary-overview` → `L4 /hr/dashboard/salary-overview`

**Permission:** `hr-overview.read`

## Brand Management (Marketing department)

`L2`: `departments/marketing/brand-management/page.tsx`, `start/brand-portal/page.tsx`

- `GET /api/admin/brands` → `L3 brand.routes` → `L4 /brands`
- `POST /api/admin/brands` → `L4 /brands`
- `GET /api/admin/brands/:brandId` → `L4 /brands/{brand_id}`
- `PUT /api/admin/brands/:brandId` → `L4 /brands/{brand_id}`
- `DELETE /api/admin/brands/:brandId` → `L4 /brands/{brand_id}`
- `GET /api/admin/brands/:brandId/packs` → `L4 /brands/{brand_id}/packs`
- `GET /api/admin/brands/:brandId/packs/active` → `L4 /brands/{brand_id}/packs/active`
- `POST /api/admin/brands/:brandId/packs` → `L4 /brands/{brand_id}/packs`
- `PUT /api/admin/brands/packs/:packId` → `L4 /brands/packs/{pack_id}`
- `POST /api/admin/brands/packs/:packId/publish` → `L4 /brands/packs/{pack_id}/publish`
- `GET /api/admin/brands/:brandId/assets` → `L4 /brands/{brand_id}/assets`
- `POST /api/admin/brands/:brandId/assets` → `L4 /brands/{brand_id}/assets` (multipart upload)
- `DELETE /api/admin/brands/assets/:assetId` → `L4 /brands/assets/{asset_id}`
- `GET /api/admin/brands/venue-addresses` → `L4 /brands/venue-addresses`

**Permission:** `marketing.brands.read`, `marketing.brands.write`

## Brand Portal (Venue-scoped access)

`L2`: `start/brand-portal/page.tsx`

- `GET /api/brand-portal/brands` → `L3 brand-portal.routes` → `L4 /brand-portal/brands` (venue-scoped)
- `GET /api/brand-portal/brands/:brandId/assets` → `L4 /brand-portal/brands/{brand_id}/assets`
- `GET /api/brand-portal/assets/:assetId/download` → `L4 /brand-portal/assets/{asset_id}/download`

**Permission:** Venue-based access (no specific permission required, uses venue mappings)

## Email Templates & Builder (Admin)

`L2`: `admin/email-templates/page.tsx`, `admin/email-builder/page.tsx`

- `GET /api/admin/email-templates` → `L3 email.routes` → `L4 /email-templates`
- `POST /api/admin/email-templates` → `L4 /email-templates`
- `GET /api/admin/email-templates/:slug` → `L4 /email-templates/{slug}`
- `PUT /api/admin/email-templates/:slug` → `L4 /email-templates/{slug}`
- `GET /api/admin/email-templates/:slug/versions` → `L4 /email-templates/{slug}/versions`
- `POST /api/admin/email-templates/:slug/preview` → `L4 /email-templates/{slug}/preview`
- `POST /api/admin/email-templates/:slug/test-send` → `L4 /email-templates/{slug}/test-send`
- `GET /api/admin/mailing-rules` → `L4 /mailing-rules`
- `POST /api/admin/mailing-rules` → `L4 /mailing-rules`
- `PUT /api/admin/mailing-rules/:ruleId` → `L4 /mailing-rules/{rule_id}`
- `DELETE /api/admin/mailing-rules/:ruleId` → `L4 /mailing-rules/{rule_id}`
- `GET /api/admin/email-send-logs` → `L4 /email-send-logs`
- `GET /api/admin/email-builder/templates` → `L4 /email-builder/templates`
- `POST /api/admin/email-builder/templates` → `L4 /email-builder/templates`

**Permission:** `admin.email.read`, `admin.email.write`

## Employee Onboarding (Public)

`L2`: `onboarding/page.tsx` (no auth required, token-based)

- `GET /onboarding/validate?token=...` → `L3 onboarding.routes` (no sessionAuth) → `L4 /onboarding/validate`
- `POST /onboarding/submit` → `L4 /onboarding/submit` (multipart FormData with file uploads)
- `GET /onboarding/metadata/:type` → `L4 /onboarding/metadata/{metadata_type}`

**Permission:** None (public, token-authenticated)

## Admin / Email Templates

`L2`: `admin/email-templates/page.tsx`

- `GET /api/admin/email-templates` → `L3 email.routes` → `L4 /email-templates`
- `GET /api/admin/email-templates/:id` → `L4 /email-templates/{slug}`
- `POST /api/admin/email-templates` → `L4 /email-templates`
- `PUT /api/admin/email-templates/:id` → `L4 /email-templates/{template_id}`
- `GET /api/admin/email-templates/:id/versions` → `L4 /email-templates/{template_id}/versions`
- `POST /api/admin/email-templates/:id/preview` → `L4 /email-templates/{slug}/preview`
- `POST /api/admin/email-templates/:id/test-send` → `L4 /email-templates/{slug}/test-send`

**Permission:** `admin.email.read`, `admin.email.write`

## Admin / Mailing Rules

`L2`: `admin/mailing-rules/page.tsx`

- `GET /api/admin/mailing-rules` → `L3 email.routes` → `L4 /mailing-rules`
- `GET /api/admin/mailing-rules/:id` → `L4 /mailing-rules/{rule_id}`
- `POST /api/admin/mailing-rules` → `L4 /mailing-rules`
- `PUT /api/admin/mailing-rules/:id` → `L4 /mailing-rules/{rule_id}`
- `DELETE /api/admin/mailing-rules/:id` → `L4 /mailing-rules/{rule_id}`
- `POST /api/admin/mailing-rules/:id/toggle` → `L4 /mailing-rules/{rule_id}/toggle`
- `POST /api/admin/mailing-rules/:id/preview` → `L4 /mailing-rules/{rule_id}/preview`
- `GET /api/admin/mailing/send-log` → `L4 /mailing/send-log`

**Permission:** `admin.mailing.read`, `admin.mailing.write`

## Admin / Integrations (OAuth Providers)

`L2`: `admin/integrations/page.tsx`

- `GET /api/admin/integrations` → `L3 admin.routes` → `L4 /integrations`
- `GET /api/admin/integrations/:provider` → `L4 /integrations/{provider}`
- `POST /api/admin/integrations/:provider/connect` → `L4 /integrations/{provider}/connect`
- `POST /api/admin/integrations/:provider/disconnect` → `L4 /integrations/{provider}/disconnect`
- `POST /api/admin/integrations/:provider/refresh` → `L4 /integrations/{provider}/refresh`

**Permission:** `admin.integrations.read`, `admin.integrations.write`

## Auth / Profile

- `GET /auth/me` is handled in L3 session layer (no direct L4 call).
- `POST /auth/logout` is handled in L3 session layer.
- `POST /auth/exchange` performs token exchange in L3 and calls `L4 /internal/identity/sync`.

## Table Usage by L4 Domain Endpoints

## Aggregator endpoints

- Aggregator data endpoints (`/aggregator/*`) read from `analytics.*` tables in the external Aggregator DB via L6.
- Venue code normalization reads `um.VenueMappings` and `um.Venues` from App DB.
- Analytics endpoints additionally read from `workforce.*` tables (for productivity cross-domain metric).
- Redis cache (L5b) sits between L4b and L6 for all aggregator endpoints.

## Workforce endpoints

- Workforce data endpoints (`/workforce/*`) primarily read from `workforce.*` tables via L4b appdb endpoints.
- Office scoping and venue mapping paths also touch `um.VenueMappings` and `um.Venues`.

## Job-control endpoints

- `/job-control/*` uses `jobs.JobDefinitions`, `jobs.JobSchedules`, `jobs.JobRuns`, and `jobs.JobRunEvents`.

## UM/RBAC endpoints

- `/users`, `/roles`, `/permissions`, `/role-assignment-rules`, `/venues` use `um.*` tables.

## Kanban endpoints

- `/kanban/*` uses `kanban.Boards`, `kanban.Streams`, `kanban.Tasks`, `kanban.SavedViews`.

## Facilities endpoints

- Facilities matrix endpoints use `facilities.MatrixRules` and `facilities.VenueResponderAssignments`.
- Facilities/ops ticketing endpoints use `facilities.Tickets`, `facilities.TicketEvents`, `facilities.MatrixRules`, `um.Venues`, `um.Users`, and `um.VenueManagers`.

## Contract Register endpoints

- Contract CRUD endpoints (`/contracts/*`) read/write `contracts.Contracts`, `contracts.ContractParties`, `contracts.ContractNotes`, `contracts.ContractExtractions`, and `contracts.ContractAuditLog`.
- PDF storage uses Azure Blob Storage via SAS URLs generated by L4a.
- Extraction enqueue writes to L5c Queue (ASB).

## Bureau de Wit endpoints

- BDW analytics endpoints (`/appdb/bdw/*`) read from `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, and `facilities.BureauDeWitAuditQuestionAssessments`.
- Venue scope resolution handled by L3 via `getUserAccessibleBdwVenueIds`; reads `um.VenueMappings` (where `SourceSystem = 'bureau-de-wit'`) and `um.Venues.IsFranchise` for franchise filtering.

## How to extend this map

For each new endpoint, add:

1. L2 caller path/component,
2. L3 route,
3. L4 route,
4. schema tables touched (read/write),
5. idempotency or business key assumptions (if any).

## Table-Centric Usage Matrix (Initial)

This section inverts the view: table first, then workers/endpoints/routes/UI usage.

| Table | Primary usage | Writer path(s) | Reader path(s) | L2 surfaces |
|---|---|---|---|---|
| `workforce.Offices` | Venue/office master for workforce scoping | `L5d workforce.sync.offices` | `L4 /workforce/offices`, workforce analytics joins | Staff Insights (filters/cards) |
| `workforce.Employees` | Employee master, status, attributes | `L5d workforce.sync.employees` | `L4 /workforce/employees`, analytics endpoints | Staff Insights |
| `workforce.Departments` | Department taxonomy | `L5d workforce.sync.departments` | `L4 /workforce/departments`, joins | Staff Insights |
| `workforce.Teams` | Team taxonomy | `L5d workforce.sync.teams` | planning/hours joins | (indirect via staff analytics) |
| `workforce.Functions` | Job function taxonomy | `L5d workforce.sync.functions` | employee list/analytics | Staff Insights function pills |
| `workforce.Hours` | Actual worked shifts/hours | `L5d workforce.sync.hours` | `L4 /workforce/analytics/*`, `/planning-deployment` | Staff Insights descriptives/compliance |
| `workforce.Planning` | Planned shifts | `L5d workforce.sync.planning` | `L4 /workforce/planning`, `/planning-deployment` | Staff Insights compliance |
| `workforce.Leave` | Leave registrations | `L5d workforce.sync.leave` | `L4 /workforce/leave` and analytics | Staff Insights HR cards |
| `workforce.Sickness` | Sickness registrations | `L5d workforce.sync.sickness` | `L4 /workforce/sickness` and analytics | Staff Insights HR cards |
| `workforce.Summaries` | Daily summarized operational metrics | `L5d workforce.sync.summaries` | `L4 /workforce/analytics/summaries` | Staff Insights summaries |
| `workforce.Prognosis` | Forecast/prognosis metrics | `L5d workforce.sync.prognosis` | `L4 /workforce/analytics/prognosis-summaries` | Staff Insights summaries |
| `workforce.Turnover` | Turnover/article metrics | `L5d workforce.sync.turnover` | (used in backend analytics pipelines) | (indirect/reporting) |
| `workforce.GuestTypes` | Guest type dimensions | `L5d workforce.sync.guest-types` | joins for prognosis/analytics | (indirect/reporting) |
| `workforce.Contracts` | Contract snapshots | `L5d workforce.sync.contracts` | dashboard stats + HR control analytics | Staff Insights HR cards |
| `jobs.JobDefinitions` | Job catalog and defaults | `L4 /job-control/jobs*` | job-control list/detail | Admin Job Control (jobs) |
| `jobs.JobSchedules` | Cron schedules | `L4 /job-control/schedules*` | schedule pages and scheduler polling | Admin Job Control (schedules) |
| `jobs.JobRuns` | Runtime execution state | scheduler/trigger/retry/cancel endpoints | runs list/detail/capacity/result polling | Admin Job Control (runs/capacity) |
| `jobs.JobRunEvents` | Run timeline/events | worker/scheduler emitters | run diagnostics/detail views | Admin Job Control (run detail) |
| `kanban.Boards` | Board metadata | Kanban board config APIs | board lookup by slug | Department Kanban pages |
| `kanban.Streams` | Swimlanes/streams | Kanban stream create/delete | board stream list | Department Kanban pages |
| `kanban.Tasks` | Task cards | Kanban create/update/delete | board task list and task detail | Department Kanban pages |
| `kanban.SavedViews` | User saved filters/views | saved-view APIs | saved-view retrieval | Department Kanban pages |
| `facilities.MatrixRules` | Facilities ticket decision matrix | Facilities Matrix CRUD | Facilities and Ops matrix-option lookup | Facilities Matrix, Facilities Tickets, Ops Facilities Ticketing |
| `facilities.VenueResponderAssignments` | Venue responder auto-assignment map | Facilities matrix assignment upsert/delete | Ticket create auto-assignment lookup | Facilities Matrix (assignment section) |
| `facilities.Tickets` | Facilities operational tickets | Facilities and Ops ticket create/update/review | Facilities console and Ops review lists | Facilities Tickets, Ops Facilities Ticketing |
| `facilities.TicketEvents` | Ticket timeline/audit events | Ticket lifecycle + approval transitions | Ticket detail context and diagnostics | Facilities Tickets, Ops Facilities Ticketing |
| `analytics.DnaReportProductSalesDaily` (Aggregator DB) | Daily aggregated sales per venue/category | Chief IT (external, read-only) | `L6 /revenue/*`, `L4b /aggregator/revenue/*`, `L4a /internal/aggregator-analytics/*` | Revenue dashboards (planned) |
| `analytics.DnaReportProductSalesHourly` (Aggregator DB) | Hourly aggregated sales per venue | Chief IT (external, read-only) | `L6 /revenue/hourly`, `L4b /aggregator/revenue/hourly-by-venue` | Revenue dashboards (planned) |
| `analytics.DnaReportProductDetailDaily` (Aggregator DB) | Product-level daily detail | Chief IT (external, read-only) | `L6 /products/top`, `L4b /aggregator/products/top` | Revenue dashboards (planned) |
| `facilities.BureauDeWitAuditReports` | BDW curated audit report headers | `L5d bdw.sync` (via `usp_BureauDeWit_MergeAuditEtl`) | `L4b /appdb/bdw/*` (all 7 endpoints) | BDW dashboard (all tabs) |
| `facilities.BureauDeWitAuditQuestionNodes` | BDW question tree (chapters, topics, leaves) | `L5d bdw.sync` | `L4b /appdb/bdw/section-scores`, `/problem-questions`, `/venue-category-matrix`, `/color-distribution` | BDW Sections, Issues, Venues, Trends |
| `facilities.BureauDeWitAuditQuestionAssessments` | BDW leaf-level assessment scores and colors | `L5d bdw.sync` | `L4b /appdb/bdw/section-scores`, `/problem-questions`, `/venue-category-matrix`, `/color-distribution`, `/latest-audit-per-venue` | BDW all tabs |
| `um.Users` | User identities and profile fields | identity sync + user admin | auth/me, profile, role assignment | Profile, admin user mgmt, auth |
| `um.Roles` / `um.Permissions` | RBAC model | role/permission admin APIs | permission checks and role pages | Admin role-management |
| `um.UserRoles` / `um.UserVenueRoles` | User assignments | assignment APIs and identity sync | access-profile resolution | Admin user/venue-role screens |
| `um.Venues` / `um.VenueMappings` | Venue model + source mapping | venue admin APIs | workforce office scoping resolution | Venue management + scoped reporting |
| `um.VenueManagers` | Venue manager relations (VM/RM/CM/MD/ADM) | venue admin manager assignment APIs | venue scope and facilities approval-role checks | Admin venue management, Facilities/Ops ticketing |
| `contracts.Contracts` | Contract register master | `L4a /contracts` (POST/PATCH/DELETE) | `L4a /contracts` (GET list/detail) | Finance Contracts page |
| `contracts.ContractParties` | Parties linked to a contract | `L4a /contracts/{id}/parties` (POST/PATCH/DELETE) | `L4a /contracts/{id}` (detail join) | Finance Contracts detail drawer |
| `contracts.ContractNotes` | User notes on contracts | `L4a /contracts/{id}/notes` (POST/PATCH/DELETE) | `L4a /contracts/{id}/notes` (GET) | Finance Contracts detail drawer |
| `contracts.ContractExtractions` | AI extraction run history | `L5d contract-extraction worker` | `L4a /contracts/{id}/extractions` (GET) | Finance Contracts detail drawer |
| `contracts.ContractAuditLog` | Contract change audit trail | L4a contract lifecycle events | `L4a /contracts/{id}/audit-log` (GET) | Finance Contracts detail drawer |
| `invoices.Tickets` | Zoho Desk ticket metadata | `L5d invoices.router.zoho-sync` | `L4a /invoices/health`, `/invoices/history` | Invoice Router queue/history |
| `invoices.ThreadMessages` | Ticket thread messages | `L5d invoices.router.zoho-sync` | `L4a /invoices/history` (thread_count) | Invoice Router history |
| `invoices.Attachments` | Attachment metadata + blob refs | `L5d invoices.router.zoho-sync` | `L4a /invoices/health`, `/invoices/queue`, `/invoices/history` | Invoice Router queue/history |
| `invoices.Analyses` | AI extraction/classification runs | `L5d invoices.router.zoho-sync` | `L4a /invoices/queue` (join) | Invoice Router queue |
| `invoices.RoutingDecisions` | Routing outcomes per analysis | `L5d invoices.router.zoho-sync`, `L4a /invoices/queue/{id}` (PATCH) | `L4a /invoices/health`, `/invoices/queue` | Invoice Router queue |
| `invoices.EntityRoutingConfig` | Entity-to-email mapping config | `L4a /invoices/config/entities` CRUD | `L5d resolve stage`, `L4a /invoices/config/entities` (GET) | Invoice Router config |
| `invoices.SupplierPatternConfig` | Supplier pattern overrides | `L4a /invoices/config/patterns` CRUD | `L5d resolve stage`, `L4a /invoices/config/patterns` (GET) | Invoice Router config |
| `invoices.ManualReviewActions` | Operator review audit log | `L4a /invoices/queue/{id}` (PATCH) | (audit trail) | Invoice Router queue resolve |
| `invoices.Reminders` | Payment reminder/statement tracking | `L5d invoices.router.zoho-sync`, `L4a /invoices/reminders` (POST/PATCH/DELETE) | `L4a /invoices/reminders` (GET list/detail) | Invoice Router reminders tab |
| `invoices.ReminderLineItems` | Line items extracted from reminders | `L5d invoices.router.zoho-sync`, `L4a /invoices/reminders/{id}/line-items` (POST/PATCH/DELETE) | `L4a /invoices/reminders/{id}` (detail join) | Invoice Router reminder drawer |
| `integrations.OAuthProviders` | OAuth provider coordination | `L4a /integrations/{provider}/*` CRUD | `L4a /integrations` (GET) | Admin Integrations |
| `hr.LoketEmployers` | Venue-to-Loket employer mapping | `L4a /hr/loket-employers` (POST) | `L4a /hr/loket-employers` (GET) | Admin Venue Mgmt, HR Employee Mgmt |
| `hr.EmployeeTypes` | Employee type taxonomy | `L4a /hr/employee-types` (POST) | `L4a /hr/employee-types` (GET) | HR Employee Management |
| `hr.SalaryMappings` | Age-based salary scales per type | `L4a /hr/salary-mappings` (POST) | `L4a /hr/salary-mappings` (GET) | HR Employee Management |
| `hr.ContractTemplates` | Loket contract template refs | `L4a /hr/contract-templates` (POST) | `L4a /hr/contract-templates` (GET) | HR Employee Management |
| `hr.EmployeeTypeFunctionMappings` | Type+venue to Loket function | `L4a /hr/loket-employers` (POST) | `L4a mapper service` | HR Employee Mgmt (indirect) |
| `hr.EmployeeRequests` | Employee lifecycle requests | `L4a /hr/requests` (POST), approval endpoints | `L4a /hr/requests` (GET) | Ops Employee Mgmt, HR Employee Mgmt |
| `hr.OnboardingRequests` | Token-based onboarding form state | `L4a /onboarding/submit` (POST) | `L4a /onboarding/validate` (GET) | Public Onboarding |
| `hr.ContractActions` | Contract lifecycle audit | `L4a contract lifecycle service` | `L4a /hr/requests/{id}` (detail join) | HR Employee Management |
| `hr.LoketEmployersSync` | Synced employer master from Loket | `L5d loket.sync.employers` | `L4a HR dashboard service` | HR Dashboard |
| `hr.LoketEmployeesSync` | Synced employee master from Loket | `L5d loket.sync.employees` | `L4a HR dashboard service` | HR Dashboard |
| `email.Templates` | Email template definitions | `L4a /email-templates` (POST/PUT) | `L4a /email-templates` (GET), mailing service | Admin Email Templates |
| `email.TemplateVersions` | Template version history | `L4a email_service` (auto) | `L4a /email-templates/{id}/versions` (GET) | Admin Email Templates |
| `email.MailingRules` | Rule-based email configuration | `L4a /mailing-rules` (POST/PUT/DELETE) | `L4a /mailing-rules` (GET), mailing service | Admin Mailing Rules |
| `email.SendLog` | Email send audit log | `L5d EmailSendConsumer`, `L4a mailing_service` | `L4a /mailing/send-log` (GET) | Admin Mailing Rules |

### HR Employee Management (L4a HR domain)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/hr/requests` (GET) | `hr.py` → `employee_request_service.py` | `hr.EmployeeRequests`, `um.Venues`, `hr.LoketEmployers` |
| `/hr/requests` (POST) | `hr.py` → `employee_request_service.py` | `hr.EmployeeRequests`, `hr.LoketEmployers`, `hr.EmployeeTypes` |
| `/hr/requests/{id}` (GET) | `hr.py` → `employee_request_service.py` | `hr.EmployeeRequests`, `hr.OnboardingRequests`, `hr.ContractActions` |
| `/hr/requests/{id}/approve` | `hr.py` → `employee_request_service.py` | `hr.EmployeeRequests` + Loket API (concept employee creation via L4b) |
| `/hr/requests/{id}/reject` | `hr.py` → `employee_request_service.py` | `hr.EmployeeRequests` |
| `/hr/requests/{id}/generate-contract` | `hr.py` → `contract_lifecycle_service.py` | `hr.EmployeeRequests`, `hr.ContractActions`, Loket API (Qwoater) |
| `/hr/requests/{id}/send-contract` | `hr.py` → `contract_lifecycle_service.py` | `hr.ContractActions`, Loket API (signature initiation) |
| `/hr/requests/{id}/signature-status` | `hr.py` → `contract_lifecycle_service.py` | `hr.ContractActions`, Loket API |
| `/hr/requests/{id}/convert` | `hr.py` → `contract_lifecycle_service.py` | `hr.EmployeeRequests`, `hr.ContractActions`, Loket API (convert concept → employee) |
| `/hr/employee-types*` | `hr.py` | `hr.EmployeeTypes` |
| `/hr/salary-mappings*` | `hr.py` | `hr.SalaryMappings`, `hr.EmployeeTypes` |
| `/hr/contract-templates*` | `hr.py` | `hr.ContractTemplates` |
| `/hr/loket-employers*` | `hr.py` | `hr.LoketEmployers`, `um.Venues` |
| `/hr/dashboard/*` | `hr_dashboard.py` → `dashboard_service.py` | `hr.EmployeeRequests`, `hr.LoketEmployeesSync`, `hr.LoketEmployersSync`, `um.Venues` |

### Email & Mailing (L4a email domain)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/email-templates` (GET/POST/PUT) | `email_templates.py` → `email_service.py` | `email.Templates`, `email.TemplateVersions` |
| `/email-templates/{slug}/preview` | `email_templates.py` → `template_renderer.py` | `email.Templates` |
| `/email-templates/{slug}/test-send` | `email_templates.py` → `mailing_service.py` | `email.Templates`, `email.SendLog`, L4b Graph API |
| `/mailing-rules*` | `mailing_rules.py` → `mailing_rules_service.py` | `email.MailingRules`, `email.Templates` |
| `/mailing/evaluate-scheduled` | `mailing.py` → `mailing_service.py` | `email.MailingRules`, `email.Templates`, `email.SendLog`, L5c (`email-send` queue) |
| `/mailing/send-log` (GET) | `send_log.py` → `mailing_rules_service.py` | `email.SendLog` |

### Integrations (L4a admin)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/integrations` (GET) | `admin/integrations.py` → `oauth_admin_service.py` | `integrations.OAuthProviders` |
| `/integrations/{provider}` (GET) | `admin/integrations.py` → `oauth_admin_service.py` | `integrations.OAuthProviders` |
| `/integrations/{provider}/connect` | `admin/integrations.py` → `oauth_admin_service.py` | `integrations.OAuthProviders`, Azure Key Vault (via L4b token manager) |
| `/integrations/{provider}/disconnect` | `admin/integrations.py` → `oauth_admin_service.py` | `integrations.OAuthProviders`, Azure Key Vault |
| `/integrations/{provider}/refresh` | `admin/integrations.py` → `oauth_admin_service.py` | `integrations.OAuthProviders`, Azure Key Vault |

### Onboarding (L4a public, no auth)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/onboarding/validate` (GET) | `onboarding.py` → `onboarding_service.py` | `hr.OnboardingRequests`, `hr.EmployeeRequests` |
| `/onboarding/submit` (POST multipart) | `onboarding.py` → `onboarding_service.py` → `loket_utils.py` | `hr.OnboardingRequests`, `hr.EmployeeRequests`, `um.VenueMappings`, Loket API (concept employee update + doc upload via L4b) |
| `/onboarding/metadata/{type}` (GET) | `onboarding.py` → `onboarding_service.py` | Static metadata (nationality, country, document_type) |

## SAD Compliance Check (Current routing)

Checked against `docs/architecture/SAD.md` and `docs/architecture/core-boundary/module-network.md`.

- **Compliant:** L2 traffic goes through L3 (no direct L2→L4/L5 paths in mapped flows).
- **Compliant:** L3 performs identity operations and Graph calls (`/auth/exchange`, Graph client).
- **Compliant:** Workforce workers fetch upstream via L4b (`/nostradamus/*`) rather than direct upstream calls.
- **Compliant:** Heavy sync/analytics jobs are asynchronous via job-control + worker runtime.
- **Compliant:** L3 session flow references SAD rule that L3 does not connect directly to L5b (Redis).
- **Compliant with module-network:** L3 has a controlled read-only `L3 → L4b` data path (`/api/data/query`), which is explicitly allowed in `module-network.md`.

No SAD routing violations were found in the currently mapped flows.

## ADR Alignment Note (ADR-0006 vs current implementation)

- There is a documentation drift between ADR wording and implementation emphasis:
  - ADR-0006 still contains language favoring "live via L4b -> L6" for dashboard data.
  - Current implementation is mixed and often App DB-centric through `L4b /appdb/workforce/*`, with async worker-synced data paths for heavy flows.
- This is not a SAD routing violation, but it is an ADR/implementation alignment gap and should be reconciled in a dedicated ADR/doc pass.

## L4 Endpoint -> Query Source Matrix (Initial)

This section maps L4 endpoints to the concrete handler/service and query source used in code.

### Aggregator (L4b aggregator_db -> L6 Aggregator API -> Aggregator DB)

| L4 endpoint | L4b handler | L6 endpoint | Primary tables touched |
|---|---|---|---|
| `/aggregator/venues` | `list_aggregator_venues` | `/venues/distinct` | analytics.DnaReportProductSalesDaily (DISTINCT), analytics.DnaReportProductSalesHourly, analytics.DnaReportProductDetailDaily |
| `/aggregator/revenue/daily-by-venue` | `get_daily_revenue_by_venue` | `/revenue/daily` | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| `/aggregator/revenue/hourly-by-venue` | `get_hourly_revenue_by_venue` | `/revenue/hourly` | analytics.DnaReportProductSalesHourly, um.VenueMappings, um.Venues |
| `/aggregator/revenue/by-venue` | `get_revenue_by_venue` | `/revenue/by-venue` | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| `/aggregator/revenue/daily-by-category` | `get_revenue_daily_by_category` | `/revenue/daily-by-category` | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| `/aggregator/revenue/comparison` | `get_revenue_comparison` | `/revenue/comparison` | analytics.DnaReportProductSalesDaily, um.VenueMappings, um.Venues |
| `/aggregator/products/top` | `get_top_products` | `/products/top` | analytics.DnaReportProductDetailDaily |

### Aggregator Analytics (L4a internal/aggregator-analytics -> L4b aggregator -> L6)

| L4 endpoint | L4a handler | Downstream L4b call | Primary tables touched |
|---|---|---|---|
| `/internal/aggregator-analytics/revenue-kpis` | `revenue_kpis` | `/aggregator/revenue/daily-by-venue` | (via L4b -> L6) |
| `/internal/aggregator-analytics/revenue-trend` | `revenue_trend` | `/aggregator/revenue/daily-by-venue` | (via L4b -> L6) |
| `/internal/aggregator-analytics/comparison-deltas` | `comparison_deltas` | `/aggregator/revenue/comparison` | (via L4b -> L6) |
| `/internal/aggregator-analytics/productivity` | `productivity` | `/aggregator/revenue/daily-by-venue` + `/appdb/workforce/dashboard/stats` | (via L4b -> L6) + workforce.* |

### Workforce (L4a internal/workforce -> L4b appdb_workforce)

| L4 endpoint | L4a handler | L4b endpoint/function | Primary tables touched |
|---|---|---|---|
| `/workforce/dashboard/stats` | `get_dashboard_stats` / `post_dashboard_stats` | `/appdb/workforce/dashboard/stats` (`get_dashboard_stats`) | `workforce.Employees`, `workforce.Leave`, `workforce.Sickness`, `workforce.Departments`, `workforce.Teams`, `workforce.Contracts`, `workforce.Offices` |
| `/workforce/dashboard/stats/result/{job_run_id}` | `get_dashboard_stats_result` | L4a DB read from job metadata | `jobs.JobRuns` |
| `/workforce/employees` | `get_employees` / `post_employees` | `/appdb/workforce/employees` (`get_employees`) | `workforce.Employees`, `workforce.Departments`, `workforce.Functions` |
| `/workforce/departments` | `get_departments` / `post_departments` | `/appdb/workforce/departments` (`get_departments`) | `workforce.Departments`, `workforce.Employees` |
| `/workforce/offices` | `get_offices` / `post_offices` | L4a `_get_offices_with_region` | `workforce.Offices`, `um.VenueMappings`, `um.Venues` |
| `/workforce/sickness` | `get_sickness` / `post_sickness` | `/appdb/workforce/sickness` (`get_sickness`) | `workforce.Sickness`, `workforce.Employees` |
| `/workforce/leave` | `get_leave` / `post_leave` | `/appdb/workforce/leave` (`get_leave`) | `workforce.Leave`, `workforce.Employees` |
| `/workforce/planning` | `get_planning` | `/appdb/workforce/planning` (`get_planning_records`) | `workforce.Planning`, `workforce.Offices`, `workforce.Employees` |
| `/workforce/planning-deployment` | `get_planning_deployment` | `/appdb/workforce/planning-deployment` (`get_planning_deployment`) | `workforce.Planning`, `workforce.Hours`, `workforce.Offices` |
| `/workforce/analytics/offices` | `get_descriptives_offices` | `/appdb/workforce/hours` (`get_hours`) + `build_descriptives` | `workforce.Hours` (+ joins to `Offices`, `Employees`, `Departments`, `Functions`) |
| `/workforce/analytics/out-of-hours` | `get_descriptives_out_of_hours` | `/appdb/workforce/hours` + `build_descriptives` | `workforce.Hours` |
| `/workforce/analytics/employee-hours` | `get_descriptives_employee_hours` | `/appdb/workforce/hours` + `build_descriptives` | `workforce.Hours` |
| `/workforce/analytics/shifts-summary` | `get_descriptives_shifts_summary` | `/appdb/workforce/hours` + `build_descriptives` | `workforce.Hours` |
| `/workforce/analytics/summaries` | `get_analytics_summaries` | `/appdb/workforce/summaries` (`get_summaries`) | `workforce.Summaries`, `workforce.Offices` |
| `/workforce/analytics/prognosis-summaries` | `get_analytics_prognosis_summaries` | `/appdb/workforce/prognosis-summaries` (`get_prognosis_summaries`) | `workforce.Prognosis`, `workforce.Offices` |
| `/workforce/analytics/stability` | `get_analytics_stability` | `/appdb/workforce/stability` (`get_stability`) | `workforce.Employees`, `workforce.Sickness`, `workforce.Offices` |
| `/workforce/analytics/hr-issues` | `get_analytics_hr_issues` | `/appdb/workforce/hr-issues` (`get_hr_issues`) | `workforce.Employees`, `workforce.Offices`, `workforce.Functions`, `workforce.Contracts` |
| `/workforce/analytics/hr-control-summary` | `get_analytics_hr_control_summary` | `/appdb/workforce/hr-control-summary` (`get_hr_control_summary`) | `workforce.Employees`, `workforce.Offices`, `workforce.Functions`, `workforce.Contracts` |

### Job Control (L4a admin)

| L4 endpoint group | Handler file | Primary tables touched |
|---|---|---|
| `/job-control/jobs*` | `app/api/v1/admin/job_control.py` | `jobs.JobDefinitions`, `jobs.JobRuns`, `jobs.JobSchedules` |
| `/job-control/schedules*` | `app/api/v1/admin/job_control.py` | `jobs.JobSchedules`, `jobs.JobDefinitions`, `jobs.JobRuns` |
| `/job-control/runs*` | `app/api/v1/admin/job_control.py` | `jobs.JobRuns`, `jobs.JobDefinitions`, `jobs.JobRunEvents` (via run detail/event paths), `um.Users` (triggered by) |
| `/job-control/capacity` | `app/api/v1/admin/job_control.py` | `jobs.JobRuns` (queue status from ASB service, not DB) |

### UM / RBAC and Venues (L4a admin)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/users*` | `UserManagementService` | `um.Users`, `um.UserRoles`, `um.Roles`, `um.Departments` |
| `/roles*` | `RoleService` | `um.Roles`, `um.RolePermissions`, `um.Permissions`, `um.Departments` |
| `/permissions` | admin permissions handler | `um.Permissions` |
| `/departments` | admin departments handler | `um.Departments` |
| `/role-assignment-rules*` | `RoleAssignmentRuleService` | `um.RoleAssignmentRules`, `um.Roles` |
| `/venues*` | `VenueManagementService` | `um.Venues`, `um.VenueMappings`, `um.VenueManagers`, `um.Users`, and `workforce.Offices` for mapping helpers |

### Kanban (L4a)

| L4 endpoint group | Service | Primary tables touched |
|---|---|---|
| `/kanban/boards*` | `KanbanService` | `kanban.Boards`, `kanban.Streams` |
| `/kanban/tasks*` | `KanbanService` | `kanban.Tasks` (plus `um.Users` joins for owner/assignee projections) |

### Bureau de Wit Analytics (L4a internal/bdw-analytics -> L4b appdb_bdw)

| L4 endpoint | L4a handler | L4b endpoint | Primary tables touched |
|---|---|---|---|
| `/internal/bdw-analytics/audit-reports` | `get_audit_reports` | `/appdb/bdw/audit-reports` | `facilities.BureauDeWitAuditReports` |
| `/internal/bdw-analytics/latest-audit-per-venue` | `get_latest_audit_per_venue` | `/appdb/bdw/latest-audit-per-venue` | `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, `facilities.BureauDeWitAuditQuestionAssessments` |
| `/internal/bdw-analytics/section-scores` | `get_section_scores` | `/appdb/bdw/section-scores` | `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, `facilities.BureauDeWitAuditQuestionAssessments` |
| `/internal/bdw-analytics/problem-questions` | `get_problem_questions` | `/appdb/bdw/problem-questions` | `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, `facilities.BureauDeWitAuditQuestionAssessments` |
| `/internal/bdw-analytics/venue-category-matrix` | `get_venue_category_matrix` | `/appdb/bdw/venue-category-matrix` | `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, `facilities.BureauDeWitAuditQuestionAssessments` |
| `/internal/bdw-analytics/score-trend` | `get_score_trend` | `/appdb/bdw/score-trend` | `facilities.BureauDeWitAuditReports` |
| `/internal/bdw-analytics/color-distribution` | `get_color_distribution` | `/appdb/bdw/color-distribution` | `facilities.BureauDeWitAuditReports`, `facilities.BureauDeWitAuditQuestionNodes`, `facilities.BureauDeWitAuditQuestionAssessments` |

### Facilities and Ops Ticketing (L4a shared facilities domain)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/facilities/matrix/rules*` | `FacilitiesMatrixService` | `facilities.MatrixRules`, `um.Users` (audit columns) |
| `/facilities/matrix/venue-responder-assignments*` | `FacilitiesMatrixService` | `facilities.VenueResponderAssignments`, `um.Venues`, `um.Users` |
| `/facilities/ticketing/venues` and `/facilities/venue-roles` | facilities handlers + internal venue-access | `um.Venues`, `um.VenueManagers`, `um.Users` |
| `/facilities/tickets*` | `FacilitiesTicketService` | `facilities.Tickets`, `facilities.TicketEvents`, `facilities.MatrixRules`, `um.Venues`, `um.Users` |
| `/facilities/tickets/{id}/approve|reject` | `FacilitiesTicketService` | `facilities.Tickets`, `facilities.TicketEvents`, `um.VenueManagers` |

### Contract Register (L4a contracts domain)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/contracts` (GET) | `contracts.py` → `contract_service.py` | `contracts.Contracts` |
| `/contracts` (POST) | `contracts.py` → `contract_service.py` | `contracts.Contracts`, Azure Blob Storage, `contracts.ContractExtractions` (enqueue) |
| `/contracts/{id}` (GET) | `contracts.py` → `contract_service.py` | `contracts.Contracts`, `contracts.ContractParties`, `contracts.ContractNotes` |
| `/contracts/{id}` (PATCH) | `contracts.py` → `contract_service.py` | `contracts.Contracts`, `contracts.ContractAuditLog` |
| `/contracts/{id}` (DELETE) | `contracts.py` → `contract_service.py` | `contracts.Contracts`, `contracts.ContractAuditLog` |
| `/contracts/{id}/restore` | `contracts.py` → `contract_service.py` | `contracts.Contracts`, `contracts.ContractAuditLog` |
| `/contracts/{id}/view-url`, `/contracts/{id}/download` | `contracts.py` → `contract_service.py` | Azure Blob Storage (SAS URL generation) |
| `/contracts/{id}/parties*` | `contracts.py` → `contract_service.py` | `contracts.ContractParties`, `contracts.ContractAuditLog` |
| `/contracts/{id}/notes*` | `contracts.py` → `contract_service.py` | `contracts.ContractNotes` |
| `/contracts/{id}/re-extract` | `contracts.py` → `contract_service.py` | `contracts.ContractExtractions`, L5c Queue (ASB) |
| `/contracts/{id}/extractions` | `contracts.py` → `contract_service.py` | `contracts.ContractExtractions` |
| `/contracts/{id}/audit-log` | `contracts.py` → `contract_service.py` | `contracts.ContractAuditLog` |

### Invoice Router (L4a invoices domain)

| L4 endpoint group | Service/handler | Primary tables touched |
|---|---|---|
| `/invoices/health` (GET) | `invoices.py` → `invoice_service.py` | `invoices.Tickets`, `invoices.Attachments`, `invoices.RoutingDecisions` |
| `/invoices/queue` (GET) | `invoices.py` → `invoice_service.py` | `invoices.RoutingDecisions`, `invoices.Analyses`, `invoices.Attachments`, `invoices.Tickets` |
| `/invoices/queue/{id}` (PATCH) | `invoices.py` → `invoice_service.py` | `invoices.RoutingDecisions`, `invoices.ManualReviewActions` |
| `/invoices/history` (GET) | `invoices.py` → `invoice_service.py` | `invoices.Tickets`, `invoices.Attachments`, `invoices.ThreadMessages` |
| `/invoices/config/entities*` | `invoices.py` → `config_service.py` | `invoices.EntityRoutingConfig` |
| `/invoices/config/patterns*` | `invoices.py` → `config_service.py` | `invoices.SupplierPatternConfig` |
| `/invoices/reminders` (GET) | `invoices.py` → `invoice_service.py` | `invoices.Reminders`, `invoices.Tickets`, `invoices.Attachments` |
| `/invoices/reminders/{id}` (GET) | `invoices.py` → `invoice_service.py` | `invoices.Reminders`, `invoices.ReminderLineItems` |
| `/invoices/reminders` (POST) | `invoices.py` → `invoice_service.py` | `invoices.Reminders` |
| `/invoices/reminders/{id}` (PATCH/DELETE) | `invoices.py` → `invoice_service.py` | `invoices.Reminders` |
| `/invoices/reminders/{id}/line-items*` | `invoices.py` → `invoice_service.py` | `invoices.ReminderLineItems` |
| `/invoices/reminders/reconcile-spendcloud` (POST) | `invoices.py` → `l4b_client.py` | `invoices.Reminders` (read), `spendcloud.Invoices` (via L4b) |
| `/invoices/spendcloud/invoices` (GET) | `invoices.py` → `l4b_client.py` | `spendcloud.Invoices`, `spendcloud.Administrations`, `spendcloud.Relations`, `spendcloud.InvoiceStatuses` (via L4b) |
| `/invoices/spendcloud/administrations` (GET) | `invoices.py` → `l4b_client.py` | `spendcloud.Administrations` (via L4b). Also used by Admin Venue Management for SpendCloud source system mapping dropdown. |
| `/invoices/spendcloud/relations` (GET) | `invoices.py` → `l4b_client.py` | `spendcloud.Relations` (via L4b) |
| `/invoices/spendcloud/summary` (GET) | `invoices.py` → `l4b_client.py` | `spendcloud.Invoices` (via L4b) |

## LucaNet Financial Reporting

Full API reference: `docs/architecture/data-scope-schema/finance-api-reference.md`

Permission: `finance.lucanet.read`
Venue scoping: `um.VenueMappings WHERE SourceSystem = 'lucanet'`

### Finance Reporting API (L2 → L3 → L4a → L5a aggregates)

These are the primary endpoints for financial reporting. They query pre-aggregated `lucanet.*` tables in L5a, not the LucaNet source directly.

| Endpoint | Description | Source table |
|---|---|---|
| `GET /api/finance/overview` | KPI card values | `lucanet.AggKpiMonthly` |
| `GET /api/finance/overview/trend` | Monthly KPI trend | `lucanet.AggKpiMonthly` |
| `GET /api/finance/pnl` | P&L line items | `lucanet.AggPnlMonthly` |
| `GET /api/finance/pnl/comparison` | Actual vs Budget P&L | `lucanet.AggBudgetVarianceMonthly` |
| `GET /api/finance/pnl/trend` | Monthly P&L trend | `lucanet.AggPnlMonthly` |
| `GET /api/finance/balance-sheet` | Balance sheet items | `lucanet.AggBalanceSheetMonthly` |
| `GET /api/finance/balance-sheet/comparison` | Period-over-period BS | `lucanet.AggBalanceSheetMonthly` |
| `GET /api/finance/budget-variance` | Budget variance detail | `lucanet.AggBudgetVarianceMonthly` |
| `GET /api/finance/budget-variance/trend` | Budget variance trend | `lucanet.AggBudgetVarianceMonthly` |
| `GET /api/finance/cash-flow` | Cash flow statement | `lucanet.AggCashFlowMonthly` |
| `GET /api/finance/cash-flow/trend` | Cash flow trend | `lucanet.AggCashFlowMonthly` |
| `GET /api/finance/cost-control` | Cost breakdown | `lucanet.AggCostControlMonthly` |
| `GET /api/finance/revenue-control` | Revenue breakdown | `lucanet.AggRevenueControlMonthly` |
| `GET /api/finance/kpis` | All KPIs by month/org | `lucanet.AggKpiMonthly` |
| `GET /api/finance/kpis/trend` | KPI trend | `lucanet.AggKpiMonthly` |
| `GET /api/finance/kpis/org-comparison` | KPIs per entity | `lucanet.AggKpiMonthly` |
| `GET /api/finance/drill/accounts` | Account drill-down | `lucanet.AggAccountDrillMonthly` |
| `GET /api/finance/drill/accounts/{id}` | Single account detail | `lucanet.Facts` |
| `GET /api/finance/org-summary` | Entity financial summary | `lucanet.AggOrgSummaryMonthly` |
| `GET /api/finance/org-comparison` | Multi-entity comparison | `lucanet.AggOrgSummaryMonthly` |
| `GET /api/finance/ytd` | Year-to-date values | `lucanet.AggYtdMonthly` |
| `GET /api/finance/sync-status` | Pipeline sync health | `lucanet.SyncLog` |

### LucaNet Dimension Endpoints (L2 → L3 → L4b → L6 → LucaNet DB)

Used for dropdown population. These query the source LucaNet DB directly via L6.

- `GET /api/lucanet/organisations` → `L4b` → `L6` → `dbo.OrganisationStructure`
- `GET /api/lucanet/accounts` → `L4b` → `L6` → `dbo.AccountStructure`
- `GET /api/lucanet/periods` → `L4b` → `L6` → `dbo.Period`
- `GET /api/lucanet/data-levels` → `L4b` → `L6` → `dbo.DataLevel`
- `GET /api/lucanet/adjustment-levels` → `L4b` → `L6` → `dbo.AdjustmentLevel`
- `GET /api/lucanet/workspaces` → `L4b` → `L6` → `dbo.Workspace`
- `GET /api/lucanet/transaction-types` → `L4b` → `L6` → `dbo.TransactionType`
- `GET /api/lucanet/partners` → `L4b` → `L6` → `dbo.Partner`
- `GET /api/lucanet/exchange-rates` → `L4b` → `L6` → `dbo.ExchangeRate`
- `GET /api/lucanet/last-export` → `L4b` → `L6` → `dbo.MetaInfo`

### LucaNet Extraction Endpoints (L5d workers → L4b → L6 → LucaNet DB)

Internal only. Used by the sync pipeline, not exposed to frontend.

- `GET /lucanet/extract/export-info` — pre-flight check
- `GET /lucanet/extract/facts?period_id=...` — full-period fact extraction
- `GET /lucanet/extract/facts-count` — reconciliation totals
- `GET /lucanet/extract/{accounts,organisations,periods,...}` — dimension dumps
- `GET /lucanet/extract/schema-info` — schema drift detection

### Data Pipeline (L5d workers, event-driven)

| Job | Trigger | Duration | Action |
|---|---|---|---|
| `lucanet.sync.dimensions` | CRON 06:00 UTC daily | 30s–2min | TRUNCATE+INSERT dims, rebuild hierarchy |
| `lucanet.sync.facts` | dimensions success | 5–15min | DELETE+INSERT per period (9.4M rows) |
| `lucanet.build.aggregates` | facts success | 1–5min | Shadow table + `sp_rename` atomic swap |
| `lucanet.reconcile` | aggregates success | 30s | Row count + value sum validation |
