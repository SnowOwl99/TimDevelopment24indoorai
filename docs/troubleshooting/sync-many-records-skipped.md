# Many records skipped in Sync Prognosis (or Summaries / Guest types / Turnover)

## What you see

Job run result shows something like:

- `records_synced`: 0  
- `records_skipped`: 4638 (or another large number)  
- No rows inserted or updated  

## Why they were skipped

For **Sync Prognosis**, **Summaries**, **Guest types**, and **Turnover**, the only skip reason is **office not found**:

- The API returns rows keyed by **office** (Nostradamus `AccountantId`).
- The worker looks up that office in **`workforce.Offices`** (by `AccountantId`).
- If there is **no row** in `workforce.Offices` for that `AccountantId`, the record is skipped.

So **all 4638 skipped** means: the prognosis (or summaries/guest-types/turnover) data referred to offices that are **not present** in `workforce.Offices`.

## How to confirm

- **Newer worker runs:** The result summary includes **`skip_reasons`**, e.g. `"skip_reasons": { "office_not_found": 4638 }`. That confirms the cause.
- **Older runs:** If your result has no `skip_reasons`, the cause is still the same; the worker just didn’t report the breakdown yet.

## How to fix it

1. **Run Sync Offices first** (and ensure it’s in scope for the same venues you use for prognosis/summaries).
2. **Same scope:** Ensure the offices that appear in the prognosis/summaries API are included in your venue/scope so that the Offices sync has created rows for them in `workforce.Offices`.
3. **Order of syncs:** Recommended order: **Offices** → then **Guest types** (if you use them) → then **Prognosis**, **Summaries**, **Turnover**. That way the office (and guest type) lookups exist when the worker runs.

After `workforce.Offices` (and, for Prognosis, `workforce.GuestTypes`) are populated for those venues, re-run the Prognosis (or other) sync; skipped counts should drop and `records_synced` should increase.

## See also

- ADR-0008: [Skip reasons (what caused the skip?)](../adrs/ADR-0008-worker-efficiency-strategy.md#skip-reasons-what-caused-the-skip)  
- Job Run Details UI: Result tab shows a “Why were records skipped?” hint when `records_skipped > 0`.
