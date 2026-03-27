-- Ops Facilities Ticketing permissions
-- Separate permission namespace for Ops-owned ticketing review workflow.

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.create')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES (
      'ops-facilities-ticketing.create',
      'ops-facilities-ticketing',
      'create',
      'Create facilities tickets from Ops ticketing console',
      1
    );

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES (
      'ops-facilities-ticketing.read',
      'ops-facilities-ticketing',
      'read',
      'View facilities tickets in Ops ticketing console',
      1
    );

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.review')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES (
      'ops-facilities-ticketing.review',
      'ops-facilities-ticketing',
      'review',
      'Review/approve/reject facilities tickets in Ops console',
      1
    );

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.request-info')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES (
      'ops-facilities-ticketing.request-info',
      'ops-facilities-ticketing',
      'request-info',
      'Request and respond to additional information on facilities tickets in Ops console',
      1
    );

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.communicate')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES (
      'ops-facilities-ticketing.communicate',
      'ops-facilities-ticketing',
      'communicate',
      'Post and read ticket communication thread messages in Ops console',
      1
    );

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'ops-facilities-insights.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES (
      'ops-facilities-insights.read',
      'ops-facilities-insights',
      'read',
      'View facilities intelligence analytics dashboards in Ops context',
      1
    );

-- Optional baseline assignment to VALAR
DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
IF @ValarRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'ops-facilities-ticketing.create')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.create';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'ops-facilities-ticketing.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.read';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'ops-facilities-ticketing.review')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.review';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'ops-facilities-ticketing.request-info')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.request-info';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'ops-facilities-ticketing.communicate')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.communicate';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'ops-facilities-insights.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-insights.read';
END

-- SUPER_ADMIN fallback
DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
IF @SuperAdminRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'ops-facilities-ticketing.create')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.create';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'ops-facilities-ticketing.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.read';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'ops-facilities-ticketing.review')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.review';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'ops-facilities-ticketing.request-info')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.request-info';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'ops-facilities-ticketing.communicate')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-ticketing.communicate';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'ops-facilities-insights.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'ops-facilities-insights.read';
END

PRINT 'Ops facilities ticketing permissions created.';
