# Permission Mappings

This document tracks all permission checks in the codebase, mapping permissions to routes, features, and UI components.

**Last Updated:** 2026-03-17

## Permission Format

All permissions follow the convention: `{resource}.{action}`

- **Resource**: The module/area (e.g., `roles`, `users`, `dashboards`)
- **Action**: The operation (e.g., `read`, `create`, `update`, `delete`, `manage_permissions`)

## Backend API Routes (L3 Gateway)

### Role Management

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/roles` | GET | `roles.read` | `L3_gateway/src/routes/admin.routes.ts:21` | List all roles |
| `/api/admin/roles/:id` | GET | `roles.read` | `L3_gateway/src/routes/admin.routes.ts:37` | Get single role by ID |
| `/api/admin/roles` | POST | `roles.create` | `L3_gateway/src/routes/admin.routes.ts:51` | Create new role |
| `/api/admin/roles/:id` | PUT | `roles.update` | `L3_gateway/src/routes/admin.routes.ts:60` | Update existing role |
| `/api/admin/roles/:id` | DELETE | `roles.delete` | `L3_gateway/src/routes/admin.routes.ts:74` | Delete role (soft delete) |
| `/api/admin/roles/:id/permissions` | POST | `roles.manage_permissions` | `L3_gateway/src/routes/admin.routes.ts:88` | Assign permissions to role |

### User Management

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/users` | GET | `users.read` | `L3_gateway/src/routes/admin.routes.ts:110` | List all users |
| `/api/admin/users/:id` | GET | `users.read` | `L3_gateway/src/routes/admin.routes.ts:126` | Get single user by ID |
| `/api/admin/users/:id` | PUT | `users.update` | `L3_gateway/src/routes/admin.routes.ts:135` | Update user details |
| `/api/admin/users/:id/roles` | POST | `users.manage_roles` | `L3_gateway/src/routes/admin.routes.ts:144` | Assign role to user |
| `/api/admin/users/:id/roles/:roleId` | DELETE | `users.manage_roles` | `L3_gateway/src/routes/admin.routes.ts:158` | Remove role from user |

### Permission Management

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/permissions` | GET | `permissions.read` | `L3_gateway/src/routes/admin.routes.ts:175` | List all permissions |

### Department Management

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/departments` | GET | `permissions.read` | `L3_gateway/src/routes/admin.routes.ts:194` | List all departments |

### Role Assignment Rules

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/role-assignment-rules` | GET | `roles.read` | `L3_gateway/src/routes/admin.routes.ts:206` | List role assignment rules |
| `/api/admin/role-assignment-rules/:id` | GET | `roles.read` | `L3_gateway/src/routes/admin.routes.ts:221` | Get single rule by ID |
| `/api/admin/role-assignment-rules` | POST | `roles.create` | `L3_gateway/src/routes/admin.routes.ts:235` | Create new rule |
| `/api/admin/role-assignment-rules/:id` | PUT | `roles.update` | `L3_gateway/src/routes/admin.routes.ts:244` | Update existing rule |
| `/api/admin/role-assignment-rules/:id` | DELETE | `roles.delete` | `L3_gateway/src/routes/admin.routes.ts:258` | Delete rule |

### Dashboard Management

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/dashboards` | GET | `dashboards.read` | `L3_gateway/src/routes/api.routes.ts:64` | List user's dashboards |
| `/api/dashboards` | POST | `dashboards.create` | `L3_gateway/src/routes/api.routes.ts:84` | Create new dashboard |
| `/api/dashboards/:id` | PUT | `dashboards.update` | `L3_gateway/src/routes/api.routes.ts:93` | Update dashboard |
| `/api/dashboards/:id` | DELETE | `dashboards.delete` | `L3_gateway/src/routes/api.routes.ts:102` | Delete dashboard |

### Facilities Matrix (Facilities department)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/facilities/matrix/rules` | GET | `facilities-matrix.read` | `L3_gateway/src/routes/facilities.routes.ts` | List matrix rules |
| `/api/facilities/matrix/rules` | POST | `facilities-matrix.write` | `L3_gateway/src/routes/facilities.routes.ts` | Create matrix rule |
| `/api/facilities/matrix/rules/:matrixRuleId` | PATCH | `facilities-matrix.write` | `L3_gateway/src/routes/facilities.routes.ts` | Update matrix rule |
| `/api/facilities/matrix/rules/:matrixRuleId` | DELETE | `facilities-matrix.write` | `L3_gateway/src/routes/facilities.routes.ts` | Soft-delete matrix rule |
| `/api/facilities/matrix/venue-responder-assignments` | GET | `facilities-matrix.read` | `L3_gateway/src/routes/facilities.routes.ts` | List venue responder assignments |
| `/api/facilities/matrix/venue-responder-assignments` | POST | `facilities-matrix.write` | `L3_gateway/src/routes/facilities.routes.ts` | Upsert venue responder assignment |
| `/api/facilities/matrix/venue-responder-assignments/:assignmentId` | DELETE | `facilities-matrix.write` | `L3_gateway/src/routes/facilities.routes.ts` | Delete venue responder assignment |

