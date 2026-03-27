"""Permission model."""
from sqlalchemy import Column, Integer, String, Boolean, DateTime
from sqlalchemy.sql import func

from app.db.base import Base


class Permission(Base):
    """Permission model (um.Permissions)."""

    __tablename__ = "Permissions"
    __table_args__ = {"schema": "um"}

    permission_id = Column("PermissionId", Integer, primary_key=True, autoincrement=True)
    permission_key = Column("PermissionKey", String(150), unique=True, nullable=False)
    resource = Column("Resource", String(100), nullable=False)
    action = Column("Action", String(50), nullable=False)
    description = Column("Description", String(500), nullable=True)
    is_system = Column("IsSystem", Boolean, nullable=False, default=False)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

