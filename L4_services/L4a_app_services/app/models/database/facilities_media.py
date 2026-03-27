"""Facilities media models (facilities.MediaAssets, facilities.UploadSessions, facilities.UploadParts, facilities.MediaDerivatives)."""
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Index,
    String,
    Text,
)
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class MediaAsset(Base):
    """Media asset model for facilities domain."""

    __tablename__ = "MediaAssets"
    __table_args__ = (
        CheckConstraint(
            "[Kind] IN ('image','video','document')",
            name="CK_facilities_MediaAssets_Kind",
        ),
        CheckConstraint(
            "[Status] IN ('uploaded','processing','ready','failed')",
            name="CK_facilities_MediaAssets_Status",
        ),
        CheckConstraint(
            "[OwnerType] IN ('unlinked','ticket_issue','info_request_request','info_request_answer')",
            name="CK_facilities_MediaAssets_OwnerType",
        ),
        {"schema": "facilities"},
    )

    media_asset_id = Column("MediaAssetId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    owner_type = Column("OwnerType", String(50), nullable=False, server_default="unlinked")  # 'unlinked', 'ticket_issue', 'info_request_request', 'info_request_answer'
    owner_id = Column("OwnerId", UNIQUEIDENTIFIER, nullable=True)  # FK to TicketId or InfoRequestId depending on owner_type, NULL when unlinked
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    kind = Column("Kind", String(32), nullable=False)  # 'image' | 'video' | 'document'
    mime_type = Column("MimeType", String(255), nullable=False)
    file_name = Column("FileName", String(255), nullable=False)
    size_bytes = Column("SizeBytes", Integer, nullable=False)
    checksum_sha256 = Column("ChecksumSha256", String(64), nullable=False)
    original_blob_path = Column("OriginalBlobPath", String(1000), nullable=False)
    status = Column("Status", String(32), nullable=False, server_default="uploaded")
    processing_job_run_id = Column("ProcessingJobRunId", UNIQUEIDENTIFIER, nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )

    venue = relationship("Venue")
    created_by_user = relationship("User", foreign_keys=[created_by_user_id])
    derivatives = relationship("MediaDerivative", back_populates="media_asset", cascade="all, delete-orphan")


class UploadSession(Base):
    """Upload session model for chunked uploads."""

    __tablename__ = "UploadSessions"
    __table_args__ = (
        CheckConstraint(
            "[ContextType] IN ('ticket_issue','info_request_request','info_request_answer')",
            name="CK_facilities_UploadSessions_ContextType",
        ),
        CheckConstraint(
            "[Status] IN ('active','completed','aborted','expired')",
            name="CK_facilities_UploadSessions_Status",
        ),
        CheckConstraint(
            "[MediaKind] IN ('image','video','document')",
            name="CK_facilities_UploadSessions_MediaKind",
        ),
        {"schema": "facilities"},
    )

    upload_session_id = Column("UploadSessionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    context_type = Column("ContextType", String(50), nullable=False)
    ticket_id = Column("TicketId", UNIQUEIDENTIFIER, ForeignKey("facilities.Tickets.TicketId", ondelete="NO ACTION"), nullable=True)
    info_request_id = Column(
        "InfoRequestId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.TicketInfoRequests.InfoRequestId", ondelete="NO ACTION"),
        nullable=True,
    )
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    file_name = Column("FileName", String(255), nullable=False)
    mime_type = Column("MimeType", String(255), nullable=False)
    size_bytes = Column("SizeBytes", Integer, nullable=False)
    media_kind = Column("MediaKind", String(32), nullable=False)  # 'image' | 'video' | 'document'
    checksum_sha256 = Column("ChecksumSha256", String(64), nullable=False)
    part_size_bytes = Column("PartSizeBytes", Integer, nullable=False)
    parts_expected = Column("PartsExpected", Integer, nullable=False)
    status = Column("Status", String(32), nullable=False, server_default="active")
    upload_blob_path = Column("UploadBlobPath", String(1000), nullable=False)
    media_asset_id = Column("MediaAssetId", UNIQUEIDENTIFIER, ForeignKey("facilities.MediaAssets.MediaAssetId", ondelete="NO ACTION"), nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    expires_at = Column("ExpiresAt", DateTime(timezone=True), nullable=False)
    completed_at = Column("CompletedAt", DateTime(timezone=True), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )

    venue = relationship("Venue")
    created_by_user = relationship("User", foreign_keys=[created_by_user_id])
    parts = relationship("UploadPart", back_populates="upload_session", cascade="all, delete-orphan")
    media_asset = relationship("MediaAsset", foreign_keys=[media_asset_id])


class UploadPart(Base):
    """Upload part model for chunked uploads."""

    __tablename__ = "UploadParts"
    __table_args__ = (
        Index("IX_facilities_UploadParts_SessionPart", "UploadSessionId", "PartNo", unique=True),
        {"schema": "facilities"},
    )

    upload_part_id = Column("UploadPartId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    upload_session_id = Column(
        "UploadSessionId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.UploadSessions.UploadSessionId", ondelete="CASCADE"),
        nullable=False,
    )
    part_no = Column("PartNo", Integer, nullable=False)
    blob_path = Column("BlobPath", String(1000), nullable=False)
    block_id = Column("BlockId", String(64), nullable=False)
    size_bytes = Column("SizeBytes", Integer, nullable=False)
    checksum_sha256 = Column("ChecksumSha256", String(64), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    upload_session = relationship("UploadSession", back_populates="parts")


class MediaDerivative(Base):
    """Media derivative model for processed versions (thumbnails, transcoded videos, etc.)."""

    __tablename__ = "MediaDerivatives"
    __table_args__ = ({"schema": "facilities"},)

    media_derivative_id = Column("MediaDerivativeId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    media_asset_id = Column(
        "MediaAssetId",
        UNIQUEIDENTIFIER,
        ForeignKey("facilities.MediaAssets.MediaAssetId", ondelete="CASCADE"),
        nullable=False,
    )
    derivative_type = Column("DerivativeType", String(100), nullable=False)  # e.g., 'thumbnail', 'transcoded_720p', 'probe_json'
    blob_path = Column("BlobPath", String(1000), nullable=False)
    mime_type = Column("MimeType", String(255), nullable=False)
    size_bytes = Column("SizeBytes", Integer, nullable=False)
    meta_json = Column("MetaJson", Text, nullable=True)  # JSON metadata
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    media_asset = relationship("MediaAsset", back_populates="derivatives")
