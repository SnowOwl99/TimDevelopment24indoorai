# Testing L4a Identity Endpoints

## Prerequisites

1. **Database Setup**: Ensure the `um.*` schema is created in your SQL Server database
2. **Environment Variables**: Set up `.env` file with database connection:
   ```env
   L5a_DATABASE_URL=mssql+pyodbc://user:password@server/database?driver=ODBC+Driver+18+for+SQL+Server
   ```

## Running the Service

```bash
cd L4_services/L4a_app_services
pip install -e .
uvicorn app.main:app --reload --port 8010
```

The service will be available at `http://localhost:8010`

## Testing Endpoints

### Option 1: Using the Test Script

```bash
pip install requests
python test_identity_endpoints.py
```

### Option 2: Using curl

#### Test POST /internal/identity/sync

```bash
curl -X POST http://localhost:8010/internal/identity/sync \
  -H "Content-Type: application/json" \
  -d '{
    "entra": {
      "tenant_id": "00000000-0000-0000-0000-000000000000",
      "object_id": "11111111-1111-1111-1111-111111111111",
      "email": "test@example.com",
      "display_name": "Test User",
      "department": "Operations NL",
      "groups": ["22222222-2222-2222-2222-222222222222"],
      "token_issued_at": "2026-01-21T10:00:00Z"
    },
    "request_context": {
      "correlation_id": "test-123",
      "ip": "127.0.0.1",
      "user_agent": "curl/1.0"
    }
  }'
```

#### Test GET /internal/identity/effective

```bash
# First, get user_id from sync response, then:
curl "http://localhost:8010/internal/identity/effective?user_id=USER_ID_HERE&correlation_id=test-456"
```

### Option 3: Using FastAPI Docs

Visit `http://localhost:8010/docs` for interactive API documentation.

## Expected Behavior

### POST /internal/identity/sync

**Success (200)**:
- Creates or updates user in `um.Users`
- Syncs group membership in `um.UserEntraGroups`
- Returns `AccessProfile` with:
  - User info
  - Roles (empty if no mappings exist)
  - Permissions (empty if no roles)
  - Scope (null if no scopes)

**Note**: If user has no role mappings, `roles` and `permissions` will be empty arrays (not an error).

### GET /internal/identity/effective

**Success (200)**:
- Looks up user by `user_id` or `entra_oid`
- Returns current `AccessProfile` without user upsert

**Error (404)**:
- User not found

## Testing with Real Data

To test with actual roles/permissions:

1. **Seed Departments**:
   ```sql
   INSERT INTO um.Departments (DepartmentKey, DisplayName) VALUES ('OPS_NL', 'Operations NL');
   ```

2. **Seed Roles**:
   ```sql
   INSERT INTO um.Roles (RoleKey, DepartmentId, DisplayName) 
   VALUES ('OPS_NL_MANAGER', 1, 'Ops NL Manager');
   ```

3. **Seed Permissions**:
   ```sql
   INSERT INTO um.Permissions (PermissionKey, Resource, Action) 
   VALUES ('dashboards.read', 'dashboards', 'read');
   ```

4. **Map Role to Permission**:
   ```sql
   INSERT INTO um.RolePermissions (RoleId, PermissionId) VALUES (1, 1);
   ```

5. **Map Entra Group to Role**:
   ```sql
   INSERT INTO um.EntraGroupRoleMap (GroupId, RoleId) 
   VALUES ('22222222-2222-2222-2222-222222222222', 1);
   ```

6. **Run sync again** - should now return roles and permissions!

