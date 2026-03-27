-- Migration: Create Venue Management permissions
-- These permissions control access to the Venue Management admin section
-- Run this after the venue management schema is created

PRINT '=== Creating Venue Management Permissions ==='
PRINT ''

-- Venue Management Permissions
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.venues.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.venues.read', 'admin.venues', 'read', 'View venues and venue management pages', 1);
    PRINT '  [OK] Created admin.venues.read'
END
ELSE
    PRINT '  [OK] admin.venues.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.venues.create')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.venues.create', 'admin.venues', 'create', 'Create new venues', 1);
    PRINT '  [OK] Created admin.venues.create'
END
ELSE
    PRINT '  [OK] admin.venues.create already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.venues.update')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.venues.update', 'admin.venues', 'update', 'Update venue information and mappings', 1);
    PRINT '  [OK] Created admin.venues.update'
END
ELSE
    PRINT '  [OK] admin.venues.update already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.venues.delete')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.venues.delete', 'admin.venues', 'delete', 'Delete venues', 1);
    PRINT '  [OK] Created admin.venues.delete'
END
ELSE
    PRINT '  [OK] admin.venues.delete already exists'

-- Scope Management Permissions
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.scope.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.scope.read', 'admin.scope', 'read', 'View user and role scope assignments', 1);
    PRINT '  [OK] Created admin.scope.read'
END
ELSE
    PRINT '  [OK] admin.scope.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.scope.update')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.scope.update', 'admin.scope', 'update', 'Update user and role scope assignments (assign venues)', 1);
    PRINT '  [OK] Created admin.scope.update'
END
ELSE
    PRINT '  [OK] admin.scope.update already exists'

PRINT ''
PRINT 'Step 2: Assigning permissions to VALAR and SUPER_ADMIN roles...'

-- Assign to VALAR role (if it exists)
DECLARE @ValarRoleId INT;
SELECT @ValarRoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';

IF @ValarRoleId IS NOT NULL
BEGIN
    DECLARE @VenuePermissionIds TABLE (PermissionId INT);
    INSERT INTO @VenuePermissionIds (PermissionId)
    SELECT PermissionId FROM um.Permissions 
    WHERE PermissionKey IN (
        'admin.venues.read',
        'admin.venues.create',
        'admin.venues.update',
        'admin.venues.delete',
        'admin.scope.read',
        'admin.scope.update'
    );

    -- Assign all venue management permissions to VALAR role (avoid duplicates)
    INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
    SELECT @ValarRoleId, p.PermissionId, NULL
    FROM @VenuePermissionIds p
    WHERE NOT EXISTS (
        SELECT 1 FROM um.RolePermissions rp
        WHERE rp.RoleId = @ValarRoleId AND rp.PermissionId = p.PermissionId
    );

    DECLARE @ValarAssignedCount INT = @@ROWCOUNT;
    
    IF @ValarAssignedCount > 0
        PRINT '  [OK] Assigned ' + CAST(@ValarAssignedCount AS VARCHAR) + ' new permission(s) to VALAR role'
    ELSE
        PRINT '  [OK] All permissions already assigned to VALAR role'
END
ELSE
BEGIN
    PRINT '  [INFO] VALAR role not found, skipping assignment'
END

-- Assign to SUPER_ADMIN role (if it exists)
DECLARE @SuperAdminRoleId INT;
SELECT @SuperAdminRoleId = RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN';

IF @SuperAdminRoleId IS NOT NULL
BEGIN
    DECLARE @SuperAdminPermissionIds TABLE (PermissionId INT);
    INSERT INTO @SuperAdminPermissionIds (PermissionId)
    SELECT PermissionId FROM um.Permissions 
    WHERE PermissionKey IN (
        'admin.venues.read',
        'admin.venues.create',
        'admin.venues.update',
        'admin.venues.delete',
        'admin.scope.read',
        'admin.scope.update'
    );

    -- Assign all venue management permissions to SUPER_ADMIN role (avoid duplicates)
    INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
    SELECT @SuperAdminRoleId, p.PermissionId, NULL
    FROM @SuperAdminPermissionIds p
    WHERE NOT EXISTS (
        SELECT 1 FROM um.RolePermissions rp
        WHERE rp.RoleId = @SuperAdminRoleId AND rp.PermissionId = p.PermissionId
    );

    DECLARE @SuperAdminAssignedCount INT = @@ROWCOUNT;
    
    IF @SuperAdminAssignedCount > 0
        PRINT '  [OK] Assigned ' + CAST(@SuperAdminAssignedCount AS VARCHAR) + ' new permission(s) to SUPER_ADMIN role'
    ELSE
        PRINT '  [OK] All permissions already assigned to SUPER_ADMIN role'
END
ELSE
BEGIN
    PRINT '  [INFO] SUPER_ADMIN role not found, skipping assignment'
END

PRINT ''
PRINT '=== Venue Management Permissions Setup Complete ==='
PRINT ''
PRINT 'Created permissions:'
PRINT '  - admin.venues.read'
PRINT '  - admin.venues.create'
PRINT '  - admin.venues.update'
PRINT '  - admin.venues.delete'
PRINT '  - admin.scope.read'
PRINT '  - admin.scope.update'
PRINT ''
PRINT 'Next steps:'
PRINT '1. Verify permissions exist: SELECT * FROM um.Permissions WHERE Resource IN (''admin.venues'', ''admin.scope'');'
PRINT '2. Log out and log back in to refresh your access profile'
PRINT '3. The venue management page should now be visible in the admin menu'

