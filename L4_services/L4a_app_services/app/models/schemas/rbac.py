"""RBAC API schemas for role and user management."""
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.schemas.identity import Scope


# Role Management Schemas
class RoleCreateRequest(BaseModel):
    """Request to create a new role."""

    role_key: str = Field(..., description="Role key (e.g., OPS_NL_MANAGER)", max_length=120)
    department_id: int = Field(..., description="Department ID")
    display_name: str = Field(..., description="Display name", max_length=150)
    description: Optional[str] = Field(default=None, description="Role description", max_length=500)
    is_active: bool = Field(default=True, description="Whether role is active")


class RoleUpdateRequest(BaseModel):
    """Request to update a role."""

    display_name: Optional[str] = Field(default=None, max_length=150)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = Field(default=None)


class RoleResponse(BaseModel):
    """Role response."""

    role_id: int
    role_key: str
    department_id: int
    department_key: Optional[str] = None
    department_name: Optional[str] = None
    display_name: str
    description: Optional[str]
    is_system: bool
    is_active: bool
    permissions: List["PermissionResponse"] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class RoleListResponse(BaseModel):
    """List of roles response."""

    roles: List[RoleResponse]
    total: int


class AssignPermissionsRequest(BaseModel):
    """Request to assign permissions to a role."""

    permission_ids: List[int] = Field(..., description="List of permission IDs to assign")


# User Management Schemas
class UserResponse(BaseModel):
    """User response."""

    user_id: UUID
    entra_object_id: UUID
    email: str
    display_name: Optional[str]
    department: Optional[str] = Field(default=None, description="User department from Entra ID (free text)")
    department_id: Optional[int] = Field(default=None, description="Assigned department (FK to um.Departments, ADR-0009)")
    department_display_name: Optional[str] = Field(default=None, description="Display name of assigned department")
    job_title: Optional[str] = Field(default=None, description="User job title/role from Entra ID")
    is_active: bool
    roles: List["UserRoleResponse"] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    last_login_at: Optional[datetime]

    class Config:
        from_attributes = True


class UserRoleResponse(BaseModel):
    """User role assignment response."""

    role_id: int
    role_key: str
    role_display_name: str
    department_key: Optional[str]
    scope: Optional[Scope]
    assigned_at: datetime
    assigned_by_user_id: Optional[UUID]

    class Config:
        from_attributes = True


class UserListResponse(BaseModel):
    """List of users response."""

    users: List[UserResponse]
    total: int


class UserUpdateRequest(BaseModel):
    """Request to update a user."""

    display_name: Optional[str] = Field(default=None, max_length=200)
    is_active: Optional[bool] = Field(default=None)
    department_id: Optional[int] = Field(default=None, description="Assigned department (um.Departments.DepartmentId); null to clear")


class AssignRoleToUserRequest(BaseModel):
    """Request to assign a role to a user."""

    role_id: int = Field(..., description="Role ID to assign")
    scope: Optional[Scope] = Field(default=None, description="Optional scope restrictions")


# Permission Schemas
class PermissionResponse(BaseModel):
    """Permission response."""

    permission_id: int
    permission_key: str
    resource: str
    action: str
    description: Optional[str]
    is_system: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class PermissionListResponse(BaseModel):
    """List of permissions response."""

    permissions: List[PermissionResponse]
    total: int


# Department Schemas
class DepartmentResponse(BaseModel):
    """Department response."""

    department_id: int
    department_key: str
    display_name: str
    description: Optional[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class DepartmentListResponse(BaseModel):
    """List of departments response."""

    departments: List[DepartmentResponse]
    total: int


# Role Assignment Rule Schemas
class RoleAssignmentRuleCreateRequest(BaseModel):
    """Request to create a role assignment rule."""

    role_id: int = Field(..., description="Role ID to assign")
    department: Optional[str] = Field(default=None, description="Match user's department (exact match, case-sensitive)", max_length=200)
    job_title: Optional[str] = Field(default=None, description="Match user's job title (exact match, case-sensitive)", max_length=200)
    priority: int = Field(default=100, description="Priority (lower = higher priority)", ge=1)
    is_active: bool = Field(default=True, description="Whether rule is active")
    description: Optional[str] = Field(default=None, description="Human-readable description of rule", max_length=500)


class RoleAssignmentRuleUpdateRequest(BaseModel):
    """Request to update a role assignment rule."""

    role_id: Optional[int] = Field(default=None, description="Role ID to assign")
    department: Optional[str] = Field(default=None, max_length=200)
    job_title: Optional[str] = Field(default=None, max_length=200)
    priority: Optional[int] = Field(default=None, ge=1)
    is_active: Optional[bool] = Field(default=None)
    description: Optional[str] = Field(default=None, max_length=500)


class RoleAssignmentRuleResponse(BaseModel):
    """Role assignment rule response."""

    rule_id: int
    role_id: int
    role_key: str
    role_display_name: str
    department: Optional[str]
    job_title: Optional[str]
    priority: int
    is_active: bool
    description: Optional[str]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class RoleAssignmentRuleListResponse(BaseModel):
    """List of role assignment rules response."""

    rules: List[RoleAssignmentRuleResponse]
    total: int

