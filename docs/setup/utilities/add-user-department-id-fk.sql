-- Add DepartmentId (nullable FK to um.Departments) to um.Users for department tagging.
-- Per ADR-0009: tagging users with departments is done in user management.
-- Run against the App DB (L5a) that hosts schema um.
-- If your schema/table names differ (e.g. UM, USERS), adjust um.Users and um.Departments below.

-- Step 1: Add column if it does not exist (column name is case-insensitive in this check)
IF COLUMNPROPERTY(OBJECT_ID(N'um.Users'), N'DepartmentId', N'ColumnId') IS NULL
BEGIN
    ALTER TABLE um.Users
    ADD DepartmentId INT NULL;
END
GO

-- Step 2: Add FK constraint if it does not exist
IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = N'FK_Users_Departments'
      AND parent_object_id = OBJECT_ID(N'um.Users')
)
BEGIN
    ALTER TABLE um.Users
    ADD CONSTRAINT FK_Users_Departments
    FOREIGN KEY (DepartmentId) REFERENCES um.Departments(DepartmentId);
END
GO

-- Step 3: Add index if it does not exist
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_Users_DepartmentId'
      AND object_id = OBJECT_ID(N'um.Users')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_Users_DepartmentId
    ON um.Users(DepartmentId)
    WHERE DepartmentId IS NOT NULL;
END
GO
