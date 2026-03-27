# L5e Scheduler

Background service for triggering scheduled jobs based on cron schedules defined in the App DB.

## Overview

The L5e Scheduler is a "dumb" scheduler that:
- Polls the App DB for schedules that are due to run
- Calculates next run times using cron expressions and timezones
- Creates `JobRun` records with status `'queued'`
- Enqueues job messages to Azure Service Bus
- Updates schedule timestamps (`LastRunAtUtc`, `NextRunAtUtc`)
- Emits audit events to the Audit Sink

## Architecture

See `docs/architecture/l5e-scheduler.md` for detailed architecture documentation.

## Module Structure

```
scheduler/
├── main.py              # Main polling loop orchestrator
├── config.py            # Configuration loading
├── store/               # Database access
│   ├── database.py      # DB connection & models
│   └── queries.py       # Schedule queries, JobRun creation
├── cron/                # Cron calculation
│   └── calculator.py    # Cron parsing & next run calculation
├── enqueue/             # Azure Service Bus
│   ├── servicebus.py     # ASB client & enqueueing
│   └── message.py       # Message formatting
└── audit/               # Audit logging
    └── logger.py        # Audit event emission
```

## Configuration

Copy `.env.example` to `.env` and configure:

```env
# Database (App DB - L5a)
DATABASE_URL=mssql+pyodbc://...

# Azure Service Bus (L5c) - Send permission only (least privilege)
# L5e only needs to enqueue messages, not consume or manage
SERVICE_BUS_CONNECTION_STRING=Endpoint=sb://...

# Audit Sink DB
AUDIT_DATABASE_URL=mssql+pyodbc://...

# Scheduler Settings
SCHEDULER_POLL_INTERVAL_SECONDS=30
SCHEDULER_MAX_BATCH_SIZE=100
SCHEDULER_ENABLED=true

# Logging
LOG_LEVEL=INFO
```

## Running Locally

```bash
# Install dependencies
pip install -e .

# Run scheduler
python -m scheduler.main
```

## Running in Docker

```bash
docker build -t l5e-scheduler .
docker run --env-file .env l5e-scheduler
```

## Development

```bash
# Install dev dependencies
pip install -e ".[dev]"

# Run tests
pytest

# Format code
black scheduler/

# Lint code
ruff check scheduler/
```

## Deployment

The scheduler runs as a container on Azure Container Apps (ACA):
- **Min Replicas**: 1
- **Max Replicas**: 1 (single instance)
- **CPU**: 0.25 cores
- **Memory**: 512 MB

## Error Handling

- Failures processing one schedule don't stop others
- Transient failures (DB, ASB) retry with backoff
- Audit failures don't crash the scheduler
- All errors are logged

## Monitoring

- Structured logging (JSON format)
- Key events: schedule polled, job triggered, errors
- Health checks: process-based (container runtime)

## See Also

- Architecture: `docs/architecture/l5e-scheduler.md`
- SAD: `docs/architecture/SAD.md`
- Module Network: `docs/architecture/module-network.md`

