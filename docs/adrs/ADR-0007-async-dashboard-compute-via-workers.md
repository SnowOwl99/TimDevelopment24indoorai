# ADR-0007: Async Dashboard Compute via Workers

## Status

**Accepted**

## Context

Dashboard endpoints that compute KPIs from live upstream data (e.g. L4a → L4b → Nostradamus) were causing:

- **Socket hang up** between L3 and L4a when the HTTP connection was closed before the response completed (timeout, proxy, or server closing the connection).
- **Empty 500 responses** (`{"detail":""}`) from FastAPI when unhandled exceptions occurred, making root-cause analysis difficult.
- **Thundering herd** when retries (e.g. "attempt 1/3") repeatedly hit an already overloaded or blocking endpoint.

Root cause: **heavy work was done synchronously in the request/response path**. As soon as data volume, upstream latency, or concurrency increased, the HTTP request could exceed timeouts or block the server’s event loop (e.g. pandas or CPU-heavy logic in async handlers).

We needed a pattern that:

1. Keeps the API contract simple for L2 (request stats → receive stats).
2. Moves compute off the HTTP request thread so L4a stays responsive.
3. Makes errors debuggable (correlation id, real error body on 500).
4. Fails fast with timeouts instead of retrying stuck requests.

## Decision

### Use async worker handling for heavy dashboards

- **Heavy dashboard** requests (see definition below) are **not** computed in the L4a request handler.
- L4a creates a **job run**, enqueues a message to **Azure Service Bus**, and returns **202 Accepted** with `job_run_id` and `status: "computing"`.
- **L5d workers** consume the message, run the same business logic (fetch from L4b, filter, aggregate), and write the result to `JobRun.result_summary_json` in the App DB.
- **L3** (or L2) **polls** `GET /workforce/dashboard/stats/result/{job_run_id}` until the job completes; L4a serves the result from the DB when `status == "succeeded"`.
- L3 hides this from L2: it follows 202 with polling and returns the final stats once ready, so the frontend still sees a single “get dashboard stats” call.

Supporting decisions already in place:

- **Correlation ID** end-to-end (L3 → L4a → logs) and **global exception handler** in L4a returning `{"detail":"internal_error","correlationId":"..."}` so 500s are debuggable.
- **Caps** on dashboard parameters (max date range days, max venue IDs) to bound resource use.
- **Timeouts** on L3 → L4a (initial request and poll) and no unbounded retries for non-idempotent calls.

### What qualifies as a “heavy” dashboard

A dashboard (or dashboard endpoint) is treated as **heavy** and therefore handled **asynchronously via workers** when it has one or more of the following:

| Criterion | Meaning | Why it matters |
|----------|--------|----------------|
| **Multiple upstream calls** | Needs several distinct L4b (or L6) calls to build one response (e.g. staff + departments + teams + sickness + freedays). | Long total latency and connection hold time; one slow call blocks the whole response. |
| **Non-trivial aggregation** | More than trivial counts/sums; filtering, grouping, or derived metrics (e.g. sick leave %, avg contract hours). | CPU and memory in the request path; risk of blocking the event loop or OOM. |
| **Variable or large data volume** | Result size or work depends on date range, number of venues, or tenant size. | Same code path can be fast for one user and time out or OOM for another; hard to tune timeouts. |
| **User-facing “dashboard” semantics** | Used for overview KPIs that can tolerate a few seconds of delay. | Acceptable to return 202 and poll; no need for sub-second synchronous response. |

**Current application:** The **Staff Insights dashboard stats** endpoint (total employees, active employees, new hires, sick leave count/%, departments, teams, pending leave, average contract hours) is heavy: it requires five L4b calls, scope filtering, and aggregation. It is implemented as **workforce.dashboard.stats** job type, enqueued to the default job queue and executed by the same L5d worker pool that runs sync jobs (e.g. workforce.sync.*).

**Not heavy (remain synchronous):** Endpoints that do a single, bounded L4b or DB call and return a small, predictable payload (e.g. list of offices for a dropdown, single-record lookups) stay synchronous in L4a.

## Queue and worker topology: recommendation

**Question:** Should we use a **separate Service Bus queue and a dedicated worker pool** for dashboard (and similar) compute jobs, alongside the existing queue and workers used for “normal” data pull and calculation jobs (e.g. workforce.sync.*)?