### Facilities Ticketing (Facilities department)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/facilities/ticketing/venues` | GET | any of `facilities-tickets.create/read/review` | `L3_gateway/src/routes/facilities.routes.ts` | Load scoped venues |
| `/api/facilities/ticketing/matrix-options` | GET | any of `facilities-tickets.create/read/review` | `L3_gateway/src/routes/facilities.routes.ts` | Load matrix options |
| `/api/facilities/tickets` | GET | any of `facilities-tickets.read/review` | `L3_gateway/src/routes/facilities.routes.ts` | List facilities tickets |
| `/api/facilities/analytics/overview` | GET | any of `facilities-insights.read/facilities-tickets.read/facilities-tickets.review` | `L3_gateway/src/routes/facilities.routes.ts` | Facilities overview analytics (scoped) |
| `/api/facilities/analytics/sla-performance` | GET | any of `facilities-insights.read/facilities-tickets.read/facilities-tickets.review` | `L3_gateway/src/routes/facilities.routes.ts` | Facilities SLA & performance analytics (scoped) |
| `/api/facilities/tickets` | POST | `facilities-tickets.create` | `L3_gateway/src/routes/facilities.routes.ts` | Create ticket |
| `/api/facilities/tickets/:ticketId` | PATCH | `facilities-tickets.review` | `L3_gateway/src/routes/facilities.routes.ts` | Update status/assignee/urgency |
| `/api/facilities/venue-roles` | GET | any of `facilities-tickets.read/review` | `L3_gateway/src/routes/facilities.routes.ts` | Get current-user venue manager roles |
| `/api/facilities/tickets/:ticketId/approve` | POST | `facilities-tickets.review` | `L3_gateway/src/routes/facilities.routes.ts` | VM/RM approval step |
| `/api/facilities/tickets/:ticketId/reject` | POST | `facilities-tickets.review` | `L3_gateway/src/routes/facilities.routes.ts` | Reject and reopen |

### Ops Facilities Ticketing (Ops department)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/ops/facilities-ticketing/venues` | GET | any of `ops-facilities-ticketing.create/read/review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Load scoped venues (Ops) |
| `/api/ops/facilities-ticketing/matrix-options` | GET | any of `ops-facilities-ticketing.create/read/review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Load matrix options (Ops) |
| `/api/ops/facilities-ticketing/tickets` | GET | any of `ops-facilities-ticketing.read/review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | List tickets (Ops) |
| `/api/ops/facilities-ticketing/analytics/overview` | GET | any of `ops-facilities-insights.read/ops-facilities-ticketing.read/ops-facilities-ticketing.review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Facilities overview analytics (Ops, scoped) |
| `/api/ops/facilities-ticketing/analytics/sla-performance` | GET | any of `ops-facilities-insights.read/ops-facilities-ticketing.read/ops-facilities-ticketing.review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Facilities SLA & performance analytics (Ops, scoped) |
| `/api/ops/facilities-ticketing/tickets` | POST | `ops-facilities-ticketing.create` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Create ticket (Ops) |
| `/api/ops/facilities-ticketing/tickets/:ticketId` | PATCH | `ops-facilities-ticketing.review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Update ticket (Ops) |
| `/api/ops/facilities-ticketing/venue-roles` | GET | any of `ops-facilities-ticketing.read/review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Get venue manager roles (Ops) |
| `/api/ops/facilities-ticketing/tickets/:ticketId/approve` | POST | `ops-facilities-ticketing.review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Approve in Ops flow |
| `/api/ops/facilities-ticketing/tickets/:ticketId/reject` | POST | `ops-facilities-ticketing.review` | `L3_gateway/src/routes/ops-facilities-ticketing.routes.ts` | Reject in Ops flow |

### Bureau de Wit (BDW) Inspection Audits

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/bdw/audit-reports` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | List audit reports (paginated) |
| `/api/bdw/latest-audit-per-venue` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | Latest audit per venue with color counts |
| `/api/bdw/section-scores` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | Section scores with green/yellow/red distribution |
| `/api/bdw/problem-questions` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | Problem questions (paginated, filterable) |
| `/api/bdw/venue-category-matrix` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | Venue x category heatmap (sparse matrix) |
| `/api/bdw/score-trend` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | Average score % over time per venue |
| `/api/bdw/color-distribution` | GET | any of `bdw.read`/`bdw.franchise.read` | `L3_gateway/src/routes/bdw.routes.ts` | Green/yellow/red distribution over time |

**Note:** BDW route guards use requireAnyPermission(['bdw.read', 'bdw.franchise.read']). Users with only bdw.read see non-franchise venues; users with only bdw.franchise.read see franchise venues only; users with both see all.

