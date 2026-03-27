-- Initial RBAC Setup Script
-- Run this after logging in to set up admin roles and permissions for development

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

-- Step 2: Create Super Admin Role
IF NOT EXISTS (SELECT 1 FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN')
BEGIN
    INSERT INTO um.Roles (RoleKey, DepartmentId, DisplayName, Description, IsSystem, IsActive)
    VALUES ('SUPER_ADMIN', @DeptId, 'Super Administrator', 'Full system access for development', 1, 1);
END

DECLARE @SuperAdminRoleId INT;
SELECT @SuperAdminRoleId = RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN';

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

-- Step 4: Assign all permissions to SUPER_ADMIN role
-- Get all permission IDs we just created/verified
DECLARE @PermissionIds TABLE (PermissionId INT);
INSERT INTO @PermissionIds (PermissionId)
SELECT PermissionId FROM um.Permissions 
WHERE PermissionKey IN (
    'roles.read', 'roles.create', 'roles.update', 'roles.delete', 'roles.manage_permissions',
    'users.read', 'users.create', 'users.update', 'users.delete', 'users.manage_roles',
    'permissions.read'
);

-- Assign all permissions to SUPER_ADMIN role (avoid duplicates)
INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
SELECT @SuperAdminRoleId, PermissionId, NULL
FROM @PermissionIds
WHERE NOT EXISTS (
    SELECT 1 FROM um.RolePermissions 
    WHERE RoleId = @SuperAdminRoleId AND PermissionId = @PermissionIds.PermissionId
);

-- Step 5: Assign SUPER_ADMIN role to your user
-- Replace 'YOUR_ENTRA_OID_HERE' with your actual Entra Object ID from the Users table
-- You can find it by running: SELECT UserId, EntraObjectId, Email FROM um.Users;
DECLARE @YourUserId UNIQUEIDENTIFIER;
-- Option 1: Find by email (replace with your email)
SELECT @YourUserId = UserId FROM um.Users WHERE Email = 'your.email@example.com';

-- Option 2: Or use a specific UserId if you know it
-- SET @YourUserId = 'YOUR-USER-ID-HERE';

IF @YourUserId IS NOT NULL
BEGIN
    -- Assign SUPER_ADMIN role to your user
    IF NOT EXISTS (SELECT 1 FROM um.UserRoles WHERE UserId = @YourUserId AND RoleId = @SuperAdminRoleId)
    BEGIN
        INSERT INTO um.UserRoles (UserId, RoleId, AssignedByUserId)
        VALUES (@YourUserId, @SuperAdminRoleId, NULL);
        
        PRINT 'SUCCESS: SUPER_ADMIN role assigned to your user!';
    END
    ELSE
    BEGIN
        PRINT 'INFO: SUPER_ADMIN role already assigned to your user.';
    END
END
ELSE
BEGIN
    PRINT 'WARNING: Could not find your user. Please update the email or UserId in this script.';
    PRINT 'Run this query to find your user: SELECT UserId, EntraObjectId, Email FROM um.Users;';
END

-- Summary
PRINT '';
PRINT '=== RBAC Setup Complete ===';
PRINT 'Super Admin Role ID: ' + CAST(@SuperAdminRoleId AS VARCHAR);
PRINT 'All RBAC permissions have been created and assigned to SUPER_ADMIN role.';
PRINT '';
PRINT 'Next steps:';
PRINT '1. Verify your user has the SUPER_ADMIN role assigned';
PRINT '2. Log out and log back in to refresh your access profile';
PRINT '3. You should now have access to /admin/role-management and /admin/user-management';

