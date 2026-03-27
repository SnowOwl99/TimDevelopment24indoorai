-- Create exact.read permission for Exact Online data (divisions, future: GL accounts, journals, etc.).
-- Aligns with spendcloud.read and workforce.read: a dedicated read permission for the Exact data domain.
-- Used by venue management and other frontends that list Exact divisions.

USE DB_App;
GO

-- Step 1: Create exact.read permission
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'exact.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('exact.read', 'exact', 'read', 'Read access to Exact Online data (divisions, reference and transactional data) for venue mapping and reporting', 1);

    PRINT 'Permission [exact.read] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [exact.read] already exists.';
END

-- Step 2: Assign to VALAR role
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
    DECLARE @ExactReadPermissionId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'exact.read');

    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions
        WHERE RoleId = @ValarRoleId AND PermissionId = @ExactReadPermissionId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        VALUES (@ValarRoleId, @ExactReadPermissionId, NULL);

        PRINT 'Permission [exact.read] assigned to VALAR role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [exact.read] already assigned to VALAR role.';
    END
END

-- Step 3: Assign to SUPER_ADMIN role
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
    DECLARE @ExactReadPermissionId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'exact.read');

    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions
        WHERE RoleId = @SuperAdminRoleId AND PermissionId = @ExactReadPermissionId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        VALUES (@SuperAdminRoleId, @ExactReadPermissionId2, NULL);

        PRINT 'Permission [exact.read] assigned to SUPER_ADMIN role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [exact.read] already assigned to SUPER_ADMIN role.';
    END
END

PRINT 'Exact Online permissions setup completed.';
