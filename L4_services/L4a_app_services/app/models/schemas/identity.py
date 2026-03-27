"""Identity sync API schemas."""
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class Scope(BaseModel):
    """Scope definition (countries, regions, venues)."""

    countries: Optional[List[str]] = Field(default=None, description="List of country codes")
    regions: Optional[List[str]] = Field(default=None, description="List of region names")
    venues: Optional[List[str]] = Field(default=None, description="List of venue names")
    all: Optional[bool] = Field(default=False, description="Full access flag")


class EntraIdentity(BaseModel):
    """Entra ID identity information from token."""

    tenant_id: UUID = Field(..., description="Entra tenant ID")
    object_id: UUID = Field(..., description="Entra object ID (oid)")
    email: str = Field(..., description="User email")
    display_name: Optional[str] = Field(default=None, description="User display name")
    department: Optional[str] = Field(default=None, description="User department")
    job_title: Optional[str] = Field(default=None, description="User job title/role")
    groups: List[UUID] = Field(default_factory=list, description="List of Entra group IDs")
    token_issued_at: datetime = Field(..., description="Token issued timestamp")


class RequestContext(BaseModel):
    """Request context for audit/logging."""

    correlation_id: str = Field(..., description="Request correlation ID")
    ip: Optional[str] = Field(default=None, description="Client IP address")
    user_agent: Optional[str] = Field(default=None, description="User agent string")


class IdentitySyncRequest(BaseModel):
    """Request for POST /internal/identity/sync."""

    entra: EntraIdentity = Field(..., description="Entra ID identity information")
    request_context: RequestContext = Field(..., description="Request context")


class UserInfo(BaseModel):
    """User information in AccessProfile."""

    user_id: UUID = Field(..., description="Application user ID")
    entra_oid: UUID = Field(..., description="Entra object ID")
    email: str = Field(..., description="User email")
    display_name: Optional[str] = Field(default=None, description="User display name")
    department: Optional[str] = Field(default=None, description="User primary department (display name)")
    departments: Optional[List[str]] = Field(
        default=None,
        description="All departments the user may access (e.g. multi-department heads). When set, frontend uses this for route access.",
    )
    job_title: Optional[str] = Field(default=None, description="User job title/role from Entra ID")
    is_active: bool = Field(..., description="User active status")


class RoleInfo(BaseModel):
    """Role information in AccessProfile."""

    role_key: str = Field(..., description="Role key (e.g., OPS_NL_MANAGER)")
    display_name: str = Field(..., description="Role display name")
    department_key: str = Field(..., description="Department key (e.g., OPS_NL)")
    source: str = Field(..., description="Source: 'entra_group' or 'direct'")
    scope: Optional[Scope] = Field(default=None, description="Role scope")


class AccessProfile(BaseModel):
    """Access profile returned to L3."""

    user: UserInfo = Field(..., description="User information")
    roles: List[RoleInfo] = Field(default_factory=list, description="Effective roles")
    permissions: List[str] = Field(default_factory=list, description="Flattened permissions")
    scope: Optional[Scope] = Field(default=None, description="Merged effective scope")
    policy_version: str = Field(default="2026-01-21", description="Policy version")
    computed_at: datetime = Field(..., description="Computation timestamp")
    expires_at: datetime = Field(..., description="Expiration timestamp")


class IdentitySyncResponse(BaseModel):
    """Response for POST /internal/identity/sync."""

    access_profile: AccessProfile = Field(..., description="Computed access profile")


class IdentityEffectiveRequest(BaseModel):
    """Request for GET /internal/identity/effective."""

    user_id: Optional[UUID] = Field(default=None, description="User ID (if available)")
    entra_oid: Optional[UUID] = Field(default=None, description="Entra object ID (if user_id not available)")
    request_context: RequestContext = Field(..., description="Request context")


class IdentityEffectiveResponse(BaseModel):
    """Response for GET /internal/identity/effective."""

    access_profile: AccessProfile = Field(..., description="Computed access profile")

