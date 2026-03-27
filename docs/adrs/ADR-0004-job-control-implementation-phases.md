# ADR-0004: Job Control Center Implementation Phases

## Status

Accepted

## Context

The Job Control Center is designed to provide Prefect/Dagster-like orchestration capabilities with enhanced depth, control, and insights. The system needs to support:

- Job definitions, schedules, runs, and capacity management
- Real-time monitoring and execution history
- Advanced manual triggering with parameterization
- Rich logging, analytics, and performance insights
- Visual workflows, dependencies, and advanced scheduling (future)

Given the complexity and the need to demonstrate value quickly, we're implementing the system in phases, starting with frontend-only mockups that will be wired to backend APIs later.

## Decision

### Implementation Strategy: Frontend-First with Phased Backend Integration

**Phase 1: Core Orchestration (Frontend-Only, Mocked)**
- Enhanced run detail view with timeline, events, and logs
- Advanced manual trigger with parameterized runs
- Real-time status updates (simulated polling)
- Basic CRUD UI for jobs, schedules, runs

**Phase 2: Monitoring & Insights (Frontend-Only, Mocked)**
- Live dashboard with active runs and queue depth
- Advanced filtering and search capabilities
- Run comparison view
- Performance analytics (duration trends, success rates)
- Rich logging interface (structured logs, search, export)

**Phase 3: Backend Integration (L4a, L3, L5e, L5d)**
- L4a API endpoints for job control CRUD operations
- L3 Gateway routes with permission checks
- L5e Scheduler (reads schedules, enqueues to ASB)
- L5d Workers (consumes ASB, executes jobs, updates DB)
- Azure Service Bus integration
- Real-time status updates (replace mocked polling)

**Phase 4: Advanced Features (Backend + Frontend)**
- Job dependencies and workflow orchestration
- Visual DAG/flow visualization
- Advanced scheduling (visual cron builder, calendars)
- Fine-grained execution control (pause/resume, step-through)
- Approval workflows
- Multi-environment management
- Cost tracking and resource optimization
- Alerting and notifications

### Architecture Notes

**Current State (Phases 1-2):**
- Frontend pages use mocked data from `apiClient.jobControl.*` methods
- All API calls return mock data for demonstration purposes
- Database schema (`jobs.*` tables) exists and is ready for backend integration
- RBAC permissions are created and assigned

**Future State (Phases 3-4):**
- Frontend will call real L3 Gateway endpoints
- L3 will forward to L4a with S2S authentication
- L4a will read/write to `jobs.*` schema in App DB
- L5e Scheduler will poll `jobs.JobSchedules` and enqueue to Azure Service Bus
- L5d Workers will consume ASB messages and execute job logic
- Workers will update `jobs.JobRuns` and `jobs.JobRunEvents` tables
- Frontend will poll or use WebSocket for real-time updates

**Data Flow (Phase 3+):**
```
Frontend (L2) → L3 Gateway → L4a App Services → App DB (jobs.*)
                                                      ↓
                                              L5e Scheduler
                                                      ↓
                                              Azure Service Bus
                                                      ↓
                                              L5d Workers
                                                      ↓
                                              App DB (jobs.*)
```

## Consequences

### Positive
- **Rapid UI Development**: Frontend can be built and refined without waiting for backend
- **User Feedback**: Stakeholders can see and interact with the UI early
- **Clear Separation**: Frontend and backend can be developed in parallel
- **Incremental Integration**: Backend can be wired up incrementally without breaking frontend

### Negative
- **Mock Data Limitations**: Frontend cannot demonstrate real job execution until Phase 3
- **Double Work**: Some logic may need to be re-implemented when wiring to backend
- **Testing Challenges**: End-to-end testing requires Phase 3 completion

### Mitigation
- Mock data structure matches expected backend API responses exactly
- Frontend API client methods are already structured to accept real responses
- Database schema is designed upfront to support all planned features
- ADR documents the phased approach to avoid confusion

## Implementation Timeline

- **Phase 1**: Frontend-only core orchestration UI (Current)
- **Phase 2**: Frontend-only monitoring and insights (Next)
- **Phase 3**: Backend integration (L4a, L3, L5e, L5d) - When ready
- **Phase 4**: Advanced features (As needed)

## References

- Database Schema: `docs/setup/create-jobs-schema.sql`
- Permissions: `docs/setup/create-job-control-permissions.sql`
- Frontend Pages: `L2_frontend/src/app/admin/job-control/`
- API Client: `L2_frontend/src/lib/api/client.ts`

