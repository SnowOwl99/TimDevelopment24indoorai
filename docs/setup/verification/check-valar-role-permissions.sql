-- Check what permissions VALAR role actually has assigned

PRINT '=== VALAR Role Information ===';
SELECT 
    RoleId,
    RoleKey,
    DisplayName,
    Description,
    IsSystem,
    IsActive
FROM um.Roles
WHERE RoleKey = 'VALAR';

PRINT '';
PRINT '=== VALAR Role Permissions ===';
SELECT 
    p.PermissionId,
    p.PermissionKey,
    p.Resource,
    p.Action,
    p.Description,
    rp.GrantedAt
FROM um.Roles r
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'
ORDER BY p.Resource, p.Action;

PRINT '';
PRINT '=== Permission Count by Resource ===';
SELECT 
    p.Resource,
    COUNT(*) AS PermissionCount
FROM um.Roles r
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'
GROUP BY p.Resource
ORDER BY p.Resource;

PRINT '';
PRINT '=== Total Permission Count ===';
SELECT COUNT(*) AS TotalPermissions
FROM um.Roles r
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR';

PRINT '';
PRINT '=== All Available Permissions (for reference) ===';
SELECT 
    PermissionId,
    PermissionKey,
    Resource,
    Action,
    Description
FROM um.Permissions
ORDER BY Resource, Action;

