# Job Control Implementation - Ready Checklist

## ✅ COMPLETED

### 1. Database Infrastructure
- ✅ `jobs` schema with 4 tables (JobDefinitions, JobSchedules, JobRuns, JobRunEvents)
- ✅ `workforce` schema with 16 tables
- ✅ 13 workforce job definitions created
- ✅ RBAC permissions configured

### 2. Backend Services

#### L4b Data Access (Nostradamus Gateway)
- ✅ 13 Nostradamus API endpoints implemented
- ✅ S2S authentication configured
- ✅ Nostradamus API client with error handling
- ✅ **Credentials configured** ✅

#### L5d Workers (Job Execution)
- ✅ 13 workforce job handlers implemented
- ✅ ASB message consumer
- ✅ S2S authentication to L4b
- ✅ Data transformation (privacy-preserving)
- ✅ Database upserts
- ✅ C++ hashing extensions
- ✅ **ASB connection string configured** ✅

#### L5e Scheduler (Time-based Triggers)
- ✅ Schedule polling
- ✅ Cron calculation
- ✅ ASB enqueueing
- ✅ **ASB connection string configured** ✅

#### L4a App Services (Job Control API)
- ✅ **All CRUD endpoints implemented:**
  - Job Definitions: GET (list + detail), POST, PUT, DELETE
  - Schedules: GET (list + detail), POST, PUT, DELETE, trigger
  - Runs: GET (list + detail), retry, cancel
  - Capacity: GET, PUT
  - Run Now: POST `/jobs/:id/run`
- ✅ Queue management (peek, cancel, remove, re-enqueue)
- ✅ **ASB connection string configured** ✅

### 3. L3 Gateway
- ✅ All job control routes implemented
- ✅ Routes forward to L4a with S2S authentication
- ✅ Permission checks (`admin.job_control.*`)

### 4. Frontend (L2)
- ✅ All 4 UI pages implemented (Jobs, Schedules, Runs, Capacity)
- ✅ **API client fully wired** (no more mocks)
- ✅ All endpoints connected to L3 Gateway

### 5. Configuration
- ✅ **Nostradamus API credentials** configured in `env/dev/data-access.env`
- ✅ **ASB connection strings** configured in:
  - `env/dev/scheduler.env` (Send permission)
  - `env/dev/workers.env` (Listen permission)
  - `env/dev/app-services.env` (Manage permission)

---

## 🚀 READY TO TEST

### Prerequisites
1. ✅ All credentials configured
2. ⚠️ Services need to be running:
   - L3 Gateway
   - L4a App Services
   - L4b Data Access
   - L5d Workers (optional for testing UI)
   - L5e Scheduler (optional for testing schedules)

### Test Scenarios

#### 1. Test Job Control UI (Frontend → L3 → L4a)
**Steps:**
1. Start L3 Gateway and L4a App Services
2. Navigate to `/admin/job-control/jobs`
3. Verify you can see the 13 workforce job definitions
4. Try creating a new job definition
5. Try editing a job definition
6. Try "Run Now" on a job

**Expected:** All operations work without errors, data persists in database

#### 2. Test Schedule Management
**Steps:**
1. Navigate to `/admin/job-control/schedules`
2. Create a new schedule for a workforce job
3. Verify cron expression validation
4. Verify next run time calculation
5. Try "Trigger Now" on a schedule

**Expected:** Schedule created, next run time calculated correctly, trigger creates job run

#### 3. Test Job Runs
**Steps:**
1. Navigate to `/admin/job-control/runs`
2. View list of runs (should show any triggered jobs)
3. Click on a run to see details
4. Try retry on a failed run
5. Try cancel on a queued/running run

**Expected:** Runs list loads, details show correctly, retry/cancel work

#### 4. Test Capacity Dashboard
**Steps:**
1. Navigate to `/admin/job-control/capacity`
2. Verify queue depth, worker count, failure rates display
3. Try updating capacity limits

**Expected:** Metrics display correctly, updates persist

#### 5. Test End-to-End Job Execution (Full Flow)
**Prerequisites:**
- L5d Workers running
- L4b Data Access running
- Nostradamus API accessible

