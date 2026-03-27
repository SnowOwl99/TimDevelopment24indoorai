-- ============================================================================
-- Migration: Deprecate hr.LoketEmployers and old sync tables
--
-- This script:
--   1. Migrates hr.LoketEmployers rows into um.VenueMappings (source_system='loket')
--   2. Drops the FK from hr.EmployeeRequests -> hr.LoketEmployers
--   3. Drops hr.LoketEmployers
--   4. Drops hr.LoketEmployersSync + hr.LoketEmployersSync_STAGING
--   5. Disables the old loket.sync.employers job definition
--
-- Prerequisites:
--   - um.VenueMappings table exists
--   - loket.Employers table exists (new reference data table)
--   - create-loket-schema.sql has been run
--   - create-loket-job-definitions.sql has been run (new jobs active)
--
-- Safe to re-run (all operations are idempotent).
-- ============================================================================

PRINT '=== Loket Employer Migration & Deprecation ==='
PRINT ''

-- ============================================================================
-- Step 1: Migrate hr.LoketEmployers -> um.VenueMappings
-- Only migrates rows that don't already have a 'loket' mapping for that venue.
-- ============================================================================

IF OBJECT_ID('hr.LoketEmployers', 'U') IS NOT NULL
BEGIN
    DECLARE @migrated INT = 0;

    INSERT INTO um.VenueMappings (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
    SELECT
        le.VenueId,
        'loket',
        le.LoketEmployerExternalId,
        le.EmployerName,
        0
    FROM hr.LoketEmployers le
    WHERE le.IsActive = 1
      AND NOT EXISTS (
          SELECT 1 FROM um.VenueMappings vm
          WHERE vm.VenueId = le.VenueId AND vm.SourceSystem = 'loket'
      );

    SET @migrated = @@ROWCOUNT;
    PRINT '  [OK] Migrated ' + CAST(@migrated AS VARCHAR(10)) + ' row(s) from hr.LoketEmployers to um.VenueMappings'
END
ELSE
BEGIN
    PRINT '  [SKIP] hr.LoketEmployers does not exist (already dropped)'
END
GO

-- ============================================================================
-- Step 2: Drop FK from hr.EmployeeRequests -> hr.LoketEmployers
-- The LoketEmployerId column is kept for historical reference but the FK is removed.
-- ============================================================================

IF EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_EmployeeRequests_LoketEmployerId'
      AND parent_object_id = OBJECT_ID('hr.EmployeeRequests')
)
BEGIN
    ALTER TABLE hr.EmployeeRequests DROP CONSTRAINT FK_EmployeeRequests_LoketEmployerId;
    PRINT '  [OK] Dropped FK constraint FK_EmployeeRequests_LoketEmployerId'
END
ELSE
BEGIN
    PRINT '  [SKIP] FK_EmployeeRequests_LoketEmployerId does not exist'
END
GO

-- ============================================================================
-- Step 3: Drop hr.LoketEmployers
-- Data has been migrated to um.VenueMappings in Step 1.
-- ============================================================================

IF OBJECT_ID('hr.LoketEmployers', 'U') IS NOT NULL
BEGIN
    DROP TABLE hr.LoketEmployers;
    PRINT '  [OK] Dropped table hr.LoketEmployers'
END
ELSE
BEGIN
    PRINT '  [SKIP] hr.LoketEmployers already dropped'
END
GO

-- ============================================================================
-- Step 4: Drop hr.LoketEmployersSync + staging
-- Replaced by loket.Employers (synced by loket.sync.employers-ref job).
-- No code reads from hr.LoketEmployersSync.
-- ============================================================================

IF OBJECT_ID('hr.LoketEmployersSync_STAGING', 'U') IS NOT NULL
BEGIN
    DROP TABLE hr.LoketEmployersSync_STAGING;
    PRINT '  [OK] Dropped table hr.LoketEmployersSync_STAGING'
