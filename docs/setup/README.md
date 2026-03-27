# 24Indoor.AI Setup Scripts Guide

This directory contains all SQL setup scripts and deployment runbooks for the 24Indoor.AI platform, organized by domain and purpose for easy navigation and maintenance.

## Quick Start

### 1. Core System Setup (Run First)
```bash
# Essential system setup - run these first in order:
sqlcmd -S your-server -d your-db -i core/initial-rbac-setup.sql
sqlcmd -S your-server -d your-db -i core/create-jobs-schema.sql
```

### 2. Domain-Specific Setup
Choose the domains you need and run their setup scripts in this order within each domain:
1. **Schema** - Creates tables, indexes, constraints
2. **Permissions** - Creates RBAC permissions for the domain
3. **Jobs** - Creates background job definitions
4. **Seeds** - Inserts initial/reference data
5. **Migrations** - Run any pending schema changes

### 3. Verification
```bash
# Verify your setup with these scripts:
sqlcmd -S your-server -d your-db -i verification/verify-job-definitions-exist.sql
sqlcmd -S your-server -d your-db -i verification/check-user-role-assignment.sql
```

## Directory Structure

```
docs/setup/
├── README.md                 # This guide
├── SCRIPT_INDEX.md          # Searchable index of all scripts
├── core/                    # Essential system setup
├── domains/                 # Domain-specific setup by feature
│   ├── hr/                 # Human Resources
│   ├── invoices/           # Invoice processing & routing
│   ├── workforce/          # Workforce planning & scheduling
│   ├── facilities/         # Facilities management & ticketing
│   ├── spendcloud/         # SpendCloud integration
│   ├── exact/              # Exact Online integration
│   ├── lucanet/            # LucaNet financial reporting
│   ├── loket/              # Loket.nl integration
│   ├── email/              # Email templates & builder
│   ├── brands/             # Brand management & assets
│   ├── contracts/          # Contract lifecycle management
│   ├── kanban/             # Kanban boards & task management
│   └── venue-management/   # Venue data & mapping
├── verification/           # Health checks & validation scripts
├── utilities/              # Helper scripts & one-off migrations
├── deprecated/             # Obsolete scripts (reference only)
└── runbooks/              # Deployment & operational guides
```

## Domain Setup Guides

### Core System
- **Purpose**: Essential RBAC and job control infrastructure
- **Dependencies**: None (run first)
- **Scripts**: `initial-rbac-setup.sql`, `create-jobs-schema.sql`

### HR (Human Resources)
- **Purpose**: Employee management, onboarding, contract lifecycle
- **Dependencies**: Core system, Loket integration
- **Key Features**: Employee requests, contract management, Loket sync
- **Permissions**: `hr.employees.read`, `hr.employees.write`, `hr.contracts.read`

### Invoices
- **Purpose**: Invoice processing, entity routing, approval workflows
- **Dependencies**: Core system, SpendCloud integration
- **Key Features**: Entity routing, approval workflows, document processing
- **Permissions**: `invoices.read`, `invoices.write`, `invoices.approve`

### Workforce
- **Purpose**: Workforce planning, scheduling, shift management
- **Dependencies**: Core system, HR domain
- **Key Features**: Planning SDK, shift scheduling, availability management
- **Permissions**: `workforce.planning.read`, `workforce.planning.write`

### Facilities
- **Purpose**: Facilities management, ticketing, maintenance workflows
- **Dependencies**: Core system, Venue management
- **Key Features**: Ticketing system, approval workflows, Bureau de Wit integration
- **Permissions**: `facilities.tickets.read`, `facilities.tickets.write`

### SpendCloud
- **Purpose**: Financial data integration and synchronization
- **Dependencies**: Core system, Venue mappings
- **Key Features**: Transaction sync, venue mapping, staging tables
- **Permissions**: `spendcloud.read`, `spendcloud.sync`

### Exact Online
- **Purpose**: Accounting system integration
- **Dependencies**: Core system, Venue mappings
- **Key Features**: Financial data sync, multi-division support
- **Permissions**: `exact.read`, `exact.sync`

### LucaNet
- **Purpose**: Financial reporting and business intelligence
- **Dependencies**: Core system, Finance permissions
- **Key Features**: Financial reporting, KPI calculations, aggregated views
- **Permissions**: `finance.lucanet.read`

### Loket
- **Purpose**: Government portal integration for HR data
- **Dependencies**: Core system, HR domain
- **Key Features**: Employer sync, employee data integration
- **Permissions**: `loket.read`, `loket.sync`

### Email
- **Purpose**: Email template management and builder
- **Dependencies**: Core system, Brand management
- **Key Features**: Template builder, brand asset integration
- **Permissions**: `email.templates.read`, `email.templates.write`

