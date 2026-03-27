"""Invoice Router models (invoices schema)."""
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class InvoiceTicket(Base):
    __tablename__ = "Tickets"
    __table_args__ = (
        CheckConstraint(
            "ProcessingStatus IN ('ingested','classified','routed','closed','skipped','failed')",
            name="CK_invoices_Tickets_ProcessingStatus",
        ),
        UniqueConstraint("ZohoTicketId", name="UQ_invoices_Tickets_ZohoTicketId"),
        {"schema": "invoices"},
    )

    ticket_id = Column("TicketId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    zoho_ticket_id = Column("ZohoTicketId", String(64), nullable=False)
    subject = Column("Subject", String(1000), nullable=True)
    sender_email = Column("SenderEmail", String(500), nullable=True)
    zoho_status = Column("ZohoStatus", String(64), nullable=True)
    zoho_created_time = Column("ZohoCreatedTime", DateTime(timezone=True), nullable=True)
    zoho_department_id = Column("ZohoDepartmentId", String(64), nullable=True)

    processing_status = Column("ProcessingStatus", String(32), nullable=False, server_default="ingested")

    ingested_at_utc = Column("IngestedAtUtc", DateTime(timezone=True), server_default=func.sysutcdatetime())
    thread_count = Column("ThreadCount", Integer, nullable=False, server_default="0")
    attachment_count = Column("AttachmentCount", Integer, nullable=False, server_default="0")

    flattened_thread_text = Column("FlattenedThreadText", Text, nullable=True)
    latest_inbound_text = Column("LatestInboundText", Text, nullable=True)
    latest_inbound_at = Column("LatestInboundAt", DateTime(timezone=True), nullable=True)
    latest_inbound_from = Column("LatestInboundFrom", String(500), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    thread_messages = relationship("InvoiceThreadMessage", back_populates="ticket", cascade="all, delete-orphan")
    attachments = relationship("InvoiceAttachment", back_populates="ticket", cascade="all, delete-orphan")


class InvoiceThreadMessage(Base):
    __tablename__ = "ThreadMessages"
    __table_args__ = (
        CheckConstraint(
            "Direction IN ('inbound','outbound','internal','unknown')",
            name="CK_invoices_ThreadMessages_Direction",
        ),
        {"schema": "invoices"},
    )

    message_id = Column("MessageId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Tickets.TicketId", ondelete="CASCADE"), nullable=False,
    )
    zoho_thread_id = Column("ZohoThreadId", String(64), nullable=True)
    direction = Column("Direction", String(16), nullable=False, server_default="inbound")
    subject = Column("Subject", String(1000), nullable=True)
    from_email = Column("FromEmail", String(500), nullable=True)
    to_addresses = Column("ToAddresses", String(2000), nullable=True)
    cc_addresses = Column("CcAddresses", String(2000), nullable=True)
    content = Column("Content", Text, nullable=True)
    content_html = Column("ContentHtml", Text, nullable=True)
    content_summary = Column("ContentSummary", String(2000), nullable=True)
    sent_at = Column("SentAt", DateTime(timezone=True), nullable=True)
    zoho_created_time = Column("ZohoCreatedTime", DateTime(timezone=True), nullable=True)
    message_index = Column("MessageIndex", Integer, nullable=False, server_default="0")
    has_attachments = Column("HasAttachments", Boolean, nullable=False, server_default="0")

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    ticket = relationship("InvoiceTicket", back_populates="thread_messages")


class InvoiceAttachment(Base):
    __tablename__ = "Attachments"
    __table_args__ = (
        CheckConstraint(
            "ProcessingStatus IN ('discovered','ingested','uploaded','extracted','classified','resolved','failed','skipped')",
            name="CK_invoices_Attachments_ProcessingStatus",
        ),
        {"schema": "invoices"},
    )

    attachment_id = Column("AttachmentId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    ticket_id = Column(
        "TicketId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Tickets.TicketId", ondelete="CASCADE"), nullable=False,
    )
    thread_message_id = Column(
        "ThreadMessageId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.ThreadMessages.MessageId"), nullable=True,
    )
    zoho_attachment_id = Column("ZohoAttachmentId", String(64), nullable=True)
    original_file_name = Column("OriginalFileName", String(500), nullable=False)
    content_type = Column("ContentType", String(100), nullable=True)
    file_size_bytes = Column("FileSizeBytes", BigInteger, nullable=True)
    content_hash = Column("ContentHash", String(128), nullable=True)
    zoho_download_href = Column("ZohoDownloadHref", String(2000), nullable=True)

    blob_path = Column("BlobPath", String(1000), nullable=True)
    is_inline = Column("IsInline", Boolean, nullable=False, server_default="0")

    processing_status = Column("ProcessingStatus", String(32), nullable=False, server_default="ingested")
    failure_reason_code = Column("FailureReasonCode", String(100), nullable=True)
    retry_eligible = Column("RetryEligible", Boolean, nullable=False, server_default="1")
    last_processed_at_utc = Column("LastProcessedAtUtc", DateTime(timezone=True), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    ticket = relationship("InvoiceTicket", back_populates="attachments")
    thread_message = relationship("InvoiceThreadMessage", foreign_keys=[thread_message_id])
    analyses = relationship("InvoiceAnalysis", back_populates="attachment", cascade="all, delete-orphan")
    routing_decisions = relationship("InvoiceRoutingDecision", back_populates="attachment", cascade="all, delete-orphan")


class InvoiceAnalysis(Base):
    __tablename__ = "Analyses"
    __table_args__ = {"schema": "invoices"}

    analysis_id = Column("AnalysisId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    attachment_id = Column(
        "AttachmentId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Attachments.AttachmentId", ondelete="CASCADE"), nullable=False,
    )
    model_name = Column("ModelName", String(64), nullable=False)
    model_version = Column("ModelVersion", String(32), nullable=False)
    prompt_version = Column("PromptVersion", String(32), nullable=True)

    di_extracted_text = Column("DiExtractedText", Text, nullable=True)
    classifier_input_text = Column("ClassifierInputText", Text, nullable=True)

    raw_output_json = Column("RawOutputJson", Text, nullable=True)
    normalized_output_json = Column("NormalizedOutputJson", Text, nullable=True)

    document_type = Column("DocumentType", String(64), nullable=True)
    confidence = Column("Confidence", Float, nullable=True)
    supplier_name = Column("SupplierName", String(500), nullable=True)
    invoice_number = Column("InvoiceNumber", String(200), nullable=True)
    likely_entity = Column("LikelyEntity", String(300), nullable=True)

    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")

    analyzed_at = Column("AnalyzedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    attachment = relationship("InvoiceAttachment", back_populates="analyses")
    routing_decisions = relationship("InvoiceRoutingDecision", back_populates="analysis")


class InvoiceRoutingDecision(Base):
    __tablename__ = "RoutingDecisions"
    __table_args__ = (
        CheckConstraint(
            "RouteStatus IN ('pending','ready_to_route','routed','manual_review','skipped','failed')",
            name="CK_invoices_RoutingDecisions_RouteStatus",
        ),
        CheckConstraint(
            "ReasonCode IN ('auto_matched','supplier_override','low_confidence','no_entity_match','not_invoice','multiple_matches','manual_override','retry','error','ticket_closed_externally','scanner_origin','dismissed')",
            name="CK_invoices_RoutingDecisions_ReasonCode",
        ),
        {"schema": "invoices"},
    )

    decision_id = Column("DecisionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    analysis_id = Column(
        "AnalysisId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Analyses.AnalysisId"), nullable=False,
    )
    attachment_id = Column(
        "AttachmentId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Attachments.AttachmentId", ondelete="CASCADE"), nullable=False,
    )
    classification = Column("Classification", String(64), nullable=True)

    decision_version = Column("DecisionVersion", Integer, nullable=False, server_default="1")
    route_status = Column("RouteStatus", String(32), nullable=False, server_default="pending")
    destination_email = Column("DestinationEmail", String(500), nullable=True)
    matched_entity_name = Column("MatchedEntityName", String(300), nullable=True)
    reason_code = Column("ReasonCode", String(64), nullable=False)
    reason_detail = Column("ReasonDetail", String(2000), nullable=True)
    is_final = Column("IsFinal", Boolean, nullable=False, server_default="0")

    forwarded_at = Column("ForwardedAt", DateTime(timezone=True), nullable=True)
    forwarded_to = Column("ForwardedTo", String(300), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    analysis = relationship("InvoiceAnalysis", back_populates="routing_decisions")
    attachment = relationship("InvoiceAttachment", back_populates="routing_decisions")
    manual_review_actions = relationship("InvoiceManualReviewAction", back_populates="decision", cascade="all, delete-orphan")


class InvoiceEntityRoutingConfig(Base):
    __tablename__ = "EntityRoutingConfig"
    __table_args__ = (
        UniqueConstraint("EntityName", name="UQ_invoices_EntityRoutingConfig_EntityName"),
        {"schema": "invoices"},
    )

    entity_config_id = Column("EntityConfigId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    entity_name = Column("EntityName", String(300), nullable=False)
    destination_email = Column("DestinationEmail", String(500), nullable=False)
    country = Column("Country", String(10), nullable=True)
    patterns = Column("Patterns", Text, nullable=True)
    vat_number = Column("VatNumber", String(50), nullable=True)
    coc_number = Column("CocNumber", String(50), nullable=True)
    address = Column("Address", String(500), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)


class InvoiceSupplierPatternConfig(Base):
    __tablename__ = "SupplierPatternConfig"
    __table_args__ = (
        CheckConstraint(
            "MatchType IN ('exact','contains','starts_with','regex')",
            name="CK_invoices_SupplierPatternConfig_MatchType",
        ),
        {"schema": "invoices"},
    )

    pattern_id = Column("PatternId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    supplier_pattern = Column("SupplierPattern", String(500), nullable=False)
    match_type = Column("MatchType", String(16), nullable=False, server_default="contains")
    override_entity_name = Column("OverrideEntityName", String(300), nullable=False)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)


class InvoiceSystemSetting(Base):
    __tablename__ = "SystemSettings"
    __table_args__ = {"schema": "invoices"}

    setting_key = Column("SettingKey", String(100), primary_key=True)
    setting_value = Column("SettingValue", String(2000), nullable=True)
    description = Column("Description", String(500), nullable=True)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)


class InvoiceManualReviewAction(Base):
    __tablename__ = "ManualReviewActions"
    __table_args__ = (
        CheckConstraint(
            "ActionType IN ('approved','rerouted','skipped','retried')",
            name="CK_invoices_ManualReviewActions_ActionType",
        ),
        {"schema": "invoices"},
    )

    action_id = Column("ActionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    decision_id = Column(
        "DecisionId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.RoutingDecisions.DecisionId"), nullable=False,
    )
    resolved_by_user_id = Column(
        "ResolvedByUserId", UNIQUEIDENTIFIER,
        ForeignKey("um.Users.UserId"), nullable=False,
    )
    action_type = Column("ActionType", String(32), nullable=False)
    override_entity_name = Column("OverrideEntityName", String(300), nullable=True)
    override_email = Column("OverrideEmail", String(500), nullable=True)
    notes = Column("Notes", Text, nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    decision = relationship("InvoiceRoutingDecision", back_populates="manual_review_actions")
    resolved_by_user = relationship("User", foreign_keys=[resolved_by_user_id])


class InvoiceReminder(Base):
    __tablename__ = "Reminders"
    __table_args__ = (
        CheckConstraint(
            "DocumentType IN ('reminder','statement')",
            name="CK_invoices_Reminders_DocumentType",
        ),
        CheckConstraint(
            "Source IN ('pipeline','manual')",
            name="CK_invoices_Reminders_Source",
        ),
        CheckConstraint(
            "Status IN ('open','acknowledged','disputed','closed')",
            name="CK_invoices_Reminders_Status",
        ),
        Index("IX_Reminders_Status", "Status", mssql_where="IsDeleted = 0"),
        {"schema": "invoices"},
    )

    reminder_id = Column("ReminderId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())

    # Document layer (pipeline-owned)
    attachment_id = Column(
        "AttachmentId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Attachments.AttachmentId"), nullable=True, unique=True,
    )
    ticket_id = Column(
        "TicketId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Tickets.TicketId"), nullable=True,
    )
    document_type = Column("DocumentType", String(32), nullable=False)
    received_date = Column("ReceivedDate", DateTime(timezone=True), nullable=True)
    creditor = Column("Creditor", String(500), nullable=True)
    total_amount = Column("TotalAmount", Numeric(18, 2), nullable=True)
    currency = Column("Currency", String(10), nullable=False, server_default="EUR")
    due_date = Column("DueDate", Date, nullable=True)
    source = Column("Source", String(32), nullable=False, server_default="pipeline")
    last_extracted_at = Column("LastExtractedAt", DateTime(timezone=True), nullable=True)

    # Operational layer (user-owned)
    intended_entity = Column("IntendedEntity", String(300), nullable=True)
    intended_entity_id = Column(
        "IntendedEntityId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.EntityRoutingConfig.EntityConfigId", ondelete="SET NULL"),
        nullable=True,
    )
    status = Column("Status", String(32), nullable=False, server_default="open")
    notes = Column("Notes", Text, nullable=True)
    has_user_edits = Column("HasUserEdits", Boolean, nullable=False, server_default="0")
    last_user_edit_at = Column("LastUserEditAt", DateTime(timezone=True), nullable=True)

    # Reconciliation layer (SpendCloud + Exact Online)
    accounting_match_status = Column("AccountingMatchStatus", String(32), nullable=True)
    payment_status = Column("PaymentStatus", String(32), nullable=True)
    matched_vendor_code = Column("MatchedVendorCode", String(100), nullable=True)
    matched_invoice_ref = Column("MatchedInvoiceRef", String(200), nullable=True)
    matched_at = Column("MatchedAt", DateTime(timezone=True), nullable=True)
    match_confidence = Column("MatchConfidence", Float, nullable=True)
    exact_status = Column("ExactStatus", String(32), nullable=True)  # 'received' | 'paid' | NULL

    # Soft delete
    is_deleted = Column("IsDeleted", Boolean, nullable=False, server_default="0")
    deleted_at = Column("DeletedAt", DateTime(timezone=True), nullable=True)
    deleted_by = Column("DeletedBy", UNIQUEIDENTIFIER, nullable=True)

    # Timestamps
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    line_items = relationship("InvoiceReminderLineItem", back_populates="reminder", cascade="all, delete-orphan")
    attachment = relationship("InvoiceAttachment", foreign_keys=[attachment_id])
    ticket = relationship("InvoiceTicket", foreign_keys=[ticket_id])
    intended_entity_config = relationship("InvoiceEntityRoutingConfig", foreign_keys=[intended_entity_id])


class InvoiceReminderLineItem(Base):
    __tablename__ = "ReminderLineItems"
    __table_args__ = (
        CheckConstraint(
            "Source IN ('pipeline','manual')",
            name="CK_invoices_ReminderLineItems_Source",
        ),
        {"schema": "invoices"},
    )

    line_item_id = Column("LineItemId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    reminder_id = Column(
        "ReminderId", UNIQUEIDENTIFIER,
        ForeignKey("invoices.Reminders.ReminderId", ondelete="CASCADE"), nullable=False,
    )
    invoice_number = Column("InvoiceNumber", String(200), nullable=True)
    amount = Column("Amount", Numeric(18, 2), nullable=True)
    due_date = Column("DueDate", Date, nullable=True)
    description = Column("Description", String(1000), nullable=True)
    source = Column("Source", String(32), nullable=False, server_default="pipeline")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    reminder = relationship("InvoiceReminder", back_populates="line_items")
