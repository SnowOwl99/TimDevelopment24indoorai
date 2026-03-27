# Kanban Schema and Data Flow

This document describes the **data flow** for department kanban boards (e.g. Finance) and proposes a **future-proof schema** so the same model can support Finance, Ops, Marketing, and other departments.

## 1. Current Data Flow (per SAD)

### Why L4a (not L4b) for Kanban

Per the SAD:

- **L4a (App Services)** has “Core business logic”, “App configuration and rules”, and **“Read/write access to the App DB”**. The App DB stores “Application state” and “Job metadata and results”.
- **L4b (Data Access)** is the “Sole interface to the **Chief IT API**”; it “Normalize[s] upstream data”, with “No business logic” and “No access to frontend”.

Kanban boards, streams, and tasks are **application-owned state** (user-created work items and board configuration), not data sourced from the Chief IT API. They live in the **App DB** (kanban schema) and are created/updated by users via the UI. Therefore kanban data is fetched and written **through L4a**, which owns the App DB and business rules (e.g. stream keys, column_ids, task types). L4b would only be involved if we needed to pull in upstream data (e.g. from Chief IT) to enrich or sync kanban tasks; that would be a separate integration, still orchestrated by L4a.

### Assignees from Um.Users

- **L2 (Frontend):** Finance Kanban page loads assignable users when the user has `users.read` permission.
  - `GET /api/admin/users?is_active=true&limit=500` → L3 Gateway
- **L3 (Gateway):** Validates session and `users.read`, forwards to L4a.
- **L4a (App Services):** `UserManagementService.list_users()` reads from **um.Users** (and related roles/departments as needed).
- **Response:** `{ users: UserResponse[], total }` with `user_id`, `email`, `display_name`, etc.
- **L2:** Uses this list for the **Assignee** dropdown in Add Card dialog; stores `user_id` (UUID) as `task.assignee`. Display names are resolved via `getAssigneeLabel(assigneeId)` from the same list (cards, list view, task drawer).

**Permission:** Assignee list requires `users.read`. Later, department- or role-scoped endpoints (e.g. “users in my department”) can be added and permissioned separately.

### Recurrence

- Recurrence is supported in the task model and UI: **none**, **daily**, **weekly**, **monthly**, **quarterly**, **yearly** (e.g. for monthly close, quarterly reviews).
- Projects can be marked recurring; subtasks inherit stream from parent and can be assigned to different users (Um.Users).

### Ops Facilities-linked tasks (current)

- Ops Kanban consumes Facilities ticketing and preventive endpoints via L2 → L3 (`/api/ops/facilities-ticketing/*`) → L4a.
- Preventive status mapping is enforced in UI/task adapters:
  - `under_review` -> Kanban `under-review`
  - `approved` / `completed` -> Kanban `approved`
  - `in_progress` -> Kanban `in-progress`
  - `scheduled` / `due` / `overdue` / `todo` -> Kanban `todo`
- Venue scope is applied before task materialization, so Ops users only see facilities-linked items for allowed venues.

### Persistence (current)

- Kanban state (tasks, streams, columns) is **in-memory** in the frontend (React state). No kanban-specific tables in the App DB yet.
- When persisting to the backend is added, the flow will be: L2 → L3 → L4a → App DB (kanban schema below).

---

## 2. Proposed Kanban Schema (Future-Proof, Multi-Department)

A dedicated **kanban** schema (or namespace) in the App DB keeps board data separate from `um.*` and allows reuse across departments.

### Design principles

- **One schema, many boards:** Boards are keyed by department (or tenant) and optional board slug.
- **Tasks reference um.Users:** Assignee and owner are `UserId` (FK to um.Users); no duplicate user data.
- **Streams and columns are configurable per board** (or shared templates) so Finance, Ops, etc. can have different workflows.
- **Recurrence and project/subtask** are first-class so recurring projects (e.g. month close) and subtask assignment are supported.

**Executable SQL:** See [docs/setup/create-kanban-schema.sql](../setup/create-kanban-schema.sql) for schema creation, indexes, and baseline board/stream seeds (Finance, IT & Development, HR, Ops, Facilities). For already-migrated environments, use [docs/setup/add-hr-kanban-board.sql](../setup/add-hr-kanban-board.sql) and [docs/setup/add-ops-facilities-kanban-boards.sql](../setup/add-ops-facilities-kanban-boards.sql) for idempotent backfills. Then run [create-kanban-permissions.sql](../setup/create-kanban-permissions.sql) to add `kanban.read` and `kanban.write` and assign them to roles (e.g. VALAR, SUPER_ADMIN). The department Kanban UIs are wired to the API (L2 → L3 → L4a → kanban schema); all create/edit/move/delete actions persist to the database.

