-- Migration: Add Department and JobTitle columns to um.Users table
-- Run this script to add support for persisting Entra ID department and job title
-- These fields will be used for automatic role assignment based on user attributes

-- Add Department column (nullable, can be updated from Entra ID token)
IF NOT EXISTS (
    SELECT 1 
    FROM sys.columns 
    WHERE object_id = OBJECT_ID('um.Users') 
    AND name = 'Department'
)
BEGIN
    ALTER TABLE um.Users
    ADD Department NVARCHAR(200) NULL;
    
    PRINT 'Added Department column to um.Users';
END
ELSE
BEGIN
    PRINT 'Department column already exists in um.Users';
END
GO

-- Add JobTitle column (nullable, can be updated from Entra ID token)
IF NOT EXISTS (
    SELECT 1 
    FROM sys.columns 
    WHERE object_id = OBJECT_ID('um.Users') 
    AND name = 'JobTitle'
)
BEGIN
    ALTER TABLE um.Users
    ADD JobTitle NVARCHAR(200) NULL;
    
    PRINT 'Added JobTitle column to um.Users';
END
ELSE
BEGIN
    PRINT 'JobTitle column already exists in um.Users';
END
GO

-- Optional: Add indexes for faster queries when filtering by department/job title
-- (Uncomment if you plan to query users by these fields frequently)

-- IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Users_Department')
-- BEGIN
--     CREATE NONCLUSTERED INDEX IX_Users_Department 
--     ON um.Users(Department) 
--     WHERE Department IS NOT NULL;
--     PRINT 'Created index IX_Users_Department';
-- END
-- GO

-- IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Users_JobTitle')
-- BEGIN
--     CREATE NONCLUSTERED INDEX IX_Users_JobTitle 
--     ON um.Users(JobTitle) 
--     WHERE JobTitle IS NOT NULL;
--     PRINT 'Created index IX_Users_JobTitle';
-- END
-- GO

PRINT 'Migration completed successfully!';
PRINT 'Department and JobTitle columns are now available in um.Users table.';
PRINT 'These fields will be automatically updated from Entra ID tokens on each login.';

