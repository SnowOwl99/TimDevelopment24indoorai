# ADR-0017: Replace DAB with Custom SQL Aggregator API

## Status

**Accepted** — Supersedes [ADR-0016](ADR-0016-aggregator-database-dab-wrapper.md)

## Context

ADR-0016 introduced Microsoft Data API Builder (DAB) as a zero-code REST wrapper around the Chief IT Aggregator Database. In practice, DAB proved non-viable at our data scale:

- **Pathological ORDER BY**: DAB auto-generates `ORDER BY` across all key-fields for pagination. With 7-column composite keys on tables exceeding 1M rows, even `$first=1` queries timed out after 120+ seconds.
- **Date filtering limitations**: OData `$filter` over SQL Server `date` columns was unreliable in our setup, forcing Python-side date filtering via full pagination.
- **No DISTINCT support**: Fetching a unique venue list required paging through the entire table and deduplicating in Python (~200+ pages, ~5 minutes).
- **ARM64 compatibility**: The official DAB Docker image is amd64-only; running under QEMU on ARM64 dev machines caused crashes (SIGABRT, segfaults).

These are observed limitations in our specific setup (table sizes, column types, composite keys), not necessarily universal DAB constraints.

## Decision

Replace DAB with a **custom FastAPI service** in L6 that queries the Aggregator Database directly via **SQLAlchemy + pyodbc** (ODBC Driver 18 for SQL Server).

### Key Design Choices

**SQL Query Engine:**
- SQLAlchemy Engine with `mssql+pyodbc` dialect for explicit connection pool control (`pool_size`, `max_overflow`, `pool_pre_ping`, `pool_recycle`)
- Raw SQL via `text()` with `:named` parameters — not the ORM
- Dynamic WHERE clause construction (append-only, never `IS NULL OR` anti-patterns)
- `STRING_SPLIT` for venue code filtering (stable query text, better plan caching)
- Sync route handlers (`def`, not `async def`) to avoid blocking the event loop

**Endpoint Structure:**
- Reference data: `/venues/distinct` (SELECT DISTINCT, sub-second)
- Aggregated endpoints: `/revenue/daily`, `/revenue/hourly`, `/revenue/by-venue`, `/revenue/comparison`, `/revenue/daily-by-category`, `/products/top` — server-side GROUP BY, returning summary rows instead of raw detail
- Raw data: `/raw/sales-daily`, `/raw/sales-hourly`, `/raw/product-detail` — paginated with hard caps (page max 50, page_size max 10K, date range max 31 days)

**Security — Dedicated L6 Guard Layer:**
- Separate `L6_API_SECRET` (minimum 64 characters, independent of `INTERNAL_S2S_SECRET`)
- Dedicated `X-L6-Token` header (distinct from `X-Internal-Token`)
- HMAC-SHA256 signature covers `{caller}:{timestamp}:{method}:{path}:{canonical_query}` — prevents token replay across endpoints
- Clock skew window: ±90 seconds
- Only `l4b-data-access` accepted as caller (hardcoded)
- mTLS enforced at ingress/edge in production (Nginx/Envoy/ACA), not in-app

**Caching (L4b → L5b Redis):**
- Per SAD Section 5.3 and Routing Policy 4.3
- Cache key: `l6:v1:aggregator:{endpoint}:{hash_of_canonical_params}` — versioned prefix, canonicalized params
- TTL: venues 1 hour, aggregated 15 minutes, raw uncached
- `?refresh=true` bypasses cache

**Extension Architecture:**
- Sidecar HTTP containers for future Rust/C# compute modules (not in-process plugins)
- Separate scaling, failure isolation, language freedom
- Interface contract documented; no compiled modules built initially

### Placement in Architecture

Unchanged from ADR-0016:
- L4b remains the sole service that calls L6
- L4a, L5d, and L3 access aggregator data through L4b
- L6 is not publicly exposed; internal-only ingress

### Data Flow

```
L3/L4a/L5d  →  L4b (S2S auth, Redis cache, venue mapping)  →  L6 Custom API (L6 HMAC auth)  →  Aggregator DB
```

## Consequences

### Positive

- Sub-second queries on operations that previously timed out (120s+)
- Full control over SQL: sargable queries, server-side aggregation, DISTINCT
- Explicit connection pool management via SQLAlchemy
- Native ARM64 support (Python, no QEMU)
- Dedicated security layer stronger than general S2S auth
- Extension architecture for future compiled modules

### Negative

- More code to maintain vs zero-code DAB (~500 lines of Python)
- Must manually update column whitelists if Chief IT modifies table schemas
- SQLAlchemy + pyodbc + ODBC Driver 18 adds Docker image size (~200MB)

### Risks

- **Schema changes**: If Chief IT modifies table schemas, queries and Pydantic models must be updated
- **Connection exhaustion**: Mitigated by SQLAlchemy pool limits and Uvicorn worker count control

### Mitigations

- Health endpoint tests DB connectivity
- Column whitelists prevent silent breakage on schema changes (unknown columns rejected, not silently ignored)
- Pool configuration is externalized via environment variables
- If Chief IT delivers their own API, `AGGREGATOR_API_URL` can be repointed with L4b client changes only

## References

- [ADR-0016](ADR-0016-aggregator-database-dab-wrapper.md) (superseded predecessor)
- SAD.md Section 4.3 (L4b responsibilities), Section 5.3 (L5b caching), Section 6 (L6 upstream)
- Routing Policy Section 3.2 (upstream isolation), Section 4.3 (cache-only upstream read)
- [Inter-Service Auth](../architecture/security-identity-access/inter-service-auth.md)
- ADR-0006 (dashboard data flow architecture)
