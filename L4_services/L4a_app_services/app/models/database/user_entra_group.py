"""UserEntraGroup model."""
from sqlalchemy import Column, DateTime, ForeignKey, PrimaryKeyConstraint
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.sql import func

from app.db.base import Base


class UserEntraGroup(Base):
    """UserEntraGroup model (um.UserEntraGroups)."""

    __tablename__ = "UserEntraGroups"
    __table_args__ = (
        PrimaryKeyConstraint("UserId", "GroupId"),
        {"schema": "um"},
    )

    user_id = Column("UserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    group_id = Column("GroupId", UNIQUEIDENTIFIER, ForeignKey("um.EntraGroups.GroupId"), nullable=False)
    synced_at = Column("SyncedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

