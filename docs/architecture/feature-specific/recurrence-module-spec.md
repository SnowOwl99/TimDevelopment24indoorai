# Recurrence module – product & implementation spec

## Core concept

- **Rule** = template (e.g. “every month on last business day”).
- **Occurrence** = concrete instance (e.g. “2026-02-27 09:00”).

A Task/Event can have an optional **Recurrence Rule** that generates **Occurrences** over time.

---

## Data model (simplified)

### Task/Event

- `id`, `title`, `start_datetime`, `duration`, `timezone`
- `recurrence_rule` (nullable)
- `exceptions` (optional)
- Completion state per occurrence (for tasks)

### RecurrenceRule (see `recurrence.ts`)

- **frequency**: `DAILY | WEEKLY | MONTHLY | YEARLY`
- **interval**: integer (default 1) – every N units
- **anchor**: how the date is chosen each period (see Anchors)
- **by_day**: weekdays for weekly rules
- **time_of_day**: HH:mm (optional)
- **end_condition**: `never` | `until_date` | `count`
- **week_start**: default `MO`
- **roll_policy**: behaviour when anchor is invalid (e.g. 31st in February)
- **business_calendar_id**: for business-day rules and holidays

---

## Anchors

### Monthly

| Anchor | Example |
|--------|--------|
| `DAY_OF_MONTH` | 15th of every month |
| `NTH_WEEKDAY_OF_MONTH` | 2nd Tuesday |
| `LAST_WEEKDAY_OF_MONTH` | Last Friday |
| `END_OF_MONTH` | Last calendar day (28/29/30/31) |
| `LAST_BUSINESS_DAY_OF_MONTH` | Last weekday (excluding weekends/holidays) |
| `X_BUSINESS_DAYS_BEFORE_END_OF_MONTH` | 2 business days before month end |

### Weekly

- `BY_DAY`: one or more weekdays (e.g. Mon, Wed, Fri).

### Yearly

- `MONTH_AND_DAY`, `NTH_WEEKDAY_OF_MONTH`, `END_OF_YEAR`, `LAST_BUSINESS_DAY_OF_YEAR`.

---

## Roll policy

When the anchor points to a non-existent or invalid date:

| Policy | Behaviour |
|--------|-----------|
| `SKIP` | No occurrence that period |
| `ROLL_FORWARD` | Next valid day |
| `ROLL_BACKWARD` | Previous valid day |
| `CLAMP_TO_END` | e.g. 31st in Feb → 28/29 |
| `NEXT_BUSINESS_DAY` / `PREVIOUS_BUSINESS_DAY` | Use business calendar |

**Example:** “Monthly on the 31st” with `CLAMP_TO_END` → February = 28/29.

---

## Business calendar

- Weekend definition (e.g. Sat/Sun).
- Holiday set (per region).
- Utilities: `is_business_day`, `next_business_day`, `previous_business_day`, `add_business_days(date, n)`.

---

## Occurrence generation (high level)

`generate_occurrences(rule, start_date, range_start, range_end) → datetime[]`

1. First period boundary at/after `range_start` from frequency + interval + start_date.
2. For each period until `range_end`:
   - Compute candidate date from anchor (EOM, nth weekday, etc.).
   - Apply roll_policy if needed.
   - Apply business-day adjustments when anchor uses business calendar.
   - Set time_of_day.
   - Exclude exceptions / cancelled.
   - Stop at end_condition (until_date or count).

---

## Exceptions

- **CANCELLED(date)** – no occurrence that day.
- **RESCHEDULED(from → to)** – move one instance.
- **MODIFIED(date, fields)** – e.g. different assignee or time.

Applied after generating the base series.

---

## MVP scope (recommended)

- **Frequencies:** Daily, Weekly (with weekday choice), Monthly.
- **Monthly anchors:** day-of-month, nth weekday, end of month, last business day.
- **End condition:** never, until date.
- **Exceptions:** cancel one, reschedule one.

---

## Implementation

- **Types & schema:** `L2_frontend/src/app/departments/finance/kanban/recurrence.ts`
- **Human-readable label:** `recurrenceRuleToLabel(rule, timeOfDay?)`
- **Backend:** implement `generate_occurrences`, business calendar, and exception application; persist `recurrence_rule` as JSON on task/event.
