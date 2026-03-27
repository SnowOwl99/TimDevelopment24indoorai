-- ============================================================================
-- Enforce Job Groups for Workforce + Facilities + SpendCloud
-- ============================================================================
-- Ensures:
--   - all workforce.* jobs are grouped under "workforce"
--   - facilities.sync.bureau-de-wit is grouped under "facilities"
--   - all spendcloud.* jobs are grouped under "spendcloud"
--
-- Requires jobs.JobDefinitions.JobGroup column. If missing, run:
--   docs/setup/add-job-group-column.sql
-- ============================================================================

PRINT 'Ensuring JobGroups for workforce, facilities, and spendcloud jobs...'

IF COL_LENGTH('jobs.JobDefinitions', 'JobGroup') IS NULL
BEGIN
    PRINT 'JobGroup column not found in jobs.JobDefinitions.'
    PRINT 'Run docs/setup/add-job-group-column.sql first.'
    RETURN;
END

-- 1) Workforce jobs
UPDATE jobs.JobDefinitions
SET JobGroup = 'workforce'
WHERE JobType LIKE 'workforce.%'
  AND (JobGroup IS NULL OR JobGroup <> 'workforce');

PRINT 'Ensured JobGroup=workforce for workforce.* jobs'

-- 2) Bureau de Wit facilities job
UPDATE jobs.JobDefinitions
SET JobGroup = 'facilities'
WHERE JobType = 'facilities.sync.bureau-de-wit'
  AND (JobGroup IS NULL OR JobGroup <> 'facilities');

PRINT 'Ensured JobGroup=facilities for facilities.sync.bureau-de-wit'

-- 3) SpendCloud jobs
UPDATE jobs.JobDefinitions
SET JobGroup = 'spendcloud'
WHERE JobType LIKE 'spendcloud.%'
  AND (JobGroup IS NULL OR JobGroup <> 'spendcloud');

PRINT 'Ensured JobGroup=spendcloud for spendcloud.* jobs'

PRINT 'Done.'