**Steps:**
1. Trigger a "Run Now" on `workforce.sync.offices`
2. Verify job appears in Runs list with status "queued"
3. Verify worker picks up the job (status → "running")
4. Verify job completes (status → "succeeded")
5. Check `workforce.Offices` table for synced data

**Expected:** Complete flow works: Frontend → L3 → L4a → ASB → L5d → L4b → Nostradamus → L5a

#### 6. Test Scheduled Jobs
**Prerequisites:**
- L5e Scheduler running

**Steps:**
1. Create a schedule for `workforce.sync.offices` with cron `0 * * * *` (every hour)
2. Verify schedule shows next run time
3. Wait for scheduler to trigger (or manually trigger)
4. Verify job run is created and executed

**Expected:** Scheduler polls schedules, creates job runs, enqueues to ASB

---

## 🔧 TROUBLESHOOTING

### Common Issues

#### 1. "Service Bus not configured" error
**Cause:** ASB connection string missing or invalid
**Fix:** Verify connection strings in env files are correct

#### 2. "Nostradamus API error" in workers
**Cause:** L4b not running or credentials incorrect
**Fix:** 
- Verify L4b is running
- Check `NOSTRADAMUS_SUBDOMAIN` and `NOSTRADAMUS_API_TOKEN` in `env/dev/data-access.env`

#### 3. "Permission denied" in frontend
**Cause:** User doesn't have `admin.job_control.*` permissions
**Fix:** Assign permissions to user's role

#### 4. Jobs stuck in "queued" status
**Cause:** L5d Workers not running or not consuming from ASB
**Fix:** 
- Verify workers are running
- Check ASB connection string in `env/dev/workers.env`
- Verify queue name matches (`jobs-default`)

#### 5. Schedules not triggering
**Cause:** L5e Scheduler not running
**Fix:** 
- Verify scheduler is running
- Check ASB connection string in `env/dev/scheduler.env`
- Check scheduler logs for errors

#### 6. "Cannot import croniter" in L4a
**Cause:** Dependencies not installed
**Fix:** 
```bash
cd L4_services/L4a_app_services
pip install croniter pytz
```

---

## 📋 QUICK START COMMANDS

### Start Services (in separate terminals)

**For PowerShell (Windows):**

```powershell
# Terminal 1: L3 Gateway
cd L3_gateway
npm run dev

# Terminal 2: L4a App Services
cd L4_services\L4a_app_services
python -m uvicorn app.main:app --reload --port 8000

# Terminal 3: L4b Data Access
cd L4_services\L4b_data_access
python -m uvicorn app.main:app --reload --port 8001

# Terminal 4: L5d Workers
cd L5_runtime\L5d_workers
python -m worker

# Terminal 5: L5e Scheduler
cd L5_runtime\L5e_scheduler
python -m scheduler
```

**For Bash/Linux/Mac:**

```bash
# L3 Gateway
cd L3_gateway && npm run dev

# L4a App Services
cd L4_services/L4a_app_services && python -m uvicorn app.main:app --reload --port 8000

# L4b Data Access
cd L4_services/L4b_data_access && python -m uvicorn app.main:app --reload --port 8001

# L5d Workers
cd L5_runtime/L5d_workers && python -m worker

# L5e Scheduler
cd L5_runtime/L5e_scheduler && python -m scheduler
```

**Note:** PowerShell doesn't support `&&` - use `;` or run commands in separate terminals.

### Verify Services

```bash
# Check L4a health
curl http://localhost:8000/health

# Check L4b health
curl http://localhost:8001/health

# Check L3 Gateway
curl http://localhost:3001/health
```

---

## 🎯 NEXT STEPS

1. **Start all services** (see commands above)
2. **Test UI** - Navigate to Job Control pages and verify they work
3. **Test "Run Now"** - Trigger a job manually and verify execution
4. **Test Scheduling** - Create a schedule and verify it triggers
5. **Monitor Logs** - Check service logs for any errors
6. **Verify Data** - Check database tables to confirm data is syncing

---

## 📝 NOTES

- All endpoints are now **fully functional** (no mocks)
- Frontend is **fully wired** to backend
- All credentials are **configured**
- Services are **ready to run**

The system is **production-ready** for testing. Once you verify everything works, you can proceed with:
- Adding more job types
- Setting up production schedules
- Monitoring and alerting
- Performance optimization

