-- ============================================================================
-- Facilities Bureau de Wit Job Definition
-- ============================================================================
-- Creates the job definition for Bureau de Wit sync in the jobs control system.
-- Job type: facilities.sync.bureau-de-wit
-- ============================================================================

PRINT 'Creating Facilities Bureau de Wit job definition...'

IF NOT EXISTS (
    SELECT 1
    FROM jobs.JobDefinitions
    WHERE JobType = 'facilities.sync.bureau-de-wit'
)
BEGIN
    INSERT INTO jobs.JobDefinitions (
        Name,
        JobType,
        IsEnabled,
        DefaultPriority,
        TimeoutSeconds,
        MaxAttempts,
        DefaultQueueName,
        SchemaVersion,
        Description
    )
    VALUES (
        'Facilities Bureau de Wit',
        'facilities.sync.bureau-de-wit',
        1,
        0,
        1800, -- 30 minutes
        3,
        'jobs-default',
        1,
        'Fetches audits and lab results from Bureau de Wit API using AccessKey authentication and paged continueat sync.'
    );

    PRINT 'Created job definition: facilities.sync.bureau-de-wit'
END
ELSE
BEGIN
    UPDATE jobs.JobDefinitions
    SET
        Name = 'Facilities Bureau de Wit',
        IsEnabled = 1,
        TimeoutSeconds = 3600, -- 60 minutes for larger incremental batches
        MaxAttempts = 3,
        DefaultQueueName = 'jobs-default',
        SchemaVersion = CASE WHEN SchemaVersion < 2 THEN 2 ELSE SchemaVersion END,
        Description = 'Fetches Bureau de Wit audits/lab results and supports ELT staging + curated merges for facilities reporting.'
    WHERE JobType = 'facilities.sync.bureau-de-wit';

    PRINT 'Job definition facilities.sync.bureau-de-wit already existed; updated key settings.'
END

-- If JobGroup column exists, make sure this job is grouped under "facilities".
IF COL_LENGTH('jobs.JobDefinitions', 'JobGroup') IS NOT NULL
BEGIN
    UPDATE jobs.JobDefinitions
    SET JobGroup = 'facilities'
    WHERE JobType = 'facilities.sync.bureau-de-wit'
      AND (JobGroup IS NULL OR JobGroup <> 'facilities');

    PRINT 'Ensured JobGroup=facilities for facilities.sync.bureau-de-wit'
END
ELSE
BEGIN
    PRINT 'JobGroup column not found; run docs/setup/add-job-group-column.sql if grouping is needed.'
END

PRINT 'Done.'

