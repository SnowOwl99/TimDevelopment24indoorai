-- ============================================================================
-- Add JobGroup Column to JobDefinitions
-- ============================================================================
-- This script adds a JobGroup column to allow grouping/categorizing jobs
-- (e.g., "workforce", "finance", "hr", etc.)
-- 
-- Note: For Azure SQL Database, connect directly to the target database.
-- The USE statement is not supported in Azure SQL Database.
-- ============================================================================

PRINT 'Adding JobGroup column to jobs.JobDefinitions...'
PRINT ''

-- Check if column already exists
IF NOT EXISTS (
    SELECT 1 
    FROM sys.columns 
    WHERE object_id = OBJECT_ID('jobs.JobDefinitions') 
    AND name = 'JobGroup'
)
BEGIN
    PRINT 'Adding JobGroup column...'
    ALTER TABLE jobs.JobDefinitions
    ADD JobGroup NVARCHAR(100) NULL;
    
    PRINT 'JobGroup column added successfully'
    PRINT ''
END
ELSE
BEGIN
    PRINT 'JobGroup column already exists, skipping.'
    PRINT ''
END

-- Update existing workforce jobs to have group "workforce"
-- (This runs regardless of whether column was just added or already existed)
-- Use dynamic SQL to avoid parsing errors if column doesn't exist
IF EXISTS (
    SELECT 1 
    FROM sys.columns 
    WHERE object_id = OBJECT_ID('jobs.JobDefinitions') 
    AND name = 'JobGroup'
)
BEGIN
    PRINT 'Updating existing workforce jobs with JobGroup = ''workforce''...'
    
    DECLARE @UpdateSQL NVARCHAR(MAX);
    SET @UpdateSQL = N'
        UPDATE jobs.JobDefinitions
        SET JobGroup = ''workforce''
        WHERE JobType LIKE ''workforce.%''
          AND (JobGroup IS NULL OR JobGroup = '''');
    ';
    
    EXEC sp_executesql @UpdateSQL;
    
    DECLARE @UpdatedCount INT;
    SET @UpdatedCount = @@ROWCOUNT;
    PRINT 'Updated ' + CAST(@UpdatedCount AS VARCHAR(10)) + ' workforce job(s)'
    PRINT ''
END
ELSE
BEGIN
    PRINT 'JobGroup column does not exist, cannot update. Skipping update.'
    PRINT ''
END

-- Create index for better filtering performance
-- Only create index if column exists
-- Use dynamic SQL to avoid parsing errors
IF EXISTS (
    SELECT 1 
    FROM sys.columns 
    WHERE object_id = OBJECT_ID('jobs.JobDefinitions') 
    AND name = 'JobGroup'
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM sys.indexes 
        WHERE object_id = OBJECT_ID('jobs.JobDefinitions') 
        AND name = 'IX_JobDefinitions_JobGroup'
    )
    BEGIN
        PRINT 'Creating index IX_JobDefinitions_JobGroup...'
        
        DECLARE @IndexSQL NVARCHAR(MAX);
        SET @IndexSQL = N'
            CREATE NONCLUSTERED INDEX IX_JobDefinitions_JobGroup
            ON jobs.JobDefinitions(JobGroup);
        ';
        
        EXEC sp_executesql @IndexSQL;
        
        PRINT 'Index IX_JobDefinitions_JobGroup created successfully'
        PRINT ''
    END
    ELSE
    BEGIN
        PRINT 'Index IX_JobDefinitions_JobGroup already exists, skipping.'
        PRINT ''
    END
END
ELSE
BEGIN
    PRINT 'JobGroup column does not exist, cannot create index. Skipping index creation.'
    PRINT ''
END

PRINT 'Done!'

