# Quick Fix for 401/403 Errors

## The Problem
- `401 Unauthorized` on `/auth/me` - Session expired or not logged in
- `403 Forbidden` on `/api/admin/job-control/*` - Missing permissions

## Quick Fix (3 Steps)

### Step 1: Verify Permissions Exist
Run this SQL to check:

```sql
SELECT PermissionKey, Description 
FROM um.Permissions 
WHERE PermissionKey LIKE 'admin.job_control.%';
```

Should return 4 rows. If not, run `docs/setup/create-job-control-permissions.sql`.

### Step 2: Assign Permissions to Your Role
If you have the VALAR role, run:

```sql
DECLARE @RoleId INT = (SELECT RoleId FROM um.Roles WHERE RoleKey = 'VALAR');

INSERT INTO um.RolePermissions (RoleId, PermissionId, GrantedByUserId)
SELECT @RoleId, PermissionId, NULL
FROM um.Permissions
WHERE PermissionKey LIKE 'admin.job_control.%'
  AND NOT EXISTS (
      SELECT 1 FROM um.RolePermissions rp
      WHERE rp.RoleId = @RoleId AND rp.PermissionId = um.Permissions.PermissionId
  );
```

### Step 3: Refresh Your Session
**CRITICAL**: After assigning permissions:
1. **Log out** completely
2. **Log back in** - this refreshes your access profile with new permissions

## Why This Happens
- Permissions were created but not assigned to your role
- Your session was created before permissions were assigned
- Access profiles are cached in the session and only refresh on login

After logging back in, the 403 errors should be resolved!

