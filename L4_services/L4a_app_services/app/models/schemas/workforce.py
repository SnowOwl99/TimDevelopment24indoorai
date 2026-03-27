"""
Pydantic schemas for workforce dashboard API responses and request bodies.
"""

from typing import Optional, List
from datetime import date
from pydantic import BaseModel, Field


# Request bodies for POST (avoids long URLs when many venue_ids)
class WorkforceScopeBody(BaseModel):
    """Scope filters for workforce endpoints (POST body)."""
    venue_ids: Optional[List[str]] = Field(None, description="Venue/office IDs (hashes from L3)")
    country_codes: Optional[List[str]] = None
    office_id: Optional[str] = None


class DashboardStatsBody(WorkforceScopeBody):
    """POST body for dashboard/stats."""
    start_date: date = Field(..., description="Start date (YYYY-MM-DD)")
    end_date: date = Field(..., description="End date (YYYY-MM-DD)")


class EmployeesQueryBody(WorkforceScopeBody):
    """POST body for employees list."""
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    active_as_of_date: Optional[date] = Field(None, description="If set, return employees active in service on this date (same as dashboard)")
    active_only: bool = Field(False, description="If true, return only active employees (current personnel)")
    limit: int = Field(10, ge=1, le=500)
    offset: int = Field(0, ge=0)


class SicknessQueryBody(WorkforceScopeBody):
    """POST body for sickness list."""
    start_date: date = Field(..., description="Start date (YYYY-MM-DD)")
    end_date: date = Field(..., description="End date (YYYY-MM-DD)")
    active_only: bool = False


class LeaveQueryBody(WorkforceScopeBody):
    """POST body for leave list."""
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    status: Optional[str] = None


# Dashboard Stats Response
class DashboardStatsResponse(BaseModel):
    """Aggregated dashboard statistics."""
    total_employees: int = Field(..., description="Total number of employees")
    active_employees: int = Field(..., description="Number of active employees")
    new_hires_this_month: int = Field(..., description="New hires in the selected period")
    sick_leave_count: int = Field(..., description="Number of employees on sick leave")
    sick_leave_percentage: float = Field(..., description="Percentage of active employees on sick leave")
    total_departments: int = Field(..., description="Total number of departments")
    total_teams: int = Field(..., description="Total number of teams")
    pending_leave_requests: int = Field(..., description="Number of pending leave requests")
    average_contract_hours: float = Field(..., description="Average contract hours per week")


class DashboardStatsAcceptedResponse(BaseModel):
    """202 Accepted: dashboard stats are being computed via queue."""
    job_run_id: str = Field(..., description="Job run ID to poll for result")
    status: str = Field("computing", description="Status: computing")


# Employee Response
class EmployeeResponse(BaseModel):
    """Employee data for dashboard."""
    id: str = Field(..., description="Employee ID (from source system)")
    first_name: Optional[str] = Field(None, description="First name")
    insertion: Optional[str] = Field(None, description="Middle name/insertion")
    last_name: Optional[str] = Field(None, description="Last name")
    start_date: Optional[str] = Field(None, description="Start date / join date (YYYY-MM-DD)")
    status: str = Field(..., description="Status: 'active' or 'inactive'")
    office_id: Optional[str] = Field(None, description="Office ID (internal)")
    office_name: Optional[str] = Field(None, description="Office display name (venue; de-hashed for frontend)")
    department_id: Optional[str] = Field(None, description="Department ID")
    department_name: Optional[str] = Field(None, description="Department display name")
    function: Optional[str] = Field(None, description="Job function / role")
    personnel_number: Optional[str] = Field(None, description="Personnel / employee number")
    # Compliance (workforce.Employees: Vog yes/no, Bhv, SocialeHygiene, Sleutelhouder)
    vog: Optional[str] = Field(None, description="VOG yes/no")
    vog_date: Optional[str] = Field(None, description="Deprecated: use vog (yes/no)")
    bhv: Optional[str] = Field(None, description="BHV certification (e.g. ja/nee)")
    sociale_hygiene: Optional[str] = Field(None, description="Sociale Hygiene certification")
    sleutelhouder: Optional[str] = Field(None, description="Sleutelhouder status")


class EmployeeListResponse(BaseModel):
    """List of employees."""
    employees: List[EmployeeResponse]
    total: int = Field(..., description="Total count")


class EmployeeNameResolveRequest(BaseModel):
    """Request body for resolving employee source_keys to display names via Nostradamus.

    Used exclusively for client-side Excel export enrichment.
    Names are processed transiently and are not persisted by our platform.
    """
    source_keys: List[str] = Field(
        ...,
        max_length=1000,
        description="Nostradamus employee source keys (IDs) to resolve — max 1 000 per call",
    )


class EmployeeNameEntry(BaseModel):
    first_name: Optional[str] = None
    insertion: Optional[str] = None
    last_name: Optional[str] = None


