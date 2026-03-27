"""HR domain models for Loket integration (hr.*)."""
from sqlalchemy import Column, String, Boolean, DateTime, Date, Integer, Numeric, ForeignKey, CheckConstraint, Text
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.base import Base


class EmployeeType(Base):
    """Job types like All-Round Medewerker, Teamleider (hr.EmployeeTypes)."""

    __tablename__ = "EmployeeTypes"
    __table_args__ = {"schema": "hr"}

    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    name = Column("Name", String(200), nullable=False, unique=True)
    description = Column("Description", String(500), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    salary_mappings = relationship("SalaryMapping", back_populates="employee_type")
    function_mappings = relationship("EmployeeTypeFunctionMapping", back_populates="employee_type")


class SalaryMapping(Base):
    """Salary by employee type and age bracket (hr.SalaryMappings)."""

    __tablename__ = "SalaryMappings"
    __table_args__ = {"schema": "hr"}

    salary_mapping_id = Column("SalaryMappingId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeTypes.EmployeeTypeId"), nullable=False)
    age_from = Column("AgeFrom", Integer, nullable=False)
    age_to = Column("AgeTo", Integer, nullable=False)
    base_salary = Column("BaseSalary", Numeric(10, 2), nullable=False)
    holiday_money = Column("HolidayMoney", Numeric(10, 2), nullable=False, server_default="0")
    holiday_pay = Column("HolidayPay", Numeric(10, 2), nullable=False, server_default="0")
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    employee_type = relationship("EmployeeType", back_populates="salary_mappings")


class ContractTemplate(Base):
    """Loket document templates by employment type (hr.ContractTemplates)."""

    __tablename__ = "ContractTemplates"
    __table_args__ = (
        CheckConstraint(
            "EmploymentType IN ('new', 'extension', 'change', 'fulltime', 'parttime', 'zero_hours')",
            name="CK_ContractTemplates_EmploymentType",
        ),
        {"schema": "hr"},
    )

    contract_template_id = Column("ContractTemplateId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    name = Column("Name", String(200), nullable=False)
    loket_template_id = Column("LoketTemplateId", String(100), nullable=True)
    employment_type = Column("EmploymentType", String(50), nullable=False)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)


class EmployeeTypeFunctionMapping(Base):
    """Venue-specific Loket function keys (hr.EmployeeTypeFunctionMappings)."""

    __tablename__ = "EmployeeTypeFunctionMappings"
    __table_args__ = {"schema": "hr"}

    mapping_id = Column("MappingId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeTypes.EmployeeTypeId"), nullable=False)
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    loket_function_key = Column("LoketFunctionKey", String(100), nullable=False)
    loket_function_name = Column("LoketFunctionName", String(200), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    employee_type = relationship("EmployeeType", back_populates="function_mappings")
    venue = relationship("Venue")


class EmployeeTypeRequestPermission(Base):
    """Defines min requester/approver levels per employee type and request type (hr.EmployeeTypeRequestPermissions)."""

    __tablename__ = "EmployeeTypeRequestPermissions"
    __table_args__ = (
        CheckConstraint("RequestType IN ('new', 'extension', 'change', 'ending')", name="CK_ETRP_RequestType"),
        CheckConstraint("MinRequesterLevel IN ('VM', 'AVM', 'RM', 'CM', 'MD')", name="CK_ETRP_MinRequesterLevel"),
        CheckConstraint("MinApproverLevel IN ('RM', 'CM', 'MD')", name="CK_ETRP_MinApproverLevel"),
        {"schema": "hr"},
    )

    permission_id = Column("PermissionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeTypes.EmployeeTypeId"), nullable=False)
    request_type = Column("RequestType", String(20), nullable=False)
    min_requester_level = Column("MinRequesterLevel", String(10), nullable=False)
    min_approver_level = Column("MinApproverLevel", String(10), nullable=False)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    employee_type = relationship("EmployeeType")


