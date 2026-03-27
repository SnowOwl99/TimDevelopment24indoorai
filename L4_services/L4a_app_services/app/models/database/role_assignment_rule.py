"""Role assignment rule model."""
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class RoleAssignmentRule(Base):
    """Role assignment rule model (um.RoleAssignmentRules).

    Defines automatic role assignment rules based on user attributes.
    Rules are evaluated when a user is first created (first login).
    """

    __tablename__ = "RoleAssignmentRules"
    __table_args__ = {"schema": "um"}

    rule_id = Column("RuleId", Integer, primary_key=True, autoincrement=True)
    role_id = Column("RoleId", Integer, ForeignKey("um.Roles.RoleId"), nullable=False)
    department = Column("Department", String(200), nullable=True)  # Match user's department (exact match)
    job_title = Column("JobTitle", String(200), nullable=True)  # Match user's job_title (exact match)
    priority = Column("Priority", Integer, nullable=False, default=100)  # Lower = higher priority
    is_active = Column("IsActive", Boolean, nullable=False, default=True)
    description = Column("Description", String(500), nullable=True)  # Human-readable description of rule
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    # Relationships
    role = relationship("Role", foreign_keys=[role_id])

