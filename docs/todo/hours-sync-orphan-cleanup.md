# Hours Sync: Orphan Cleanup & Prevention

**Created:** 2026-03-02
**Priority:** Medium
**Affects:** workforce.Hours accuracy across all venues

## Problem

The `HoursSyncJob` MERGE strategy (INSERT/UPDATE, never DELETE) leaves orphaned records when Nostradamus replaces a shift with a new `hour_id`. This inflates worked hours for affected employee-days.

### Current Impact (week 23 Feb – 1 Mar 2026)

| Venue | Employee | Date | Orphan SK | Inflation |
|-------|----------|------|-----------|----------:|
| MT Almelo | Emp #6 | Feb 27 | 23061 | +9.52h |
| MT Bleiswijk | Emp #547 | Feb 28 | 23245 | +7.35h |
| MT Osdorp | Emp #62 | Feb 23 | 22704 | +2.35h |

**Total: +19.22h across 3 venues, 3 employees**

## Immediate Fix

Run once to clean current orphans:

```sql
DELETE FROM workforce.Hours
WHERE SourceSystem = 'nostradamus'
  AND SourceKey IN ('23061', '23245', '22704')
```

## Structural Fix Options

### Option A: Post-MERGE stale delete (recommended)

After the MERGE in `HoursSyncJob.upsert_bulk`, delete DB records for the sync window that Nostradamus no longer returns:

1. Collect all `SourceKey`s from the incoming Nostradamus batch
2. After MERGE, run:
   ```sql
   DELETE FROM workforce.Hours
   WHERE SourceSystem = 'nostradamus'
     AND Date >= @sync_start AND Date <= @sync_end
     AND SourceKey NOT IN (@incoming_source_keys)
   ```
3. Log deleted count in sync stats (`records_deleted`)

**Pros:** Minimal change, works with existing bulk pattern
**Cons:** Must ensure the sync window covers the full date range Nostradamus returns

### Option B: Full replace per sync window

Replace the MERGE with DELETE + INSERT for the sync date range:

1. `DELETE FROM workforce.Hours WHERE SourceSystem = 'nostradamus' AND Date BETWEEN @start AND @end`
2. Bulk INSERT all incoming records

**Pros:** Simplest, guarantees parity
**Cons:** Loses `CreatedAt` timestamps, briefly removes data during sync

### Option C: Reconciliation worker

Separate scheduled job that periodically compares DB vs Nostradamus and removes orphans.

**Pros:** Decoupled from sync, can run less frequently
**Cons:** Adds complexity, drift persists between runs

## Files to Modify

- `L5_runtime/L5d_workers/worker/jobs/workforce/hours.py` — `upsert_bulk()` method
- `L5_runtime/L5d_workers/worker/jobs/workforce/base.py` — if adding `records_deleted` to stats

## Validation

Re-run the comparison script (Nostradamus API vs DB) after fix to confirm 0 orphans:
- Nostradamus endpoint: `element=hours`, `start=<date>`, `end=<date>`
- DB query: `SELECT SourceKey FROM workforce.Hours WHERE SourceSystem='nostradamus' AND Date BETWEEN ...`
- Diff: DB source keys NOT IN Nostradamus hour_ids = should be 0
