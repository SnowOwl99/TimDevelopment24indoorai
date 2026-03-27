-- Add BirthDate to hr.EmployeeRequests for employee date of birth.
-- Run after create-hr-schema.sql. Idempotent.

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('hr.EmployeeRequests') AND name = 'BirthDate'
)
BEGIN
    ALTER TABLE hr.EmployeeRequests ADD BirthDate DATE NULL;
    PRINT 'Column [hr].[EmployeeRequests].[BirthDate] added.';
END
ELSE
    PRINT 'Column [hr].[EmployeeRequests].[BirthDate] already exists.';
GO
