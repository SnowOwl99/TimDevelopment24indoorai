-- Create workforce.BudgetPrognosis table and data-pull permissions
-- Stores budgeted hours and personnel costs per venue per day,
-- uploaded via Excel files (temporary solution for data Nostradamus does not expose via API).
-- Run this script once against DB_App.

USE DB_App;
GO

-- ============================================================================
-- Step 1: Create workforce.BudgetPrognosis table
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'BudgetPrognosis' AND schema_id = SCHEMA_ID('workforce'))
BEGIN
    CREATE TABLE workforce.BudgetPrognosis (
        BudgetPrognosisId UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        OfficeId          UNIQUEIDENTIFIER NOT NULL,
        BudgetDate        DATE NOT NULL,
        BudgetHours       DECIMAL(12,4) NULL,
        PersonnelCosts    DECIMAL(12,2) NULL,
        UploadBatchId     UNIQUEIDENTIFIER NOT NULL,
        SourceFileName    NVARCHAR(500) NULL,
        UploadedBy        UNIQUEIDENTIFIER NULL,
        CreatedAt         DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt         DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),

        CONSTRAINT FK_BudgetPrognosis_OfficeId
            FOREIGN KEY (OfficeId) REFERENCES workforce.Offices(OfficeId),

        CONSTRAINT CK_BudgetPrognosis_BudgetHoursNonNegative
            CHECK (BudgetHours IS NULL OR BudgetHours >= 0),

        CONSTRAINT CK_BudgetPrognosis_PersonnelCostsNonNegative
            CHECK (PersonnelCosts IS NULL OR PersonnelCosts >= 0),

        CONSTRAINT UQ_BudgetPrognosis_OfficeDate
            UNIQUE (OfficeId, BudgetDate)
    );

    CREATE NONCLUSTERED INDEX IX_BudgetPrognosis_BudgetDate
        ON workforce.BudgetPrognosis (BudgetDate);

    CREATE NONCLUSTERED INDEX IX_BudgetPrognosis_OfficeId
        ON workforce.BudgetPrognosis (OfficeId);

    CREATE NONCLUSTERED INDEX IX_BudgetPrognosis_OfficeDate
        ON workforce.BudgetPrognosis (OfficeId, BudgetDate);

    CREATE NONCLUSTERED INDEX IX_BudgetPrognosis_UploadBatchId
        ON workforce.BudgetPrognosis (UploadBatchId);

    PRINT 'Table [workforce].[BudgetPrognosis] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [workforce].[BudgetPrognosis] already exists.';
END
GO

-- ============================================================================
-- Step 2: Create data-pull permissions
-- ============================================================================

-- data-pull.read
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'data-pull.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('data-pull.read', 'data-pull', 'read', 'View data pull uploads and status', 1);
    PRINT 'Permission [data-pull.read] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [data-pull.read] already exists.';
END

-- data-pull.manage
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'data-pull.manage')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('data-pull.manage', 'data-pull', 'manage', 'Upload and manage budget prognosis files', 1);
    PRINT 'Permission [data-pull.manage] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [data-pull.manage] already exists.';
END
GO

-- ============================================================================
-- Step 3: Assign permissions to VALAR role
-- ============================================================================
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');

    DECLARE @DPReadId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'data-pull.read');
    IF @DPReadId IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM um.RolePermissions WHERE RoleId = @ValarRoleId AND PermissionId = @DPReadId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId) VALUES (@ValarRoleId, @DPReadId);
        PRINT 'Permission [data-pull.read] assigned to VALAR role.';
    END

    DECLARE @DPManageId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'data-pull.manage');
    IF @DPManageId IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM um.RolePermissions WHERE RoleId = @ValarRoleId AND PermissionId = @DPManageId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId) VALUES (@ValarRoleId, @DPManageId);
        PRINT 'Permission [data-pull.manage] assigned to VALAR role.';
    END
END
GO

-- ============================================================================
-- Step 4: Assign permissions to SUPER_ADMIN role
-- ============================================================================
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');

    DECLARE @DPReadId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'data-pull.read');
    IF @DPReadId2 IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM um.RolePermissions WHERE RoleId = @SuperAdminRoleId AND PermissionId = @DPReadId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId) VALUES (@SuperAdminRoleId, @DPReadId2);
        PRINT 'Permission [data-pull.read] assigned to SUPER_ADMIN role.';
    END

    DECLARE @DPManageId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'data-pull.manage');
    IF @DPManageId2 IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM um.RolePermissions WHERE RoleId = @SuperAdminRoleId AND PermissionId = @DPManageId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId) VALUES (@SuperAdminRoleId, @DPManageId2);
        PRINT 'Permission [data-pull.manage] assigned to SUPER_ADMIN role.';
    END
END
GO

PRINT 'Budget prognosis schema and data-pull permissions setup completed.';
PRINT 'Users with VALAR or SUPER_ADMIN roles can now access data pull features.';
PRINT 'Note: Users must log out and log back in to refresh their AccessProfile.';
