"""EntraGroup model."""
from sqlalchemy import Column, String, DateTime
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.sql import func

from app.db.base import Base


class EntraGroup(Base):
    """EntraGroup model (um.EntraGroups)."""

    __tablename__ = "EntraGroups"
    __table_args__ = {"schema": "um"}

    group_id = Column("GroupId", UNIQUEIDENTIFIER, primary_key=True)
    display_name = Column("DisplayName", String(200), nullable=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

