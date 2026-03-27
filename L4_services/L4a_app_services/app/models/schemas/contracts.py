"""Contract register API schemas."""
from datetime import date, datetime
from typing import Any, List, Optional
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


# ── Party schemas ────────────────────────────────────────────────────────────

class ContractPartyCreateRequest(BaseModel):
    party_name: str = Field(..., min_length=1, max_length=300)
    party_role: str = Field(..., min_length=1, max_length=100)
    party_side: str = Field(default="counterparty", pattern=r"^(our_entity|counterparty|other)$")
    representative_name: Optional[str] = Field(None, max_length=300)
    representative_email: Optional[str] = Field(None, max_length=300)
    representative_phone: Optional[str] = Field(None, max_length=100)


class ContractPartyUpdateRequest(BaseModel):
    party_name: Optional[str] = Field(None, min_length=1, max_length=300)
    party_role: Optional[str] = Field(None, min_length=1, max_length=100)
    party_side: Optional[str] = Field(None, pattern=r"^(our_entity|counterparty|other)$")
    representative_name: Optional[str] = Field(None, max_length=300)
    representative_email: Optional[str] = Field(None, max_length=300)
    representative_phone: Optional[str] = Field(None, max_length=100)


class ContractPartyResponse(BaseModel):
    party_id: UUID
    contract_id: UUID
    party_name: str
    party_role: str
    party_side: str
    representative_name: Optional[str]
    representative_email: Optional[str]
    representative_phone: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


# ── Extraction schemas ───────────────────────────────────────────────────────

class ContractExtractionResponse(BaseModel):
    extraction_id: UUID
    contract_id: UUID
    model: str
    version: str
    raw_blob_path: str
    extracted_fields_json: Optional[str]
    confidence: Optional[float]
    is_active: bool
    created_by_system: bool
    extracted_at: datetime

    class Config:
        from_attributes = True


class ExtractedParty(BaseModel):
    party_name: str
    party_role: str = "unknown"
    party_side: str = "counterparty"
    representative_name: Optional[str] = None
    representative_email: Optional[str] = None
    representative_phone: Optional[str] = None


class ContractExtractionResult(BaseModel):
    """Structured output from field extraction."""
    signed_date: Optional[str] = None
    effective_date: Optional[str] = None
    expiration_date: Optional[str] = None
    renewal_type: Optional[str] = None
    cancellation_notice_days: Optional[int] = None
    cancellation_terms: Optional[str] = None
    contract_summary: Optional[str] = None
    parties: List[ExtractedParty] = []
    confidence: float = 0.0


# ── Note schemas ─────────────────────────────────────────────────────────────

class ContractNoteCreateRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=10000)


class ContractNoteUpdateRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=10000)


class ContractNoteResponse(BaseModel):
    note_id: UUID
    contract_id: UUID
    author_user_id: UUID
    author_display_name: Optional[str] = None
    body: str
    created_at: datetime
    edited_at: Optional[datetime]

    class Config:
        from_attributes = True


# ── Audit log schemas ────────────────────────────────────────────────────────

class ContractAuditLogResponse(BaseModel):
    audit_id: UUID
    contract_id: UUID
    action: str
    changed_field: Optional[str]
    old_value: Optional[str]
    new_value: Optional[str]
    performed_by_user_id: UUID
    performed_by_display_name: Optional[str] = None
    correlation_id: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


# ── Contract schemas ─────────────────────────────────────────────────────────

class ContractCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=500)
    description: Optional[str] = None


class ContractUpdateRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=500)
    description: Optional[str] = None
    signed_date: Optional[date] = None
    effective_date: Optional[date] = None
    expiration_date: Optional[date] = None
    renewal_type: Optional[str] = Field(None, pattern=r"^(silent|manual|none|unknown)$")
    cancellation_notice_days: Optional[int] = Field(None, ge=0)
    cancellation_terms: Optional[str] = None
    tags: Optional[str] = Field(None, max_length=2000)


class ContractResponse(BaseModel):
    contract_id: UUID
    title: str
    description: Optional[str]
    original_file_name: str
    content_type: str
    file_size_bytes: int
    status: str
    signed_date: Optional[date]
    effective_date: Optional[date]
    expiration_date: Optional[date]
    renewal_type: Optional[str]
    cancellation_notice_days: Optional[int]
    cancellation_terms: Optional[str]
    contract_summary: Optional[str]
    responsible_name: Optional[str] = None
    responsible_role: Optional[str] = None
    responsible_company: Optional[str] = None
    responsible_email: Optional[str] = None
    responsible_phone: Optional[str] = None
    extraction_status: str
    active_extraction_id: Optional[UUID]
    extraction_model: Optional[str] = None
    extraction_model_version: Optional[str] = None
    extraction_confidence: Optional[float] = None
    tags: Optional[str]
    is_deleted: bool
    uploaded_by_user_id: UUID
    created_at: datetime
    updated_at: datetime
    parties: List[ContractPartyResponse] = []
    notes: List[ContractNoteResponse] = []

    class Config:
        from_attributes = True

    @model_validator(mode="before")
    @classmethod
    def populate_extraction_fields(cls, data: Any) -> Any:
        ae = getattr(data, "active_extraction", None) if not isinstance(data, dict) else None
        if ae:
            if not getattr(data, "extraction_model", None):
                data.extraction_model = getattr(ae, "model", None)  # type: ignore[union-attr]
            if not getattr(data, "extraction_model_version", None):
                data.extraction_model_version = getattr(ae, "version", None)  # type: ignore[union-attr]
            if getattr(data, "extraction_confidence", None) is None:
                data.extraction_confidence = getattr(ae, "confidence", None)  # type: ignore[union-attr]
        return data


class ContractListItem(BaseModel):
    contract_id: UUID
    title: str
    status: str
    signed_date: Optional[date]
    expiration_date: Optional[date]
    renewal_type: Optional[str]
    extraction_status: str
    uploaded_by_user_id: UUID
    created_at: datetime
    updated_at: datetime
    party_names: str = ""

    class Config:
        from_attributes = True


class ContractListResponse(BaseModel):
    contracts: List[ContractListItem]
    total: int
    limit: int
    offset: int


class ContractDownloadUrlResponse(BaseModel):
    url: str
    expires_in_minutes: int
