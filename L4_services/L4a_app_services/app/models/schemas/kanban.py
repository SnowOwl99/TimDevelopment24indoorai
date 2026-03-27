"""Kanban API schemas."""
from datetime import date, datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class BoardResponse(BaseModel):
    """Board response."""

    board_id: UUID
    department_key: str
    name: str
    slug: Optional[str]
    column_ids: str  # JSON array
    column_labels: Optional[str]  # JSON object
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class StreamResponse(BaseModel):
    """Stream response."""

    stream_id: int
    board_id: UUID
    stream_key: str
    label: str
    sort_order: int
    created_at: datetime

    class Config:
        from_attributes = True


class StreamCreateRequest(BaseModel):
    """Create stream request."""

    stream_key: str = Field(..., min_length=1, max_length=64)
    label: str = Field(..., min_length=1, max_length=200)


class TaskResponse(BaseModel):
    """Task response (for list/detail)."""

    task_id: UUID
    board_id: UUID
    task_type: str
    parent_task_id: Optional[UUID]
    stream_key: str
    column_id: str
    title: str
    context_subtitle: Optional[str]
    owner_user_id: Optional[UUID]
    assignee_user_id: Optional[UUID]
    due_date: Optional[date]
    priority: str
    blocked: bool
    recurrence: str
    recurrence_rule: Optional[str] = None  # JSON string
    recurrence_series_id: Optional[UUID] = None
    occurrence_date: Optional[date] = None
    template_task_id: Optional[UUID] = None
    linked_objects: Optional[str]  # JSON array string
    created_at: datetime
    updated_at: datetime
    batch_id: Optional[str]
    vendor: Optional[str]
    amount: Optional[str]
    pay_period: Optional[str]
    # Resolved display names (from User) when available
    owner_display_name: Optional[str] = None
    assignee_display_name: Optional[str] = None

    class Config:
        from_attributes = True


class TaskCreateRequest(BaseModel):
    """Create task request."""

    task_type: str = Field(..., pattern="^(task|project|subtask)$")
    parent_task_id: Optional[UUID] = None
    stream_key: str = Field(..., min_length=1, max_length=64)
    column_id: str = Field(default="todo", max_length=64)
    title: str = Field(..., min_length=1, max_length=500)
    context_subtitle: Optional[str] = Field(None, max_length=500)
    owner_user_id: Optional[UUID] = None
    assignee_user_id: Optional[UUID] = None
    due_date: Optional[date] = None
    priority: str = Field(default="medium", pattern="^(low|medium|high)$")
    blocked: bool = False
    recurrence: str = Field(default="none", pattern="^(none|daily|weekly|monthly|quarterly|yearly)$")
    recurrence_rule: Optional[str] = None  # JSON string
    linked_objects: Optional[List[str]] = None
    batch_id: Optional[str] = None
    vendor: Optional[str] = None
    amount: Optional[str] = None
    pay_period: Optional[str] = None


class TaskUpdateRequest(BaseModel):
    """Update task request (partial)."""

    stream_key: Optional[str] = Field(None, max_length=64)
    column_id: Optional[str] = Field(None, max_length=64)
    title: Optional[str] = Field(None, max_length=500)
    context_subtitle: Optional[str] = Field(None, max_length=500)
    assignee_user_id: Optional[UUID] = None
    due_date: Optional[date] = None
    priority: Optional[str] = Field(None, pattern="^(low|medium|high)$")
    blocked: Optional[bool] = None
    recurrence: Optional[str] = Field(None, pattern="^(none|daily|weekly|monthly|quarterly|yearly)$")
    recurrence_rule: Optional[str] = None  # JSON string
    linked_objects: Optional[List[str]] = None
    batch_id: Optional[str] = None
    vendor: Optional[str] = None
    amount: Optional[str] = None
    pay_period: Optional[str] = None
    apply_to_all_future: Optional[bool] = None  # When true and task is template: also update future instances
