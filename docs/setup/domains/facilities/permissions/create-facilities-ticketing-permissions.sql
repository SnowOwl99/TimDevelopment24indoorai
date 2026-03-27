-- Facilities Ticketing permissions
-- Use these for L3 /api/facilities/ticketing/* and upcoming ticket CRUD endpoints.

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.create')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-tickets.create', 'facilities-tickets', 'create', 'Create facilities tickets (submit request for scoped venues)', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-tickets.read', 'facilities-tickets', 'read', 'View facilities tickets in allowed scope', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.review')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-tickets.review', 'facilities-tickets', 'review', 'Review and triage facilities tickets', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.update-status')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-tickets.update-status', 'facilities-tickets', 'update-status', 'Update facilities ticket status/assignment/urgency', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.request-info')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-tickets.request-info', 'facilities-tickets', 'request-info', 'Request and respond to ticket information requests', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.communicate')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-tickets.communicate', 'facilities-tickets', 'communicate', 'Post and read ticket communication thread messages', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-insights.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-insights.read', 'facilities-insights', 'read', 'View facilities intelligence analytics dashboards', 1);

-- Default broad access for VALAR (can be tightened by role model later)
DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
IF @ValarRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-tickets.create')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.create';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-tickets.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.read';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-tickets.review')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.review';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-tickets.update-status')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.update-status';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-tickets.request-info')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.request-info';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-tickets.communicate')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.communicate';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-insights.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-insights.read';
END

-- SUPER_ADMIN fallback
DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
IF @SuperAdminRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-tickets.create')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.create';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-tickets.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.read';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-tickets.review')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.review';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-tickets.update-status')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.update-status';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-tickets.request-info')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.request-info';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-tickets.communicate')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-tickets.communicate';

    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-insights.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-insights.read';
END

PRINT 'Facilities ticketing permissions created and default role assignments applied.';