### Suggested tables

```sql
-- Schema: kanban (see create-kanban-schema.sql for full script)

-- Board definition (per department or per team)
-- Enables multiple boards per department later (e.g. Finance Invoices, Finance Month Close)
CREATE TABLE kanban.Boards (
    BoardId         UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    DepartmentKey   NVARCHAR(64) NOT NULL,        -- e.g. 'finance', 'ops', 'marketing'
    Name            NVARCHAR(200) NOT NULL,
    Slug            NVARCHAR(64) NULL UNIQUE,      -- e.g. 'finance-main', 'ops-tasks'
    ColumnIds       NVARCHAR(MAX) NOT NULL,       -- JSON array: ["todo","in-progress","done",...]
    ColumnLabels    NVARCHAR(MAX) NULL,           -- JSON object: {"todo":"To Do",...}
    IsActive        BIT NOT NULL DEFAULT 1,
    CreatedAt       DATETIME2 NOT NULL,
    UpdatedAt       DATETIME2 NOT NULL
);

-- Streams (workstreams) per board – user-defined or seeded
CREATE TABLE kanban.Streams (
    StreamId        INT IDENTITY(1,1) PRIMARY KEY,
    BoardId         UNIQUEIDENTIFIER NOT NULL REFERENCES kanban.Boards(BoardId),
    StreamKey       NVARCHAR(64) NOT NULL,       -- e.g. 'invoices', 'month-close'
    Label           NVARCHAR(200) NOT NULL,
    SortOrder       INT NOT NULL DEFAULT 0,
    UNIQUE (BoardId, StreamKey)
);

-- Tasks (and projects/subtasks). Recurrence instance columns added by add-kanban-recurrence-instance-columns.sql.
CREATE TABLE kanban.Tasks (
    TaskId             UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    BoardId            UNIQUEIDENTIFIER NOT NULL REFERENCES kanban.Boards(BoardId) ON DELETE CASCADE,
    TaskType           NVARCHAR(32) NOT NULL,        -- 'task' | 'project' | 'subtask'
    ParentTaskId       UNIQUEIDENTIFIER NULL REFERENCES kanban.Tasks(TaskId),
    StreamKey          NVARCHAR(64) NOT NULL,
    ColumnId           NVARCHAR(64) NOT NULL,         -- e.g. 'todo', 'in-progress', 'done'
    Title              NVARCHAR(500) NOT NULL,
    ContextSubtitle    NVARCHAR(500) NULL,
    OwnerUserId        UNIQUEIDENTIFIER NULL REFERENCES um.Users(UserId),
    AssigneeUserId     UNIQUEIDENTIFIER NULL REFERENCES um.Users(UserId),
    DueDate            DATE NULL,
    Priority           NVARCHAR(32) NOT NULL DEFAULT 'medium',
    Blocked            BIT NOT NULL DEFAULT 0,
    Recurrence         NVARCHAR(32) NOT NULL DEFAULT 'none',  -- none | daily | weekly | monthly | quarterly | yearly
    LinkedObjects      NVARCHAR(MAX) NULL,            -- JSON array of strings
    CreatedAt          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt          DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    BatchId            NVARCHAR(64) NULL,
    Vendor             NVARCHAR(200) NULL,
    Amount             NVARCHAR(64) NULL,
    PayPeriod          NVARCHAR(64) NULL,
    -- Recurrence instance columns (see kanban-recurrence-instances.md)
    RecurrenceRule     NVARCHAR(MAX) NULL,           -- JSON: full rule (frequency, anchor, end_condition)
    RecurrenceSeriesId UNIQUEIDENTIFIER NULL REFERENCES kanban.Tasks(TaskId),  -- instance → template
    OccurrenceDate     DATE NULL,                    -- for instance rows: occurrence date
    TemplateTaskId     UNIQUEIDENTIFIER NULL REFERENCES kanban.Tasks(TaskId),   -- instance subtask → template subtask
    CONSTRAINT CK_kanban_Tasks_TaskType CHECK (TaskType IN ('task','project','subtask')),
    CONSTRAINT CK_kanban_Tasks_Priority CHECK (Priority IN ('low','medium','high')),
    CONSTRAINT CK_kanban_Tasks_Recurrence CHECK (Recurrence IN ('none','daily','weekly','monthly','quarterly','yearly'))
);
-- Indexes: BoardId, BoardId+ColumnId, ParentTaskId (filtered), AssigneeUserId (filtered),
-- DueDate (filtered), OccurrenceDate (filtered), RecurrenceSeriesId (filtered).

-- Saved views (filters) per board – optional
CREATE TABLE kanban.SavedViews (
    SavedViewId     UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
    BoardId         UNIQUEIDENTIFIER NOT NULL REFERENCES kanban.Boards(BoardId),
    UserId          UNIQUEIDENTIFIER NOT NULL REFERENCES um.Users(UserId),
    Name            NVARCHAR(200) NOT NULL,
    StreamKey       NVARCHAR(64) NULL,
    ColumnId        NVARCHAR(64) NULL,
    OverdueOnly     BIT NOT NULL DEFAULT 0,
    CreatedAt       DATETIME2 NOT NULL
);
```

