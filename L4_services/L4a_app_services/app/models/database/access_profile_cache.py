"""AccessProfileCache model."""
from sqlalchemy import Column, String, DateTime, ForeignKey
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.sql import func

from app.db.base import Base


class AccessProfileCache(Base):
    """AccessProfileCache model (um.AccessProfileCache)."""

    __tablename__ = "AccessProfileCache"
    __table_args__ = {"schema": "um"}

    user_id = Column("UserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), primary_key=True)
    computed_at = Column("ComputedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    expires_at = Column("ExpiresAt", DateTime(timezone=True), nullable=False)
    roles_json = Column("RolesJson", String, nullable=True)  # NVARCHAR(MAX) in SQL
    permissions_json = Column("PermissionsJson", String, nullable=True)  # NVARCHAR(MAX) in SQL
    scopes_json = Column("ScopesJson", String, nullable=True)  # NVARCHAR(MAX) in SQL

