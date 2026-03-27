-- HR job definitions (Loket signature polling)
-- Creates the job definition and schedule for polling Loket contract signatures.

USE [24Indoor]
GO

PRINT 'Creating HR job definitions...'
PRINT ''

-- Job definition: loket.poll.signatures
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.poll.signatures')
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
        'Loket Signature Poll',
        'loket.poll.signatures',
        1,
        0,
        300,
        3,
        'jobs-default',
        1,
        'Polls Loket for pending contract signatures, updates hr.ContractActions and hr.EmployeeRequests. Converts to employee when fully signed. Requires L4B_DATA_ACCESS_URL and INTERNAL_S2S_SECRET.'
    );
    PRINT 'Created job definition: loket.poll.signatures'
END
ELSE
BEGIN
    PRINT 'Job definition loket.poll.signatures already exists, skipping.'
END

-- Schedule: every 15 minutes
IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.poll.signatures'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '*/15 * * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD
    WHERE JD.JobType = 'loket.poll.signatures';
    PRINT 'Schedule created: loket.poll.signatures (every 15 minutes, Europe/Amsterdam)'
END
ELSE
BEGIN
    PRINT 'Schedule for loket.poll.signatures already exists, skipping.'
END

GO

-- Job definition: loket.sync.employers
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.sync.employers')
BEGIN
    INSERT INTO jobs.JobDefinitions (
        Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts,
        DefaultQueueName, SchemaVersion, Description, JobGroup
    )
    VALUES (
        'Loket Employers Sync',
        'loket.sync.employers',
        1, 0, 300, 3, 'jobs-default', 1,
        'Sync employers from Loket API via L4b into hr.LoketEmployersSync.',
        'loket'
    );
    PRINT 'Created job definition: loket.sync.employers'
END
ELSE PRINT 'Job definition loket.sync.employers already exists.'

-- Schedule: daily at 6:00 AM Europe/Amsterdam
IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.sync.employers'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '0 6 * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'loket.sync.employers';
    PRINT 'Schedule created: loket.sync.employers (daily 6:00 AM)'
END
GO

-- Job definition: loket.sync.employees
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.sync.employees')
BEGIN
    INSERT INTO jobs.JobDefinitions (
        Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts,
        DefaultQueueName, SchemaVersion, Description, JobGroup
    )
    VALUES (
        'Loket Employees Sync',
        'loket.sync.employees',
        1, 0, 600, 3, 'jobs-default', 1,
        'Sync employees from Loket API per employer (hr.LoketEmployers) into hr.LoketEmployeesSync.',
        'loket'
    );
    PRINT 'Created job definition: loket.sync.employees'
END
ELSE PRINT 'Job definition loket.sync.employees already exists.'

-- Schedule: daily at 6:30 AM Europe/Amsterdam (after employers)
IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.sync.employees'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '30 6 * * *', 'Europe/Amsterdam', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'loket.sync.employees';
    PRINT 'Schedule created: loket.sync.employees (daily 6:30 AM)'
END
GO

PRINT ''
PRINT '=== HR Job Definitions Setup Complete ==='
PRINT 'Created/verified job definition for:'
PRINT '  - loket.poll.signatures'
PRINT '  - loket.sync.employers'
PRINT '  - loket.sync.employees'
PRINT ''
GO
