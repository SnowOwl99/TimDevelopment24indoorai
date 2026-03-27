# Fix Empty Job Control (No Jobs/Schedules/Runs)

## Problem
Job Control pages show empty or mock data because:
1. Job definitions don't exist in the database (404 errors)
2. API calls are failing
3. Frontend is falling back to mock data

## Solution

### Step 1: Verify Job Definitions Exist

Run this SQL to check:

```sql
-- Run: docs/setup/verify-job-definitions-exist.sql
SELECT COUNT(*) FROM jobs.JobDefinitions;
```

**If count is 0**, run the job definitions script:

```sql
-- Run: docs/setup/create-workforce-job-definitions.sql
```

This creates 13 workforce job definitions:
- `workforce.sync.offices`
- `workforce.sync.departments`
- `workforce.sync.teams`
- `workforce.sync.functions`
- `workforce.sync.employees`
- `workforce.sync.hours`
- `workforce.sync.planning`
- `workforce.sync.sickness`
- `workforce.sync.leave`
- `workforce.sync.summaries`
- `workforce.sync.guest-types`
- `workforce.sync.turnover`
- `workforce.sync.prognosis`

### Step 2: Verify API is Working

Check browser DevTools Network tab:
- Look for `/api/admin/job-control/jobs` request
- Check if it returns 200 OK or 404/403
- If 404: Job definitions don't exist
- If 403: Permissions issue (log out and back in)
- If 200 but empty array: Job definitions exist but query returned none

### Step 3: Check L4a is Running

Verify L4a App Services is running:
```bash
curl http://localhost:8000/health
```

Should return: `{"status": "healthy"}`

### Step 4: Check Database Connection

Verify L4a can connect to the database:
- Check L4a logs for database connection errors
- Verify `L5a_DATABASE_URL` in `env/dev/app-services.env` is correct

### Step 5: Verify L3 Gateway Routing

Check L3 Gateway is forwarding requests:
- Check L3 Gateway logs
- Verify route `/api/admin/job-control/jobs` exists in `L3_gateway/src/routes/admin.routes.ts`

## After Fixing

1. **Refresh the page** - The frontend will now show real data (or empty state if no jobs)
2. **Check console** - Errors will be visible instead of hidden by mock data
3. **Create a schedule** - You should see the 13 workforce jobs in the dropdown

## Expected Behavior

After running the job definitions script:
- `/api/admin/job-control/jobs` should show 13 jobs
- `/api/admin/job-control/schedules` should show empty list (no schedules yet)
- `/api/admin/job-control/runs` should show empty list (no runs yet)
- You can create schedules and trigger jobs

