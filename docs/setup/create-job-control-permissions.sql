-- Migration: Create Job Control permissions
-- These permissions control access to the Job Control admin section
-- Run this after the jobs schema is created

-- Job Control Permissions
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.read', 'admin.job_control', 'read', 'View job control pages (Jobs, Schedules, Runs, Capacity)', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.create')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.create', 'admin.job_control', 'create', 'Create new job definitions and schedules', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.update')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.update', 'admin.job_control', 'update', 'Edit job definitions, schedules, and manage runs (retry, cancel)', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.delete')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.delete', 'admin.job_control', 'delete', 'Delete job definitions and schedules', 1);

-- Optional: Assign all job control permissions to VALAR role (if it exists)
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

    PRINT 'Job control permissions assigned to VALAR role.';
END
ELSE
BEGIN
    PRINT 'VALAR role not found. Permissions created but not assigned.';
    PRINT 'You can manually assign these permissions via the role management UI.';
END

-- Summary
PRINT '';
PRINT '=== Job Control Permissions Setup Complete ===';
PRINT 'Created permissions:';
PRINT '  - admin.job_control.read';
PRINT '  - admin.job_control.create';
PRINT '  - admin.job_control.update';
PRINT '  - admin.job_control.delete';
PRINT '';
PRINT 'Next steps:';
PRINT '1. Verify permissions exist: SELECT * FROM um.Permissions WHERE Resource = ''admin.job_control'';';
PRINT '2. Assign permissions to roles via role management UI or SQL';
PRINT '3. Log out and log back in to refresh your access profile';

