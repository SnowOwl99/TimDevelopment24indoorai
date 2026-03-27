"""Role model."""
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class Role(Base):
    """Role model (um.Roles)."""

    __tablename__ = "Roles"
    __table_args__ = {"schema": "um"}

    role_id = Column("RoleId", Integer, primary_key=True, autoincrement=True)
    role_key = Column("RoleKey", String(120), unique=True, nullable=False)
    department_id = Column("DepartmentId", Integer, ForeignKey("um.Departments.DepartmentId"), nullable=False)
    display_name = Column("DisplayName", String(150), nullable=False)
    description = Column("Description", String(500), nullable=True)
    is_system = Column("IsSystem", Boolean, nullable=False, default=False)
    is_active = Column("IsActive", Boolean, nullable=False, default=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    # Relationships
    department = relationship("Department", backref="roles")
    permissions = relationship("RolePermission", back_populates="role", cascade="all, delete-orphan")
    # Note: user_roles relationship removed - use explicit joins in queries
    entra_group_role_maps = relationship("EntraGroupRoleMap", back_populates="role", cascade="all, delete-orphan")

