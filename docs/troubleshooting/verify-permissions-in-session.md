# Verify Permissions in Your Session

## Quick Check: What Permissions Do You Have?

The 403 error means your session's access profile doesn't include `admin.job_control.*` permissions, even though they might be assigned to your role.

## Check Your Current Session Permissions

Open browser DevTools Console and run:

```javascript
// Check your current permissions
fetch('/api/auth/me')
  .then(r => r.json())
  .then(data => {
    console.log('Your permissions:', data.accessProfile?.permissions || []);
    console.log('Has job_control permissions:', 
      data.accessProfile?.permissions?.some(p => p.includes('job_control')) || false
    );
  });
```

## If Permissions Are Missing

Even if VALAR role has the permissions, your session might not include them if:
1. Your session was created before permissions were assigned
2. The identity sync didn't include the new permissions

## Solution: Force Identity Refresh

### Option 1: Log Out and Log Back In (Recommended)
1. Click logout
2. Clear browser cookies (optional but recommended)
3. Log back in
4. This triggers a fresh identity sync with all current permissions

### Option 2: Call Identity Sync Endpoint Directly
If you have access to trigger identity sync manually, you can force a refresh without logging out.

## Verify Permissions Are Assigned to VALAR

Run this SQL to confirm:

```sql
-- Check if VALAR has job control permissions
SELECT 
    r.RoleKey,
    r.Name,
    p.PermissionKey,
    p.Description
FROM um.Roles r
INNER JOIN um.RolePermissions rp ON r.RoleId = rp.RoleId
INNER JOIN um.Permissions p ON rp.PermissionId = p.PermissionId
WHERE r.RoleKey = 'VALAR'
  AND p.PermissionKey LIKE 'admin.job_control.%';
```

Should return 4 rows. If not, run the assignment script.

## Verify Your User Has VALAR Role

```sql
-- Check your user's roles
SELECT 
    u.Email,
    r.RoleKey,
    r.Name
FROM um.Users u
INNER JOIN um.UserRoles ur ON u.UserId = ur.UserId
INNER JOIN um.Roles r ON ur.RoleId = r.RoleId
WHERE u.Email = 'your-email@example.com';  -- Replace with your email
```

## Common Issue: Permissions Assigned But Not in Session

This happens when:
- Permissions were added to the role AFTER you logged in
- Your session's access profile was cached before permissions were assigned

**Fix**: Always log out and log back in after assigning new permissions to roles.

