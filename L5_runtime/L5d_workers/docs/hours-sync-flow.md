# Hours sync job: flow, fields, and queue behaviour

## End-to-end flow

1. **Scheduler (L5e)** or admin enqueues a job message to Azure Service Bus (queue e.g. `jobs-default`) with:
   - `job_run_id`, `job_definition_id`, `job_type: "workforce.sync.hours"`, `priority`, optional `payload_json` (e.g. `date_from`, `date_to`).

2. **Worker (L5d)** receives the message:
   - `consumer/servicebus.py`: receives message, optionally renews lock (AutoLockRenewer), calls `message_handler(message)`.

3. **Message handler** (`consumer/message_handler.py`):
   - Parses JSON body, gets `job_type` and looks up handler for `workforce.sync.hours`.
   - Updates job run status to `running`.
   - Calls `handler.execute(job_run_id, job_definition_id, payload_json, priority)`.

4. **Hours job** (`jobs/workforce/hours.py` + `base.py`):
   - **Fetch**: GET L4b `/nostradamus/hours` with optional `date_from` / `date_to` from `payload_json`. L4b calls Nostradamus API (`element=hours`, same query params). Returns list of raw records.
   - **Transform** (per record): `transform_record(record)` maps API fields and validates:
     - Uses `hour_enter` → `enter_time`, `hour_exit` → `exit_time`, `hour_break` → `break_hours`.
     - Validates enter/exit (no zero-dates, exit &gt; enter, calculates `hours`). Returns `None` (skip) or a dict for DB.
   - **Upsert** (per transformed record): resolves office/employee/department/team by IDs, MERGE into `workforce.Hours` on `SourceKey` (e.g. hour_id). Returns `True` or `False`.
   - Counts: `records_synced`, `records_inserted`, `records_updated`, `records_skipped`.
   - Returns `{ "success": True, "result_summary": { "records_synced", "table", "records_inserted", "records_updated", "records_skipped", optional "skip_reasons" } }`. Job **never** returns `success: False` for bad data; it skips invalid rows and still succeeds.

5. **Message handler** (on success):
   - Updates job run status to `succeeded` with `result_summary`.
   - Logs job completed.
   - Returns `True` to the consumer.

6. **Consumer** (`servicebus.py`):
   - If `message_handler` returned `True`: **completes** the message (`receiver.complete_message(message)`), so the message is **removed from the queue**.
   - If `False`: abandons message (retry) or, after max delivery count, dead-letters it.

So: **job marked succeeded** when the handler returns `success: True` (after updating DB and job_run status). **Message removed from queue** when the handler returns `True` and the consumer calls `complete_message`.

---

## Fields: API → transform → DB

| Source (Nostradamus/L4b) | Transform / usage | DB column / note |
|--------------------------|-------------------|-------------------|
| `hour_enter` | Parsed, validated (not zero-date) → `enter_time` | `EnterTime` (DATETIME2) |
| `hour_exit` | Parsed, validated (not zero-date, must be &gt; enter) → `exit_time` | `ExitTime` (DATETIME2) |
| (derived) | `exit_dt - enter_dt` → hours | `Hours` |
| `hour_break` | Float, non-negative → `break_hours` | `BreakHours` |
| `office_id` / `hour_office_id` | As-is (AccountantId for lookup) | Resolved to `OfficeId` |
| `employee_id` / `card_id` | As-is (SourceKey for lookup) | Resolved to `EmployeeId` |
| `department_id` / `hour_department_id` | As-is | Resolved to `DepartmentId` |
| `team_id` / `hour_team_id` | As-is | Resolved to `TeamId` |
| `date` / `hour_date` | As-is | `Date` |
| `type` / `hour_type` | As-is | `Type` |
| `type_name` / `hour_type_name` | As-is | `TypeName` |
| `project_id` / `hour_project_id` | As-is | `ProjectId` |
| `id` / `hour_id` | As `source_key` | MERGE key `SourceKey` |

Records are **skipped** (counted in `records_skipped`) when:
- `transform_record` returns `None`: missing/invalid enter or exit, exit ≤ enter, parse error, or calculated hours ≤ 0; or
- `upsert_record` returns `False`: office/employee not found or office–employee relationship invalid.

---

## Skip reasons (result_summary.skip_reasons)

When records are skipped, the job includes `skip_reasons` in `result_summary` so you can see why:

| Reason | Meaning |
|--------|--------|
| `exit_not_after_enter` | ExitTime ≤ EnterTime (e.g. same clock-in/out time) |
| `exit_date_before_enter` | Exit date before enter date |
| `parse_error` | Enter/exit datetime could not be parsed |
| `shift_not_ended` | No exit time yet (shift still open) |
| `missing_enter_time` | No enter time |
| `invalid_hours` | Calculated hours ≤ 0 |
| `office_not_found` | Office (AccountantId) not in workforce.Offices |
| `employee_not_found` | Employee (SourceKey) not in workforce.Employees |
| `office_employee_mismatch` | Employee not in that office (lookup failed) |
| `upsert_error` | DB error during MERGE |

---

## Error handling

- **Invalid time data** (e.g. ExitTime not after EnterTime): record skipped, counted under `exit_not_after_enter`, job still **succeeds**. Logged at DEBUG to avoid noise.
- **Skip reasons**: `result_summary.skip_reasons` gives per-reason counts for debugging and for sharing with Nostradamus (e.g. same enter/exit time from API).