**Recommendation:**

- **Short term (current state):** Use a **single queue** (e.g. `jobs-default`) and the **same L5d worker pool** for both:
  - Sync-style jobs: `workforce.sync.employees`, `workforce.sync.hours`, etc.
  - Dashboard-style jobs: `workforce.dashboard.stats`
- **Revisit a dedicated dashboard queue and worker pool** when one or more of the following becomes true:
  - Dashboard (or other heavy-compute) volume is high enough that long-running dashboard jobs **delay or starve** sync jobs (e.g. delayed data refresh).
  - We need **different scaling or SLA** for dashboard vs sync (e.g. scale dashboard workers independently, or give sync jobs higher priority).
  - We need **different resource limits** (e.g. more memory or CPU for dashboard workers, or isolation from sync job failures).

**Rationale:**

- **Single queue/pool now:** Simpler operations, one deployment and one capacity model. Dashboard jobs are relatively infrequent (per-user, on page load or refresh) and the worker already has L4b access and the same DB; adding a second queue and chain adds operational and code complexity without clear benefit until load and SLOs justify it.
- **Separate queue/chain later:** When dashboard job volume or execution time grows, a dedicated queue and worker pool allows:
  - **Priority and isolation:** Process sync jobs on one queue (e.g. higher priority or dedicated workers) so data freshness is not impacted by dashboard compute.
  - **Independent scaling:** Scale dashboard workers up for peak dashboard usage without over-provisioning sync workers.
  - **Tuning:** Different timeouts, retry policies, or dead-letter handling for “user-facing compute” vs “data pipeline” jobs.

If we introduce a separate path later, we would:

- Add a queue (e.g. `jobs-dashboard` or `jobs-compute`) and a job definition default for dashboard jobs to use it.
- Either run a **separate worker process** (e.g. same codebase, different env/queue name) or a **single process** that subscribes to both queues with separate handlers; the former gives clearer isolation and scaling.

## Dashboard result caching (avoid re-fetch and re-compute on every refresh)

**Goal:** Don’t run a new job and L4b fetches on every dashboard refresh; reuse existing results when the request is effectively the same and still fresh.

**Recommendation: layered approach.**

### 1. Browser / client cache (do first, no new infra)

- **What:** Use a data-fetching library with caching and stale-while-revalidate (e.g. **TanStack Query** or **SWR**) for dashboard stats (and other workforce) API calls.
- **How:** Key by `(start_date, end_date, office_id, scope)`; set a **stale time** (e.g. 2–5 minutes) so that within that window the same user doesn’t trigger a new request; optional **refetch on window focus** off or with a longer interval to avoid a new job on every tab switch.
- **Why:** Stops “user refreshes 5 times → 5 jobs”; reduces load on L3/L4a/workers for the same session; no backend or ops change.
- **Limit:** Only helps the same user on the same device; different users or new sessions still each trigger a job until server-side caching is in place.

### 2. Server-side reuse from existing JobRuns (no new infra)

- **What:** Before enqueueing a new dashboard stats job, L4a checks whether a **recent successful** `JobRun` exists for the **same parameters** (e.g. same `start_date`, `end_date`, resolved scope / venue set) and, if so, returns that result immediately (200) instead of 202.
- **How:** Query `JobRun` (and optionally `JobDefinition`) for `job_type = 'workforce.dashboard.stats'`, `status = 'succeeded'`, matching payload (e.g. normalized `start_date`, `end_date`, `resolved_venue_ids`, `office_id`), and `finished_at_utc` within the last N minutes (e.g. 10–15). Use the most recent run’s `result_summary_json` as the response body.
- **Why:** Reuses compute and L4b fetches across users and refreshes; no Redis or new services; reuses data you already store.
- **Limit:** Cache is “last successful run per logical params” with a time window; no explicit TTL per key. Fine for v1; refine later if needed (e.g. max one run per params per 5 min).

### 3. Redis cache (add when you need shared, explicit TTL)

