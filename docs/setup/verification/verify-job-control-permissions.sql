-- Verify Job Control Permissions Setup
-- Run this to check if permissions exist and are assigned correctly

-- 1. Check if permissions exist
PRINT '=== Checking Job Control Permissions ===';
SELECT 
    PermissionId,
    PermissionKey,
    Resource,
    Action,
    Description,
    IsSystem
FROM um.Permissions
WHERE Resource = 'admin.job_control'
ORDER BY PermissionKey;

-- 2. Check if VALAR role exists
PRINT '';
PRINT '=== Checking VALAR Role ===';
SELECT 
    RoleId,
    RoleKey,
    DisplayName,
    Description,
    IsSystem
FROM um.Roles
WHERE RoleKey = 'VALAR';

-- 3. Check if permissions are assigned to VALAR
PRINT '';
PRINT '=== Checking VALAR Role Permissions ===';
SELECT 
    r.RoleKey,
    r.DisplayName AS RoleName,
    p.PermissionKey,
    p.Resource,
    p.Action,
    p.Description,
    rp.GrantedAt
FROM um.RolePermissions rp
INNER JOIN um.Roles r ON rp.RoleId = r.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'
  AND p.Resource = 'admin.job_control'
ORDER BY p.PermissionKey;

-- 4. Check current user's roles and permissions (replace with your user ID)
PRINT '';
PRINT '=== Checking Current User Access ===';
PRINT 'Replace @UserId with your actual user ID (GUID)';
DECLARE @UserId UNIQUEIDENTIFIER = NULL; -- Set this to your user ID

IF @UserId IS NOT NULL
BEGIN
    -- User's roles
    SELECT 
        r.RoleKey,
        r.DisplayName AS RoleName,
        ur.AssignedAt
    FROM um.UserRoles ur
    INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
    WHERE ur.UserId = @UserId;
    
    -- User's permissions (via roles)
    SELECT DISTINCT
        p.PermissionKey,
        p.Resource,
        p.Action,
        p.Description,
        r.RoleKey AS GrantedViaRole
    FROM um.UserRoles ur
    INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
    INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
    INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
    WHERE ur.UserId = @UserId
      AND p.Resource = 'admin.job_control'
    ORDER BY p.PermissionKey;
END
ELSE
BEGIN
    PRINT 'Set @UserId to check your specific permissions';
END

-- 5. Summary
PRINT '';
PRINT '=== Summary ===';
DECLARE @PermissionCount INT;
DECLARE @ValarPermissionCount INT;

SELECT @PermissionCount = COUNT(*) 
FROM um.Permissions 
WHERE Resource = 'admin.job_control';

SELECT @ValarPermissionCount = COUNT(*)
FROM um.RolePermissions rp
INNER JOIN um.Roles r ON rp.RoleId = r.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'
  AND p.Resource = 'admin.job_control';

PRINT CONCAT('Job Control Permissions Created: ', @PermissionCount, ' (expected: 4)');
PRINT CONCAT('VALAR Role Permissions: ', @ValarPermissionCount, ' (expected: 4)');

IF @PermissionCount < 4
BEGIN
    PRINT 'WARNING: Not all permissions exist. Run create-job-control-permissions.sql';
END

IF @ValarPermissionCount < 4
BEGIN
    PRINT 'WARNING: VALAR role does not have all job control permissions.';
    PRINT 'Run create-job-control-permissions.sql to assign them.';
END

IF @PermissionCount = 4 AND @ValarPermissionCount = 4
BEGIN
    PRINT 'SUCCESS: All permissions are set up correctly!';
    PRINT 'If you still see 403 errors:';
    PRINT '  1. Log out and log back in to refresh your access profile';
    PRINT '  2. Check that your user has the VALAR role assigned';
    PRINT '  3. Verify your session is valid (check /auth/me endpoint)';
END

