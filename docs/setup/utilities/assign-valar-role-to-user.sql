-- Assign VALAR role to a specific user
-- Replace the email with your actual email address

DECLARE @UserEmail NVARCHAR(255) = 'jonas@24indoor.com'; -- CHANGE IF NEEDED
DECLARE @UserId UNIQUEIDENTIFIER;
DECLARE @ValarRoleId INT;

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
    
    -- Get VALAR role ID
    SELECT @ValarRoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';
    
    IF @ValarRoleId IS NULL
    BEGIN
        PRINT 'ERROR: VALAR role not found!';
        PRINT 'Run the RBAC setup script first to create the VALAR role.';
    END
    ELSE
    BEGIN
        PRINT 'VALAR role found (RoleId: ' + CAST(@ValarRoleId AS NVARCHAR(10)) + ')';
        PRINT '';
        
        -- Check if user already has VALAR role
        IF EXISTS (SELECT 1 FROM um.UserRoles WHERE UserId = @UserId AND RoleId = @ValarRoleId)
        BEGIN
            PRINT 'User already has VALAR role assigned.';
            PRINT '';
            PRINT 'Current user roles:';
            SELECT 
                r.RoleKey,
                r.DisplayName,
                ur.AssignedAt
            FROM um.UserRoles ur
            INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = @UserId;
        END
        ELSE
        BEGIN
            -- Assign VALAR role to user
            INSERT INTO um.UserRoles (UserId, RoleId, AssignedByUserId)
            VALUES (@UserId, @ValarRoleId, NULL);
            
            PRINT 'SUCCESS: VALAR role assigned to user!';
            PRINT '';
            PRINT 'User roles after assignment:';
            SELECT 
                r.RoleKey,
                r.DisplayName,
                ur.AssignedAt
            FROM um.UserRoles ur
            INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
            WHERE ur.UserId = @UserId;
            PRINT '';
            PRINT 'Next step: Log out and log back in to refresh your access profile.';
        END
    END
END

