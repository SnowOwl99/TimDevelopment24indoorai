-- Verify that your user has the VALAR role assigned
-- Replace 'your-email@example.com' with your actual email address

DECLARE @UserEmail NVARCHAR(255) = 'your-email@example.com'; -- CHANGE THIS

PRINT '=== Checking User Role Assignment ===';
PRINT CONCAT('Looking for user: ', @UserEmail);
PRINT '';

-- Check if user exists
IF NOT EXISTS (SELECT 1 FROM um.Users WHERE Email = @UserEmail)
BEGIN
    PRINT 'ERROR: User not found with email: ' + @UserEmail;
    PRINT 'Please check your email address and try again.';
    PRINT '';
    PRINT 'Available users:';
    SELECT TOP 10 Email, UserId, CreatedAt FROM um.Users ORDER BY CreatedAt DESC;
END
ELSE
BEGIN
    DECLARE @UserId UNIQUEIDENTIFIER;
    SELECT @UserId = UserId FROM um.Users WHERE Email = @UserEmail;
    
    PRINT CONCAT('User found: ', @UserEmail, ' (UserId: ', CAST(@UserId AS NVARCHAR(36)), ')');
    PRINT '';
    
    -- Check user's roles
    PRINT '=== User Roles ===';
    SELECT 
        r.RoleKey,
        r.DisplayName AS RoleName,
        r.Description,
        ur.AssignedAt,
        ur.ScopeJson
    FROM um.UserRoles ur
    INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
    WHERE ur.UserId = @UserId
    ORDER BY r.RoleKey;
    
    -- Check if user has VALAR role
    IF EXISTS (
        SELECT 1 
        FROM um.UserRoles ur
        INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
        WHERE ur.UserId = @UserId AND r.RoleKey = 'VALAR'
    )
    BEGIN
        PRINT '';
        PRINT 'SUCCESS: User has VALAR role assigned!';
        PRINT '';
        PRINT '=== User Permissions (via VALAR role) ===';
        SELECT DISTINCT
            p.PermissionKey,
            p.Resource,
            p.Action,
            p.Description,
            r.RoleKey AS GrantedViaRole
        FROM um.UserRoles ur
        INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
        INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
        INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
        WHERE ur.UserId = @UserId
          AND p.Resource = 'admin.job_control'
        ORDER BY p.PermissionKey;
        
        PRINT '';
        PRINT 'If you still see 403 errors:';
        PRINT '  1. Log out completely from the application';
        PRINT '  2. Log back in to refresh your access profile';
        PRINT '  3. The identity sync will pick up the VALAR role and permissions';
    END
    ELSE
    BEGIN
        PRINT '';
        PRINT 'WARNING: User does NOT have VALAR role assigned!';
        PRINT '';
        PRINT 'To assign VALAR role to this user, run:';
        PRINT '';
        PRINT 'DECLARE @UserId UNIQUEIDENTIFIER = ''' + CAST(@UserId AS NVARCHAR(36)) + ''';';
        PRINT 'DECLARE @ValarRoleId INT;';
        PRINT 'SELECT @ValarRoleId = RoleId FROM um.Roles WHERE RoleKey = ''VALAR'';';
        PRINT 'IF NOT EXISTS (SELECT 1 FROM um.UserRoles WHERE UserId = @UserId AND RoleId = @ValarRoleId)';
        PRINT 'BEGIN';
        PRINT '    INSERT INTO um.UserRoles (UserId, RoleId, GrantedByUserId)';
        PRINT '    VALUES (@UserId, @ValarRoleId, NULL);';
        PRINT '    PRINT ''VALAR role assigned to user.'';';
        PRINT 'END';
        PRINT 'ELSE';
        PRINT '    PRINT ''User already has VALAR role.'';';
    END
END

