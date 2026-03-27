# Data Pull API Contract (L3 Public)

Derived from:

- `L3_gateway/src/routes/data-pull.routes.ts`
- `L4_services/L4a_app_services/app/api/v1/internal/data_pull.py`

## Contract Scope

- Public route base: `/api/data-pull/*` (L3)
- Authentication: session required (`sessionAuth`)
- Domain: file-based data ingestion (budget/prognosis Excel upload)

## Endpoint Catalog

| L3 Route | Method | Permission | Purpose | L4 route |
|---|---|---|---|---|
| `/api/data-pull/budget-prognosis/upload` | POST | `data-pull.manage` | Upload budget/prognosis Excel file | `/internal/data-pull/budget-prognosis/upload` |
| `/api/data-pull/budget-prognosis/status` | GET | `data-pull.read` | Check processing status of last upload | `/internal/data-pull/budget-prognosis/status` |
| `/api/data-pull/budget-prognosis/sheet-names` | GET | `data-pull.read` | List available sheet names from uploaded file | `/internal/data-pull/budget-prognosis/sheet-names` |

## Request Details

### Upload

- `POST /api/data-pull/budget-prognosis/upload`
- Content-Type: `multipart/form-data`
- Body: Excel file (`.xlsx`)
- L3 validates file presence and forwards to L4a

### Status

- `GET /api/data-pull/budget-prognosis/status`
- Returns processing state of the most recent upload

### Sheet Names

- `GET /api/data-pull/budget-prognosis/sheet-names`
- Returns list of worksheet names available in the uploaded file

## Common Error Contract

- `400`: missing file or invalid format
- `401`: missing/invalid session
- `403`: missing required permission
- `500`: processing or internal error

## SAD/ADR Alignment

- L2 reaches data-pull only through L3 `/api/data-pull/*`.
- L3 enforces auth + permission before forwarding.
- L4a handles file processing and storage.
