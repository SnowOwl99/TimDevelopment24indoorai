# Staff Insights: 503 on employees, departments, sickness (dashboard stats work)

## Symptom

- **Dashboard stats** (total employees, sickness %, departments count, etc.) **show correctly** on the Overview tab.
- **Employees**, **departments**, and **sickness** (and sometimes **offices**) return **503 Service Unavailable**.
- Browser console: `API request failed: 503 Service Unavailable` for `/api/workforce/employees`, `/api/workforce/departments`, `/api/workforce/sickness`.
- L5d worker logs show dashboard stats jobs completing successfully (fetching from L4b at e.g. `http://localhost:8002`).

## Cause

Two different paths serve the data:

| Data | Served by | Calls L4b from |
|------|-----------|-----------------|
| **Dashboard stats** (KPIs) | L4a reads from **JobRun** (written by **L5d worker**) | **L5d worker** (has its own `L4B_DATA_ACCESS_URL`) |
| **Employees, departments, sickness, leave** (lists) | **L4a** calls L4b directly in the request | **L4a** (needs `L4B_DATA_ACCESS_URL` in **L4a** env) |

If **L4a** does not have `L4B_DATA_ACCESS_URL` (and `INTERNAL_S2S_SECRET`) set, or they point to the wrong host/port, L4a cannot call L4b for the list endpoints. L4a then returns **503** with detail *"L4b Data Access not configured. Set L4B_DATA_ACCESS_URL and INTERNAL_S2S_SECRET in L4a."* L3 retries and eventually returns 503 to the frontend.

The **worker** uses its **own** config (e.g. in `L5d_workers` `.env` or `env/dev/workers.env`), so dashboard stats still work.

## Fix

1. **Configure L4a** with the same L4b URL and S2S secret used by the worker and L4b:
   - In the env file used by L4a (e.g. `L4_services/L4a_app_services/.env` or `env/dev/app-services.env`), set:
     - `L4B_DATA_ACCESS_URL` = base URL of L4b (e.g. `http://localhost:8002` if L4b runs locally on port 8002).
     - `INTERNAL_S2S_SECRET` = same shared secret as L4b and L3 (so L4a can authenticate to L4b).
2. **Restart L4a** so it picks up the new env.
3. Reload the Staff Insights page; employees, departments, and sickness should load.

## Verify

- L4a logs: on first workforce request you should see *"L4b client initialized"* (not *"L4b client not available"*).
- If still 503, check L4a logs for the exact detail (e.g. connection refused = wrong URL or L4b not running).

## References

- ADR-0007 (async dashboard compute): dashboard stats are computed by L5d; list endpoints are synchronous in L4a and require L4a → L4b.
