# Architecture File Drawer

This folder is the entrypoint for architecture governance and agent-safe implementation rules.

Use this when you need to answer:

- where a file belongs architecturally,
- what rules apply for a change,
- what endpoint/table path is allowed,
- what documentation must be updated before merge.

## Drawer Structure

- `file-drawer.md` - canonical categorization map for architecture files.
- `agent-implementation-rules.md` - strict rules for agent-generated changes.
- `api-contracts/` - Swagger/OpenAPI and endpoint usage documentation.

## Update Rule

When adding or changing architecture docs:

1. update `file-drawer.md` category mapping,
2. update `docs/architecture/INDEX.md` if navigation changes,
3. update `api-contracts/coverage-status.md` when endpoint/table mappings change.
