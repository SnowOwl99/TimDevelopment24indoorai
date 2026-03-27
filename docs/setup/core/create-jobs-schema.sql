-- Migration: Create jobs schema and job control tables
-- This schema supports job orchestration: definitions, schedules, runs, and events
-- System of record for job state, history, and execution tracking

-- Step 1: Create jobs schema
IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = 'jobs')
BEGIN
    EXEC('CREATE SCHEMA jobs');
    PRINT 'Schema [jobs] created successfully.';
END
ELSE
BEGIN
    PRINT 'Schema [jobs] already exists.';
END

-- Step 2: Create JobDefinitions table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'JobDefinitions' AND schema_id = SCHEMA_ID('jobs'))
BEGIN
    CREATE TABLE jobs.JobDefinitions (
        JobDefinitionId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        Name NVARCHAR(200) NOT NULL,  -- Display name, e.g. "Paid visitors KPI refresh"
        JobType NVARCHAR(100) NOT NULL,  -- Stable key, e.g. "kpi.paid_visitors_refresh", "nostradamus.sync.employees"
        IsEnabled BIT NOT NULL DEFAULT 1,
        DefaultPriority INT NOT NULL DEFAULT 0,  -- 0 = normal, higher = more urgent
        TimeoutSeconds INT NOT NULL DEFAULT 3600,  -- Default 1 hour
        MaxAttempts INT NOT NULL DEFAULT 3,  -- Default retry limit
        DefaultQueueName NVARCHAR(100) NOT NULL DEFAULT 'jobs-default',  -- ASB queue name
        SchemaVersion INT NOT NULL DEFAULT 1,  -- Payload versioning
        Description NVARCHAR(500) NULL,
        CreatedByUserId UNIQUEIDENTIFIER NULL,  -- FK to um.Users
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_JobDefinitions_CreatedByUserId 
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId),
        
        CONSTRAINT UQ_JobDefinitions_JobType 
            UNIQUE (JobType),
        
        -- Ensure priority is non-negative
        CONSTRAINT CK_JobDefinitions_PriorityNonNegative 
            CHECK (DefaultPriority >= 0),
        
        -- Ensure timeout is positive
        CONSTRAINT CK_JobDefinitions_TimeoutPositive 
            CHECK (TimeoutSeconds > 0),
        
        -- Ensure max attempts is positive
        CONSTRAINT CK_JobDefinitions_MaxAttemptsPositive 
            CHECK (MaxAttempts > 0)
    );
    
    -- Index for job type lookups
    CREATE NONCLUSTERED INDEX IX_JobDefinitions_JobType 
        ON jobs.JobDefinitions (JobType) WHERE IsEnabled = 1;
    
    -- Index for enabled jobs
    CREATE NONCLUSTERED INDEX IX_JobDefinitions_IsEnabled 
        ON jobs.JobDefinitions (IsEnabled) WHERE IsEnabled = 1;
    
    PRINT 'Table [jobs].[JobDefinitions] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [jobs].[JobDefinitions] already exists.';
END

