# Public Assets Policy

This directory is intentionally minimal.

## Current Scope

Only core website assets that must be bundled with the frontend are kept in `public/`:

- `24INDOOR LOGO 1.png` - primary dark 24Indoor logo
- `24INDOOR LOGO WIT.png` - primary white 24Indoor logo

## Why This Policy Exists

Large media libraries in the repository (images, videos, social assets, fonts, campaign files) increase:

- build memory usage,
- CI/CD runtime,
- repository size and clone time.

To keep builds stable and fast, brand/event media is not stored in this codebase.

## Source of Truth for Non-Core Media

All non-core assets will be managed externally (blob storage / media storage service) and referenced by URL at runtime.

Examples of assets that belong in external storage:

- brand image banks,
- campaign graphics and videos,
- downloadable media packs,
- non-essential brand resources.

## Guardrails

Do not add large asset folders under `public/`.

Add files to `public/` only when all conditions are true:

1. The asset is required for baseline website rendering (for example, the primary site logo).
2. It cannot reasonably be loaded from external storage at runtime.
3. The file size is small and build impact is negligible.

## Related Decision Record

See `docs/adrs/ADR-0011-public-assets-minimal-and-blob-storage.md`.
