# Contract Register API Contract (L3 Public Product API)

Derived from:

- `L3_gateway/src/routes/contracts.routes.ts`
- `L4_services/L4a_app_services/app/api/v1/contracts.py`
- `L4_services/L4a_app_services/app/services/contracts/contract_service.py`

## Contract Scope

- Domain: Contract Register & Management
- Public route base: `/api/contracts/*` (L3)
- L4a handler: `app/api/v1/contracts.py`
- L4a service: `app/services/contracts/contract_service.py`
- Database schema: `contracts` (6 tables)
- Blob storage: `contracts` (PDFs), `contracts-processed` (DI extraction JSON)
- Authentication: session required (`sessionAuth`)
- Permissions:
  - read operations: `contracts.read`
  - mutating operations: `contracts.write`

## Endpoint Catalog

| # | L3 Route | Method | Permission | Purpose | L4 Route |
|---|----------|--------|------------|---------|----------|
| 1 | `/api/contracts` | POST | `contracts.write` | Upload contract (multipart: file + title + description) | `/contracts` |
| 2 | `/api/contracts` | GET | `contracts.read` | List contracts (filters: status, renewal_type, expiring_before, search, limit, offset) | `/contracts` |
| 3 | `/api/contracts/:id` | GET | `contracts.read` | Get contract detail with parties and notes | `/contracts/:id` |
| 4 | `/api/contracts/:id` | PATCH | `contracts.write` | Update/correct contract fields | `/contracts/:id` |
| 5 | `/api/contracts/:id` | DELETE | `contracts.write` | Soft delete contract | `/contracts/:id` |
| 6 | `/api/contracts/:id/restore` | POST | `contracts.write` | Restore soft-deleted contract | `/contracts/:id/restore` |
| 7 | `/api/contracts/:id/view-url` | GET | `contracts.read` | Get SAS URL for in-browser PDF viewing | `/contracts/:id/view-url` |
| 8 | `/api/contracts/:id/download` | GET | `contracts.read` | Get SAS URL for PDF download | `/contracts/:id/download` |
| 9 | `/api/contracts/:id/parties` | POST | `contracts.write` | Add party | `/contracts/:id/parties` |
| 10 | `/api/contracts/:id/parties/:partyId` | PATCH | `contracts.write` | Update party fields | `/contracts/:id/parties/:partyId` |
| 11 | `/api/contracts/:id/parties/:partyId` | DELETE | `contracts.write` | Remove party | `/contracts/:id/parties/:partyId` |
| 12 | `/api/contracts/:id/notes` | GET | `contracts.read` | List contract notes | `/contracts/:id/notes` |
| 13 | `/api/contracts/:id/notes` | POST | `contracts.write` | Add note | `/contracts/:id/notes` |
| 14 | `/api/contracts/:id/notes/:noteId` | PATCH | `contracts.write` | Edit note (author only) | `/contracts/:id/notes/:noteId` |
| 15 | `/api/contracts/:id/notes/:noteId` | DELETE | `contracts.write` | Delete note (author only) | `/contracts/:id/notes/:noteId` |
| 16 | `/api/contracts/:id/re-extract` | POST | `contracts.write` | Re-enqueue extraction | `/contracts/:id/re-extract` |
| 17 | `/api/contracts/:id/extractions` | GET | `contracts.read` | Extraction run history | `/contracts/:id/extractions` |
| 18 | `/api/contracts/:id/audit-log` | GET | `contracts.read` | Audit log | `/contracts/:id/audit-log` |

## Table Touchpoints

| Table | Operations | Key constraints |
|-------|------------|-----------------|
| `contracts.Contracts` | CRUD + soft delete | PK: ContractId; CHECK on Status, ExtractionStatus, RenewalType; soft delete via IsDeleted/DeletedAt/DeletedByUserId |
| `contracts.ContractParties` | CRUD | FK to Contracts ON DELETE CASCADE; CHECK on PartySide |
| `contracts.ContractExtractions` | Insert + deactivate | FK to Contracts ON DELETE CASCADE; IsActive flag for current extraction |
| `contracts.ContractAlerts` | Insert (idempotent) | UNIQUE on (ContractId, AlertType, AlertDate); CHECK on AlertType |
| `contracts.ContractNotes` | CRUD | FK to Contracts ON DELETE CASCADE; author ownership enforced in service layer |
| `contracts.ContractAuditLog` | Insert only | FK to Contracts ON DELETE CASCADE; CHECK on Action |

## Async Extraction Flow

1. Upload → Blob + DB insert → Service Bus message
2. Worker: download PDF → Document Intelligence → store raw JSON → extract fields → update DB
3. Retry: 3 attempts via Service Bus max_delivery_count; dead-letter on exhaustion
4. UI polls for extraction_status changes

## Request/Response Examples

### POST /api/contracts (create)

Request: `multipart/form-data` with `file` (PDF), `title` (string), `description` (optional string)

Response 201:

```json
{
  "contract_id": "uuid",
  "status": "processing",
  "extraction_status": "pending"
}
```

### GET /api/contracts (list)

Response 200:

```json
{
  "contracts": [...],
  "total": 42,
  "limit": 100,
  "offset": 0
}
```

### GET /api/contracts/:id (detail)

Response 200: Full contract object with `parties` array and `notes` array

### PATCH /api/contracts/:id (update)

Request:

```json
{
  "signed_date": "2026-01-15",
  "renewal_type": "silent"
}
```

Response 200: Updated contract object

## Common Error Contract

- `400`: Validation error (bad field values, non-PDF upload)
- `401`: missing/invalid session
- `403`: missing required permission
- `404`: Contract not found or soft-deleted
- `503`: Database error
- `500`: unhandled gateway/L4 error