### Invoice Router (Finance department)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/invoices/health` | GET | `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | Get pipeline health metrics |
| `/api/invoices/queue` | GET | `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | List items in review queue |
| `/api/invoices/queue/:decisionId` | PATCH | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Resolve a queue item (approve, reroute, skip, retry) |
| `/api/invoices/history` | GET | `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | List processed ticket history |
| `/api/invoices/config/entities` | GET | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | List entity routing configs |
| `/api/invoices/config/entities` | POST | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | Create entity routing config |
| `/api/invoices/config/entities/:entityConfigId` | PATCH | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | Update entity routing config |
| `/api/invoices/config/entities/:entityConfigId` | DELETE | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | Delete entity routing config |
| `/api/invoices/config/patterns` | GET | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | List supplier pattern configs |
| `/api/invoices/config/patterns` | POST | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | Create supplier pattern config |
| `/api/invoices/config/patterns/:patternId` | PATCH | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | Update supplier pattern config |
| `/api/invoices/config/patterns/:patternId` | DELETE | `invoices.config` | `L3_gateway/src/routes/invoices.routes.ts` | Delete supplier pattern config |
| `/api/invoices/reminders` | GET | `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | List reminders with summary stats |
| `/api/invoices/reminders/:reminderId` | GET | `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | Get reminder detail with line items |
| `/api/invoices/reminders` | POST | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Create reminder |
| `/api/invoices/reminders/:reminderId` | PATCH | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Update reminder |
| `/api/invoices/reminders/:reminderId` | DELETE | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Soft-delete reminder |
| `/api/invoices/reminders/:reminderId/line-items` | POST | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Add line item to reminder |
| `/api/invoices/reminders/:reminderId/line-items/:lineItemId` | PATCH | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Update line item |
| `/api/invoices/reminders/:reminderId/line-items/:lineItemId` | DELETE | `invoices.write` | `L3_gateway/src/routes/invoices.routes.ts` | Delete line item |
| `/api/invoices/reminders/reconcile-spendcloud` | POST | `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | Reconcile reminders with SpendCloud invoice status |
| `/api/invoices/spendcloud/administrations` | GET | `spendcloud.read` **or** `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | List SpendCloud administrations (venue mapping, finance) |
| `/api/invoices/spendcloud/relations` | GET | `spendcloud.read` **or** `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | List/search SpendCloud relations (creditors) |
| `/api/invoices/spendcloud/invoices` | GET | `spendcloud.read` **or** `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | List SpendCloud invoices (filtered) |
| `/api/invoices/spendcloud/summary` | GET | `spendcloud.read` **or** `invoices.read` | `L3_gateway/src/routes/invoices.routes.ts` | SpendCloud summary stats |

**Note:** SpendCloud data endpoints use `requireAnyPermission(['spendcloud.read', 'invoices.read'])`, so roles with only `invoices.read` keep access. Use dedicated `spendcloud.read` (see `docs/setup/create-spendcloud-permissions.sql`) to align with `workforce.read` / `bdw.read` and allow roles that need only bookkeeping data.

### Data Pull (Reporting)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/data-pull/budget-prognosis/upload` | POST | `data-pull.manage` | `L3_gateway/src/routes/data-pull.routes.ts` | Upload budget prognosis Excel file |
| `/api/data-pull/budget-prognosis/status` | GET | `data-pull.read` | `L3_gateway/src/routes/data-pull.routes.ts` | Get last upload status and venue coverage |
| `/api/workforce/analytics/budget-prognosis` | GET | `workforce.read` | `L3_gateway/src/routes/workforce.routes.ts` | Read budget hours and personnel costs for dashboard |

