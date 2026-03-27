# Workforce API Contract (L3 Public)

Derived from:

- `L3_gateway/src/routes/workforce.routes.ts`
- `L4_services/L4a_app_services/app/api/v1/internal/workforce.py`
- SAD and accepted ADRs

## Contract Scope

- Public route base: `/api/workforce/*` (L3)
- Permission: all listed endpoints require `workforce.read`
- Authentication: session required (`sessionAuth`)

## Endpoint Catalog

| L3 Route | Method | Required query params | Optional query params | L4 route |
|---|---|---|---|---|
| `/api/workforce/dashboard/stats` | GET | `start_date`, `end_date` | `office_id` | `/workforce/dashboard/stats` |
| `/api/workforce/employees` | GET | — | `start_date`, `end_date`, `active_as_of_date`, `limit`, `offset`, `office_id`, `active_only` | `/workforce/employees` |
| `/api/workforce/departments` | GET | — | `office_id` | `/workforce/departments` |
| `/api/workforce/offices` | GET | — | `office_id` | `/workforce/offices` |
| `/api/workforce/sickness` | GET | `start_date`, `end_date` | `active_only`, `office_id` | `/workforce/sickness` |
| `/api/workforce/leave` | GET | — | `start_date`, `end_date`, `status`, `office_id` | `/workforce/leave` |
| `/api/workforce/planning-deployment` | GET | `start_date`, `end_date` | `office_id` | `/workforce/planning-deployment` |
| `/api/workforce/planning` | GET | `start_date`, `end_date` | `office_id` | `/workforce/planning` |
| `/api/workforce/analytics/offices` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/offices` |
| `/api/workforce/analytics/summaries` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/summaries` |
| `/api/workforce/analytics/prognosis-summaries` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/prognosis-summaries` |
| `/api/workforce/analytics/out-of-hours` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/out-of-hours` |
| `/api/workforce/analytics/employee-hours` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/employee-hours` |
| `/api/workforce/analytics/shifts-summary` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/shifts-summary` |
| `/api/workforce/analytics/stability` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/stability` |
| `/api/workforce/analytics/hr-issues` | GET | `end_date` | `office_id` | `/workforce/analytics/hr-issues` |
| `/api/workforce/analytics/hr-control-summary` | GET | `end_date` | `office_id` | `/workforce/analytics/hr-control-summary` |
| `/api/workforce/analytics/actual-personnel-costs` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/actual-personnel-costs` |
| `/api/workforce/analytics/budget-prognosis` | GET | `start_date`, `end_date` | `office_id` | `/workforce/analytics/budget-prognosis` |

## Scope Rules

L3 resolves accessible office IDs via L4a venue-access and passes them as scoped IDs to L4a workforce endpoints.

- If no accessible offices are found, L3 returns empty responses (shape-preserving per route).
- This behavior is contractually part of current implementation and should remain stable for consumers.

## Async and Heavy Work

- `dashboard/stats` may return async-backed results via L4a job orchestration patterns (`/dashboard/stats/result/{job_run_id}` in L4), per ADR-0007.
- Workforce sync itself is asynchronous in L5d/L5e and not called directly by these endpoints.

## Common Error Contract

- `400`: missing required query params (`start_date`, `end_date`, or `end_date` depending on route)
- `401/403`: auth or permission failure (`sessionAuth`, `workforce.read`)
- `500`: unhandled gateway/L4 errors

## ADR/SAD Compliance Notes

- L2 accesses workforce only via L3 public routes.
- L3 enforces permissions and scope.
- L4a performs business logic and calls L4b/DB according to SAD and module-network rules.