### Rationale

| Choice | Reason |
|--------|--------|
| **kanban.Boards** | Single place to define department/board, columns, and active flag. Enables multiple boards per department later. |
| **kanban.Streams** | Streams are per-board and user-manageable (e.g. “Manage streams” in Finance). |
| **AssigneeUserId / OwnerUserId → um.Users** | Single source of truth for users; no duplication. Aligns with SAD: identity in um.*, L3/L4a for access. |
| **Recurrence on Tasks** | Supports daily/weekly/monthly/quarterly/yearly (e.g. closings) without extra tables. |
| **TaskType + ParentTaskId** | Projects and subtasks in one table; subtasks reference parent; assignees can differ per subtask. |
| **ColumnId / ColumnIds** | Column workflow can vary per board (e.g. Finance: todo → in-progress → done → under-review → approved). |
| **JSON for LinkedObjects, ColumnLabels** | Flexible; can move to normalized tables later if needed. |

### Integration with other departments

- **Same schema:** Ops, Marketing, etc. get a row in `kanban.Boards` with their own `DepartmentKey` and optionally different `ColumnIds`/`ColumnLabels`.
- **Current slug notation (L3 department mapping):** `facilities -> facilities-main`, `finance -> finance-main`, `hr -> hr-main`, `it-development -> it-development`, `ops -> ops-main`, with `${department}-main` fallback for non-explicit keys.
- **Permission:** Board access can be gated by existing RBAC (e.g. department or resource like `kanban.finance.read`). Assignee list can stay `users.read` or be scoped later (e.g. “users in my department”).
- **API shape:** L4a can expose e.g. `GET /api/kanban/boards/:boardId/tasks` and `GET /api/kanban/boards/:boardId/streams`; L3 routes under `/api/kanban` and enforces permissions.

---

## 3. Data Flow Summary

| Data | Source | Consumer | Notes |
|------|--------|----------|--------|
| **Assignable users** | um.Users (via L4a `list_users`) | L2 Add Card dialog | L2 → L3 `GET /api/admin/users` → L4a; requires `users.read`. |
| **Task assignee (store)** | L2 form | In-memory today; later kanban.Tasks.AssigneeUserId | Stored as UserId (UUID); display via users list. |
| **Recurrence** | L2 form / types | Task model & UI | none, daily, weekly, monthly, quarterly, yearly. |
| **Streams** | In-memory (Finance); later kanban.Streams | Board filters, task stream | Per-board; user-manageable. |
| **Boards/Tasks (future)** | kanban.* tables | L2 Kanban pages | L2 → L3 → L4a → App DB; persistence TBD. |

---

## 4. Next Steps (Suggested)

1. **Persistence:** Implement L4a endpoints for a single board (e.g. Finance): read/write `kanban.Tasks` and `kanban.Streams` for that board; L3 routes with permission checks.
2. **Migration:** When going live, seed `kanban.Boards` and `kanban.Streams` from current in-memory defaults; backfill tasks if any initial data exists.
3. **Scoping assignees:** Add optional filters (e.g. by department or role) to user list for assignee dropdown; new endpoint or query params on existing `GET /api/admin/users`.
4. **Other departments:** Reuse the same kanban schema and API; add boards and routes as needed.

This keeps the kanban model **clean**, **future-proof**, and aligned with the SAD (identity in um.Users, L3 as single choke point, L4a as app and data owner).
