"""Facilities matrix API schemas."""
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


ImpactLevel = Literal["laag", "midden", "hoog", "critical"]
ResolverType = Literal["intern_td", "extern_expert"]
ResolverQueue = Literal["internal_td_queue", "external_expert_queue"]


class MatrixRuleResponse(BaseModel):
    matrix_rule_id: UUID
    category_key: str
    category_label: str
    sub_category_key: str
    sub_category_label: str
    requirement_key: str
    requirement_question: str
    answer_key: str
    answer_label: str

    pop_up_tip: Optional[str]
    impact_level: ImpactLevel
    resolver_type: ResolverType
    supplier: Optional[str]
    materials_in_stock: bool
    material_lead_time: Optional[str]

    is_active: bool
    sort_order: int
    version_no: int
    valid_from: datetime
    valid_to: Optional[datetime]

    created_at: datetime
    updated_at: datetime
    created_by_user_id: Optional[UUID]
    updated_by_user_id: Optional[UUID]

    class Config:
        from_attributes = True


class MatrixRuleCreateRequest(BaseModel):
    category_key: str = Field(..., min_length=1, max_length=100)
    category_label: str = Field(..., min_length=1, max_length=200)
    sub_category_key: str = Field(..., min_length=1, max_length=100)
    sub_category_label: str = Field(..., min_length=1, max_length=200)
    requirement_key: str = Field(..., min_length=1, max_length=100)
    requirement_question: str = Field(..., min_length=1, max_length=500)
    answer_key: str = Field(..., min_length=1, max_length=100)
    answer_label: str = Field(..., min_length=1, max_length=300)

    pop_up_tip: Optional[str] = Field(default=None, max_length=1000)
    impact_level: ImpactLevel
    resolver_type: ResolverType
    supplier: Optional[str] = Field(default=None, max_length=200)
    materials_in_stock: bool = False
    material_lead_time: Optional[str] = Field(default=None, max_length=100)

    is_active: bool = True
    sort_order: int = Field(default=0, ge=0)
    version_no: int = Field(default=1, ge=1)
    valid_to: Optional[datetime] = None


class MatrixRuleUpdateRequest(BaseModel):
    category_key: Optional[str] = Field(default=None, min_length=1, max_length=100)
    category_label: Optional[str] = Field(default=None, min_length=1, max_length=200)
    sub_category_key: Optional[str] = Field(default=None, min_length=1, max_length=100)
    sub_category_label: Optional[str] = Field(default=None, min_length=1, max_length=200)
    requirement_key: Optional[str] = Field(default=None, min_length=1, max_length=100)
    requirement_question: Optional[str] = Field(default=None, min_length=1, max_length=500)
    answer_key: Optional[str] = Field(default=None, min_length=1, max_length=100)
    answer_label: Optional[str] = Field(default=None, min_length=1, max_length=300)

    pop_up_tip: Optional[str] = Field(default=None, max_length=1000)
    impact_level: Optional[ImpactLevel] = None
    resolver_type: Optional[ResolverType] = None
    supplier: Optional[str] = Field(default=None, max_length=200)
    materials_in_stock: Optional[bool] = None
    material_lead_time: Optional[str] = Field(default=None, max_length=100)

    is_active: Optional[bool] = None
    sort_order: Optional[int] = Field(default=None, ge=0)
    version_no: Optional[int] = Field(default=None, ge=1)
    valid_to: Optional[datetime] = None


class VenueResponderAssignmentResponse(BaseModel):
    assignment_id: UUID
    venue_id: UUID
    responder_user_id: UUID
    resolver_queue: ResolverQueue
    priority: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
    created_by_user_id: Optional[UUID]
    updated_by_user_id: Optional[UUID]

    class Config:
        from_attributes = True


class VenueResponderAssignmentUpsertRequest(BaseModel):
    venue_id: UUID
    responder_user_id: UUID
    resolver_queue: ResolverQueue
    priority: int = Field(default=100, ge=0, le=9999)
    is_active: bool = True
