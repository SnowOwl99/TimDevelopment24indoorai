# Troubleshooting 401/403 Errors in Job Control

## Problem
Getting `401 Unauthorized` and `403 Forbidden` errors when accessing Job Control pages.

## Root Causes

### 401 Unauthorized (`/auth/me`)
- **Cause**: User session is invalid, expired, or user is not logged in
- **Solution**: Log in again or refresh the session

### 403 Forbidden (`/api/admin/job-control/*`)
- **Cause**: User doesn't have `admin.job_control.*` permissions
- **Solution**: Assign permissions to user's role

## Solutions

### Step 1: Verify You're Logged In
1. Check if you can access other admin pages (e.g., `/admin/role-management`)
2. If you get 401 on all pages, you need to log in again
3. Clear browser cookies and log in fresh

### Step 2: Verify Permissions Exist
Run this SQL query to check if permissions were created:

```sql
SELECT * FROM um.Permissions 
WHERE PermissionKey LIKE 'admin.job_control.%';
```

You should see 4 permissions:
- `admin.job_control.read`
- `admin.job_control.create`
- `admin.job_control.update`
- `admin.job_control.delete`

### Step 3: Check Your Role Has Permissions
Run this SQL to check if your role has the permissions:

```sql
-- Replace 'YOUR_ROLE_KEY' with your actual role key (e.g., 'VALAR')
SELECT 
    r.RoleKey,
    r.Name AS RoleName,
    p.PermissionKey,
    p.Description
FROM um.Roles r
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'  -- Change to your role
  AND p.PermissionKey LIKE 'admin.job_control.%';
```

### Step 4: Assign Permissions to Your Role
If permissions are missing, run this SQL (replace `YOUR_ROLE_KEY`):

```sql
-- Get your role ID
DECLARE @RoleId INT;
SELECT @RoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';  -- Change to your role

-- Get permission IDs
DECLARE @PermissionIds TABLE (PermissionId INT);
INSERT INTO @PermissionIds (PermissionId)
SELECT PermissionId FROM um.Permissions 
WHERE PermissionKey IN (
    'admin.job_control.read',
    'admin.job_control.create',
    'admin.job_control.update',
    'admin.job_control.delete'
);

-- Assign permissions (avoid duplicates)
INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
SELECT @RoleId, p.PermissionId, NULL
FROM @PermissionIds p
WHERE NOT EXISTS (
    SELECT 1 FROM um.RolePermissions rp
    WHERE rp.RoleId = @RoleId AND rp.PermissionId = p.PermissionId
);
```

### Step 5: Refresh Your Access Profile
**IMPORTANT**: After assigning permissions, you must refresh your access profile:

1. **Log out** completely from the application
2. **Log back in** - this will trigger a fresh identity sync
3. The new permissions will be included in your access profile

### Step 6: Verify Your User Has the Role
Check if your user has the role with permissions:

```sql
-- Replace 'YOUR_USER_ID' with your actual user ID or email
SELECT 
    u.Email,
    r.RoleKey,
    r.Name AS RoleName,
    p.PermissionKey
FROM um.Users u
INNER JOIN um.UserRoles ur ON u.UserId = ur.UserId
INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE u.Email = 'your-email@example.com'  -- Change to your email
  AND p.PermissionKey LIKE 'admin.job_control.%';
```

## Quick Fix Script

If you have the VALAR role, run this to ensure all permissions are assigned:

```sql
-- Ensure all job control permissions exist
IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.read')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.read', 'admin.job_control', 'read', 'View job control pages', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.create')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.create', 'admin.job_control', 'create', 'Create jobs and schedules', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.update')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.update', 'admin.job_control', 'update', 'Edit jobs and schedules', 1);

IF NOT EXISTS (SELECT 1 FROM um.Permissions WHERE PermissionKey = 'admin.job_control.delete')
    INSERT INTO um.Permissions (PermissionKey, Resource, Action, Description, IsSystem)
    VALUES ('admin.job_control.delete', 'admin.job_control', 'delete', 'Delete jobs and schedules', 1);

-- Assign to VALAR role
DECLARE @ValarRoleId INT;
SELECT @ValarRoleId = RoleId FROM um.Roles WHERE RoleKey = 'VALAR';

IF @ValarRoleId IS NOT NULL
BEGIN
    INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
    SELECT @ValarRoleId, PermissionId, NULL
    FROM um.Permissions
    WHERE PermissionKey LIKE 'admin.job_control.%'
      AND NOT EXISTS (
          SELECT 1 FROM um.RolePermissions rp
          WHERE rp.RoleId = @ValarRoleId AND rp.PermissionId = um.Permissions.PermissionId
      );
    
    PRINT 'Permissions assigned to VALAR role. Please log out and log back in.';
END
```

## After Fixing

1. **Log out** from the application
2. **Log back in** to refresh your access profile
3. Try accessing `/api/admin/job-control/jobs` again

The 403 errors should be resolved once your role has the permissions and you've refreshed your session.