class EmployeeRequest(Base):
    """Core request table for all employee lifecycle actions (hr.EmployeeRequests)."""

    __tablename__ = "EmployeeRequests"
    __table_args__ = (
        CheckConstraint("RequestType IN ('new', 'extension', 'change', 'ending')", name="CK_EmployeeRequests_RequestType"),
        CheckConstraint(
            "Status IN ('draft', 'pending_approval', 'approved', 'rejected', 'processing', 'completed', 'failed', 'cancelled')",
            name="CK_EmployeeRequests_Status",
        ),
        CheckConstraint(
            "EmploymentType IS NULL OR EmploymentType IN ('fulltime', 'parttime', 'zero_hours')",
            name="CK_EmployeeRequests_EmploymentType",
        ),
        CheckConstraint(
            "TerminationType IS NULL OR TerminationType IN ('resignation', 'dismissal', 'mutual', 'end_of_contract')",
            name="CK_EmployeeRequests_TerminationType",
        ),
        {"schema": "hr"},
    )

    employee_request_id = Column("EmployeeRequestId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, ForeignKey("um.Venues.VenueId"), nullable=False)
    loket_employer_id = Column("LoketEmployerId", UNIQUEIDENTIFIER, nullable=True)
    request_type = Column("RequestType", String(20), nullable=False)
    requester_user_id = Column("RequesterUserId", UNIQUEIDENTIFIER, nullable=False)
    approver_user_id = Column("ApproverUserId", UNIQUEIDENTIFIER, nullable=True)
    status = Column("Status", String(30), nullable=False, server_default="draft")
    rejection_reason = Column("RejectionReason", String(2000), nullable=True)
    employee_first_name = Column("EmployeeFirstName", String(100), nullable=False)
    employee_last_name = Column("EmployeeLastName", String(100), nullable=False)
    employee_email = Column("EmployeeEmail", String(200), nullable=True)
    birth_date = Column("BirthDate", Date, nullable=True)
    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeTypes.EmployeeTypeId"), nullable=True)
    employment_type = Column("EmploymentType", String(20), nullable=True)
    start_date = Column("StartDate", Date, nullable=True)
    end_date = Column("EndDate", Date, nullable=True)
    hours_per_week = Column("HoursPerWeek", Numeric(5, 2), nullable=True)
    change_type = Column("ChangeType", String(50), nullable=True)
    change_old_value = Column("ChangeOldValue", String(500), nullable=True)
    change_new_value = Column("ChangeNewValue", String(500), nullable=True)
    termination_type = Column("TerminationType", String(30), nullable=True)
    loket_concept_employee_id = Column("LoketConceptEmployeeId", String(100), nullable=True)
    loket_employee_id = Column("LoketEmployeeId", String(100), nullable=True)
    loket_status = Column("LoketStatus", String(50), nullable=True)
    approved_at = Column("ApprovedAt", DateTime(timezone=True), nullable=True)
    rejected_at = Column("RejectedAt", DateTime(timezone=True), nullable=True)
    completed_at = Column("CompletedAt", DateTime(timezone=True), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    venue = relationship("Venue")
    employee_type = relationship("EmployeeType")
    onboarding_request = relationship("OnboardingRequest", back_populates="employee_request", uselist=False)
    contract_actions = relationship("ContractAction", back_populates="employee_request")


class OnboardingRequest(Base):
    """Token-based public onboarding forms (hr.OnboardingRequests)."""

    __tablename__ = "OnboardingRequests"
    __table_args__ = (
        CheckConstraint(
            "Status IN ('pending', 'submitted', 'processed', 'failed', 'expired')",
            name="CK_OnboardingRequests_Status",
        ),
        {"schema": "hr"},
    )

    onboarding_request_id = Column("OnboardingRequestId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    employee_request_id = Column("EmployeeRequestId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeRequests.EmployeeRequestId", ondelete="CASCADE"), nullable=False, unique=True)
    token = Column("Token", String(200), nullable=False, unique=True)
    token_expires_at = Column("TokenExpiresAt", DateTime(timezone=True), nullable=False)
    token_used_at = Column("TokenUsedAt", DateTime(timezone=True), nullable=True)
    form_data_json = Column("FormDataJson", Text, nullable=True)
    status = Column("Status", String(20), nullable=False, server_default="pending")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    employee_request = relationship("EmployeeRequest", back_populates="onboarding_request")


class ContractAction(Base):
    """Contract generation, signing, and conversion events (hr.ContractActions)."""

    __tablename__ = "ContractActions"
    __table_args__ = (
        CheckConstraint("ActionType IN ('generate', 'sign', 'convert')", name="CK_ContractActions_ActionType"),
        {"schema": "hr"},
    )

    contract_action_id = Column("ContractActionId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    employee_request_id = Column("EmployeeRequestId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeRequests.EmployeeRequestId", ondelete="CASCADE"), nullable=False)
    action_type = Column("ActionType", String(20), nullable=False)
    loket_document_id = Column("LoketDocumentId", String(100), nullable=True)
    signature_status = Column("SignatureStatus", String(50), nullable=True)
    error_message = Column("ErrorMessage", String(2000), nullable=True)
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    completed_at = Column("CompletedAt", DateTime(timezone=True), nullable=True)

    employee_request = relationship("EmployeeRequest", back_populates="contract_actions")


class ContractTypeMapping(Base):
    """Maps (employee type × venue × contract type × age range) → Loket template."""

    __tablename__ = "ContractTypeMappings"
    __table_args__ = (
        CheckConstraint("ContractType IN ('fulltime','parttime','zero_hours')", name="CK_CTM_ContractType"),
        {"schema": "hr"},
    )

    mapping_id = Column("MappingId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeTypes.EmployeeTypeId"), nullable=False)
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, nullable=False)
    contract_type = Column("ContractType", String(30), nullable=False)
    age_from = Column("AgeFrom", Integer, nullable=False, server_default="14")
    age_to = Column("AgeTo", Integer, nullable=False, server_default="99")
    loket_template_id = Column("LoketTemplateId", String(100), nullable=True)
    template_name = Column("TemplateName", String(500), nullable=True)
    description = Column("Description", String(1000), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    employee_type = relationship("EmployeeType")


class MasterTemplate(Base):
    """DOCX template with custom salary placeholders (hr.MasterTemplates)."""

    __tablename__ = "MasterTemplates"
    __table_args__ = (
        CheckConstraint("ContractType IN ('fulltime','parttime','zero_hours')", name="CK_MT_ContractType"),
        {"schema": "hr"},
    )

    master_template_id = Column("MasterTemplateId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    name = Column("Name", String(500), nullable=False)
    blob_path = Column("BlobPath", String(2000), nullable=False)
    contract_type = Column("ContractType", String(30), nullable=False)
    employee_type_id = Column("EmployeeTypeId", UNIQUEIDENTIFIER, ForeignKey("hr.EmployeeTypes.EmployeeTypeId"), nullable=True)
    category = Column("Category", String(200), nullable=True)
    description = Column("Description", String(1000), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)
    updated_at = Column("UpdatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), onupdate=func.sysutcdatetime(), nullable=False)

    employee_type = relationship("EmployeeType")
    generated_templates = relationship("GeneratedTemplate", back_populates="master_template")


class GeneratedTemplate(Base):
    """Salary-resolved template generated from a master template (hr.GeneratedTemplates)."""

    __tablename__ = "GeneratedTemplates"
    __table_args__ = {"schema": "hr"}

    generated_template_id = Column("GeneratedTemplateId", UNIQUEIDENTIFIER, primary_key=True, server_default=func.newid())
    master_template_id = Column("MasterTemplateId", UNIQUEIDENTIFIER, ForeignKey("hr.MasterTemplates.MasterTemplateId"), nullable=False)
    salary_mapping_id = Column("SalaryMappingId", UNIQUEIDENTIFIER, ForeignKey("hr.SalaryMappings.SalaryMappingId"), nullable=False)
    version_label = Column("VersionLabel", String(50), nullable=False)
    blob_path = Column("BlobPath", String(2000), nullable=False)
    age_from = Column("AgeFrom", Integer, nullable=False)
    age_to = Column("AgeTo", Integer, nullable=False)
    base_salary = Column("BaseSalary", Numeric(10, 2), nullable=False)
    holiday_money = Column("HolidayMoney", Numeric(10, 2), nullable=False, server_default="0")
    holiday_pay = Column("HolidayPay", Numeric(10, 2), nullable=False, server_default="0")
    total_salary_hourly = Column("TotalSalaryHourly", Numeric(10, 2), nullable=False)
    pushed_to_loket_at = Column("PushedToLoketAt", DateTime(timezone=True), nullable=True)
    loket_template_id = Column("LoketTemplateId", String(100), nullable=True)
    is_active = Column("IsActive", Boolean, nullable=False, server_default="1")
    created_at = Column("CreatedAt", DateTime(timezone=True), server_default=func.sysutcdatetime(), nullable=False)

    master_template = relationship("MasterTemplate", back_populates="generated_templates")
    salary_mapping = relationship("SalaryMapping")
