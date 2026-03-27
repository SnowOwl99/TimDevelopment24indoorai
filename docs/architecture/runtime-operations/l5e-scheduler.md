# L5e Scheduler Architecture

## 1. Purpose

The **L5e Scheduler** is a background service responsible for triggering scheduled jobs based on time-based schedules defined in the App DB. It operates as a "dumb" scheduler—it reads schedules, calculates next run times, creates job run records, and enqueues messages to Azure Service Bus. It does **not** execute business logic or access upstream APIs.

---

## 2. Responsibilities

### Core Functions

1. **Schedule Polling**: Continuously polls the App DB for schedules that are due to run
2. **Cron Calculation**: Parses cron expressions and calculates next run times with timezone support
3. **Job Run Creation**: Creates `JobRun` records in the App DB with status `'queued'`
4. **Message Enqueueing**: Publishes job messages to Azure Service Bus for worker consumption
5. **Schedule Updates**: Updates `NextRunAtUtc` and `LastRunAtUtc` in schedules after triggering
6. **Audit Logging**: Emits "job triggered" events to the Audit Sink

### Constraints

- **Read-only** access to App DB (except for creating `JobRun` records and updating schedule timestamps)
- **No business logic** execution
- **No upstream API access** (L6)
- **No HTTP endpoints** (pure background service)
- **No direct access** to L4 services

---

## 3. Service Access

### Allowed Connections

| Service | Access Type | Purpose |
|---------|-------------|---------|
| **L5a (App DB)** | Read + Limited Write | Read schedules, create JobRuns, update schedule timestamps |
| **L5c (Azure Service Bus)** | Write | Enqueue job messages |
| **Audit Sink DB** | Write | Emit audit events |

### Forbidden Connections

- ❌ L4 services (L4a, L4b, L4c)
- ❌ Upstream APIs (L6)
- ❌ Frontend (L2)
- ❌ Gateway (L3)
- ❌ Workers (L5d) - communication is via ASB only

---

## 4. Data Flow

### Scheduled Job Trigger Flow

```
1. L5e Scheduler (polling loop)
   ↓
2. Query App DB: SELECT * FROM jobs.JobSchedules 
   WHERE IsEnabled = 1 AND NextRunAtUtc <= NOW()
   ↓
3. For each due schedule:
   a. Read job.JobDefinitions to get job metadata
   b. Calculate next run time (cron + timezone)
   c. INSERT INTO jobs.JobRuns (status='queued', ...)
   d. Enqueue message to Azure Service Bus
   e. UPDATE jobs.JobSchedules SET LastRunAtUtc=NOW(), NextRunAtUtc=<calculated>
   f. Emit audit event to Audit Sink
   ↓
4. L5d Workers consume from ASB and execute jobs
```

### Message Format (Azure Service Bus)

```json
{
  "job_run_id": "uuid",
  "job_definition_id": "uuid",
  "job_type": "nostradamus.sync.employees",
  "payload_json": {...},
  "priority": 0,
  "queue_name": "jobs-default",
  "scheduled_for_utc": "2024-01-15T03:00:00Z",
  "triggered_by": "schedule",
  "job_schedule_id": "uuid"
}
```

---

## 5. Module Structure

The scheduler is organized into clean, modular components:

```
L5_runtime/L5e_scheduler/
├── scheduler/
│   ├── __init__.py
│   ├── main.py              # Main polling loop orchestrator
│   ├── config.py            # Configuration loading from env
│   │
│   ├── store/               # Database access module
│   │   ├── __init__.py
│   │   ├── database.py      # DB connection & SQLAlchemy models
│   │   └── queries.py       # Schedule queries, JobRun creation
│   │
│   ├── cron/                # Cron calculation module
│   │   ├── __init__.py
│   │   └── calculator.py    # Cron parsing & next run calculation
│   │
│   ├── enqueue/             # Azure Service Bus module
│   │   ├── __init__.py
│   │   ├── servicebus.py     # ASB client & connection
│   │   └── message.py       # Message formatting & enqueueing
│   │
│   └── audit/               # Audit logging module
│       ├── __init__.py
│       └── logger.py        # Audit event emission
│
├── tests/
│   ├── __init__.py
│   ├── test_store.py
│   ├── test_cron.py
│   ├── test_enqueue.py
│   └── test_main.py
│
├── pyproject.toml           # Python dependencies
├── Dockerfile               # Container image
├── README.md                # Usage & development guide
└── .env.example             # Environment variable template
```

---

## 6. Module Responsibilities

### 6.1 Store Module (`scheduler/store/`)

**Purpose**: Database access for schedules and job runs

**Functions**:
- `get_due_schedules(db_session)` → List of schedules where `NextRunAtUtc <= NOW()`
- `get_job_definition(db_session, job_definition_id)` → Job definition metadata
- `create_job_run(db_session, job_definition_id, schedule_id, payload, priority, scheduled_for_utc)` → Creates `JobRun` record
- `update_schedule_timestamps(db_session, schedule_id, last_run_utc, next_run_utc)` → Updates schedule