### HR Employee Management

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/hr/requests` | GET | any of `hr-employee-management.read/write`, `hr-overview.read` | `L3_gateway/src/routes/hr.routes.ts` | List employee requests (venue-scoped for Ops, cross-venue for HR) |
| `/api/hr/requests` | POST | `hr-employee-management.write` | `L3_gateway/src/routes/hr.routes.ts` | Create new employee request (new/extension/change/ending) |
| `/api/hr/requests/:id` | GET | any of `hr-employee-management.read/write`, `hr-overview.read` | `L3_gateway/src/routes/hr.routes.ts` | Get request detail with onboarding/contract status |
| `/api/hr/requests/:id/approve` | POST | `hr-employee-management.write` | `L3_gateway/src/routes/hr.routes.ts` | Approve request (triggers Loket concept employee) |
| `/api/hr/requests/:id/reject` | POST | `hr-employee-management.write` | `L3_gateway/src/routes/hr.routes.ts` | Reject employee request |
| `/api/hr/requests/:id/generate-contract` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Generate contract in Loket (Qwoater) |
| `/api/hr/requests/:id/send-contract` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Send contract for signature |
| `/api/hr/requests/:id/signature-status` | GET | any of `hr-config.read/write` | `L3_gateway/src/routes/hr.routes.ts` | Check contract signature status |
| `/api/hr/requests/:id/convert` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Convert concept to real employee |
| `/api/hr/employee-types` | GET | `hr-config.read` | `L3_gateway/src/routes/hr.routes.ts` | List employee types |
| `/api/hr/employee-types` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Create/update employee type |
| `/api/hr/salary-mappings` | GET | `hr-config.read` | `L3_gateway/src/routes/hr.routes.ts` | List salary mappings |
| `/api/hr/salary-mappings` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Create/update salary mapping |
| `/api/hr/contract-templates` | GET | `hr-config.read` | `L3_gateway/src/routes/hr.routes.ts` | List contract templates |
| `/api/hr/contract-templates` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Create/update contract template |
| `/api/hr/dashboard/headcount` | GET | `hr-overview.read` | `L3_gateway/src/routes/hr.routes.ts` | HR headcount overview |
| `/api/hr/dashboard/contract-expiry` | GET | `hr-overview.read` | `L3_gateway/src/routes/hr.routes.ts` | Upcoming contract expirations |
| `/api/hr/dashboard/onboarding-pipeline` | GET | `hr-overview.read` | `L3_gateway/src/routes/hr.routes.ts` | Onboarding requests by status |
| `/api/hr/dashboard/salary-overview` | GET | `hr-overview.read` | `L3_gateway/src/routes/hr.routes.ts` | Salary mapping summary |
| `/api/hr/loket-employers` | GET | any of `hr-config.read`, `admin.venues.read` | `L3_gateway/src/routes/hr.routes.ts` | List Loket employer mappings |
| `/api/hr/loket-employers` | POST | `hr-config.write` | `L3_gateway/src/routes/hr.routes.ts` | Create/update Loket employer mapping |

### Employee Onboarding (Public)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/onboarding/validate` | GET | None (token-based) | `L3_gateway/src/routes/onboarding.routes.ts` | Validate onboarding token |
| `/onboarding/submit` | POST | None (token-based) | `L3_gateway/src/routes/onboarding.routes.ts` | Submit onboarding form with file uploads |
| `/onboarding/metadata/:type` | GET | None (token-based) | `L3_gateway/src/routes/onboarding.routes.ts` | Get Loket metadata (nationalities, etc.) |

**Note:** Onboarding routes have no `sessionAuth` middleware. Authentication is via a time-limited onboarding token generated when an employee request is approved.

### Email Templates & Mailing Rules (Admin)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/email-templates` | GET | `admin.email.read` | `L3_gateway/src/routes/email.routes.ts` | List email templates |
| `/api/admin/email-templates/:id` | GET | `admin.email.read` | `L3_gateway/src/routes/email.routes.ts` | Get template by slug or ID |
| `/api/admin/email-templates` | POST | `admin.email.write` | `L3_gateway/src/routes/email.routes.ts` | Create template |
| `/api/admin/email-templates/:id` | PUT | `admin.email.write` | `L3_gateway/src/routes/email.routes.ts` | Update template (auto-versions) |
| `/api/admin/email-templates/:id/versions` | GET | `admin.email.read` | `L3_gateway/src/routes/email.routes.ts` | List template version history |
| `/api/admin/email-templates/:id/preview` | POST | `admin.email.read` | `L3_gateway/src/routes/email.routes.ts` | Preview rendered template with sample data |
| `/api/admin/email-templates/:id/test-send` | POST | `admin.email.write` | `L3_gateway/src/routes/email.routes.ts` | Send test email to specified address |
| `/api/admin/mailing-rules` | GET | `admin.mailing.read` | `L3_gateway/src/routes/email.routes.ts` | List mailing rules |
| `/api/admin/mailing-rules/:id` | GET | `admin.mailing.read` | `L3_gateway/src/routes/email.routes.ts` | Get mailing rule detail |
| `/api/admin/mailing-rules` | POST | `admin.mailing.write` | `L3_gateway/src/routes/email.routes.ts` | Create mailing rule |
| `/api/admin/mailing-rules/:id` | PUT | `admin.mailing.write` | `L3_gateway/src/routes/email.routes.ts` | Update mailing rule |
| `/api/admin/mailing-rules/:id` | DELETE | `admin.mailing.write` | `L3_gateway/src/routes/email.routes.ts` | Delete mailing rule |
| `/api/admin/mailing-rules/:id/toggle` | POST | `admin.mailing.write` | `L3_gateway/src/routes/email.routes.ts` | Toggle rule active/inactive |
| `/api/admin/mailing-rules/:id/preview` | POST | `admin.mailing.read` | `L3_gateway/src/routes/email.routes.ts` | Preview rule with sample context |
| `/api/admin/mailing/send-log` | GET | any of `admin.mailing.read`, `admin.email.read` | `L3_gateway/src/routes/email.routes.ts` | List email send log |

