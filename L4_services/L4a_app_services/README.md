# L4a App Services

Core business logic and orchestration service.

## Development

```bash
pip install -e .
uvicorn app.main:app --reload --port 8010
```

The service will be available at http://localhost:8010.

## Structure

- `app/main.py` - FastAPI application entry point
- `app/api/` - Routers/controllers
- `app/core/` - Settings, dependencies, auth context verification
- `app/domain/` - Domain logic (rules, KPI defs, permissions)
- `app/services/` - Orchestration layer (jobs, exports, rules)
- `app/db/` - Models, repositories, migrations hooks
- `app/integrations/` - Email, files, etc (internal)
- `app/jobs/` - Enqueue + job status helpers

## Clean Import Flow

```
api → services → domain → db
```

## Environment Variables

See `env/dev/app-services.env` for local development configuration.

The app loads env values from either:

- **`L4_services/L4a_app_services/.env`** (preferred for local; create this file if it doesn’t exist), or
- **`env/dev/app-services.env`** (project-level dev env file at repo root)

### Where to set the blob storage (L5f) connection string

**Where to put it:** Use the same env file L4a reads at runtime. For local development, create **`L4_services/L4a_app_services/.env`** (this path is gitignored) and add the variables below. Alternatively use **`env/dev/app-services.env`** at the project root.

Add:

```env
L5F_BLOB_CONNECTION_STRING=DefaultEndpointsProtocol=https;AccountName=<your-account>;AccountKey=<your-key>;EndpointSuffix=core.windows.net
L5F_BLOB_CONTAINER_FACILITIES=facilities-ticket-images
L5F_BLOB_SAS_TTL_MINUTES=10
```

- **`L5F_BLOB_CONNECTION_STRING`** – (required for attachments) Azure Storage Account connection string from the portal (Storage account → Access keys → Connection string).
- **`L5F_BLOB_CONTAINER_FACILITIES`** – Blob container name for facilities ticket attachments (default: `facilities-ticket-images`). Create a **private** container with this name. Other containers can be added later with their own env vars (e.g. `L5F_BLOB_CONTAINER_*`).
- **`L5F_BLOB_SAS_TTL_MINUTES`** – Lifetime in minutes for read-only URLs shown in the UI (default: `10`).

Without `L5F_BLOB_CONNECTION_STRING`, info-request and material-order image uploads are disabled; the rest of the app runs normally.

## Health Endpoint

- `GET /health` - Health check endpoint

## Dependencies

- Application Database (MSSQL)
- Redis (caching)
- Azure Service Bus (job queue)

