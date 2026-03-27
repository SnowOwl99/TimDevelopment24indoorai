"""Invoice Router API schemas."""
import re
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


# ── Health ────────────────────────────────────────────────────────────────────

class InvoiceHealthResponse(BaseModel):
    total_tickets: int
    tickets_by_status: dict
    total_attachments: int
    attachments_by_status: dict
    pending_review_count: int
    latest_sync_at: Optional[datetime] = None


# ── Queue / Review ────────────────────────────────────────────────────────────

class InvoiceQueueItem(BaseModel):
    decision_id: UUID
    attachment_id: UUID
    ticket_id: UUID
    zoho_ticket_id: str
    subject: Optional[str]
    sender_email: Optional[str]
    original_file_name: str
    document_type: Optional[str]
    confidence: Optional[float]
    supplier_name: Optional[str]
    likely_entity: Optional[str]
    route_status: str
    reason_code: str
    reason_detail: Optional[str]
    destination_email: Optional[str]
    matched_entity_name: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class InvoiceQueueResponse(BaseModel):
    items: List[InvoiceQueueItem]
    total: int
    limit: int
    offset: int


class InvoiceResolveRequest(BaseModel):
    action_type: str = Field(..., pattern=r"^(approved|rerouted|skipped|retried)$")
    override_entity_name: Optional[str] = None
    override_email: Optional[str] = None
    notes: Optional[str] = None


# ── Failed Attachments ────────────────────────────────────────────────────────

class FailedAttachmentItem(BaseModel):
    attachment_id: UUID
    ticket_id: UUID
    zoho_ticket_id: str
    subject: Optional[str]
    sender_email: Optional[str]
    original_file_name: str
    failure_reason_code: Optional[str]
    retry_eligible: bool
    failed_at: Optional[datetime]
    created_at: datetime

    class Config:
        from_attributes = True


class FailedAttachmentsResponse(BaseModel):
    items: List[FailedAttachmentItem]
    total: int


# ── History ───────────────────────────────────────────────────────────────────

class InvoiceHistoryItem(BaseModel):
    ticket_id: UUID
    zoho_ticket_id: str
    subject: Optional[str]
    sender_email: Optional[str]
    processing_status: str
    attachment_count: int
    thread_count: int
    created_at: datetime

    class Config:
        from_attributes = True


class InvoiceHistoryResponse(BaseModel):
    items: List[InvoiceHistoryItem]
    total: int
    limit: int
    offset: int


# ── Explorer (flat denormalized rows) ─────────────────────────────────────────

class InvoiceExplorerRow(BaseModel):
    ticket_id: UUID
    zoho_ticket_id: str
    subject: Optional[str]
    sender_email: Optional[str]
    ticket_status: str
    ticket_created_at: datetime

    attachment_id: Optional[UUID]
    original_file_name: Optional[str]
    content_type: Optional[str]
    file_size_bytes: Optional[int]
    attachment_status: Optional[str]
    failure_reason_code: Optional[str]

    analysis_id: Optional[UUID]
    document_type: Optional[str]
    confidence: Optional[float]
    supplier_name: Optional[str]
    invoice_number: Optional[str]
    likely_entity: Optional[str]
    model_name: Optional[str]

    decision_id: Optional[UUID]
    route_status: Optional[str]
    reason_code: Optional[str]
    reason_detail: Optional[str]
    matched_entity_name: Optional[str]
    destination_email: Optional[str]
    is_final: Optional[bool]
    forwarded_at: Optional[datetime]
    decision_created_at: Optional[datetime]

    class Config:
        from_attributes = True


class InvoiceExplorerResponse(BaseModel):
    rows: List[InvoiceExplorerRow]
    total: int


# ── Entity Routing Config ────────────────────────────────────────────────────

class EntityRoutingConfigItem(BaseModel):
    entity_config_id: UUID
    entity_name: str
    destination_email: str
    country: Optional[str]
    patterns: Optional[str] = None
    vat_number: Optional[str] = None
    coc_number: Optional[str] = None
    address: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


