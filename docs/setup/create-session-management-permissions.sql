-- Session management permissions (ADR-0009)
-- Controls access to Admin > Session management: list sessions and revoke by session or by user.
-- Run this to create permissions and assign to SUPER_ADMIN (and optionally VALAR).

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.sessions.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.sessions.read', 'admin.sessions', 'read', 'View session management page and list active sessions', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.sessions.revoke')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.sessions.revoke', 'admin.sessions', 'revoke', 'Revoke a session or all sessions for a user', 1);

-- Assign to SUPER_ADMIN
DECLARE @SuperAdminRoleId INT;
SELECT @SuperAdminRoleId = RoleId FROM um.Roles WHERE RoleKey = 'SUPER_ADMIN';

IF @SuperAdminRoleId IS NOT NULL
BEGIN
    INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
    SELECT @SuperAdminRoleId, p.PermissionId, NULL
    FROM um.Permissions p
    WHERE p.PermissionKey IN ('admin.sessions.read', 'admin.sessions.revoke')
    AND NOT EXISTS (
        SELECT 1 FROM um.RolePermissions rp
        WHERE rp.RoleId = @SuperAdminRoleId AND rp.PermissionId = p.PermissionId
    );
    PRINT 'Session management permissions assigned to SUPER_ADMIN.';
END
ELSE
    PRINT 'SUPER_ADMIN role not found. Assign admin.sessions.read and admin.sessions.revoke via role management.';

-- Optional: assign to VALAR
DECLARE @ValarRoleId INT;
SELECT @ValarRoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';

IF @ValarRoleId IS NOT NULL
BEGIN
    INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
    SELECT @ValarRoleId, p.PermissionId, NULL
    FROM um.Permissions p
    WHERE p.PermissionKey IN ('admin.sessions.read', 'admin.sessions.revoke')
    AND NOT EXISTS (
        SELECT 1 FROM um.RolePermissions rp
        WHERE rp.RoleId = @ValarRoleId AND rp.PermissionId = p.PermissionId
    );
    PRINT 'Session management permissions assigned to VALAR.';
END

PRINT '';
PRINT '=== Session Management Permissions Setup Complete ===';
PRINT '  - admin.sessions.read';
PRINT '  - admin.sessions.revoke';
PRINT 'Log out and log back in to refresh your access profile.';
