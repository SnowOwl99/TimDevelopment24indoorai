"""Contract register models (contracts schema)."""
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class Contract(Base):
    __tablename__ = "Contracts"
    __table_args__ = (
        CheckConstraint(
            "[Status] IN ('processing','active','expired','terminated','deleted')",
            name="CK_contracts_Contracts_Status",
        ),
        CheckConstraint(
            "ExtractionStatus IN ('pending','running','completed','failed')",
            name="CK_contracts_Contracts_ExtractionStatus",
        ),
        CheckConstraint(
            "RenewalType IN ('silent','manual','none','unknown') OR RenewalType IS NULL",
            name="CK_contracts_Contracts_RenewalType",
        ),
        {"schema": "contracts"},
    )

    contract_id = Column("ContractId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    title = Column("Title", String(500), nullable=False)
    description = Column("Description", Text, nullable=True)

    blob_path = Column("BlobPath", String(1000), nullable=False)
    original_file_name = Column("OriginalFileName", String(255), nullable=False)
    content_type = Column("ContentType", String(100), nullable=False)
    file_size_bytes = Column("FileSizeBytes", BigInteger, nullable=False)

    status = Column("Status", String(32), nullable=False, server_default="processing")
    signed_date = Column("SignedDate", Date, nullable=True)
    effective_date = Column("EffectiveDate", Date, nullable=True)
    expiration_date = Column("ExpirationDate", Date, nullable=True)
    renewal_type = Column("RenewalType", String(32), nullable=True, server_default="unknown")
    cancellation_notice_days = Column("CancellationNoticeDays", Integer, nullable=True)
    cancellation_terms = Column("CancellationTerms", Text, nullable=True)
    contract_summary = Column("ContractSummary", Text, nullable=True)

    responsible_name = Column("ResponsibleName", String(300), nullable=True)
    responsible_role = Column("ResponsibleRole", String(200), nullable=True)
    responsible_company = Column("ResponsibleCompany", String(300), nullable=True)
    responsible_email = Column("ResponsibleEmail", String(300), nullable=True)
    responsible_phone = Column("ResponsiblePhone", String(100), nullable=True)

    extraction_status = Column("ExtractionStatus", String(32), nullable=False, server_default="pending")
    active_extraction_id = Column(
        "ActiveExtractionId",
        UNIQUEIDENTIFIER,
        ForeignKey("contracts.ContractExtractions.ExtractionId"),
        nullable=True,
    )

    tags = Column("Tags", String(2000), nullable=True)

    is_deleted = Column("IsDeleted", Boolean, nullable=False, server_default="0")
    deleted_at = Column("DeletedAt", DateTime(timezone=True), nullable=True)
    deleted_by_user_id = Column(
        "DeletedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True
    )
    uploaded_by_user_id = Column(
        "UploadedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False
    )

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    parties = relationship("ContractParty", back_populates="contract", cascade="all, delete-orphan")
    extractions = relationship(
        "ContractExtraction",
        back_populates="contract",
        cascade="all, delete-orphan",
        foreign_keys="ContractExtraction.contract_id",
    )
    alerts = relationship("ContractAlert", back_populates="contract", cascade="all, delete-orphan")
    notes = relationship("ContractNote", back_populates="contract", cascade="all, delete-orphan")
    audit_logs = relationship("ContractAuditLog", back_populates="contract", cascade="all, delete-orphan")
    active_extraction = relationship(
        "ContractExtraction", foreign_keys=[active_extraction_id], uselist=False
    )
    uploaded_by_user = relationship("User", foreign_keys=[uploaded_by_user_id])


class ContractParty(Base):
    __tablename__ = "ContractParties"
    __table_args__ = (
        CheckConstraint(
            "PartySide IN ('our_entity','counterparty','other')",
            name="CK_contracts_ContractParties_PartySide",
        ),
        {"schema": "contracts"},
    )

    party_id = Column("PartyId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    contract_id = Column(
        "ContractId", UNIQUEIDENTIFIER,
        ForeignKey("contracts.Contracts.ContractId", ondelete="CASCADE"), nullable=False,
    )
    party_name = Column("PartyName", String(300), nullable=False)
    party_role = Column("PartyRole", String(100), nullable=False)
    party_side = Column("PartySide", String(32), nullable=False, server_default="counterparty")
    representative_name = Column("RepresentativeName", String(300), nullable=True)
    representative_email = Column("RepresentativeEmail", String(300), nullable=True)
    representative_phone = Column("RepresentativePhone", String(100), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    contract = relationship("Contract", back_populates="parties")


class ContractExtraction(Base):
    __tablename__ = "ContractExtractions"
    __table_args__ = {"schema": "contracts"}

    extraction_id = Column("ExtractionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    contract_id = Column(
        "ContractId", UNIQUEIDENTIFIER,
        ForeignKey("contracts.Contracts.ContractId", ondelete="CASCADE"), nullable=False,
    )
    model = Column("Model", String(64), nullable=False)
    version = Column("Version", String(32), nullable=False)
    raw_blob_path = Column("RawBlobPath", String(1000), nullable=False)
    extracted_fields_json = Column("ExtractedFieldsJson", Text, nullable=True)
    confidence = Column("Confidence", Float, nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_by_system = Column("CreatedBySystem", Boolean, nullable=False, server_default="1")

    extracted_at = Column("ExtractedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    contract = relationship("Contract", back_populates="extractions", foreign_keys=[contract_id])


class ContractAlert(Base):
    __tablename__ = "ContractAlerts"
    __table_args__ = (
        CheckConstraint(
            "AlertType IN ('expiration_warning','renewal_reminder','cancellation_deadline')",
            name="CK_contracts_ContractAlerts_AlertType",
        ),
        UniqueConstraint("ContractId", "AlertType", "AlertDate", name="UQ_contracts_ContractAlerts_ContractTypeDate"),
        {"schema": "contracts"},
    )

    alert_id = Column("AlertId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    contract_id = Column(
        "ContractId", UNIQUEIDENTIFIER,
        ForeignKey("contracts.Contracts.ContractId", ondelete="CASCADE"), nullable=False,
    )
    alert_type = Column("AlertType", String(64), nullable=False)
    alert_date = Column("AlertDate", Date, nullable=False)
    days_ahead = Column("DaysAhead", Integer, nullable=True)
    is_sent = Column("IsSent", Boolean, nullable=False, server_default="0")
    sent_at = Column("SentAt", DateTime(timezone=True), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    contract = relationship("Contract", back_populates="alerts")


class ContractNote(Base):
    __tablename__ = "ContractNotes"
    __table_args__ = {"schema": "contracts"}

    note_id = Column("NoteId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    contract_id = Column(
        "ContractId", UNIQUEIDENTIFIER,
        ForeignKey("contracts.Contracts.ContractId", ondelete="CASCADE"), nullable=False,
    )
    author_user_id = Column(
        "AuthorUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False,
    )
    body = Column("Body", Text, nullable=False)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    edited_at = Column("EditedAt", DateTime(timezone=True), nullable=True)

    contract = relationship("Contract", back_populates="notes")
    author = relationship("User", foreign_keys=[author_user_id])


class ContractAuditLog(Base):
    __tablename__ = "ContractAuditLog"
    __table_args__ = (
        CheckConstraint(
            "[Action] IN ('created','updated','extracted','party_added','party_updated','party_removed','note_added','soft_deleted','restored')",
            name="CK_contracts_ContractAuditLog_Action",
        ),
        {"schema": "contracts"},
    )

    audit_id = Column("AuditId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    contract_id = Column(
        "ContractId", UNIQUEIDENTIFIER,
        ForeignKey("contracts.Contracts.ContractId", ondelete="CASCADE"), nullable=False,
    )
    action = Column("Action", String(64), nullable=False)
    changed_field = Column("ChangedField", String(100), nullable=True)
    old_value = Column("OldValue", Text, nullable=True)
    new_value = Column("NewValue", Text, nullable=True)
    performed_by_user_id = Column(
        "PerformedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False,
    )
    correlation_id = Column("CorrelationId", String(64), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    contract = relationship("Contract", back_populates="audit_logs")
    performed_by_user = relationship("User", foreign_keys=[performed_by_user_id])
