# ADR-0010: Sitemap Document in Docs

## Status

Accepted

## Context

The L2 frontend defines the application’s navigation in a single place: the `navigation` array in `Sidebar.tsx`. Routes, labels, and hierarchy are not documented elsewhere. This leads to:

1. **No single reference**: Product, design, and support have no canonical list of top-level sections, department tools, and paths.
2. **Drift risk**: New routes or labels are added in code only; documentation (SAD, onboarding, API descriptions) can become outdated.
3. **Onboarding**: New contributors must read Sidebar code to understand the full app structure.
4. **Traceability**: Decisions about what lives under Departments vs Admin, and how permissions map to routes, are not clearly tied to a documented structure.

We want a **documented sitemap** that describes the full navigation tree (paths and labels) and how it relates to permissions and department access, without duplicating logic in L2.

## Decision

We introduce a **Sitemap document** in the docs:

- **Location**: `docs/architecture/feature-specific/sitemap.md`.
- **Content**: A full tree of the application’s navigation: top-level sections (Start, Reporting, Analytics, Departments, Admin) and all child paths and labels, aligned with the Sidebar implementation. The document explicitly notes that:
  - The **Departments** header is always visible; only the department(s) the user is allowed to access are shown underneath (see `useDepartmentAccess`).
- Some items (e.g. Admin, role management) are gated by permissions; the sitemap references `security-identity-access/permission-mappings.md` for details.
- **Maintenance**: The sitemap is the **authoritative reference** for navigation structure in documentation. When adding or changing sidebar routes or labels, the sitemap is updated to stay in sync with `Sidebar.tsx`.
- **Scope**: The sitemap lives in **docs only** (not in L2). L2 remains the source of truth for runtime behaviour; the sitemap is the source of truth for **documented** structure and for linking to API structure and permission mappings.

## Consequences

- **Single reference**: Product, design, support, and developers can use `docs/architecture/feature-specific/sitemap.md` to see the full app structure and paths.
- **Alignment**: Other docs (e.g. API structure, permission mappings) can reference the sitemap and stay consistent with the sidebar.
- **Onboarding**: New team members can understand navigation and department/permission rules from the sitemap and linked docs.
- **Process**: Sidebar changes should be accompanied by sitemap updates so the doc does not drift; this is a lightweight documentation commitment.
