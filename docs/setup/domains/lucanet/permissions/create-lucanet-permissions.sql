-- Create finance.lucanet.read permission for LucaNet financial data access
-- Run this script to add the permission and assign it to appropriate roles

USE DB_App;
GO

-- Step 1: Create finance.lucanet.read permission
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'finance.lucanet.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description)
    VALUES ('finance.lucanet.read', 'finance.lucanet', 'read',
            'Read access to LucaNet financial BI data (accounts, organizations, facts, periods)');

    PRINT 'Permission [finance.lucanet.read] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [finance.lucanet.read] already exists.';
END
GO

-- Step 2: Assign to VALAR role (for testing/development)
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
    DECLARE @LnReadPermId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'finance.lucanet.read');

    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions
        WHERE RoleId = @ValarRoleId AND PermissionId = @LnReadPermId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId)
        VALUES (@ValarRoleId, @LnReadPermId);

        PRINT 'Permission [finance.lucanet.read] assigned to VALAR role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [finance.lucanet.read] already assigned to VALAR role.';
    END
END
GO

-- Step 3: Assign to SUPER_ADMIN role
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
    DECLARE @LnReadPermId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'finance.lucanet.read');

    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions
        WHERE RoleId = @SuperAdminRoleId AND PermissionId = @LnReadPermId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId)
        VALUES (@SuperAdminRoleId, @LnReadPermId2);

        PRINT 'Permission [finance.lucanet.read] assigned to SUPER_ADMIN role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [finance.lucanet.read] already assigned to SUPER_ADMIN role.';
    END
END
GO

PRINT 'LucaNet permissions setup completed.';
PRINT 'Users with VALAR or SUPER_ADMIN roles can now access LucaNet financial data.';
PRINT 'Note: Users must log out and log back in to refresh their AccessProfile (gotcha #34).';
