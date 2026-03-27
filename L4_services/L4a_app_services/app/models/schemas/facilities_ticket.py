"""Facilities ticketing API schemas."""
from datetime import date, datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


TicketStatus = Literal["unassigned", "assigned", "planned", "done"]
TicketUrgency = Literal["low", "medium", "high", "critical"]
AutoAssignmentQueue = Literal["internal_td_queue", "external_expert_queue"]
MatrixImpactLevel = Literal["laag", "midden", "hoog", "critical"]
MatrixResolverType = Literal["intern_td", "extern_expert"]
VmReviewOutcome = Literal["happy", "unhappy"]
ApproverRole = Literal["vm", "rm"]
TicketWorkflowAction = Literal["materials_ordered", "complication"]
TicketMessageVisibility = Literal["public", "internal"]
TicketInfoRequestStatus = Literal["open", "answered", "closed"]
TicketTimelineKind = Literal["event", "message", "info_request"]


class TicketIssueAttachmentUploadRequest(BaseModel):
    file_name: str = Field(..., min_length=1, max_length=255)
    content_type: Optional[str] = Field(default=None, max_length=255)
    file_data_base64: str = Field(..., min_length=1, max_length=30_000_000)


class TicketCreateRequest(BaseModel):
    venue_id: UUID
    matrix_rule_id: Optional[UUID] = None
    matrix_rule_ids: list[UUID] = Field(default_factory=list, max_length=200)
    description: str = Field(..., min_length=1, max_length=8000)
    issue_attachments: list[TicketIssueAttachmentUploadRequest] = Field(
        default_factory=list,
        max_length=20,
    )
    # Backward compatibility for single-file callers.
    issue_attachment: Optional[TicketIssueAttachmentUploadRequest] = None
    media_asset_ids: list[UUID] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def validate_matrix_selection(self) -> "TicketCreateRequest":
        if self.matrix_rule_id is None and len(self.matrix_rule_ids) == 0:
            raise ValueError("Either matrix_rule_id or matrix_rule_ids must be provided")
        if self.issue_attachment is not None:
            already_present = any(
                attachment.file_name == self.issue_attachment.file_name
                and attachment.content_type == self.issue_attachment.content_type
                and attachment.file_data_base64 == self.issue_attachment.file_data_base64
                for attachment in self.issue_attachments
            )
            if not already_present:
                self.issue_attachments.append(self.issue_attachment)
        return self


class TicketSelectedAnswerResponse(BaseModel):
    ticket_requirement_answer_id: UUID
    matrix_rule_id: UUID
    requirement_key: str
    requirement_question_snapshot: str
    answer_key: str
    answer_label_snapshot: str
    pop_up_tip: Optional[str] = None
    impact_level: MatrixImpactLevel
    resolver_type: MatrixResolverType
    sort_order: int
    created_at: datetime


class TicketIssueAttachmentResponse(BaseModel):
    attachment_id: UUID
    ticket_id: UUID
    blob_path: str
    original_file_name: str
    content_type: Optional[str] = None
    file_size_bytes: int
    uploaded_by_user_id: UUID
    uploaded_by_display_name: Optional[str] = None
    uploaded_by_email: Optional[str] = None
    uploaded_at: datetime
    access_url: Optional[str] = None


class TicketResponse(BaseModel):
    ticket_id: UUID
    venue_id: UUID
    matrix_rule_id: Optional[UUID]

    category_key: str
    sub_category_key: str
    requirement_key: str
    answer_key: str

    category_label_snapshot: str
    sub_category_label_snapshot: str
    requirement_question_snapshot: str
    answer_label_snapshot: str

    description: str
    review_notes: Optional[str]

    status: TicketStatus
    urgency: TicketUrgency
    auto_assignment_queue: AutoAssignmentQueue
    assigned_to_user_id: Optional[UUID]
    assigned_to_display_name: Optional[str] = None
    assigned_to_email: Optional[str] = None
    requested_by_user_id: UUID
    requested_by_display_name: Optional[str] = None
    requested_by_email: Optional[str] = None
    venue_name: Optional[str] = None

    planned_for_date: Optional[date] = None
    has_materials_ordered: bool = False
    has_complication: bool = False
    latest_material_delivery_date: Optional[date] = None
    complication_types: list[str] = Field(default_factory=list)
    selected_answers: list[TicketSelectedAnswerResponse] = Field(default_factory=list)
    issue_attachments: list[TicketIssueAttachmentResponse] = Field(default_factory=list)

    sla_due_at: Optional[datetime]
    closed_at: Optional[datetime]
    vm_approved_at: Optional[datetime] = None
    vm_approved_by_user_id: Optional[UUID] = None
    vm_review_outcome: Optional[VmReviewOutcome] = None
    vm_review_note: Optional[str] = None
    rm_approved_at: Optional[datetime] = None
    rm_approved_by_user_id: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime
    class Config:
        from_attributes = True


