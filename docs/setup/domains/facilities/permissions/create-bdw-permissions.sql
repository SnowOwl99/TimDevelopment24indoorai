-- Create bdw.read permission for Bureau de Wit dashboard
-- Run this script to add the permission and assign it to appropriate roles

USE DB_App;
GO

-- Step 1: Create bdw.read permission
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'bdw.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description)
    VALUES ('bdw.read', 'bdw', 'read', 'Read access to Bureau de Wit inspection audit data for dashboards');
    
    PRINT 'Permission [bdw.read] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [bdw.read] already exists.';
END

-- Step 2: Assign to VALAR role (for testing/development)
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
    DECLARE @BdwReadPermissionId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'bdw.read');
    
    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions 
        WHERE RoleId = @ValarRoleId AND PermissionId = @BdwReadPermissionId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId)
        VALUES (@ValarRoleId, @BdwReadPermissionId);
        
        PRINT 'Permission [bdw.read] assigned to VALAR role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [bdw.read] already assigned to VALAR role.';
    END
END

-- Step 3: Assign to SUPER_ADMIN role
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
    DECLARE @BdwReadPermissionId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'bdw.read');
    
    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions 
        WHERE RoleId = @SuperAdminRoleId AND PermissionId = @BdwReadPermissionId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId)
        VALUES (@SuperAdminRoleId, @BdwReadPermissionId2);
        
        PRINT 'Permission [bdw.read] assigned to SUPER_ADMIN role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [bdw.read] already assigned to SUPER_ADMIN role.';
    END
END

PRINT 'BDW permissions setup completed.';
PRINT 'Users with VALAR or SUPER_ADMIN roles can now access Bureau de Wit dashboards.';
PRINT 'Note: Users must log out and log back in to refresh their AccessProfile.';
