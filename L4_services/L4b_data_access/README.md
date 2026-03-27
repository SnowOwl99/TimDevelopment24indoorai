# L4b Data Access

External data integration and normalization service.

## Development

```bash
pip install -e .
uvicorn app.main:app --reload --port 8001
```

The service will be available at http://localhost:8001.

## Structure

- `app/main.py` - FastAPI application entry point
- `app/api/` - API endpoints
- `app/core/` - Config, identity-context verification
- `app/clients/` - Chief IT API client + retry/circuit breaker
- `app/normalization/` - Raw -> canonical internal schemas
- `app/cache/` - Redis cache keys/TTL policies
- `app/limits/` - Allowlists, quotas, safeguards

## Clean Import Flow

```
api → normalization/services → clients/cache
```

## Environment Variables

See `env/dev/data-access.env` for local development configuration.

## Health Endpoint

- `GET /health` - Health check endpoint

## Dependencies

- Chief IT API (external)
- Redis (caching)

