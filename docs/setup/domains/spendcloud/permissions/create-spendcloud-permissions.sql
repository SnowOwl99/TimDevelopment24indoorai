-- Create spendcloud.read permission for SpendCloud bookkeeping data (administrations, relations, invoices, summary).
-- Aligns with workforce.read and bdw.read: a dedicated read permission for the SpendCloud data domain.
-- L3 gates GET /api/invoices/spendcloud/* with requireAnyPermission(['spendcloud.read', 'invoices.read']),
-- so existing roles with only invoices.read keep access until you run this script and assign spendcloud.read.

USE DB_App;
GO

-- Step 1: Create spendcloud.read permission
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'spendcloud.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('spendcloud.read', 'spendcloud', 'read', 'Read access to SpendCloud bookkeeping data (administrations, relations, invoices, summary) for venue mapping and finance', 1);

    PRINT 'Permission [spendcloud.read] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [spendcloud.read] already exists.';
END

-- Step 2: Assign to VALAR role (typical dev/test role with invoice router access)
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
    DECLARE @SpendcloudReadPermissionId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'spendcloud.read');

    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions
        WHERE RoleId = @ValarRoleId AND PermissionId = @SpendcloudReadPermissionId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        VALUES (@ValarRoleId, @SpendcloudReadPermissionId, NULL);

        PRINT 'Permission [spendcloud.read] assigned to VALAR role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [spendcloud.read] already assigned to VALAR role.';
    END
END

-- Step 3: Assign to SUPER_ADMIN role
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
    DECLARE @SpendcloudReadPermissionId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'spendcloud.read');

    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions
        WHERE RoleId = @SuperAdminRoleId AND PermissionId = @SpendcloudReadPermissionId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        VALUES (@SuperAdminRoleId, @SpendcloudReadPermissionId2, NULL);

        PRINT 'Permission [spendcloud.read] assigned to SUPER_ADMIN role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [spendcloud.read] already assigned to SUPER_ADMIN role.';
    END
END

PRINT 'SpendCloud permissions setup completed.';
PRINT 'L3 allows either spendcloud.read or invoices.read for SpendCloud data endpoints; assign spendcloud.read to roles that need only bookkeeping data.';
