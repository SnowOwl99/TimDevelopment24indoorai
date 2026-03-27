# Brand Packs & Email Builder

**Date:** 2026-03-16  
**Status:** Implementation complete, pending deployment

## Summary

Added a **Brand Pack management system** and a **token-driven visual email builder** to the platform. Marketing teams can manage versioned brand packs (design tokens, component presets, brand configuration) and brand assets. The email builder consumes these brand packs to produce brand-governed email templates with drag-and-drop block composition, undo/redo, responsive preview, and HTML export.

## Architecture

```
Brand Packs (brands schema, Azure Blob for assets)
    ↕  (L4a CRUD, L4b blob storage)
L3 Gateway (brand.routes.ts, email.routes.ts, public asset proxy)
    ↕  (S2S, multer for uploads)
L2 Frontend (brand-management page, email-builder page)
    ↕  (token resolution engine, renderer, DnD canvas)
```

Emails reference brand assets via a **permanent public proxy** (`/api/public/email-assets/:assetId`) that redirects to short-lived SAS URLs, preventing URL expiry in sent emails.

Templates are **pinned to a Brand Pack version** — updating a brand pack does not retroactively change existing templates.

## Changes

### SQL

- **`docs/setup/create-brands-schema.sql`** — `brands` schema with `Brands`, `BrandPacks` (versioned TokensJson, ComponentPresetsJson, ConfigJson), `BrandAssets` (enhanced metadata: type, dimensions, alt text, approval status).
- **`docs/setup/alter-venues-add-brand.sql`** — Adds `BrandId` FK to `um.Venues`.
- **`docs/setup/alter-email-templates-add-builder.sql`** — Adds `BodyJson`, `BrandPackId` to `email.Templates`/`email.TemplateVersions`; creates `email.SavedSections`.
- **`docs/setup/seed-brands.sql`** — Initial brand records and default Brand Pack v1.
- **`docs/setup/create-brands-permissions.sql`** — Legacy `admin.brands.read`, `admin.brands.write` (no longer used for routes).
- **`docs/setup/create-marketing-brands-permissions.sql`** — **Marketing** brand permissions: `marketing.brands.read`, `marketing.brands.write`. Brand logic is owned by Marketing; all brand API routes and UI (Marketing → Brand Management, Start → Brand portal, Email Builder brand dropdown) now use these. Assign to Marketing roles.

### L4a App Services

- **Models:** `brands.py` (Brand, BrandPack, BrandAsset SQLAlchemy models), extended `email.py` (body_json, brand_pack_id, SavedSection).
- **Schemas:** `brands.py` (Pydantic with JSON/hex validators), updated `email.py` (expected_version, body_json).
- **Services:** `brand_service.py` — CRUD for brands, packs (draft/publish/archive lifecycle, atomic publish), assets (DB-before-blob, deterministic paths, SAS URLs).
- **API:** `admin/brands.py` router, `email_builder.py` router (image upload, saved sections CRUD, public asset proxy).
- **Config:** `l5f_blob_container_brands` env var.
- **Blob:** Dedicated brands blob storage singleton in `blob_storage.py`.
- **Email templates:** Optimistic concurrency (expected_version), body_html/body_json consistency guard, version archive includes body_json.

### L3 Gateway

- **`brand.routes.ts`** — Proxy routes for brand CRUD, pack management, asset uploads (multer with MIME validation, SVG rejection).
- **`email.routes.ts`** — Added upload-image and saved-sections routes.
- **`index.ts`** — Public unauthenticated route `/api/public/email-assets/:assetId`.
- **`base-client.ts`** — S2S whitelist updated for `/brands`, `/email-builder`, `/public/email-assets`.

### L2 Frontend

- **Brand Management** (`admin/brand-management/`):
  - Brand list with create/edit
  - Brand Pack Editor (tokens, presets, config; draft/publish flow)
  - Asset Gallery (upload, preview, delete)
- **Email Builder** (`admin/email-builder/`):
  - **Types:** `EmailDocument`, `EmailNode`, `StyleValue` (token-reference capable), `VariableDefinition`, `ConditionalRule`, `BlockDefinition`.
  - **Context:** `BuilderContext` with useReducer — full state management for document, selection, brand pack, undo/redo (50-step), device mode.
  - **Blocks:** Registry with 16+ block types (text, heading, image, button, divider, spacer, columns, section, footer, social, preheader, raw-html, variable-block, video, menu, conditional, repeater), each with defaults and preset awareness.
  - **Engine:** Token resolver, email-safe table-based HTML renderer with inline CSS, document validator, HTML/JSON exporter, variable utilities.
  - **UI:** Top toolbar (undo/redo, device toggle, brand selector, preview/export/save), left sidebar (block palette, layer tree, saved sections), canvas with @dnd-kit sortable DnD, right sidebar (style inspector with preset picker, variable panel, brand assets panel), preview modal.
- **API Client:** `brands.ts` — typed methods for all brand, pack, asset, saved section, and image upload endpoints.
- **Types:** `types.ts` — canonical TS interfaces for Brand, BrandPack, DesignTokens, ComponentPresets, BrandAsset, SavedSection.
- **Venue Management:** Added brand dropdown and brand badge to venue list/detail.
- **Admin Page:** Added Brand Management and Email Builder tiles.

### Dependencies

- `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` — drag-and-drop reordering on the email builder canvas.

## Design Decisions

1. **Token references over raw CSS**: Blocks store `color.primary` not `#FF6600`; resolved at render time against the active Brand Pack.
2. **4-level styling hierarchy**: Brand Master → Template Theme → Block Preset → Local Override.
3. **Atomic Brand Pack publishing**: New version archives the previous in a single transaction.
4. **DB-before-blob for assets**: Record created in DB before blob upload to prevent orphaned blobs.
5. **Permanent public proxy for email images**: `/api/public/email-assets/:assetId` redirects to short-lived SAS URLs, preventing expiry in sent emails.
6. **Optimistic concurrency on template save**: `expected_version` prevents lost updates.

### 2026-03-16 (later): Marketing brand mapping — venues, create brand, AG Grid

- **Venues for marketing**: L3 admin venue list/get/update now accept `marketing.brands.read` (list/get) and `marketing.brands.write` (update) in addition to `admin.venues.read` / `admin.venues.update`, so marketing users see all venues (including franchise) on the brand-mapping page without needing admin venue permissions.
- **Create brand**: Slug auto-generated from name (editable); create-brand dialog allows optionally assigning venues to the new brand in the same step.
- **Assign venues**: AG Grid with row grouping by brand (Unmapped first) then by country; collapsible foldouts; “Assign to brand” dropdown per row. Unmapped venues listed under “Unmapped”.
- **Map view**: AG Charts Enterprise supports map markers; a note was added that a venue map (dots/icons from address or lat/long, e.g. entity configurator) can be added once that data is available.
