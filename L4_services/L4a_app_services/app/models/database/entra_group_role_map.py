"""EntraGroupRoleMap model."""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, PrimaryKeyConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class EntraGroupRoleMap(Base):
    """EntraGroupRoleMap model (um.EntraGroupRoleMap)."""

    __tablename__ = "EntraGroupRoleMap"
    __table_args__ = (
        PrimaryKeyConstraint("GroupId", "RoleId"),
        {"schema": "um"},
    )

    group_id = Column("GroupId", UNIQUEIDENTIFIER, ForeignKey("um.EntraGroups.GroupId"), nullable=False)
    role_id = Column("RoleId", Integer, ForeignKey("um.Roles.RoleId"), nullable=False)
    scope_json = Column("ScopeJson", String, nullable=True)  # NVARCHAR(MAX) in SQL
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    # Relationships
    group = relationship("EntraGroup", foreign_keys=[group_id], viewonly=True)
    role = relationship("Role", back_populates="entra_group_role_maps")