### Brands
- **Purpose**: Brand asset management and brand portal
- **Dependencies**: Core system, Venue mappings
- **Key Features**: Brand packs, asset management, venue-scoped access
- **Permissions**: `marketing.brands.read`, `marketing.brands.write`

### Contracts
- **Purpose**: Contract lifecycle management
- **Dependencies**: Core system, Nostradamus integration
- **Key Features**: Contract tracking, deadline alerts, document management
- **Permissions**: `contracts.read`, `contracts.write`

### Kanban
- **Purpose**: Task and project management boards
- **Dependencies**: Core system
- **Key Features**: Board management, task tracking, recurrence
- **Permissions**: `kanban.boards.read`, `kanban.boards.write`

### Venue Management
- **Purpose**: Venue data management and mapping
- **Dependencies**: Core system
- **Key Features**: Venue geocoding, source system mappings
- **Permissions**: `venues.read`, `venues.write`

## Script Categories

### Schema Scripts (`*-schema.sql`)
Create database tables, indexes, constraints, and relationships for a domain.
- **When to run**: First, when setting up a new domain
- **Dependencies**: Core system must be set up first
- **Rollback**: Use corresponding drop scripts if available

### Permission Scripts (`*-permissions.sql`)
Create RBAC permissions and assign them to appropriate roles.
- **When to run**: After schema creation, before user access
- **Dependencies**: Core RBAC system
- **Note**: Users must log out/in after permission changes

### Job Definition Scripts (`*-job-definitions.sql`)
Create background job definitions for scheduled tasks.
- **When to run**: After schema and permissions
- **Dependencies**: Jobs schema from core system
- **Note**: Jobs won't run until workers are deployed

### Seed Scripts (`seed-*.sql`)
Insert initial reference data, configuration, or sample data.
- **When to run**: After schema creation
- **Dependencies**: Domain schema must exist
- **Note**: Usually safe to re-run (uses INSERT ... WHERE NOT EXISTS patterns)

### Migration Scripts (`alter-*.sql`, `add-*.sql`, `migrate-*.sql`)
Schema changes, data migrations, and structural updates.
- **When to run**: After initial setup, when upgrading
- **Dependencies**: Base schema must exist
- **Note**: Check version compatibility before running

## Execution Order

### New Environment Setup
1. **Core system** (essential infrastructure)
2. **Venue management** (required by most integrations)
3. **Domain schemas** (choose what you need)
4. **Domain permissions** (for each domain you set up)
5. **Domain jobs** (for background processing)
6. **Domain seeds** (initial data)
7. **Verification scripts** (confirm everything works)

### Upgrading Existing Environment
1. **Review migration scripts** in relevant domains
2. **Run migrations** in dependency order
3. **Update permissions** if new ones were added
4. **Run verification scripts** to confirm health
5. **Update job definitions** if workers changed

## Common Issues & Solutions

### Permission Denied Errors
- Ensure user has appropriate SQL permissions
- Check that RBAC setup completed successfully
- Verify user is assigned to correct roles

### Foreign Key Constraint Errors
- Check dependency order - some domains depend on others
- Ensure venue mappings exist before running integration domains
- Core system must be set up before any domain

### Job Definition Conflicts
- Job names must be unique across all domains
- Check for existing jobs before creating new ones
- Use `verify-job-definitions-exist.sql` to audit

### Schema Version Mismatches
- Check migration scripts for version compatibility
- Some domains have multiple schema versions (e.g., invoices v2-v9)
- Always backup before running migrations

## Maintenance

### Regular Tasks
- **Monthly**: Run verification scripts to check system health
- **Before deployments**: Review and run any new migration scripts
- **After role changes**: Update permission assignments
- **Quarterly**: Review deprecated scripts for cleanup

### Adding New Domains
1. Create domain folder structure: `schema/`, `permissions/`, `jobs/`, `seeds/`, `migrations/`
2. Add domain to this README
3. Update `SCRIPT_INDEX.md`
4. Create domain-specific README if complex

### Deprecating Scripts
1. Move to `deprecated/` folder
2. Update `deprecated/README.md` with reason and replacement
3. Remove from main documentation
4. Keep for reference/rollback purposes

## Support

For questions about specific scripts or setup procedures:
1. Check the relevant domain's README (if it exists)
2. Review the runbooks in `runbooks/` directory
3. Check the main architecture documentation in `docs/architecture/`
4. Consult the devlogs in `docs/devlogs/` for recent changes

## Related Documentation

- **Architecture**: `docs/architecture/SAD.md` - System architecture overview
- **API Documentation**: `docs/api/` - API reference guides
- **Database Schema**: `docs/architecture/data-scope-schema/database-schema-reference.md`
- **Permissions**: `docs/architecture/security-identity-access/permission-mappings.md`
- **Deployment**: `runbooks/` - Operational procedures