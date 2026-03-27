# Setup Scripts Index

A searchable index of all setup scripts organized by purpose and domain.

## Core System Scripts

| Script | Purpose | Dependencies | Location |
|--------|---------|--------------|----------|
| `initial-rbac-setup.sql` | Creates essential RBAC roles and permissions | None | `core/` |
| `create-jobs-schema.sql` | Creates job control infrastructure | None | `core/` |

## Domain Schema Scripts

| Domain | Schema Script | Purpose | Dependencies |
|--------|---------------|---------|--------------|
| HR | `create-hr-schema.sql` | Employee management tables | Core system |
| HR | `create-hr-sync-schema.sql` | HR synchronization tables | HR schema |
| Invoices | `create-invoices-schema.sql` | Invoice processing tables | Core system |
| Workforce | `create-workforce-schema.sql` | Workforce planning tables | Core system |
| Facilities | `create-facilities-*-schema.sql` | Facilities management tables | Core system |
| SpendCloud | `create-spendcloud-schema.sql` | SpendCloud integration tables | Core system |
| Exact | `create-exact-schema.sql` | Exact Online integration tables | Core system |
| LucaNet | `create-lucanet-schema.sql` | LucaNet reporting tables | Core system |
| Loket | `create-loket-schema.sql` | Loket integration tables | Core system |
| Email | `create-email-schema.sql` | Email template tables | Core system |
| Brands | `create-brands-schema.sql` | Brand management tables | Core system |
| Contracts | `create-contracts-schema.sql` | Contract management tables | Core system |
| Kanban | `create-kanban-schema.sql` | Kanban board tables | Core system |
| Venue Management | `create-venue-management-schema.sql` | Venue data tables | Core system |

## Permission Scripts

| Domain | Permission Script | Permissions Created | Assigned To |
|--------|-------------------|-------------------|-------------|
| HR | `create-hr-permissions.sql` | `hr.employees.*`, `hr.contracts.*` | HR, VALAR |
| Invoices | `create-invoices-permissions.sql` | `invoices.*` | Finance, VALAR |
| Workforce | `create-workforce-permissions.sql` | `workforce.planning.*` | Ops, VALAR |
| Facilities | `create-facilities-*-permissions.sql` | `facilities.*` | Ops, VALAR |
| SpendCloud | `create-spendcloud-permissions.sql` | `spendcloud.*` | Finance, VALAR |
| Exact | `create-exact-permissions.sql` | `exact.*` | Finance, VALAR |
| LucaNet | `create-lucanet-permissions.sql` | `finance.lucanet.read` | Finance, VALAR |
| Brands | `create-marketing-brands-permissions.sql` | `marketing.brands.*` | Marketing, VALAR |
| Contracts | `create-contracts-permissions.sql` | `contracts.*` | Legal, VALAR |
| Kanban | `create-kanban-permissions.sql` | `kanban.*` | All roles |
| Job Control | `create-job-control-permissions.sql` | `admin.jobs.*` | VALAR, SUPER_ADMIN |

## Job Definition Scripts

| Domain | Job Script | Jobs Created | Purpose |
|--------|------------|--------------|---------|
| HR | `create-hr-job-definitions.sql` | HR sync jobs | Employee data synchronization |
| Invoices | `create-invoices-job-definitions.sql` | Invoice processing jobs | Document processing workflows |
| Workforce | `create-workforce-job-definitions.sql` | Planning jobs | Workforce planning automation |
| SpendCloud | `create-spendcloud-job-definitions.sql` | SpendCloud sync | Financial data synchronization |
| Exact | `create-exact-job-definitions.sql` | Exact sync jobs | Accounting data synchronization |
| LucaNet | `create-lucanet-job-definitions.sql` | LucaNet reporting jobs | Financial reporting pipeline |
| Loket | `create-loket-job-definitions.sql` | Loket sync jobs | Government portal sync |
| Email | `create-email-job-definitions.sql` | Email jobs | Template and delivery jobs |
| Contracts | `create-contract-deadline-alert-job.sql` | Contract alerts | Deadline notification system |
| Venues | `create-venue-geocode-job-definition.sql` | Venue geocoding | Address geocoding automation |

## Seed Data Scripts

| Domain | Seed Script | Data Seeded | Purpose |
|--------|-------------|-------------|---------|
| LucaNet | `seed-lucanet-kpi-definitions.sql` | KPI definitions | Financial KPI calculations |
| Invoices | `seed-invoices-entity-routing-config.sql` | Routing configuration | Invoice entity routing rules |
| Venues | `seed-bdw-franchise-venues.sql` | Bureau de Wit venues | Franchise venue data |
| OAuth | `seed-oauth-providers.sql` | OAuth providers | Authentication provider config |
| SpendCloud | `seed-venue-mappings-from-spendcloud.sql` | Venue mappings | SpendCloud to venue mapping |

## Migration Scripts

### Invoice Migrations
| Script | Version | Purpose | Breaking Changes |
|--------|---------|---------|------------------|
| `alter-invoices-schema-v2.sql` | v1→v2 | Add approval workflows | None |
| `alter-invoices-schema-v3.sql` | v2→v3 | Add entity routing | None |
| `alter-invoices-schema-v4.sql` | v3→v4 | Add document processing | None |
| `alter-invoices-schema-v5.sql` | v4→v5 | Add status tracking | None |
| `alter-invoices-schema-v6.sql` | v5→v6 | Add batch processing | None |
| `alter-invoices-schema-v7.sql` | v6→v7 | Add error handling | None |
| `alter-invoices-schema-v8.sql` | v7→v8 | Add audit trails | None |
| `alter-invoices-schema-v9.sql` | v8→v9 | Add performance indexes | None |

