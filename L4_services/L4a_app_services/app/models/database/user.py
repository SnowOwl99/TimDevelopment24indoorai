"""User model."""
from sqlalchemy import Column, String, Boolean, DateTime, Integer, ForeignKey
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class User(Base):
    """User model (um.Users)."""

    __tablename__ = "Users"
    __table_args__ = {"schema": "um"}

    user_id = Column("UserId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    entra_object_id = Column("EntraObjectId", UNIQUEIDENTIFIER, unique=True, nullable=False)
    email = Column("Email", String(320), unique=True, nullable=False)
    display_name = Column("DisplayName", String(200), nullable=True)
    department = Column("Department", String(200), nullable=True)  # Entra department (free text)
    department_id = Column(
        "DepartmentId",
        Integer,
        ForeignKey("um.Departments.DepartmentId"),
        nullable=True,
    )  # Tag: link to um.Departments (ADR-0009)
    job_title = Column("JobTitle", String(200), nullable=True)  # Entra job title
    is_active = Column("IsActive", Boolean, nullable=False, default=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)
    last_login_at = Column("LastLoginAt", DateTime(timezone=True), nullable=True)

    # Relationships MUST be explicitly defined to prevent SQLAlchemy auto-detection ambiguity
    assigned_department = relationship("Department", backref="users", foreign_keys=[department_id])
    # Roles assigned to THIS user
    user_roles = relationship(
        "UserRole",
        foreign_keys="UserRole.user_id",
        back_populates="user",
    )
    # Roles THIS user assigned to others
    assigned_roles = relationship(
        "UserRole",
        foreign_keys="UserRole.assigned_by_user_id",
        back_populates="assigned_by_user",
    )

