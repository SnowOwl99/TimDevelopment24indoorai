"""Facilities ticketing models (facilities.Tickets, facilities.TicketEvents)."""
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class Ticket(Base):
    """Main facilities ticket model."""

    __tablename__ = "Tickets"
    __table_args__ = (
        CheckConstraint(
            "[Status] IN ('unassigned','assigned','planned','done')",
            name="CK_facilities_Tickets_Status",
        ),
        CheckConstraint(
            "Urgency IN ('low','medium','high','critical')",
            name="CK_facilities_Tickets_Urgency",
        ),
        CheckConstraint(
            "AutoAssignmentQueue IN ('internal_td_queue','external_expert_queue')",
            name="CK_facilities_Tickets_AutoAssignmentQueue",
        ),
        CheckConstraint(
            "([Status] <> 'planned') OR (PlannedForDate IS NOT NULL)",
            name="CK_facilities_Tickets_PlannedRequiresDate",
        ),
        {"schema": "facilities"},
    )

    ticket_id = Column("TicketId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    matrix_rule_id = Column(
        "MatrixRuleId", UNIQUEIDENTIFIER, ForeignKey("facilities.MatrixRules.MatrixRuleId"), nullable=True
    )

    category_key = Column("CategoryKey", String(100), nullable=False)
    sub_category_key = Column("SubCategoryKey", String(100), nullable=False)
    requirement_key = Column("RequirementKey", String(100), nullable=False)
    answer_key = Column("AnswerKey", String(100), nullable=False)

    category_label_snapshot = Column("CategoryLabelSnapshot", String(200), nullable=False)
    sub_category_label_snapshot = Column("SubCategoryLabelSnapshot", String(200), nullable=False)
    requirement_question_snapshot = Column("RequirementQuestionSnapshot", String(500), nullable=False)
    answer_label_snapshot = Column("AnswerLabelSnapshot", String(300), nullable=False)

    description = Column("Description", Text, nullable=False)
    review_notes = Column("ReviewNotes", Text, nullable=True)

    status = Column("Status", String(32), nullable=False, server_default="unassigned")
    urgency = Column("Urgency", String(16), nullable=False, server_default="medium")
    auto_assignment_queue = Column("AutoAssignmentQueue", String(64), nullable=False)

    assigned_to_user_id = Column("AssignedToUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    requested_by_user_id = Column("RequestedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)

    planned_for_date = Column("PlannedForDate", Date, nullable=True)
    has_materials_ordered = Column("HasMaterialsOrdered", Boolean, nullable=False, server_default="0")
    has_complication = Column("HasComplication", Boolean, nullable=False, server_default="0")
    latest_material_delivery_date = Column("LatestMaterialDeliveryDate", Date, nullable=True)

    sla_due_at = Column("SlaDueAt", DateTime(timezone=True), nullable=True)
    closed_at = Column("ClosedAt", DateTime(timezone=True), nullable=True)

    vm_approved_at = Column("VmApprovedAt", DateTime(timezone=True), nullable=True)
    vm_approved_by_user_id = Column("VmApprovedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    vm_review_outcome = Column("VmReviewOutcome", String(32), nullable=True)  # 'happy' | 'unhappy'
    vm_review_note = Column("VmReviewNote", String(1000), nullable=True)
    rm_approved_at = Column("RmApprovedAt", DateTime(timezone=True), nullable=True)
    rm_approved_by_user_id = Column("RmApprovedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )

    venue = relationship("Venue")
    matrix_rule = relationship("MatrixRule")
    assigned_to_user = relationship("User", foreign_keys=[assigned_to_user_id])
    requested_by_user = relationship("User", foreign_keys=[requested_by_user_id])
    vm_approved_by_user = relationship("User", foreign_keys=[vm_approved_by_user_id])
    rm_approved_by_user = relationship("User", foreign_keys=[rm_approved_by_user_id])
    events = relationship("TicketEvent", back_populates="ticket", cascade="all, delete-orphan")
    selected_answers = relationship(
        "TicketRequirementAnswer",
        back_populates="ticket",
        cascade="all, delete-orphan",
    )
    complications = relationship("TicketComplication", back_populates="ticket", cascade="all, delete-orphan")
    material_orders = relationship("TicketMaterialOrder", back_populates="ticket", cascade="all, delete-orphan")
    info_requests = relationship("TicketInfoRequest", back_populates="ticket", cascade="all, delete-orphan")
    issue_attachments = relationship(
        "TicketIssueAttachment",
        back_populates="ticket",
        cascade="all, delete-orphan",
    )
    messages = relationship("TicketMessage", back_populates="ticket", cascade="all, delete-orphan")


class TicketRequirementAnswer(Base):
    """Selected matrix answers captured per ticket for multi-question flows."""

    __tablename__ = "TicketRequirementAnswers"
    __table_args__ = (
        CheckConstraint(
            "ImpactLevel IN ('laag','midden','hoog','critical')",
            name="CK_facilities_TicketRequirementAnswers_Impact",
        ),
        CheckConstraint(
            "ResolverType IN ('intern_td','extern_expert')",
            name="CK_facilities_TicketRequirementAnswers_Resolver",
        ),
        {"schema": "facilities"},
    )

    ticket_requirement_answer_id = Column(
        "TicketRequirementAnswerId",
        UNIQUEIDENTIFIER,
        primary_key=True,
        server_default=func.newid(),
    )
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    matrix_rule_id = Column(
        "MatrixRuleId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.MatrixRules.MatrixRuleId"),
        nullable=False,
    )
    requirement_key = Column("RequirementKey", String(100), nullable=False)
    requirement_question_snapshot = Column(
        "RequirementQuestionSnapshot", String(500), nullable=False
    )
    answer_key = Column("AnswerKey", String(100), nullable=False)
    answer_label_snapshot = Column("AnswerLabelSnapshot", String(300), nullable=False)
    pop_up_tip = Column("PopUpTip", String(1000), nullable=True)
    impact_level = Column("ImpactLevel", String(32), nullable=False)
    resolver_type = Column("ResolverType", String(32), nullable=False)
    sort_order = Column("SortOrder", Integer, nullable=False, server_default="0")
    created_at = Column(
        "CreatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        nullable=False,
    )

    ticket = relationship("Ticket", back_populates="selected_answers")


class TicketEvent(Base):
    """Ticket event timeline/history model."""

    __tablename__ = "TicketEvents"
    __table_args__ = (
        CheckConstraint(
            "EventType IN ('created','status_changed','assignment_changed','urgency_changed','review_added','comment','closed','reopened','vm_approved','rm_approved','approval_rejected','planned_date_set','material_ordered','complication_added','info_requested','info_answered','message_added')",
            name="CK_facilities_TicketEvents_EventType",
        ),
        {"schema": "facilities"},
    )

    event_id = Column("EventId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    event_type = Column("EventType", String(64), nullable=False)
    from_value = Column("FromValue", String(500), nullable=True)
    to_value = Column("ToValue", String(500), nullable=True)
    note = Column("Note", Text, nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    ticket = relationship("Ticket", back_populates="events")
    created_by_user = relationship("User")


class TicketComplication(Base):
    """Complications logged while a ticket is in planned state."""

    __tablename__ = "TicketComplications"
    __table_args__ = ({"schema": "facilities"},)

    complication_id = Column("ComplicationId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    complication_type = Column("ComplicationType", String(100), nullable=False)
    note = Column("Note", String(1000), nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    ticket = relationship("Ticket", back_populates="complications")
    created_by_user = relationship("User")


class TicketMaterialOrder(Base):
    """Material-order records logged while a ticket is in planned state."""

    __tablename__ = "TicketMaterialOrders"
    __table_args__ = ({"schema": "facilities"},)

    material_order_id = Column("MaterialOrderId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    order_confirmation_image_data_url = Column("OrderConfirmationImageDataUrl", Text, nullable=False)
    invoice_image_data_url = Column("InvoiceImageDataUrl", Text, nullable=False)
    order_details = Column("OrderDetails", Text, nullable=False)
    expected_delivery_date = Column("ExpectedDeliveryDate", Date, nullable=False)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    ticket = relationship("Ticket", back_populates="material_orders")
    created_by_user = relationship("User")


class TicketInfoRequest(Base):
    """Request-for-information records for facilities tickets."""

    __tablename__ = "TicketInfoRequests"
    __table_args__ = (
        CheckConstraint("Status IN ('open','answered','closed')", name="CK_facilities_TicketInfoRequests_Status"),
        {"schema": "facilities"},
    )

    info_request_id = Column("InfoRequestId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    requested_by_user_id = Column("RequestedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    target_user_id = Column("TargetUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    question = Column("Question", Text, nullable=False)
    status = Column("Status", String(32), nullable=False, server_default="open")
    answer_text = Column("AnswerText", Text, nullable=True)
    answered_by_user_id = Column("AnsweredByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    requested_at = Column("RequestedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    answered_at = Column("AnsweredAt", DateTime(timezone=True), nullable=True)
    closed_at = Column("ClosedAt", DateTime(timezone=True), nullable=True)

    ticket = relationship("Ticket", back_populates="info_requests")
    requested_by_user = relationship("User", foreign_keys=[requested_by_user_id])
    target_user = relationship("User", foreign_keys=[target_user_id])
    answered_by_user = relationship("User", foreign_keys=[answered_by_user_id])
    attachments = relationship(
        "TicketInfoRequestAttachment",
        back_populates="info_request",
        cascade="all, delete-orphan",
    )


class TicketInfoRequestAttachment(Base):
    """Blob-backed attachment records for info-request question/answer context."""

    __tablename__ = "TicketInfoRequestAttachments"
    __table_args__ = (
        CheckConstraint(
            "AttachmentScope IN ('request','answer')",
            name="CK_facilities_TicketInfoRequestAttachments_AttachmentScope",
        ),
        {"schema": "facilities"},
    )

    attachment_id = Column("AttachmentId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    info_request_id = Column(
        "InfoRequestId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.TicketInfoRequests.InfoRequestId", ondelete="CASCADE"),
        nullable=False,
    )
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="NO ACTION"),
        nullable=False,
    )
    attachment_scope = Column("AttachmentScope", String(16), nullable=False)
    blob_path = Column("BlobPath", String(1000), nullable=False)
    original_file_name = Column("OriginalFileName", String(255), nullable=False)
    content_type = Column("ContentType", String(255), nullable=True)
    file_size_bytes = Column("FileSizeBytes", Integer, nullable=False)
    uploaded_by_user_id = Column("UploadedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    uploaded_at = Column("UploadedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    info_request = relationship("TicketInfoRequest", back_populates="attachments")
    ticket = relationship("Ticket")
    uploaded_by_user = relationship("User", foreign_keys=[uploaded_by_user_id])


class TicketIssueAttachment(Base):
    """Blob-backed attachments uploaded on initial ticket issue description."""

    __tablename__ = "TicketIssueAttachments"
    __table_args__ = ({"schema": "facilities"},)

    attachment_id = Column("AttachmentId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    blob_path = Column("BlobPath", String(1000), nullable=False)
    original_file_name = Column("OriginalFileName", String(255), nullable=False)
    content_type = Column("ContentType", String(255), nullable=True)
    file_size_bytes = Column("FileSizeBytes", Integer, nullable=False)
    uploaded_by_user_id = Column(
        "UploadedByUserId",
        UNIQUEIDENTIFIER,
        ForeignKey("um.Users.UserId"),
        nullable=False,
    )
    uploaded_at = Column(
        "UploadedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        nullable=False,
    )

    ticket = relationship("Ticket", back_populates="issue_attachments")
    uploaded_by_user = relationship("User", foreign_keys=[uploaded_by_user_id])


class TicketMessage(Base):
    """Threaded communication messages linked to facilities tickets."""

    __tablename__ = "TicketMessages"
    __table_args__ = (
        CheckConstraint("Visibility IN ('public','internal')", name="CK_facilities_TicketMessages_Visibility"),
        {"schema": "facilities"},
    )

    message_id = Column("MessageId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.Tickets.TicketId", ondelete="CASCADE"),
        nullable=False,
    )
    author_user_id = Column("AuthorUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    body = Column("Body", Text, nullable=False)
    visibility = Column("Visibility", String(32), nullable=False, server_default="internal")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    edited_at = Column("EditedAt", DateTime(timezone=True), nullable=True)

    ticket = relationship("Ticket", back_populates="messages")
    author_user = relationship("User", foreign_keys=[author_user_id])
