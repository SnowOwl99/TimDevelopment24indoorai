# UM/RBAC API Contract (L3 Public Admin)

Derived from:

- `L3_gateway/src/routes/admin.routes.ts`
- `L4_services/L4a_app_services/app/api/v1/admin/*.py`
- `L3_gateway/src/clients/l4a-client.ts`

## Contract Scope

- Public route base: `/api/admin/*` (L3)
- Authentication: session required (`sessionAuth`)
- Domain: user/role/permission/venue administration (UM/RBAC)

## Endpoint Catalog

| L3 Route | Method | Permission | Purpose | L4 route |
|---|---|---|---|---|
| `/api/admin/roles` | GET | `roles.read` | List roles | `/roles` |
| `/api/admin/roles/:id` | GET | `roles.read` | Role detail | `/roles/{id}` |
| `/api/admin/roles` | POST | `roles.create` | Create role | `/roles` |
| `/api/admin/roles/:id` | PUT | `roles.update` | Update role | `/roles/{id}` |
| `/api/admin/roles/:id` | DELETE | `roles.delete` | Delete role | `/roles/{id}` |
| `/api/admin/roles/:id/permissions` | POST | `roles.manage_permissions` | Assign permission set to role | `/roles/{id}/permissions` |
| `/api/admin/users` | GET | `users.read` | List users | `/users` |
| `/api/admin/users/:id` | GET | `users.read` | User detail | `/users/{id}` |
| `/api/admin/users/:id` | PUT | `users.update` | Update user profile fields | `/users/{id}` |
| `/api/admin/users/:id/roles` | POST | `users.manage_roles` | Assign role to user | `/users/{id}/roles` |
| `/api/admin/users/:id/roles/:roleId` | DELETE | `users.manage_roles` | Remove role from user | `/users/{id}/roles/{roleId}` |
| `/api/admin/permissions` | GET | `permissions.read` | List permissions | `/permissions` |
| `/api/admin/departments` | GET | `permissions.read` | List departments used in RBAC filters | `/departments` |
| `/api/admin/role-assignment-rules` | GET | `roles.read` | List auto-assignment rules | `/role-assignment-rules` |
| `/api/admin/role-assignment-rules/:id` | GET | `roles.read` | Rule detail | `/role-assignment-rules/{id}` |
| `/api/admin/role-assignment-rules` | POST | `roles.create` | Create rule | `/role-assignment-rules` |
| `/api/admin/role-assignment-rules/:id` | PUT | `roles.update` | Update rule | `/role-assignment-rules/{id}` |
| `/api/admin/role-assignment-rules/:id` | DELETE | `roles.delete` | Delete rule | `/role-assignment-rules/{id}` |

## Venue Management Endpoints

| L3 Route | Method | Permission | Purpose | L4 route |
|---|---|---|---|---|
| `/api/admin/venues` | GET | `venues.read` | List venues | `/venues` |
| `/api/admin/venues/:id` | GET | `venues.read` | Venue detail | `/venues/{id}` |
| `/api/admin/venues` | POST | `venues.create` | Create venue | `/venues` |
| `/api/admin/venues/:id` | PUT | `venues.update` | Update venue | `/venues/{id}` |
| `/api/admin/venues/:id` | DELETE | `venues.delete` | Delete venue | `/venues/{id}` |
| `/api/admin/venues/:id/mappings` | GET | `venues.read` | List venue source mappings | `/venues/{id}/mappings` |
| `/api/admin/venues/:id/mappings` | POST | `venues.manage_mappings` | Create venue mapping | `/venues/{id}/mappings` |
| `/api/admin/venues/:id/mappings/:mappingId` | PUT | `venues.manage_mappings` | Update venue mapping | `/venues/{id}/mappings/{mapping_id}` |
| `/api/admin/venues/:id/mappings/:mappingId` | DELETE | `venues.manage_mappings` | Delete venue mapping | `/venues/{id}/mappings/{mapping_id}` |
| `/api/admin/venues/:id/managers` | GET | `venues.read` | List venue managers | `/venues/{id}/managers` |
| `/api/admin/venues/:id/managers` | POST | `venues.manage_managers` | Assign manager to venue | `/venues/{id}/managers` |
| `/api/admin/venues/:id/managers/:userId/:managerType` | DELETE | `venues.manage_managers` | Remove manager from venue | `/venues/{id}/managers/{user_id}/{manager_type}` |
| `/api/admin/workforce/offices` | GET | `venues.read` | List workforce offices for mapping | `/venues/workforce/offices` |

## Common Query Patterns

- List routes accept `limit` and `offset`.
- Search/filter fields are route-specific:
  - roles: `department_id`, `is_active`, `search`
  - users: `is_active`, `search`, `department_id`, `department_key`
  - permissions: `resource`, `action`, `search`
  - role-assignment-rules: `role_id`, `is_active`

## Validation and Behavioral Notes

- L3 validates numeric path params for role/rule IDs and returns `400` when invalid.
- `/api/admin/users/:id/roles` requires `role_id` in body; missing value returns `400`.
- Permission checks run in L3 and fail fast with `403` when missing.
- L4 remains the business/data layer and enforces deeper model constraints.

## Common Error Contract

- `400`: invalid IDs or malformed body
- `401`: missing/invalid session
- `403`: missing required permission
- `404`: resource not found
- `500`: unhandled gateway or downstream failure

Typical denial payload:

```json
{
  "error": "Forbidden",
  "message": "Insufficient permissions. Required: roles.read"
}
```

## SAD/ADR Alignment

- L2 reaches UM/RBAC only through L3 `/api/admin/*`.
- L3 enforces auth + permission policy as choke point.
- L4a admin routers (`/users`, `/roles`, `/permissions`, `/role-assignment-rules`, `/departments`, `/venues`) remain internal to L3.
