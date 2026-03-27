-- Migration: Create HR and Email permissions
-- Run this to add permissions for HR employee management, HR config, HR overview,
-- admin email templates, admin mailing rules, and admin integrations

PRINT '=== Creating HR and Email Permissions ==='
PRINT ''

-- HR Employee Management
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'hr-employee-management.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('hr-employee-management.read', 'hr', 'employee-management.read', 'View employee lifecycle requests for assigned venues', 1);
    PRINT '  [OK] Created hr-employee-management.read'
END
ELSE
    PRINT '  [OK] hr-employee-management.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'hr-employee-management.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('hr-employee-management.write', 'hr', 'employee-management.write', 'Create, approve, or reject employee lifecycle requests', 1);
    PRINT '  [OK] Created hr-employee-management.write'
END
ELSE
    PRINT '  [OK] hr-employee-management.write already exists'

-- HR Config
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'hr-config.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('hr-config.read', 'hr', 'config.read', 'View HR config (employee types, salary mappings, contract templates, loket employers)', 1);
    PRINT '  [OK] Created hr-config.read'
END
ELSE
    PRINT '  [OK] hr-config.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'hr-config.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('hr-config.write', 'hr', 'config.write', 'Create or update HR config (employee types, salary mappings, contract templates, loket employers)', 1);
    PRINT '  [OK] Created hr-config.write'
END
ELSE
    PRINT '  [OK] hr-config.write already exists'

-- HR Overview
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'hr-overview.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('hr-overview.read', 'hr', 'overview.read', 'View HR overview and employee requests', 1);
    PRINT '  [OK] Created hr-overview.read'
END
ELSE
    PRINT '  [OK] hr-overview.read already exists'

-- Admin Email
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.email.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.email.read', 'admin.email', 'read', 'View email templates and send log', 1);
    PRINT '  [OK] Created admin.email.read'
END
ELSE
    PRINT '  [OK] admin.email.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.email.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.email.write', 'admin.email', 'write', 'Create, update email templates; preview and test-send', 1);
    PRINT '  [OK] Created admin.email.write'
END
ELSE
    PRINT '  [OK] admin.email.write already exists'

-- Admin Mailing
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.mailing.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.mailing.read', 'admin.mailing', 'read', 'View mailing rules', 1);
    PRINT '  [OK] Created admin.mailing.read'
END
ELSE
    PRINT '  [OK] admin.mailing.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.mailing.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.mailing.write', 'admin.mailing', 'write', 'Create, update, delete mailing rules', 1);
    PRINT '  [OK] Created admin.mailing.write'
END
ELSE
    PRINT '  [OK] admin.mailing.write already exists'

-- Admin Integrations
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.integrations.read')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.integrations.read', 'admin.integrations', 'read', 'View integration status and configuration', 1);
    PRINT '  [OK] Created admin.integrations.read'
END
ELSE
    PRINT '  [OK] admin.integrations.read already exists'

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.integrations.write')
BEGIN
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.integrations.write', 'admin.integrations', 'write', 'Connect, disconnect, or refresh integrations', 1);
    PRINT '  [OK] Created admin.integrations.write'
END
ELSE
    PRINT '  [OK] admin.integrations.write already exists'

PRINT ''
PRINT 'Done. Assign these permissions to roles via um.RolePermissions as needed.'
PRINT 'Verify: SELECT * FROM um.Permissions WHERE PermissionKey LIKE ''hr-%'' OR PermissionKey LIKE ''admin.email%'' OR PermissionKey LIKE ''admin.mailing%'' OR PermissionKey LIKE ''admin.integrations%'';'