### Facilities Migrations
| Script | Purpose | Breaking Changes |
|--------|---------|------------------|
| `alter-facilities-ticketing-workflow-v2.sql` | Enhanced workflow engine | Workflow definition format |
| `alter-facilities-ticketing-approvals.sql` | Multi-level approvals | Approval process changes |
| `alter-facilities-ticketing-collaboration.sql` | Team collaboration features | None |

### Brand Migrations
| Script | Purpose | Breaking Changes |
|--------|---------|------------------|
| `alter-brand-assets-add-asset-types.sql` | Asset type categorization | None |

### Email Migrations
| Script | Purpose | Breaking Changes |
|--------|---------|------------------|
| `alter-email-templates-add-builder.sql` | Email builder integration | Template format changes |

### Other Migrations
| Script | Purpose | Domain | Breaking Changes |
|--------|---------|--------|------------------|
| `add-hr-employee-request-birth-date.sql` | Add birth date field | HR | None |
| `add-spendcloud-relations-staging.sql` | Staging table relations | SpendCloud | None |
| `add-spendcloud-staging-indexes.sql` | Performance indexes | SpendCloud | None |
| `migrate-planning-shift-uniqueness.sql` | Shift uniqueness constraints | Workforce | Duplicate shift handling |

## Verification Scripts

| Script | Purpose | When to Run |
|--------|---------|-------------|
| `verify-job-definitions-exist.sql` | Check all jobs are created | After job setup |
| `verify-kanban-recurrence-data.sql` | Validate kanban recurrence | After kanban setup |
| `verify-and-fix-job-control-permissions.sql` | Fix permission issues | After permission changes |
| `verify-user-has-valar-role.sql` | Check user role assignment | After user setup |
| `check-valar-role-permissions.sql` | Audit VALAR permissions | Monthly maintenance |
| `check-user-role-assignment.sql` | Audit user role assignments | Monthly maintenance |

## Utility Scripts

| Script | Purpose | When to Use |
|--------|---------|-------------|
| `assign-valar-role-to-user.sql` | Assign VALAR role to user | User onboarding |
| `reconcile-um-departments.sql` | Fix department data | Data cleanup |
| `update-franchise-venue-codes.sql` | Update venue codes | Venue data maintenance |

## Deprecated Scripts

| Script | Reason | Replacement | Location |
|--------|--------|-------------|----------|
| `rbac-setup-jonas.sql` | Personal setup script | `initial-rbac-setup.sql` | `deprecated/` |

## Search by Feature

### Authentication & Authorization
- `core/initial-rbac-setup.sql` - Core RBAC setup
- `verification/check-valar-role-permissions.sql` - Permission auditing
- `utilities/assign-valar-role-to-user.sql` - User role assignment

### Financial Integration
- `domains/spendcloud/` - SpendCloud financial data
- `domains/exact/` - Exact Online accounting
- `domains/lucanet/` - LucaNet financial reporting
- `domains/invoices/` - Invoice processing

### HR & Workforce
- `domains/hr/` - Employee management
- `domains/workforce/` - Planning and scheduling
- `domains/loket/` - Government portal integration

### Facilities & Operations
- `domains/facilities/` - Facilities management
- `domains/contracts/` - Contract lifecycle
- `domains/kanban/` - Task management

### Marketing & Branding
- `domains/brands/` - Brand asset management
- `domains/email/` - Email templates and builder

### System Administration
- `core/` - Essential system setup
- `verification/` - Health checks
- `utilities/` - Maintenance scripts

## Search by Permission

| Permission Pattern | Scripts | Domain |
|--------------------|---------|--------|
| `hr.*` | `domains/hr/permissions/` | HR |
| `invoices.*` | `domains/invoices/permissions/` | Invoices |
| `workforce.*` | `domains/workforce/permissions/` | Workforce |
| `facilities.*` | `domains/facilities/permissions/` | Facilities |
| `spendcloud.*` | `domains/spendcloud/permissions/` | SpendCloud |
| `exact.*` | `domains/exact/permissions/` | Exact |
| `finance.lucanet.*` | `domains/lucanet/permissions/` | LucaNet |
| `marketing.brands.*` | `domains/brands/permissions/` | Brands |
| `contracts.*` | `domains/contracts/permissions/` | Contracts |
| `kanban.*` | `domains/kanban/permissions/` | Kanban |
| `admin.jobs.*` | Job control permissions | System |

## Search by Database Table

| Table Pattern | Scripts | Domain |
|---------------|---------|--------|
| `hr.*` | `domains/hr/schema/` | HR |
| `invoices.*` | `domains/invoices/schema/` | Invoices |
| `workforce.*` | `domains/workforce/schema/` | Workforce |
| `facilities.*` | `domains/facilities/schema/` | Facilities |
| `spendcloud.*` | `domains/spendcloud/schema/` | SpendCloud |
| `exact.*` | `domains/exact/schema/` | Exact |
| `lucanet.*` | `domains/lucanet/schema/` | LucaNet |
| `loket.*` | `domains/loket/schema/` | Loket |
| `email.*` | `domains/email/schema/` | Email |
| `brands.*` | `domains/brands/schema/` | Brands |
| `contracts.*` | `domains/contracts/schema/` | Contracts |
| `kanban.*` | `domains/kanban/schema/` | Kanban |
| `um.*` | `core/` | User Management |
| `jobs.*` | `core/` | Job Control |