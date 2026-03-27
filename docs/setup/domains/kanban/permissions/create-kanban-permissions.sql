-- Kanban permissions and role assignment
-- Run after create-kanban-schema.sql. Grants kanban.read and kanban.write to VALAR (and optionally SUPER_ADMIN).

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'kanban.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('kanban.read', 'kanban', 'read', 'View kanban boards, streams, and tasks', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'kanban.write')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('kanban.write', 'kanban', 'write', 'Create, update, and delete kanban streams and tasks', 1);

-- VALAR
DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
IF @ValarRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'kanban.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'kanban.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'kanban.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'kanban.write';
END

-- SUPER_ADMIN (optional)
DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
IF @SuperAdminRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'kanban.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'kanban.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'kanban.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'kanban.write';
END

PRINT 'Kanban permissions created and assigned.';
