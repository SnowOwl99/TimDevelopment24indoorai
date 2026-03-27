-- Remove the unique constraint on (OfficeId, Name) for Functions table
-- This allows multiple functions with the same name within the same office,
-- which is needed because different departments can have functions with the same name (e.g., "Zaal")

-- Check if the constraint exists and drop it
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Functions_OfficeId_Name' AND object_id = OBJECT_ID('workforce.Functions'))
BEGIN
    ALTER TABLE workforce.Functions DROP CONSTRAINT UQ_Functions_OfficeId_Name;
    PRINT 'Dropped unique constraint UQ_Functions_OfficeId_Name from workforce.Functions';
END
ELSE
BEGIN
    PRINT 'Constraint UQ_Functions_OfficeId_Name does not exist on workforce.Functions';
END

-- Note: Uniqueness is still enforced by UQ_Functions_SourceSystem_SourceKey,
-- which ensures each function from Nostradamus (identified by function_id) is unique.

