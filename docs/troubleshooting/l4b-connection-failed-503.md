# 503 – L4b "All connection attempts failed"

## Symptom

- **API request failed: 503 Service Unavailable** (or **500** in some setups) with message:
  - *"L4a App Services error: 500 Internal Server Error - All connection attempts failed"*, or
  - *"Data Access service (L4b) unreachable. Check L4b is running and L4B_DATA_ACCESS_URL in L4a env."*

- Occurs when the frontend calls endpoints that require **L4a → L4b** (e.g. workforce employees, departments, sickness, leave, dashboard stats that are fetched live from L4b, or Nostradamus/turnover-style data).

## Cause

**L4a** cannot establish a TCP connection to **L4b Data Access**. The httpx client in L4a raises `ConnectError` ("All connection attempts failed") when:

- **L4b is not running** (e.g. L4b process not started, or crashed).
- **Wrong URL**: `L4B_DATA_ACCESS_URL` in L4a’s env points to the wrong host/port (e.g. still `localhost:8002` but L4b runs on another machine or port).
- **Network/firewall**: L4a and L4b run in different containers/hosts and cannot reach each other (e.g. Docker network, firewall, or DNS).

## Fix

1. **Start L4b** (if it’s not running):
   - Run L4b Data Access on the URL you use in L4a (e.g. `http://localhost:8002`).
2. **Check L4a env** (e.g. `env/dev/app-services.env` or L4a’s `.env`):
   - `L4B_DATA_ACCESS_URL` = base URL of L4b (e.g. `http://localhost:8002`).
   - `INTERNAL_S2S_SECRET` = same secret as L4b and L3 (so L4a can authenticate to L4b).
3. **If L4a and L4b are in different hosts/containers**: use the correct host/port (e.g. `http://l4b:8002` in Docker, or the real hostname/IP and port).
4. **Restart L4a** after changing env so it reconnects to L4b.

## Verify

- From the host where **L4a** runs, ensure L4b is reachable, e.g.:
  - `curl -s -o /dev/null -w "%{http_code}" http://localhost:8002/health` (or the URL from `L4B_DATA_ACCESS_URL`).
- L4a logs: after the change, you should see *"L4b client initialized"* on first use; connection errors will be logged as *l4b_unreachable* with 503 returned to the client.

## See also

- [Staff Insights 503 (workforce endpoints)](./staff-insights-503-workforce-endpoints.md) – when L4b is not configured in L4a (different message, same idea: L4a must be able to call L4b).
