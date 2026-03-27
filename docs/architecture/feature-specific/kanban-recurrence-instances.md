# Kanban recurrence instances – design and linking

## Goal

When a project is set to **recurring** (e.g. monthly close), the system creates **separate task rows per occurrence** in the database. Completing a subtask for one date does not mark it complete for another date, because each occurrence has its own project and subtask rows.

## Concepts

| Term | Meaning |
|------|--------|
| **Template task** | The recurring project (or task) the user edits. Has `recurrence` / `recurrence_rule`, `recurrence_series_id` = NULL. |
| **Instance task** | A concrete occurrence: a row with `recurrence_series_id` = template’s `task_id` and `occurrence_date` = that date. |
| **Series** | The set { template } ∪ { all instance rows with that `recurrence_series_id` }. |

## Schema (kanban.Tasks)

Added columns (see `docs/setup/add-kanban-recurrence-instance-columns.sql`):

| Column | Type | Meaning |
|--------|------|--------|
| `RecurrenceRule` | NVARCHAR(MAX) NULL | JSON: full rule (frequency, anchor, interval, end_condition). On template. |
| `RecurrenceSeriesId` | UNIQUEIDENTIFIER NULL FK → Tasks(TaskId) | When set, this row is an **instance** of the series; referenced task is the template. |
| `OccurrenceDate` | DATE NULL | For instance rows: the occurrence date (YYYY-MM-DD). |
| `TemplateTaskId` | UNIQUEIDENTIFIER NULL FK → Tasks(TaskId) | For **instance subtasks**: the template subtask this was generated from. |

- **Template project:** `RecurrenceSeriesId` = NULL, `OccurrenceDate` = NULL, `Recurrence` / `RecurrenceRule` set.
- **Instance project:** `RecurrenceSeriesId` = template `TaskId`, `OccurrenceDate` = that occurrence’s date, `DueDate` = same, `Recurrence` = `'none'`.
- **Instance subtask:** `ParentTaskId` = instance project’s `TaskId`, `TemplateTaskId` = template subtask’s `TaskId`.

## Linking

- **Template → instances:** All rows with `RecurrenceSeriesId` = template’s `TaskId` (and their subtasks via `ParentTaskId`).
- **Instance → template:** `RecurrenceSeriesId` points to the template (for projects); instance subtasks link to template subtask via `TemplateTaskId`.
- **Subtask instances:** Each instance project gets one copy of each template subtask; each copy has `TemplateTaskId` = original subtask and `ParentTaskId` = instance project.

## API

- **GET tasks** – Returns template + all instance rows. Frontend shows them by `due_date` / `occurrence_date`; instance rows are single-date (no expansion).
- **PATCH task** – Updates one row (template or instance). No automatic propagation to other instances.
- **POST `/boards/{boardId}/tasks/{taskId}/generate-recurrence-instances?months_ahead=24`** – Creates instance rows for the given recurring template: one project row per occurrence date (that doesn’t already exist) and one subtask row per template subtask under each instance project. Subtask due dates are offset from the template’s due date.

## When instances are created

1. **On save:** When the user sets a project to recurring (recurrence or recurrence_rule in PATCH), the frontend calls `generateRecurrenceInstances` after the PATCH and then refetches tasks.
2. **Manual:** The same endpoint can be called later to extend the series (e.g. after 24 months, call again with `months_ahead` to add more).

## Frontend

- **Planning calendar:** Tasks with `recurrence_series_id` are shown only on their `due_date` (one row = one occurrence). Template recurring tasks (no `recurrence_series_id`) are still expanded in the UI to occurrence dates for the viewed month.
- **Board / list:** All rows (template + instances) are shown; each card is one task row, so moving/completing one instance does not affect others.
- **Types:** `KanbanTask` and `FinanceTask` include `recurrence_series_id`, `occurrence_date`, `template_task_id`.

## Deleting

- **Delete instance:** Delete that task row (and its subtasks). Other instances unchanged.
- **Delete template:** Service deletes all instances (`RecurrenceSeriesId` = template id) and their subtasks, then deletes the template (and its subtasks).

## Recurrence rule shape

Aligned with frontend `recurrence.ts`: `frequency` (DAILY | WEEKLY | MONTHLY | YEARLY), `interval`, `anchor`, `day_of_month`, `week_of_month`, `weekday`, `end_condition` (never | until_date | count). Instance generation uses `L4a_app_services/app/services/kanban/recurrence_instances.py` to compute occurrence dates from the rule and start date.
