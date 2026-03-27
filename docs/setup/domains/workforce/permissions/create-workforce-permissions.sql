-- Create workforce.read permission for Staff Insights dashboard
-- Run this script to add the permission and assign it to appropriate roles

USE DB_App;
GO

-- Step 1: Create workforce.read permission
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'workforce.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description)
    VALUES ('workforce.read', 'workforce', 'read', 'Read access to workforce data for dashboards');
    
    PRINT 'Permission [workforce.read] created successfully.';
END
ELSE
BEGIN
    PRINT 'Permission [workforce.read] already exists.';
END

-- Step 2: Assign to VALAR role (for testing/development)
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
    DECLARE @WorkforceReadPermissionId INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'workforce.read');
    
    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions 
        WHERE RoleId = @ValarRoleId AND PermissionId = @WorkforceReadPermissionId
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId)
        VALUES (@ValarRoleId, @WorkforceReadPermissionId);
        
        PRINT 'Permission [workforce.read] assigned to VALAR role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [workforce.read] already assigned to VALAR role.';
    END
END

-- Step 3: Assign to SUPER_ADMIN role
IF EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
    DECLARE @WorkforceReadPermissionId2 INT = (SELECT PermissionId FROM um.Permissions WHERE PermissionKey = 'workforce.read');
    
    IF NOT EXISTS (
        SELECT 1 FROM um.RolePermissions 
        WHERE RoleId = @SuperAdminRoleId AND PermissionId = @WorkforceReadPermissionId2
    )
    BEGIN
        INSERT INTO um.RolePermissions (RoleId, PermissionId)
        VALUES (@SuperAdminRoleId, @WorkforceReadPermissionId2);
        
        PRINT 'Permission [workforce.read] assigned to SUPER_ADMIN role.';
    END
    ELSE
    BEGIN
        PRINT 'Permission [workforce.read] already assigned to SUPER_ADMIN role.';
    END
END

PRINT 'Workforce permissions setup completed.';
PRINT 'Users with VALAR or SUPER_ADMIN roles can now access workforce dashboards.';
PRINT 'Note: Users must log out and log back in to refresh their AccessProfile.';


