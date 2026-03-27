-- Initial RBAC Setup Script for jonas@24indoor.com
-- Run this in SQL Server Management Studio or Azure Data Studio

-- Step 1: Create a super admin role (if it doesn't exist)
-- First, ensure you have a department (adjust DepartmentId as needed)
DECLARE @DeptId INT;
SELECT @DeptId = DepartmentId FROM um.Departments WHERE DepartmentKey = 'HQ' OR DepartmentKey = 'IT';
IF @DeptId IS NULL
BEGIN
    -- Create a default department if none exists
    INSERT INTO um.Departments (DepartmentKey, DisplayName, IsActive)
    VALUES ('IT', 'IT & Development', 1);
    SET @DeptId = SCOPE_IDENTITY();
END

-- Step 2: Create Valar Role (after the LotR gods)
IF NOT EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'VALAR')
BEGIN
    INSERT INTO um.Roles (RoleKey, DepartmentId, DisplayName, Description, IsSystem, IsActive)
    VALUES ('VALAR', @DeptId, 'Valar', 'Full system access - the powers that shape the world', 1, 1);
END

DECLARE @SuperAdminRoleId INT;
SELECT @SuperAdminRoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';

-- Step 3: Create all necessary permissions for RBAC management
-- Roles permissions
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'roles.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('roles.read', 'roles', 'read', 'View roles', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'roles.create')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('roles.create', 'roles', 'create', 'Create new roles', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'roles.update')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('roles.update', 'roles', 'update', 'Update existing roles', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'roles.delete')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('roles.delete', 'roles', 'delete', 'Delete roles', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'roles.manage_permissions')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('roles.manage_permissions', 'roles', 'manage_permissions', 'Assign permissions to roles', 1);

-- Users permissions
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'users.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('users.read', 'users', 'read', 'View users', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'users.create')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('users.create', 'users', 'create', 'Create new users', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'users.update')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('users.update', 'users', 'update', 'Update users', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'users.delete')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('users.delete', 'users', 'delete', 'Delete users', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'users.manage_roles')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('users.manage_roles', 'users', 'manage_roles', 'Assign roles to users', 1);

-- Permissions permissions
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'permissions.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('permissions.read', 'permissions', 'read', 'View permissions', 1);

-- Step 4: Assign all permissions to VALAR role
-- Get all permission IDs we just created/verified
DECLARE @PermissionIds TABLE (PermissionId INT);
INSERT INTO @PermissionIds (PermissionId)
SELECT PermissionId FROM um.Permissions 
WHERE PermissionKey IN (
    'roles.read', 'roles.create', 'roles.update', 'roles.delete', 'roles.manage_permissions',
    'users.read', 'users.create', 'users.update', 'users.delete', 'users.manage_roles',
    'permissions.read'
);

-- Assign all permissions to VALAR role (avoid duplicates)
INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
SELECT @SuperAdminRoleId, p.PermissionId, NULL
FROM @PermissionIds p
WHERE NOT EXISTS (
    SELECT 1 FROM um.RolePermissions rp
    WHERE rp.RoleId = @SuperAdminRoleId AND rp.PermissionId = p.PermissionId
);

-- Step 5: Assign VALAR role to your user
-- Using your email: jonas@24indoor.com
DECLARE @YourUserId UNIQUEIDENTIFIER;
SELECT @YourUserId = UserId FROM um.Users WHERE Email = 'jonas@24indoor.com';

IF @YourUserId IS NOT NULL
BEGIN
    -- Assign VALAR role to your user
    IF NOT EXISTS (SELECT 1 FROM um.UserRoles WHERE UserId = @YourUserId AND RoleId = @SuperAdminRoleId)
    BEGIN
        INSERT INTO um.UserRoles (UserId, RoleId, AssignedByUserId)
        VALUES (@YourUserId, @SuperAdminRoleId, NULL);
        
        PRINT 'SUCCESS: VALAR role assigned to jonas@24indoor.com!';
    END
    ELSE
    BEGIN
        PRINT 'INFO: VALAR role already assigned to your user.';
    END
END
ELSE
BEGIN
    PRINT 'WARNING: Could not find user with email jonas@24indoor.com';
    PRINT 'Run this query to find your user: SELECT UserId, EntraObjectId, Email FROM um.Users;';
END

-- Summary
PRINT '';
PRINT '=== RBAC Setup Complete ===';
PRINT 'Valar Role ID: ' + CAST(@SuperAdminRoleId AS VARCHAR);
PRINT 'All RBAC permissions have been created and assigned to VALAR role.';
PRINT '';
PRINT 'Next steps:';
PRINT '1. Verify your user has the VALAR role assigned';
PRINT '2. Log out and log back in to refresh your access profile';
PRINT '3. You should now have access to /admin/role-management and /admin/user-management';