**Database Models**:
- `JobSchedule` (SQLAlchemy model for `jobs.JobSchedules`)
- `JobDefinition` (SQLAlchemy model for `jobs.JobDefinitions`)
- `JobRun` (SQLAlchemy model for `jobs.JobRuns`)

---

### 6.2 Cron Module (`scheduler/cron/`)

**Purpose**: Cron expression parsing and next run time calculation

**Functions**:
- `parse_cron_expression(cron_str)` → Validates and parses cron expression
- `calculate_next_run(cron_expression, timezone, from_time)` → Returns next `datetime` (UTC)
- `validate_timezone(timezone_str)` → Validates IANA timezone string

**Dependencies**:
- `croniter` library for cron parsing
- `pytz` or `zoneinfo` for timezone handling

**Example**:
```python
next_run = calculate_next_run(
    cron_expression="0 3 * * *",  # Daily at 3 AM
    timezone="Europe/Amsterdam",
    from_time=datetime.utcnow()
)
# Returns: datetime(2024, 1, 16, 2, 0, 0)  # 2 AM UTC = 3 AM Amsterdam
```

---

### 6.3 Enqueue Module (`scheduler/enqueue/`)

**Purpose**: Azure Service Bus message publishing

**Functions**:
- `enqueue_job_run(job_run_id, job_definition_id, payload, priority, queue_name, scheduled_for_utc, job_schedule_id)` → Publishes message to ASB
- `get_servicebus_client(connection_string)` → Creates ASB client
- `format_job_message(...)` → Formats message JSON

**Dependencies**:
- `azure-servicebus` Python SDK

**Error Handling**:
- Retry logic for transient failures
- Dead-letter queue handling
- Logging of enqueue failures

---

### 6.4 Audit Module (`scheduler/audit/`)

**Purpose**: Emit audit events to Audit Sink

**Functions**:
- `log_job_triggered(schedule_id, job_run_id, job_definition_id, triggered_at)` → Writes audit event

**Audit Event Format**:
```json
{
  "event_type": "job_triggered",
  "event_at": "2024-01-15T03:00:00Z",
  "schedule_id": "uuid",
  "job_run_id": "uuid",
  "job_definition_id": "uuid",
  "job_type": "nostradamus.sync.employees",
  "triggered_by": "schedule",
  "scheduled_for_utc": "2024-01-15T03:00:00Z"
}
```

**Error Handling**:
- Audit failures should not crash the scheduler
- Log warnings if audit write fails

---

### 6.5 Main Module (`scheduler/main.py`)

**Purpose**: Orchestrates the polling loop

**Functions**:
- `main()` → Entry point, starts polling loop
- `poll_schedules()` → Single polling iteration
- `process_due_schedule(schedule)` → Processes one schedule (create run, enqueue, update)
- `graceful_shutdown()` → Handles SIGTERM/SIGINT

**Polling Loop**:
```python
while True:
    try:
        due_schedules = store.get_due_schedules(db_session)
        for schedule in due_schedules:
            process_due_schedule(schedule)
        time.sleep(POLL_INTERVAL_SECONDS)
    except Exception as e:
        logger.error(f"Polling error: {e}")
        time.sleep(POLL_INTERVAL_SECONDS)
```

**Configuration**:
- `SCHEDULER_POLL_INTERVAL_SECONDS` (default: 30)
- `SCHEDULER_MAX_BATCH_SIZE` (default: 100)
- `SCHEDULER_ENABLED` (default: true)

---

## 7. Configuration

### Environment Variables

```env
# Database (App DB - L5a)
DATABASE_URL=mssql+pyodbc://user:pass@server.database.windows.net:1433/db?driver=ODBC+Driver+18+for+SQL+Server&Encrypt=yes&TrustServerCertificate=no

# Azure Service Bus (L5c)
SERVICE_BUS_CONNECTION_STRING=Endpoint=sb://namespace.servicebus.windows.net/;SharedAccessKeyName=...;SharedAccessKey=...

# Audit Sink DB
AUDIT_DATABASE_URL=mssql+pyodbc://...

# Scheduler Settings
SCHEDULER_POLL_INTERVAL_SECONDS=30
SCHEDULER_MAX_BATCH_SIZE=100
SCHEDULER_ENABLED=true

# Logging
LOG_LEVEL=INFO
```

### Configuration Loading

The `config.py` module loads environment variables using `pydantic-settings`:

```python
from pydantic_settings import BaseSettings

class SchedulerConfig(BaseSettings):
    database_url: str
    service_bus_connection_string: str
    audit_database_url: str
    poll_interval_seconds: int = 30
    max_batch_size: int = 100
    enabled: bool = True
    log_level: str = "INFO"
    
    class Config:
        env_file = ".env"
```

