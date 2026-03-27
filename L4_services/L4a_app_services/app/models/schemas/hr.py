"""Pydantic schemas for HR domain API contracts."""
from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


# --- Employee Request schemas ---

class EmployeeRequestCreateRequest(BaseModel):
    """Create a new employee lifecycle request."""
    venue_id: UUID
    request_type: str = Field(..., pattern="^(new|extension|change|ending)$")
    employee_first_name: str = Field(..., max_length=100)
    employee_last_name: str = Field(..., max_length=100)
    employee_email: Optional[str] = Field(None, max_length=200)
    birth_date: Optional[date] = None
    employee_type_id: Optional[UUID] = None
    employment_type: Optional[str] = Field(None, pattern="^(fulltime|parttime|zero_hours)$")
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    hours_per_week: Optional[Decimal] = Field(None, ge=0, le=60)
    change_type: Optional[str] = Field(None, max_length=50)
    change_old_value: Optional[str] = Field(None, max_length=500)
    change_new_value: Optional[str] = Field(None, max_length=500)
    termination_type: Optional[str] = Field(None, pattern="^(resignation|dismissal|mutual|end_of_contract)$")


class EmployeeRequestApproveRequest(BaseModel):
    """Approve an employee request."""
    pass


class EmployeeRequestRejectRequest(BaseModel):
    """Reject an employee request."""
    rejection_reason: str = Field(..., max_length=2000)


class EmployeeRequestResponse(BaseModel):
    """Employee request response."""
    employee_request_id: UUID = Field(serialization_alias="request_id")
    venue_id: UUID
    venue_name: Optional[str] = None
    loket_employer_id: Optional[UUID] = None
    request_type: str
    requester_user_id: UUID
    approver_user_id: Optional[UUID] = None
    status: str
    rejection_reason: Optional[str] = None
    employee_first_name: str
    employee_last_name: str
    employee_email: Optional[str] = None
    birth_date: Optional[date] = None
    employee_type_id: Optional[UUID] = None
    employment_type: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    hours_per_week: Optional[Decimal] = None
    change_type: Optional[str] = None
    change_old_value: Optional[str] = None
    change_new_value: Optional[str] = None
    termination_type: Optional[str] = None
    loket_concept_employee_id: Optional[str] = None
    loket_employee_id: Optional[str] = None
    loket_status: Optional[str] = None
    approved_at: Optional[datetime] = None
    rejected_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class EmployeeRequestListResponse(BaseModel):
    """Paginated list of employee requests."""
    requests: list[EmployeeRequestResponse]
    total: int


# --- Onboarding schemas ---

class OnboardingValidateResponse(BaseModel):
    """Token validation result for public onboarding form."""
    is_valid: bool
    employee_first_name: Optional[str] = None
    employee_last_name: Optional[str] = None
    venue_name: Optional[str] = None
    expires_at: Optional[datetime] = None


class OnboardingSubmitRequest(BaseModel):
    """Request body for onboarding form submission."""
    token: str = Field(..., max_length=200)
    form_data: Optional[dict] = Field(default_factory=dict, description="Form field values")


class OnboardingSubmitResponse(BaseModel):
    """Result of onboarding form submission."""
    success: bool
    message: str


# --- Config schemas ---

class EmployeeTypeResponse(BaseModel):
    """Employee type response."""
    employee_type_id: UUID
    name: str
    description: Optional[str] = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class EmployeeTypeCreateRequest(BaseModel):
    """Create employee type."""
    name: str = Field(..., max_length=200)
    description: Optional[str] = Field(None, max_length=500)


class EmployeeTypeUpdateRequest(BaseModel):
    """Update employee type."""
    name: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None


class SalaryMappingResponse(BaseModel):
    """Salary mapping response."""
    salary_mapping_id: UUID
    employee_type_id: UUID
    age_from: int
    age_to: int
    base_salary: Decimal
    holiday_money: Decimal
    holiday_pay: Decimal
    is_active: bool

    class Config:
        from_attributes = True


class SalaryMappingCreateRequest(BaseModel):
    """Create or update salary mapping."""
    employee_type_id: UUID
    age_from: int = Field(..., ge=14, le=99)
    age_to: int = Field(..., ge=14, le=99)
    base_salary: Decimal = Field(..., ge=0)
    holiday_money: Decimal = Field(default=Decimal("0"), ge=0)
    holiday_pay: Decimal = Field(default=Decimal("0"), ge=0)


