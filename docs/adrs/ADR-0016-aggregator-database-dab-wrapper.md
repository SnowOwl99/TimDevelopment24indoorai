# ADR-0016: Aggregator Database API via Data API Builder

## Status

**Superseded by [ADR-0017](ADR-0017-aggregator-api-custom-sql-replacement.md)**

## Context

The platform architecture designates L6 as the upstream layer, containing external data sources accessed exclusively through L4b (Data Access Service). One key L6 source is the **Chief IT Aggregator Database** — an MSSQL database maintained by Chief IT that contains analytics and reporting data (product sales, detail breakdowns, hourly metrics).

Originally, Chief IT was expected to deliver a REST API on top of this database. Due to delivery delays, we need an alternative approach to unblock downstream development while preserving all architectural boundaries.

## Decision

We will deploy **Microsoft Data API Builder (DAB)** as a self-managed, config-only REST API wrapper around the Chief IT Aggregator Database. DAB generates REST endpoints from a single JSON configuration file with zero application code.

### Placement in Architecture

DAB runs as a separate container within the L6 boundary. It does **not** change any routing rules:

- L4b remains the sole service that calls DAB (same as Nostradamus and Bureau de Wit)
- L4a, L5d, and L3 continue to access aggregator data through L4b
- DAB is not publicly exposed; it runs on internal-only ingress

### Data Flow

```
L4b Data Access  →  DAB Container (REST)  →  Aggregator DB (Chief IT MSSQL)
```

This is the same pattern as:

```
L4b Data Access  →  Nostradamus BI API  →  Nostradamus DB
L4b Data Access  →  Bureau de Wit API   →  Bureau de Wit DB
```

### Implementation

- **DAB configuration**: `L6_aggregator_api/dab-config.json` defines entity-to-table mappings
- **L4b client**: `app/clients/aggregator_db.py` — new `AggregatorDbClient` (httpx-based, same pattern as Bureau de Wit)
- **L4b router**: `app/api/aggregator_db.py` — S2S-protected endpoints under `/aggregator/*`
- **L4b config**: `AGGREGATOR_DB_API_URL` environment variable
- **Hosting**: Azure Container Apps (production), Docker Compose (development)
- **Connection string**: Read-only MSSQL credentials stored in Azure Key Vault (production) or `env/dev/aggregator-api.env` (development)

### Initial Entities

| Entity | Source Table | REST Path |
|---|---|---|
| product-detail-daily | analytics.DnaReportProductDetailDaily | `/api/product-detail-daily` |
| product-sales-daily | analytics.DnaReportProductSalesDaily | `/api/product-sales-daily` |
| product-sales-hourly | analytics.DnaReportProductSalesHourly | `/api/product-sales-hourly` |

All entities are read-only. DAB provides OData-style filtering, sorting, field selection, and pagination out of the box.

### Security

- **Network isolation**: DAB runs inside the VNet with internal-only ingress
- **Read-only access**: Database connection uses a read-only account; DAB config only permits `read` actions
- **L4b mediation**: All consumers go through L4b's S2S-authenticated endpoints
- **No credential exposure**: Connection string stored in env vars / Key Vault

## Consequences

### Positive

- Unblocks development without waiting for Chief IT API delivery
- Zero application code — entire API is a single JSON config file
- Full SAD/routing compliance — no architectural changes needed
- Easy to add new tables (edit config, rebuild container)
- OData query support (filter, sort, select, paginate) for free
- Can be replaced transparently if Chief IT delivers their own API later

### Negative

- Additional container to maintain and deploy
- DAB version upgrades need testing against our config
- Limited to CRUD operations DAB supports (no custom transformations at this layer)

### Risks

- **Schema changes**: If Chief IT modifies table schemas, DAB config must be updated
- **Performance**: DAB adds a network hop between L4b and the database; mitigated by DAB's built-in caching and the fact that L4b already adds caching

### Mitigations

- DAB health check endpoint (`/health`) integrated into ACA monitoring
- Config changes are simple JSON edits with container rebuild
- If Chief IT delivers their API, we can swap `AGGREGATOR_DB_API_URL` to point at their service with minimal L4b changes

## References

- [Microsoft Data API Builder documentation](https://learn.microsoft.com/en-us/azure/data-api-builder/overview)
- SAD.md Section 4.3 (L4b responsibilities), Section 6 (L6 upstream)
- Routing Policy Section 7 (upstream routing)
- ADR-0006 (dashboard data flow architecture)
