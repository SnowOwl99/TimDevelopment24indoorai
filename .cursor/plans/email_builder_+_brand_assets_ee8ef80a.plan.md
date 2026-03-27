---
name: Email Builder + Brand Assets
overview: Build a brand-governed email composition platform. Brand packs (versioned design tokens, component presets, asset libraries) are managed by marketing. The email builder consumes brand packs via a token resolution engine, so blocks store token references (color.primary) not raw values (#0033FF). Four styling levels -- brand master, template theme, block preset, local override -- keep things flexible without destroying brand consistency.
todos:
  - id: sql-migrations
    content: "SQL migrations (all idempotent): brands schema (brands.Brands, brands.BrandPacks with TokensJson/ComponentPresetsJson/ConfigJson + versioning, brands.BrandAssets with enhanced metadata), email builder columns (BodyJson + BrandPackId on Templates/TemplateVersions, email.SavedSections), venue brand FK (ALTER um.Venues ADD BrandId ON DELETE SET NULL), brands seed data + initial brand packs, brands permissions. Create brands blob container in Azure."
    status: completed
  - id: l4a-brand-backend
    content: "L4a brand backend: SQLAlchemy models (Brand, BrandPack, BrandAsset), Pydantic schemas (token JSON validation, hex color normalization, slug lowercase), BrandService (brands CRUD, brand pack CRUD with draft/publish/archive lifecycle, asset CRUD with DB-before-blob ordering + short-lived sessions + deterministic paths + inline SAS URLs in asset list, active pack resolution), API router (brand CRUD, brand pack version CRUD + publish endpoint, asset upload/list/delete), blob singleton, config, register models in __init__.py + main.py"
    status: completed
  - id: l4a-email-updates
    content: "L4a email builder updates: add body_json + brand_pack_id to EmailTemplate + EmailTemplateVersion ORM models, update schemas with JSON validation + expected_version for optimistic concurrency, FIX version archive to include body_json, add body_html/body_json consistency guard, SavedSection model + schemas, image upload endpoint (returns blob path not SAS), saved sections CRUD with pagination, public email-assets proxy endpoint for permanent image URLs"
    status: completed
  - id: l3-routes
    content: "L3 gateway: NEW brand.routes.ts file (brand CRUD, brand pack CRUD + publish, asset upload proxy, MIME whitelist rejecting SVG), email builder routes (image upload, saved sections), public email-assets proxy route (unauthenticated), S2S whitelist (/brands + /email-builder), permission guards"
    status: completed
  - id: l2-brand-management
    content: "L2 brand management page (/admin/brand-management): brand list grid, brand pack editor (tokens editor with color pickers + font pickers + spacing/radii scales, component presets editor for button/heading/footer variants, config editor for sender/legal/social), asset upload with MIME validation + metadata (dimensions, alt text, variant, approval status), asset gallery with SAS preview. API client + canonical types, remove duplicate brand types from marketing pages, replace hardcoded constants with API data"
    status: completed
  - id: l2-venue-brand
    content: "L2 venue brand tagging: FIRST extract venue-management sub-components to get under 800-line ceiling. Then add brand dropdown, show brand badge on venue rows. L4a: add brand_id to Venue model/schemas/service (fix both VenueResponse construction sites), use model_dump(exclude_unset=True), eager-load brand name"
    status: completed
  - id: l2-builder-types-state
    content: "L2 email builder types + state: EmailDocument, EmailNode, TokenRef (string union for token references like 'color.primary'), BlockStyles (values can be raw CSS or TokenRef), BrandPack/DesignTokens/ComponentPresets types, VariableDefinition, ConditionalRule, BlockDefinition. BuilderContext with document state, active brand pack, resolved tokens, selection, undo/redo. Hooks: use-builder, use-selection, use-history, use-responsive, use-tokens (token resolution)"
    status: completed
  - id: l2-builder-blocks
    content: "L2 email builder blocks: registry.ts (Map<string, BlockDefinition>, string type for forward-compat) + 16 block definitions. Style inspector shows approved presets first (from brand pack ComponentPresetsJson), then limited overrides. Color picker restricted to brand palette. Font picker restricted to brand typography. Each block: render, inspector (preset-aware), validate, toHTML (with token resolution + depth limit)"
    status: completed
  - id: l2-builder-ui
    content: "L2 email builder UI shell: page.tsx layout (top toolbar with brand pack selector, left sidebar Blocks/Layers/Saved, canvas, right sidebar Style/Theme/Variables/Brand Assets). DnD with @dnd-kit, block-wrapper, block-palette. Style inspector uses preset picker first, override sliders second. Brand panel shows approved assets + allows theme token application."
    status: completed
  - id: l2-builder-engine
    content: "L2 email builder engine: token-resolver.ts (resolves TokenRef against active brand pack tokens to concrete CSS values), renderer.ts (resolve tokens then generate table-based email HTML with inline CSS via juice, permanent proxy URLs for images, always valid HTML for empty docs), validator.ts (links, images, variables, accessibility, nesting depth, unresolved tokens), exporter.ts (HTML + JSON export), variables.ts (extract shared utils to lib/utils/email-variables.ts)"
    status: completed
  - id: l2-builder-integration
    content: "L2 email builder integration: brand-assets-panel (fetch brand packs, gracefully degrade, browse approved images, apply theme tokens), preview-modal (desktop + mobile, render with resolved tokens), saved-sections panel, template save/load (body_json + body_html + brand_pack_id to existing emailTemplatesApi with expected_version), admin dashboard tiles, permissions, devlog entry"
    status: completed
isProject: false
---

# Brand-Governed Email Composition Platform

**Core principle:** *"The builder must separate content structure, presentation tokens, and asset management into distinct layers so that brand control remains centralized while template editing remains flexible and user-friendly."*

Two interconnected systems: (A) Brand Pack Management as the governing layer, and (B) a token-driven email builder that resolves styling against versioned brand packs.

**Layers touched:** L2, L3, L4a, L5a, L5f -- plan mode required.

---

## Architecture Overview

```mermaid
flowchart TD
    subgraph L2["L2 Frontend"]
        EB["Email Builder<br/>/admin/email-builder"]
        BAM["Brand Management<br/>/admin/brand-management"]
        VM["Venue Management<br/>(brand tagging)"]
    end
    subgraph L3["L3 Gateway"]
        BR["brand routes"]
        ER["email-builder routes"]
    end
    subgraph L4a["L4a App Services"]
        BrandSvc["BrandService"]
        BrandAPI["brand pack API"]
        TokenEngine["Token Resolution"]
        EmailAPI["email-templates API"]
        BlobInt["BlobStorageService<br/>(brands container)"]
    end
    subgraph L5["L5a + L5f"]
        DB["brands.Brands<br/>brands.BrandPacks<br/>brands.BrandAssets<br/>email.Templates +BrandPackId<br/>email.SavedSections"]
        Blob["Azure Blob<br/>brands container<br/>(files + JSON configs)"]
    end

    EB --> ER --> EmailAPI
    EB --> BR --> BrandAPI
    BAM --> BR
    VM --> BR
    BrandAPI --> BrandSvc --> BlobInt --> Blob
    BrandSvc --> DB
    EmailAPI --> TokenEngine --> BrandSvc
    EmailAPI --> DB
```



## Styling Hierarchy (4 levels)

```mermaid
flowchart LR
    BM["1. Brand Master<br/>(marketing-owned tokens)"] --> TT["2. Template Theme<br/>(per-template overrides)"]
    TT --> BP["3. Block Preset<br/>(approved component styles)"]
    BP --> LO["4. Local Override<br/>(editor changes within limits)"]
    LO --> Resolved["Resolved CSS"]
```




| Level              | Owned by        | Scope                       | Example                                                                         |
| ------------------ | --------------- | --------------------------- | ------------------------------------------------------------------------------- |
| **Brand master**   | Marketing       | Global defaults per brand   | `color.primary = #0033FF`, heading font stack, spacing scale                    |
| **Template theme** | Admin/designer  | Per template type           | Newsletter uses `color.accent` for headers, receipt uses `color.text`           |
| **Block preset**   | Marketing/admin | Pre-approved block variants | "Primary CTA button", "Secondary CTA button", "Hero section style A"            |
| **Local override** | Editor user     | Within safe limits          | Change alignment, swap image, pick from approved button variants, tweak padding |


Blocks store **token references** (`color.primary`), not raw values (`#0033FF`). The renderer resolves tokens against the active brand pack at render time. This enables instant rebranding, one-click theme switching, and global consistency.

---

## Part A: Brand Pack System

### A1. Database (L5a)

New migration script `docs/setup/create-brands-schema.sql` (idempotent):

```sql
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'brands')
    EXEC('CREATE SCHEMA brands');
GO

-- Brand identity (lightweight: just name + slug)
IF OBJECT_ID('brands.Brands', 'U') IS NULL
BEGIN
    CREATE TABLE brands.Brands (
        BrandId   UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name      NVARCHAR(100) NOT NULL,
        Slug      NVARCHAR(50)  NOT NULL UNIQUE,
        IsActive  BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

-- Versioned brand packs: tokens, component presets, config
IF OBJECT_ID('brands.BrandPacks', 'U') IS NULL
BEGIN
    CREATE TABLE brands.BrandPacks (
        BrandPackId          UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        BrandId              UNIQUEIDENTIFIER NOT NULL REFERENCES brands.Brands(BrandId),
        Version              INT NOT NULL DEFAULT 1,
        Status               NVARCHAR(20) NOT NULL DEFAULT 'draft'
            CHECK (Status IN ('draft','published','archived')),
        TokensJson           NVARCHAR(MAX) NOT NULL,
        ComponentPresetsJson NVARCHAR(MAX) NULL,
        ConfigJson           NVARCHAR(MAX) NULL,
        PublishedAt          DATETIME2 NULL,
        PublishedBy          NVARCHAR(200) NULL,
        CreatedAt            DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CreatedBy            NVARCHAR(200) NULL,
        CONSTRAINT UQ_BrandPacks_BrandVersion UNIQUE (BrandId, Version)
    );
END
GO

-- File-based brand assets
IF OBJECT_ID('brands.BrandAssets', 'U') IS NULL
BEGIN
    CREATE TABLE brands.BrandAssets (
        AssetId        UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        BrandId        UNIQUEIDENTIFIER NOT NULL REFERENCES brands.Brands(BrandId),
        AssetType      NVARCHAR(20) NOT NULL
            CHECK (AssetType IN ('logo','icon','banner','image','font',
                                 'poster','video','graphic_element')),
        Category       NVARCHAR(50) NULL,
        Name           NVARCHAR(200) NOT NULL,
        Description    NVARCHAR(500) NULL,
        BlobPath       NVARCHAR(500) NOT NULL,
        ContentType    NVARCHAR(100) NOT NULL,
        SizeBytes      BIGINT NULL,
        Width          INT NULL,
        Height         INT NULL,
        AltText        NVARCHAR(500) NULL,
        Variant        NVARCHAR(50) NULL,
        Locale         NVARCHAR(5) NULL,
        ApprovalStatus NVARCHAR(20) NOT NULL DEFAULT 'approved'
            CHECK (ApprovalStatus IN ('draft','approved','archived')),
        OpsTags        NVARCHAR(MAX) NULL,
        SocialTags     NVARCHAR(MAX) NULL,
        CreatedBy      NVARCHAR(200) NULL,
        CreatedAt      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO
```

### Brand Pack JSON Structures

`**TokensJson**` -- design tokens (the heart of the brand system):

```json
{
  "colors": {
    "primary": "#0033FF",
    "secondary": "#00CC88",
    "accent": "#FF6600",
    "text": "#333333",
    "textLight": "#666666",
    "background": "#FFFFFF",
    "surface": "#F5F5F5",
    "link": "#0033FF",
    "onPrimary": "#FFFFFF",
    "onSecondary": "#FFFFFF"
  },
  "typography": {
    "heading": { "fontFamily": "\"Helvetica Neue\", Arial, sans-serif", "fontWeight": "700" },
    "body": { "fontFamily": "\"Open Sans\", Arial, sans-serif", "fontWeight": "400" }
  },
  "spacing": { "xs": "4px", "sm": "8px", "md": "16px", "lg": "24px", "xl": "32px", "xxl": "48px" },
  "radii": { "none": "0", "sm": "4px", "md": "8px", "lg": "16px" },
  "borders": { "thin": "1px solid", "medium": "2px solid" }
}
```

`**ComponentPresetsJson**` -- pre-approved block variants:

```json
{
  "button": {
    "primary": { "backgroundColor": "color.primary", "color": "color.onPrimary", "padding": "spacing.sm spacing.lg", "borderRadius": "radii.md", "fontFamily": "typography.heading.fontFamily" },
    "secondary": { "backgroundColor": "transparent", "color": "color.primary", "borderColor": "color.primary", "padding": "spacing.sm spacing.lg", "borderRadius": "radii.md" }
  },
  "heading": {
    "h1": { "fontSize": "32px", "fontFamily": "typography.heading.fontFamily", "color": "color.text" },
    "h2": { "fontSize": "24px", "fontFamily": "typography.heading.fontFamily", "color": "color.text" }
  },
  "footer": {
    "minimal": { "backgroundColor": "color.surface", "color": "color.textLight", "padding": "spacing.lg" },
    "full": { "backgroundColor": "color.primary", "color": "color.onPrimary", "padding": "spacing.xl" }
  }
}
```

`**ConfigJson**` -- brand-level metadata for emails:

```json
{
  "sender": { "defaultFromAddress": "no-reply@24indoor.com", "defaultFromName": "Monkey Town" },
  "legal": { "companyName": "24 Indoor B.V.", "address": "...", "unsubscribeText": "...", "privacyUrl": "..." },
  "social": { "instagram": "https://instagram.com/monkeytown", "facebook": "...", "website": "..." },
  "defaultLogoAssetId": "abc-123-uuid",
  "localesSupported": ["nl", "en", "de"]
}
```

### Design Notes

**Versioning:** Marketing creates draft packs, publishes when ready. Templates pin to a specific published pack version. Updating a brand's tokens does NOT retroactively change already-saved templates. A "re-render templates for brand X with latest pack" batch operation is explicit, not automatic.

**File-based assets** are global to a brand (not version-specific). Organized by `AssetType` (physical kind) and `Category` (organizational bucket). Enhanced metadata: `Width`/`Height` for images, `AltText` for accessibility, `Variant` (light/dark/mono/color), `Locale`, `ApprovalStatus` (draft/approved/archived).

**Blob path structure:** One container, subfolders per brand slug and asset type:

```
brands/{brand_slug}/{asset_type}/{asset_id}_{filename}
```

Venue brand FK migration `docs/setup/alter-venues-add-brand.sql` (idempotent, `ON DELETE SET NULL`).

Seed script `docs/setup/seed-brands.sql` with known brands + initial published brand packs for each.

### A2. L4a Backend

- **Models:** `Brand`, `BrandPack`, `BrandAsset` SQLAlchemy models in [brands.py](L4_services/L4a_app_services/app/models/database/brands.py)
- **Schemas:** Pydantic schemas for brand CRUD, brand pack CRUD (with JSON validation for TokensJson/ComponentPresetsJson/ConfigJson), asset CRUD (with hex color normalization, slug lowercase)
- **Service:** BrandService with:
  - Brands CRUD
  - Brand pack lifecycle: create draft -> edit -> publish -> archive. Only one published pack per brand at a time (publishing a new version archives the previous).
  - Active pack resolution: `get_active_pack(brand_id)` returns the latest published pack.
  - Asset CRUD with blob integration (DB-before-blob upload ordering per gotcha #15, deterministic paths per gotcha #17, short-lived sessions per gotcha #16, inline SAS URLs in asset list)
- **API endpoints:**
  - `GET /brands` -- list brands
  - `GET /brands/{brand_id}` -- get brand with active pack + asset counts
  - `POST /brands` -- create brand
  - `PUT /brands/{brand_id}` -- update brand metadata
  - `GET /brands/{brand_id}/packs` -- list pack versions
  - `GET /brands/{brand_id}/packs/active` -- get active (published) pack
  - `POST /brands/{brand_id}/packs` -- create new draft pack (clone from latest or blank)
  - `PUT /brands/packs/{pack_id}` -- update draft pack (tokens, presets, config)
  - `POST /brands/packs/{pack_id}/publish` -- publish a draft pack (archives previous published)
  - `POST /brands/{brand_id}/assets` -- upload asset (multipart form)
  - `GET /brands/{brand_id}/assets` -- list assets (with inline SAS URLs, filter by type/category/approval)
  - `DELETE /brands/assets/{asset_id}` -- delete asset + blob
- **Config:** `l5f_blob_container_brands` env var in config.py
- **Blob singleton:** `get_brands_blob_storage_service()` in blob_storage.py (consider generic factory helper)
- **Model registration:** Import all brand models in `__init__.py` (gotcha #4) and `main.py`

### A3. L3 Gateway

- Create **new file** `L3_gateway/src/routes/brand.routes.ts` (not in `admin.routes.ts` which is 878+ lines). Mount as `router.use('/api/admin', brandRoutes)`.
- Proxy all brand endpoints above with `admin.brands.read` / `admin.brands.write` permissions
- **Multipart upload validation:** Whitelist MIME types. Reject `.svg` (XSS vector).
- Add `/brands` **and** `/email-builder` to S2S whitelist (gotcha #1)

### A4. L2 Frontend -- Brand Management

Replace mock data in marketing pages. Create `/admin/brand-management` with:

- **Brand list** (cards/grid with active pack version badge)
- **Brand pack editor** (the core UI):
  - **Tokens tab:** Color pickers for each color token, font family inputs with preview, spacing/radii scale editors
  - **Presets tab:** Visual preset editor per block type (button variants, heading styles, footer styles). Each preset shows a live preview using the current tokens.
  - **Config tab:** Sender info, legal footer, social links, default logo selector (from approved assets)
  - **Draft/Publish flow:** Edit a draft pack, preview changes, publish when ready
- **Asset library:** Upload area (drag-and-drop with MIME validation), gallery with SAS URLs, metadata editing (alt text, variant, approval status), filtering by type/category/tags
- **API client** in separate `lib/api/brands.ts`, re-exported from `client.ts`
- **Canonical types** in `lib/api/types.ts` (`Brand`, `BrandPack`, `BrandAsset`, `DesignTokens`, `ComponentPresets`, `BrandConfig`). Remove duplicate types from marketing pages.

### A5. Venue Brand Tagging

**Pre-requisite:** Extract venue-management sub-components (venue-form-dialog, venue-table, venue-manager-dialog) to get under 800-line ceiling.

Then: brand dropdown in venue create/edit, brand badge on rows. L4a: add `brand_id` to Venue model/schemas/service (fix both `VenueResponse` construction sites), `model_dump(exclude_unset=True)`, eager-load brand name.

---

## Part B: Email Builder

### B1. Database Changes (L5a)

Migration `docs/setup/alter-email-templates-add-builder.sql` (idempotent):

```sql
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('email.Templates') AND name = 'BodyJson')
    ALTER TABLE email.Templates ADD BodyJson NVARCHAR(MAX) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('email.TemplateVersions') AND name = 'BodyJson')
    ALTER TABLE email.TemplateVersions ADD BodyJson NVARCHAR(MAX) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('email.Templates') AND name = 'BrandPackId')
    ALTER TABLE email.Templates ADD BrandPackId UNIQUEIDENTIFIER NULL
        REFERENCES brands.BrandPacks(BrandPackId) ON DELETE SET NULL;
GO

IF OBJECT_ID('email.SavedSections', 'U') IS NULL
BEGIN
    CREATE TABLE email.SavedSections (
        SectionId    UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name         NVARCHAR(200) NOT NULL,
        Description  NVARCHAR(500) NULL,
        Category     NVARCHAR(50)  NULL,
        BodyJson     NVARCHAR(MAX) NOT NULL,
        BrandId      UNIQUEIDENTIFIER NULL REFERENCES brands.Brands(BrandId),
        ThumbnailUrl NVARCHAR(500) NULL,
        CreatedBy    NVARCHAR(200) NULL,
        CreatedAt    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO
```

Note: Templates pin to `BrandPackId` (a specific version), not `BrandId`. This means updating brand tokens requires explicitly upgrading templates to the new pack version. SavedSections reference `BrandId` (global to brand, not version-pinned).

### B2. L4a Backend Updates

- Add `body_json` and `brand_pack_id` to `EmailTemplate` + `EmailTemplateVersion` ORM models; add `SavedSection` model. Register in `__init__.py` (gotcha #4).
- Update Pydantic schemas: `body_json`, `brand_pack_id`, JSON validation, `expected_version` for optimistic concurrency
- **CRITICAL: Fix version archive** -- add `body_json=tpl.body_json` to the `EmailTemplateVersion` constructor
- **body_html / body_json consistency guard** -- updating `body_html` without `body_json` on a builder template sets `body_json = NULL`
- **Optimistic concurrency** -- `expected_version` check, 409 on mismatch
- **body_json validation** -- valid JSON, under 2MB
- New endpoints:
  - `POST /email-templates/upload-image` -- upload to blob, return blob path
  - `GET/POST/DELETE /email-builder/saved-sections` -- CRUD with pagination
  - `GET /api/public/email-assets/{asset_id}` -- permanent proxy for images in sent emails (302 redirect to SAS URL)

### B3. L3 Gateway Updates

- Image upload and saved sections routes in email.routes.ts
- Public email-assets proxy route (no auth)
- `/email-builder` in S2S whitelist

### B4. Frontend Dependencies

npm: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `@tiptap/react` + extensions, `juice`

### B5. Frontend -- Email Builder Application

#### Folder structure:

```
L2_frontend/src/app/admin/email-builder/
  page.tsx                  -- Main shell (<200 lines)
  types.ts                  -- EmailDocument, EmailNode, TokenRef, BlockStyles, etc.
  constants.ts              -- Email-safe CSS, default configs
  context/
    builder-context.tsx     -- Document state, active brand pack, selection, history
  blocks/
    registry.ts             -- Block type registry (string keys, forward-compatible)
    text.tsx, image.tsx, button.tsx, divider.tsx, spacer.tsx, heading.tsx,
    columns.tsx, section.tsx, footer.tsx, social.tsx, video.tsx, menu.tsx,
    repeater.tsx, conditional.tsx, variable-block.tsx, raw-html.tsx, preheader.tsx
  components/
    canvas.tsx              -- Renders EmailNode tree with token resolution
    top-toolbar.tsx         -- Undo/redo, device toggle, save, export, brand pack selector
    block-palette.tsx       -- Draggable block types
    layer-tree.tsx          -- Document structure tree
    saved-sections.tsx      -- Reusable saved sections
    style-inspector.tsx     -- Block properties: presets first, then limited overrides
    theme-panel.tsx         -- Template-level theme overrides
    variable-panel.tsx      -- Variable management
    brand-assets-panel.tsx  -- Browse approved brand images, apply theme
    preview-modal.tsx       -- Desktop/mobile preview with resolved tokens
    block-wrapper.tsx       -- Selection, hover, drag handle
    color-picker.tsx        -- Restricted to brand palette when brand is active
    preset-picker.tsx       -- Pick from approved component presets (button variants etc.)
  engine/
    token-resolver.ts       -- Resolves token refs against brand pack tokens
    renderer.ts             -- Resolve tokens -> table-based email HTML with inline CSS
    validator.ts            -- Links, images, variables, nesting depth, unresolved tokens
    exporter.ts             -- HTML + JSON export
    variables.ts            -- Shared utils extracted from email-templates/page.tsx
  hooks/
    use-builder.ts, use-selection.ts, use-history.ts, use-responsive.ts
    use-tokens.ts           -- Token resolution hook (brand pack -> resolved styles)
  utils/
    email-safe-css.ts, responsive.ts, defaults.ts
```

#### Core Data Model (types.ts):

**Token reference system:**

```typescript
// A style value is either a raw CSS value or a token reference
type StyleValue = string  // "color.primary" | "#0033FF" | "spacing.md" | "16px"

// Token references follow dot notation: category.key[.subkey]
// The resolver checks if a value matches a known token path and resolves it
```

- **EmailDocument**: `metadata`, `brandPackId?`, `themeOverrides?`, `variables`, `preheader`, `body: EmailNode[]`, `settings`
- **EmailNode**: `id`, `type` (string), `props`, `styles: Record<string, StyleValue>`, `preset?` (name of component preset used), `children?`, `condition?`, `responsiveOverrides?`
- **DesignTokens**: `colors`, `typography`, `spacing`, `radii`, `borders` -- matches `TokensJson` structure
- **ComponentPresets**: `button`, `heading`, `footer`, etc. -- matches `ComponentPresetsJson`
- **BlockDefinition**: `type`, `label`, `icon`, `category`, `defaultProps`, `defaultStyles`, `availablePresets`, `render`, `inspector`, `validate`, `toHTML`, `canHaveChildren`, `allowedChildren`

When a block has a `preset` set (e.g., `"primary"` for a button), the style inspector shows the preset's values as the baseline. Local overrides layer on top. The inspector visually distinguishes "from preset" vs "locally overridden."

#### Token Resolution Engine (engine/token-resolver.ts):

```
Input:  StyleValue ("color.primary") + DesignTokens
Output: Resolved CSS value ("#0033FF")

Resolution order:
1. Check if value matches dot-notation pattern (category.key.subkey)
2. Look up in DesignTokens
3. If found -> return resolved value
4. If not found -> return value as-is (treat as raw CSS)
```

This makes the system forward-compatible: unknown tokens pass through as literals, existing tokens resolve to brand values. The validator flags unresolved tokens as warnings (not errors).

#### Rendering Engine (renderer.ts):

1. Load brand pack for the template (by `brandPackId`)
2. Resolve all token references in block styles to concrete CSS values
3. Apply component presets, then template theme overrides, then local overrides
4. Generate email-safe HTML: `<table>/<tr>/<td>` layout, inline styles via `juice`, `<!--[if mso]>` conditionals, image `width`/`height` attributes, `target="_blank"` on links
5. Preserve `{{variable_name}}` placeholders for server-side rendering at send time
6. Use permanent proxy URLs for images, not SAS URLs
7. Always return at least `<html><body></body></html>` for empty documents

### B6. Integration: Email Builder <-> Existing System

- Uses the **existing `emailTemplatesApi`** (extended with `body_json` and `brand_pack_id`), NOT a parallel CRUD API
- Templates with `body_json` open in builder; without -> legacy raw HTML editor
- On save: client-side resolve tokens + render `body_html`, save both `body_json` and `body_html` along with `brand_pack_id`. Workers use `body_html` only, never interpret `body_json` or resolve tokens.
- Brand pack is NEVER required to save/render. Without a brand pack, tokens pass through unresolved (raw CSS values work fine). Brand panel degrades gracefully.

---

## Permissions

- `admin.brands.read` -- view brands, packs, and assets
- `admin.brands.write` -- create/edit brands, manage packs, upload/delete assets
- Permissions SQL seed script: `docs/setup/create-brands-permissions.sql`

---

## Admin Dashboard Update

- "Brand Management" tile (`admin.brands.read`)
- Replace "Email Templates" tile with "Email Builder" tile pointing to `/admin/email-builder`

---

## Deferred Features

- **MJML export**: Table-based HTML export covers all email clients
- **ESP adapters**: Not needed while using Graph API
- **A/B variant testing**: Needs analytics infrastructure
- **Template approval workflows**: Separate workflow engine
- **Real-time collaborative editing**: WebSocket/CRDT
- **AI content suggestions**: Future Foundry agent
- **Dynamic data source connections**: Manual sample data for now
- **Analytics/tracking pixel**: Future tracking service
- **Full plugin API**: Third-party block types
- **Font upload and management**: Custom web font hosting
- **Advanced responsive breakpoints**: Desktop/mobile toggle only
- **Import from URL / paste HTML**: HTML -> document model conversion
- **Per-brand template presets**: Templates tagged by brand as saved sections (partial coverage exists)
- **Seasonal brand variants**: Future extension to brand pack system
- **Brand pack diffing/rollback UI**: Version comparison view

---

## Bulletproofing (consolidated from 3-lens review)

### Critical: Image URLs in Sent Emails

SAS URLs expire. Images in sent emails use a **permanent proxy**: `GET /api/public/email-assets/{asset_id}` (unauthenticated, 302 redirect to SAS). Builder preview uses short-lived SAS.

### Critical: Version Archive Must Include body_json

The `EmailTemplateVersion` archive constructor must include `body_json`. Without this, version history is broken for builder templates.

### Critical: Brand Pack Publish Must Be Atomic

Publishing a new brand pack version must atomically archive the previous published version. Use a single transaction: `UPDATE SET Status='archived' WHERE BrandId=X AND Status='published'; UPDATE SET Status='published', PublishedAt=NOW() WHERE BrandPackId=Y`.

### High: Deployment Order

**L5a (migrations) -> L4a -> L3 -> L2**. All SQL idempotent. Brands blob container pre-created. `L5F_BLOB_CONTAINER_BRANDS` in `app-services.env`.

### High: Gotchas Checklist


| #   | Gotcha                 | Action                                                                  |
| --- | ---------------------- | ----------------------------------------------------------------------- |
| 1   | S2S whitelist          | Add `/brands` and `/email-builder` to `base-client.ts`                  |
| 2   | Schema drift           | All migrations idempotent with IF NOT EXISTS                            |
| 4   | Model exports          | Re-export Brand, BrandPack, BrandAsset, SavedSection from `__init__.py` |
| 6   | Permissions            | Seed `admin.brands.read` / `admin.brands.write`                         |
| 7   | Env vars               | `L5F_BLOB_CONTAINER_BRANDS` in app-services.env                         |
| 12  | Blob container         | Create `brands` container in Azure                                      |
| 15  | Blob not transactional | Write DB row before blob upload                                         |
| 16  | Short-lived sessions   | Don't hold DB session during blob upload                                |
| 17  | Deterministic paths    | `brands/{slug}/{type}/{asset_id}_{filename}`                            |
| 22  | Devlog                 | Create devlog entry                                                     |
| NEW | Doc routes             | Update endpoint-usage-map.md and routing-matrix.md with new routes      |


### Medium: Optimistic Concurrency

`expected_version` on template updates; 409 on mismatch.

### Medium: Variable Utility Deduplication

Extract `parseVariableSchema`/`serializeVariableSchema`/`extractVariablesFromText` to `lib/utils/email-variables.ts`.

### Medium: Brand Type Consolidation

Define `Brand`, `BrandPack`, `BrandAsset` once in `lib/api/types.ts`. Remove inline types from marketing pages.

### Design Decision: Tokens in JSON vs Fixed Columns

Design tokens are stored as JSON (`TokensJson` in `brands.BrandPacks`) not as fixed columns. This is the right choice for a token system: tokens are extensible by nature (adding a new color doesn't require a migration), they're versioned with the pack, and the schema is validated by Pydantic on write. The trade-off is that individual token values are not SQL-queryable, but querying individual tokens is not a use case -- the full pack is always loaded as a unit.