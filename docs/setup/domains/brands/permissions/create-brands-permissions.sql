-- Seed: Brand management permissions
-- Idempotent: checks for existing rows

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.brands.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.brands.read', 'admin.brands', 'read', 'View brand packs and assets', 1);
    PRINT '  [OK] Created admin.brands.read';
END
ELSE
    PRINT '  [OK] admin.brands.read already exists';
GO

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.brands.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.brands.write', 'admin.brands', 'write', 'Create/edit brands, manage packs, upload/delete assets', 1);
    PRINT '  [OK] Created admin.brands.write';
END
ELSE
    PRINT '  [OK] admin.brands.write already exists';
GO
