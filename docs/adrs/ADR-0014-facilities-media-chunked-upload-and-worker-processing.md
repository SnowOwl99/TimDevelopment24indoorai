# ADR-0014: Facilities Media Chunked Upload + Worker Processing

## Status

Accepted

## Context

Facilities ticketing now needs to support high-volume binary traffic (images, documents, and video) for:

- ticket submission evidence
- information-request question attachments
- information-request answer attachments

Prior direct attachment patterns (JSON/base64 payloads and single-request upload paths) do not scale for large media and increase risk of payload size failures, memory spikes, and weak resumability.

At the same time, the architecture must preserve SAD principles:

- least access by design
- L3 as public choke point
- L4a as the only direct storage boundary to L5f
- async processing for heavy work

## Decision

We standardize facilities media handling on a chunked upload and async processing architecture:

1. L2 uploads media through L3/L4 using upload sessions (`/media/upload-sessions`) and chunk parts (`/parts/{partNo}`), then finalizes with `/complete`.
2. L4a is the only service with direct L5f Blob access. L2 and L3 never receive storage credentials.
3. Ticket and info-request business APIs link uploaded media via `media_asset_ids` (not raw binary payloads).
4. Media content delivery remains proxied and scoped (`L5f -> L4a -> L3 -> L2`) with `Range` support.
5. A dedicated media worker path is added for heavy/background processing (scan/probe/thumbnail/transcode family jobs).
6. Job Control capacity monitoring includes worker load, busy/available workers, running task types, and load-under-time metrics.

## Why an Additional Worker

We introduce an additional worker responsibility for media because:

- media processing is CPU/IO heavy and should not block request paths
- upload completion must stay fast and deterministic
- scan/probe/derivative generation can be retried independently
- operational visibility improves when media workload is isolated and measurable

This aligns with SAD asynchronous execution and keeps L4 request latency stable.

## Consequences

### Positive

- reliable large-file uploads with resumable chunking
- lower API memory pressure versus base64-heavy request bodies
- better fault tolerance via part-level retries
- clear data ownership model (`media_asset_ids` linkage)
- stronger observability in Job Control for capacity planning

### Trade-offs

- more API surface area and lifecycle states to manage
- additional tables and cleanup paths (session/parts lifecycle)
- worker orchestration complexity for media processing stages

## Security and Scope

- RBAC and venue scoping remain enforced at L3 and L4.
- Upload sessions and completion are bound to scoped venues and acting user.
- Blob access remains private; no direct frontend storage credentials.

## Implementation Notes

- Upload sessions: active/completed/aborted/expired lifecycle
- Chunk integrity: checksum support per-part/final asset
- Media linkage: business APIs accept `media_asset_ids`
- Worker metrics surfaced via Job Control capacity worker endpoint

## Related

- SAD (L3 choke point, L4 storage boundary, async heavy work)
- ADR-0008 (worker efficiency strategy)
- ADR-0011 (blob storage boundary)
