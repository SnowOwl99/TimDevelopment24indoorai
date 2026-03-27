"""RolePermission model."""
from sqlalchemy import Column, Integer, DateTime, ForeignKey, PrimaryKeyConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class RolePermission(Base):
    """RolePermission model (um.RolePermissions)."""

    __tablename__ = "RolePermissions"
    __table_args__ = (
        PrimaryKeyConstraint("RoleId", "PermissionId"),
        {"schema": "um"},
    )

    role_id = Column("RoleId", Integer, ForeignKey("um.Roles.RoleId"), nullable=False)
    permission_id = Column("PermissionId", Integer, ForeignKey("um.Permissions.PermissionId"), nullable=False)
    granted_at = Column("GrantedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    granted_by_user_id = Column("GrantedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    # Relationships
    role = relationship("Role", back_populates="permissions")
    permission = relationship("Permission")