-- Step 3: Create JobSchedules table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'JobSchedules' AND schema_id = SCHEMA_ID('jobs'))
BEGIN
    CREATE TABLE jobs.JobSchedules (
        JobScheduleId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        JobDefinitionId UNIQUEIDENTIFIER NOT NULL,
        CronExpression NVARCHAR(100) NULL,  -- e.g. "0 2 * * *" for daily at 2 AM
        Timezone NVARCHAR(50) NOT NULL DEFAULT 'Europe/Amsterdam',  -- IANA timezone
        NextRunAtUtc DATETIME2 NULL,  -- Computed/updated by scheduler
        LastRunAtUtc DATETIME2 NULL,
        IsEnabled BIT NOT NULL DEFAULT 1,
        SchedulePayloadJson NVARCHAR(MAX) NULL,  -- Optional override payload for scheduled runs
        Description NVARCHAR(500) NULL,
        CreatedByUserId UNIQUEIDENTIFIER NULL,  -- FK to um.Users
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_JobSchedules_JobDefinitionId 
            FOREIGN KEY (JobDefinitionId) REFERENCES jobs.JobDefinitions(JobDefinitionId) ON DELETE CASCADE,
        
        CONSTRAINT FK_JobSchedules_CreatedByUserId 
            FOREIGN KEY (CreatedByUserId) REFERENCES um.Users(UserId),
        
        -- Ensure at least cron expression is provided (or interval columns in future)
        CONSTRAINT CK_JobSchedules_HasSchedule 
            CHECK (CronExpression IS NOT NULL)
    );
    
    -- Index for scheduler polling (enabled schedules with next run due)
    CREATE NONCLUSTERED INDEX IX_JobSchedules_SchedulerPoll 
        ON jobs.JobSchedules (IsEnabled, NextRunAtUtc) 
        WHERE IsEnabled = 1 AND NextRunAtUtc IS NOT NULL;
    
    -- Index for job definition lookups
    CREATE NONCLUSTERED INDEX IX_JobSchedules_JobDefinitionId 
        ON jobs.JobSchedules (JobDefinitionId);
    
    PRINT 'Table [jobs].[JobSchedules] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [jobs].[JobSchedules] already exists.';
END

