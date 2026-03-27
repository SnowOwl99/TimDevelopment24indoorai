-- Seed: Marketing brand management permissions (brand logic owned by Marketing, not Admin)
-- Idempotent: checks for existing rows
-- Run after create-brands-permissions.sql if you still use admin.brands for legacy; this adds marketing.*.

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'marketing.brands.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('marketing.brands.read', 'marketing.brands', 'read', 'View brand packs and assets (Marketing)', 1);
    PRINT '  [OK] Created marketing.brands.read';
END
ELSE
    PRINT '  [OK] marketing.brands.read already exists';
GO

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'marketing.brands.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('marketing.brands.write', 'marketing.brands', 'write', 'Create/edit brands, manage packs, upload/delete assets (Marketing)', 1);
    PRINT '  [OK] Created marketing.brands.write';
END
ELSE
    PRINT '  [OK] marketing.brands.write already exists';
GO
