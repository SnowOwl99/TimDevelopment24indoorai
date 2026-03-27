# L5d Workers

Background job execution service for 24Indoor.AI.

## Responsibilities

- Execute background jobs (KPIs, exports, reports)
- Perform heavy computations asynchronously
- Fetch upstream data via L4b and selected external APIs
- Write results to App DB (L5a)
- Emit job-level audit events

## Architecture

### Service Access

- **L5c (Azure Service Bus)**: Consume job messages (Listen permission)
- **L5a (App DB)**: Read job definitions, write job results and workforce data
- **L4b (Data Access)**: Fetch upstream data from Nostradamus API
- **Audit Sink DB**: Write audit events (optional)

### Data Flow

```
L5e Scheduler / L4a → L5c (ASB) → L5d Workers → L5a (App DB)
                                          ↓
                                    L4b → L6 (Nostradamus)
```

## Configuration

Environment variables (see `env/dev/workers.env`):

- `DATABASE_URL`: SQL Server connection string for App DB (must be the same database as L4a’s `L5a_DATABASE_URL` so job run status updates are visible in the admin UI)
- `SERVICE_BUS_CONNECTION_STRING`: Azure Service Bus connection string (Listen permission)
- `L4B_DATA_ACCESS_URL`: Base URL for L4b Data Access service
- `BUREAU_DE_WIT_BASE_URL`: Base URL for Bureau de Wit API (default: `https://apibdw.ftbnl.eurofins.com:9292`)
- `BUREAU_DE_WIT_ACCESS_KEY`: AccessKey header value for Bureau de Wit API
- `BUREAU_DE_WIT_MAX_NUMBER_OF_AUDITS`: Default page size (`maxnumberofaudits`) for Bureau de Wit calls (default: `40`)
- `BUREAU_DE_WIT_MAX_NUMBER_OF_LABREPORTS`: Default page size (`maxnumberoflabreports`) for Bureau de Wit calls (default: `40`)
- `AUDIT_DATABASE_URL`: Optional audit database connection string
- `DEFAULT_QUEUE_NAME`: Queue name to consume from (default: "jobs-default")
- `MAX_CONCURRENT_JOBS`: Maximum concurrent job executions (default: 5)
- `LOG_LEVEL`: Logging level (default: "INFO")

## Job Handlers

### Workforce Sync Jobs

All workforce sync jobs are registered automatically:

- `workforce.sync.offices` - Sync offices/filial data
- `workforce.sync.departments` - Sync departments/afdeling data
- `workforce.sync.teams` - Sync teams data
- `workforce.sync.functions` - Sync functions/functie data
- `workforce.sync.employees` - Sync employees/staff data
- `workforce.sync.hours` - Sync worked hours/uren data
- `workforce.sync.planning` - Sync scheduled shifts/rooster data
- `workforce.sync.sickness` - Sync sickness/ziekte data
- `workforce.sync.leave` - Sync leave/vrije dagen data
- `workforce.sync.summaries` - Sync daily revenue/omzet summaries
- `workforce.sync.guest-types` - Sync guest types/gast typen catalog
- `workforce.sync.turnover` - Sync article-level turnover data
- `workforce.sync.prognosis` - Sync forecasted guests/spending data

### Facilities Jobs

- `facilities.sync.bureau-de-wit` - Fetch audits and lab results from Bureau de Wit API with incremental paging (`continueat`)

Optional payload fields for `facilities.sync.bureau-de-wit`:

- `include_audits` (bool, default `true`)
- `include_labresults` (bool, default `true`)
- `persist_raw` (bool, default `true`) to write source records into `facilities.BureauDeWitAuditsRaw` / `facilities.BureauDeWitLabResultsRaw`
- `materialize_audits_curated` (bool, default `false`) to flatten audits into ELT staging and run SQL merge into curated tables
- `continueat` (string timestamp used for both endpoints)
- `continueat_audits` / `continueat_labresults` (string timestamp overrides)
- `maxnumberofaudits` (int, default from env `BUREAU_DE_WIT_MAX_NUMBER_OF_AUDITS`)
- `maxnumberoflabreports` (int, default from env `BUREAU_DE_WIT_MAX_NUMBER_OF_LABREPORTS`)
- `max_pages` (int, default `500`) as a safety cap

## Efficiency (ADR-0008)

Workers are optimized for **fetching**, **processing**, and **storing** data with less work and fewer round-trips:

### Storing (batch commits)

- **Base class** (`WorkforceSyncJobBase`) commits in **batches** (default every 5,000 records) instead of one large transaction at the end.
- **Why it helps:** Shorter transactions reduce lock time and log growth; progress is persisted so a crash loses at most one batch. All workforce sync jobs inherit this.

### Processing (reference data preload)

- Jobs that resolve **office by AccountantId** (or office + guest type) per record now **preload** that data once before the upsert loop.
- **Summaries, Guest types, Turnover:** One query loads `AccountantId → OfficeId`; each record uses the in-memory map instead of a per-row `SELECT`.
- **Prognosis:** Preloads offices and guest types; each record resolves `(accountant_id, type_id) → (office_id, guest_type_id)` from memory.
- **Why it helps:** Removes N round-trips (one per record) and replaces them with 1–2 queries per job. For 10k records this can cut DB time significantly.

### Visibility (skip reasons)

- Jobs that can **skip** records (e.g. office not found) report **`skip_reasons`** in `result_summary` (e.g. `office_not_found: 5`).
- **Why it helps:** Job Run Details in the admin UI can show what caused skips without scanning logs.

### Fetching

- Fetch is still one L4b call per job (date range/filters in payload). **Incremental** sync (e.g. “last 7 days”) and **chunking** (split one big job into many small ones) are planned in ADR-0008 and will reduce data volume and allow parallel workers.

See `docs/adrs/ADR-0008-worker-efficiency-strategy.md` for the full strategy and next steps.

## Running

### Local Development

```bash
# Install dependencies
pip install -e .

# Set environment variables (or use .env file)
export DATABASE_URL="..."
export SERVICE_BUS_CONNECTION_STRING="..."
export L4B_DATA_ACCESS_URL="http://localhost:8001"

# Run worker
python -m worker
```

### Docker

```bash
docker build -t l5d-workers .
docker run --env-file env/dev/workers.env l5d-workers
```

## C++ Extensions

Performance-critical operations (hashing, bulk processing) are implemented in C++ with Python bindings via pybind11.

If C++ extensions fail to build, Python fallback implementations are used automatically.

## Testing

```bash
pytest tests/
```