- **What:** A shared cache keyed by a hash of the request parameters (e.g. `dashboard:stats:{hash(start_date,end_date,sorted(venue_ids),office_id)}`), value = result JSON, with a **TTL** (e.g. 5–15 minutes).
- **How:**  
  - **L4a:** On GET/POST dashboard/stats, compute the cache key; **GET from Redis**. If hit → return **200** with cached body (no job enqueued). If miss → enqueue job, return 202; when the **result** is read (e.g. from polling or from a callback), **SET** in Redis with TTL.  
  - Optionally have the **worker** publish the result to Redis (e.g. via a small L4a endpoint or a shared Redis write) when the job completes so the next poll or a concurrent poll can hit cache.
- **Why:** Shared across all users and sessions; explicit control over staleness (TTL); avoids duplicate jobs and L4b traffic for identical params within the TTL window.
- **When:** Introduce when you have Redis available and when dashboard traffic or worker load justifies it (e.g. many users, same date range/scope, or you want stricter “only compute what we don’t have” semantics).

### 4. Only add data we don’t have (incremental / partial cache)

- **What:** For future consideration: cache **per–data–slice** (e.g. per date range or per venue) and merge on the server or in the worker, so you only fetch from L4b for ranges/venues not yet cached.
- **Why:** Minimizes L4b calls and compute when users change only part of the selection (e.g. extend date range slightly).
- **When:** Defer until you have a clear need (e.g. large tenants, many venues, or very frequent refreshes); design depends on whether you adopt Redis or DB-backed cache first.

### Summary

| Layer              | Where        | When to add              | Effect                                      |
|--------------------|-------------|---------------------------|---------------------------------------------|
| Client cache       | L2 (React)  | Now (TanStack Query/SWR)  | Fewer duplicate requests per user/session  |
| Reuse JobRuns      | L4a         | Soon (no new infra)      | Reuse last successful result, same params   |
| Redis              | L4a (+ opt. worker) | When Redis exists & load justifies | Shared cache, TTL, “only compute if missing” |
| Incremental slices | Later       | If needed                 | Only fetch/add data for new ranges/venues  |

Prefer **browser cache + reuse of existing JobRuns** first; add **Redis** when you want shared, TTL-based reuse and are ready to operate it.

## Consequences

### Positive

- Dashboard compute no longer blocks the L4a request/response path; fewer socket hang ups and empty 500s.
- Errors are debuggable (correlation id, structured 500 body).
- Bounded resource use via caps and timeouts; no unbounded retries for non-idempotent flows.
- Same business logic runs in workers (single place to maintain); L4a stays thin (enqueue + serve result).
- Option to introduce a dedicated dashboard queue and worker pool later without changing the “202 + poll” contract.

### Negative

- Dashboard stats have a few seconds of latency (enqueue + worker run + poll) instead of a single synchronous response.
- L3 (or L2) must poll for result; we accepted this in L3 so L2 API stays unchanged.
- Operational dependency on Azure Service Bus and L5d workers for dashboard availability.

### Risks

- **Worker backlog:** If the worker pool is undersized or blocked by other jobs, dashboard results can be delayed; mitigate with caps, timeouts, and monitoring; consider dedicated queue/pool when load justifies it.
- **Stale or missing result:** If the job fails or is cancelled, the result endpoint returns 4xx; L3/L2 must surface this clearly to the user.

## Alternatives considered

- **Keep heavy dashboard synchronous and only add timeouts/retries:** Rejected; timeouts would still fire under load and retries would amplify load; the fundamental issue is blocking the request path.
- **Materialize all dashboard KPIs in App DB and serve only from DB:** Good long-term option for very hot metrics; we did not choose it for v1 because it requires a separate materialization pipeline and schema; async worker compute is a stepping stone and can be replaced or complemented by materialized views later.
- **Separate queue/worker chain from day one:** Rejected for v1; added complexity and ops cost without proven need; we document the option and triggers to revisit (see “Queue and worker topology” above).

## References

- **ADR-0006:** Dashboard Data Flow Architecture (L2 → L3 → L4a → L4b; async compute updates the “how” for heavy stats).
- **ADR-0004:** Job Control implementation (L5e, L5d, ASB).
- **Implementation:** L4a workforce dashboard 202 + result endpoint; L5d `workforce.dashboard.stats` job handler; L3 polling in `getWorkforceDashboardStats`.
- **Hardening checklist:** Correlation ID, exception handler, caps, timeouts (see conversation/implementation notes).
