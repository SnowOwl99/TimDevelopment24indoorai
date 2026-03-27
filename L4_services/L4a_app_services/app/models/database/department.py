"""Department model."""
from sqlalchemy import Column, Integer, String, Boolean, DateTime
from sqlalchemy.sql import func

from app.db.base import Base


class Department(Base):
    """Department model (um.Departments)."""

    __tablename__ = "Departments"
    __table_args__ = {"schema": "um"}

    department_id = Column("DepartmentId", Integer, primary_key=True, autoincrement=True)
    department_key = Column("DepartmentKey", String(80), unique=True, nullable=False)
    display_name = Column("DisplayName", String(120), nullable=False)
    description = Column("Description", String(500), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, default=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

