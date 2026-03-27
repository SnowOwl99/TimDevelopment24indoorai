"""Brand pack management models (brands.*)."""
from sqlalchemy import Column, String, Boolean, DateTime, Integer, ForeignKey, CheckConstraint, Text, BigInteger
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class Brand(Base):
    """Brand identity — lightweight record with name and slug (brands.Brands)."""

    __tablename__ = "Brands"
    __table_args__ = {"schema": "brands"}

    brand_id = Column("BrandId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    name = Column("Name", String(100), nullable=False)
    slug = Column("Slug", String(50), nullable=False, unique=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    packs = relationship("BrandPack", back_populates="brand", cascade="all, delete-orphan")
    assets = relationship("BrandAsset", back_populates="brand", cascade="all, delete-orphan")


class BrandPack(Base):
    """Versioned design tokens, component presets, and config (brands.BrandPacks)."""

    __tablename__ = "BrandPacks"
    __table_args__ = (
        CheckConstraint("Status IN ('draft', 'published', 'archived')", name="CK_BrandPacks_Status"),
        {"schema": "brands"},
    )

    brand_pack_id = Column("BrandPackId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    brand_id = Column("BrandId", UNIQUEIDENTIFIER, ForeignKey("brands.Brands.BrandId"), nullable=False)
    version = Column("Version", Integer, nullable=False, server_default="1")
    status = Column("Status", String(20), nullable=False, server_default="draft")
    tokens_json = Column("TokensJson", Text, nullable=False)
    component_presets_json = Column("ComponentPresetsJson", Text, nullable=True)
    config_json = Column("ConfigJson", Text, nullable=True)
    published_at = Column("PublishedAt", DateTime(timezone=True), nullable=True)
    published_by = Column("PublishedBy", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    created_by = Column("CreatedBy", String(200), nullable=True)

    brand = relationship("Brand", back_populates="packs")


class BrandAsset(Base):
    """File-based brand asset with enhanced metadata (brands.BrandAssets)."""

    __tablename__ = "BrandAssets"
    __table_args__ = (
        CheckConstraint(
            "AssetType IN ('logo', 'icon', 'banner', 'image', 'font', 'poster', 'video', "
            "'graphic_element', 'image_bank', 'colour_palette', 'social_media', 'event')",
            name="CK_BrandAssets_AssetType",
        ),
        CheckConstraint(
            "ApprovalStatus IN ('draft', 'approved', 'archived')",
            name="CK_BrandAssets_ApprovalStatus",
        ),
        {"schema": "brands"},
    )

    asset_id = Column("AssetId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    brand_id = Column("BrandId", UNIQUEIDENTIFIER, ForeignKey("brands.Brands.BrandId"), nullable=False)
    asset_type = Column("AssetType", String(20), nullable=False)
    category = Column("Category", String(50), nullable=True)
    name = Column("Name", String(200), nullable=False)
    description = Column("Description", String(500), nullable=True)
    blob_path = Column("BlobPath", String(500), nullable=False)
    content_type = Column("ContentType", String(100), nullable=False)
    size_bytes = Column("SizeBytes", BigInteger, nullable=True)
    width = Column("Width", Integer, nullable=True)
    height = Column("Height", Integer, nullable=True)
    alt_text = Column("AltText", String(500), nullable=True)
    variant = Column("Variant", String(50), nullable=True)
    locale = Column("Locale", String(5), nullable=True)
    approval_status = Column("ApprovalStatus", String(20), nullable=False, server_default="approved")
    ops_tags = Column("OpsTags", Text, nullable=True)
    social_tags = Column("SocialTags", Text, nullable=True)
    created_by = Column("CreatedBy", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    brand = relationship("Brand", back_populates="assets")
