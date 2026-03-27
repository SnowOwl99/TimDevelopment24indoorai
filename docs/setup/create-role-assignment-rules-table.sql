-- Migration: Create RoleAssignmentRules table for automatic role assignment
-- This table stores rules that automatically assign roles to users on first login
-- based on their Entra ID department and/or job title.

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'RoleAssignmentRules' AND schema_id = SCHEMA_ID('um'))
BEGIN
    CREATE TABLE um.RoleAssignmentRules (
        RuleId INT IDENTITY(1,1) PRIMARY KEY,
        RoleId INT NOT NULL,
        Department NVARCHAR(200) NULL,  -- Match user's department (exact match, case-sensitive)
        JobTitle NVARCHAR(200) NULL,    -- Match user's job_title (exact match, case-sensitive)
        Priority INT NOT NULL DEFAULT 100,  -- Lower = higher priority (e.g., 10 = highest, 100 = default)
        IsActive BIT NOT NULL DEFAULT 1,
        Description NVARCHAR(500) NULL,  -- Human-readable description of rule
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        
        CONSTRAINT FK_RoleAssignmentRules_RoleId 
            FOREIGN KEY (RoleId) REFERENCES um.Roles(RoleId),
        
        -- Ensure at least one matching criteria is specified
        CONSTRAINT CK_RoleAssignmentRules_AtLeastOneCriteria 
            CHECK (Department IS NOT NULL OR JobTitle IS NOT NULL),
        
        -- Ensure priority is positive
        CONSTRAINT CK_RoleAssignmentRules_PriorityPositive 
            CHECK (Priority > 0)
    );
    
    -- Create index for faster rule lookup
    CREATE NONCLUSTERED INDEX IX_RoleAssignmentRules_Lookup 
        ON um.RoleAssignmentRules (IsActive, Department, JobTitle, Priority);
    
    -- Create index for role lookups
    CREATE NONCLUSTERED INDEX IX_RoleAssignmentRules_RoleId 
        ON um.RoleAssignmentRules (RoleId);
    
    PRINT 'Table [um].[RoleAssignmentRules] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [um].[RoleAssignmentRules] already exists.';
END

-- Example rules (commented out - uncomment and modify as needed):
/*
-- Example: Assign "OPS_NL_MANAGER" role to users in "Operations" department with "Manager" job title
INSERT INTO um.RoleAssignmentRules (RoleId, Department, JobTitle, Priority, Description, IsActive)
SELECT 
    r.RoleId,
    'Operations' AS Department,
    'Manager' AS JobTitle,
    10 AS Priority,  -- High priority
    'Auto-assign OPS_NL_MANAGER role to Operations Managers' AS Description,
    1 AS IsActive
FROM um.Roles r
WHERE r.RoleKey = 'OPS_NL_MANAGER';

-- Example: Assign "IT_ADMIN" role to users in "IT" department (any job title)
INSERT INTO um.RoleAssignmentRules (RoleId, Department, JobTitle, Priority, Description, IsActive)
SELECT 
    r.RoleId,
    'IT' AS Department,
    NULL AS JobTitle,  -- Match any job title
    50 AS Priority,
    'Auto-assign IT_ADMIN role to IT department users' AS Description,
    1 AS IsActive
FROM um.Roles r
WHERE r.RoleKey = 'IT_ADMIN';
*/

PRINT 'Role assignment rules table setup complete.';

