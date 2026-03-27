"""
App DB (L5a) workforce read-only endpoints.

Data access layer: query workforce.* tables populated by L5d jobs (which pull from Nostradamus via L4b).
No business logic here; only parameterized queries and simple aggregates.

SQL Server pyodbc does not accept a single tuple for IN (...); we use expanded bind params.
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/appdb/workforce", tags=["appdb-workforce"])


class DashboardStatsResponse(BaseModel):
    """Raw dashboard stats from workforce.* (L4a adds percentage and response shape)."""
    total_employees: int
    active_employees: int
    new_hires_this_month: int
    sick_leave_count: int
    sick_leave_percentage: float
    total_departments: int
    total_teams: int
    pending_leave_requests: int
    average_contract_hours: float


class PlanningDeploymentOffice(BaseModel):
    """Per-office planning vs worked hours for Planning & Deployment analytics."""
    office_id: str
    office_name: str
    accountant_id: Optional[str] = None
    total_planned_hours: float
    stagiaire_hours: float = 0.0
    sick_hours: float = 0.0
    leave_hours: float = 0.0
    standby_hours: float = 0.0
    adjusted_planned_hours: float
    total_worked_hours: float
    planned_personnel_costs: float = 0.0  # SUM(planned_hours * salary_rate)
    planning_efficiency: Optional[float] = None  # (worked/planned)*100 when planned > 0
    variance_hours: float  # worked - planned


class PlanningRecordRow(BaseModel):
    """Single planning record from workforce.Planning with office/accountant context."""
    source_key: str
    office_id: str  # internal OfficeId
    office_accountant_id: Optional[str] = None  # Nostradamus office/accountant id
    office_name: str
    employee_id: str  # internal EmployeeId
    employee_source_key: Optional[str] = None  # Nostradamus card/source key
    date: str
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    hours: Optional[float] = None


class SummaryTurnoverRow(BaseModel):
    """Per-office total revenue from workforce.Summaries (populated by L5d summaries job)."""
    office_id: str
    total_turnover: float


class PrognosisTurnoverRow(BaseModel):
    """Per-office total prognosis turnover from workforce.Prognosis (populated by L5d prognosis job)."""
    office_id: str
    total_prognosis_turnover: float


class StabilityOfficeRow(BaseModel):
    """Per-office personnel stability (churn, sickness, score)."""
    office_id: str
    office_name: str
    accountant_id: Optional[str] = None
    active: int  # active at end_date
    inactive: int  # number who left in period [start_date, end_date] (for churn formula)
    sick: int
    churn_pct: float  # (inactive / avg_employees) * 100 for this office
    sick_pct: float
    stability_score: float


class StabilityResponse(BaseModel):
    """Personnel stability analytics: global stats + per-office rows. Churn = left in period / avg employees."""
    total_active: int  # active at end_date
    total_inactive: int  # total number who left in period (for churn rate)
    new_employees_3m: int
    churn_rate: float  # (total_inactive / avg_employees_global) * 100
    sickness_rate: float
    offices: List[StabilityOfficeRow]
    period_start: Optional[str] = None  # YYYY-MM-DD, period over which churn is measured
    period_end: Optional[str] = None


# Administration & HR – data quality issues and completeness (Mockup Staff-Insight-V2)
HR_ISSUE_TYPE = (
    "missing_department",
    "missing_function",
    "missing_contract_hours",
    "missing_dob",
    "missing_address",
    "excessive_hours",
)
HR_SEVERITY = ("critical", "warning", "info")


class HRDataIssueRow(BaseModel):
    """Single HR data quality issue (privacy-safe: employee identified by AccountantNumber)."""
    employee_id: str  # SourceKey or EmployeeId string
    employee_name: str  # Display e.g. "Employee #12345" (AccountantNumber)
    office_id: str
    office_name: str
    issue_type: str  # missing_department | missing_function | missing_contract_hours | ...
    severity: str  # critical | warning | info
    field: str
    current_value: Optional[str] = None
    expected_value: Optional[str] = None
    description: str
    function_name: Optional[str] = None  # Job/function title when assigned (for open-issues table)


class HRControlSummaryRow(BaseModel):
    """Per-office HR data completeness (Mockup getHRControlSummary)."""
    office_id: str
    office_name: str
    accountant_id: Optional[str] = None
    total_employees: int
    completeness_score: float  # 0-100
    critical_issues: int
    warnings: int
    info_issues: int
    missing_department: int
    missing_function: int
    missing_contract_hours: int
    missing_contact: int  # 0 in app DB (no email/phone stored)


def _in_clause_sql_and_params(prefix: str, values: List[Any]) -> tuple[str, Dict[str, Any]]:
    """Build IN clause and params for SQL Server (pyodbc rejects single tuple param). Returns (sql_fragment, params)."""
    if not values:
        return "", {}
    placeholders = ", ".join(f":{prefix}_{i}" for i in range(len(values)))
    params = {f"{prefix}_{i}": values[i] for i in range(len(values))}
    return f"IN ({placeholders})", params


def _get_office_ids_from_accountant_ids(session, accountant_ids: List[str]) -> Optional[List[Any]]:
    """Resolve Nostradamus AccountantIds to internal OfficeIds. Returns None if no filter (all offices)."""
    if not accountant_ids:
        return None
    ids = [str(x).strip() for x in accountant_ids if x is not None and str(x).strip()]
    if not ids:
        return None
    in_sql, in_params = _in_clause_sql_and_params("aid", ids)
    r = session.execute(
        text(f"SELECT OfficeId FROM workforce.Offices WHERE AccountantId {in_sql}"),
        in_params,
    )
    office_ids = [row[0] for row in r.fetchall()]
    return office_ids if office_ids else []


@router.get("/dashboard/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> DashboardStatsResponse:
    """
    Read dashboard aggregates from workforce.* (app DB).
    L5d jobs populate this DB from Nostradamus; this endpoint does not call Nostradamus.
    """
    if not settings.app_database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="APP_DATABASE_URL not configured",
        )

    # Parse scope: resolve accountant_ids -> office_ids (list of UUIDs), or None for all offices
    office_ids_list: Optional[List[Any]] = None
    if accountant_ids:
        id_list = [x.strip() for x in accountant_ids.split(",") if x.strip()]
        try:
            with get_app_db_session() as db:
                resolved = _get_office_ids_from_accountant_ids(db, id_list)
                if resolved is not None and len(resolved) == 0:
                    return DashboardStatsResponse(
                        total_employees=0,
                        active_employees=0,
                        new_hires_this_month=0,
                        sick_leave_count=0,
                        sick_leave_percentage=0.0,
                        total_departments=0,
                        total_teams=0,
                        pending_leave_requests=0,
                        average_contract_hours=0.0,
                    )
                if resolved is not None:
                    office_ids_list = resolved
        except Exception as e:
            logger.warning("Resolve accountant_ids to office_ids failed: %s", e)
            return DashboardStatsResponse(
                total_employees=0,
                active_employees=0,
                new_hires_this_month=0,
                sick_leave_count=0,
                sick_leave_percentage=0.0,
                total_departments=0,
                total_teams=0,
                pending_leave_requests=0,
                average_contract_hours=0.0,
            )

    # Build IN clause for office scope (SQL Server pyodbc needs expanded params, not a single tuple)
    office_filter = ""
    office_in_params: Dict[str, Any] = {}
    if office_ids_list:
        office_in_sql, office_in_params = _in_clause_sql_and_params("office_id", office_ids_list)
        office_filter = f" AND e.OfficeId {office_in_sql}"

    try:
        with get_app_db_session() as db:
            params_base: Dict[str, Any] = {
                "period_start": start_date,
                "period_end": end_date,
                **office_in_params,
            }

            # Total/active employees at period end
            total_sql = text(
                "SELECT COUNT(*) FROM workforce.Employees e "
                "WHERE e.StartDate <= :period_end AND (e.EndDate IS NULL OR e.EndDate > :period_end)" + office_filter
            )
            total_employees = db.execute(total_sql, params_base).scalar() or 0
            active_employees = total_employees

            # New hires in period
            new_hires_sql = text(
                "SELECT COUNT(*) FROM workforce.Employees e "
                "WHERE e.StartDate >= :period_start AND e.StartDate <= :period_end" + office_filter
            )
            new_hires = db.execute(new_hires_sql, params_base).scalar() or 0

            # Leave overlapping period
            if office_ids_list:
                leave_sql = text(
                    "SELECT COUNT(*) FROM workforce.Leave l "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = l.EmployeeId "
                    "WHERE e.OfficeId " + office_in_sql + " AND l.StartDate <= :period_end "
                    "AND (l.EndDate IS NULL OR l.EndDate >= :period_start)"
                )
            else:
                leave_sql = text("""
                    SELECT COUNT(*) FROM workforce.Leave l
                    WHERE l.StartDate <= :period_end
                      AND (l.EndDate IS NULL OR l.EndDate >= :period_start)
                """)
            leave_in_period = db.execute(leave_sql, params_base).scalar() or 0

            # Sick in period (distinct employees)
            if office_ids_list:
                sick_sql = text(
                    "SELECT COUNT(DISTINCT s.EmployeeId) FROM workforce.Sickness s "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = s.EmployeeId "
                    "WHERE e.OfficeId " + office_in_sql + " AND s.StartDate <= :period_end "
                    "AND (s.EndDate IS NULL OR s.EndDate >= :period_start)"
                )
            else:
                sick_sql = text("""
                    SELECT COUNT(DISTINCT s.EmployeeId) FROM workforce.Sickness s
                    WHERE s.StartDate <= :period_end
                      AND (s.EndDate IS NULL OR s.EndDate >= :period_start)
                """)
            sick_leave_count = db.execute(sick_sql, params_base).scalar() or 0
            sick_leave_percentage = (
                (sick_leave_count / active_employees * 100) if active_employees > 0 else 0.0
            )

            # Departments / teams count
            if office_ids_list:
                oid_sql, oid_params = _in_clause_sql_and_params("oid", office_ids_list)
                dept_sql = text(f"SELECT COUNT(DISTINCT DepartmentId) FROM workforce.Departments WHERE OfficeId {oid_sql}")
                team_sql = text(f"SELECT COUNT(DISTINCT TeamId) FROM workforce.Teams WHERE OfficeId {oid_sql}")
                total_departments = db.execute(dept_sql, oid_params).scalar() or 0
                total_teams = db.execute(team_sql, oid_params).scalar() or 0
            else:
                total_departments = db.execute(text("SELECT COUNT(DISTINCT DepartmentId) FROM workforce.Departments")).scalar() or 0
                total_teams = db.execute(text("SELECT COUNT(DISTINCT TeamId) FROM workforce.Teams")).scalar() or 0

            # Average contract hours (active at period end): from Contracts.HoursPerWeek when available, else Employees.ContractHours
            avg_sql = text(
                "SELECT AVG(CAST(COALESCE(contract_hrs.ContractHoursPerWeek, e.ContractHours) AS FLOAT)) "
                "FROM workforce.Employees e "
                "LEFT JOIN ( "
                "  SELECT c.EmployeeId, SUM(CAST(c.HoursPerWeek AS FLOAT)) AS ContractHoursPerWeek "
                "  FROM workforce.Contracts c "
                "  WHERE c.StartDate <= :period_end AND (c.EndDate IS NULL OR c.EndDate > :period_end) "
                "  GROUP BY c.EmployeeId "
                ") contract_hrs ON contract_hrs.EmployeeId = e.EmployeeId "
                "WHERE e.StartDate <= :period_end AND (e.EndDate IS NULL OR e.EndDate > :period_end) "
                "AND COALESCE(contract_hrs.ContractHoursPerWeek, e.ContractHours) IS NOT NULL "
                "AND CAST(COALESCE(contract_hrs.ContractHoursPerWeek, e.ContractHours) AS FLOAT) > 0" + office_filter
            )
            avg_result = db.execute(avg_sql, params_base).scalar()
            average_contract_hours = round(float(avg_result or 0), 1)

            return DashboardStatsResponse(
                total_employees=total_employees,
                active_employees=active_employees,
                new_hires_this_month=new_hires,
                sick_leave_count=sick_leave_count,
                sick_leave_percentage=round(sick_leave_percentage, 1),
                total_departments=total_departments,
                total_teams=total_teams,
                pending_leave_requests=leave_in_period,
                average_contract_hours=average_contract_hours,
            )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e))
    except Exception as e:
        logger.exception("App DB dashboard stats failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


def _ensure_app_db():
    if not settings.app_database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="APP_DATABASE_URL not configured",
        )


@router.get("/planning-deployment", response_model=List[PlanningDeploymentOffice])
def get_planning_deployment(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs (AccountantId) for scope"),
    service_id: str = Depends(require_internal_auth),
) -> List[PlanningDeploymentOffice]:
    """
    Planning & Deployment analytics: planned vs worked hours per office.
    Reads workforce.Planning and workforce.Hours (populated by L5d sync jobs).
    """
    _ensure_app_db()
    office_ids_list, office_filter_employees, office_in_params = _resolve_scope(accountant_ids)
    # _resolve_scope returns filter like " AND e.OfficeId IN (...)" for Employees; we need same for Planning/Hours by OfficeId
    office_filter = ""
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    if office_ids_list:
        # Use oid for Planning/Hours queries (same param names as _resolve_scope)
        office_filter = f" AND o.OfficeId {_in_clause_sql_and_params('oid', office_ids_list)[0]}"

    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "period_start": start_date,
                "period_end": end_date,
                **office_in_params,
            }
            # All offices in scope (with optional filter)
            offices_sql = text(
                "SELECT o.OfficeId, o.Name, o.AccountantId FROM workforce.Offices o WHERE 1=1" + office_filter
            )
            offices_rows = db.execute(offices_sql, params).fetchall()

            result: List[PlanningDeploymentOffice] = []
            for row in offices_rows:
                oid = row[0]
                name = row[1] or ""
                acc_id = str(row[2]) if row[2] is not None else None
                office_params = {"office_id": oid, "period_start": start_date, "period_end": end_date}

                # Total planned hours
                planned_sql = text(
                    "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) FROM workforce.Planning p "
                    "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end"
                )
                planned_val = float(db.execute(planned_sql, office_params).scalar() or 0)

                # Stagiaire hours: planned hours for employees whose function name contains 'stagiaire'
                stagiaire_sql = text(
                    "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                    "FROM workforce.Planning p "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                    "INNER JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end "
                    "AND LOWER(f.Name) LIKE '%stagiaire%'"
                )
                stagiaire_val = float(db.execute(stagiaire_sql, office_params).scalar() or 0)

                # Sick hours: planned hours for employees who have an overlapping sickness record on each planned day
                sick_sql = text(
                    "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                    "FROM workforce.Planning p "
                    "INNER JOIN workforce.Sickness s ON s.EmployeeId = p.EmployeeId "
                    "  AND s.StartDate <= p.Date AND (s.EndDate IS NULL OR s.EndDate >= p.Date) "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                    "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end "
                    "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%')"
                )
                sick_val = float(db.execute(sick_sql, office_params).scalar() or 0)

                # Leave hours: planned hours for employees who have an overlapping leave record on each planned day (excl. stagiaire & already sick)
                leave_sql = text(
                    "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                    "FROM workforce.Planning p "
                    "INNER JOIN workforce.Leave l ON l.EmployeeId = p.EmployeeId "
                    "  AND l.StartDate <= p.Date AND (l.EndDate IS NULL OR l.EndDate >= p.Date) "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                    "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end "
                    "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                    "AND NOT EXISTS ( "
                    "  SELECT 1 FROM workforce.Sickness s2 "
                    "  WHERE s2.EmployeeId = p.EmployeeId AND s2.StartDate <= p.Date AND (s2.EndDate IS NULL OR s2.EndDate >= p.Date) "
                    ")"
                )
                leave_val = float(db.execute(leave_sql, office_params).scalar() or 0)

                standby_sql = text(
                    "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                    "FROM workforce.Planning p "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                    "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end "
                    "AND LOWER(p.Labels) LIKE '%standby%' "
                    "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                    "AND NOT EXISTS ( "
                    "  SELECT 1 FROM workforce.Sickness s2 "
                    "  WHERE s2.EmployeeId = p.EmployeeId AND s2.StartDate <= p.Date AND (s2.EndDate IS NULL OR s2.EndDate >= p.Date) "
                    ") "
                    "AND NOT EXISTS ( "
                    "  SELECT 1 FROM workforce.Leave l2 "
                    "  WHERE l2.EmployeeId = p.EmployeeId AND l2.StartDate <= p.Date AND (l2.EndDate IS NULL OR l2.EndDate >= p.Date) "
                    ")"
                )
                standby_val = float(db.execute(standby_sql, office_params).scalar() or 0)

                adjusted_val = planned_val - stagiaire_val - sick_val - leave_val

                # Planned personnel costs: planned hours × employee salary rate
                planned_costs_sql = text(
                    "SELECT ISNULL(SUM(CAST(p.Hours AS FLOAT) * CAST(e.SalaryRate AS FLOAT)), 0) "
                    "FROM workforce.Planning p "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                    "WHERE p.OfficeId = :office_id AND p.Date >= :period_start AND p.Date <= :period_end "
                    "AND e.SalaryRate IS NOT NULL AND e.SalaryRate > 0"
                )
                planned_costs_val = float(db.execute(planned_costs_sql, office_params).scalar() or 0)

                # Total worked hours
                worked_sql = text(
                    "SELECT ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) FROM workforce.Hours h "
                    "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end"
                )
                worked_val = float(db.execute(worked_sql, office_params).scalar() or 0)

                variance = worked_val - adjusted_val
                efficiency = (worked_val / adjusted_val * 100.0) if adjusted_val > 0 else None
                result.append(
                    PlanningDeploymentOffice(
                        office_id=str(oid),
                        office_name=name,
                        accountant_id=acc_id,
                        total_planned_hours=round(planned_val, 2),
                        stagiaire_hours=round(stagiaire_val, 2),
                        sick_hours=round(sick_val, 2),
                        leave_hours=round(leave_val, 2),
                        standby_hours=round(standby_val, 2),
                        adjusted_planned_hours=round(adjusted_val, 2),
                        total_worked_hours=round(worked_val, 2),
                        planned_personnel_costs=round(planned_costs_val, 2),
                        planning_efficiency=round(efficiency, 1) if efficiency is not None else None,
                        variance_hours=round(variance, 2),
                    )
                )
            return result
    except Exception as e:
        logger.exception("Planning deployment query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


class ActualPersonnelCostsOffice(BaseModel):
    """Per-office actual personnel costs and worked hours breakdown from workforce.Hours."""
    office_id: str
    accountant_id: Optional[str] = None
    actual_personnel_costs: float
    actual_worked_hours: float
    stagiaire_hours: float = 0.0
    sick_hours: float = 0.0
    leave_hours: float = 0.0
    adjusted_worked_hours: float = 0.0


@router.get("/actual-personnel-costs", response_model=List[ActualPersonnelCostsOffice])
def get_actual_personnel_costs(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> List[ActualPersonnelCostsOffice]:
    """
    Actual personnel costs and worked hours breakdown per office.
    Breakdown: total worked, stagiaire, sick, leave, adjusted (total - stagiaire - sick - leave).
    """
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    office_filter = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND h.OfficeId {office_in_sql}"
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "period_start": start_date,
                "period_end": end_date,
                **office_in_params,
            }
            # Aggregate costs and total hours
            agg_sql = text(
                "SELECT h.OfficeId, o.AccountantId, "
                "ISNULL(SUM(CAST(h.Hours AS FLOAT) * CAST(e.SalaryRate AS FLOAT)), 0) AS actual_personnel_costs, "
                "ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) AS actual_worked_hours "
                "FROM workforce.Hours h "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                "INNER JOIN workforce.Offices o ON o.OfficeId = h.OfficeId "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end "
                "AND e.SalaryRate IS NOT NULL"
                + office_filter
                + " GROUP BY h.OfficeId, o.AccountantId"
            )
            agg_rows = db.execute(agg_sql, params).fetchall()

            result: List[ActualPersonnelCostsOffice] = []
            for row in agg_rows:
                oid = row[0]
                acc_id = str(row[1]) if row[1] is not None else None
                costs_val = round(float(row[2]), 2)
                total_val = round(float(row[3]), 2)
                op = {"office_id": oid, "period_start": start_date, "period_end": end_date}

                stagiaire_val = float(db.execute(text(
                    "SELECT ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                    "FROM workforce.Hours h "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                    "INNER JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end "
                    "AND LOWER(f.Name) LIKE '%stagiaire%'"
                ), op).scalar() or 0)

                sick_val = float(db.execute(text(
                    "SELECT ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                    "FROM workforce.Hours h "
                    "INNER JOIN workforce.Sickness s ON s.EmployeeId = h.EmployeeId "
                    "  AND s.StartDate <= h.Date AND (s.EndDate IS NULL OR s.EndDate >= h.Date) "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                    "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end "
                    "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%')"
                ), op).scalar() or 0)

                leave_val = float(db.execute(text(
                    "SELECT ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                    "FROM workforce.Hours h "
                    "INNER JOIN workforce.Leave l ON l.EmployeeId = h.EmployeeId "
                    "  AND l.StartDate <= h.Date AND (l.EndDate IS NULL OR l.EndDate >= h.Date) "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                    "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                    "WHERE h.OfficeId = :office_id AND h.Date >= :period_start AND h.Date <= :period_end "
                    "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                    "AND NOT EXISTS ( "
                    "  SELECT 1 FROM workforce.Sickness s2 "
                    "  WHERE s2.EmployeeId = h.EmployeeId AND s2.StartDate <= h.Date AND (s2.EndDate IS NULL OR s2.EndDate >= h.Date) "
                    ")"
                ), op).scalar() or 0)

                adjusted_val = total_val - stagiaire_val - sick_val - leave_val
                result.append(ActualPersonnelCostsOffice(
                    office_id=str(oid),
                    accountant_id=acc_id,
                    actual_personnel_costs=costs_val,
                    actual_worked_hours=round(total_val, 2),
                    stagiaire_hours=round(stagiaire_val, 2),
                    sick_hours=round(sick_val, 2),
                    leave_hours=round(leave_val, 2),
                    adjusted_worked_hours=round(adjusted_val, 2),
                ))
            return result
    except Exception as e:
        logger.exception("Actual personnel costs query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


# ---------------------------------------------------------------------------
# Daily-granularity batch endpoints (one call returns per-date × per-office)
# ---------------------------------------------------------------------------

class DailySummaryRow(BaseModel):
    date: str
    office_id: str
    total_turnover: float

class DailyPrognosisRow(BaseModel):
    date: str
    office_id: str
    total_prognosis_turnover: float

class DailyPlanningDeploymentRow(BaseModel):
    date: str
    office_id: str
    office_name: str
    accountant_id: Optional[str] = None
    total_planned_hours: float
    stagiaire_hours: float = 0.0
    sick_hours: float = 0.0
    leave_hours: float = 0.0
    standby_hours: float = 0.0
    adjusted_planned_hours: float
    total_worked_hours: float
    planned_personnel_costs: float = 0.0
    standby_personnel_costs: float = 0.0

class DailyActualCostsRow(BaseModel):
    date: str
    office_id: str
    accountant_id: Optional[str] = None
    actual_personnel_costs: float
    actual_worked_hours: float
    stagiaire_hours: float = 0.0
    sick_hours: float = 0.0
    leave_hours: float = 0.0
    adjusted_worked_hours: float = 0.0


@router.get("/summaries/daily", response_model=List[DailySummaryRow])
def get_summaries_daily(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> List[DailySummaryRow]:
    """Per-office, per-date revenue — batch variant that avoids N+1 round-trips."""
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    office_filter = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND o.OfficeId {office_in_sql}"
    params: Dict[str, Any] = {"period_start": start_date, "period_end": end_date, **office_in_params}
    try:
        with get_app_db_session() as db:
            sql = text("""
                SELECT s.Date, o.OfficeId,
                       ISNULL(SUM(CAST(s.GuestsTurnover AS FLOAT)), 0) AS total_turnover
                FROM workforce.Summaries s
                INNER JOIN workforce.Offices o ON o.OfficeId = s.OfficeId
                WHERE s.Date >= :period_start AND s.Date <= :period_end
                """ + office_filter + """
                GROUP BY s.Date, o.OfficeId
                ORDER BY s.Date, o.OfficeId
            """)
            rows = db.execute(sql, params).fetchall()
            return [
                DailySummaryRow(
                    date=str(row[0])[:10],
                    office_id=str(row[1]),
                    total_turnover=round(float(row[2] or 0), 2),
                )
                for row in rows
            ]
    except Exception as e:
        logger.exception("Daily summaries query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/prognosis-summaries/daily", response_model=List[DailyPrognosisRow])
def get_prognosis_summaries_daily(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> List[DailyPrognosisRow]:
    """Per-office, per-date prognosis turnover — batch variant."""
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    office_filter = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND o.OfficeId {office_in_sql}"
    params: Dict[str, Any] = {"period_start": start_date, "period_end": end_date, **office_in_params}
    try:
        with get_app_db_session() as db:
            sql = text("""
                SELECT p.PrognosisDate, o.OfficeId,
                       ISNULL(SUM(CAST(p.PrognosisTurnover AS FLOAT)), 0) AS total_prognosis_turnover
                FROM workforce.Prognosis p
                INNER JOIN workforce.Offices o ON o.OfficeId = p.OfficeId
                WHERE p.PrognosisDate >= :period_start AND p.PrognosisDate <= :period_end
                """ + office_filter + """
                GROUP BY p.PrognosisDate, o.OfficeId
                ORDER BY p.PrognosisDate, o.OfficeId
            """)
            rows = db.execute(sql, params).fetchall()
            return [
                DailyPrognosisRow(
                    date=str(row[0])[:10],
                    office_id=str(row[1]),
                    total_prognosis_turnover=round(float(row[2] or 0), 2),
                )
                for row in rows
            ]
    except Exception as e:
        logger.exception("Daily prognosis summaries query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/planning-deployment/daily", response_model=List[DailyPlanningDeploymentRow])
def get_planning_deployment_daily(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> List[DailyPlanningDeploymentRow]:
    """Per-office, per-date planning deployment — bulk variant (8 queries total)."""
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []

    p_office_filter = ""
    o_office_filter = ""
    h_office_filter = ""
    if office_ids_list:
        in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        p_office_filter = f" AND p.OfficeId {in_sql}"
        o_office_filter = f" AND o.OfficeId {in_sql}"
        h_office_filter = f" AND h.OfficeId {in_sql}"

    try:
        with get_app_db_session() as db:
            bp: Dict[str, Any] = {"period_start": start_date, "period_end": end_date, **office_in_params}

            office_lookup = {
                row[0]: (row[1] or "", str(row[2]) if row[2] is not None else None)
                for row in db.execute(text(
                    "SELECT o.OfficeId, o.Name, o.AccountantId FROM workforce.Offices o WHERE 1=1" + o_office_filter
                ), bp).fetchall()
            }

            def _build_lookup(rows) -> Dict[tuple, float]:
                return {(r[0], str(r[1])[:10]): float(r[2]) for r in rows}

            # 1. Total planned hours  (grouped by office + date)
            planned_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 2. Stagiaire hours
            stagiaire_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "INNER JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end "
                "AND LOWER(f.Name) LIKE '%stagiaire%'"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 3. Sick hours
            sick_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Sickness s ON s.EmployeeId = p.EmployeeId "
                "  AND s.StartDate <= p.Date AND (s.EndDate IS NULL OR s.EndDate >= p.Date) "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end "
                "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%')"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 4. Leave hours (excluding already-sick employees)
            leave_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Leave l ON l.EmployeeId = p.EmployeeId "
                "  AND l.StartDate <= p.Date AND (l.EndDate IS NULL OR l.EndDate >= p.Date) "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end "
                "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                "AND NOT EXISTS ( "
                "  SELECT 1 FROM workforce.Sickness s2 "
                "  WHERE s2.EmployeeId = p.EmployeeId AND s2.StartDate <= p.Date "
                "  AND (s2.EndDate IS NULL OR s2.EndDate >= p.Date))"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 5. Standby hours (excl. stagiaire / sick / leave)
            standby_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end "
                "AND LOWER(p.Labels) LIKE '%standby%' "
                "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                "AND NOT EXISTS ( "
                "  SELECT 1 FROM workforce.Sickness s2 "
                "  WHERE s2.EmployeeId = p.EmployeeId AND s2.StartDate <= p.Date "
                "  AND (s2.EndDate IS NULL OR s2.EndDate >= p.Date)) "
                "AND NOT EXISTS ( "
                "  SELECT 1 FROM workforce.Leave l2 "
                "  WHERE l2.EmployeeId = p.EmployeeId AND l2.StartDate <= p.Date "
                "  AND (l2.EndDate IS NULL OR l2.EndDate >= p.Date))"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 6. Planned personnel costs
            costs_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT) * CAST(e.SalaryRate AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end "
                "AND e.SalaryRate IS NOT NULL AND e.SalaryRate > 0"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 7. Standby personnel costs (same filters as standby hours, weighted by salary)
            standby_costs_lk = _build_lookup(db.execute(text(
                "SELECT p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120), "
                "  ISNULL(SUM(CAST(p.Hours AS FLOAT) * CAST(e.SalaryRate AS FLOAT)), 0) "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end "
                "AND LOWER(p.Labels) LIKE '%standby%' "
                "AND e.SalaryRate IS NOT NULL AND e.SalaryRate > 0 "
                "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                "AND NOT EXISTS ( "
                "  SELECT 1 FROM workforce.Sickness s2 "
                "  WHERE s2.EmployeeId = p.EmployeeId AND s2.StartDate <= p.Date "
                "  AND (s2.EndDate IS NULL OR s2.EndDate >= p.Date)) "
                "AND NOT EXISTS ( "
                "  SELECT 1 FROM workforce.Leave l2 "
                "  WHERE l2.EmployeeId = p.EmployeeId AND l2.StartDate <= p.Date "
                "  AND (l2.EndDate IS NULL OR l2.EndDate >= p.Date))"
                + p_office_filter +
                " GROUP BY p.OfficeId, CONVERT(VARCHAR(10), p.Date, 120)"
            ), bp).fetchall())

            # 8. Actual worked hours (from Hours table)
            worked_lk = _build_lookup(db.execute(text(
                "SELECT h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120), "
                "  ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                "FROM workforce.Hours h "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end"
                + h_office_filter +
                " GROUP BY h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120)"
            ), bp).fetchall())

            # Collect the union of all (office, date) keys that have any data
            all_keys = set(planned_lk.keys()) | set(worked_lk.keys())

            result: List[DailyPlanningDeploymentRow] = []
            for key in sorted(all_keys, key=lambda k: (k[1], k[0])):
                oid, d = key
                if oid not in office_lookup:
                    continue
                planned_val = planned_lk.get(key, 0.0)
                worked_val = worked_lk.get(key, 0.0)
                if planned_val == 0 and worked_val == 0:
                    continue
                name, acc_id = office_lookup[oid]
                stagiaire_val = stagiaire_lk.get(key, 0.0)
                sick_val = sick_lk.get(key, 0.0)
                leave_val = leave_lk.get(key, 0.0)
                adjusted_val = planned_val - stagiaire_val - sick_val - leave_val
                result.append(DailyPlanningDeploymentRow(
                    date=d,
                    office_id=str(oid),
                    office_name=name,
                    accountant_id=acc_id,
                    total_planned_hours=round(planned_val, 2),
                    stagiaire_hours=round(stagiaire_val, 2),
                    sick_hours=round(sick_val, 2),
                    leave_hours=round(leave_val, 2),
                    standby_hours=round(standby_lk.get(key, 0.0), 2),
                    adjusted_planned_hours=round(adjusted_val, 2),
                    total_worked_hours=round(worked_val, 2),
                    planned_personnel_costs=round(costs_lk.get(key, 0.0), 2),
                    standby_personnel_costs=round(standby_costs_lk.get(key, 0.0), 2),
                ))
            return result
    except Exception as e:
        logger.exception("Daily planning deployment query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/actual-personnel-costs/daily", response_model=List[DailyActualCostsRow])
def get_actual_personnel_costs_daily(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> List[DailyActualCostsRow]:
    """Per-office, per-date actual costs & worked hours — bulk variant (4 queries total)."""
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []

    h_office_filter = ""
    if office_ids_list:
        in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        h_office_filter = f" AND h.OfficeId {in_sql}"

    try:
        with get_app_db_session() as db:
            bp: Dict[str, Any] = {"period_start": start_date, "period_end": end_date, **office_in_params}

            def _build_lookup(rows) -> Dict[tuple, float]:
                return {(r[0], str(r[1])[:10]): float(r[2]) for r in rows}

            # 1. Aggregate: costs, total hours, accountant_id per (office, date)
            agg_rows = db.execute(text(
                "SELECT h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120), o.AccountantId, "
                "  ISNULL(SUM(CAST(h.Hours AS FLOAT) * CAST(e.SalaryRate AS FLOAT)), 0), "
                "  ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                "FROM workforce.Hours h "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                "INNER JOIN workforce.Offices o ON o.OfficeId = h.OfficeId "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end "
                "AND e.SalaryRate IS NOT NULL"
                + h_office_filter +
                " GROUP BY h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120), o.AccountantId"
            ), bp).fetchall()
            agg_lookup: Dict[tuple, tuple] = {
                (r[0], str(r[1])[:10]): (str(r[2]) if r[2] is not None else None, float(r[3]), float(r[4]))
                for r in agg_rows
            }

            # 2. Stagiaire worked hours
            stagiaire_lk = _build_lookup(db.execute(text(
                "SELECT h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120), "
                "  ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                "FROM workforce.Hours h "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                "INNER JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end "
                "AND LOWER(f.Name) LIKE '%stagiaire%'"
                + h_office_filter +
                " GROUP BY h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120)"
            ), bp).fetchall())

            # 3. Sick worked hours
            sick_lk = _build_lookup(db.execute(text(
                "SELECT h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120), "
                "  ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                "FROM workforce.Hours h "
                "INNER JOIN workforce.Sickness s ON s.EmployeeId = h.EmployeeId "
                "  AND s.StartDate <= h.Date AND (s.EndDate IS NULL OR s.EndDate >= h.Date) "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end "
                "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%')"
                + h_office_filter +
                " GROUP BY h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120)"
            ), bp).fetchall())

            # 4. Leave worked hours (excluding already-sick)
            leave_lk = _build_lookup(db.execute(text(
                "SELECT h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120), "
                "  ISNULL(SUM(CAST(h.Hours AS FLOAT)), 0) "
                "FROM workforce.Hours h "
                "INNER JOIN workforce.Leave l ON l.EmployeeId = h.EmployeeId "
                "  AND l.StartDate <= h.Date AND (l.EndDate IS NULL OR l.EndDate >= h.Date) "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end "
                "AND (f.Name IS NULL OR LOWER(f.Name) NOT LIKE '%stagiaire%') "
                "AND NOT EXISTS ( "
                "  SELECT 1 FROM workforce.Sickness s2 "
                "  WHERE s2.EmployeeId = h.EmployeeId AND s2.StartDate <= h.Date "
                "  AND (s2.EndDate IS NULL OR s2.EndDate >= h.Date))"
                + h_office_filter +
                " GROUP BY h.OfficeId, CONVERT(VARCHAR(10), h.Date, 120)"
            ), bp).fetchall())

            # Assemble results
            result: List[DailyActualCostsRow] = []
            for key in sorted(agg_lookup.keys(), key=lambda k: (k[1], k[0])):
                oid, d = key
                acc_id, costs_val, total_val = agg_lookup[key]
                stagiaire_val = stagiaire_lk.get(key, 0.0)
                sick_val = sick_lk.get(key, 0.0)
                leave_val = leave_lk.get(key, 0.0)
                adjusted_val = total_val - stagiaire_val - sick_val - leave_val
                result.append(DailyActualCostsRow(
                    date=d,
                    office_id=str(oid),
                    accountant_id=acc_id,
                    actual_personnel_costs=round(costs_val, 2),
                    actual_worked_hours=round(total_val, 2),
                    stagiaire_hours=round(stagiaire_val, 2),
                    sick_hours=round(sick_val, 2),
                    leave_hours=round(leave_val, 2),
                    adjusted_worked_hours=round(adjusted_val, 2),
                ))
            return result
    except Exception as e:
        logger.exception("Daily actual personnel costs query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/planning", response_model=Dict[str, Any])
def get_planning_records(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs (AccountantId) for scope"),
    limit: int = Query(5000, ge=1, le=50000, description="Max rows"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """
    Read planning records from workforce.Planning (app DB).
    Used by compliance roster coverage calculations (days without BHV/SH and roster deviations).
    """
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}

    office_filter = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND p.OfficeId {office_in_sql}"

    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "period_start": start_date,
                "period_end": end_date,
                **office_in_params,
            }
            sql = text(
                "SELECT p.SourceKey, p.OfficeId, o.AccountantId, o.Name, p.EmployeeId, e.SourceKey, p.Date, p.StartTime, p.EndTime, p.Hours "
                "FROM workforce.Planning p "
                "INNER JOIN workforce.Offices o ON o.OfficeId = p.OfficeId "
                "LEFT JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId "
                "WHERE p.Date >= :period_start AND p.Date <= :period_end" + office_filter + " "
                "ORDER BY p.Date DESC"
            )
            rows = db.execute(sql, params).fetchall()
            total = len(rows)
            paginated = rows[:limit]
            data = []
            for row in paginated:
                start_t = row[7]
                end_t = row[8]
                start_str = start_t.strftime("%H:%M:%S") if hasattr(start_t, "strftime") and start_t else (str(start_t) if start_t else None)
                end_str = end_t.strftime("%H:%M:%S") if hasattr(end_t, "strftime") and end_t else (str(end_t) if end_t else None)
                data.append({
                    "source_key": str(row[0]) if row[0] else "",
                    "office_id": str(row[1]) if row[1] else "",
                    "office_accountant_id": str(row[2]) if row[2] is not None else None,
                    "office_name": str(row[3]).strip() if row[3] else "",
                    "employee_id": str(row[4]) if row[4] else "",
                    "employee_source_key": str(row[5]) if row[5] else None,
                    "date": row[6].isoformat() if hasattr(row[6], "isoformat") else str(row[6]),
                    "start_time": start_str,
                    "end_time": end_str,
                    "hours": float(row[9]) if row[9] is not None else None,
                })
            return {"data": data, "total": total}
    except Exception as e:
        logger.exception("Planning records query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


@router.get("/summaries", response_model=List[SummaryTurnoverRow])
def get_summaries(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs (AccountantId) for scope"),
    service_id: str = Depends(require_internal_auth),
) -> List[SummaryTurnoverRow]:
    """
    Per-office total revenue/turnover from workforce.Summaries (app DB).
    Data is populated by L5d summaries sync job (Nostradamus -> job -> database). Dashboard reads from here, not from Nostradamus API.
    """
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    office_filter = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND o.OfficeId {office_in_sql}"

    params: Dict[str, Any] = {
        "period_start": start_date,
        "period_end": end_date,
        **office_in_params,
    }
    try:
        with get_app_db_session() as db:
            sql = text("""
                SELECT o.OfficeId, ISNULL(SUM(CAST(s.GuestsTurnover AS FLOAT)), 0) AS total_turnover
                FROM workforce.Summaries s
                INNER JOIN workforce.Offices o ON o.OfficeId = s.OfficeId
                WHERE s.Date >= :period_start AND s.Date <= :period_end
                """ + office_filter + """
                GROUP BY o.OfficeId
            """)
            rows = db.execute(sql, params).fetchall()
            return [
                SummaryTurnoverRow(office_id=str(row[0]), total_turnover=round(float(row[1] or 0), 2))
                for row in rows
            ]
    except Exception as e:
        logger.exception("Summaries query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


@router.get("/prognosis-summaries", response_model=List[PrognosisTurnoverRow])
def get_prognosis_summaries(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs (AccountantId) for scope"),
    service_id: str = Depends(require_internal_auth),
) -> List[PrognosisTurnoverRow]:
    """
    Per-office total prognosis revenue from workforce.Prognosis (app DB).
    Data is populated by L5d prognosis sync job. Used for productivity benchmark: actual revenue / prognosis revenue.
    """
    _ensure_app_db()
    office_ids_list, _, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    office_filter = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND o.OfficeId {office_in_sql}"

    params: Dict[str, Any] = {
        "period_start": start_date,
        "period_end": end_date,
        **office_in_params,
    }
    try:
        with get_app_db_session() as db:
            sql = text("""
                SELECT o.OfficeId, ISNULL(SUM(CAST(p.PrognosisTurnover AS FLOAT)), 0) AS total_prognosis_turnover
                FROM workforce.Prognosis p
                INNER JOIN workforce.Offices o ON o.OfficeId = p.OfficeId
                WHERE p.PrognosisDate >= :period_start AND p.PrognosisDate <= :period_end
                """ + office_filter + """
                GROUP BY o.OfficeId
            """)
            rows = db.execute(sql, params).fetchall()
            return [
                PrognosisTurnoverRow(office_id=str(row[0]), total_prognosis_turnover=round(float(row[1] or 0), 2))
                for row in rows
            ]
    except Exception as e:
        logger.exception("Prognosis summaries query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


@router.get("/stability", response_model=StabilityResponse)
def get_stability(
    start_date: str = Query(..., description="Start of period (YYYY-MM-DD) for churn measurement"),
    end_date: str = Query(..., description="End of period (YYYY-MM-DD); also reference for active/sickness"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> StabilityResponse:
    """
    Personnel stability: churn %, sickness %, stability score per office.
    Churn = (Number who left in period / Average employees in period) x 100.
    Left in period = employees with EndDate in [start_date, end_date].
    Average employees = (active at start_date + active at end_date) / 2.
    Sickness and active counts use end_date as reference. Stability score = max(0, 100 - churn_pct - (sick_pct * 2)).
    """
    _ensure_app_db()
    office_ids_list, office_filter_emp, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return StabilityResponse(
            total_active=0,
            total_inactive=0,
            new_employees_3m=0,
            churn_rate=0.0,
            sickness_rate=0.0,
            offices=[],
            period_start=start_date,
            period_end=end_date,
        )
    office_filter_o = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter_o = f" AND o.OfficeId {office_in_sql}"
    params_base: Dict[str, Any] = {
        "period_start": start_date,
        "period_end": end_date,
        **office_in_params,
    }
    try:
        from datetime import datetime, timedelta
        end_dt = datetime.strptime(end_date, "%Y-%m-%d").date()
        three_months_ago = (end_dt - timedelta(days=90)).strftime("%Y-%m-%d")
    except Exception:
        three_months_ago = end_date
    params_base["three_months_ago"] = three_months_ago

    try:
        with get_app_db_session() as db:
            offices_sql = text(
                "SELECT o.OfficeId, o.Name, o.AccountantId FROM workforce.Offices o WHERE 1=1" + office_filter_o
            )
            offices_rows = db.execute(offices_sql, params_base).fetchall()
            result_offices: List[StabilityOfficeRow] = []
            total_active = 0
            total_left_in_period = 0
            total_active_at_start = 0
            total_active_at_end = 0
            total_sick_distinct = 0

            for row in offices_rows:
                oid = row[0]
                name = row[1] or ""
                acc_id = str(row[2]) if row[2] is not None else None
                p = {"office_id": oid, "period_start": start_date, "period_end": end_date}
                # Active at start_date
                active_at_start_sql = text(
                    "SELECT COUNT(*) FROM workforce.Employees e WHERE e.OfficeId = :office_id "
                    "AND e.StartDate <= :period_start AND (e.EndDate IS NULL OR e.EndDate > :period_start)"
                )
                active_at_start = db.execute(active_at_start_sql, p).scalar() or 0
                # Active at end_date
                active_at_end_sql = text(
                    "SELECT COUNT(*) FROM workforce.Employees e WHERE e.OfficeId = :office_id "
                    "AND e.StartDate <= :period_end AND (e.EndDate IS NULL OR e.EndDate > :period_end)"
                )
                active_at_end = db.execute(active_at_end_sql, p).scalar() or 0
                # Left in period: EndDate within [start_date, end_date]
                left_sql = text(
                    "SELECT COUNT(*) FROM workforce.Employees e WHERE e.OfficeId = :office_id "
                    "AND e.EndDate IS NOT NULL AND e.EndDate >= :period_start AND e.EndDate <= :period_end"
                )
                left_in_period = db.execute(left_sql, p).scalar() or 0
                avg_employees = (active_at_start + active_at_end) / 2.0
                churn_pct = (left_in_period / avg_employees * 100.0) if avg_employees > 0 else 0.0
                active = active_at_end
                # Sick (sickness overlapping end_date) for this office
                sick_sql = text(
                    "SELECT COUNT(DISTINCT s.EmployeeId) FROM workforce.Sickness s "
                    "INNER JOIN workforce.Employees e ON e.EmployeeId = s.EmployeeId AND e.OfficeId = :office_id "
                    "WHERE s.StartDate <= :period_end AND (s.EndDate IS NULL OR s.EndDate >= :period_end)"
                )
                sick = db.execute(sick_sql, p).scalar() or 0
                sick_pct = (sick / active * 100.0) if active > 0 else 0.0
                stability_score = max(0.0, 100.0 - churn_pct - (sick_pct * 2.0))
                result_offices.append(
                    StabilityOfficeRow(
                        office_id=str(oid),
                        office_name=name,
                        accountant_id=acc_id,
                        active=active,
                        inactive=left_in_period,
                        sick=sick,
                        churn_pct=round(churn_pct, 1),
                        sick_pct=round(sick_pct, 1),
                        stability_score=round(stability_score, 1),
                    )
                )
                total_active += active
                total_left_in_period += left_in_period
                total_active_at_start += active_at_start
                total_active_at_end += active_at_end
                total_sick_distinct += sick

            new_sql = text(
                "SELECT COUNT(*) FROM workforce.Employees e WHERE e.StartDate >= :three_months_ago "
                "AND e.StartDate <= :period_end AND (e.EndDate IS NULL OR e.EndDate > :period_end)" + office_filter_emp
            )
            new_employees_3m = db.execute(new_sql, params_base).scalar() or 0
            avg_employees_global = (total_active_at_start + total_active_at_end) / 2.0
            churn_rate = (total_left_in_period / avg_employees_global * 100.0) if avg_employees_global > 0 else 0.0
            sickness_rate = (total_sick_distinct / total_active * 100.0) if total_active > 0 else 0.0

            result_offices.sort(key=lambda x: x.stability_score, reverse=True)

            return StabilityResponse(
                total_active=total_active,
                total_inactive=total_left_in_period,
                new_employees_3m=new_employees_3m,
                churn_rate=round(churn_rate, 1),
                sickness_rate=round(sickness_rate, 1),
                offices=result_offices,
                period_start=start_date,
                period_end=end_date,
            )
    except Exception as e:
        logger.exception("Stability query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


def _fetch_hr_issues_from_db(
    db, end_date: str, office_filter_emp: str, office_in_params: Dict[str, Any]
) -> List[HRDataIssueRow]:
    """
    Build HR data quality issues from active employees.
    Contract hours: from workforce.Contracts.HoursPerWeek (Nostradamus contracts endpoint) when
    available, else workforce.Employees.ContractHours (staff). Only flag missing when
    EmploymentType is full-time/part-time (not 'nul uren'); 0-hour employees are valid.
    """
    params_base: Dict[str, Any] = {"period_end": end_date, **office_in_params}
    r = db.execute(
        text(
            "SELECT e.SourceKey, e.EmployeeId, e.OfficeId, e.DepartmentId, e.FunctionId, "
            "COALESCE(contract_hrs.ContractHoursPerWeek, e.ContractHours) AS ContractHours, "
            "e.DateOfBirth, e.AddressCity, e.AddressCountry, e.AccountantNumber, o.Name AS OfficeName, "
            "f.Name AS FunctionName, e.EmploymentType "
            "FROM workforce.Employees e "
            "INNER JOIN workforce.Offices o ON o.OfficeId = e.OfficeId "
            "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
            "LEFT JOIN ( "
            "  SELECT c.EmployeeId, SUM(CAST(c.HoursPerWeek AS FLOAT)) AS ContractHoursPerWeek "
            "  FROM workforce.Contracts c "
            "  WHERE c.StartDate <= :period_end AND (c.EndDate IS NULL OR c.EndDate > :period_end) "
            "  GROUP BY c.EmployeeId "
            ") contract_hrs ON contract_hrs.EmployeeId = e.EmployeeId "
            "WHERE e.StartDate <= :period_end AND (e.EndDate IS NULL OR e.EndDate > :period_end)" + office_filter_emp
        ),
        params_base,
    )
    rows = r.fetchall()
    issues: List[HRDataIssueRow] = []
    for row in rows:
        sk = str(row[0] or "")
        office_id = str(row[2]) if row[2] else ""
        dept_id = row[3]
        func_id = row[4]
        contract_hrs = row[5]
        dob = row[6]
        city = row[7]
        country = row[8]
        acc_num = str(row[9]).strip() if row[9] is not None else None
        office_name = (row[10] or "").strip()
        function_name = (row[11] or "").strip() if row[11] else None
        employment_type = (row[12] or "").strip() if row[12] else None
        emp_name = f"Employee #{acc_num}" if acc_num else "Employee"
        # Only require contract hours when not 0-hour (nul uren) employee
        expect_contract_hours = employment_type != "nul uren" if employment_type else True
        if not dept_id:
            issues.append(
                HRDataIssueRow(
                    employee_id=sk,
                    employee_name=emp_name,
                    office_id=office_id,
                    office_name=office_name,
                    issue_type="missing_department",
                    severity="critical",
                    field="departmentId",
                    current_value=None,
                    description="No department assigned",
                    function_name=function_name,
                )
            )
        if not func_id:
            issues.append(
                HRDataIssueRow(
                    employee_id=sk,
                    employee_name=emp_name,
                    office_id=office_id,
                    office_name=office_name,
                    issue_type="missing_function",
                    severity="critical",
                    field="functionId",
                    current_value=None,
                    description="No function assigned",
                    function_name=None,
                )
            )
        if expect_contract_hours and (
            contract_hrs is None or (isinstance(contract_hrs, (int, float)) and float(contract_hrs) <= 0)
        ):
            issues.append(
                HRDataIssueRow(
                    employee_id=sk,
                    employee_name=emp_name,
                    office_id=office_id,
                    office_name=office_name,
                    issue_type="missing_contract_hours",
                    severity="warning",
                    field="contractHours",
                    current_value=str(contract_hrs) if contract_hrs is not None else None,
                    description="No contract hours filled (expected for full-time/part-time)",
                    function_name=function_name,
                )
            )
        if dob is None:
            issues.append(
                HRDataIssueRow(
                    employee_id=sk,
                    employee_name=emp_name,
                    office_id=office_id,
                    office_name=office_name,
                    issue_type="missing_dob",
                    severity="info",
                    field="dateOfBirth",
                    current_value=None,
                    description="No date of birth filled",
                    function_name=function_name,
                )
            )
        if not city and not country:
            issues.append(
                HRDataIssueRow(
                    employee_id=sk,
                    employee_name=emp_name,
                    office_id=office_id,
                    office_name=office_name,
                    issue_type="missing_address",
                    severity="info",
                    field="address",
                    current_value=city or None,
                    description="Address incomplete",
                    function_name=function_name,
                )
            )
        try:
            ch = float(contract_hrs) if contract_hrs is not None else 0
        except (TypeError, ValueError):
            ch = 0
        # Contract hours: from Contracts.HoursPerWeek (above) or fallback Employees.ContractHours; both weekly.
        CONTRACT_HOURS_MAX_WEEKLY = 60
        if ch > CONTRACT_HOURS_MAX_WEEKLY:
            issues.append(
                HRDataIssueRow(
                    employee_id=sk,
                    employee_name=emp_name,
                    office_id=office_id,
                    office_name=office_name,
                    issue_type="excessive_hours",
                    severity="warning",
                    field="contractHours",
                    current_value=str(int(ch) if ch == int(ch) else ch),
                    expected_value=f"max {CONTRACT_HOURS_MAX_WEEKLY} (weekly)",
                    description=f"Unrealistic contract hours (treated as weekly): {ch}",
                    function_name=function_name,
                )
            )
    return issues


@router.get("/hr-issues", response_model=List[HRDataIssueRow])
def get_hr_issues(
    end_date: str = Query(..., description="Reference date (YYYY-MM-DD) for active employees"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> List[HRDataIssueRow]:
    """
    HR data quality issues for active employees as of end_date.
    Issue types: missing_department, missing_function, missing_contract_hours, missing_dob, missing_address, excessive_hours.
    App DB is privacy-preserving (no email/phone); missing_contact not applicable.
    """
    _ensure_app_db()
    office_ids_list, office_filter_emp, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    try:
        with get_app_db_session() as db:
            return _fetch_hr_issues_from_db(db, end_date, office_filter_emp, office_in_params)
    except Exception as e:
        logger.exception("HR issues query failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


@router.get("/hr-control-summary", response_model=List[HRControlSummaryRow])
def get_hr_control_summary(
    end_date: str = Query(..., description="Reference date (YYYY-MM-DD) for active employees"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> List[HRControlSummaryRow]:
    """
    Per-office HR data completeness (Mockup getHRControlSummary).
    completeness_score = 100 - (critical*15 + warnings*5 + info*2)/totalEmployees * 10, clamped 0-100.
    """
    _ensure_app_db()
    office_ids_list, office_filter_emp, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return []
    office_filter_o = ""
    if office_ids_list:
        office_in_sql, _ = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter_o = f" AND o.OfficeId {office_in_sql}"
    params_base: Dict[str, Any] = {"period_end": end_date, **office_in_params}
    try:
        with get_app_db_session() as db:
            issues = _fetch_hr_issues_from_db(db, end_date, office_filter_emp, office_in_params)
            offices_sql = text(
                "SELECT o.OfficeId, o.Name, o.AccountantId FROM workforce.Offices o WHERE 1=1" + office_filter_o
            )
            offices_rows = db.execute(offices_sql, params_base).fetchall()
            result: List[HRControlSummaryRow] = []
            for row in offices_rows:
                oid = str(row[0]) if row[0] else ""
                name = (row[1] or "").strip()
                acc_id = str(row[2]) if row[2] else None
                office_issues = [i for i in issues if i.office_id == oid]
                active_sql = text(
                    "SELECT COUNT(*) FROM workforce.Employees e WHERE e.OfficeId = :oid "
                    "AND e.StartDate <= :period_end AND (e.EndDate IS NULL OR e.EndDate > :period_end)"
                )
                total_employees = db.execute(active_sql, {"oid": row[0], "period_end": end_date}).scalar() or 0
                critical = sum(1 for i in office_issues if i.severity == "critical")
                warnings = sum(1 for i in office_issues if i.severity == "warning")
                info_issues = sum(1 for i in office_issues if i.severity == "info")
                missing_dept = sum(1 for i in office_issues if i.issue_type == "missing_department")
                missing_func = sum(1 for i in office_issues if i.issue_type == "missing_function")
                missing_hrs = sum(1 for i in office_issues if i.issue_type == "missing_contract_hours")
                raw = 100 - (critical * 15 + warnings * 5 + info_issues * 2) / total_employees * 10 if total_employees > 0 else 100
                completeness_score = round(min(100.0, max(0.0, raw)), 1)
                result.append(HRControlSummaryRow(
                    office_id=oid,
                    office_name=name,
                    accountant_id=acc_id,
                    total_employees=total_employees,
                    completeness_score=completeness_score,
                    critical_issues=critical,
                    warnings=warnings,
                    info_issues=info_issues,
                    missing_department=missing_dept,
                    missing_function=missing_func,
                    missing_contract_hours=missing_hrs,
                    missing_contact=0,
                ))
            result.sort(key=lambda x: x.completeness_score)
            return result
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("HR control summary failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


def _resolve_scope(accountant_ids_param: Optional[str]) -> tuple[Optional[List[Any]], str, Dict[str, Any]]:
    """Resolve accountant_ids to office_ids list. Returns (office_ids_list, office_filter_sql, office_in_params). office_filter uses e.OfficeId (for Employees)."""
    office_ids_list: Optional[List[Any]] = None
    office_filter = ""
    office_in_params: Dict[str, Any] = {}
    if accountant_ids_param:
        id_list = [x.strip() for x in accountant_ids_param.split(",") if x.strip()]
        try:
            with get_app_db_session() as db:
                resolved = _get_office_ids_from_accountant_ids(db, id_list)
                if resolved is not None:
                    office_ids_list = resolved if resolved else []
                else:
                    office_ids_list = []
        except Exception as e:
            logger.warning("Resolve accountant_ids failed: %s", e)
            office_ids_list = []
    if office_ids_list:
        office_in_sql, office_in_params = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND e.OfficeId {office_in_sql}"
    return office_ids_list, office_filter, office_in_params


class HoursRow(BaseModel):
    """Single hours record for descriptives/analytics (date, times, hours, office, employee)."""
    hour_id: str
    office_id: str
    employee_id: str
    date: str
    hours: float
    enter_time: Optional[str] = None  # HH:MM or HH:MM:SS
    exit_time: Optional[str] = None


@router.get("/hours", response_model=Dict[str, Any])
def get_hours(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    limit: int = Query(5000, ge=1, le=50000, description="Max rows (descriptives/analytics)"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """
    Read hours from workforce.Hours (app DB) for a date range.
    Used by L4a for descriptives analytics (out-of-hours, shifts summary).
    Returns date, enter_time, exit_time, hours, office_id, employee_id.
    """
    _ensure_app_db()
    office_ids_list, _, office_filter_emp = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}
    office_filter = ""
    hours_in_params: Dict[str, Any] = {}
    if office_ids_list:
        office_in_sql, hours_in_params = _in_clause_sql_and_params("oid", office_ids_list)
        office_filter = f" AND h.OfficeId {office_in_sql}"
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "period_start": start_date,
                "period_end": end_date,
                **hours_in_params,
            }
            sql = text(
                "SELECT h.SourceKey, h.OfficeId, h.EmployeeId, h.Date, CAST(h.Hours AS FLOAT), h.EnterTime, h.ExitTime, "
                "o.Name AS office_name, e.AccountantNumber AS employee_number, d.Name AS department_name, f.Name AS function_name "
                "FROM workforce.Hours h "
                "INNER JOIN workforce.Offices o ON o.OfficeId = h.OfficeId "
                "INNER JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId "
                "LEFT JOIN workforce.Departments d ON d.DepartmentId = e.DepartmentId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId "
                "WHERE h.Date >= :period_start AND h.Date <= :period_end" + office_filter
            )
            r = db.execute(sql, params)
            rows = r.fetchall()
            total = len(rows)
            paginated = rows[:limit]
            data = []
            for row in paginated:
                # SQL Server TIME comes as time object; format as HH:MM:SS
                enter = row[5]
                exit_ = row[6]
                enter_str = enter.strftime("%H:%M:%S") if hasattr(enter, "strftime") and enter else (str(enter) if enter else None)
                exit_str = exit_.strftime("%H:%M:%S") if hasattr(exit_, "strftime") and exit_ else (str(exit_) if exit_ else None)
                data.append({
                    "hour_id": str(row[0]) if row[0] else "",
                    "office_id": str(row[1]) if row[1] else "",
                    "employee_id": str(row[2]) if row[2] else "",
                    "date": row[3].isoformat() if hasattr(row[3], "isoformat") else str(row[3]),
                    "hours": float(row[4]) if row[4] is not None else 0.0,
                    "enter_time": enter_str,
                    "exit_time": exit_str,
                    "office_name": str(row[7]).strip() if row[7] and len(row) > 7 else None,
                    "employee_number": str(row[8]).strip() if row[8] and len(row) > 8 else None,
                    "department_name": str(row[9]).strip() if row[9] and len(row) > 9 else None,
                    "function_name": str(row[10]).strip() if row[10] and len(row) > 10 else None,
                })
            return {"data": data, "total": total}
    except Exception as e:
        logger.exception("App DB hours list failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="App DB query failed",
        )


@router.get("/employees")
def get_employees(
    start_date: Optional[str] = Query(None, description="Filter by start date (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="Filter by end date (YYYY-MM-DD)"),
    active_as_of_date: Optional[str] = Query(
        None,
        description="If set, return employees active in service on this date (StartDate <= date AND (EndDate IS NULL OR EndDate > date)); same as dashboard 'active in service as of'.",
    ),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    active_only: bool = Query(False, description="If true, return only employees with Status = 'active' (current personnel)"),
    limit: int = Query(10, ge=1, le=100),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Read employees from workforce.Employees (app DB). L4a processes and returns to L3."""
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {**office_in_params}
            # Compliance: Vog, Bhv, SocialeHygiene, Sleutelhouder (all NVARCHAR(50))
            base_sql = (
                "SELECT e.SourceKey, e.StartDate, e.EndDate, e.Status, e.OfficeId, e.DepartmentId, e.AccountantNumber, "
                "d.Name AS DepartmentName, f.Name AS FunctionName, e.Vog, e.Bhv, e.SocialeHygiene, e.Sleutelhouder "
                "FROM workforce.Employees e "
                "LEFT JOIN workforce.Departments d ON d.DepartmentId = e.DepartmentId "
                "LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId WHERE 1=1"
            )
            base_sql += office_filter
            if active_as_of_date:
                # Same definition as dashboard stats "active in service as of [date]"
                base_sql += " AND e.StartDate <= :active_as_of_date AND (e.EndDate IS NULL OR e.EndDate > :active_as_of_date)"
                params["active_as_of_date"] = active_as_of_date
            else:
                if active_only:
                    base_sql += " AND e.Status = 'active'"
                if start_date:
                    base_sql += " AND e.StartDate >= :start_date"
                    params["start_date"] = start_date
                if end_date:
                    base_sql += " AND e.StartDate <= :end_date"
                    params["end_date"] = end_date
            base_sql += " ORDER BY e.StartDate DESC"
            r = db.execute(text(base_sql), params)
            rows = r.fetchall()
            total = len(rows)
            paginated = rows[offset : offset + limit]
            # Use row._mapping for name-based access when available (SQLAlchemy Row), else indices
            data = []
            for row in paginated:
                m = getattr(row, "_mapping", None) or {}
                def _v(key: str, idx: int):
                    val = m.get(key) if m else None
                    if val is None and not m:
                        val = row[idx] if len(row) > idx else None
                    return val
                start = _v("StartDate", 1)
                end = _v("EndDate", 2)
                personnel = _v("AccountantNumber", 6)
                dept_name = _v("DepartmentName", 7)
                func_name = _v("FunctionName", 8)
                vog_val = _v("Vog", 9)
                bhv_val = _v("Bhv", 10)
                sh_val = _v("SocialeHygiene", 11)
                sleutel_val = _v("Sleutelhouder", 12)
                data.append({
                    "id": str(_v("SourceKey", 0) or ""),
                    "start_date": start.isoformat() if hasattr(start, "isoformat") else str(start) if start else None,
                    "end_date": end.isoformat() if end and hasattr(end, "isoformat") else (str(end) if end else None),
                    "status": _v("Status", 3),
                    "office_id": str(_v("OfficeId", 4)) if _v("OfficeId", 4) else None,
                    "department_id": str(_v("DepartmentId", 5)) if _v("DepartmentId", 5) else None,
                    "personnel_number": str(personnel) if personnel is not None else None,
                    "accountant_number": str(personnel) if personnel is not None else None,
                    "department_name": str(dept_name) if dept_name else None,
                    "function": str(func_name) if func_name else None,
                    "vog": str(vog_val).strip() if vog_val is not None else None,
                    "bhv": str(bhv_val).strip() if bhv_val is not None else None,
                    "sociale_hygiene": str(sh_val).strip() if sh_val is not None else None,
                    "sleutelhouder": str(sleutel_val).strip() if sleutel_val is not None else None,
                })
            return {"data": data, "total": total}
    except Exception as e:
        logger.exception("App DB employees failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/departments")
