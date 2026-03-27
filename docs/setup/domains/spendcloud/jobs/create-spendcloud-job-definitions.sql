-- ============================================================================
-- SpendCloud Job Definitions & Schedules
-- ============================================================================
-- Sync jobs that pull data from BigQuery (via L4b) into spendcloud.* tables.
-- L5e scheduler triggers these via Azure Service Bus -> L5d workers.
-- ============================================================================

USE [24Indoor]
GO

PRINT 'Creating SpendCloud job definitions...'
PRINT ''

DECLARE @JobDefinitionExists BIT;

-- ============================================================================
-- 1. Administrations Sync
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'spendcloud.sync.administrations')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'Sync SpendCloud Administrations',
        'spendcloud.sync.administrations',
        1, 0, 600, 3, 'jobs-default', 1,
        'Syncs administration entities from SpendCloud BigQuery (raw_00_administration) to spendcloud.Administrations. ~80 rows. Run before invoices.',
        'spendcloud'
    );
    PRINT 'Created: spendcloud.sync.administrations'
END
ELSE PRINT 'Exists: spendcloud.sync.administrations'
GO

-- ============================================================================
-- 2. Invoice Statuses Sync
-- ============================================================================
DECLARE @JobDefinitionExists BIT;
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'spendcloud.sync.invoice-statuses')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'Sync SpendCloud Invoice Statuses',
        'spendcloud.sync.invoice-statuses',
        1, 0, 300, 3, 'jobs-default', 1,
        'Syncs invoice status definitions from SpendCloud BigQuery (raw_01_invoice_status) to spendcloud.InvoiceStatuses. ~15 rows.',
        'spendcloud'
    );
    PRINT 'Created: spendcloud.sync.invoice-statuses'
END
ELSE PRINT 'Exists: spendcloud.sync.invoice-statuses'
GO

-- ============================================================================
-- 3. Relations Sync
-- ============================================================================
DECLARE @JobDefinitionExists BIT;
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'spendcloud.sync.relations')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'Sync SpendCloud Relations',
        'spendcloud.sync.relations',
        1, 0, 1800, 3, 'jobs-default', 1,
        'Syncs creditor/vendor relations from SpendCloud BigQuery (raw_00_relation) to spendcloud.Relations. ~7K rows.',
        'spendcloud'
    );
    PRINT 'Created: spendcloud.sync.relations'
END
ELSE PRINT 'Exists: spendcloud.sync.relations'
GO

-- ============================================================================
-- 4. Invoices Sync (bulk staging + MERGE)
-- ============================================================================
DECLARE @JobDefinitionExists BIT;
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'spendcloud.sync.invoices')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'Sync SpendCloud Invoices',
        'spendcloud.sync.invoices',
        1, 0, 3600, 3, 'jobs-default', 1,
        'Syncs invoice headers from SpendCloud BigQuery (raw_01_invoice) to spendcloud.Invoices via staging + MERGE. ~53K rows.',
        'spendcloud'
    );
    PRINT 'Created: spendcloud.sync.invoices'
END
ELSE PRINT 'Exists: spendcloud.sync.invoices'
GO

-- ============================================================================
-- 5. Invoice Lines Sync (bulk staging + MERGE)
-- ============================================================================
DECLARE @JobDefinitionExists BIT;
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'spendcloud.sync.invoice-lines')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'Sync SpendCloud Invoice Lines',
        'spendcloud.sync.invoice-lines',
        1, 0, 7200, 3, 'jobs-default', 1,
        'Syncs invoice line items from SpendCloud BigQuery (raw_01_invoice_line) to spendcloud.InvoiceLines via staging + MERGE. ~150K rows.',
        'spendcloud'
    );
    PRINT 'Created: spendcloud.sync.invoice-lines'
END
ELSE PRINT 'Exists: spendcloud.sync.invoice-lines'
GO

-- ============================================================================
-- Schedules (reference data daily at 02:00 UTC, transactional every 6h)
-- ============================================================================
PRINT ''
PRINT 'Creating SpendCloud job schedules...'

-- Administrations: daily at 02:00 UTC
IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'spendcloud.sync.administrations')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '0 2 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'spendcloud.sync.administrations';
    PRINT 'Schedule created: spendcloud.sync.administrations (daily 02:00 UTC)'
END
GO

-- Invoice Statuses: daily at 02:05 UTC
IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'spendcloud.sync.invoice-statuses')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '5 2 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'spendcloud.sync.invoice-statuses';
    PRINT 'Schedule created: spendcloud.sync.invoice-statuses (daily 02:05 UTC)'
END
GO

-- Relations: daily at 02:10 UTC
IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'spendcloud.sync.relations')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '10 2 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'spendcloud.sync.relations';
    PRINT 'Schedule created: spendcloud.sync.relations (daily 02:10 UTC)'
END
GO

-- Invoices: every 6 hours at :15 (02:15, 08:15, 14:15, 20:15)
IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'spendcloud.sync.invoices')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '15 2,8,14,20 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'spendcloud.sync.invoices';
    PRINT 'Schedule created: spendcloud.sync.invoices (every 6h at :15)'
END
GO

-- Invoice Lines: every 6 hours at :30 (02:30, 08:30, 14:30, 20:30)
IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'spendcloud.sync.invoice-lines')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '30 2,8,14,20 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'spendcloud.sync.invoice-lines';
    PRINT 'Schedule created: spendcloud.sync.invoice-lines (every 6h at :30)'
END
GO

-- ============================================================================
-- Ensure JobGroup on existing rows (idempotent migration)
-- ============================================================================
IF COL_LENGTH('jobs.JobDefinitions', 'JobGroup') IS NOT NULL
BEGIN
    UPDATE jobs.JobDefinitions
    SET JobGroup = 'spendcloud'
    WHERE JobType LIKE 'spendcloud.%'
      AND (JobGroup IS NULL OR JobGroup <> 'spendcloud');
    PRINT 'Ensured JobGroup=spendcloud for spendcloud.* jobs'
END
GO

PRINT ''
PRINT '========================================'
PRINT 'SpendCloud job definitions and schedules created.'
PRINT 'Reference data syncs daily at 02:00-02:10 UTC.'
PRINT 'Transactional data syncs every 6 hours.'
PRINT '========================================'
GO
