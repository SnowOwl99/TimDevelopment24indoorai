-- Check if user has VALAR role assigned
-- Replace the email with your actual email address

DECLARE @UserEmail NVARCHAR(255) = 'jonas@24indoor.com'; -- CHANGE IF NEEDED
DECLARE @UserId UNIQUEIDENTIFIER;

-- Get user ID
SELECT @UserId = UserId FROM um.Users WHERE Email = @UserEmail;

IF @UserId IS NULL
BEGIN
    PRINT 'ERROR: User not found with email: ' + @UserEmail;
    PRINT '';
    PRINT 'Available users:';
    SELECT TOP 10 Email, UserId, CreatedAt FROM um.Users ORDER BY CreatedAt DESC;
END
ELSE
BEGIN
    PRINT 'User found: ' + @UserEmail;
    PRINT 'User ID: ' + CAST(@UserId AS NVARCHAR(36));
    PRINT '';
    
    -- Check user's roles
    PRINT '=== User Roles ===';
    SELECT 
        r.RoleId,
        r.RoleKey,
        r.DisplayName,
        r.Description,
        ur.AssignedAt,
        ur.ScopeJson
    FROM um.UserRoles ur
    INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
    WHERE ur.UserId = @UserId
    ORDER BY r.RoleKey;
    
    PRINT '';
    PRINT '=== Checking for VALAR role ===';
    IF EXISTS (
        SELECT 1 
        FROM um.UserRoles ur
        INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
        WHERE ur.UserId = @UserId AND r.RoleKey = 'VALAR'
    )
    BEGIN
        PRINT 'SUCCESS: User HAS VALAR role assigned!';
        PRINT '';
        PRINT '=== User Permissions (via VALAR role) ===';
        SELECT DISTINCT
            p.PermissionKey,
            p.Resource,
            p.Action,
            p.Description
        FROM um.UserRoles ur
        INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
        INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
        INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
        WHERE ur.UserId = @UserId
          AND r.RoleKey = 'VALAR'
        ORDER BY p.Resource, p.Action;
        
        PRINT '';
        PRINT '=== Permission Count ===';
        SELECT COUNT(DISTINCT p.PermissionId) AS TotalPermissions
        FROM um.UserRoles ur
        INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
        INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
        INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
        WHERE ur.UserId = @UserId
          AND r.RoleKey = 'VALAR';
    END
    ELSE
    BEGIN
        PRINT 'WARNING: User does NOT have VALAR role assigned!';
        PRINT '';
        PRINT 'To assign VALAR role, run: docs/setup/assign-valar-role-to-user.sql';
    END
END