class TicketApproveRequest(BaseModel):
    role: ApproverRole  # "vm" | "rm"
    vm_review_outcome: Optional[VmReviewOutcome] = None  # required when role is vm
    vm_review_note: Optional[str] = Field(default=None, max_length=1000)


class TicketRejectRequest(BaseModel):
    role: ApproverRole
    comment: str = Field(..., min_length=1, max_length=2000)


class TicketUpdateRequest(BaseModel):
    status: Optional[TicketStatus] = None
    assigned_to_user_id: Optional[UUID] = None
    urgency: Optional[TicketUrgency] = None
    planned_for_date: Optional[date] = None
    workflow_action: Optional[TicketWorkflowAction] = None
    material_order_confirmation_image_data_url: Optional[str] = Field(default=None, min_length=1, max_length=30_000_000)
    material_order_invoice_image_data_url: Optional[str] = Field(default=None, min_length=1, max_length=30_000_000)
    material_order_details: Optional[str] = Field(default=None, min_length=1, max_length=4000)
    material_order_expected_delivery_date: Optional[date] = None
    complication_type: Optional[str] = Field(default=None, min_length=1, max_length=100)
    complication_note: Optional[str] = Field(default=None, max_length=1000)
    resolution_note: Optional[str] = Field(default=None, max_length=2000)


class TicketListResponse(BaseModel):
    tickets: list[TicketResponse]
    total: int


class TicketMessageCreateRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=8000)
    visibility: TicketMessageVisibility = "internal"


class TicketMessageResponse(BaseModel):
    message_id: UUID
    ticket_id: UUID
    author_user_id: UUID
    author_display_name: Optional[str] = None
    author_email: Optional[str] = None
    body: str
    visibility: TicketMessageVisibility
    created_at: datetime
    edited_at: Optional[datetime] = None


class TicketInfoRequestAttachmentUploadRequest(BaseModel):
    file_name: str = Field(..., min_length=1, max_length=255)
    content_type: Optional[str] = Field(default=None, max_length=255)
    file_data_base64: str = Field(..., min_length=1, max_length=30_000_000)


class TicketInfoRequestAttachmentResponse(BaseModel):
    attachment_id: UUID
    info_request_id: UUID
    ticket_id: UUID
    attachment_scope: Literal["request", "answer"]
    blob_path: str
    original_file_name: str
    content_type: Optional[str] = None
    file_size_bytes: int
    uploaded_by_user_id: UUID
    uploaded_by_display_name: Optional[str] = None
    uploaded_by_email: Optional[str] = None
    uploaded_at: datetime
    access_url: Optional[str] = None


class TicketInfoRequestCreateRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=4000)
    target_user_id: Optional[UUID] = None
    attachment: Optional[TicketInfoRequestAttachmentUploadRequest] = None
    media_asset_ids: list[UUID] = Field(default_factory=list, max_length=20)


class TicketInfoRequestAnswerRequest(BaseModel):
    answer: str = Field(..., min_length=1, max_length=4000)
    close: bool = True
    attachment: Optional[TicketInfoRequestAttachmentUploadRequest] = None
    media_asset_ids: list[UUID] = Field(default_factory=list, max_length=20)


class TicketInfoRequestResponse(BaseModel):
    info_request_id: UUID
    ticket_id: UUID
    requested_by_user_id: UUID
    requested_by_display_name: Optional[str] = None
    requested_by_email: Optional[str] = None
    target_user_id: Optional[UUID] = None
    target_user_display_name: Optional[str] = None
    target_user_email: Optional[str] = None
    question: str
    status: TicketInfoRequestStatus
    answer_text: Optional[str] = None
    answered_by_user_id: Optional[UUID] = None
    answered_by_display_name: Optional[str] = None
    answered_by_email: Optional[str] = None
    requested_at: datetime
    answered_at: Optional[datetime] = None
    closed_at: Optional[datetime] = None
    attachments: list[TicketInfoRequestAttachmentResponse] = Field(default_factory=list)


class TicketTimelineItemResponse(BaseModel):
    kind: TicketTimelineKind
    occurred_at: datetime
    title: str
    detail: Optional[str] = None
    created_by_user_id: Optional[UUID] = None
    created_by_display_name: Optional[str] = None
    created_by_email: Optional[str] = None
    reference_id: Optional[UUID] = None


class MaterialOrderResponse(BaseModel):
    """Single material order record for display (order confirmation + invoice images)."""
    material_order_id: UUID
    ticket_id: UUID
    order_details: str
    expected_delivery_date: date
    order_confirmation_image_data_url: str
    invoice_image_data_url: str
    created_at: datetime
    created_by_user_id: Optional[UUID] = None
    created_by_display_name: Optional[str] = None


class TicketTimelineResponse(BaseModel):
    items: list[TicketTimelineItemResponse]
    info_requests: list[TicketInfoRequestResponse]
    messages: list[TicketMessageResponse]
    material_orders: list[MaterialOrderResponse] = Field(default_factory=list)