def _normalize_vat(v: Optional[str]) -> Optional[str]:
    """Uppercase, strip spaces/dots/hyphens. Empty → None."""
    if not v or not v.strip():
        return None
    return re.sub(r"[\s.\-]", "", v.strip()).upper()


def _normalize_coc(v: Optional[str]) -> Optional[str]:
    """Digits only. Empty → None."""
    if not v or not v.strip():
        return None
    digits = re.sub(r"\D", "", v.strip())
    return digits or None


def _normalize_address(v: Optional[str]) -> Optional[str]:
    """Collapse whitespace, trim. Empty → None."""
    if not v or not v.strip():
        return None
    return re.sub(r"\s+", " ", v.strip())


class EntityRoutingConfigCreate(BaseModel):
    entity_name: str = Field(..., min_length=1, max_length=300)
    destination_email: str = Field(..., min_length=5, max_length=500)
    country: Optional[str] = Field(None, max_length=10)
    patterns: Optional[str] = Field(None, description="JSON array of alternative name patterns for entity matching")
    vat_number: Optional[str] = Field(None, max_length=50)
    coc_number: Optional[str] = Field(None, max_length=50)
    address: Optional[str] = Field(None, max_length=500)

    @field_validator("vat_number", mode="before")
    @classmethod
    def clean_vat(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_vat(v)

    @field_validator("coc_number", mode="before")
    @classmethod
    def clean_coc(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_coc(v)

    @field_validator("address", mode="before")
    @classmethod
    def clean_address(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_address(v)


class EntityRoutingConfigUpdate(BaseModel):
    entity_name: Optional[str] = Field(None, min_length=1, max_length=300)
    destination_email: Optional[str] = Field(None, min_length=5, max_length=500)
    country: Optional[str] = Field(None, max_length=10)
    patterns: Optional[str] = Field(None, description="JSON array of alternative name patterns for entity matching")
    vat_number: Optional[str] = Field(None, max_length=50)
    coc_number: Optional[str] = Field(None, max_length=50)
    address: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None

    @field_validator("vat_number", mode="before")
    @classmethod
    def clean_vat(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_vat(v)

    @field_validator("coc_number", mode="before")
    @classmethod
    def clean_coc(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_coc(v)

    @field_validator("address", mode="before")
    @classmethod
    def clean_address(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_address(v)


# ── Supplier Pattern Config ──────────────────────────────────────────────────

class SupplierPatternConfigItem(BaseModel):
    pattern_id: UUID
    supplier_pattern: str
    match_type: str
    override_entity_name: str
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class SupplierPatternConfigCreate(BaseModel):
    supplier_pattern: str = Field(..., min_length=1, max_length=500)
    match_type: str = Field(default="contains", pattern=r"^(exact|contains|starts_with|regex)$")
    override_entity_name: str = Field(..., min_length=1, max_length=300)


class SupplierPatternConfigUpdate(BaseModel):
    supplier_pattern: Optional[str] = Field(None, min_length=1, max_length=500)
    match_type: Optional[str] = Field(None, pattern=r"^(exact|contains|starts_with|regex)$")
    override_entity_name: Optional[str] = Field(None, min_length=1, max_length=300)
    is_active: Optional[bool] = None


class SystemSettingItem(BaseModel):
    setting_key: str
    setting_value: Optional[str]
    description: Optional[str]

    class Config:
        from_attributes = True


class SystemSettingUpdate(BaseModel):
    value: str = Field(..., max_length=1000)


# ── Reminders / Statements ───────────────────────────────────────────────────

class ReminderLineItemItem(BaseModel):
    line_item_id: UUID
    reminder_id: UUID
    invoice_number: Optional[str] = None
    amount: Optional[float] = None
    due_date: Optional[str] = None
    description: Optional[str] = None
    source: str
    created_at: datetime

    class Config:
        from_attributes = True


class ReminderLineItemCreate(BaseModel):
    invoice_number: Optional[str] = Field(None, max_length=200)
    amount: Optional[float] = None
    due_date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    description: Optional[str] = Field(None, max_length=1000)


class ReminderLineItemUpdate(BaseModel):
    invoice_number: Optional[str] = Field(None, max_length=200)
    amount: Optional[float] = None
    due_date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    description: Optional[str] = Field(None, max_length=1000)


class ReminderItem(BaseModel):
    reminder_id: UUID
    attachment_id: Optional[UUID] = None
    ticket_id: Optional[UUID] = None
    document_type: str
    received_date: Optional[datetime] = None
    creditor: Optional[str] = None
    intended_entity: Optional[str] = None
    intended_entity_id: Optional[UUID] = None
    total_amount: Optional[float] = None
    currency: str
    due_date: Optional[str] = None
    source: str
    last_extracted_at: Optional[datetime] = None
    status: str
    notes: Optional[str] = None
    has_user_edits: bool
    last_user_edit_at: Optional[datetime] = None

    accounting_match_status: Optional[str] = None
    payment_status: Optional[str] = None
    exact_status: Optional[str] = None
    matched_vendor_code: Optional[str] = None
    matched_invoice_ref: Optional[str] = None
    matched_at: Optional[datetime] = None
    match_confidence: Optional[float] = None

    is_deleted: bool
    created_at: datetime
    updated_at: datetime

    line_items: List[ReminderLineItemItem] = []
    line_item_count: int = 0

    zoho_ticket_id: Optional[str] = None
    ticket_subject: Optional[str] = None
    ticket_created_time: Optional[datetime] = None
    attachment_file_name: Optional[str] = None

    class Config:
        from_attributes = True


class RemindersSummary(BaseModel):
    open_count: int = 0
    acknowledged_count: int = 0
    disputed_count: int = 0
    closed_count: int = 0
    total_outstanding: float = 0.0


class ReminderCreate(BaseModel):
    document_type: str = Field(..., pattern=r"^(reminder|statement)$")
    received_date: Optional[datetime] = None
    creditor: Optional[str] = Field(None, max_length=500)
    intended_entity: Optional[str] = Field(None, max_length=300)
    total_amount: Optional[float] = None
    currency: str = Field(default="EUR", max_length=10)
    due_date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    notes: Optional[str] = None
    line_items: List[ReminderLineItemCreate] = []


class ReminderUpdate(BaseModel):
    intended_entity: Optional[str] = Field(None, max_length=300)
    status: Optional[str] = Field(None, pattern=r"^(open|acknowledged|disputed|closed)$")
    notes: Optional[str] = None
    creditor: Optional[str] = Field(None, max_length=500)
    received_date: Optional[datetime] = None
    due_date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    total_amount: Optional[float] = None
    currency: Optional[str] = Field(None, max_length=10)


class RemindersResponse(BaseModel):
    items: List[ReminderItem]
    total: int
    limit: int
    offset: int
    summary: RemindersSummary = RemindersSummary()


class ReminderByInvoiceItem(BaseModel):
    """One logical invoice (invoice_number + intended_entity + creditor) with reminder count, received dates, and total amount."""
    invoice_number: Optional[str] = None
    intended_entity: Optional[str] = None
    creditor: Optional[str] = None
    reminder_count: int = 0
    received_dates: List[str] = []
    total_amount: Optional[float] = None


class RemindersByInvoiceResponse(BaseModel):
    items: List[ReminderByInvoiceItem]
    total: int
    limit: int
    offset: int


# ── Reminder Exact detail (per-line TransactionLine matches) ─────────────────

class ExactLineMatchItem(BaseModel):
    """One matching row from exact.TransactionLines for a reminder line."""
    amount_dc: Optional[float] = None
    status: Optional[int] = None
    exact_line_status: str  # "received" | "paid"
    account_name: Optional[str] = None
    payment_reference: Optional[str] = None
    your_ref: Optional[str] = None
    entry_number: Optional[int] = None


class ReminderExactDetailLineItem(BaseModel):
    """Per-invoice line: our amount/number + Exact status and matching TL rows."""
    invoice_number: Optional[str] = None
    amount: Optional[float] = None
    exact_status: Optional[str] = None  # "received" | "paid"
    exact_lines: List[ExactLineMatchItem] = []


class ReminderExactDetailResponse(BaseModel):
    reminder_id: str
    line_items: List[ReminderExactDetailLineItem]
    division_resolved: bool
