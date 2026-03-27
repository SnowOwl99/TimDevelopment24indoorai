# L4c Audit Viewer

Audit log viewing and querying service.

## Development

```bash
pip install -e .
uvicorn app.main:app --reload --port 8002
```

The service will be available at http://localhost:8002.

## Structure

- `app/main.py` - FastAPI application entry point
- `app/api/` - API endpoints
- `app/core/` - Config, strict role gating, identity verification
- `app/queries/` - Query builders + pagination
- `app/redaction/` - Redaction policies
- `app/db/` - Audit DB access layer (RO)

## Clean Import Flow

```
api → queries/redaction → db
```

## Environment Variables

See `env/dev/audit-viewer.env` for local development configuration.

## Health Endpoint

- `GET /health` - Health check endpoint

## Dependencies

- Audit Database (MSSQL, read-only)

