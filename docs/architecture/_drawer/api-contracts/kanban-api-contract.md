# Kanban API Contract (L3 Public Product API)

Derived from:

- `L3_gateway/src/routes/kanban.routes.ts`
- `L4_services/L4a_app_services/app/api/v1/kanban.py`
- `L3_gateway/src/clients/l4a-client.ts`

## Contract Scope

- Public route base: `/api/kanban/*` (L3)
- Authentication: session required (`sessionAuth`)
- Permissions:
  - read operations: `kanban.read`
  - mutating operations: `kanban.write`

## Department -> Board Resolution

`GET /api/kanban/board?department=...` resolves department to board slug before calling L4.

Current explicit mapping:

- `facilities` -> `facilities-main`
- `finance` -> `finance-main`
- `hr` -> `hr-main`
- `it-development` -> `it-development`
- `ops` -> `ops-main`
- `marketing` -> `marketing-main`
- `commerce` -> `commerce-main`
- `service-centre` -> `service-centre-main`
- `hq-expansion` -> `hq-expansion-main`
- default/fallback -> `${department}-main` (or `finance-main` if absent)

## Endpoint Catalog

| L3 Route | Method | Permission | Purpose | L4 route |
|---|---|---|---|---|
| `/api/kanban/board` | GET | `kanban.read` | Resolve board by department | `/kanban/boards/by-slug/{slug}` |
| `/api/kanban/boards/:boardId/streams` | GET | `kanban.read` | List streams for board | `/kanban/boards/{board_id}/streams` |
| `/api/kanban/boards/:boardId/streams` | POST | `kanban.write` | Create stream in board | `/kanban/boards/{board_id}/streams` |
| `/api/kanban/boards/:boardId/streams/:streamId` | DELETE | `kanban.write` | Delete stream | `/kanban/boards/{board_id}/streams/{stream_id}` |
| `/api/kanban/boards/:boardId/tasks` | GET | `kanban.read` | List tasks in board | `/kanban/boards/{board_id}/tasks` |
| `/api/kanban/boards/:boardId/tasks` | POST | `kanban.write` | Create task | `/kanban/boards/{board_id}/tasks` |
| `/api/kanban/boards/:boardId/tasks/:taskId/generate-recurrence-instances` | POST | `kanban.write` | Generate instance rows for a recurring project (template) | `/kanban/boards/{board_id}/tasks/{task_id}/generate-recurrence-instances?months_ahead=24` |
| `/api/kanban/tasks/:taskId` | PATCH | `kanban.write` | Update task | `/kanban/tasks/{task_id}` |
| `/api/kanban/tasks/:taskId` | DELETE | `kanban.write` | Delete task | `/kanban/tasks/{task_id}` |

## Task model (response shape)

Task list/detail and create/update responses include (L4 returns; L3 forwards as-is):

| Field | Type | Description |
|-------|------|-------------|
| `task_id` | UUID | Primary key |
| `board_id` | UUID | Board (FK) |
| `task_type` | string | `task` \| `project` \| `subtask` |
| `parent_task_id` | UUID \| null | Parent (project) for subtasks |
| `stream_key` | string | Stream key on the board |
| `column_id` | string | e.g. `todo`, `in-progress`, `done` |
| `title` | string | |
| `context_subtitle` | string \| null | |
| `owner_user_id` / `assignee_user_id` | UUID \| null | FK to um.Users; display names when resolved |
| `due_date` | date (YYYY-MM-DD) \| null | |
| `priority` | string | `low` \| `medium` \| `high` |
| `blocked` | boolean | |
| `recurrence` | string | `none` \| `daily` \| `weekly` \| `monthly` \| `quarterly` \| `yearly` |
| `recurrence_rule` | string (JSON) \| null | Full rule (frequency, anchor, end_condition). See recurrence-instances doc. |
| `recurrence_series_id` | UUID \| null | When set, this row is an instance; references the template task. |
| `occurrence_date` | date \| null | For instance rows: occurrence date. |
| `template_task_id` | UUID \| null | For instance subtasks: template subtask id. |
| `linked_objects` | string (JSON array) \| null | |
| `created_at` / `updated_at` | datetime | |
| `batch_id`, `vendor`, `amount`, `pay_period` | string \| null | Optional domain fields |

See [kanban-recurrence-instances.md](../../feature-specific/kanban-recurrence-instances.md) for template vs instance semantics.

## Behavioral Notes

- Board ownership is department-scoped by slug convention; tasks are board-scoped.
- **Generate recurrence instances:** `POST .../generate-recurrence-instances?months_ahead=24` creates one task row per occurrence (and subtask copies) for a recurring project; idempotent for dates that already have instances.
- Stream deletion at L4 is idempotent (`204` even when stream is already missing).
- L3 validates `streamId` as integer for delete and returns `400` if invalid.
- L4 returns `503` with schema hint when kanban tables are missing.

## Common Error Contract

- `400`: bad parameters or invalid IDs
- `401`: missing/invalid session
- `403`: missing required permission
- `404`: board/task not found
- `503`: kanban schema/tables unavailable in App DB
- `500`: unhandled gateway/L4 error

Example (missing permission):

```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: kanban.write"
}
```
