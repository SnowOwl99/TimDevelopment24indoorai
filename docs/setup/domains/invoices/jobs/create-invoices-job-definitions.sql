-- Invoice Router Job Definitions
-- Creates the scheduled job definition for the Zoho Desk invoice sync pipeline.

USE [24Indoor]
GO

PRINT 'Creating Invoice Router job definitions...'
PRINT ''

DECLARE @JobDefinitionExists BIT;

-- invoices.router.zoho-sync
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'invoices.router.zoho-sync')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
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
        'Invoice Router - Zoho Sync',
        'invoices.router.zoho-sync',
        1,
        0,
        3600,
        3,
        'jobs-default',
        1,
        'Fetches open Zoho Desk tickets, downloads attachments, runs Document Intelligence extraction, classifies via LLM, and resolves routing. Processes all open tickets exhaustively (no page limit). Supports dry_run mode for classification without forwarding.'
    );
    PRINT 'Created job definition: invoices.router.zoho-sync'
END
ELSE
BEGIN
    PRINT 'Job definition invoices.router.zoho-sync already exists, skipping.'
END

-- invoices.router.reconcile-exact (automatic Exact status for reminders)
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'invoices.router.reconcile-exact')
    SET @JobDefinitionExists = 1;

IF @JobDefinitionExists = 0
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
        'Invoice Router - Reconcile with Exact',
        'invoices.router.reconcile-exact',
        1,
        0,
        300,
        3,
        'jobs-default',
        1,
        'Calls L4a to set reminder ExactStatus (received/paid) from exact.TransactionLines. Runs for exported_only reminders. Requires L4A_APP_SERVICES_URL and INTERNAL_S2S_SECRET; add l5d-workers to L4a ALLOWED_INTERNAL_SERVICES.'
    );
    PRINT 'Created job definition: invoices.router.reconcile-exact'
END
ELSE
BEGIN
    PRINT 'Job definition invoices.router.reconcile-exact already exists, skipping.'
END

-- Schedule: run reconcile-exact daily after TransactionLines sync (e.g. 06:30 UTC)
IF NOT EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JD.JobDefinitionId = JS.JobDefinitionId
    WHERE JD.JobType = 'invoices.router.reconcile-exact'
)
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '30 6 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD
    WHERE JD.JobType = 'invoices.router.reconcile-exact';
    PRINT 'Schedule created: invoices.router.reconcile-exact (daily 06:30 UTC)'
END
GO

-- Summary
PRINT ''
PRINT '=== Invoice Router Job Definitions Setup Complete ==='
PRINT 'Created/verified job definitions for:'
PRINT '  - invoices.router.zoho-sync'
PRINT '  - invoices.router.reconcile-exact'
PRINT ''
GO
