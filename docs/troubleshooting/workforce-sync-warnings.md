# Workforce Sync Warnings: "Office or Employee not found"

## Overview

When running workforce sync jobs, you may see warnings like:
- `"Office not found for department X, skipping"`
- `"Office or Employee not found for sickness Y, skipping"`
- `"Office or Department not found for team Z, skipping"`

These warnings indicate that a sync job is trying to link a record to a parent entity (office, employee, department, etc.) that doesn't exist in the database yet.

## Why These Warnings Occur

The workforce sync jobs have **data dependencies** - some jobs require other jobs to run first:

### Dependency Chain

1. **`workforce.sync.offices`** (no dependencies)
   - Must run first - all other jobs depend on offices

2. **`workforce.sync.departments`** (depends on: offices)
   - Requires offices to exist

3. **`workforce.sync.teams`** (depends on: offices, departments)
   - Requires both offices and departments

4. **`workforce.sync.functions`** (depends on: offices)
   - Requires offices

5. **`workforce.sync.employees`** (depends on: offices, optionally departments/teams/functions)
   - Requires offices (department/team/function are optional)

6. **`workforce.sync.hours`** (depends on: offices, employees)
   - Requires both offices and employees

7. **`workforce.sync.planning`** (depends on: offices, employees)
   - Requires both offices and employees

8. **`workforce.sync.sickness`** (depends on: offices, employees)
   - Requires both offices and employees

9. **`workforce.sync.leave`** (depends on: offices, employees)
   - Requires both offices and employees

## Common Scenarios

### Scenario 1: Jobs Run Out of Order

**Symptom**: Warnings appear when running jobs concurrently or in the wrong order.

**Example**:
```
WARNING: Office not found for department 'Sales', skipping
```

**Solution**: Run jobs in dependency order:
1. First: `workforce.sync.offices`
2. Then: `workforce.sync.departments`, `workforce.sync.functions`
3. Then: `workforce.sync.teams`
4. Then: `workforce.sync.employees`
5. Finally: `workforce.sync.hours`, `workforce.sync.planning`, `workforce.sync.sickness`, `workforce.sync.leave`

### Scenario 2: Missing Dependencies

**Symptom**: Warnings appear even after running dependencies.

**Example**:
```
WARNING: Employee not found for sickness 12345:2024-01-15 (employee_id=12345, office_id=1)
```

**Possible Causes**:
1. The employee hasn't been synced yet (run `workforce.sync.employees` first)
2. The employee belongs to a different office than specified in the sickness record
3. The `employee_id` or `office_id` in the Nostradamus data doesn't match the `SourceKey` in the database

**Solution**: 
- Check if the employee exists: `SELECT * FROM workforce.Employees WHERE SourceKey = '12345'`
- Check if the office exists: `SELECT * FROM workforce.Offices WHERE SourceKey = '1'`
- Verify the `SourceKey` values match what's in the Nostradamus API

### Scenario 3: Source Key Mismatch

**Symptom**: Warnings appear even though the office/employee appears to exist.

**Example**:
```
WARNING: Office not found for department 'Sales' (office_id=100)
Existing offices: ['Office A (SourceKey=1)', 'Office B (SourceKey=2)']
```

**Possible Causes**:
- The `office_id` from Nostradamus (`100`) doesn't match any `SourceKey` in the database
- The office was synced with a different `SourceKey` value

**Solution**: 
- Check the Nostradamus API response to see what `office_id` values are being returned
- Verify that `workforce.sync.offices` is correctly mapping `office_id` to `SourceKey`
- Check the `transform_record` method in the sync job to ensure field mapping is correct

## Enhanced Logging

The sync jobs now provide detailed diagnostic information:

### Example 1: Office Not Synced Yet
```
WARNING: Office not found for department 'Sales' (office_id=100).
No offices synced yet. Run workforce.sync.offices first. Skipping department.
```

### Example 2: Office Exists But Different SourceKey
```
WARNING: Office not found for department 'Sales' (office_id=100).
Existing offices: ['Main Office (SourceKey=1)', 'Branch Office (SourceKey=2)'].
This may indicate: 1) Office not synced yet (run workforce.sync.offices first),
2) Source key mismatch, or 3) Invalid office_id in Nostradamus data. Skipping department.
```

### Example 3: Employee Not Synced Yet
```
WARNING: Employee not found for sickness 12345:2024-01-15 (employee_id=12345, office_id=1).
Run workforce.sync.employees first. Skipping sickness record.
```

### Example 4: Relationship Mismatch
```
WARNING: Office/Employee relationship not found for hours 12345:1:2024-01-15
(office_id=1, employee_id=12345).
Employee may belong to different office. Skipping hours record.
```

## Recommended Sync Order

For initial sync or full refresh:

1. **Organizational Structure** (run in order):
   ```
   workforce.sync.offices
   workforce.sync.departments
   workforce.sync.teams
   workforce.sync.functions
   workforce.sync.guest-types
   ```

2. **Employee Master Data**:
   ```
   workforce.sync.employees
   ```

3. **Time-based Transactional Data** (can run in parallel after employees):
   ```
   workforce.sync.hours
   workforce.sync.planning
   ```

4. **Absence Data** (can run in parallel after employees):
   ```
   workforce.sync.sickness
   workforce.sync.leave
   ```

5. **Revenue Data** (can run in parallel):
   ```
   workforce.sync.summaries
   workforce.sync.turnover
   workforce.sync.prognosis
   ```

## Troubleshooting Steps

1. **Check if dependencies are synced**:
   ```sql
   SELECT COUNT(*) FROM workforce.Offices;
   SELECT COUNT(*) FROM workforce.Departments;
   SELECT COUNT(*) FROM workforce.Employees;
   ```

2. **Check SourceKey values**:
   ```sql
   SELECT SourceKey, Name FROM workforce.Offices;
   SELECT SourceKey FROM workforce.Employees LIMIT 10;
   ```

3. **Verify Nostradamus API response**:
   - Check what `office_id` / `employee_id` values are returned
   - Compare with `SourceKey` values in the database

4. **Check job execution order**:
   - Review job run history in the Job Control UI
   - Ensure dependencies completed successfully before running dependent jobs

5. **Review enhanced warning messages**:
   - The new logging will tell you exactly what's missing
   - Follow the suggestions in the warning messages

## Expected Behavior

- **First-time sync**: Warnings are expected if jobs run out of order. Run jobs in dependency order.
- **Incremental sync**: Warnings may appear if:
  - New offices/employees are added to Nostradamus but not synced yet
  - Data quality issues in Nostradamus (invalid references)
  - Source key mismatches

## When to Investigate

Investigate if warnings persist after:
1. Running all jobs in the correct order
2. Verifying all dependencies are synced
3. Confirming SourceKey values match between Nostradamus and the database

In these cases, the issue is likely:
- Data quality problem in Nostradamus (invalid references)
- Source key mapping issue in the sync job's `transform_record` method
- Missing data in Nostradamus (office/employee was deleted but still referenced)

