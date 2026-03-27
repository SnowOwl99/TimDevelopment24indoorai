"""Facilities matrix model (facilities.MatrixRules)."""
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
)
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class MatrixRule(Base):
    """Matrix rule row: Category -> SubCategory -> Requirement -> Answer -> Outcome."""

    __tablename__ = "MatrixRules"
    __table_args__ = (
        CheckConstraint(
            "ImpactLevel IN ('laag','midden','hoog','critical')",
            name="CK_facilities_MatrixRules_Impact",
        ),
        CheckConstraint(
            "ResolverType IN ('intern_td','extern_expert')",
            name="CK_facilities_MatrixRules_Resolver",
        ),
        CheckConstraint(
            "((MaterialsInStock = 1 AND MaterialLeadTime IS NULL) OR (MaterialsInStock = 0))",
            name="CK_facilities_MatrixRules_LeadTime",
        ),
        CheckConstraint(
            "(ValidTo IS NULL OR ValidTo > ValidFrom)",
            name="CK_facilities_MatrixRules_ValidRange",
        ),
        {"schema": "facilities"},
    )

    matrix_rule_id = Column(
        "MatrixRuleId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid()
    )

    category_key = Column("CategoryKey", String(100), nullable=False)
    category_label = Column("CategoryLabel", String(200), nullable=False)
    sub_category_key = Column("SubCategoryKey", String(100), nullable=False)
    sub_category_label = Column("SubCategoryLabel", String(200), nullable=False)
    requirement_key = Column("RequirementKey", String(100), nullable=False)
    requirement_question = Column("RequirementQuestion", String(500), nullable=False)
    answer_key = Column("AnswerKey", String(100), nullable=False)
    answer_label = Column("AnswerLabel", String(300), nullable=False)

    pop_up_tip = Column("PopUpTip", String(1000), nullable=True)
    impact_level = Column("ImpactLevel", String(32), nullable=False)
    resolver_type = Column("ResolverType", String(32), nullable=False)
    supplier = Column("Supplier", String(200), nullable=True)
    materials_in_stock = Column("MaterialsInStock", Boolean, nullable=False, server_default="0")
    material_lead_time = Column("MaterialLeadTime", String(100), nullable=True)

    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    sort_order = Column("SortOrder", Integer, nullable=False, server_default="0")
    version_no = Column("VersionNo", Integer, nullable=False, server_default="1")
    valid_from = Column("ValidFrom", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    valid_to = Column("ValidTo", DateTime(timezone=True), nullable=True)

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    updated_by_user_id = Column("UpdatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    created_by_user = relationship("User", foreign_keys=[created_by_user_id])
    updated_by_user = relationship("User", foreign_keys=[updated_by_user_id])


class VenueResponderAssignment(Base):
    """Venue -> responder assignment used for ticket auto-assignment."""

    __tablename__ = "VenueResponderAssignments"
    __table_args__ = (
        CheckConstraint(
            "ResolverQueue IN ('internal_td_queue','external_expert_queue')",
            name="CK_facilities_VenueResponderAssignments_ResolverQueue",
        ),
        {"schema": "facilities"},
    )

    assignment_id = Column("AssignmentId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    responder_user_id = Column("ResponderUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=False)
    resolver_queue = Column("ResolverQueue", String(64), nullable=False)  # internal_td_queue | external_expert_queue
    priority = Column("Priority", Integer, nullable=False, server_default="100")
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")

    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column(
        "UpdatedAt",
        DateTime(timezone=True),
        server_default=func.sysutcdatetime(),
        onupdate=func.sysutcdatetime(),
        nullable=False,
    )
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
    updated_by_user_id = Column("UpdatedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)

    venue = relationship("Venue")
    responder_user = relationship("User", foreign_keys=[responder_user_id])
    created_by_user = relationship("User", foreign_keys=[created_by_user_id])
    updated_by_user = relationship("User", foreign_keys=[updated_by_user_id])
