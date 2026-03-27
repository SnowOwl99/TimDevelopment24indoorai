-- Update EmploymentType CHECK constraint to include 'nul uren'
-- This allows employees with 0 or NULL contract hours to be marked as 'nul uren' (0 hour employees)

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Employees_EmploymentTypeValid' AND parent_object_id = OBJECT_ID('workforce.Employees'))
BEGIN
    ALTER TABLE workforce.Employees DROP CONSTRAINT CK_Employees_EmploymentTypeValid;
    PRINT 'Dropped existing CK_Employees_EmploymentTypeValid constraint';
END

ALTER TABLE workforce.Employees
ADD CONSTRAINT CK_Employees_EmploymentTypeValid 
    CHECK (EmploymentType IS NULL OR EmploymentType IN ('full-time', 'part-time', 'casual', 'temporary', 'nul uren'));

PRINT 'Updated CK_Employees_EmploymentTypeValid constraint to include ''nul uren''';

