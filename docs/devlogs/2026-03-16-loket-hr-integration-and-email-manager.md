# Loket HR Integration & Email Manager

**Date:** 2026-03-16  
**Status:** Implementation complete, pending deployment

## Summary

Full implementation of **Loket.nl HR/payroll integration** across all layers (L2–L5d), covering employee lifecycle management (onboarding, contract extensions, changes, termination), and a **platform-wide email/mailing manager** with rule-based sending via Microsoft Graph API. This is the largest feature addition to date, adding 3 new database schemas, 2 new external API integrations, 7 new L5d worker jobs, and 15+ new frontend pages.

## Architecture

### Loket HR Integration

```
Loket.nl REST API (OAuth2 via OAuthTokenManager)
    ↓  (L4b: /loket/* proxy endpoints)
L4a App Services (HR domain: request, onboarding, contract lifecycle, mapper)
    ↓  (App DB)
Azure SQL - hr.*, integrations.* (L5a)
    ↑  (L5d workers)
L5d Workers (loket.poll.signatures, loket.sync.employers, loket.sync.employees)
    ↑  (L3 Gateway)
L2 Frontend (Ops/HR employee management, public onboarding form, HR dashboards)
```

### Email & Mailing Manager

```
L4a MailingService (event/scheduled triggers, context enrichment, recipient resolution, template rendering)
    ↓  (Azure Service Bus: email-send queue)
L5d EmailSendConsumer (thin consumer thread)
    ↓  (L4b: /email/send)
Microsoft Graph API (Mail.Send, client credentials)
```

## Changes

### SQL

- **`docs/setup/create-integrations-schema.sql`** — `integrations` schema, `integrations.OAuthProviders` table (provider coordination metadata, distributed lock, status tracking)
- **`docs/setup/create-hr-schema.sql`** — `hr` schema with 8 tables: `LoketEmployers`, `EmployeeTypes`, `SalaryMappings`, `ContractTemplates`, `EmployeeTypeFunctionMappings`, `EmployeeRequests`, `OnboardingRequests`, `ContractActions`
- **`docs/setup/create-email-schema.sql`** — `email` schema with 4 tables: `Templates`, `TemplateVersions`, `MailingRules`, `SendLog`
- **`docs/setup/create-hr-permissions.sql`** — 11 permissions: `hr-employee-management.read/write`, `hr-config.read/write`, `hr-overview.read`, `admin.email.read/write`, `admin.mailing.read/write`, `admin.integrations.read/write`
- **`docs/setup/create-hr-job-definitions.sql`** — Job definitions and schedules for `loket.poll.signatures` (every 15 min), `loket.sync.employers` (daily 06:00), `loket.sync.employees` (daily 06:30)
- **`docs/setup/create-email-job-definitions.sql`** — Job definition and schedule for `email.evaluate-scheduled-rules` (every 5 min)
- **`docs/setup/create-hr-sync-schema.sql`** — Staging + final tables for Loket sync: `hr.LoketEmployersSync`, `hr.LoketEmployeesSync`

### L4b Data Access

- **Generic OAuth Token Manager** (`app/services/oauth_token_manager/`):
  - `manager.py` — `OAuthTokenManager` (in-memory cache, DB distributed lock, pluggable store)
  - `store.py` — `TokenStore` ABC
  - `keyvault_store.py` — Azure Key Vault backend (production)
  - `dev_store.py` — Local JSON file backend (development)
  - `models.py` — `OAuthTokens`, `ProviderConfig`, `CachedToken` dataclasses
