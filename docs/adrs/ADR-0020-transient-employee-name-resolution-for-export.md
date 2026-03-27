# ADR-0020: Transient Employee Name Resolution for Export

## Status

Accepted

## Context

The Staff Insights compliance dashboard allows users to export employee compliance data to Excel. For privacy compliance, employee names are not stored in the application database — only source keys (IDs) and personnel numbers are persisted. However, exported spreadsheets are significantly more useful when they include employee names.

The source of truth for employee names is Nostradamus (external BI API). The challenge is to include names in the export without violating the data minimization principle — names must not be persisted by our platform.

## Decision

Implement a dedicated, export-scoped POST endpoint that resolves employee source keys to display names transiently:

| Layer | Path | Method |
|-------|------|--------|
| L4a | `/workforce/employees/resolve-export-names` | POST |
| L3 | `/api/workforce/employees/resolve-export-names` | POST |

### Data flow

1. Frontend collects source keys from the compliance employee list
2. Frontend sends `POST { source_keys: [...] }` to the gateway
3. L3 → L4a → L4b fetches the full Nostradamus staff list
4. L4a builds an internal lookup, filters to only the requested keys
5. L4a returns `{ names: { "key": { first_name, insertion, last_name } } }`
6. Frontend merges names into the XLSX workbook in browser memory
7. No names are stored server-side at any point

### Privacy guardrails

| Concern | Mitigation |
|---------|------------|
| **Logging PII** | All layers log only counts (requested, resolved, unresolved) — never name values |
| **Response scope** | Only requested keys are returned; full Nostradamus list never leaves L4a |
| **Caching** | No server-side caching of names |
| **Endpoint scope** | Named `resolve-export-names` to signal export-only purpose and discourage reuse as generic PII API |
| **Batch size** | Max 1 000 source keys per request (enforced in schema + handler + gateway) |
| **POST method** | Prevents source keys from appearing in URL query strings, proxy logs, or browser history |
| **Return shape** | Minimal: only `first_name`, `insertion`, `last_name` — no card IDs, HR attributes, or other fields |
| **Client-side generation** | XLSX is built in the browser; no server-side file with names is ever created |

### What "not persisted" means precisely

Names exist transiently in:
- Nostradamus HTTP response in L4b/L4a process memory
- L4a response body in transit
- Browser memory during XLSX generation

Names are **not** persisted in:
- Application database
- Server-side files or blob storage
- Server logs or APM telemetry
- Any cache layer

This is an acceptable operational footprint. The design intent is: *names are processed transiently for export generation and are not persisted by our platform.*

## Consequences

### Positive

- Compliance exports include employee names without violating data minimization
- No schema changes or new database columns needed
- Privacy-by-design: the architecture makes it structurally difficult to accidentally persist names
- Export-scoped naming prevents endpoint sprawl into a generic PII service

### Trade-offs

- Each export triggers a full Nostradamus staff fetch (all employees, not just requested) — acceptable for the current staff size (~500) but should be monitored
- If Nostradamus is unreachable, the export proceeds without names (graceful degradation)
- Client-side XLSX generation means large exports are bounded by browser memory — acceptable for normal HR/workforce export sizes

## Related

- ADR-0006 (Dashboard Data Flow Architecture)
- ADR-0019 (Daily Batch Endpoints for Matrix Dashboards)
