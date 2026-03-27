"""Pydantic schemas for email and mailing manager API contracts."""
import json
from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


# --- Template schemas ---

class EmailTemplateCreateRequest(BaseModel):
    """Create a new email template."""
    slug: str = Field(..., max_length=100, pattern="^[a-z0-9-]+$")
    display_name: str = Field(..., max_length=200)
    description: Optional[str] = Field(None, max_length=500)
    category: str = Field(default="system", pattern="^(hr|finance|ops|system)$")
    from_address: str = Field(default="no-reply@24indoor.com", max_length=200)
    subject_template: str = Field(..., max_length=500)
    body_html: str
    body_json: Optional[str] = None
    brand_pack_id: Optional[UUID] = None
    variables_schema: Optional[str] = None
    locale: str = Field(default="nl", pattern="^(nl|en|de)$")

    @field_validator("body_json")
    @classmethod
    def validate_body_json(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        try:
            json.loads(v)
        except (json.JSONDecodeError, TypeError):
            raise ValueError("body_json must be valid JSON")
        if len(v) > 2 * 1024 * 1024:
            raise ValueError("body_json exceeds 2MB size limit")
        return v


class EmailTemplateUpdateRequest(BaseModel):
    """Update an existing email template."""
    display_name: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = Field(None, max_length=500)
    category: Optional[str] = Field(None, pattern="^(hr|finance|ops|system)$")
    from_address: Optional[str] = Field(None, max_length=200)
    subject_template: Optional[str] = Field(None, max_length=500)
    body_html: Optional[str] = None
    body_json: Optional[str] = None
    brand_pack_id: Optional[UUID] = None
    variables_schema: Optional[str] = None
    is_active: Optional[bool] = None
    expected_version: Optional[int] = None

    @field_validator("body_json")
    @classmethod
    def validate_body_json(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        try:
            json.loads(v)
        except (json.JSONDecodeError, TypeError):
            raise ValueError("body_json must be valid JSON")
        if len(v) > 2 * 1024 * 1024:
            raise ValueError("body_json exceeds 2MB size limit")
        return v


class EmailTemplateResponse(BaseModel):
    """Email template response."""
    template_id: UUID
    slug: str
    display_name: str
    description: Optional[str] = None
    category: str
    from_address: str
    subject_template: str
    body_html: str
    body_json: Optional[str] = None
    brand_pack_id: Optional[UUID] = None
    variables_schema: Optional[str] = None
    is_active: bool
    version: int
    locale: str
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class EmailTemplateListResponse(BaseModel):
    """List of email templates."""
    templates: list[EmailTemplateResponse]
    total: int


class EmailTemplatePreviewRequest(BaseModel):
    """Preview a template with sample variables."""
    variables: dict[str, str] = Field(default_factory=dict)
    locale: str = Field(default="nl", pattern="^(nl|en|de)$")


class EmailTemplatePreviewResponse(BaseModel):
    """Rendered preview of a template."""
    subject: str
    body_html: str
    from_address: str


class EmailTestSendRequest(BaseModel):
    """Send a test email."""
    to: str = Field(..., max_length=200)
    variables: dict[str, str] = Field(default_factory=dict)
    locale: str = Field(default="nl", pattern="^(nl|en|de)$")


# --- Template Version schemas ---

class EmailTemplateVersionResponse(BaseModel):
    """Template version response for history view."""
    template_version_id: UUID
    template_id: UUID
    version: int
    subject_template: str
    body_html: str
    body_json: Optional[str] = None
    variables_schema: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


# --- Mailing Rule schemas ---

class RecipientConfig(BaseModel):
    """Single recipient configuration entry."""
    type: str = Field(..., pattern="^(static|role|variable|venue_role|all_users)$")
    emails: Optional[list[str]] = None
    roles: Optional[list[str]] = None
    variable: Optional[str] = None
    venue_roles: Optional[list[str]] = None


class MailingRuleCreateRequest(BaseModel):
    """Create a new mailing rule."""
    rule_name: str = Field(..., max_length=200)
    description: Optional[str] = Field(None, max_length=500)
    template_id: Optional[UUID] = None
    inline_subject: Optional[str] = Field(None, max_length=500)
    inline_body_html: Optional[str] = None
    from_address: Optional[str] = Field(None, max_length=200)
    recipients_config: list[RecipientConfig]
    cc_recipients_config: Optional[list[RecipientConfig]] = None
    trigger_type: str = Field(..., pattern="^(event|scheduled)$")
    event_type: Optional[str] = Field(None, max_length=100)
    event_filters: Optional[dict[str, Any]] = None
    schedule_config: Optional[dict[str, Any]] = None
    scope: str = Field(default="all", pattern="^(all|by-venue|by-brand)$")


class MailingRuleUpdateRequest(BaseModel):
    """Update an existing mailing rule."""
    rule_name: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None
    template_id: Optional[UUID] = None
    inline_subject: Optional[str] = Field(None, max_length=500)
    inline_body_html: Optional[str] = None
    from_address: Optional[str] = Field(None, max_length=200)
    recipients_config: Optional[list[RecipientConfig]] = None
    cc_recipients_config: Optional[list[RecipientConfig]] = None
    trigger_type: Optional[str] = Field(None, pattern="^(event|scheduled)$")
    event_type: Optional[str] = Field(None, max_length=100)
    event_filters: Optional[dict[str, Any]] = None
    schedule_config: Optional[dict[str, Any]] = None
    scope: Optional[str] = Field(None, pattern="^(all|by-venue|by-brand)$")


class MailingRuleResponse(BaseModel):
    """Mailing rule response."""
    mailing_rule_id: UUID
    rule_name: str
    description: Optional[str] = None
    is_active: bool
    template_id: Optional[UUID] = None
    inline_subject: Optional[str] = None
    inline_body_html: Optional[str] = None
    from_address: Optional[str] = None
    recipients_config: str
    cc_recipients_config: Optional[str] = None
    trigger_type: str
    event_type: Optional[str] = None
    event_filters: Optional[str] = None
    schedule_config: Optional[str] = None
    next_run_at: Optional[datetime] = None
    last_run_at: Optional[datetime] = None
    scope: str
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class MailingRuleListResponse(BaseModel):
    """List of mailing rules."""
    rules: list[MailingRuleResponse]
    total: int


class MailingRulePreviewRequest(BaseModel):
    """Preview a rule with sample context."""
    sample_context: dict[str, str] = Field(default_factory=dict)


class MailingRulePreviewResponse(BaseModel):
    """Rendered preview of a mailing rule."""
    subject: str
    body_html: str
    from_address: str
    resolved_to: list[str]
    resolved_cc: list[str]


# --- Send Log schemas ---

class SendLogResponse(BaseModel):
    """Send log entry response."""
    send_log_id: UUID
    mailing_rule_id: Optional[UUID] = None
    template_id: Optional[UUID] = None
    template_version: Optional[int] = None
    from_address: str
    to_addresses: str
    cc_addresses: Optional[str] = None
    subject_rendered: str
    status: str
    graph_message_id: Optional[str] = None
    error_message: Optional[str] = None
    context_type: Optional[str] = None
    context_id: Optional[str] = None
    event_type: Optional[str] = None
    queued_at: Optional[datetime] = None
    sent_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True


class SendLogListResponse(BaseModel):
    """Paginated list of send log entries."""
    entries: list[SendLogResponse]
    total: int


# --- Saved Section schemas ---

class SavedSectionCreateRequest(BaseModel):
    """Save a reusable email builder section."""
    name: str = Field(..., max_length=200)
    description: Optional[str] = Field(None, max_length=500)
    category: Optional[str] = Field(None, max_length=50)
    body_json: str
    brand_id: Optional[UUID] = None

    @field_validator("body_json")
    @classmethod
    def validate_body_json(cls, v: str) -> str:
        try:
            json.loads(v)
        except (json.JSONDecodeError, TypeError):
            raise ValueError("body_json must be valid JSON")
        return v


class SavedSectionResponse(BaseModel):
    """Saved section response."""
    section_id: UUID
    name: str
    description: Optional[str] = None
    category: Optional[str] = None
    body_json: str
    brand_id: Optional[UUID] = None
    thumbnail_url: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class SavedSectionListResponse(BaseModel):
    """List of saved sections."""
    sections: list[SavedSectionResponse]
    total: int