END
ELSE
BEGIN
    PRINT '  [SKIP] hr.LoketEmployersSync_STAGING already dropped'
END
GO

IF OBJECT_ID('hr.LoketEmployersSync', 'U') IS NOT NULL
BEGIN
    DROP TABLE hr.LoketEmployersSync;
    PRINT '  [OK] Dropped table hr.LoketEmployersSync'
END
ELSE
BEGIN
    PRINT '  [SKIP] hr.LoketEmployersSync already dropped'
END
GO

-- ============================================================================
-- Step 5: Disable old loket.sync.employers job definition
-- Replaced by loket.sync.employers-ref (writes to loket.Employers).
-- We disable rather than delete so run history is preserved.
-- ============================================================================

IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.sync.employers' AND IsEnabled = 1)
BEGIN
    UPDATE jobs.JobDefinitions
    SET IsEnabled = 0,
        Description = Description + ' [DEPRECATED: replaced by loket.sync.employers-ref]'
    WHERE JobType = 'loket.sync.employers';
    PRINT '  [OK] Disabled job definition: loket.sync.employers'
END
ELSE IF EXISTS (SELECT 1 FROM jobs.JobDefinitions WHERE JobType = 'loket.sync.employers')
BEGIN
    PRINT '  [SKIP] loket.sync.employers already disabled'
END
ELSE
BEGIN
    PRINT '  [SKIP] loket.sync.employers job definition does not exist'
END
GO

-- Disable its schedule too
IF EXISTS (
    SELECT 1 FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.sync.employers' AND JS.IsEnabled = 1
)
BEGIN
    UPDATE JS
    SET JS.IsEnabled = 0
    FROM jobs.JobSchedules JS
    INNER JOIN jobs.JobDefinitions JD ON JS.JobDefinitionId = JD.JobDefinitionId
    WHERE JD.JobType = 'loket.sync.employers';
    PRINT '  [OK] Disabled schedule for loket.sync.employers'
END
GO

-- ============================================================================
-- Verification
-- ============================================================================

PRINT ''
PRINT '=== Verification ==='

-- Check migration result
DECLARE @loketMappings INT;
SELECT @loketMappings = COUNT(*) FROM um.VenueMappings WHERE SourceSystem = 'loket';
PRINT '  um.VenueMappings (loket): ' + CAST(@loketMappings AS VARCHAR(10)) + ' row(s)'

-- Confirm old tables are gone
IF OBJECT_ID('hr.LoketEmployers', 'U') IS NULL
    PRINT '  hr.LoketEmployers: DROPPED'
ELSE
    PRINT '  hr.LoketEmployers: STILL EXISTS (unexpected!)'

IF OBJECT_ID('hr.LoketEmployersSync', 'U') IS NULL
    PRINT '  hr.LoketEmployersSync: DROPPED'
ELSE
    PRINT '  hr.LoketEmployersSync: STILL EXISTS (unexpected!)'

IF OBJECT_ID('hr.LoketEmployersSync_STAGING', 'U') IS NULL
    PRINT '  hr.LoketEmployersSync_STAGING: DROPPED'
ELSE
    PRINT '  hr.LoketEmployersSync_STAGING: STILL EXISTS (unexpected!)'

-- Confirm new ref table is populated
DECLARE @loketRef INT;
SELECT @loketRef = COUNT(*) FROM loket.Employers WHERE IsActive = 1;
PRINT '  loket.Employers (active): ' + CAST(@loketRef AS VARCHAR(10)) + ' row(s)'

PRINT ''
PRINT '=== Migration Complete ==='
PRINT 'Next steps:'
PRINT '  1. Deploy updated L4a (employee_request_service resolves via um.VenueMappings)'
PRINT '  2. Deploy updated L5d (employees_sync reads from um.VenueMappings)'
PRINT '  3. Remove old LoketEmployersSyncJob from worker registration'
GO
