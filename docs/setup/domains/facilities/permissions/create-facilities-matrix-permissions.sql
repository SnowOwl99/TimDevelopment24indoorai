-- Facilities Matrix permissions and role assignment
-- Run after create-facilities-matrix-schema.sql.

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-matrix.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-matrix.read', 'facilities-matrix', 'read', 'View facilities matrix rules', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'facilities-matrix.write')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('facilities-matrix.write', 'facilities-matrix', 'write', 'Create, update, and soft-delete facilities matrix rules', 1);

-- VALAR
DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
IF @ValarRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-matrix.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-matrix.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'facilities-matrix.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-matrix.write';
END

-- SUPER_ADMIN (optional)
DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
IF @SuperAdminRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-matrix.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-matrix.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'facilities-matrix.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'facilities-matrix.write';
END

PRINT 'Facilities matrix permissions created and assigned.';