class EmployeeNameResolveResponse(BaseModel):
    """Map of source_key -> name parts, resolved on-demand from Nostradamus.

    Names are processed transiently for export generation and are not
    persisted by our platform.
    """
    names: dict[str, EmployeeNameEntry] = Field(default_factory=dict)


# Department Response
class DepartmentResponse(BaseModel):
    """Department data with employee count."""
    id: str = Field(..., description="Department ID")
    name: str = Field(..., description="Department name")
    office_id: str = Field(..., description="Office ID (internal; use office_name for display)")
    office_name: Optional[str] = Field(None, description="Office display name (de-hashed for frontend)")
    employee_count: int = Field(..., description="Number of employees in this department")


class DepartmentListResponse(BaseModel):
    """List of departments."""
    departments: List[DepartmentResponse]
    total: int = Field(..., description="Total count")


# Office with name and region (for dashboard grouping)
class WorkforceOfficeWithRegion(BaseModel):
    """Office in scope with display name and region."""
    office_id: str = Field(..., description="Office ID (matches department.office_id)")
    name: str = Field(..., description="Office display name")
    region: Optional[str] = Field(None, description="Region name for grouping")


class WorkforceOfficeListWithRegionResponse(BaseModel):
    """List of offices with name and region."""
    offices: List[WorkforceOfficeWithRegion]
    total: int = Field(..., description="Total count")


# Sickness Response
class SicknessResponse(BaseModel):
    """Sickness record for dashboard."""
    id: str = Field(..., description="Sickness ID (from source system)")
    employee_id: str = Field(..., description="Employee ID (internal; use employee_display_name for display)")
    employee_display_name: Optional[str] = Field(None, description="Employee display label (de-hashed for frontend)")
    start_date: str = Field(..., description="Start date (YYYY-MM-DD)")
    end_date: Optional[str] = Field(None, description="End date (YYYY-MM-DD), None if ongoing")
    days: Optional[int] = Field(None, description="Number of days")
    hours: Optional[float] = Field(None, description="Number of hours")
    type: Optional[str] = Field(None, description="Sickness type code")
    type_name: Optional[str] = Field(None, description="Sickness type name")
    department_id: Optional[str] = Field(None, description="Department ID (for display)")
    office_id: Optional[str] = Field(None, description="Office/venue ID (internal; use office_name for display)")
    office_name: Optional[str] = Field(None, description="Office display name (de-hashed for frontend)")


class SicknessListResponse(BaseModel):
    """List of sickness records."""
    sickness: List[SicknessResponse]
    total: int = Field(..., description="Total count")


# Leave Response
class LeaveResponse(BaseModel):
    """Leave record for dashboard."""
    id: str = Field(..., description="Leave ID (from source system)")
    employee_id: str = Field(..., description="Employee ID (internal; use employee_display_name for display)")
    employee_display_name: Optional[str] = Field(None, description="Employee display label (de-hashed for frontend)")
    start_date: str = Field(..., description="Start date (YYYY-MM-DD)")
    end_date: str = Field(..., description="End date (YYYY-MM-DD)")
    days: Optional[float] = Field(None, description="Number of days")
    hours: Optional[float] = Field(None, description="Number of hours")
    type: Optional[str] = Field(None, description="Leave type code")
    status: str = Field(..., description="Status: 'pending', 'approved', 'rejected'")
    department_id: Optional[str] = Field(None, description="Department ID (for display)")
    office_id: Optional[str] = Field(None, description="Office/venue ID (internal; use office_name for display)")
    office_name: Optional[str] = Field(None, description="Office display name (de-hashed for frontend)")


class LeaveListResponse(BaseModel):
    """List of leave records."""
    leave: List[LeaveResponse]
    total: int = Field(..., description="Total count")


class PlanningRecordResponse(BaseModel):
    """Planning record used for compliance roster coverage calculations."""
    source_key: str
    office_id: str = Field(..., description="Nostradamus office/accountant ID")
    office_name: Optional[str] = Field(None, description="Office display name")
    employee_id: str = Field(..., description="Employee source key (card id)")
    date: str = Field(..., description="Date (YYYY-MM-DD)")
    start_time: Optional[str] = Field(None, description="Shift start time (HH:MM:SS)")
    end_time: Optional[str] = Field(None, description="Shift end time (HH:MM:SS)")
    hours: Optional[float] = Field(None, description="Planned hours")


class PlanningListResponse(BaseModel):
    """List of planning records."""
    planning: List[PlanningRecordResponse]
    total: int = Field(..., description="Total count")


# Descriptives analytics (Staff Insights: out-of-hours, shifts summary)
class OfficeAnalyticsDescriptives(BaseModel):
    """Per-office analytics for descriptives dashboard (hours, out-of-hours %, avg hours/employee)."""
    office_id: str = Field(..., description="Office ID (internal)")
    office_name: str = Field(..., description="Office display name")
    total_worked_hours: float = Field(..., description="Total worked hours in period")
    out_of_hours_count: int = Field(..., description="Number of shifts (records) outside 09:00-18:00")
    out_of_hours_percentage: float = Field(..., description="Percentage of worked hours outside 09:00-18:00")
    active_employees: int = Field(..., description="Distinct employees with hours in period")
    average_hours_per_employee: float = Field(..., description="Total worked hours / active_employees")


