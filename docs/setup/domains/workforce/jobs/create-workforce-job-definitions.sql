-- ============================================================================
-- Workforce Job Definitions
-- ============================================================================
-- This script creates job definitions for all workforce data sync operations.
-- Jobs are grouped under the "Workforce" namespace (workforce.sync.*) for
-- easy filtering and organization in the job control UI.
--
-- Each job corresponds to syncing one table from the Nostradamus BI API.
-- Jobs are designed to be granular for maximum control and error isolation.
-- ============================================================================

USE [24Indoor]
GO

PRINT 'Creating Workforce job definitions...'
PRINT ''

-- Helper to check if a job definition already exists
DECLARE @JobDefinitionExists BIT;

-- ============================================================================
-- 1. Offices Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.offices')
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
        'Sync Offices',
        'workforce.sync.offices',
        1,  -- Enabled
        0,  -- Default priority
        1800,  -- 30 minutes timeout
        3,  -- Max 3 attempts
        'jobs-default',
        1,
        'Syncs office/filial data from Nostradamus BI API to workforce.Offices table. This is a foundational sync that should run before other organizational syncs.'
    );
    PRINT 'Created job definition: workforce.sync.offices'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.offices already exists, skipping.'
END

-- ============================================================================
-- 2. Departments Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.departments')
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
        'Sync Departments',
        'workforce.sync.departments',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs department/afdeling data from Nostradamus BI API to workforce.Departments table. Depends on offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.departments'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.departments already exists, skipping.'
END

-- ============================================================================
-- 3. Teams Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.teams')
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
        'Sync Teams',
        'workforce.sync.teams',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs team data from Nostradamus BI API to workforce.Teams table. Depends on offices and departments being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.teams'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.teams already exists, skipping.'
END

-- ============================================================================
-- 4. Functions Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.functions')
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
        'Sync Functions',
        'workforce.sync.functions',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs function/functie data from Nostradamus BI API to workforce.Functions table. Depends on offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.functions'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.functions already exists, skipping.'
END

-- ============================================================================
-- 5. Employees Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.employees')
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
        'Sync Employees',
        'workforce.sync.employees',
        1,
        0,
        3600,  -- 1 hour timeout (large dataset)
        3,
        'jobs-default',
        1,
        'Syncs employee/staff data from Nostradamus BI API to workforce.Employees table. Also generates EmployeeHash entries for privacy-preserving analytics. Depends on offices, departments, teams, and functions being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.employees'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.employees already exists, skipping.'
END

-- ============================================================================
-- 5b. Contracts Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.contracts')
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
        'Sync Contracts',
        'workforce.sync.contracts',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs contract (Contracten) data from Nostradamus BI API to workforce.Contracts table. Canonical source for contract_week_hours, contract_type, profile, cao. Depends on workforce.sync.employees (resolves card_id to EmployeeId).'
    );
    PRINT 'Created job definition: workforce.sync.contracts'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.contracts already exists, skipping.'
END

-- ============================================================================
-- 6. Hours Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.hours')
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
        'Sync Hours',
        'workforce.sync.hours',
        1,
        0,
        3600,  -- 1 hour timeout (large dataset, incremental sync)
        3,
        'jobs-default',
        1,
        'Syncs worked hours/uren data from Nostradamus BI API to workforce.Hours table. Typically runs incrementally (last 7-30 days). Depends on employees and offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.hours'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.hours already exists, skipping.'
END

-- ============================================================================
-- 7. Planning Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.planning')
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
        'Sync Planning',
        'workforce.sync.planning',
        1,
        0,
        3600,  -- 1 hour timeout (large dataset)
        3,
        'jobs-default',
        1,
        'Syncs scheduled shifts/rooster data from Nostradamus BI API to workforce.Planning table. Typically syncs next 4 weeks + past week. Depends on employees and offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.planning'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.planning already exists, skipping.'
END

-- ============================================================================
-- 8. Sickness Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.sickness')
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
        'Sync Sickness',
        'workforce.sync.sickness',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs sickness/ziekte data from Nostradamus BI API to workforce.Sickness table. Depends on employees and offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.sickness'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.sickness already exists, skipping.'
END

-- ============================================================================
-- 9. Leave Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.leave')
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
        'Sync Leave',
        'workforce.sync.leave',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs leave/vrije dagen data from Nostradamus BI API to workforce.Leave table. Depends on employees and offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.leave'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.leave already exists, skipping.'
END

-- ============================================================================
-- 10. Summaries Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.summaries')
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
        'Sync Summaries',
        'workforce.sync.summaries',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs daily revenue/omzet summaries from Nostradamus BI API to workforce.Summaries table. Typically runs daily. Depends on offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.summaries'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.summaries already exists, skipping.'
END

-- ============================================================================
-- 11. Guest Types Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.guest-types')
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
        'Sync Guest Types',
        'workforce.sync.guest-types',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs guest type/gast typen catalog from Nostradamus BI API to workforce.GuestTypes table. Depends on offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.guest-types'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.guest-types already exists, skipping.'
END

-- ============================================================================
-- 12. Turnover Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.turnover')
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
        'Sync Turnover',
        'workforce.sync.turnover',
        1,
        0,
        3600,  -- 1 hour timeout (article-level data can be large)
        3,
        'jobs-default',
        1,
        'Syncs detailed article-level turnover data from Nostradamus BI API to workforce.Turnover table. Typically runs daily. Depends on offices being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.turnover'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.turnover already exists, skipping.'
END

-- ============================================================================
-- 13. Prognosis Sync Job
-- ============================================================================
SET @JobDefinitionExists = 0;
IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'workforce.sync.prognosis')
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
        'Sync Prognosis',
        'workforce.sync.prognosis',
        1,
        0,
        1800,
        3,
        'jobs-default',
        1,
        'Syncs forecasted guests/spending data from Nostradamus BI API to workforce.Prognosis table. Depends on offices and guest types being synced first.'
    );
    PRINT 'Created job definition: workforce.sync.prognosis'
END
ELSE
BEGIN
    PRINT 'Job definition workforce.sync.prognosis already exists, skipping.'
END

-- ============================================================================
-- Summary
-- ============================================================================
PRINT ''
PRINT '=== Workforce Job Definitions Setup Complete ==='
PRINT 'Created/verified job definitions for:'
PRINT '  - workforce.sync.offices'
PRINT '  - workforce.sync.departments'
PRINT '  - workforce.sync.teams'
PRINT '  - workforce.sync.functions'
PRINT '  - workforce.sync.employees'
PRINT '  - workforce.sync.contracts'
PRINT '  - workforce.sync.hours'
PRINT '  - workforce.sync.planning'
PRINT '  - workforce.sync.sickness'
PRINT '  - workforce.sync.leave'
PRINT '  - workforce.sync.summaries'
PRINT '  - workforce.sync.guest-types'
PRINT '  - workforce.sync.turnover'
PRINT '  - workforce.sync.prognosis'
PRINT ''
PRINT 'All jobs are grouped under the "Workforce" namespace (workforce.sync.*)'
PRINT 'for easy filtering in the job control UI.'
PRINT ''
GO

