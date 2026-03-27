-- Contract Register permissions and role assignment
-- Run after create-contracts-schema.sql. Grants contracts.read and contracts.write to VALAR (and SUPER_ADMIN).

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'contracts.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('contracts.read', 'contracts', 'read', 'View contract register, contract details, notes, audit log, and download PDFs', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'contracts.write')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('contracts.write', 'contracts', 'write', 'Upload, update, delete contracts, manage parties, add notes, trigger re-extraction', 1);

-- VALAR
DECLARE @ValarRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');
IF @ValarRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'contracts.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'contracts.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @ValarRoleId AND p.PermissionKey = 'contracts.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @ValarRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'contracts.write';
END

-- SUPER_ADMIN
DECLARE @SuperAdminRoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN');
IF @SuperAdminRoleId IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'contracts.read')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'contracts.read';
    IF NOT EXISTS (SELECT 1 FROM um.RolePermissions rp INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId WHERE rp.RoleId = @SuperAdminRoleId AND p.PermissionKey = 'contracts.write')
        INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
        SELECT @SuperAdminRoleId, PermissionId, NULL FROM um.Permissions WHERE PermissionKey = 'contracts.write';
END

PRINT 'Contract Register permissions created and assigned to VALAR + SUPER_ADMIN.';