- **Loket client** (`app/clients/loket.py`) — Concept employee CRUD, documents, signatures, convert-to-employee, metadata, employees
- **Graph email client** (`app/clients/graph_email.py`) — Client credentials auth, `Mail.Send`, retry with backoff, rate limit handling
- **Routers**: `app/api/loket.py` (Loket proxy), `app/api/email.py` (email send)
- **Config**: `AZURE_KEY_VAULT_URL`, `OAUTH_TOKEN_FILE`, `LOKET_API_BASE_URL`, `LOKET_TOKEN_URL`, `LOKET_REDIRECT_URI`, `LOKET_ENVIRONMENT`, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_SENDER_MAILBOX`

### L4a App Services

- **SQLAlchemy models**: `app/models/database/integrations.py`, `hr.py`, `email.py` — all exported from `__init__.py`
- **Pydantic schemas**: `app/models/schemas/integrations.py`, `hr.py`, `email.py` — all exported from `__init__.py`
- **HR services** (`app/services/hr/`):
  - `employee_request_service.py` — CRUD, approval flow, preboarding initiation, extension/change/ending logic
  - `onboarding_service.py` — Token validation, form submission, Loket push
  - `loket_mapper_service.py` — Field mapping rules, salary calculation, function resolution, employment type logic
  - `contract_lifecycle_service.py` — Generate, send, check signature, convert to employee
  - `dashboard_service.py` — Headcount, contract expiry, onboarding pipeline, salary overview
- **Email services** (`app/services/email/`):
  - `mailing_service.py` — Event-triggered and scheduled rule evaluation, direct send
  - `context_enrichment.py` — Venue, user, request enrichment
  - `recipient_resolver.py` — Static, role, variable, venue_role, all_users resolution
  - `template_renderer.py` — `{{variable}}` replacement with XSS prevention
- **Routers**: `hr.py`, `onboarding.py` (public), `email_templates.py`, `mailing_rules.py`, `mailing.py`, `send_log.py`, `hr_dashboard.py`, `admin/integrations.py`

### L5d Workers

- **Email consumer** (`worker/consumer/email_consumer.py`) — Separate thread consuming from `email-send` queue, calls L4b to send, updates SendLog
- **HR jobs** (`worker/jobs/hr/`):
  - `signature_poll.py` — `loket.poll.signatures` (every 15 min, checks pending signatures, auto-converts when fully signed)
  - `base.py` — `LoketSyncJobBase` (staging + MERGE pattern)
  - `employers_sync.py` — `loket.sync.employers`
  - `employees_sync.py` — `loket.sync.employees`
- **Email jobs** (`worker/jobs/email/`):
  - `schedule_eval.py` — `email.evaluate-scheduled-rules` (calls L4a to evaluate due scheduled mailing rules)
- **Registration**: `register_hr_jobs()` and `register_email_jobs()` called from `main.py`
- **Multi-queue**: `main.py` starts email consumer on separate daemon thread

### L3 Gateway

- **New route files**: `hr.routes.ts`, `onboarding.routes.ts` (public, no sessionAuth), `email.routes.ts`
- **Updated**: `admin.routes.ts` (integration endpoints), `index.ts` (route registration), `base-client.ts` (S2S whitelist: `/hr`, `/onboarding`, `/email-templates`, `/mailing-rules`, `/mailing`, `/integrations`, `/loket`, `/email`), `l4a-client.ts` (new methods)

### L2 Frontend

- **Public**: `/onboarding` — 3-section Dutch onboarding form (personal, address, identity/payment), BSN 11-proef validation, file uploads
- **Ops**: `/departments/ops/employee-management` — Employee request list, create, approve/reject
- **HR**: `/departments/hr/employee-management` — Cross-venue overview, salary tables, contract templates
- **HR**: `/departments/hr/dashboard` — Headcount, contract expiry, onboarding pipeline, salary overview
- **Admin**: `/admin/integrations` — OAuth provider status, connect/disconnect/refresh
- **Admin**: `/admin/email-templates` — Template list, editor (subject, body HTML, variables, preview, test send, version history)
- **Admin**: `/admin/mailing-rules` — Rule list, editor (trigger type, event/schedule config, recipient config, template selection)
- **Admin**: `/admin/venue-management` — Extended with Loket employer mapping tab
- **Sidebar**: Ops Employee Management, HR Employee Management, HR Dashboard, Integrations, Email Templates, Mailing Rules
- **API client**: HR, onboarding (public, no auth), integrations, email templates, mailing rules, send log, dashboard methods
- **Utilities**: `src/lib/utils/bsn-validation.ts` (11-proef)

## Permissions

| Permission | Description | Used by |
|---|---|---|
| `hr-employee-management.read` | View employee requests for assigned venues | Ops, HR |
| `hr-employee-management.write` | Create/approve/reject employee requests | Ops |
| `hr-config.read` | View salary tables, contract templates | HR |
| `hr-config.write` | Edit salary tables, templates, generate/send contracts | HR |
| `hr-overview.read` | View all requests cross-venue, HR dashboards | HR |
| `admin.email.read` | View email templates and send log | Admin |
| `admin.email.write` | Create/edit templates, send test emails | Admin |
| `admin.mailing.read` | View mailing rules | Admin |
| `admin.mailing.write` | Create/edit/delete mailing rules | Admin |
| `admin.integrations.read` | View OAuth provider status | Admin |
| `admin.integrations.write` | Connect/disconnect/refresh OAuth providers | Admin |

## Worker Jobs

| Job type | Schedule | Queue | Description |
|---|---|---|---|
| `loket.poll.signatures` | Every 15 min | `jobs-default` | Poll Loket for signature status, auto-convert when signed |
| `loket.sync.employers` | Daily 06:00 | `jobs-default` | Sync employer data from Loket |
| `loket.sync.employees` | Daily 06:30 | `jobs-default` | Sync employee data from Loket per employer |
| `email.evaluate-scheduled-rules` | Every 5 min | `jobs-default` | Evaluate due scheduled mailing rules |

## Key Design Decisions

- **Generic OAuth Token Manager**: Provider-agnostic, supports Key Vault (prod) and local file (dev). Distributed lock via DB prevents double-refresh across replicas. Zoho or other providers can be added later with zero code changes.
- **Dedicated email Service Bus queue**: Separate `email-send` queue decouples email sending from job processing. Multi-queue consumption via separate daemon thread in L5d worker.
- **Rule-based mailing**: Event-triggered and scheduled rules stored in DB, configurable via Admin UI. Pre-rendered emails enqueued to Service Bus. Same pattern as the previous MVP but with proper separation of concerns.
- **Public onboarding form**: Token-based authentication, no session required. L3 `onboarding.routes.ts` has no `sessionAuth` middleware.
- **Loket concept employee flow**: Reused for onboarding, extensions, changes (when contract-requiring). Same create → generate contract → sign → convert pattern for all.

## Deployment Checklist

- [ ] Run `create-integrations-schema.sql` on App DB
- [ ] Run `create-hr-schema.sql` on App DB
- [ ] Run `create-email-schema.sql` on App DB
- [ ] Run `create-hr-sync-schema.sql` on App DB
- [ ] Run `create-hr-permissions.sql` on App DB
- [ ] Run `create-hr-job-definitions.sql` on App DB
- [ ] Run `create-email-job-definitions.sql` on App DB
- [ ] Create `email-send` Service Bus queue in Azure (lock 30s, max delivery 5, TTL 24h)
- [ ] Set Loket env vars in L4b (`LOKET_API_BASE_URL`, `AZURE_KEY_VAULT_URL`, `LOKET_TOKEN_URL`, etc.)
- [ ] Set Graph email env vars in L4b (`GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`)
- [ ] Add `Mail.Send` application permission to Entra app registration + admin consent
- [ ] Ensure `no-reply@24indoor.com` exists as shared mailbox in M365
- [ ] Store Loket OAuth credentials in Key Vault (`oauth-loket-client-id`, `oauth-loket-client-secret`)
- [ ] Rebuild and deploy all layers (L2, L3, L4a, L4b, L5d)
- [ ] Connect Loket via Admin > Integrations
- [ ] Seed Loket employer mappings in Admin > Venue Management
- [ ] Assign HR/email permissions to appropriate roles
