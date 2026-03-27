-- =============================================================================
-- LucaNet Job Definitions & Schedules
-- =============================================================================
-- 4 jobs forming an event-driven pipeline:
--   1. lucanet.sync.dimensions  — CRON daily 06:00 UTC (only scheduled job)
--   2. lucanet.sync.facts       — triggered by dimensions on success
--   3. lucanet.build.aggregates — triggered by facts on success
--   4. lucanet.reconcile        — triggered by aggregates on success
--
-- L5e scheduler triggers job 1 via Azure Service Bus. Each subsequent job
-- is enqueued by its predecessor in the L5d worker (job chaining).
-- =============================================================================

USE [24Indoor]
GO

PRINT 'Creating LucaNet job definitions...'
PRINT ''

-- =============================================================================
-- 1. lucanet.sync.dimensions
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'lucanet.sync.dimensions')
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'LucaNet Sync Dimensions',
        'lucanet.sync.dimensions',
        1, 0, 300, 3, 'jobs-default', 1,
        'Sync all LucaNet dimension tables (9 tables, ~8K rows total) from source into lucanet.Dim*. Rebuilds AccountHierarchy. Triggers sync.facts on success.',
        'lucanet'
    );
    PRINT 'Created: lucanet.sync.dimensions'
END
ELSE PRINT 'Exists: lucanet.sync.dimensions'
GO

-- Schedule: daily at 06:00 UTC (after LucaNet nightly export at ~05:00)
IF NOT EXISTS (SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'lucanet.sync.dimensions')
BEGIN
    INSERT INTO jobs.JobSchedules (JobDefinitionId, CronExpression, Timezone, IsEnabled, SchedulePayloadJson)
    SELECT JD.JobDefinitionId, '0 6 * * *', 'UTC', 1, '{}'
    FROM jobs.JobDefinitions JD WHERE JD.JobType = 'lucanet.sync.dimensions';
    PRINT 'Schedule created: lucanet.sync.dimensions (daily 06:00 UTC)'
END
GO

-- =============================================================================
-- 2. lucanet.sync.facts (triggered by dimensions — no schedule)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'lucanet.sync.facts')
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'LucaNet Sync Facts',
        'lucanet.sync.facts',
        1, 0, 1800, 2, 'jobs-default', 1,
        'Sync all LucaNet facts (~9.4M rows, 60 periods) via DELETE+INSERT per period. Triggered by sync.dimensions. Triggers build.aggregates on success.',
        'lucanet'
    );
    PRINT 'Created: lucanet.sync.facts'
END
ELSE PRINT 'Exists: lucanet.sync.facts'
GO

-- =============================================================================
-- 3. lucanet.build.aggregates (triggered by facts — no schedule)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'lucanet.build.aggregates')
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'LucaNet Build Aggregates',
        'lucanet.build.aggregates',
        1, 0, 900, 2, 'jobs-default', 1,
        'Rebuild all 10 aggregate tables using shadow table + sp_rename atomic swap. Triggered by sync.facts. Triggers reconcile on success.',
        'lucanet'
    );
    PRINT 'Created: lucanet.build.aggregates'
END
ELSE PRINT 'Exists: lucanet.build.aggregates'
GO

-- =============================================================================
-- 4. lucanet.reconcile (triggered by aggregates — no schedule)
-- =============================================================================
IF NOT EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'lucanet.reconcile')
BEGIN
    INSERT INTO jobs.JobDefinitions (Name, JobType, IsEnabled, DefaultPriority, TimeoutSeconds, MaxAttempts, DefaultQueueName, SchemaVersion, Description, JobGroup)
    VALUES (
        'LucaNet Reconcile',
        'lucanet.reconcile',
        1, 0, 300, 2, 'jobs-default', 1,
        'Compare row counts and value sums between LucaNet source and local L5a copy. Updates SyncLog with reconciliation results. Final job in pipeline.',
        'lucanet'
    );
    PRINT 'Created: lucanet.reconcile'
END
ELSE PRINT 'Exists: lucanet.reconcile'
GO

PRINT ''
PRINT '=== LucaNet job definitions complete ==='
PRINT 'Jobs: lucanet.sync.dimensions (scheduled), lucanet.sync.facts,'
PRINT '      lucanet.build.aggregates, lucanet.reconcile (all event-driven)'
GO
