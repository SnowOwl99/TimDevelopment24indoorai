-- ============================================================================
-- Job definitions for Loket reference data sync
-- Creates scheduled jobs for loket.Employers and loket.PayrollAdministrations.
-- Functions and DocumentTemplates are fetched on-demand from the HR UI.
-- ============================================================================

-- ============================================================================
-- Job Definitions
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.sync.employers-ref')
INSERT INTO jobs.JobDefinitions (
    Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts,
    DefaultQueueName, SchemaVersion, Description, JobGroup
)
VALUES (
    'Loket Employers Ref Sync',
    'loket.sync.employers-ref',
    1, 0, 300, 3, 'jobs-default', 1,
    'Syncs employer list from Loket API into loket.Employers reference table.',
    'loket'
);
GO

IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.sync.payroll-administrations')
INSERT INTO jobs.JobDefinitions (
    Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts,
    DefaultQueueName, SchemaVersion, Description, JobGroup
)
VALUES (
    'Loket Payroll Administrations Sync',
    'loket.sync.payroll-administrations',
    1, 0, 300, 3, 'jobs-default', 1,
    'Syncs payroll administrations per employer from Loket API into loket.PayrollAdministrations.',
    'loket'
);
GO

-- ============================================================================
-- Job Schedules
-- ============================================================================

IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.sync.employers-ref'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '0 6 * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'loket.sync.employers-ref';
    PRINT 'Schedule created: loket.sync.employers-ref (daily 06:00 Amsterdam)'
END
GO

IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.sync.payroll-administrations'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '30 6 * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'loket.sync.payroll-administrations';
    PRINT 'Schedule created: loket.sync.payroll-administrations (daily 06:30 Amsterdam)'
END
GO
