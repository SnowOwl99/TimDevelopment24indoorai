"""UserRole model."""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, PrimaryKeyConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class UserRole(Base):
    """UserRole model (um.UserRoles)."""

    __tablename__ = "UserRoles"
    __table_args__ = (
        PrimaryKeyConstraint("UserId", "RoleId"),
        {"schema": "um"},
    )
    __mapper_args__ = {
        "confirm_deleted_rows": False,
        "eager_defaults": True,
    }

    user_id = Column("UserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    role_id = Column("RoleId", Integer, ForeignKey("um.Roles.RoleId"), nullable=False)
    scope_json = Column("ScopeJson", String, nullable=True)  # NVARCHAR(MAX) in SQL
    assigned_at = Column("AssignedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    assigned_by_user_id = Column("AssignedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    # Relationships MUST be explicitly defined to prevent SQLAlchemy auto-detection ambiguity
    # When SQLAlchemy sees two FKs to the same table, it tries to auto-create relationships
    # and can't decide which FK to use, causing ambiguity errors
    # The user who HAS the role
    user = relationship(
        "User",
        foreign_keys=[user_id],
        back_populates="user_roles",
    )
    # The user who ASSIGNED the role
    assigned_by_user = relationship(
        "User",
        foreign_keys=[assigned_by_user_id],
        back_populates="assigned_roles",
    )
    role = relationship("Role")