def get_departments(
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Read departments from workforce.Departments with employee count (app DB). L4a processes and returns to L3."""
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}
    try:
        with get_app_db_session() as db:
            active_filter = "e.DepartmentId = d.DepartmentId AND (e.EndDate IS NULL OR e.EndDate > GETDATE())"
            if office_ids_list:
                oid_sql, oid_params = _in_clause_sql_and_params("oid", office_ids_list)
                sql = text(
                    f"SELECT d.DepartmentId, d.Name, d.OfficeId, (SELECT COUNT(*) FROM workforce.Employees e WHERE {active_filter}) AS employee_count "
                    f"FROM workforce.Departments d WHERE d.OfficeId {oid_sql} ORDER BY employee_count DESC"
                )
                r = db.execute(sql, oid_params)
            else:
                r = db.execute(
                    text(f"SELECT d.DepartmentId, d.Name, d.OfficeId, (SELECT COUNT(*) FROM workforce.Employees e WHERE {active_filter}) AS employee_count FROM workforce.Departments d ORDER BY employee_count DESC")
                )
            rows = r.fetchall()
            data = [
                {"id": str(row[0]), "name": row[1], "office_id": str(row[2]) if row[2] else None, "employee_count": row[3] or 0}
                for row in rows
            ]
            return {"data": data, "total": len(data)}
    except Exception as e:
        logger.exception("App DB departments failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/sickness")
def get_sickness(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    active_only: bool = Query(False, description="Only ongoing sickness"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Read sickness from workforce.Sickness overlapping period (app DB). L4a processes and returns to L3."""
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"period_start": start_date, "period_end": end_date, **office_in_params}
            if office_ids_list:
                sql = text(
                    "SELECT s.SicknessId, s.EmployeeId, s.StartDate, s.EndDate, s.Days, s.Hours, s.Type, s.TypeName, e.DepartmentId, s.OfficeId "
                    "FROM workforce.Sickness s INNER JOIN workforce.Employees e ON e.EmployeeId = s.EmployeeId "
                    "WHERE s.StartDate <= :period_end AND (s.EndDate IS NULL OR s.EndDate >= :period_start)" + office_filter
                )
            else:
                sql = text(
                    "SELECT s.SicknessId, s.EmployeeId, s.StartDate, s.EndDate, s.Days, s.Hours, s.Type, s.TypeName, e.DepartmentId, s.OfficeId "
                    "FROM workforce.Sickness s INNER JOIN workforce.Employees e ON e.EmployeeId = s.EmployeeId "
                    "WHERE s.StartDate <= :period_end AND (s.EndDate IS NULL OR s.EndDate >= :period_start)"
                )
            r = db.execute(sql, params)
            rows = r.fetchall()
            data = [
                {
                    "id": str(row[0]),
                    "employee_id": str(row[1]),
                    "start_date": row[2].isoformat() if hasattr(row[2], "isoformat") else str(row[2]),
                    "end_date": row[3].isoformat() if row[3] and hasattr(row[3], "isoformat") else (str(row[3]) if row[3] else None),
                    "days": row[4],
                    "hours": float(row[5]) if row[5] is not None else None,
                    "type": row[6],
                    "type_name": row[7],
                    "department_id": str(row[8]) if row[8] else None,
                    "office_id": str(row[9]) if row[9] else None,
                }
                for row in rows
            ]
            if active_only:
                data = [x for x in data if x.get("end_date") is None]
            return {"data": data, "total": len(data)}
    except Exception as e:
        logger.exception("App DB sickness failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/leave")
