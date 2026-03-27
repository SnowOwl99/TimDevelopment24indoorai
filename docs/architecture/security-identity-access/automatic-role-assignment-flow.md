# Automatic Role Assignment Flow

This document describes the complete flow of automatic role assignment from user login to role assignment, including which services are responsible for each step.

**Last Updated:** 2026-01-22

## Overview

Automatic role assignment occurs **only on first login** when a new user is created. The system matches the user's Entra ID attributes (department, job title) against configured rules and automatically assigns matching roles.

## Complete Flow Diagram

```
┌─────┐         ┌─────┐         ┌───────┐         ┌─────┐         ┌─────┐
│ L2  │         │ L3  │         │ Graph │         │ L4a │         │ L5a │
└─────┘         └─────┘         └───────┘         └─────┘         └─────┘
  │               │               │                 │               │
  │ 1. User Login │               │                 │               │
  │    (MSAL)     │               │                 │               │
  │──────────────>│               │                 │               │
  │               │               │                 │               │
  │ 2. idToken +  │               │                 │               │
  │    accessToken│               │                 │               │
  │<──────────────│               │                 │               │
  │               │               │                 │               │
  │ 3. POST /auth/exchange        │                 │               │
  │    {idToken, accessToken}     │                 │               │
  │──────────────>│               │                 │               │
  │               │               │                 │               │
  │               │ 4. Validate idToken (JWKS)      │               │
  │               │    Extract: oid, email, groups   │               │
  │               │               │                 │               │
  │               │ 5. GET /me?$select=department,jobTitle
  │               │    (using accessToken)
  │               │──────────────>│                 │               │
  │               │               │                 │               │
  │               │ 6. User Profile Data            │               │
  │               │    {department, jobTitle}       │               │
  │               │<──────────────│                 │               │
  │               │               │                 │               │
  │               │ 7. POST /internal/identity/sync │               │
  │               │    {entra: {...department, jobTitle...}, ...}
  │               │    (with X-Internal-Token)
  │               │────────────────────────────────>│               │
  │               │               │                 │               │
  │               │               │ 8. IdentitySyncService.sync_identity()
  │               │               │    └─> UserService.upsert_user()
  │               │               │        │                         │
  │               │               │        │ 9. Check if user exists │
  │               │               │        │    (by EntraObjectId)   │
  │               │               │        │────────────────────────>│
  │               │               │        │                         │
  │               │               │        │ 10. User NOT found       │
  │               │               │        │     (is_new_user = True)│
  │               │               │        │<────────────────────────│
  │               │               │        │                         │
  │               │               │        │ 11. Create new User      │
  │               │               │        │     {department, jobTitle}
  │               │               │        │────────────────────────>│
  │               │               │        │                         │
  │               │               │        │ 12. User created         │
  │               │               │        │     (user_id available) │
  │               │               │        │<────────────────────────│
  │               │               │        │                         │
  │               │               │        │ 13. RoleAssignmentRuleService
  │               │               │        │     .apply_rules_to_new_user()
  │               │               │        │     │                     │
  │               │               │        │     │ 14. Find matching rules
  │               │               │        │     │     (department, jobTitle)
  │               │               │        │     │───────────────────>│
  │               │               │        │     │                     │
  │               │               │        │     │ 15. Matching rules  │
  │               │               │        │     │     (ordered by priority)
  │               │               │        │     │<───────────────────│
  │               │               │        │     │                     │
  │               │               │        │     │ 16. For each rule:  │
  │               │               │        │     │     - Check if role already assigned
  │               │               │        │     │     - Create UserRole record
  │               │               │        │     │───────────────────>│
  │               │               │        │     │                     │
  │               │               │        │     │ 17. Roles assigned   │
  │               │               │        │     │<───────────────────│
  │               │               │        │     │                     │
  │               │               │        │ 18. Continue with sync    │
  │               │               │        │     - Sync Entra groups   │
  │               │               │        │     - Build AccessProfile │
  │               │               │        │                         │
  │               │ 19. AccessProfile      │                         │
  │               │     {user, roles, permissions, scope}
  │               │     (includes auto-assigned roles)
  │               │<────────────────────────────────│               │
  │               │               │                 │               │
  │               │ 20. Create Session              │               │
  │               │      Store AccessProfile         │               │
  │               │               │                 │               │
  │ 21. Session Cookie + User Info                  │               │
  │<──────────────│               │                 │               │
  │               │               │                 │               │
```

