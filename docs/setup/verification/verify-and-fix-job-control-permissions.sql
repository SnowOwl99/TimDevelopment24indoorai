-- ============================================================================
-- Verify and Fix Job Control Permissions
-- Run this to ensure permissions exist and are assigned to VALAR role
-- ============================================================================

USE [24Indoor]
GO

PRINT '=== Verifying Job Control Permissions ==='
PRINT ''

-- Step 1: Ensure all permissions exist
PRINT 'Step 1: Creating permissions if they don''t exist...'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.read', 'admin.job_control', 'read', 'View job control pages (Jobs, Schedules, Runs, Capacity)', 1);
    PRINT '  [OK] Created admin.job_control.read'
END
ELSE
    PRINT '  [OK] admin.job_control.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.create')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.create', 'admin.job_control', 'create', 'Create new job definitions and schedules', 1);
    PRINT '  [OK] Created admin.job_control.create'
END
ELSE
    PRINT '  [OK] admin.job_control.create already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.update')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.update', 'admin.job_control', 'update', 'Edit job definitions, schedules, and manage runs (retry, cancel)', 1);
    PRINT '  [OK] Created admin.job_control.update'
END
ELSE
    PRINT '  [OK] admin.job_control.update already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.delete')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.delete', 'admin.job_control', 'delete', 'Delete job definitions and schedules', 1);
    PRINT '  [OK] Created admin.job_control.delete'
END
ELSE
    PRINT '  [OK] admin.job_control.delete already exists'

PRINT ''
PRINT 'Step 2: Assigning permissions to VALAR role...'

DECLARE @ValarRoleId INT;
SELECT @ValarRoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';

IF @ValarRoleId IS NOT NULL
BEGIN
    -- Get all job control permission IDs
    DECLARE @JobControlPermissionIds TABLE (PermissionId INT);
    INSERT INTO @JobControlPermissionIds (PermissionId)
    SELECT PermissionId FROM um.Permissions 
    WHERE PermissionKey IN (
        'admin.job_control.read',
        'admin.job_control.create',
        'admin.job_control.update',
        'admin.job_control.delete'
    );

    -- Assign all job control permissions to VALAR role (avoid duplicates)
    INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
    SELECT @ValarRoleId, p.PermissionId, NULL
    FROM @JobControlPermissionIds p
    WHERE NOT EXISTS (
        SELECT 1 FROM um.RolePermissions rp
        WHERE rp.RoleId = @ValarRoleId AND rp.PermissionId = p.PermissionId
    );

    DECLARE @AssignedCount INT = @@ROWCOUNT;
    
    IF @AssignedCount > 0
        PRINT '  [OK] Assigned ' + CAST(@AssignedCount AS VARCHAR) + ' new permission(s) to VALAR role'
    ELSE
        PRINT '  [OK] All permissions already assigned to VALAR role'
END
ELSE
BEGIN
    PRINT '  [WARN] VALAR role not found!'
    PRINT '  Please create the VALAR role or update this script with the correct role key.'
END

PRINT ''
PRINT 'Step 3: Verifying assignment...'

SELECT 
    r.RoleKey,
    r.Name AS RoleName,
    p.PermissionKey,
    p.Description
FROM um.Roles r
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'
  AND p.PermissionKey LIKE 'admin.job_control.%'
ORDER BY p.PermissionKey;

PRINT ''
PRINT '=== Summary ==='
PRINT 'If you see 4 rows above, permissions are correctly assigned to VALAR.'
PRINT ''
PRINT 'IMPORTANT: After running this script, you MUST:'
PRINT '1. Log out of the application completely'
PRINT '2. Log back in to refresh your access profile'
PRINT '3. Your session will then include the new permissions'
PRINT ''
PRINT 'The 403 errors will be resolved after you log back in.'

