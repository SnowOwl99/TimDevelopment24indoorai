# L5e Scheduler Tests

## Connection Tests

### `test_connections.py`

A standalone test script to verify all L5e Scheduler connections before deployment.

**What it tests:**
1. **Configuration Loading** - Verifies environment variables are set correctly
2. **Database Connection** - Tests App DB connection and basic queries
3. **Azure Service Bus** - Verifies ASB connection and Send permission
4. **Audit Database** - Tests audit DB connection (optional)
5. **Cron Calculation** - Verifies cron parsing and next run calculation

**Usage:**

```bash
# Run directly
python tests/test_connections.py

# Or with pytest
pytest tests/test_connections.py -v

# Or from the scheduler directory
cd L5_runtime/L5e_scheduler
python -m pytest tests/test_connections.py -v
```

**Requirements:**
- Environment variables must be set (via `.env` file or environment)
- Database must be accessible
- Azure Service Bus queue must exist
- ODBC Driver 18 for SQL Server must be installed (for local testing)

**Expected Output:**

```
============================================================
L5e Scheduler Connection Tests
============================================================

============================================================
TEST 1: Configuration Loading
============================================================
✓ Configuration loaded successfully
✓ DATABASE_URL is set
✓ SERVICE_BUS_CONNECTION_STRING is set
...

============================================================
TEST SUMMARY
============================================================
  config          ✓ PASS
  database        ✓ PASS
  servicebus      ✓ PASS
  audit           ✓ PASS
  cron            ✓ PASS
============================================================

✓ All critical tests passed! L5e Scheduler is ready to run.
```

## Running Tests

Make sure you have the test dependencies installed:

```bash
pip install -e ".[dev]"
```

Then run:

```bash
pytest tests/ -v
```