class OutOfHoursRecordResponse(BaseModel):
    """Single record for hours worked before 09:00 or after 18:00."""
    office_id: str
    office_name: str
    employee_id: str
    employee_name: str
    personnel_number: Optional[str] = Field(None, description="Employee/personnel number (AccountantNumber)")
    function_name: Optional[str] = Field(None, description="Employee function/job title")
    department_name: Optional[str] = Field(None, description="Department name")
    date: str = Field(..., description="YYYY-MM-DD")
    enter_time: Optional[str] = None
    exit_time: Optional[str] = None
    hours: float = Field(..., description="Total hours for this shift")
    hours_before_opening: float = Field(..., description="Hours worked before 09:00")
    hours_after_closing: float = Field(..., description="Hours worked after 18:00")
    reason: str = Field(..., description="e.g. 'Vroege start (voor 09:00)'")


class ShiftsSummaryResponse(BaseModel):
    """Total shifts and hours in date range (descriptives)."""
    total_shifts: int = Field(..., description="Number of hours records (shifts)")
    total_hours: float = Field(..., description="Sum of worked hours")
    date_range: dict = Field(..., description="start, end (YYYY-MM-DD)")


class OfficeAnalyticsDescriptivesListResponse(BaseModel):
    """List of office analytics for descriptives."""
    offices: List[OfficeAnalyticsDescriptives]
    total: int


class OutOfHoursListResponse(BaseModel):
    """List of out-of-hours records."""
    records: List[OutOfHoursRecordResponse]
    total: int


class EmployeeHoursAnalyticsResponse(BaseModel):
    """Per-employee hours analytics for descriptives anomaly detection."""
    employee_id: str
    employee_name: str
    personnel_number: Optional[str] = None
    office_id: str
    office_name: str
    department_name: Optional[str] = None
    function_name: Optional[str] = None
    total_hours: float = Field(..., description="Total worked hours in date range")
    total_records: int = Field(..., description="Total number of hours records in date range")
    out_of_hours_records: int = Field(..., description="Records before 09:00 or after 18:00")
    out_of_hours_hours: float = Field(..., description="Hours outside opening window (before 09:00 + after 18:00)")


class EmployeeHoursAnalyticsListResponse(BaseModel):
    """List of per-employee hours analytics rows."""
    employees: List[EmployeeHoursAnalyticsResponse]
    total: int

# Personnel stability analytics (Staff Insights: churn, sickness, score — not turnover)
class StabilityOfficeRow(BaseModel):
    """Per-office personnel stability (churn %, sickness %, stability score)."""
    office_id: str
    office_name: str
    accountant_id: Optional[str] = None
    active: int
    inactive: int
    sick: int
    churn_pct: float
    sick_pct: float
    stability_score: float


class StabilityResponse(BaseModel):
    """Personnel stability: churn = left in period / avg employees. period_* = period over which churn is measured."""
    total_active: int
    total_inactive: int  # total who left in period
    new_employees_3m: int
    churn_rate: float
    sickness_rate: float
    offices: List[StabilityOfficeRow]
    period_start: Optional[str] = None
    period_end: Optional[str] = None


# Administration & HR – data quality (Mockup Staff-Insight-V2)
class HRDataIssueResponse(BaseModel):
    """Single HR data quality issue (privacy-safe employee label)."""
    employee_id: str
    employee_name: str
    office_id: str
    office_name: str
    issue_type: str
    severity: str
    field: str
    current_value: Optional[str] = None
    expected_value: Optional[str] = None
    description: str
    function_name: Optional[str] = None


class HRControlSummaryResponse(BaseModel):
    """Per-office HR data completeness."""
    office_id: str
    office_name: str
    accountant_id: Optional[str] = None
    total_employees: int
    completeness_score: float
    critical_issues: int
    warnings: int
    info_issues: int
    missing_department: int
    missing_function: int
    missing_contract_hours: int
    missing_contact: int


# Productivity: per-office revenue from Nostradamus summaries (Staff Insights)
class OfficeTurnoverSummary(BaseModel):
    """Total revenue/turnover per office in date range (from Nostradamus summaries)."""
    office_id: str
    total_turnover: float


class SummariesResponse(BaseModel):
    """Per-office turnover from Nostradamus summaries (for productivity page)."""
    summaries: List[OfficeTurnoverSummary]


class OfficePrognosisSummary(BaseModel):
    """Total prognosis turnover per office in date range (from workforce.Prognosis)."""
    office_id: str
    total_prognosis_turnover: float


class PrognosisSummariesResponse(BaseModel):
    """Per-office prognosis turnover from app DB (for productivity benchmark: actual/prognosis)."""
    summaries: List[OfficePrognosisSummary]
