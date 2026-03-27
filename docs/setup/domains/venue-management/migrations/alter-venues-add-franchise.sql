-- =============================================================================
-- Alter um.Venues: add IsFranchise flag
-- Add bdw.franchise.read permission
-- =============================================================================

-- 1. Add IsFranchise column to um.Venues
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('um.Venues') AND name = 'IsFranchise'
)
BEGIN
    ALTER TABLE um.Venues ADD IsFranchise BIT NOT NULL DEFAULT 0;
    PRINT 'Added IsFranchise column to um.Venues';
END
ELSE
BEGIN
    PRINT 'IsFranchise column already exists on um.Venues';
END
GO

-- 2. Add bdw.franchise.read permission
IF NOT EXISTS (
    SELECT 1 FROM um.Permissions WHERE PermissionKey = 'bdw.franchise.read'
)
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, [Action], [Description], IsSystem)
    VALUES ('bdw.franchise.read', 'bdw', 'franchise.read', 'View franchise venue data in Bureau de Wit dashboards', 0);
    PRINT 'Added bdw.franchise.read permission';
END
ELSE
BEGIN
    PRINT 'bdw.franchise.read permission already exists';
END
GO
