# L5d Workers Architecture

## 1. Purpose

The **L5d Workers** service executes background jobs asynchronously. It consumes job messages from Azure Service Bus, executes the business logic (fetching upstream data, processing, writing results), and updates job status in the App DB.

---

## 2. Responsibilities

### Core Functions

1. **Message Consumption**: Continuously consume job messages from Azure Service Bus (Listen permission)
2. **Job Execution**: Route messages to appropriate job handlers based on `job_type`
3. **Upstream Data Access**: Fetch data from Nostradamus API via L4b Data Access service (never direct L6 access)
4. **Data Transformation**: Transform and normalize data (privacy-preserving: hash IDs, remove PII)
5. **Database Writes**: Write results to App DB (L5a) - both job status and business data (workforce.* tables)
6. **Status Updates**: Update `JobRun` status: `queued` → `running` → `succeeded`/`failed`
7. **Audit Logging**: Emit job execution events to Audit Sink

### Constraints

- **No direct L6 access** - All upstream data must go through L4b
- **No public HTTP endpoints** - Workers are pure background services
- **No direct L4a access** - Communication is via ASB only
- **Read/Write L5a** - Can read job definitions and write job results + business data

---

## 3. Service Access

### Allowed Connections

| Service | Access Type | Purpose |
|---------|-------------|---------|
| **L5c (Azure Service Bus)** | Consume (Listen) | Receive job messages |
| **L5a (App DB)** | Read/Write | Read job definitions, write job results and workforce data |
| **L4b (Data Access)** | HTTP (Internal) | Fetch upstream data from Nostradamus API |
| **Audit Sink DB** | Write | Emit audit events |

### Forbidden Connections

- ❌ L6 (Upstream APIs) - Must go via L4b
- ❌ L4a, L4c services - Communication is via ASB only
- ❌ Frontend (L2) - No public endpoints
- ❌ Gateway (L3) - No public endpoints

---

## 4. Data Flow

### Complete Job Execution Flow

```
1. User clicks "Run Now" in Frontend (L2)
   ↓
2. L2 → L3 Gateway: POST /api/admin/job-control/jobs/:id/run
   ↓
3. L3 → L4a App Services: POST /internal/admin/job-control/jobs/:id/run
   ↓
4. L4a:
   a. Creates JobRun record (status='queued')
   b. Enqueues message to Azure Service Bus (L5c)
   ↓
5. L5d Worker consumes message from ASB
   ↓
6. L5d Worker:
   a. Updates JobRun status to 'running'
   b. Fetches data from Nostradamus via L4b → L6
   c. Transforms data (privacy-preserving)
   d. Upserts to workforce.* tables in L5a
   e. Updates JobRun: status='succeeded', result_summary_json={...}
   f. Emits audit event
   ↓
7. Frontend polls job status: L2 → L3 → L4a → L5a
```

### Scheduled Job Flow (via L5e Scheduler)

```
1. L5e Scheduler polls schedules
   ↓
2. L5e creates JobRun and enqueues to ASB
   ↓
3. L5d Workers process (same as steps 5-6 above)
```

---

## 5. Module Structure

```
L5_runtime/L5d_workers/
├── worker/
│   ├── __init__.py
│   ├── main.py                 # Main worker loop (ASB consumer)
│   ├── config.py               # Configuration (DB, ASB, L4b URL)
│   │
│   ├── consumer/               # ASB message consumption
│   │   ├── __init__.py
│   │   ├── servicebus.py       # ASB client (Listen permission)
│   │   └── message_handler.py # Parse messages, route to jobs
│   │
│   ├── store/                  # Database access
│   │   ├── __init__.py
│   │   ├── database.py         # DB connection & SQLAlchemy models
│   │   └── job_run.py          # Update JobRun status/results
│   │
│   ├── jobs/                   # Job handlers
│   │   ├── __init__.py
│   │   ├── registry.py         # Job type → handler mapping
│   │   ├── base.py             # Base job class
│   │   └── workforce/          # Workforce sync jobs
│   │       ├── __init__.py     # Register all workforce jobs
│   │       ├── base.py         # Base workforce sync class
│   │       ├── offices.py      # workforce.sync.offices
│   │       ├── departments.py  # workforce.sync.departments
│   │       ├── teams.py        # workforce.sync.teams
│   │       ├── functions.py    # workforce.sync.functions
│   │       ├── employees.py    # workforce.sync.employees
│   │       ├── hours.py        # workforce.sync.hours
│   │       ├── planning.py     # workforce.sync.planning
│   │       ├── sickness.py     # workforce.sync.sickness
│   │       ├── leave.py        # workforce.sync.leave
│   │       ├── summaries.py    # workforce.sync.summaries
│   │       ├── guest_types.py  # workforce.sync.guest-types
│   │       ├── turnover.py     # workforce.sync.turnover
│   │       └── prognosis.py    # workforce.sync.prognosis
│   │
│   ├── cpp/                    # C++ extensions (performance)
│   │   ├── __init__.py         # Python bindings with fallback
│   │   ├── hash.cpp            # Fast SHA-256 hashing
│   │   └── setup.py            # Build script
│   │
│   └── audit/                  # Audit logging
│       ├── __init__.py
│       └── logger.py           # Emit audit events
│
├── tests/
│   └── ...
│
├── pyproject.toml
├── Dockerfile
└── README.md
```

