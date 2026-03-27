# Deprecated Setup Scripts

This folder contains setup scripts that are no longer recommended for use but are kept for reference and potential rollback scenarios.

## Scripts in this folder

### `rbac-setup-jonas.sql`
- **Deprecated**: 2026-03-17
- **Reason**: Personal setup script specific to one user
- **Replacement**: Use `core/initial-rbac-setup.sql` for generic RBAC setup
- **Safe to delete**: After 2026-06-17 (3 months retention)

## Guidelines for deprecated scripts

1. **Do not use** these scripts in new environments
2. **Keep for reference** in case rollback is needed
3. **Document replacement** - always specify what to use instead
4. **Retention policy** - keep for 3-6 months then delete
5. **Update documentation** - remove from main guides and indexes

## Adding scripts to deprecated

When deprecating a script:

1. Move the script to this folder
2. Update this README with:
   - Script name
   - Deprecation date
   - Reason for deprecation
   - Replacement script/procedure
   - Safe deletion date
3. Remove references from main documentation
4. Update `SCRIPT_INDEX.md` to mark as deprecated