---

## 8. Error Handling & Resilience

### Principles

1. **Fault Isolation**: Failure processing one schedule should not stop others
2. **Retry Logic**: Transient failures (DB connection, ASB) should retry with backoff
3. **Graceful Degradation**: Audit failures should not crash the scheduler
4. **Idempotency**: Safe to run multiple scheduler instances (DB handles concurrency)

### Error Scenarios

| Scenario | Handling |
|----------|----------|
| DB connection failure | Retry with exponential backoff, log error |
| Invalid cron expression | Skip schedule, log warning, mark as error |
| ASB enqueue failure | Retry up to 3 times, then log error and skip |
| Audit write failure | Log warning, continue processing |
| Schedule update failure | Log error, but job run already created |

---

## 9. Deployment

### Container Image

- **Base Image**: `python:3.11-slim`
- **Entry Point**: `python -m scheduler.main`
- **Health Check**: Process-based (if process dies, container restarts)

### Azure Container Apps

- **Min Replicas**: 1
- **Max Replicas**: 1 (single instance to avoid duplicate triggers)
- **CPU**: 0.25 cores
- **Memory**: 512 MB
- **Environment**: Same as other L5 services

### Scaling

The scheduler is designed to run as a **single instance**. Multiple instances could trigger duplicate jobs. If high availability is needed, use:
- Database-level locking (SELECT FOR UPDATE)
- Distributed lock (Redis)
- Leader election pattern

---

## 10. Monitoring & Observability

### Logging

- **Structured Logging**: JSON format for log aggregation
- **Log Levels**: DEBUG, INFO, WARNING, ERROR
- **Key Events**:
  - Schedule polled
  - Job run created
  - Message enqueued
  - Schedule updated
  - Errors and warnings

### Metrics (Future)

- Schedules polled per minute
- Jobs triggered per minute
- Enqueue success/failure rate
- Average processing time per schedule
- Database query latency

### Health Checks

- Process health: Container runtime monitors process
- Database connectivity: Periodic ping query
- ASB connectivity: Periodic connection test

---

## 11. Testing Strategy

### Unit Tests

- Cron calculation with various expressions and timezones
- Message formatting
- Schedule query logic
- Error handling

### Integration Tests

- Database queries with test DB
- ASB enqueueing with test namespace
- End-to-end: schedule → job run → message

### Test Data

- Mock schedules in test database
- Mock ASB namespace for message testing
- Timezone edge cases (DST transitions, etc.)

---

## 12. Security Considerations

### Database Access

- **Read-only** connection for schedule queries (principle of least privilege)
- **Limited write** scope: only `JobRuns` creation and schedule timestamp updates
- Connection string stored in Azure Key Vault (production)

### Service Bus Access

- **Shared Access Key (SAS) with "Send" permission only** (least privilege)
- L5e does NOT need "Listen" (consumption) or "Manage" (administration) permissions
- Permission breakdown:
  - **L5e Scheduler**: "Send" only (enqueue messages)
  - **L5d Workers**: "Listen" only (consume messages)
  - **L4a Admin Dashboard**: "Manage" (monitor queue, dead-letter, etc.)
- Connection string stored in Azure Key Vault

### Audit Trail

- All job triggers are audited
- Audit events include: schedule ID, job run ID, timestamp, job type

---

## 13. Future Enhancements

### Phase 2 Features

- **Misfire Handling**: Detect and handle missed runs
- **Schedule Validation**: Validate cron expressions on creation
- **Next Run Preview**: Calculate and display next 10 run times
- **Holiday Calendars**: Skip runs on holidays
- **Rate Limiting**: Prevent too-frequent runs

### Phase 3 Features

- **Distributed Locking**: Support multiple scheduler instances
- **Metrics Dashboard**: Real-time scheduler metrics
- **Alerting**: Notify on repeated failures

---

## 14. References

- **SAD**: `docs/architecture/SAD.md` - Section 4.4 L5e Scheduler
- **Module Network**: `docs/architecture/core-boundary/module-network.md` - L5e connections
- **Routing Policy**: `docs/architecture/core-boundary/routing-policy.md` - Section 4.5 Scheduled Jobs
- **Database Schema**: `docs/setup/create-jobs-schema.sql` - `jobs.JobSchedules` table
- **ADR-0004**: `docs/adrs/ADR-0004-job-control-implementation-phases.md` - Implementation phases

---

## 15. Summary

The L5e Scheduler is a **simple, focused service** that:
- Polls schedules from the App DB
- Calculates next run times using cron expressions
- Creates job run records
- Enqueues messages to Azure Service Bus
- Updates schedule timestamps
- Emits audit events

It is intentionally **"dumb"**—no business logic, no upstream access, no HTTP endpoints. This keeps it simple, reliable, and easy to reason about.

