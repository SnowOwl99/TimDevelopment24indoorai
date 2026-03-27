-- ============================================================================
-- Contract Deadline Alert Job Definition + Schedule
-- ============================================================================
-- Creates the job definition and schedule for contract deadline alerts.
-- Job type: contracts.deadline-alert
-- Schedule: daily at 08:00 Europe/Amsterdam
-- ============================================================================

PRINT 'Creating contract deadline alert job definition...'

IF NOT EXISTS (
    SELECT 1
    FROM jobs.JobDefinitions
    WHERE JobType = 'contracts.deadline-alert'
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
        'Contract Deadline Alerts',
        'contracts.deadline-alert',
        1,
        0,
        300, -- 5 minutes
        3,
        'jobs-default',
        1,
        'Generates deadline alerts for contracts approaching expiration, renewal, or cancellation deadlines.'
    );

    PRINT 'Created job definition: contracts.deadline-alert'
END
ELSE
BEGIN
    UPDATE jobs.JobDefinitions
    SET
        Name = 'Contract Deadline Alerts',
        IsEnabled = 1,
        TimeoutSeconds = 300,
        MaxAttempts = 3,
        DefaultQueueName = 'jobs-default',
        Description = 'Generates deadline alerts for contracts approaching expiration, renewal, or cancellation deadlines.'
    WHERE JobType = 'contracts.deadline-alert';

    PRINT 'Job definition contracts.deadline-alert already existed; updated.'
END

IF COL_LENGTH('jobs.JobDefinitions', 'JobGroup') IS NOT NULL
BEGIN
    UPDATE jobs.JobDefinitions
    SET JobGroup = 'contracts'
    WHERE JobType = 'contracts.deadline-alert'
      AND (JobGroup IS NULL OR JobGroup <> 'contracts');

    PRINT 'Ensured JobGroup=contracts for contracts.deadline-alert'
END
GO

-- ── Schedule ───────────────────────────────────────────────────────────────────

PRINT 'Creating schedule for contracts.deadline-alert...'

DECLARE @JobDefinitionId UNIQUEIDENTIFIER;

SELECT @JobDefinitionId = JobDefinitionId
FROM jobs.JobDefinitions
WHERE JobType = 'contracts.deadline-alert';

IF @JobDefinitionId IS NULL
BEGIN
    PRINT 'ERROR: Job definition contracts.deadline-alert does not exist.'
    RETURN;
END

IF NOT EXISTS (
    SELECT 1
    FROM jobs.JobSchedules
    WHERE JobDefinitionId = @JobDefinitionId
      AND ISNULL(Description, '') = 'Daily contract deadline alert check'
)
BEGIN
    INSERT INTO jobs.JobSchedules (
        JobDefinitionId,
        CronExpression,
        Timezone,
        IsEnabled,
        SchedulePayloadJson,
        Description
    )
    VALUES (
        @JobDefinitionId,
        '0 8 * * *', -- daily at 08:00
        'Europe/Amsterdam',
        1,
        N'{
  "days_ahead_list": [30, 14, 7]
}',
        'Daily contract deadline alert check'
    );

    PRINT 'Created schedule for contracts.deadline-alert (daily at 08:00)'
END
ELSE
BEGIN
    UPDATE jobs.JobSchedules
    SET
        CronExpression = '0 8 * * *',
        Timezone = 'Europe/Amsterdam',
        IsEnabled = 1,
        SchedulePayloadJson = N'{
  "days_ahead_list": [30, 14, 7]
}'
    WHERE JobDefinitionId = @JobDefinitionId
      AND ISNULL(Description, '') = 'Daily contract deadline alert check';

    PRINT 'Schedule already existed; updated.'
END

PRINT 'Done.'
