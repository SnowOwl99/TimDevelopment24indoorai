"""Facilities preventive maintenance API schemas."""

from datetime import date, datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


PreventiveScheduleType = Literal["maintenance", "inspection", "safety", "cleaning", "vendor"]
PreventiveFrequency = Literal["daily", "weekly", "monthly", "quarterly", "yearly"]
PreventiveScheduleStatus = Literal["active", "paused", "archived"]
PreventiveInstanceStatus = Literal[
    "scheduled",
    "due",
    "overdue",
    "todo",
    "in_progress",
    "under_review",
    "approved",
    "completed",
]
PreventiveSubmissionStatus = Literal["submitted", "approved", "rejected"]
PreventiveReturnToState = Literal["todo", "in_progress"]


class PreventiveChecklistItemInput(BaseModel):
    label: str = Field(..., min_length=1, max_length=500)
    required: bool = False


class PreventiveChecklistItemResponse(BaseModel):
    id: UUID
    label: str
    required: bool
    sort_order: int


class PreventiveScheduleCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    type: PreventiveScheduleType
    venue_id: Optional[UUID] = None
    apply_to_all_venues: bool = False
    area: str = Field(default="General", min_length=1, max_length=200)
    frequency: PreventiveFrequency
    interval: int = Field(default=1, ge=1, le=99)
    start_date: date
    end_date: Optional[date] = None
    generate_horizon_months: int = Field(default=12, ge=1, le=60)
    checklist_template: list[PreventiveChecklistItemInput] = Field(default_factory=list, max_length=100)


class PreventiveScheduleResponse(BaseModel):
    id: UUID
    name: str
    type: PreventiveScheduleType
    venue_id: UUID
    venue_name: Optional[str] = None
    area: str
    frequency: PreventiveFrequency
    interval: int
    recurrence_rule: str
    region: Optional[str] = None
    status: PreventiveScheduleStatus
    start_date: date
    end_date: Optional[date] = None
    checklist_template: list[PreventiveChecklistItemResponse] = Field(default_factory=list)
    assigned_to_name: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class PreventiveScheduleListResponse(BaseModel):
    schedules: list[PreventiveScheduleResponse]
    total: int


class PreventiveInstanceResponse(BaseModel):
    id: UUID
    schedule_id: UUID
    due_date: date
    status: PreventiveInstanceStatus
    completed_at: Optional[datetime] = None
    completed_by_name: Optional[str] = None
    ticket_id: Optional[UUID] = None
    schedule_name: Optional[str] = None
    venue_id: Optional[UUID] = None
    venue_name: Optional[str] = None
    area: Optional[str] = None
    submitted_at: Optional[datetime] = None
    submitted_by_name: Optional[str] = None


class PreventiveInstanceListResponse(BaseModel):
    instances: list[PreventiveInstanceResponse]
    total: int


class PreventiveSubmissionChecklistItemInput(BaseModel):
    checklist_item_id: Optional[UUID] = None
    label: str = Field(..., min_length=1, max_length=500)
    required: bool = False
    checked: bool = False
    note: Optional[str] = Field(default=None, max_length=1000)
    sort_order: int = Field(default=0, ge=0, le=10000)


class PreventiveSubmissionAttachmentInput(BaseModel):
    file_name: str = Field(..., min_length=1, max_length=255)
    content_type: Optional[str] = Field(default=None, max_length=255)
    file_data_url: str = Field(..., min_length=1, max_length=30_000_000)


class PreventiveInstanceSubmitRequest(BaseModel):
    checklist_items: list[PreventiveSubmissionChecklistItemInput] = Field(default_factory=list, max_length=200)
    comment: Optional[str] = Field(default=None, max_length=2000)
    attachments: list[PreventiveSubmissionAttachmentInput] = Field(default_factory=list, max_length=20)


class PreventiveInstanceReviewRequest(BaseModel):
    decision: Literal["approve", "reject"]
    review_comment: Optional[str] = Field(default=None, max_length=2000)
    return_to_state: Optional[PreventiveReturnToState] = None


class PreventiveSubmissionChecklistItemResponse(BaseModel):
    submission_item_id: UUID
    checklist_item_id: Optional[UUID] = None
    label: str
    required: bool
    checked: bool
    note: Optional[str] = None
    sort_order: int


class PreventiveSubmissionAttachmentResponse(BaseModel):
    attachment_id: UUID
    file_name: str
    content_type: Optional[str] = None
    file_data_url: str
    uploaded_by_user_id: UUID
    uploaded_by_name: Optional[str] = None
    uploaded_at: datetime


class PreventiveInstanceSubmissionResponse(BaseModel):
    submission_id: UUID
    instance_id: UUID
    submission_status: PreventiveSubmissionStatus
    submitted_by_user_id: UUID
    submitted_by_name: Optional[str] = None
    submitted_at: datetime
    submit_comment: Optional[str] = None
    reviewed_by_user_id: Optional[UUID] = None
    reviewed_by_name: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    review_comment: Optional[str] = None
    return_to_state: Optional[PreventiveReturnToState] = None
    checklist_items: list[PreventiveSubmissionChecklistItemResponse] = Field(default_factory=list)
    attachments: list[PreventiveSubmissionAttachmentResponse] = Field(default_factory=list)


class PreventiveInstanceContextResponse(BaseModel):
    instance: PreventiveInstanceResponse
    checklist_template: list[PreventiveChecklistItemResponse] = Field(default_factory=list)
    latest_submission: Optional[PreventiveInstanceSubmissionResponse] = None


class PreventiveReviewQueueResponse(BaseModel):
    items: list[PreventiveInstanceContextResponse]
    total: int
