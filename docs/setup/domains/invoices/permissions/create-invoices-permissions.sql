-- Invoice Router permissions and role assignment
-- Run after create-invoices-schema.sql.
-- Grants invoices.read, invoices.write, invoices.config to VALAR (and SUPER_ADMIN).

-- invoices.read
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'invoices.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('invoices.read', 'invoices', 'read', 'View invoice router dashboards, ticket history, routing decisions, and health status', 1);

-- invoices.write
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'invoices.write')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('invoices.write', 'invoices', 'write', 'Resolve manual review items, retry routing, override classification decisions', 1);

-- invoices.config
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'invoices.config')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('invoices.config', 'invoices', 'config', 'Manage entity routing configuration, supplier pattern overrides', 1);

-- VALAR
DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
IF @ValarRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'invoices.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'invoices.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'invoices.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'invoices.write';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'invoices.config')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'invoices.config';
END

-- SUPER_ADMIN
DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
IF @SuperAdminRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'invoices.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'invoices.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'invoices.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'invoices.write';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'invoices.config')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'invoices.config';
END

PRINT 'Invoice Router permissions created and assigned to VALAR + SUPER_ADMIN.';
