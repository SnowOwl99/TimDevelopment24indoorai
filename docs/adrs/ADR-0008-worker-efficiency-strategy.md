# ADR-0008: Worker efficiency strategy (reduce work, batch I/O, chunking, then concurrency)

## Status

Accepted

## Context

L5d workers sync workforce and other data from L4b (Nostradamus API) into the App DB. Some syncs (e.g. planning for one year) can take 30+ minutes. Goals:

- **Scheduled runs** (daily/weekly) will typically fetch less data; efficiency still matters for reliability and resource use.
- **Large backfills** (e.g. full year, development, migrations) must complete in reasonable time without overloading APIs or the database.
- **Stability** is paramount: adding concurrency without reducing work first can worsen DB contention, rate limits, and debugging.

Python’s GIL and I/O-bound workload mean that **threading alone** is not the best first lever. The right order is: reduce work → batch I/O → then add concurrency.

## Decision

We adopt a four-layer efficiency strategy and implement it in this order.

### 1. Reduce the amount of work (highest impact)

- **Incremental sync where supported:** Prefer “sync last N days” for frequent runs and “full range” only on demand or weekly. If the API exposes `updated_at` / `last_modified` or a “since” parameter, use it so we don’t re-process unchanged data.
- **Smaller default windows:** Scheduler and job defaults will use short windows (e.g. last 7 days) for daily jobs; full-year or long ranges remain available for backfills and manual runs.
- **Skip unchanged data:** Where the API allows, skip records that haven’t changed (e.g. by etag or last_modified) to avoid redundant DB writes.

**Why first:** Less data fetched and written directly cuts time and load. This often gives the largest gain (e.g. 30 min → 2–5 min for normal operation) with minimal risk.

### 2. Batch I/O (high impact, low risk)

- **Bulk / batched DB writes:** Replace row-by-row commit or row-by-row MERGE with:
  - Committing in chunks (e.g. every 1k–5k records) within a job.
  - Where feasible, bulk MERGE (e.g. table-valued parameters or multi-row MERGE) instead of one MERGE per record.
- **Fewer round trips:** Preload reference data (e.g. office ID by AccountantId, employee IDs) once per job instead of per record; use in-memory lookups during transform/upsert.
- **Single transaction per chunk:** One transaction per batch to balance throughput and lock duration.

**Why second:** Batching often yields a large (e.g. 5–10×) improvement without changing job boundaries or adding threads. It reduces DB round trips and lock contention.

### 3. Chunking: split one big job into many small jobs (architecture win)

- **Coordinator pattern for large syncs:** For jobs that accept a wide range (e.g. planning for one year), a coordinator (or the first handler) will:
  - Split the work into independent chunks (e.g. by venue × month or venue × week).
  - Enqueue one message per chunk to the same queue.
- **Workers stay single-chunk:** Each worker processes one chunk (fetch → transform → bulk upsert). Concurrency comes from multiple chunks being processed by multiple workers (or multiple processes/pods), not from threading inside one job.
- **Optional finalizer:** A follow-up job can aggregate summaries or refresh caches if needed.

**Why third:** Chunking gives natural parallelism, smaller retries, isolated failures, and visible progress (e.g. 8/12 months done). It scales with worker count and avoids threading inside a single job.

### 4. Concurrency (throughput, not single-job latency)

- **Worker-level concurrency (optional):** Use the existing `max_concurrent` in the consumer to process multiple messages in parallel (e.g. thread pool or async), so several jobs run at once. This improves **throughput**, not the duration of one 30-minute job.
- **Threading inside a job (optional, fetch stage only):** If a single job is still slow after 1–3, parallelize only the **fetch** stage (e.g. `ThreadPoolExecutor` with bounded concurrency and respect for API rate limits). Transform and upsert remain single-threaded or batched.
- **Scale out:** Prefer more worker processes/pods over threading when possible; keep each process simple (e.g. single-threaded consumer) to avoid GIL and connection-pool issues.

**Why last:** Concurrency adds complexity (rate limits, connection pools, debugging). It is most useful once work per run is reduced and I/O is batched.

## Implementation plan

### Phase 1 — Visibility and diagnostics (immediate)

