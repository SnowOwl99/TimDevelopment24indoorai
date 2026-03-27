-- Remove the unique constraint on (EmployeeId, OfficeId, Date) for Hours table
-- This allows employees to have multiple shifts on the same day (e.g., morning + afternoon shifts)
-- The SourceKey (hour_id) is already unique via UQ_Hours_SourceSystem_SourceKey constraint

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Hours_EmployeeId_OfficeId_Date' AND object_id = OBJECT_ID('workforce.Hours'))
BEGIN
    ALTER TABLE workforce.Hours DROP CONSTRAINT UQ_Hours_EmployeeId_OfficeId_Date;
    PRINT 'Dropped unique constraint UQ_Hours_EmployeeId_OfficeId_Date from workforce.Hours';
END
ELSE
BEGIN
    PRINT 'Unique constraint UQ_Hours_EmployeeId_OfficeId_Date does not exist on workforce.Hours, no action needed.';
END;

