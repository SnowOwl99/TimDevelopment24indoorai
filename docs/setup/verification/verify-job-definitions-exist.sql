-- ============================================================================
-- Verify Job Definitions Exist
-- Run this to check if job definitions are in the database
-- ============================================================================

USE [24Indoor]
GO

PRINT '=== Checking Job Definitions ==='
PRINT ''

-- Count total job definitions
DECLARE @TotalCount INT;
SELECT @TotalCount = COUNT(*) FROM jobs.JobDefinitions;
PRINT 'Total job definitions: ' + CAST(@TotalCount AS VARCHAR(10));

IF @TotalCount = 0
BEGIN
    PRINT ''
    PRINT 'WARNING: No job definitions found!'
    PRINT 'Run docs/setup/create-workforce-job-definitions.sql to create them.'
END
ELSE
BEGIN
    PRINT ''
    PRINT 'Job definitions found:'
    SELECT 
        JobDefinitionId,
        Name,
        JobType,
        IsEnabled,
        DefaultQueueName,
        Description
    FROM jobs.JobDefinitions
    ORDER BY JobType;
END

PRINT ''
PRINT '=== Checking Job Schedules ==='
DECLARE @ScheduleCount INT;
SELECT @ScheduleCount = COUNT(*) FROM jobs.JobSchedules;
PRINT 'Total job schedules: ' + CAST(@ScheduleCount AS VARCHAR(10));

PRINT ''
PRINT '=== Checking Job Runs ==='
DECLARE @RunCount INT;
SELECT @RunCount = COUNT(*) FROM jobs.JobRuns;
PRINT 'Total job runs: ' + CAST(@RunCount AS VARCHAR(10));