- **Skip reasons in result_summary:** Every workforce sync job that can skip records (e.g. office not found, employee not found, validation failure) will report `skip_reasons` in `result_summary` (e.g. `office_not_found: 5`). This allows the Job Run Details UI to answer “what caused the skip?” without digging logs.
- Jobs to update: Prognosis, Summaries, Guest types, Turnover (and any other that currently skips without reporting reasons).

### Phase 2 — Batched commits and bulk MERGE (short term)

- **Configurable batch size in base:** Commit every N records (done). Preload reference data (done).
- **Bulk MERGE (next):** Replace row-by-row MERGE with bulk upsert. See “Why not thread upserts?” and “SQL Server: bulk upsert options” below.

### Phase 3 — Incremental and chunking (medium term)

- **Incremental sync:** If L4b/Nostradamus exposes date filters or “since” for planning/hours/summaries, add payload parameters (e.g. `incremental_since`, `last_n_days`) and use them in fetch. Scheduler will send short windows for daily jobs.
- **Coordinator for planning (and similar):** For “planning sync 1 year”, implement a coordinator that enqueues N sub-jobs (e.g. by venue × month). Workers process one chunk each. Document the chunking key and safe concurrency in the ADR or runbook.

### Phase 4 — Concurrency (optional)

- **Consumer thread pool:** Use `max_concurrent` in the consumer to run multiple `message_handler` invocations in parallel (e.g. thread pool). Ensure DB connection pool and API rate limits are respected.
- **Threaded fetch in selected jobs:** Only for jobs that remain slow after 1–3; limit to fetch stage with a semaphore and shared HTTP client.

## Consequences

- **Positive:** Large syncs (e.g. 1-year planning) become faster and more predictable; scheduled runs stay light; failures and retries are smaller and easier to reason about; Job Run Details can show why records were skipped.
- **Negative:** More code paths (batch vs row-by-row, coordinator vs single job); we must test both small and large payloads.
- **Risks:** Chunking and concurrency require careful handling of rate limits, connection pools, and idempotency; we address these in the implementation and runbooks.

## Skip reasons (what caused the skip?)

When a sync skips records (e.g. Sync Prognosis), the job stores **skip_reasons** in `result_summary` so Job Run Details can answer "what caused the skip?" without digging logs.

| Reason | Meaning |
|--------|--------|
| `office_not_found` | Record's office (AccountantId) is not in `workforce.Offices` — e.g. offices sync hasn't run yet for that venue, or the office is out of scope. |
| `employee_not_found` | Referenced employee not in DB (e.g. planning/hours reference an employee not yet synced). |
| (Planning/Hours) | See `worker/jobs/workforce/planning.py` and `hours.py` for full list (e.g. `no_employee_id`, `hours_not_positive`, `exit_not_after_enter`). |

**Prognosis skip:** If you see "skipped" on Sync Prognosis, the usual cause is **office_not_found**: the prognosis API returned data for an office (AccountantId) that does not exist in `workforce.Offices`. Fix by running the Offices sync first or including that venue in scope.

The Job Run Details UI should display `result_summary.skip_reasons` when present (e.g. "Skipped: 5 (office_not_found: 5)").

## References

- Discussion: reduce work → batch I/O → chunking → concurrency; avoid “thread everything” first.
- Existing worker base: `L5_runtime/L5d_workers/worker/jobs/workforce/base.py`.
- Planning, Hours, Prognosis, Summaries, Guest types, Turnover report `skip_reasons` when records are skipped.

## How the current implementation makes workers more efficient

- **Fetching:** No change yet; incremental and chunking are planned.
- **Processing:** Base calls `preload_reference_data(db, payload)` before the loop. Summaries, Guest types, Turnover, Prognosis override it and load office (and guest type) lookups in 1–2 queries; each record uses in-memory maps instead of per-row SELECTs — removes N DB round-trips per job.
- **Storing:** Base commits every `upsert_batch_size` records (default 5,000). Shorter transactions, less lock time; all workforce sync jobs inherit this.
- **Visibility:** Jobs that skip records report `skip_reasons` in `result_summary` so the UI can show what caused the skip.

## Phase timing (bottleneck visibility)