### Admin Integrations (OAuth Providers)

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/admin/integrations` | GET | `admin.integrations.read` | `L3_gateway/src/routes/admin.routes.ts` | List OAuth providers and status |
| `/api/admin/integrations/:provider` | GET | `admin.integrations.read` | `L3_gateway/src/routes/admin.routes.ts` | Get provider detail |
| `/api/admin/integrations/:provider/connect` | POST | `admin.integrations.write` | `L3_gateway/src/routes/admin.routes.ts` | Initiate OAuth connection |
| `/api/admin/integrations/:provider/disconnect` | POST | `admin.integrations.write` | `L3_gateway/src/routes/admin.routes.ts` | Disconnect provider (revoke tokens) |
| `/api/admin/integrations/:provider/refresh` | POST | `admin.integrations.write` | `L3_gateway/src/routes/admin.routes.ts` | Force token refresh |

### Contract Register

| Route | Method | Permission Required | File Location | Description |
|-------|--------|-------------------|---------------|-------------|
| `/api/contracts` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | List contracts |
| `/api/contracts` | POST | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Upload contract PDF (multipart) |
| `/api/contracts/:id` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | Get contract detail with parties and notes |
| `/api/contracts/:id` | PATCH | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Update/correct contract fields |
| `/api/contracts/:id` | DELETE | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Soft delete contract |
| `/api/contracts/:id/restore` | POST | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Restore soft-deleted contract |
| `/api/contracts/:id/view-url` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | Get SAS URL for in-browser PDF viewing |
| `/api/contracts/:id/download` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | Get SAS URL for PDF download |
| `/api/contracts/:id/parties` | POST | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Add party to contract |
| `/api/contracts/:id/parties/:partyId` | PATCH | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Update party fields |
| `/api/contracts/:id/parties/:partyId` | DELETE | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Remove party from contract |
| `/api/contracts/:id/notes` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | List contract notes |
| `/api/contracts/:id/notes` | POST | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Add note to contract |
| `/api/contracts/:id/notes/:noteId` | PATCH | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Edit note (author only) |
| `/api/contracts/:id/notes/:noteId` | DELETE | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Delete note (author only) |
| `/api/contracts/:id/re-extract` | POST | `contracts.write` | `L3_gateway/src/routes/contracts.routes.ts` | Re-enqueue Document Intelligence extraction |
| `/api/contracts/:id/extractions` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | View extraction run history |
| `/api/contracts/:id/audit-log` | GET | `contracts.read` | `L3_gateway/src/routes/contracts.routes.ts` | View audit trail |

### Finance Reporting (LucaNet)

| Route | Method | Permission | File | Description |
|-------|--------|-----------|------|-------------|
| `/api/finance/overview` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | KPI card values |
| `/api/finance/overview/trend` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Monthly KPI trend |
| `/api/finance/pnl` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | P&L line items |
| `/api/finance/pnl/comparison` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Actual vs Budget P&L |
| `/api/finance/pnl/trend` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Monthly P&L trend |
| `/api/finance/balance-sheet` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Balance sheet |
| `/api/finance/balance-sheet/comparison` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Period comparison |
| `/api/finance/budget-variance` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Budget variance detail |
| `/api/finance/budget-variance/trend` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Budget variance trend |
| `/api/finance/cash-flow` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Cash flow statement |
| `/api/finance/cash-flow/trend` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Cash flow trend |
| `/api/finance/cost-control` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Cost breakdown |
| `/api/finance/revenue-control` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Revenue breakdown |
| `/api/finance/kpis` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | KPIs by month/org |
| `/api/finance/kpis/trend` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | KPI trend |
| `/api/finance/kpis/org-comparison` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | KPIs per entity |
| `/api/finance/drill/accounts` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Account drill-down |
| `/api/finance/drill/accounts/:id` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Single account detail |
| `/api/finance/org-summary` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Entity summary |
| `/api/finance/org-comparison` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Multi-entity comparison |
| `/api/finance/ytd` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Year-to-date values |
| `/api/finance/sync-status` | GET | `finance.lucanet.read` | `L3_gateway/src/routes/finance.routes.ts` | Pipeline sync health |

### Brand Management (Marketing)

| Route | Method | Permission | File | Description |
|-------|--------|-----------|------|-------------|
| `/api/admin/brands` | GET | `marketing.brands.read` | `L3_gateway/src/routes/brand.routes.ts` | List brands |
| `/api/admin/brands` | POST | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Create brand |
| `/api/admin/brands/:brandId` | GET | `marketing.brands.read` | `L3_gateway/src/routes/brand.routes.ts` | Get brand details |
| `/api/admin/brands/:brandId` | PUT | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Update brand |
| `/api/admin/brands/:brandId` | DELETE | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Delete brand |
| `/api/admin/brands/:brandId/packs` | GET | `marketing.brands.read` | `L3_gateway/src/routes/brand.routes.ts` | List brand packs |
| `/api/admin/brands/:brandId/packs/active` | GET | `marketing.brands.read` | `L3_gateway/src/routes/brand.routes.ts` | Get active brand pack |
| `/api/admin/brands/:brandId/packs` | POST | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Create brand pack |
| `/api/admin/brands/packs/:packId` | PUT | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Update brand pack |
| `/api/admin/brands/packs/:packId/publish` | POST | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Publish brand pack |
| `/api/admin/brands/:brandId/assets` | GET | `marketing.brands.read` | `L3_gateway/src/routes/brand.routes.ts` | List brand assets |
| `/api/admin/brands/:brandId/assets` | POST | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Upload brand asset |
| `/api/admin/brands/assets/:assetId` | DELETE | `marketing.brands.write` | `L3_gateway/src/routes/brand.routes.ts` | Delete brand asset |
| `/api/admin/brands/venue-addresses` | GET | `marketing.brands.read` | `L3_gateway/src/routes/brand.routes.ts` | Get venue addresses |

## Frontend UI Components (L2)

### Contract Register Page

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| Contract Register nav item | `contracts.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide Contract Register under Finance |
| View contracts list | `contracts.read` | `L2_frontend/src/app/departments/finance/contracts/page.tsx` | AG Grid contract table |
| Upload Contract button | `contracts.write` | `L2_frontend/src/app/departments/finance/contracts/page.tsx` | Show/hide upload dialog trigger |
| Contract detail drawer | `contracts.read` | `L2_frontend/src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` | View contract detail, parties, notes, audit log |
| Edit contract fields | `contracts.write` | `L2_frontend/src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` | Inline edit of dates, renewal type, cancellation terms |
| Manage parties | `contracts.write` | `L2_frontend/src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` | Add/edit/remove contract parties |
| Add/edit/delete notes | `contracts.write` | `L2_frontend/src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` | Threaded notes management |
| Re-extract button | `contracts.write` | `L2_frontend/src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` | Trigger Document Intelligence re-extraction |
| Delete contract | `contracts.write` | `L2_frontend/src/app/departments/finance/contracts/components/ContractDetailDrawer.tsx` | Soft delete with confirmation |

