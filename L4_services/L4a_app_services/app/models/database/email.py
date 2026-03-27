"""Email and mailing manager models (email.*)."""
from sqlalchemy import Column, String, Boolean, DateTime, Integer, ForeignKey, CheckConstraint, Text
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class EmailTemplate(Base):
    """Reusable HTML email template with variable placeholders (email.Templates)."""

    __tablename__ = "Templates"
    __table_args__ = (
        CheckConstraint("Category IN ('hr', 'finance', 'ops', 'system')", name="CK_Templates_Category"),
        CheckConstraint("Locale IN ('nl', 'en', 'de')", name="CK_Templates_Locale"),
        {"schema": "email"},
    )

    template_id = Column("TemplateId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    slug = Column("Slug", String(100), nullable=False)
    display_name = Column("DisplayName", String(200), nullable=False)
    description = Column("Description", String(500), nullable=True)
    category = Column("Category", String(20), nullable=False, server_default="system")
    from_address = Column("FromAddress", String(200), nullable=False, server_default="no-reply@24indoor.com")
    subject_template = Column("SubjectTemplate", String(500), nullable=False)
    body_html = Column("BodyHtml", Text, nullable=False)
    body_json = Column("BodyJson", Text, nullable=True)
    variables_schema = Column("VariablesSchema", Text, nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    version = Column("Version", Integer, nullable=False, server_default="1")
    locale = Column("Locale", String(5), nullable=False, server_default="nl")
    brand_pack_id = Column("BrandPackId", UNIQUEIDENTIFIER, ForeignKey("brands.BrandPacks.BrandPackId", ondelete="SET NULL"), nullable=True)
    created_by = Column("CreatedBy", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    versions = relationship("EmailTemplateVersion", back_populates="template", cascade="all, delete-orphan")
    mailing_rules = relationship("MailingRule", back_populates="template")


class EmailTemplateVersion(Base):
    """Audit trail for template edits (email.TemplateVersions)."""

    __tablename__ = "TemplateVersions"
    __table_args__ = {"schema": "email"}

    template_version_id = Column("TemplateVersionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    template_id = Column("TemplateId", UNIQUEIDENTIFIER, ForeignKey("email.Templates.TemplateId", ondelete="CASCADE"), nullable=False)
    version = Column("Version", Integer, nullable=False)
    subject_template = Column("SubjectTemplate", String(500), nullable=False)
    body_html = Column("BodyHtml", Text, nullable=False)
    body_json = Column("BodyJson", Text, nullable=True)
    variables_schema = Column("VariablesSchema", Text, nullable=True)
    created_by = Column("CreatedBy", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    template = relationship("EmailTemplate", back_populates="versions")


class MailingRule(Base):
    """Rule-based email sending with event and scheduled triggers (email.MailingRules)."""

    __tablename__ = "MailingRules"
    __table_args__ = (
        CheckConstraint("TriggerType IN ('event', 'scheduled')", name="CK_MailingRules_TriggerType"),
        CheckConstraint("Scope IN ('all', 'by-venue', 'by-brand')", name="CK_MailingRules_Scope"),
        {"schema": "email"},
    )

    mailing_rule_id = Column("MailingRuleId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    rule_name = Column("RuleName", String(200), nullable=False)
    description = Column("Description", String(500), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    template_id = Column("TemplateId", UNIQUEIDENTIFIER, ForeignKey("email.Templates.TemplateId"), nullable=True)
    inline_subject = Column("InlineSubject", String(500), nullable=True)
    inline_body_html = Column("InlineBodyHtml", Text, nullable=True)
    from_address = Column("FromAddress", String(200), nullable=True)
    recipients_config = Column("RecipientsConfig", Text, nullable=False)
    cc_recipients_config = Column("CcRecipientsConfig", Text, nullable=True)
    trigger_type = Column("TriggerType", String(20), nullable=False)
    event_type = Column("EventType", String(100), nullable=True)
    event_filters = Column("EventFilters", Text, nullable=True)
    schedule_config = Column("ScheduleConfig", Text, nullable=True)
    next_run_at = Column("NextRunAt", DateTime(timezone=True), nullable=True)
    last_run_at = Column("LastRunAt", DateTime(timezone=True), nullable=True)
    scope = Column("Scope", String(20), nullable=False, server_default="all")
    created_by = Column("CreatedBy", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    template = relationship("EmailTemplate", back_populates="mailing_rules")


class EmailSendLog(Base):
    """Audit trail of all sent emails (email.SendLog)."""

    __tablename__ = "SendLog"
    __table_args__ = (
        CheckConstraint("Status IN ('queued', 'sent', 'failed', 'bounced')", name="CK_SendLog_Status"),
        {"schema": "email"},
    )

    send_log_id = Column("SendLogId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    mailing_rule_id = Column("MailingRuleId", UNIQUEIDENTIFIER, ForeignKey("email.MailingRules.MailingRuleId"), nullable=True)
    template_id = Column("TemplateId", UNIQUEIDENTIFIER, ForeignKey("email.Templates.TemplateId"), nullable=True)
    template_version = Column("TemplateVersion", Integer, nullable=True)
    from_address = Column("FromAddress", String(200), nullable=False)
    to_addresses = Column("ToAddresses", Text, nullable=False)
    cc_addresses = Column("CcAddresses", Text, nullable=True)
    subject_rendered = Column("SubjectRendered", String(500), nullable=False)
    body_html_rendered = Column("BodyHtmlRendered", Text, nullable=True)
    status = Column("Status", String(20), nullable=False, server_default="queued")
    graph_message_id = Column("GraphMessageId", String(200), nullable=True)
    error_message = Column("ErrorMessage", String(2000), nullable=True)
    context_type = Column("ContextType", String(50), nullable=True)
    context_id = Column("ContextId", String(100), nullable=True)
    event_type = Column("EventType", String(100), nullable=True)
    queued_at = Column("QueuedAt", DateTime(timezone=True), nullable=True)
    sent_at = Column("SentAt", DateTime(timezone=True), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)


class SavedSection(Base):
    """Reusable email builder section (email.SavedSections)."""

    __tablename__ = "SavedSections"
    __table_args__ = {"schema": "email"}

    section_id = Column("SectionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    name = Column("Name", String(200), nullable=False)
    description = Column("Description", String(500), nullable=True)
    category = Column("Category", String(50), nullable=True)
    body_json = Column("BodyJson", Text, nullable=False)
    brand_id = Column("BrandId", UNIQUEIDENTIFIER, ForeignKey("brands.Brands.BrandId"), nullable=True)
    thumbnail_url = Column("ThumbnailUrl", String(500), nullable=True)
    created_by = Column("CreatedBy", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)