---

## 6. Message Format

Workers consume messages in the same format that L5e scheduler and L4a send:

```json
{
  "job_run_id": "uuid",
  "job_definition_id": "uuid",
  "job_type": "workforce.sync.employees",
  "payload_json": {
    "date_from": "2024-01-01",
    "date_to": "2024-01-31"
  },
  "priority": 0,
  "queue_name": "jobs-default",
  "scheduled_for_utc": "2024-01-15T03:00:00Z",
  "triggered_by": "user",
  "job_schedule_id": null
}
```

---

## 7. Workforce Sync Job Pattern

All workforce sync jobs follow this pattern:

1. **Fetch Data**: Call L4b endpoint (e.g., `/nostradamus/offices`)
2. **Transform**: Map L4b response to database format (privacy-preserving)
3. **Upsert**: Use SQL MERGE statements with `SourceSystem` + `SourceKey` for idempotency
4. **Hash Generation**: Generate hashes for privacy-preserving analytics (C++ extension for performance)
5. **Update Timestamps**: Set `LastSyncedAt` on all synced records

### Privacy-Preserving Transformations

- **Remove PII**: Names, emails, phone numbers, full addresses
- **Hash IDs**: Generate SHA-256 hashes for employee/office IDs
- **Keep Analytics Data**: Age (calculated from DOB), gender, city, country, contract details
- **Source Tracking**: All records have `SourceSystem='nostradamus'` and `SourceKey` (external ID)

---

## 8. C++ Extensions

Performance-critical operations are implemented in C++ with Python bindings:

- **Hashing**: Fast SHA-256 hashing for employee/office IDs
- **Bulk Processing**: High-performance data transformations (future)

If C++ extensions fail to build, Python fallback implementations are used automatically.

---

## 9. Configuration

Environment variables (see `env/dev/workers.env`):

- `DATABASE_URL`: SQL Server connection string for App DB
- `SERVICE_BUS_CONNECTION_STRING`: Azure Service Bus connection string (Listen permission)
- `L4B_DATA_ACCESS_URL`: Base URL for L4b Data Access service
- `AUDIT_DATABASE_URL`: Optional audit database connection string
- `DEFAULT_QUEUE_NAME`: Queue name to consume from (default: "jobs-default")
- `MAX_CONCURRENT_JOBS`: Maximum concurrent job executions (default: 5)
- `MESSAGE_RECEIVE_TIMEOUT`: Timeout for receiving messages (default: 30s)
- `MAX_MESSAGE_LOCK_DURATION`: Maximum message lock duration (default: 300s)
- `LOG_LEVEL`: Logging level (default: "INFO")
- `WORKER_INSTANCE_ID`: Unique identifier for this worker instance

---

## 10. Error Handling

- **Message Processing Errors**: Message is not completed, allowing retry or dead-letter
- **Job Execution Errors**: JobRun status set to `failed` with error code and message
- **Database Errors**: Transaction rollback, error logged, job marked as failed
- **L4b Errors**: Retry logic (future), or fail job with appropriate error code

---

## 11. Deployment

Workers run as containers on Azure Container Apps (ACA):

- **Scaling**: Auto-scale based on queue depth
- **Health Checks**: Monitor worker process health
- **Logging**: Application logs + audit events
- **Monitoring**: Job execution metrics, error rates, queue depth

---

## 12. Integration Points

### Frontend → L4a → ASB → L5d Flow

1. **Frontend**: User clicks "Run Now" → calls `POST /api/admin/job-control/jobs/:id/run`
2. **L4a**: Creates JobRun, enqueues to ASB → returns JobRun ID
3. **L5d**: Consumes message, executes job, updates status
4. **Frontend**: Polls job status via `GET /api/admin/job-control/runs/:id`

### L5e → ASB → L5d Flow

1. **L5e**: Polls schedules, creates JobRun, enqueues to ASB
2. **L5d**: Consumes message, executes job (same as above)

---

## 13. Security

- **Least Privilege**: ASB connection string has Listen permission only (no Send, no Manage)
- **No Public Endpoints**: Workers are not exposed to the internet
- **Internal Communication**: L4b calls use internal service-to-service authentication
- **Audit Trail**: All job executions are logged to Audit Sink

---

## 14. Performance Optimizations

- **C++ Extensions**: Fast hashing and bulk processing
- **Batch Upserts**: SQL MERGE statements for efficient database writes
- **Connection Pooling**: SQLAlchemy connection pooling for database access
- **Concurrent Processing**: Configurable max concurrent jobs
- **Message Locking**: Appropriate lock duration to prevent duplicate processing

---

## 15. Monitoring

Key metrics to monitor:

- **Queue Depth**: Number of messages waiting
- **Job Execution Rate**: Jobs processed per minute
- **Error Rate**: Percentage of failed jobs
- **Average Execution Time**: Time per job type
- **Worker Health**: Active worker instances