### Invoice Router Pages

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| Invoice Router nav item | `invoices.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide Invoice Router under Finance |
| View queue | `invoices.read` | `L2_frontend/src/app/departments/finance/invoice-router/page.tsx` | Health cards + queue table |
| Resolve queue item | `invoices.write` | `L2_frontend/src/app/departments/finance/invoice-router/page.tsx` | Resolve dialog (approve, reroute, skip, retry) |
| View history | `invoices.read` | `L2_frontend/src/app/departments/finance/invoice-router/history/page.tsx` | Processed ticket history table |
| Entity routing config | `invoices.config` | `L2_frontend/src/app/departments/finance/invoice-router/config/page.tsx` | CRUD entity routing rules |
| Supplier pattern config | `invoices.config` | `L2_frontend/src/app/departments/finance/invoice-router/config/page.tsx` | CRUD supplier pattern rules |
| View reminders | `invoices.read` | `L2_frontend/src/app/departments/finance/invoice-router/reminders/page.tsx` | AG Grid reminders table with drawer |

### Data Pull Page

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| View Data Pull page | `data-pull.read` | `L2_frontend/src/app/reporting/data-pull/page.tsx` | Show/hide Budget Prognosis tile |
| Upload button | `data-pull.manage` | `L2_frontend/src/app/reporting/data-pull/budget-prognosis/page.tsx` | Show/hide file upload form |

### Role Management Page

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| View roles list | `roles.read` | `L2_frontend/src/app/admin/role-management/page.tsx:50` | Display roles in gallery/list view |
| Create role button | `roles.create` | `L2_frontend/src/app/admin/role-management/page.tsx:51` | Show "Create Role" button |
| Edit role button | `roles.update` | `L2_frontend/src/app/admin/role-management/page.tsx:52` | Show edit button on role cards |
| Delete role button | `roles.delete` | `L2_frontend/src/app/admin/role-management/page.tsx:53` | Show delete button (only for non-system roles) |
| Permission assignment UI | `roles.manage_permissions` | `L2_frontend/src/app/admin/role-management/page.tsx:54` | Show permission selection interface in create/edit modal |

### User Management Page

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| View users list | `users.read` | `L2_frontend/src/app/admin/user-management/page.tsx:41` | Display users in gallery/list view |
| Edit user button | `users.update` | `L2_frontend/src/app/admin/user-management/page.tsx:42` | Show edit button on user cards |
| Role assignment UI | `users.manage_roles` | `L2_frontend/src/app/admin/user-management/page.tsx:43` | Show role assignment/removal interface in edit modal |

### Bureau de Wit Dashboard

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| BDW dashboard tile on dashboards page | any of `bdw.read`/`bdw.franchise.read` | `L2_frontend/src/app/reporting/dashboards/page.tsx` | Show BDW dashboard card under Ops |
| BDW dashboard tabs (Overview, Sections, Issues, Venues, Trends) | any of `bdw.read`/`bdw.franchise.read` | `L2_frontend/src/app/reporting/dashboards/bureau-de-wit/*` | All BDW dashboard tabs |
| BDW venue scope toggle (All/24indoor/Franchise) | `bdw.read` and/or `bdw.franchise.read` | `L2_frontend/src/app/reporting/dashboards/bureau-de-wit/bdw-layout.tsx` | Scope filter driven by which BDW permissions user has |

### HR Employee Management Pages

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| Ops Employee Management nav item | `hr-employee-management.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide under Ops |
| View employee requests (Ops) | `hr-employee-management.read` | `L2_frontend/src/app/departments/ops/employee-management/page.tsx` | Venue-scoped request list |
| Create employee request | `hr-employee-management.write` | `L2_frontend/src/app/departments/ops/employee-management/page.tsx` | New/extension/change/ending request dialog |
| Approve/reject request | `hr-employee-management.write` | `L2_frontend/src/app/departments/ops/employee-management/page.tsx` | Approval actions based on venue role |
| HR Employee Management nav item | `hr-overview.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide under HR |
| View all requests (HR) | `hr-overview.read` | `L2_frontend/src/app/departments/hr/employee-management/page.tsx` | Cross-venue request overview |
| Manage salary tables | `hr-config.write` | `L2_frontend/src/app/departments/hr/employee-management/page.tsx` | Employee types and salary mappings |
| Manage contract templates | `hr-config.write` | `L2_frontend/src/app/departments/hr/employee-management/page.tsx` | Loket contract template config |
| Generate/send contracts | `hr-config.write` | `L2_frontend/src/app/departments/hr/employee-management/page.tsx` | Loket contract lifecycle actions |
| HR Dashboard nav item | `hr-overview.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide under HR |
| View HR dashboard | `hr-overview.read` | `L2_frontend/src/app/departments/hr/dashboard/page.tsx` | Headcount, contract expiry, pipeline, salary |

### Onboarding Page (Public)

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| View/submit onboarding form | None (token-based) | `L2_frontend/src/app/onboarding/page.tsx` | Public form with token from URL |

### Admin Email & Mailing Pages

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| Email Templates nav item | `admin.email.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide under Admin |
| View email templates | `admin.email.read` | `L2_frontend/src/app/admin/email-templates/page.tsx` | Template list |
| Create/edit templates | `admin.email.write` | `L2_frontend/src/app/admin/email-templates/page.tsx` | Template editor (subject, HTML body, variables) |
| Preview/test send | `admin.email.write` | `L2_frontend/src/app/admin/email-templates/page.tsx` | Rendered preview and test email |
| Mailing Rules nav item | `admin.mailing.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide under Admin |
| View mailing rules | `admin.mailing.read` | `L2_frontend/src/app/admin/mailing-rules/page.tsx` | Rule list with status |
| Create/edit/delete rules | `admin.mailing.write` | `L2_frontend/src/app/admin/mailing-rules/page.tsx` | Rule editor (trigger, recipients, template) |
| Toggle rule active/inactive | `admin.mailing.write` | `L2_frontend/src/app/admin/mailing-rules/page.tsx` | Quick toggle |
| View send log | any of `admin.mailing.read`, `admin.email.read` | `L2_frontend/src/app/admin/mailing-rules/page.tsx` | Send log tab |

### Admin Integrations Page

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| Integrations nav item | `admin.integrations.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide under Admin |
| View OAuth providers | `admin.integrations.read` | `L2_frontend/src/app/admin/integrations/page.tsx` | Provider cards with status |
| Connect/disconnect/refresh | `admin.integrations.write` | `L2_frontend/src/app/admin/integrations/page.tsx` | OAuth lifecycle actions |

### Facilities and Ops Navigation/UI

| Feature | Permission Required | File Location | Description |
|---------|-------------------|---------------|-------------|
| Facilities → Matrix nav item | `facilities-matrix.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide matrix entry |
| Facilities → Tickets nav item | `facilities-tickets.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide facilities ticket console |
| Ops → Facilities Ticketing nav item | `ops-facilities-ticketing.read` | `L2_frontend/src/components/layout/Sidebar.tsx` | Show/hide ops ticketing entry |

## Permission Definitions

All permissions are stored in `um.Permissions` table. Current system permissions:

### Roles Resource
- `roles.read` - View roles
- `roles.create` - Create new roles
- `roles.update` - Update existing roles
- `roles.delete` - Delete roles
- `roles.manage_permissions` - Assign permissions to roles

### Users Resource
- `users.read` - View users
- `users.create` - Create new users (not yet implemented in UI)
- `users.update` - Update users
- `users.delete` - Delete users (not yet implemented in UI)
- `users.manage_roles` - Assign roles to users

### Permissions Resource
- `permissions.read` - View permissions

### Dashboards Resource
- `dashboards.read` - View dashboards
- `dashboards.create` - Create dashboards
- `dashboards.update` - Update dashboards
- `dashboards.delete` - Delete dashboards

### Facilities Matrix Resource
- `facilities-matrix.read` - View facilities matrix and assignment rows
- `facilities-matrix.write` - Create/update/delete matrix and assignment rows

### Facilities Tickets Resource
- `facilities-tickets.create` - Create facilities tickets
- `facilities-tickets.read` - View facilities tickets
- `facilities-tickets.review` - Review/update/approve/reject facilities tickets
- `facilities-tickets.update-status` - Defined in SQL for status/assignment/urgency operations (currently not used as a distinct L3 guard)
- `facilities-insights.read` - View facilities intelligence overview analytics

### Ops Facilities Ticketing Resource
- `ops-facilities-ticketing.create` - Create tickets from Ops ticketing flow
- `ops-facilities-ticketing.read` - View tickets in Ops ticketing flow
- `ops-facilities-ticketing.review` - Review/approve/reject in Ops ticketing flow
- `ops-facilities-insights.read` - View facilities intelligence overview analytics in Ops context

### Bureau de Wit (BDW) Resource
- `bdw.read` - View Bureau de Wit inspection audit data for dashboards
- `bdw.franchise.read` - View Bureau de Wit inspection data for franchise venues (grants BDW dashboard access)

### Contract Register Resource
- `contracts.read` - View contract register, contract details, notes, audit log, and download PDFs
- `contracts.write` - Upload, update, delete contracts, manage parties, add notes, trigger re-extraction

### Invoice Router Resource
- `invoices.read` - View invoice router health, queue, and ticket history
- `invoices.write` - Resolve queue items (approve, reroute, skip, retry)
- `invoices.config` - Manage entity routing and supplier pattern configuration

### SpendCloud Resource (bookkeeping data)
- `spendcloud.read` - Read access to SpendCloud data (administrations, relations, invoices, summary). Used for venue mapping and finance. L3 SpendCloud endpoints accept either `spendcloud.read` or `invoices.read` for backward compatibility. See `docs/setup/create-spendcloud-permissions.sql`.

### Data Pull Resource
- `data-pull.read` - View data pull uploads and status
- `data-pull.manage` - Upload and manage budget prognosis files

### HR Employee Management Resource
- `hr-employee-management.read` - View employee requests for assigned venues (Ops)
- `hr-employee-management.write` - Create, approve, and reject employee requests (Ops)

### HR Configuration Resource
- `hr-config.read` - View salary tables, contract templates, Loket employer mappings
- `hr-config.write` - Edit salary tables, contract templates, generate/send contracts

### HR Overview Resource
- `hr-overview.read` - View all employee requests cross-venue, HR dashboards

### Email Admin Resource
- `admin.email.read` - View email templates, version history, and send log
- `admin.email.write` - Create, edit, preview, and test-send email templates

**Difference from Mailing:** Email permissions control the **content** of emails — the HTML templates, subject lines, variables, and test sends. Use these for people who manage *what* the emails say and look like.

### Mailing Admin Resource
- `admin.mailing.read` - View mailing rules and send log
- `admin.mailing.write` - Create, edit, delete, and toggle mailing rules

**Difference from Email:** Mailing permissions control the **automation** — when and to whom emails are sent (event triggers, schedules, recipient rules). Use these for people who manage *when* and *to whom* emails go. You can grant template editing (admin.email) without rule editing (admin.mailing), or the reverse.

### Integrations Admin Resource
- `admin.integrations.read` - View OAuth provider status and configuration
- `admin.integrations.write` - Connect, disconnect, and refresh OAuth providers

### Why Facilities and Ops routes both exist
- The Facilities and Ops dashboard endpoints intentionally expose the same analytics via separate route namespaces to keep RBAC ownership boundaries explicit.
- Facilities routes use `facilities-*` permissions; Ops routes use `ops-facilities-*` permissions, so access can be granted/revoked independently.
- Both route sets enforce the same venue scope policy and can share L4 calculations, while still allowing future Ops-specific behavior without changing Facilities contracts.

## How to Add New Permissions

1. **Add permission to database:**
   ```sql
   INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
   VALUES ('reports.read', 'reports', 'read', 'View reports', 1);
   ```

2. **Add permission check to backend route:**
   ```typescript
   // L3_gateway/src/routes/api.routes.ts
   router.get('/api/reports', requirePermission('reports.read'), handler);
   ```

3. **Add permission check to frontend component:**
   ```typescript
   // L2_frontend/src/app/reports/page.tsx
   const canRead = hasPermission('reports.read');
   {canRead && <ReportsList />}
   ```

4. **Update this document** with the new permission mapping.

## Notes

- All permission checks are **case-sensitive** - the string must match exactly
- Permission keys follow the format: `{resource}.{action}`
- System permissions (`IsSystem = 1`) cannot be deleted but can be assigned/unassigned from roles
- Custom permissions can be created for application-specific features
- Permission checks happen at three levels:
  1. **Frontend (L2)**: UI hiding/showing based on permissions
  2. **Gateway (L3)**: Request authorization before forwarding to L4a
  3. **Data Filtering (L3)**: Scope-based filtering of responses (to be implemented)