def get_leave(
    start_date: Optional[str] = Query(None, description="Start date filter (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="End date filter (YYYY-MM-DD)"),
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    status_filter: Optional[str] = Query(None, description="Filter by status: pending, approved, rejected"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Read leave from workforce.Leave overlapping period (app DB). L4a processes and returns to L3."""
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {**office_in_params}
            if start_date and end_date:
                where_clause = "l.StartDate <= :period_end AND (l.EndDate IS NULL OR l.EndDate >= :period_start)"
                params["period_start"] = start_date
                params["period_end"] = end_date
            else:
                where_clause = "1=1"
            if office_ids_list:
                oid_sql, oid_params = _in_clause_sql_and_params("oid", office_ids_list)
                params.update(oid_params)
                sql = text(
                    "SELECT l.LeaveId, l.EmployeeId, l.StartDate, l.EndDate, l.Days, l.Hours, l.Type, l.Status, e.DepartmentId, l.OfficeId "
                    "FROM workforce.Leave l INNER JOIN workforce.Employees e ON e.EmployeeId = l.EmployeeId "
                    "WHERE " + where_clause + " AND e.OfficeId " + oid_sql
                )
            else:
                sql = text(
                    "SELECT l.LeaveId, l.EmployeeId, l.StartDate, l.EndDate, l.Days, l.Hours, l.Type, l.Status, e.DepartmentId, l.OfficeId "
                    "FROM workforce.Leave l INNER JOIN workforce.Employees e ON e.EmployeeId = l.EmployeeId WHERE " + where_clause
                )
            r = db.execute(sql, params)
            rows = r.fetchall()
            data = []
            for row in rows:
                rec = {
                    "id": str(row[0]),
                    "employee_id": str(row[1]),
                    "start_date": row[2].isoformat() if hasattr(row[2], "isoformat") else str(row[2]),
                    "end_date": row[3].isoformat() if hasattr(row[3], "isoformat") else str(row[3]),
                    "days": float(row[4]) if row[4] is not None else None,
                    "hours": float(row[5]) if row[5] is not None else None,
                    "type": row[6],
                    "status": (row[7] or "pending").lower(),
                    "department_id": str(row[8]) if row[8] else None,
                    "office_id": str(row[9]) if row[9] else None,
                }
                if status_filter and rec["status"] != status_filter.lower():
                    continue
                data.append(rec)
            return {"data": data, "total": len(data)}
    except Exception as e:
        logger.exception("App DB leave failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


@router.get("/cumulative-balances")
def get_cumulative_balances(
    accountant_ids: Optional[str] = Query(None, description="Comma-separated Nostradamus office IDs for scope"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """
    Cumulative hour balances (TvT) per employee per period.
    Reads workforce.CumulativeBalances populated by L5d sync from Nostradamus element=cumulative.
    Returns all periods so the frontend can compute change/trend metrics.
    """
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"data": [], "total": 0}
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {**office_in_params}
            if office_ids_list:
                oid_sql, oid_params = _in_clause_sql_and_params("oid", office_ids_list)
                params.update(oid_params)
                scope_where = f"AND e.OfficeId {oid_sql}"
            else:
                scope_where = ""
            sql = text(f"""
                SELECT
                    cb.CumulativeBalanceId,
                    cb.EmployeeId,
                    e.OfficeId,
                    cb.Period,
                    cb.CummOverHours,
                    cb.CummHolidayHours,
                    cb.CummCompensationHours,
                    cur_o.Name AS OfficeName,
                    cur_o.AccountantId,
                    e.AccountantNumber AS PersonnelNumber
                FROM workforce.CumulativeBalances cb
                INNER JOIN workforce.Employees e ON e.EmployeeId = cb.EmployeeId
                INNER JOIN workforce.Offices cur_o ON cur_o.OfficeId = e.OfficeId
                WHERE e.Status = 'active'
                  AND (e.EndDate IS NULL OR e.EndDate > GETDATE())
                  {scope_where}
                ORDER BY cb.Period DESC, cur_o.Name, e.AccountantNumber
            """)
            rows = db.execute(sql, params).fetchall()
            data = []
            for row in rows:
                data.append({
                    "id": str(row[0]),
                    "employee_id": str(row[1]),
                    "office_id": str(row[2]),
                    "period": row[3],
                    "cumm_over_hours": float(row[4]) if row[4] is not None else 0.0,
                    "cumm_holiday_hours": float(row[5]) if row[5] is not None else 0.0,
                    "cumm_compensation_hours": float(row[6]) if row[6] is not None else 0.0,
                    "office_name": row[7],
                    "accountant_id": str(row[8]) if row[8] else None,
                    "personnel_number": str(row[9]) if row[9] else None,
                })
            return {"data": data, "total": len(data)}
    except Exception as e:
        logger.exception("App DB cumulative-balances failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")