-- Step 4: Create JobRuns table
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'JobRuns' AND schema_id = SCHEMA_ID('jobs'))
BEGIN
    CREATE TABLE jobs.JobRuns (
        JobRunId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        JobDefinitionId UNIQUEIDENTIFIER NOT NULL,
        JobScheduleId UNIQUEIDENTIFIER NULL,  -- NULL if manually triggered
        TriggeredBy NVARCHAR(50) NOT NULL,  -- 'user', 'schedule', 'system'
        TriggeredByUserId UNIQUEIDENTIFIER NULL,  -- FK to um.Users (if triggered by user)
        ScheduledForUtc DATETIME2 NULL,  -- When it was scheduled to run
        EnqueuedAtUtc DATETIME2 NULL,  -- When scheduler sent to ASB
        StartedAtUtc DATETIME2 NULL,  -- When worker picked it up
        FinishedAtUtc DATETIME2 NULL,  -- When worker completed
        Status NVARCHAR(50) NOT NULL DEFAULT 'queued',  -- 'queued', 'running', 'succeeded', 'failed', 'cancelled'
        Attempt INT NOT NULL DEFAULT 1,  -- Current attempt number
        Priority INT NOT NULL DEFAULT 0,  -- Can override job definition default
        IdempotencyKey NVARCHAR(200) NULL,  -- Prevents double runs for same intent
        PayloadJson NVARCHAR(MAX) NULL,  -- Job args at time of run
        ResultSummaryJson NVARCHAR(MAX) NULL,  -- Small summary (counts, timings, etc.)
        ErrorCode NVARCHAR(100) NULL,  -- Error classification
        ErrorMessage NVARCHAR(MAX) NULL,  -- Full error message
        WorkerInstanceId NVARCHAR(100) NULL,  -- Which worker ran it
        CorrelationId NVARCHAR(100) NULL,  -- Trace across L3/L4/L5
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_JobRuns_JobDefinitionId 
            FOREIGN KEY (JobDefinitionId) REFERENCES jobs.JobDefinitions(JobDefinitionId),
        
        CONSTRAINT FK_JobRuns_JobScheduleId 
            FOREIGN KEY (JobScheduleId) REFERENCES jobs.JobSchedules(JobScheduleId) ON DELETE SET NULL,
        
        CONSTRAINT FK_JobRuns_TriggeredByUserId 
            FOREIGN KEY (TriggeredByUserId) REFERENCES um.Users(UserId),
        
        -- Ensure status is valid
        CONSTRAINT CK_JobRuns_StatusValid 
            CHECK (Status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
        
        -- Ensure triggered by is valid
        CONSTRAINT CK_JobRuns_TriggeredByValid 
            CHECK (TriggeredBy IN ('user', 'schedule', 'system')),
        
        -- Ensure attempt is positive
        CONSTRAINT CK_JobRuns_AttemptPositive 
            CHECK (Attempt > 0),
        
        -- Ensure priority is non-negative
        CONSTRAINT CK_JobRuns_PriorityNonNegative 
            CHECK (Priority >= 0)
    );
    
    -- Index for job definition lookups
    CREATE NONCLUSTERED INDEX IX_JobRuns_JobDefinitionId 
        ON jobs.JobRuns (JobDefinitionId);
    
    -- Index for schedule lookups
    CREATE NONCLUSTERED INDEX IX_JobRuns_JobScheduleId 
        ON jobs.JobRuns (JobScheduleId) WHERE JobScheduleId IS NOT NULL;
    
    -- Index for status filtering (common query)
    CREATE NONCLUSTERED INDEX IX_JobRuns_Status 
        ON jobs.JobRuns (Status, CreatedAt DESC);
    
    -- Index for user-triggered runs
    CREATE NONCLUSTERED INDEX IX_JobRuns_TriggeredByUserId 
        ON jobs.JobRuns (TriggeredByUserId) WHERE TriggeredByUserId IS NOT NULL;
    
    -- Index for idempotency key lookups
    CREATE NONCLUSTERED INDEX IX_JobRuns_IdempotencyKey 
        ON jobs.JobRuns (IdempotencyKey) WHERE IdempotencyKey IS NOT NULL;
    
    -- Index for correlation ID (tracing)
    CREATE NONCLUSTERED INDEX IX_JobRuns_CorrelationId 
        ON jobs.JobRuns (CorrelationId) WHERE CorrelationId IS NOT NULL;
    
    PRINT 'Table [jobs].[JobRuns] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [jobs].[JobRuns] already exists.';
END

-- Step 5: Create JobRunEvents table (optional but recommended for progress/logs)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'JobRunEvents' AND schema_id = SCHEMA_ID('jobs'))
BEGIN
    CREATE TABLE jobs.JobRunEvents (
        JobRunEventId BIGINT IDENTITY(1,1) PRIMARY KEY,
        JobRunId UNIQUEIDENTIFIER NOT NULL,
        EventAtUtc DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        Level NVARCHAR(20) NOT NULL,  -- 'info', 'warning', 'error'
        EventType NVARCHAR(50) NOT NULL,  -- 'progress', 'checkpoint', 'log', 'metric'
        Message NVARCHAR(MAX) NULL,
        DataJson NVARCHAR(MAX) NULL,  -- Optional structured data
        
        CONSTRAINT FK_JobRunEvents_JobRunId 
            FOREIGN KEY (JobRunId) REFERENCES jobs.JobRuns(JobRunId) ON DELETE CASCADE,
        
        -- Ensure level is valid
        CONSTRAINT CK_JobRunEvents_LevelValid 
            CHECK (Level IN ('info', 'warning', 'error', 'debug')),
        
        -- Ensure event type is valid
        CONSTRAINT CK_JobRunEvents_EventTypeValid 
            CHECK (EventType IN ('progress', 'checkpoint', 'log', 'metric', 'status_change'))
    );
    
    -- Index for job run event lookups (most common query)
    CREATE NONCLUSTERED INDEX IX_JobRunEvents_JobRunId 
        ON jobs.JobRunEvents (JobRunId, EventAtUtc ASC);
    
    -- Index for error filtering
    CREATE NONCLUSTERED INDEX IX_JobRunEvents_Level 
        ON jobs.JobRunEvents (Level, EventAtUtc DESC) WHERE Level = 'error';
    
    PRINT 'Table [jobs].[JobRunEvents] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [jobs].[JobRunEvents] already exists.';
END

-- Summary
PRINT '';
PRINT '=== Jobs Schema Setup Complete ===';
PRINT 'Created tables:';
PRINT '  - jobs.JobDefinitions (job templates)';
PRINT '  - jobs.JobSchedules (when to run)';
PRINT '  - jobs.JobRuns (execution history)';
PRINT '  - jobs.JobRunEvents (progress/logs)';
PRINT '';
PRINT 'Next steps:';
PRINT '1. Create job definitions via L4a API or SQL';
PRINT '2. Create schedules via frontend or SQL';
PRINT '3. Start L5e scheduler service';
PRINT '4. Start L5d worker service';
PRINT '5. Monitor via frontend UI';