class ContractTemplateResponse(BaseModel):
    """Contract template response."""
    contract_template_id: UUID
    name: str
    loket_template_id: Optional[str] = None
    employment_type: str
    is_active: bool

    class Config:
        from_attributes = True


class ContractTemplateCreateRequest(BaseModel):
    """Create or update contract template."""
    name: str = Field(..., max_length=200)
    loket_template_id: Optional[str] = Field(None, max_length=100)
    employment_type: str = Field(..., pattern="^(new|extension|change|fulltime|parttime|zero_hours)$")


# --- Contract lifecycle schemas ---

class ContractActionResponse(BaseModel):
    """Contract action response."""
    contract_action_id: UUID
    employee_request_id: UUID
    action_type: str
    loket_document_id: Optional[str] = None
    signature_status: Optional[str] = None
    error_message: Optional[str] = None
    created_at: datetime
    completed_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class SignatureStatusResponse(BaseModel):
    """Signature status poll result."""
    signature_status: Optional[str] = None
    loket_status: Optional[str] = None
    signers: list = Field(default_factory=list)
    raw: Optional[dict] = None
    message: Optional[str] = None


# --- Function Mapping schemas ---


class FunctionMappingResponse(BaseModel):
    """Employee type function mapping response."""
    mapping_id: UUID
    employee_type_id: UUID
    venue_id: UUID
    loket_function_key: str
    loket_function_name: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class FunctionMappingCreateRequest(BaseModel):
    """Create or update function mapping."""
    employee_type_id: UUID
    venue_id: UUID
    loket_function_key: str = Field(..., max_length=100)
    loket_function_name: Optional[str] = Field(None, max_length=200)


# --- Employee Type Request Permissions schemas ---


class RequestPermissionResponse(BaseModel):
    """Employee type request permission response."""
    permission_id: UUID
    employee_type_id: UUID
    request_type: str
    min_requester_level: str
    min_approver_level: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class RequestPermissionCreateRequest(BaseModel):
    """Create or update employee type request permission."""
    employee_type_id: UUID
    request_type: str = Field(..., pattern="^(new|extension|change|ending)$")
    min_requester_level: str = Field(..., pattern="^(VM|AVM|RM|CM|MD)$")
    min_approver_level: str = Field(..., pattern="^(RM|CM|MD)$")


# --- Contract Type Mapping schemas ---


class ContractTypeMappingResponse(BaseModel):
    mapping_id: UUID
    employee_type_id: UUID
    venue_id: UUID
    contract_type: str
    age_from: int
    age_to: int
    loket_template_id: Optional[str] = None
    template_name: Optional[str] = None
    description: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True


class ContractTypeMappingCreateRequest(BaseModel):
    employee_type_id: UUID
    venue_id: UUID
    contract_type: str = Field(..., pattern="^(fulltime|parttime|zero_hours)$")
    age_from: int = Field(14, ge=14, le=99)
    age_to: int = Field(99, ge=14, le=99)
    loket_template_id: Optional[str] = Field(None, max_length=100)
    template_name: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = Field(None, max_length=1000)


# --- Master Template schemas ---


class MasterTemplateResponse(BaseModel):
    master_template_id: UUID
    name: str
    blob_path: str
    contract_type: str
    employee_type_id: Optional[UUID] = None
    category: Optional[str] = None
    description: Optional[str] = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class MasterTemplateCreateRequest(BaseModel):
    name: str = Field(..., max_length=500)
    contract_type: str = Field(..., pattern="^(fulltime|parttime|zero_hours)$")
    employee_type_id: Optional[UUID] = None
    category: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = Field(None, max_length=1000)


# --- Generated Template schemas ---


class GeneratedTemplateResponse(BaseModel):
    generated_template_id: UUID
    master_template_id: UUID
    salary_mapping_id: UUID
    version_label: str
    blob_path: str
    age_from: int
    age_to: int
    base_salary: float
    holiday_money: float
    holiday_pay: float
    total_salary_hourly: float
    pushed_to_loket_at: Optional[datetime] = None
    loket_template_id: Optional[str] = None
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True
