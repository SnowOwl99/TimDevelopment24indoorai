"""Venue management API schemas."""
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


# Venue Schemas
class VenueCreateRequest(BaseModel):
    """Request to create a new venue."""

    name: str = Field(..., description="Venue name", max_length=200)
    code: Optional[str] = Field(default=None, description="Short code (e.g., HQ, AMS)", max_length=50)
    country_code: Optional[str] = Field(default=None, description="ISO country code (e.g., NL, DE)", max_length=2)
    region: Optional[str] = Field(default=None, description="Region name (e.g., North, South)", max_length=100)
    description: Optional[str] = Field(default=None, description="Venue description", max_length=500)
    is_active: bool = Field(default=True, description="Whether venue is active")
    is_franchise: bool = Field(default=False, description="Whether venue is a franchise location")
    brand_id: Optional[UUID] = Field(default=None, description="Brand FK for brand tagging")


class VenueUpdateRequest(BaseModel):
    """Request to update a venue."""

    name: Optional[str] = Field(default=None, max_length=200)
    code: Optional[str] = Field(default=None, max_length=50)
    country_code: Optional[str] = Field(default=None, max_length=2)
    region: Optional[str] = Field(default=None, max_length=100)
    description: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = Field(default=None)
    is_franchise: Optional[bool] = Field(default=None)
    brand_id: Optional[UUID] = Field(default=None, description="Brand FK for brand tagging")


class VenueResponse(BaseModel):
    """Venue response."""

    venue_id: UUID
    name: str
    code: Optional[str]
    country_code: Optional[str]
    region: Optional[str]
    is_active: bool
    is_franchise: bool
    brand_id: Optional[UUID] = None
    brand_name: Optional[str] = None
    description: Optional[str]
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    created_at: datetime
    updated_at: datetime
    mappings: List["VenueMappingResponse"] = Field(default_factory=list)
    managers: List["VenueManagerResponse"] = Field(default_factory=list)

    class Config:
        from_attributes = True


class VenueListResponse(BaseModel):
    """List of venues response."""

    venues: List[VenueResponse]
    total: int


# Venue Mapping Schemas
class VenueMappingCreateRequest(BaseModel):
    """Request to create a venue mapping."""

    source_system: str = Field(..., description="Source system (e.g., 'nostradamus')", max_length=50)
    source_venue_id: str = Field(..., description="Source venue ID (e.g., UUID from workforce.Offices.SourceKey)", max_length=200)
    source_venue_name: Optional[str] = Field(default=None, description="Source venue name", max_length=200)
    is_primary: bool = Field(default=False, description="Whether this is the primary mapping for this source system")


class VenueMappingUpdateRequest(BaseModel):
    """Request to update a venue mapping."""

    source_venue_name: Optional[str] = Field(default=None, max_length=200)
    is_primary: Optional[bool] = Field(default=None)


class VenueMappingResponse(BaseModel):
    """Venue mapping response."""

    mapping_id: UUID
    venue_id: UUID
    source_system: str
    source_venue_id: str
    source_venue_name: Optional[str]
    is_primary: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class VenueMappingListResponse(BaseModel):
    """List of venue mappings response."""

    mappings: List[VenueMappingResponse]
    total: int


# Venue Manager Schemas
class VenueManagerAssignRequest(BaseModel):
    """Request to assign managers to a venue."""

    user_ids: List[UUID] = Field(..., description="List of user IDs to assign")
    manager_type: str = Field(..., description="Manager type: VM, RM, CM, MD, or ADM", pattern="^(VM|RM|CM|MD|ADM)$")


class VenueManagerResponse(BaseModel):
    """Venue manager response."""

    venue_manager_id: UUID
    venue_id: UUID
    user_id: UUID
    user_email: Optional[str] = None
    user_display_name: Optional[str] = None
    manager_type: str  # 'VM', 'RM', 'CM', 'MD', 'ADM'
    assigned_at: datetime
    assigned_by_user_id: Optional[UUID]

    class Config:
        from_attributes = True


class VenueManagerListResponse(BaseModel):
    """List of venue managers response."""

    managers: List[VenueManagerResponse]
    total: int


# Workforce Office Schema (for dropdown)
class WorkforceOfficeResponse(BaseModel):
    """Workforce office response (for mapping dropdown)."""

    office_id: UUID
    name: str
    source_key: str
    source_system: str

    class Config:
        from_attributes = True


class WorkforceOfficeListResponse(BaseModel):
    """List of workforce offices response."""

    offices: List[WorkforceOfficeResponse]
    total: int

