# L6 Aggregator API

Custom SQL query service for the Chief IT Aggregator Database. Replaces the Data API Builder (DAB) wrapper per [ADR-0017](../docs/adrs/ADR-0017-aggregator-api-custom-sql-replacement.md).

## Architecture

```
L4b Data Access  ──(X-L6-Token / HMAC)──►  L6 Aggregator API  ──(pyodbc/ODBC 18)──►  Aggregator DB
```

- **Runtime**: Python 3.13, FastAPI, Uvicorn
- **DB Driver**: SQLAlchemy Engine with pyodbc + ODBC Driver 18 for SQL Server
- **Auth**: Dedicated X-L6-Token HMAC guard (separate from INTERNAL_S2S_SECRET)
- **Docs**: /docs endpoint available when L6_DEBUG=true

## Endpoints

### Public (no auth)
| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | DB connectivity check |

### Protected (X-L6-Token required)

**Reference Data:**
| Method | Path | Description |
|--------|------|-------------|
| GET | `/venues/distinct` | Unique venues (SELECT DISTINCT, sub-second) |

**Aggregated Data (server-side GROUP BY):**
| Method | Path | Description |
|--------|------|-------------|
| GET | `/revenue/daily` | Daily revenue per venue |
| GET | `/revenue/daily-by-category` | Daily revenue per venue + category |
| GET | `/revenue/by-venue` | Total revenue per venue over date range |
| GET | `/revenue/comparison` | Period-over-period comparison |
| GET | `/revenue/hourly` | Hourly revenue per venue |
| GET | `/products/top` | Top N products by revenue |

**Raw Data (paginated, max 31-day range):**
| Method | Path | Description |
|--------|------|-------------|
| GET | `/raw/sales-daily` | Raw sales-daily rows |
| GET | `/raw/sales-hourly` | Raw sales-hourly rows |
| GET | `/raw/product-detail` | Raw product-detail rows |

### Common Query Parameters

| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `date_from` | string | Yes | Start date (YYYY-MM-DD) |
| `date_to` | string | Yes | End date (YYYY-MM-DD) |
| `venue_codes` | string | No | Comma-separated venue codes (max 200) |
| `country` | string | No | Country code filter |
| `ownership` | string | No | Venue ownership filter |
| `main_category` | string | No | Main category filter |

## Development

### Running locally

```bash
# Build and start
cd L6_aggregator_api
docker compose up --build

# Test health
curl http://localhost:5001/health

# Swagger docs (when L6_DEBUG=true)
open http://localhost:5001/docs
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `AGGREGATOR_DB_CONNECTION_STRING` | ADO.NET connection string | (required) |
| `L6_API_SECRET` | HMAC secret (min 64 chars in prod) | (required) |
| `L6_ALLOWED_CALLER` | Accepted caller ID | `l4b-data-access` |
| `L6_DB_POOL_SIZE` | SQLAlchemy pool size | `5` |
| `L6_DB_MAX_OVERFLOW` | Max overflow connections | `5` |
| `L6_DB_POOL_RECYCLE` | Connection recycle time (seconds) | `3600` |
| `L6_DEBUG` | Enable /docs and debug logging | `false` |

### Exporting the OpenAPI Spec

```bash
cd L6_aggregator_api
pip install pyyaml  # optional, for YAML output
python scripts/export_openapi.py > openapi.yaml
```

## Extensions

See [app/extensions/README.md](app/extensions/README.md) for the sidecar compute module architecture.
