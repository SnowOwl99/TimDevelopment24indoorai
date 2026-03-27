-- Email scheduled rule evaluation job
-- Creates the job definition and schedule for evaluating due scheduled mailing rules.

USE [24Indoor]
GO

PRINT 'Creating email job definitions...'
PRINT ''

-- Job definition: email.evaluate-scheduled-rules
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'email.evaluate-scheduled-rules')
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
        'Evaluate Scheduled Mailing Rules',
        'email.evaluate-scheduled-rules',
        1,
        0,
        120,
        3,
        'jobs-default',
        1,
        'Evaluates due scheduled mailing rules and enqueues individual emails to the email-send queue. Requires L4A_APP_SERVICES_URL and INTERNAL_S2S_SECRET.'
    );
    PRINT 'Created job definition: email.evaluate-scheduled-rules'
END
ELSE
BEGIN
    PRINT 'Job definition email.evaluate-scheduled-rules already exists, skipping.'
END

-- Schedule: every 5 minutes
IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'email.evaluate-scheduled-rules'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '*/5 * * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD
    WHERE JD.JobType = 'email.evaluate-scheduled-rules';
    PRINT 'Schedule created: email.evaluate-scheduled-rules (every 5 minutes, Europe/Amsterdam)'
END
ELSE
BEGIN
    PRINT 'Schedule for email.evaluate-scheduled-rules already exists, skipping.'
END

GO

PRINT ''
PRINT '=== Email Job Definitions Setup Complete ==='
PRINT 'Created/verified job definition for:'
PRINT '  - email.evaluate-scheduled-rules'
PRINT ''
GO