Job runs store **phase durations** in `result_summary` so you can see where time is spent:

| Field | Meaning |
|-------|--------|
| `fetch_duration_seconds` | Time to fetch data from L4b (HTTP + response handling). |
| `transform_duration_seconds` | Total time in `transform_record()` (per-record mapping/validation). |
| `db_duration_seconds` | Total time in `upsert_record()` plus commit(s) (per-record MERGE + batch commits). |

These are persisted in `JobRun.result_summary_json` and can be shown in the Job Run Details UI. If fetch is high → optimize L4b or network. If transform is high → optimize Python or reduce payload. If db is high → batch more, add indexes, or reduce round-trips.

## Preload and updates: do we still update when data changes?

**Yes.** The efficiency changes (preload + batch commits) do **not** change insert-vs-update behaviour.

- **MERGE is unchanged:** Each job still runs one `MERGE` per record (or per batch in future). The MERGE matches on `SourceSystem` and `SourceKey`; when a row already exists it runs `WHEN MATCHED THEN UPDATE SET ...`, so if the source data for that key has changed, the row is updated.
- **Preload only caches lookups:** Preloading builds a map like `AccountantId → OfficeId` (or `(OfficeId, TypeId) → GuestTypeId`) so we don’t do a per-record `SELECT` to resolve foreign keys. The **data we write** (turnover, prognosis, etc.) still comes from the **current** API response and is what we pass into the MERGE. So when the API returns changed values for an existing key, we still UPDATE that row with the new values.
- **Transform is per record:** `transform_record(record)` is still called for every record in the response; we only removed per-record **lookups** (office/guest type), not the mapping from API shape to DB shape. So updated fields (e.g. new turnover, new prognosis figures) are still applied.

In short: we still **insert** new keys and **update** existing keys when the source data has changed; we just spend less time on lookups and use shorter transactions.

## Why not thread the upsert?

When DB time dominates (e.g. fetch 3s, transform ~0s, upsert+commit 594s), **threading the upsert is usually the wrong move**. It can make things slower due to lock contention (same tables/keys), index contention, connection pool limits, more commits, and worse cache locality.

**When would threading upserts help?** Only if writes are **partitioned and non-overlapping** (e.g. each thread writes a different table or disjoint key range). Even then, batching usually beats threading.

**Rule:** If DB time dominates, the win is almost always: **fewer statements, fewer commits, bigger batches, less unnecessary updates, staging + merge** — not more threads.

## What to do instead (order of impact)

1. **Stop row-by-row upserts** — We currently run one MERGE per record. Fix: bulk upsert in chunks (e.g. 1k–10k rows per statement/transaction), one commit per chunk.
2. **Staging table + MERGE (often fastest)** — Bulk load into a staging table, then one MERGE from staging into target. Cuts per-row overhead.
3. **Update only when values changed** — e.g. store a row hash; in MERGE `WHEN MATCHED` only update if `target.row_hash <> source.row_hash`. Cuts write volume when many rows are unchanged.
4. **Reduce index pain** — Only necessary indexes on sync tables; consider partitioning by date/venue.
5. **Tune transactions** — We already commit per chunk. Avoid “check-exists then upsert”; use prepared/parameterized batch statements.

**Parallelism:** Parallelize by **partition** (split job into month/venue chunks; each worker writes a disjoint chunk; still use bulk upsert per chunk), not by threads writing the same table.

## SQL Server: bulk upsert options

We use **SQL Server** (App DB). Concrete options:

- **Table-valued parameters (TVP):** Define a table type, pass a batch of rows as a TVP, run a single `MERGE target FROM @tvp AS source ON ...`. One round-trip per chunk (e.g. 1k–5k rows).
- **Staging table + MERGE:** Create a staging table (e.g. `workforce.PrognosisStaging`). Bulk insert into staging, then `MERGE target FROM staging ON ...`. Often the fastest pattern.
- **Multi-row MERGE:** `MERGE ... USING (VALUES (row1), (row2), ...) AS source`. For chunks of a few hundred to a few thousand rows this avoids per-row round-trips.

**Chunk size:** For ~5k–50k row runs, 1k–5k rows per MERGE/commit is a good starting point. Measure with phase timings after implementing.
