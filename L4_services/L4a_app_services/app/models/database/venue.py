"""Venue management models."""
from sqlalchemy import Column, String, Boolean, DateTime, Float, ForeignKey, Integer, CheckConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class Venue(Base):
    """Venue model (um.Venues)."""

    __tablename__ = "Venues"
    __table_args__ = {"schema": "um"}

    venue_id = Column("VenueId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    name = Column("Name", String(200), nullable=False, unique=True)
    code = Column("Code", String(50), nullable=True)
    country_code = Column("CountryCode", String(2), nullable=True)
    region = Column("Region", String(100), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    is_franchise = Column("IsFranchise", Boolean, nullable=False, server_default="0")
    brand_id = Column("BrandId", UNIQUEIDENTIFIER, ForeignKey("brands.Brands.BrandId", ondelete="SET NULL"), nullable=True)
    description = Column("Description", String(500), nullable=True)
    latitude = Column("Latitude", Float, nullable=True)
    longitude = Column("Longitude", Float, nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    # Relationships
    mappings = relationship("VenueMapping", back_populates="venue", cascade="all, delete-orphan")
    managers = relationship("VenueManager", back_populates="venue", cascade="all, delete-orphan")
    brand = relationship("Brand", foreign_keys=[brand_id])


class VenueMapping(Base):
    """Venue mapping model (um.VenueMappings)."""

    __tablename__ = "VenueMappings"
    __table_args__ = {"schema": "um"}

    mapping_id = Column("MappingId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId", ondelete="CASCADE"), nullable=False)
    source_system = Column("SourceSystem", String(50), nullable=False)
    source_venue_id = Column("SourceVenueId", String(200), nullable=False)
    source_venue_name = Column("SourceVenueName", String(200), nullable=True)
    is_primary = Column("IsPrimary", Boolean, nullable=False, server_default="0")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    # Relationships
    venue = relationship("Venue", back_populates="mappings")

    # Unique constraint on (SourceSystem, SourceVenueId) is handled at database level


class VenueManager(Base):
    """Venue manager model (um.VenueManagers)."""

    __tablename__ = "VenueManagers"
    __table_args__ = (
        CheckConstraint("ManagerType IN ('VM', 'RM', 'CM', 'MD', 'ADM')", name="CK_VenueManagers_ManagerTypeValid"),
        {"schema": "um"}
    )

    venue_manager_id = Column("VenueManagerId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId", ondelete="CASCADE"), nullable=False)
    user_id = Column("UserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId", ondelete="CASCADE"), nullable=False)
    manager_type = Column("ManagerType", String(20), nullable=False)  # 'VM', 'RM', 'CM', 'MD', 'ADM'
    assigned_at = Column("AssignedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    assigned_by_user_id = Column("AssignedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    # Relationships
    venue = relationship("Venue", back_populates="managers")
    user = relationship("User", foreign_keys=[user_id])
    assigned_by_user = relationship("User", foreign_keys=[assigned_by_user_id])

    # Unique constraint on (UserId, VenueId, ManagerType) is handled at database level