## Step-by-Step Breakdown

### **L2 Frontend (React/Next.js)**

**Responsibility:** User authentication initiation

1. **User Login**
   - User clicks "Sign in" button
   - MSAL library initiates OAuth flow with Microsoft Entra ID
   - Receives `idToken` and `accessToken` from Entra ID

2. **Token Exchange**
   - Sends both tokens to L3 Gateway: `POST /auth/exchange`
   - Receives session cookie and user profile

**Files:**
- `L2_frontend/src/hooks/useAuth.ts` - Authentication hook
- `L2_frontend/src/lib/auth/msalConfig.ts` - MSAL configuration

---

### **L3 Gateway (Express.js/TypeScript)**

**Responsibility:** Token validation, Graph API calls, session management

3. **Token Validation**
   - Validates `idToken` using JWKS (JSON Web Key Set)
   - Extracts claims: `oid`, `email`, `groups`, `tid`, etc.
   - **Service:** `L3_gateway/src/auth/token-validator.ts`

4. **Fetch User Profile from Microsoft Graph API**
   - Uses `accessToken` to call Microsoft Graph API
   - Endpoint: `GET /me?$select=department,jobTitle,displayName`
   - **Purpose:** Get reliable department and job title data
   - **Service:** `L3_gateway/src/clients/graph-client.ts`
   - **Fallback:** If Graph API fails, uses token claims

5. **Call L4a Identity Sync**
   - Sends identity data to L4a: `POST /internal/identity/sync`
   - Includes:
     - Entra ID data (object_id, email, groups)
     - **Department and job title** (from Graph API or token claims)
   - Uses S2S authentication (`X-Internal-Token` header)
   - **Service:** `L3_gateway/src/clients/l4a-client.ts`

6. **Create Session**
   - Receives `AccessProfile` from L4a
   - Creates session with full RBAC profile
   - Sets session cookie (`sessionId`)
   - **Service:** `L3_gateway/src/auth/session-manager.ts`

**Files:**
- `L3_gateway/src/auth/exchange-handler.ts` - Main exchange handler
- `L3_gateway/src/clients/graph-client.ts` - Microsoft Graph API client
- `L3_gateway/src/clients/l4a-client.ts` - L4a App Services client

---

### **L4a App Services (FastAPI/Python)**

**Responsibility:** Identity sync, user management, role assignment rule matching

7. **Identity Sync Endpoint**
   - Receives `IdentitySyncRequest` from L3
   - Validates S2S token (`X-Internal-Token`)
   - **Service:** `L4_services/L4a_app_services/app/api/v1/internal/identity.py`
   - **Handler:** `IdentitySyncService.sync_identity()`

8. **User Upsert**
   - **Service:** `L4_services/L4a_app_services/app/services/identity/user_service.py`
   - **Method:** `UserService.upsert_user()`
   - **Steps:**
     - Checks if user exists (by `entra_object_id`)
     - **If NEW user (`is_new_user = True`):**
       - Creates new `User` record with `department` and `job_title`
       - **Calls automatic role assignment** (see step 9)
     - **If EXISTING user:**
       - Updates `department` and `job_title` if changed
       - **Does NOT** re-apply rules (only on first creation)

