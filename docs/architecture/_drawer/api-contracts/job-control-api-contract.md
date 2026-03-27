# Job Control API Contract (L3 Public Admin)

Derived from:

- `L3_gateway/src/routes/admin.routes.ts`
- `L4_services/L4a_app_services/app/api/v1/admin/job_control.py`
- ADR-0004, ADR-0007, ADR-0008 and SAD/module-network constraints

## Contract Scope

- Public route base: `/api/admin/job-control/*` (L3)
- Authentication: session required (`sessionAuth`)
- Permissions by operation:
  - read: `admin.job_control.read`
  - create/trigger/retry: `admin.job_control.create`
  - update/cancel/sync-dead-lettered/capacity-update: `admin.job_control.update`
  - delete: `admin.job_control.delete`

## Endpoint Catalog

| L3 Route | Method | Permission | Purpose | L4 route |
|---|---|---|---|---|
| `/api/admin/job-control/jobs` | GET | `admin.job_control.read` | List job definitions | `/job-control/jobs` |
| `/api/admin/job-control/jobs/:id` | GET | `admin.job_control.read` | Job definition detail | `/job-control/jobs/{id}` |
| `/api/admin/job-control/jobs` | POST | `admin.job_control.create` | Create job definition | `/job-control/jobs` |
| `/api/admin/job-control/jobs/:id` | PUT | `admin.job_control.update` | Update job definition | `/job-control/jobs/{id}` |
| `/api/admin/job-control/jobs/:id` | DELETE | `admin.job_control.delete` | Delete job definition | `/job-control/jobs/{id}` |
| `/api/admin/job-control/jobs/:id/run` | POST | `admin.job_control.create` | Trigger run from job definition | `/job-control/jobs/{id}/run` |
| `/api/admin/job-control/schedules` | GET | `admin.job_control.read` | List schedules | `/job-control/schedules` |
| `/api/admin/job-control/schedules/:id` | GET | `admin.job_control.read` | Schedule detail | `/job-control/schedules/{id}` |
| `/api/admin/job-control/schedules` | POST | `admin.job_control.create` | Create schedule | `/job-control/schedules` |
| `/api/admin/job-control/schedules/:id` | PUT | `admin.job_control.update` | Update schedule | `/job-control/schedules/{id}` |
| `/api/admin/job-control/schedules/:id` | DELETE | `admin.job_control.delete` | Delete schedule | `/job-control/schedules/{id}` |
| `/api/admin/job-control/schedules/:id/trigger` | POST | `admin.job_control.create` | Trigger schedule immediately | `/job-control/schedules/{id}/trigger` |
| `/api/admin/job-control/runs` | GET | `admin.job_control.read` | List runs | `/job-control/runs` |
| `/api/admin/job-control/runs/:id` | GET | `admin.job_control.read` | Run detail | `/job-control/runs/{id}` |
| `/api/admin/job-control/runs/:id/retry` | POST | `admin.job_control.create` | Create retry run | `/job-control/runs/{id}/retry` |
| `/api/admin/job-control/runs/:id/cancel` | POST | `admin.job_control.update` | Cancel running/queued run | `/job-control/runs/{id}/cancel` |
| `/api/admin/job-control/runs/sync-dead-lettered` | POST | `admin.job_control.update` | Reconcile dead-letter state | `/job-control/runs/sync-dead-lettered` |
| `/api/admin/job-control/capacity` | GET | `admin.job_control.read` | Read runtime capacity summary | `/job-control/capacity` |
| `/api/admin/job-control/capacity/workers` | GET | `admin.job_control.read` | Read per-worker load, task families, and utilization window metrics | `/job-control/capacity/workers` |
| `/api/admin/job-control/capacity` | PUT | `admin.job_control.update` | Update capacity config (partially TODO-backed) | `/job-control/capacity` |

## Queue Operations (L4 admin routes)

L4 also provides queue inspection endpoints (`/job-control/queues/{queue_name}/*`) for Service Bus diagnostics.
These are operational/admin endpoints and should remain permission-gated if exposed through L3.

## Async Behavior

- Runs are enqueued and executed asynchronously by scheduler/workers.
- Retry/cancel/re-enqueue actions mutate run state and queue state.
- Dead-letter sync endpoint reconciles queue reality back into DB run status.

## Worker Monitoring Metrics

`/api/admin/job-control/capacity/workers` includes:

- busy/available workers
- current running jobs and running task types per worker
- total jobs (24h/all-time)
- time-under-load and load-total percentages (24h window)
- task family counts (scheduled/media upload/media processing/other)

## Common Error Contract

- `400`: malformed ids or invalid payload/query
- `401/403`: auth/permission failure
- `404`: run/schedule/job not found
- `409`: conflict state (e.g., action not allowed by current status)
- `500`: internal orchestration or queue/DB errors

## ADR/SAD Compliance Notes

- Aligns with ADR-0004 phased orchestration model.
- Heavy execution remains off request path (ADR-0007/0008, SAD async principle).
- L3 remains the public choke point for admin operations.
