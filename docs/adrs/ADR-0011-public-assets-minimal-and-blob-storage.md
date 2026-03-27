# ADR-0011: Keep `public/` minimal and move non-core media to blob storage

## Status

Accepted

## Context

The frontend previously contained a large set of brand and campaign assets directly under `L2_frontend/public/` (images, videos, social media files, and other media).

This created practical issues:

1. **Build memory pressure:** Large static asset sets increase memory requirements during build and packaging.
2. **Slower pipelines:** CI/CD jobs take longer when processing and shipping large media trees.
3. **Repository bloat:** Clone/fetch operations become heavier and slower.
4. **Poor separation of concerns:** Application code and large media content are mixed in one artifact.

For go-live and ongoing operations, we need predictable build performance and a clean separation between code and media storage.

## Decision

We adopt a **minimal `public/` policy** in `L2_frontend`:

- Keep only essential website assets that must ship with the frontend bundle.
- At this moment, only the two core 24Indoor logos are retained:
  - `24INDOOR LOGO 1.png`
  - `24INDOOR LOGO WIT.png`
- Remove non-core media from the repository.
- Store brand/campaign media in external blob storage (or equivalent media storage) and load it by URL at runtime.

This policy is documented in:

- `L2_frontend/public/README.md`

## Consequences

### Positive

- **Lower build memory usage** and fewer build-time resource spikes.
- **Faster CI/CD** due to smaller artifacts and less file processing.
- **Smaller repository footprint** and improved developer onboarding/clone performance.
- **Clear ownership boundary**: code in git, large media in blob storage.

### Negative

- Runtime media now depends on external storage availability and permissions.
- Additional operational setup is required (storage accounts, URLs, caching/CDN, access model).

### Risks and mitigations

- **Risk:** Broken links when media is moved or renamed.
  - **Mitigation:** Use stable asset identifiers and managed URL generation/versioning.
- **Risk:** Latency when loading media from remote storage.
  - **Mitigation:** Use CDN/caching and optimized image delivery.

## Implementation Notes

- Existing route-level pages that depended on embedded media should be migrated to blob-backed references.
- New non-core media must not be added to `L2_frontend/public/`.
- If an exception is needed for a small core visual asset, it must be explicitly justified in review.