9. **Automatic Role Assignment (ONLY for new users)**
   - **Service:** `L4_services/L4a_app_services/app/services/rbac/role_assignment_rule_service.py`
   - **Method:** `RoleAssignmentRuleService.apply_rules_to_new_user()`
   - **Process:**
     a. **Find Matching Rules:**
        - Calls `find_matching_rules(department, job_title)`
        - Queries `um.RoleAssignmentRules` table
        - Filters: `is_active = True`
        - **Matching Logic:**
          - Rule matches if:
            - `rule.department IS NULL` OR `rule.department == user.department` (exact, case-sensitive)
            - `rule.job_title IS NULL` OR `rule.job_title == user.job_title` (exact, case-sensitive)
        - Orders by `priority` (lower = higher priority)
     
     b. **Apply Rules:**
        - For each matching rule:
          - Checks if user already has the role (shouldn't happen on first creation)
          - Creates `UserRole` record:
            - `user_id` = new user's ID
            - `role_id` = rule's role_id
            - `assigned_by_user_id` = `NULL` (system assignment)
        - Commits role assignments to database

10. **Continue Identity Sync**
    - Syncs Entra group membership (`GroupService.sync_group_membership()`)
    - Builds `AccessProfile` (`ProfileBuilder.build_access_profile()`)
    - Resolves effective roles (from groups + direct assignments, including auto-assigned)
    - Resolves effective permissions
    - Merges scope
    - Returns `AccessProfile` to L3

**Files:**
- `L4_services/L4a_app_services/app/services/identity/sync_service.py` - Identity sync orchestrator
- `L4_services/L4a_app_services/app/services/identity/user_service.py` - User upsert (triggers auto-assignment)
- `L4_services/L4a_app_services/app/services/rbac/role_assignment_rule_service.py` - Rule matching and application
- `L4_services/L4a_app_services/app/services/identity/profile_builder.py` - AccessProfile builder

---

### **L5a Database (Azure SQL)**

**Responsibility:** Data persistence

11. **User Creation**
    - Inserts into `um.Users` table
    - Stores: `EntraObjectId`, `Email`, `DisplayName`, **`Department`**, **`JobTitle`**

12. **Role Assignment Rules Lookup**
    - Queries `um.RoleAssignmentRules` table
    - Filters by `IsActive = 1`
    - Matches on `Department` and/or `JobTitle` (exact, case-sensitive)

13. **Role Assignment**
    - Inserts into `um.UserRoles` table
    - Links user to role via `UserId` and `RoleId`
    - `AssignedByUserId` = `NULL` (indicates system/automatic assignment)

**Tables:**
- `um.Users` - User records with department/job title
- `um.RoleAssignmentRules` - Automatic assignment rules
- `um.UserRoles` - User-role assignments (includes auto-assigned)

---

## Key Design Decisions

### 1. **Only on First Login**
- Rules are applied **only when a user is first created** (`is_new_user = True`)
- Subsequent logins do **not** re-apply rules
- This prevents:
  - Removing manually assigned roles
  - Re-applying rules when user attributes change
  - Performance issues on every login

### 2. **Exact Match (Case-Sensitive)**
- Department and job title matching is **exact and case-sensitive**
- Example: `"IT"` ≠ `"it"` ≠ `"Information Technology"`
- **Rationale:** Ensures precise matching and prevents accidental assignments

### 3. **Priority-Based Ordering**
- Rules are evaluated in priority order (lower number = higher priority)
- Multiple rules can match the same user
- All matching rules are applied (not just the first one)
- **Use case:** Assign base role (priority 100) and specific role (priority 10)

### 4. **NULL = Match Any**
- If a rule has `department = NULL`, it matches any department
- If a rule has `job_title = NULL`, it matches any job title
- **Use case:** "Assign IT_ADMIN to anyone in IT department" (job_title = NULL)

### 5. **System Assignment**
- Auto-assigned roles have `assigned_by_user_id = NULL`
- Distinguishes automatic assignments from manual admin assignments
- Useful for auditing and reporting

### 6. **Error Handling**
- If rule application fails, user creation still succeeds
- Errors are logged but don't block login
- **Rationale:** Authentication should not fail due to RBAC issues

---

## Example Scenarios

### Scenario 1: New IT Manager
1. User logs in for first time
2. Entra ID attributes: `department = "IT"`, `job_title = "Manager"`
3. Matching rules:
   - Rule 1: `department = "IT"`, `job_title = NULL`, `priority = 100` → Assigns `IT_USER` role
   - Rule 2: `department = "IT"`, `job_title = "Manager"`, `priority = 10` → Assigns `IT_MANAGER` role
4. Result: User gets both `IT_USER` and `IT_MANAGER` roles

### Scenario 2: New Operations Employee
1. User logs in for first time
2. Entra ID attributes: `department = "Operations"`, `job_title = "Analyst"`
3. Matching rules:
   - Rule 1: `department = "Operations"`, `job_title = NULL`, `priority = 100` → Assigns `OPS_USER` role
4. Result: User gets `OPS_USER` role

### Scenario 3: User Without Department
1. User logs in for first time
2. Entra ID attributes: `department = NULL`, `job_title = "Consultant"`
3. Matching rules:
   - Rule 1: `department = NULL`, `job_title = "Consultant"`, `priority = 50` → Assigns `CONSULTANT` role
4. Result: User gets `CONSULTANT` role

---

## Configuration

### Creating Rules
Rules are created via the **Role Management UI** (`/admin/role-management`):
1. Edit a role
2. Scroll to "Automatic Assignment Rules" section
3. Create rule with:
   - Department (optional)
   - Job Title (optional)
   - Priority (lower = higher priority)
   - Description (optional)
   - Active status

### Rule Matching Logic
```python
# Rule matches if ALL conditions are true:
# 1. Rule is active (is_active = True)
# 2. Department matches:
#    - If rule.department IS NULL → matches any department
#    - If rule.department IS NOT NULL → must exactly match user.department
# 3. Job Title matches:
#    - If rule.job_title IS NULL → matches any job title
#    - If rule.job_title IS NOT NULL → must exactly match user.job_title
```

---

## Troubleshooting

### Rules Not Applying
1. **Check if user is new:**
   - Rules only apply on first login
   - Check `um.Users.CreatedAt` vs `um.Users.LastLoginAt`

2. **Check rule configuration:**
   - Rule must be `is_active = True`
   - Department/job title must match exactly (case-sensitive)
   - Check `um.RoleAssignmentRules` table

3. **Check Entra ID data:**
   - Verify department/job title are in Graph API response
   - Check L3 Gateway logs for Graph API calls
   - Verify data is passed to L4a in sync request

4. **Check L4a logs:**
   - Look for `[UserService] Auto-assigned X role(s)` messages
   - Check for error messages in rule application

### Debugging Steps
1. **L3 Gateway logs:**
   ```bash
   # Check Graph API response
   [exchange-handler] Graph API profile: { department: "...", jobTitle: "..." }
   ```

2. **L4a logs:**
   ```bash
   # Check user creation
   [UserService] Auto-assigned 2 role(s) to new user user@example.com: [1, 5]
   ```

3. **Database queries:**
   ```sql
   -- Check user's department/job title
   SELECT Department, JobTitle FROM um.Users WHERE Email = 'user@example.com';
   
   -- Check matching rules
   SELECT * FROM um.RoleAssignmentRules 
   WHERE IsActive = 1 
   AND (Department = 'IT' OR Department IS NULL)
   AND (JobTitle = 'Manager' OR JobTitle IS NULL)
   ORDER BY Priority;
   
   -- Check assigned roles
   SELECT r.RoleKey, r.DisplayName, ur.AssignedByUserId
   FROM um.UserRoles ur
   JOIN um.Roles r ON ur.RoleId = r.RoleId
   WHERE ur.UserId = (SELECT UserId FROM um.Users WHERE Email = 'user@example.com');
   ```

---

## Summary

**Automatic role assignment is a one-time process that occurs during first login:**

1. **L2** → Initiates login, receives tokens
2. **L3** → Validates tokens, fetches Graph API data, calls L4a
3. **L4a** → Creates user, matches rules, assigns roles
4. **L5a** → Persists user and role assignments

**Key constraint:** Rules are applied **only on first user creation**, not on subsequent logins or when user attributes change.

