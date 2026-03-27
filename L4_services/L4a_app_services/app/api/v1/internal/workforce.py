"""
Workforce dashboard API endpoints.

Provides internal endpoints for L3 Gateway to fetch workforce data for dashboards.
Dashboard stats are computed asynchronously via the job queue; L3 polls the result endpoint.
"""

import json
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Optional, List
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas.workforce import (
    DashboardStatsResponse,
    DashboardStatsAcceptedResponse,
    DashboardStatsBody,
    EmployeeListResponse,
    EmployeeResponse,
    EmployeesQueryBody,
    EmployeeNameResolveRequest,
    EmployeeNameResolveResponse,
    EmployeeNameEntry,
    DepartmentListResponse,
    DepartmentResponse,
    WorkforceOfficeWithRegion,
    WorkforceOfficeListWithRegionResponse,
    SicknessListResponse,
    SicknessResponse,
    SicknessQueryBody,
    LeaveListResponse,
    LeaveResponse,
    LeaveQueryBody,
    PlanningListResponse,
    PlanningRecordResponse,
    WorkforceScopeBody,
    OfficeAnalyticsDescriptivesListResponse,
    OutOfHoursListResponse,
    OutOfHoursRecordResponse,
    ShiftsSummaryResponse,
    EmployeeHoursAnalyticsListResponse,
    EmployeeHoursAnalyticsResponse,
    StabilityResponse,
    HRDataIssueResponse,
    HRControlSummaryResponse,
    SummariesResponse,
    OfficeTurnoverSummary,
    PrognosisSummariesResponse,
    OfficePrognosisSummary,
)
from app.models.database.workforce import Office
from app.models.database.venue import VenueMapping, Venue
from app.models.database.budget_prognosis import BudgetPrognosis
from app.models.database.job_control import JobDefinition, JobRun
from app.integrations.l4b_client import get_l4b_client
from app.services.workforce.venue_scope_resolver import (
    resolve_venue_ids_to_nostradamus_office_ids,
    _office_hash,
)
from app.services.workforce.display_resolver import (
    resolve_office_names,
    resolve_employee_display_names,
)
from app.services.workforce.descriptives_service import build_descriptives
from app.services.job_control.asb_service import JobQueueService
from app.services.workforce.workforce_dashboard_service import WorkforceDashboardService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/workforce", tags=["workforce"])

# L4b connection errors → 503 with clear message; other errors → 500
try:
    import httpx
except ImportError:
    httpx = None  # type: ignore[assignment]


def _l4b_error_to_http(e: Exception, context: str = "data") -> HTTPException:
    """Convert exception from L4b call to HTTPException: 503 for connection errors, 500 otherwise."""
    if httpx is not None and isinstance(e, (httpx.ConnectError, httpx.NetworkError)):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Data Access service (L4b) unreachable. Check L4b is running and L4B_DATA_ACCESS_URL in L4a env.",
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Error fetching {context}: {str(e)}",
    )


def _require_l4b_client():
    """
    Return the L4b client or raise HTTP 503 with a clear message.
    Use this for synchronous workforce endpoints (employees, departments, sickness, leave, offices).
    Dashboard stats do not use this (they run in L5d worker which has its own L4b config).
    """
    client = get_l4b_client()
    if not client:
        logger.warning(
            "L4b client not available. Set L4B_DATA_ACCESS_URL and INTERNAL_S2S_SECRET in L4a environment "
            "(e.g. L4B_DATA_ACCESS_URL=http://localhost:8002) so workforce/employees, departments, sickness, leave can fetch from L4b."
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="L4b Data Access not configured. Set L4B_DATA_ACCESS_URL and INTERNAL_S2S_SECRET in L4a.",
        )
    return client


def _accountant_ids_for_scope(
    resolved_venue_ids: Optional[List[str]],
    resolved_office_id: Optional[str],
    had_scope_filter: bool,
) -> Optional[List[str]]:
    """Build accountant_ids for L4b app DB. None = all offices; [] = no offices (empty result). When had_scope_filter and resolved list is empty, return []."""
    ids = list(resolved_venue_ids) if resolved_venue_ids else []
    if resolved_office_id and (not ids or resolved_office_id not in ids):
        ids = ids + [resolved_office_id]
    if ids:
        return ids
    return [] if had_scope_filter else None

# Caps to avoid heavy requests and timeouts
MAX_DASHBOARD_DATE_RANGE_DAYS = 92
MAX_VENUE_IDS = 50
DASHBOARD_STATS_JOB_TYPE = "workforce.dashboard.stats"


def _cap_dashboard_params(
    start_date: date,
    end_date: date,
    venue_ids: Optional[List[str]],
) -> tuple[date, date, Optional[List[str]]]:
    """Apply max date range and max venue_ids; return (start_date, end_date, venue_ids)."""
    delta = (end_date - start_date).days
    if delta > MAX_DASHBOARD_DATE_RANGE_DAYS:
        end_date = start_date + timedelta(days=MAX_DASHBOARD_DATE_RANGE_DAYS)
        logger.warning(
            "dashboard/stats date range capped to %s days; end_date adjusted to %s",
            MAX_DASHBOARD_DATE_RANGE_DAYS,
            end_date,
        )
    if venue_ids and len(venue_ids) > MAX_VENUE_IDS:
        venue_ids = venue_ids[:MAX_VENUE_IDS]
        logger.warning(
            "dashboard/stats venue_ids capped to %s",
            MAX_VENUE_IDS,
        )
    return start_date, end_date, venue_ids


def _get_or_create_dashboard_stats_job_definition(db: Session) -> JobDefinition:
    """Get or create the job definition for workforce.dashboard.stats."""
    job_def = db.query(JobDefinition).filter(
        JobDefinition.job_type == DASHBOARD_STATS_JOB_TYPE,
    ).first()
    if job_def:
        return job_def
    now = datetime.now(timezone.utc)
    job_def = JobDefinition(
        job_definition_id=uuid4(),
        name="Workforce dashboard stats",
        job_type=DASHBOARD_STATS_JOB_TYPE,
        is_enabled=True,
        default_priority=0,
        timeout_seconds=300,
        max_attempts=2,
        default_queue_name="jobs-default",
        schema_version=1,
        description="Compute dashboard KPIs from L4b (async)",
        job_group="workforce",
        created_at=now,
        updated_at=now,
    )
    db.add(job_def)
    db.commit()
    db.refresh(job_def)
    logger.info("Created job definition for %s", DASHBOARD_STATS_JOB_TYPE)
    return job_def


async def _dashboard_stats_from_app_db(
    start_date: date,
    end_date: date,
    resolved_venue_ids: Optional[List[str]],
    resolved_office_id: Optional[str],
) -> DashboardStatsResponse:
    """Fetch dashboard stats from L4b app DB (workforce.* populated by L5d jobs)."""
    l4b = get_l4b_client()
    if not l4b:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="L4b Data Access not configured",
        )
    accountant_ids: Optional[List[str]] = list(resolved_venue_ids) if resolved_venue_ids else []
    if resolved_office_id and (not accountant_ids or resolved_office_id not in accountant_ids):
        accountant_ids = (accountant_ids or []) + [resolved_office_id]
    if not accountant_ids:
        accountant_ids = None  # all offices
    data = await l4b.fetch_appdb_workforce_dashboard_stats(
        start_date.isoformat(),
        end_date.isoformat(),
        accountant_ids,
    )
    return DashboardStatsResponse(**data)


@router.get("/dashboard/stats", response_model=DashboardStatsResponse)
async def get_dashboard_stats(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    country_codes: Optional[List[str]] = Query(None, description="Optional country codes filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> DashboardStatsResponse:
    """
    Dashboard statistics from app DB (workforce.*). L5d jobs populate the DB from Nostradamus via L4b.
    Data is read from L4b app DB routes; no Nostradamus call here.
    """
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    start_date, end_date, resolved_venue_ids = _cap_dashboard_params(
        start_date, end_date, resolved_venue_ids
    )
    try:
        return await _dashboard_stats_from_app_db(
            start_date, end_date, resolved_venue_ids, resolved_office_id
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Dashboard stats from L4b app DB failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to load dashboard stats from data access",
        )


@router.post("/dashboard/stats", response_model=DashboardStatsResponse)
async def post_dashboard_stats(
    body: DashboardStatsBody = Body(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> DashboardStatsResponse:
    """
    Same as GET but accepts body. Returns 200 with stats from app DB (workforce.*).
    """
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=body.venue_ids, office_id=body.office_id
    )
    start_date, end_date, resolved_venue_ids = _cap_dashboard_params(
        body.start_date, body.end_date, resolved_venue_ids
    )
    try:
        return await _dashboard_stats_from_app_db(
            start_date, end_date, resolved_venue_ids, resolved_office_id
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Dashboard stats from L4b app DB failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to load dashboard stats from data access",
        )


@router.get("/dashboard/stats/result/{job_run_id}", response_model=DashboardStatsResponse)
async def get_dashboard_stats_result(
    job_run_id: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """
    Poll for dashboard stats result. Returns 200 with stats when job succeeded, 202 when queued/running, 4xx when failed.
    """
    try:
        from uuid import UUID
        run_id = UUID(job_run_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid job_run_id")
    job_run = db.query(JobRun).filter(JobRun.job_run_id == run_id).first()
    if not job_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job run not found")
    if job_run.status == "succeeded":
        if not job_run.result_summary_json:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Job succeeded but no result stored",
            )
        try:
            data = json.loads(job_run.result_summary_json)
        except json.JSONDecodeError as e:
            logger.warning("Invalid result_summary_json for job_run_id=%s: %s", job_run_id, e)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Invalid result format",
            )
        return DashboardStatsResponse(**data)
    if job_run.status in ("queued", "running"):
        return JSONResponse(
            status_code=status.HTTP_202_ACCEPTED,
            content={"status": job_run.status, "detail": "computing"},
        )
    # failed or cancelled
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail=job_run.error_message or f"Job {job_run.status}",
    )


@router.get("/employees", response_model=EmployeeListResponse)
async def get_employees(
    start_date: Optional[date] = Query(None, description="Filter by start date (YYYY-MM-DD)"),
    end_date: Optional[date] = Query(None, description="Filter by end date (YYYY-MM-DD)"),
    active_only: bool = Query(False, description="If true, return only active employees (current personnel)"),
    limit: int = Query(10, ge=1, le=500, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    country_codes: Optional[List[str]] = Query(None, description="Optional country codes filter"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeListResponse:
    """
    Get list of employees from app DB (workforce.Employees via L4b). venue_ids are decoded to accountant_ids for scope.
    Use active_only=True for current personnel analysis (no date filter).
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        staff_data = await l4b_client.fetch_appdb_workforce_employees(
            start_date=start_date.isoformat() if start_date else None,
            end_date=end_date.isoformat() if end_date else None,
            accountant_ids=accountant_ids,
            active_only=active_only,
            limit=limit,
            offset=offset,
        )
        employees = staff_data.get("data", [])
        total = staff_data.get("total", len(employees))
        # App DB does not store names; department_name is on each row. Build lookup for response.
        dept_id_to_name = {}
        for e in employees:
            did = str(e.get("department_id") or "")
            if did:
                dept_id_to_name[did] = e.get("department_name") or ""
        paginated = employees

        # De-hash: resolve office UUIDs to display names for "Name / Venue" column (per SAD)
        office_ids = [str(e.get("card_office") or e.get("office_id", "")) for e in paginated if (e.get("card_office") or e.get("office_id"))]
        office_names = resolve_office_names(db, office_ids) if office_ids else {}

        # Transform to response format (include department_name, office_name, function, personnel_number)
        employee_responses = []
        for e in paginated:
            dept_id = str(e.get("card_department") or e.get("department_id", ""))
            oid = str(e.get("card_office") or e.get("office_id", ""))
            employee_responses.append(
                EmployeeResponse(
                    id=str(e.get("card_id") or e.get("id", "")),
                    first_name=e.get("card_first_name") or e.get("first_name"),
                    insertion=e.get("card_insertion") or e.get("insertion"),
                    last_name=e.get("card_last_name") or e.get("last_name"),
                    start_date=e.get("card_start_date") or e.get("start_date"),
                    status="active" if not (e.get("card_end_date") or e.get("end_date")) else "inactive",
                    office_id=oid or None,
                    office_name=office_names.get(oid.lower()) if oid else None,
                    department_id=dept_id or None,
                    department_name=dept_id_to_name.get(dept_id) or e.get("department_name") or None,
                    function=e.get("function") or e.get("card_function") or e.get("function_id") or e.get("functie_id"),
                    personnel_number=e.get("card_accountant_number") or e.get("card_clock_number") or e.get("accountant_number") or e.get("personnel_number"),
                    vog=e.get("vog"),
                    vog_date=e.get("vog_date"),
                    bhv=e.get("bhv"),
                    sociale_hygiene=e.get("sociale_hygiene"),
                    sleutelhouder=e.get("sleutelhouder"),
                )
            )

        return EmployeeListResponse(employees=employee_responses, total=total)
    except Exception as e:
        logger.error(f"Error fetching employees: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "employees")


@router.post("/employees", response_model=EmployeeListResponse)
async def post_employees(
    body: EmployeesQueryBody = Body(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeListResponse:
    """Same as GET /employees but body for venue_ids. Data from app DB via L4b."""
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=body.venue_ids, office_id=body.office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(body.venue_ids or body.office_id)
        )
        l4b_client = _require_l4b_client()
        staff_data = await l4b_client.fetch_appdb_workforce_employees(
            start_date=body.start_date.isoformat() if body.start_date and not body.active_as_of_date else None,
            end_date=body.end_date.isoformat() if body.end_date and not body.active_as_of_date else None,
            active_as_of_date=body.active_as_of_date.isoformat() if body.active_as_of_date else None,
            accountant_ids=accountant_ids,
            active_only=body.active_only if not body.active_as_of_date else False,
            limit=body.limit,
            offset=body.offset,
        )
        employees = staff_data.get("data", [])
        total = staff_data.get("total", len(employees))
        dept_id_to_name = {str(e.get("department_id") or ""): (e.get("department_name") or "") for e in employees if e.get("department_id")}
        office_ids = [str(e.get("card_office") or e.get("office_id", "")) for e in employees if (e.get("card_office") or e.get("office_id"))]
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        employee_responses = []
        for e in employees:
            dept_id = str(e.get("card_department") or e.get("department_id", ""))
            oid = str(e.get("card_office") or e.get("office_id", ""))
            employee_responses.append(
                EmployeeResponse(
                    id=str(e.get("card_id") or e.get("id", "")),
                    first_name=e.get("card_first_name") or e.get("first_name"),
                    insertion=e.get("card_insertion") or e.get("insertion"),
                    last_name=e.get("card_last_name") or e.get("last_name"),
                    start_date=e.get("card_start_date") or e.get("start_date"),
                    status="active" if not (e.get("card_end_date") or e.get("end_date")) else "inactive",
                    office_id=oid or None,
                    office_name=office_names.get(oid.lower()) if oid else None,
                    department_id=dept_id or None,
                    department_name=dept_id_to_name.get(dept_id) or e.get("department_name") or None,
                    function=e.get("function") or e.get("card_function") or e.get("function_id") or e.get("functie_id"),
                    personnel_number=e.get("card_accountant_number") or e.get("card_clock_number") or e.get("accountant_number") or e.get("personnel_number"),
                    vog=e.get("vog"),
                    vog_date=e.get("vog_date"),
                    bhv=e.get("bhv"),
                    sociale_hygiene=e.get("sociale_hygiene"),
                    sleutelhouder=e.get("sleutelhouder"),
                )
            )
        return EmployeeListResponse(employees=employee_responses, total=total)
    except Exception as e:
        logger.error(f"Error fetching employees: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "employees")


@router.get("/departments", response_model=DepartmentListResponse)
async def get_departments(
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    country_codes: Optional[List[str]] = Query(None, description="Optional country codes filter"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> DepartmentListResponse:
    """
    Get list of departments with employee counts from app DB (workforce.Departments via L4b).
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        departments_data = await l4b_client.fetch_appdb_workforce_departments(accountant_ids=accountant_ids)
        departments = departments_data.get("data", [])
        # De-hash: resolve internal office UUIDs to display names for frontend (per SAD)
        office_ids = [str(d.get("office_id", "")) for d in departments if d.get("office_id")]
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        department_responses = [
            DepartmentResponse(
                id=str(d.get("id", "")),
                name=d.get("name", ""),
                office_id=str(d.get("office_id", "")),
                office_name=office_names.get(str(d.get("office_id", "")).lower()) or None,
                employee_count=d.get("employee_count", 0),
            )
            for d in departments
        ]
        department_responses.sort(key=lambda d: d.employee_count, reverse=True)
        return DepartmentListResponse(departments=department_responses, total=len(department_responses))
    except Exception as e:
        logger.error(f"Error fetching departments: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "departments")


@router.post("/departments", response_model=DepartmentListResponse)
async def post_departments(
    body: WorkforceScopeBody = Body(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> DepartmentListResponse:
    """Same as GET /departments but body for venue_ids. Data from app DB via L4b."""
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=body.venue_ids, office_id=body.office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(body.venue_ids or body.office_id)
        )
        l4b_client = _require_l4b_client()
        departments_data = await l4b_client.fetch_appdb_workforce_departments(accountant_ids=accountant_ids)
        departments = departments_data.get("data", [])
        # De-hash: resolve internal office UUIDs to display names for frontend (per SAD)
        office_ids = [str(d.get("office_id", "")) for d in departments if d.get("office_id")]
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        department_responses = [
            DepartmentResponse(
                id=str(d.get("id", "")),
                name=d.get("name", ""),
                office_id=str(d.get("office_id", "")),
                office_name=office_names.get(str(d.get("office_id", "")).lower()) or None,
                employee_count=d.get("employee_count", 0),
            )
            for d in departments
        ]
        department_responses.sort(key=lambda d: d.employee_count, reverse=True)
        return DepartmentListResponse(departments=department_responses, total=len(department_responses))
    except Exception as e:
        logger.error(f"Error fetching departments: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "departments")


def _get_offices_with_region(
    db: Session, resolved_accountant_ids: List[str], source_system: str = "nostradamus"
) -> List[WorkforceOfficeWithRegion]:
    """Build list of offices with name and region for the given accountant IDs."""
    if not resolved_accountant_ids:
        return []
    aid_set = set(resolved_accountant_ids)
    offices_by_id = {}
    for o in (
        db.query(Office)
        .filter(Office.source_system == source_system, Office.accountant_id.isnot(None))
        .all()
    ):
        aid = str(o.accountant_id or "").strip()
        if aid in aid_set:
            offices_by_id[aid] = o
    # Build source identifier -> region from VenueMapping + Venue.
    # Accept hash and non-hash mapping formats to avoid "Unknown" regions when
    # legacy mappings use raw/source IDs instead of hashed accountant IDs.
    from sqlalchemy.orm import joinedload

    hashes = [_office_hash(aid) for aid in resolved_accountant_ids]
    source_keys = []
    for aid in resolved_accountant_ids:
        office = offices_by_id.get(aid)
        sk = (office.source_key or "").strip() if office else ""
        if sk:
            source_keys.append(sk)

    mapping_lookup_ids = set(hashes)
    mapping_lookup_ids.update(resolved_accountant_ids)
    mapping_lookup_ids.update(source_keys)

    mappings = (
        db.query(VenueMapping)
        .filter(
            VenueMapping.source_system == source_system,
            VenueMapping.source_venue_id.in_(mapping_lookup_ids),
        )
        .options(joinedload(VenueMapping.venue))
        .all()
    )
    source_id_to_region = {}
    for m in mappings:
        if m.venue:
            source_id_to_region[m.source_venue_id] = m.venue.region

    result = []
    for aid in resolved_accountant_ids:
        office = offices_by_id.get(aid)
        name = (office.name or aid) if office else aid
        source_key = (office.source_key or "").strip() if office else ""
        region = (
            source_id_to_region.get(_office_hash(aid))
            or source_id_to_region.get(aid)
            or (source_id_to_region.get(source_key) if source_key else None)
        )
        result.append(
            WorkforceOfficeWithRegion(office_id=aid, name=name, region=region)
        )
    return result


@router.get("/offices", response_model=WorkforceOfficeListWithRegionResponse)
async def get_offices(
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional single office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> WorkforceOfficeListWithRegionResponse:
    """
    Get list of offices in scope with name and region (for dashboard grouping).
    Same venue_ids resolution as other workforce endpoints.
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = list(resolved_venue_ids) if resolved_venue_ids else []
        if resolved_office_id and resolved_office_id not in accountant_ids:
            accountant_ids.append(resolved_office_id)
        offices = _get_offices_with_region(db, accountant_ids)
        return WorkforceOfficeListWithRegionResponse(offices=offices, total=len(offices))
    except Exception as e:
        logger.error(f"Error fetching workforce offices: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "offices")


@router.post("/offices", response_model=WorkforceOfficeListWithRegionResponse)
async def post_offices(
    body: WorkforceScopeBody = Body(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> WorkforceOfficeListWithRegionResponse:
    """Same as GET /offices but body for venue_ids (avoids long URL)."""
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=body.venue_ids, office_id=body.office_id
        )
        accountant_ids = list(resolved_venue_ids) if resolved_venue_ids else []
        if resolved_office_id and resolved_office_id not in accountant_ids:
            accountant_ids.append(resolved_office_id)
        offices = _get_offices_with_region(db, accountant_ids)
        return WorkforceOfficeListWithRegionResponse(offices=offices, total=len(offices))
    except Exception as e:
        logger.error(f"Error fetching workforce offices: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "offices")


@router.get("/sickness", response_model=SicknessListResponse)
async def get_sickness(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    active_only: bool = Query(False, description="Only return active (ongoing) sickness records"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    country_codes: Optional[List[str]] = Query(None, description="Optional country codes filter"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SicknessListResponse:
    """
    Get list of sickness records from app DB (workforce.Sickness via L4b).
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        sickness_data = await l4b_client.fetch_appdb_workforce_sickness(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
            active_only=active_only,
        )
        sickness_records = sickness_data.get("data", [])
        # De-hash: resolve employee and office UUIDs to display names for frontend (per SAD)
        employee_ids = [str(s.get("employee_id", "")) for s in sickness_records if s.get("employee_id")]
        office_ids = [str(s.get("office_id", "")) for s in sickness_records if s.get("office_id")]
        employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        sickness_responses = [
            SicknessResponse(
                id=str(s.get("id", "")),
                employee_id=str(s.get("employee_id", "")),
                employee_display_name=employee_names.get(str(s.get("employee_id", "")).lower()) if s.get("employee_id") else None,
                start_date=s.get("start_date", ""),
                end_date=s.get("end_date"),
                days=s.get("days"),
                hours=s.get("hours"),
                type=s.get("type"),
                type_name=s.get("type_name"),
                department_id=s.get("department_id"),
                office_id=s.get("office_id"),
                office_name=office_names.get(str(s.get("office_id", "")).lower()) if s.get("office_id") else None,
            )
            for s in sickness_records
        ]
        return SicknessListResponse(sickness=sickness_responses, total=len(sickness_responses))
    except Exception as e:
        logger.error(f"Error fetching sickness: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "sickness")


@router.post("/sickness", response_model=SicknessListResponse)
async def post_sickness(
    body: SicknessQueryBody = Body(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SicknessListResponse:
    """Same as GET /sickness but body for venue_ids. Data from app DB via L4b."""
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=body.venue_ids, office_id=body.office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(body.venue_ids or body.office_id)
        )
        l4b_client = _require_l4b_client()
        sickness_data = await l4b_client.fetch_appdb_workforce_sickness(
            start_date=body.start_date.isoformat(),
            end_date=body.end_date.isoformat(),
            accountant_ids=accountant_ids,
            active_only=body.active_only,
        )
        sickness_records = sickness_data.get("data", [])
        # De-hash: resolve employee and office UUIDs to display names for frontend (per SAD)
        employee_ids = [str(s.get("employee_id", "")) for s in sickness_records if s.get("employee_id")]
        office_ids = [str(s.get("office_id", "")) for s in sickness_records if s.get("office_id")]
        employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        sickness_responses = [
            SicknessResponse(
                id=str(s.get("id", "")),
                employee_id=str(s.get("employee_id", "")),
                employee_display_name=employee_names.get(str(s.get("employee_id", "")).lower()) if s.get("employee_id") else None,
                start_date=s.get("start_date", ""),
                end_date=s.get("end_date"),
                days=s.get("days"),
                hours=s.get("hours"),
                type=s.get("type"),
                type_name=s.get("type_name"),
                department_id=s.get("department_id"),
                office_id=s.get("office_id"),
                office_name=office_names.get(str(s.get("office_id", "")).lower()) if s.get("office_id") else None,
            )
            for s in sickness_records
        ]
        return SicknessListResponse(sickness=sickness_responses, total=len(sickness_responses))
    except Exception as e:
        logger.error(f"Error fetching sickness: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "sickness")


@router.get("/leave", response_model=LeaveListResponse)
async def get_leave(
    start_date: Optional[date] = Query(None, description="Start date filter (YYYY-MM-DD)"),
    end_date: Optional[date] = Query(None, description="End date filter (YYYY-MM-DD)"),
    status: Optional[str] = Query(None, description="Filter by status: 'pending', 'approved', 'rejected'"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    country_codes: Optional[List[str]] = Query(None, description="Optional country codes filter"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> LeaveListResponse:
    """
    Get list of leave records from app DB (workforce.Leave via L4b).
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        leave_data = await l4b_client.fetch_appdb_workforce_leave(
            start_date=start_date.isoformat() if start_date else None,
            end_date=end_date.isoformat() if end_date else None,
            accountant_ids=accountant_ids,
            status_filter=status,
        )
        leave_records = leave_data.get("data", [])
        # De-hash: resolve employee and office UUIDs to display names for frontend (per SAD)
        employee_ids = [str(l.get("employee_id", "")) for l in leave_records if l.get("employee_id")]
        office_ids = [str(l.get("office_id", "")) for l in leave_records if l.get("office_id")]
        employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        leave_responses = [
            LeaveResponse(
                id=str(l.get("id", "")),
                employee_id=str(l.get("employee_id", "")),
                employee_display_name=employee_names.get(str(l.get("employee_id", "")).lower()) if l.get("employee_id") else None,
                start_date=l.get("start_date", ""),
                end_date=l.get("end_date"),
                days=l.get("days"),
                hours=l.get("hours"),
                type=str(l.get("type")) if l.get("type") is not None else None,
                status=(l.get("status") or "pending").lower(),
                department_id=l.get("department_id"),
                office_id=l.get("office_id"),
                office_name=office_names.get(str(l.get("office_id", "")).lower()) if l.get("office_id") else None,
            )
            for l in leave_records
        ]
        return LeaveListResponse(leave=leave_responses, total=len(leave_responses))
    except Exception as e:
        logger.error(f"Error fetching leave: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "leave")


@router.post("/leave", response_model=LeaveListResponse)
async def post_leave(
    body: LeaveQueryBody = Body(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> LeaveListResponse:
    """Same as GET /leave but body for venue_ids. Data from app DB via L4b."""
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=body.venue_ids, office_id=body.office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(body.venue_ids or body.office_id)
        )
        l4b_client = _require_l4b_client()
        leave_data = await l4b_client.fetch_appdb_workforce_leave(
            start_date=body.start_date.isoformat() if body.start_date else None,
            end_date=body.end_date.isoformat() if body.end_date else None,
            accountant_ids=accountant_ids,
            status_filter=body.status,
        )
        leave_records = leave_data.get("data", [])
        # De-hash: resolve employee and office UUIDs to display names for frontend (per SAD)
        employee_ids = [str(l.get("employee_id", "")) for l in leave_records if l.get("employee_id")]
        office_ids = [str(l.get("office_id", "")) for l in leave_records if l.get("office_id")]
        employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
        office_names = resolve_office_names(db, office_ids) if office_ids else {}
        leave_responses = [
            LeaveResponse(
                id=str(l.get("id", "")),
                employee_id=str(l.get("employee_id", "")),
                employee_display_name=employee_names.get(str(l.get("employee_id", "")).lower()) if l.get("employee_id") else None,
                start_date=l.get("start_date", ""),
                end_date=l.get("end_date"),
                days=l.get("days"),
                hours=l.get("hours"),
                type=str(l.get("type")) if l.get("type") is not None else None,
                status=(l.get("status") or "pending").lower(),
                department_id=l.get("department_id"),
                office_id=l.get("office_id"),
                office_name=office_names.get(str(l.get("office_id", "")).lower()) if l.get("office_id") else None,
            )
            for l in leave_records
        ]
        return LeaveListResponse(leave=leave_responses, total=len(leave_responses))
    except Exception as e:
        logger.error(f"Error fetching leave: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "leave")


@router.get("/planning", response_model=PlanningListResponse)
async def get_planning(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PlanningListResponse:
    """
    Planning records for roster coverage calculations in compliance (days without BHV/SH).
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return PlanningListResponse(planning=[], total=0)
    try:
        l4b_client = _require_l4b_client()
        payload = await l4b_client.fetch_appdb_workforce_planning(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
            limit=5000,
        )
        rows = payload.get("data", []) if isinstance(payload, dict) else []
        planning = [
            PlanningRecordResponse(
                source_key=str(r.get("source_key", "")),
                office_id=str(r.get("office_accountant_id") or r.get("office_id") or ""),
                office_name=str(r.get("office_name", "")) if r.get("office_name") else None,
                employee_id=str(r.get("employee_source_key") or r.get("employee_id") or ""),
                date=str(r.get("date", "")),
                start_time=str(r.get("start_time")) if r.get("start_time") else None,
                end_time=str(r.get("end_time")) if r.get("end_time") else None,
                hours=float(r.get("hours")) if r.get("hours") is not None else None,
            )
            for r in rows
            if r.get("date") is not None
        ]
        return PlanningListResponse(planning=planning, total=len(planning))
    except Exception as e:
        logger.error(f"Error fetching planning: {e}", exc_info=True)
        raise _l4b_error_to_http(e, "planning")


# Descriptives analytics (out-of-hours, shifts summary) — same scope as other workforce endpoints
@router.get("/analytics/offices", response_model=OfficeAnalyticsDescriptivesListResponse)
async def get_descriptives_offices(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> OfficeAnalyticsDescriptivesListResponse:
    """
    Office-level analytics for descriptives: total worked hours, out-of-hours count/%, avg hours/employee.
    Data from workforce.Hours via L4b (09:00-18:00 = opening hours).
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return OfficeAnalyticsDescriptivesListResponse(offices=[], total=0)
    l4b_client = _require_l4b_client()
    hours_payload = await l4b_client.fetch_appdb_workforce_hours(
        start_date=start_date.isoformat(),
        end_date=end_date.isoformat(),
        accountant_ids=accountant_ids,
        limit=5000,
    )
    hours_data = hours_payload.get("data", [])
    office_ids = list({str(h.get("office_id") or "") for h in hours_data if h.get("office_id")})
    employee_ids = list({str(h.get("employee_id") or "") for h in hours_data if h.get("employee_id")})
    office_names = resolve_office_names(db, office_ids) if office_ids else {}
    employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
    office_analytics, _, _, _ = build_descriptives(
        hours_data, office_names, employee_names,
        start_date.isoformat(), end_date.isoformat(),
    )
    return OfficeAnalyticsDescriptivesListResponse(offices=office_analytics, total=len(office_analytics))


@router.get("/analytics/summaries", response_model=SummariesResponse)
async def get_analytics_summaries(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SummariesResponse:
    """
    Per-office total revenue/turnover from app DB workforce.Summaries (for productivity page).
    Data flow: Nostradamus -> L5d summaries job -> database -> this endpoint. Dashboard does not call Nostradamus API.
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return SummariesResponse(summaries=[])
    l4b_client = _require_l4b_client()
    try:
        data = await l4b_client.fetch_appdb_workforce_summaries(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
    except Exception as e:
        logger.warning("L4b appdb summaries fetch failed: %s", e)
        return SummariesResponse(summaries=[])
    summaries = [
        OfficeTurnoverSummary(office_id=row["office_id"], total_turnover=float(row["total_turnover"]))
        for row in data
    ]
    return SummariesResponse(summaries=summaries)


@router.get("/analytics/prognosis-summaries", response_model=PrognosisSummariesResponse)
async def get_analytics_prognosis_summaries(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PrognosisSummariesResponse:
    """
    Per-office total prognosis revenue from app DB workforce.Prognosis (for productivity benchmark: actual/prognosis).
    Data is populated by L5d prognosis sync job.
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return PrognosisSummariesResponse(summaries=[])
    l4b_client = _require_l4b_client()
    try:
        data = await l4b_client.fetch_appdb_workforce_prognosis_summaries(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
    except Exception as e:
        logger.warning("L4b appdb prognosis summaries fetch failed: %s", e)
        return PrognosisSummariesResponse(summaries=[])
    summaries = [
        OfficePrognosisSummary(office_id=row["office_id"], total_prognosis_turnover=float(row["total_prognosis_turnover"]))
        for row in data
    ]
    return PrognosisSummariesResponse(summaries=summaries)


# ---------------------------------------------------------------------------
# Daily batch endpoints — single call returns per-date × per-office data
# ---------------------------------------------------------------------------

@router.get("/analytics/summaries/daily")
async def get_analytics_summaries_daily(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Per-office, per-date revenue — batch variant (avoids N+1 round-trips)."""
    start_date, end_date, venue_ids = _cap_dashboard_params(start_date, end_date, venue_ids)
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return []
    l4b_client = _require_l4b_client()
    try:
        return await l4b_client.fetch_appdb_workforce_summaries_daily(
            start_date=start_date.isoformat(), end_date=end_date.isoformat(), accountant_ids=accountant_ids,
        )
    except Exception as e:
        logger.warning("L4b daily summaries fetch failed: %s", e)
        return []


@router.get("/analytics/prognosis-summaries/daily")
async def get_analytics_prognosis_summaries_daily(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Per-office, per-date prognosis turnover — batch variant."""
    start_date, end_date, venue_ids = _cap_dashboard_params(start_date, end_date, venue_ids)
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return []
    l4b_client = _require_l4b_client()
    try:
        return await l4b_client.fetch_appdb_workforce_prognosis_summaries_daily(
            start_date=start_date.isoformat(), end_date=end_date.isoformat(), accountant_ids=accountant_ids,
        )
    except Exception as e:
        logger.warning("L4b daily prognosis summaries fetch failed: %s", e)
        return []


@router.get("/planning-deployment/daily")
async def get_planning_deployment_daily(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Per-office, per-date planning deployment — batch variant."""
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        return await l4b_client.fetch_appdb_workforce_planning_deployment_daily(
            start_date=start_date.isoformat(), end_date=end_date.isoformat(), accountant_ids=accountant_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching planning-deployment/daily: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "planning-deployment/daily")


@router.get("/analytics/actual-personnel-costs/daily")
async def get_actual_personnel_costs_daily(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Per-office, per-date actual costs & worked hours — batch variant."""
    try:
        start_date, end_date, venue_ids = _cap_dashboard_params(start_date, end_date, venue_ids)
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        if accountant_ids is not None and len(accountant_ids) == 0:
            return []
        l4b_client = _require_l4b_client()
        return await l4b_client.fetch_appdb_workforce_actual_personnel_costs_daily(
            start_date=start_date.isoformat(), end_date=end_date.isoformat(), accountant_ids=accountant_ids,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching actual-personnel-costs/daily: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "analytics/actual-personnel-costs/daily")


@router.get("/analytics/out-of-hours", response_model=OutOfHoursListResponse)
async def get_descriptives_out_of_hours(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> OutOfHoursListResponse:
    """
    Records where shift started before 09:00 or ended after 18:00 (descriptives).
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return OutOfHoursListResponse(records=[], total=0)
    l4b_client = _require_l4b_client()
    hours_payload = await l4b_client.fetch_appdb_workforce_hours(
        start_date=start_date.isoformat(),
        end_date=end_date.isoformat(),
        accountant_ids=accountant_ids,
        limit=5000,
    )
    hours_data = hours_payload.get("data", [])
    office_ids = list({str(h.get("office_id") or "") for h in hours_data if h.get("office_id")})
    employee_ids = list({str(h.get("employee_id") or "") for h in hours_data if h.get("employee_id")})
    office_names = resolve_office_names(db, office_ids) if office_ids else {}
    employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
    _, out_of_hours_records, _, _ = build_descriptives(
        hours_data, office_names, employee_names,
        start_date.isoformat(), end_date.isoformat(),
    )
    return OutOfHoursListResponse(
        records=[OutOfHoursRecordResponse(**r) for r in out_of_hours_records],
        total=len(out_of_hours_records),
    )


@router.get("/analytics/employee-hours", response_model=EmployeeHoursAnalyticsListResponse)
async def get_descriptives_employee_hours(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeHoursAnalyticsListResponse:
    """
    Per-employee total hours and out-of-hours activity in the selected date range.
    Used by descriptives to flag unusual workloads and frequent outside-opening registrations.
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return EmployeeHoursAnalyticsListResponse(employees=[], total=0)
    l4b_client = _require_l4b_client()
    hours_payload = await l4b_client.fetch_appdb_workforce_hours(
        start_date=start_date.isoformat(),
        end_date=end_date.isoformat(),
        accountant_ids=accountant_ids,
        limit=5000,
    )
    hours_data = hours_payload.get("data", [])
    office_ids = list({str(h.get("office_id") or "") for h in hours_data if h.get("office_id")})
    employee_ids = list({str(h.get("employee_id") or "") for h in hours_data if h.get("employee_id")})
    office_names = resolve_office_names(db, office_ids) if office_ids else {}
    employee_names = resolve_employee_display_names(db, employee_ids) if employee_ids else {}
    _, _, _, employee_analytics = build_descriptives(
        hours_data, office_names, employee_names,
        start_date.isoformat(), end_date.isoformat(),
    )
    return EmployeeHoursAnalyticsListResponse(
        employees=[EmployeeHoursAnalyticsResponse(**r) for r in employee_analytics],
        total=len(employee_analytics),
    )


@router.get("/analytics/shifts-summary", response_model=ShiftsSummaryResponse)
async def get_descriptives_shifts_summary(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ShiftsSummaryResponse:
    """
    Total shifts (hours records) and total hours in date range (descriptives).
    """
    start_date, end_date, venue_ids = _cap_dashboard_params(
        start_date, end_date, venue_ids
    )
    resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_ids, office_id=office_id
    )
    accountant_ids = _accountant_ids_for_scope(
        resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
    )
    if accountant_ids is not None and len(accountant_ids) == 0:
        return ShiftsSummaryResponse(total_shifts=0, total_hours=0.0, date_range={"start": start_date.isoformat(), "end": end_date.isoformat()})
    l4b_client = _require_l4b_client()
    hours_payload = await l4b_client.fetch_appdb_workforce_hours(
        start_date=start_date.isoformat(),
        end_date=end_date.isoformat(),
        accountant_ids=accountant_ids,
        limit=5000,
    )
    hours_data = hours_payload.get("data", [])
    _, _, shifts_summary, _ = build_descriptives(
        hours_data, {}, {},
        start_date.isoformat(), end_date.isoformat(),
    )
    return ShiftsSummaryResponse(**shifts_summary)


@router.get("/planning-deployment")
async def get_planning_deployment(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """
    Planning & Deployment analytics: planned vs worked hours per office.
    Data from workforce.Planning and workforce.Hours via L4b (populated by L5d sync).
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        offices = await l4b_client.fetch_appdb_workforce_planning_deployment(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
        return offices
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching planning-deployment: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "planning-deployment")


@router.get("/analytics/actual-personnel-costs")
async def get_actual_personnel_costs(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """
    Actual personnel costs per office: SUM(worked_hours * hourly_salary).
    Returns dict keyed by accountant_id for frontend matching.
    """
    try:
        start_date, end_date, venue_ids = _cap_dashboard_params(start_date, end_date, venue_ids)
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        if accountant_ids is not None and len(accountant_ids) == 0:
            return {"actual_personnel_costs": {}}
        l4b_client = _require_l4b_client()
        rows = await l4b_client.fetch_appdb_workforce_actual_personnel_costs(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
        costs_result: dict[str, float] = {}
        hours_result: dict[str, dict] = {}
        for row in rows:
            key = str(row.get("accountant_id") or row.get("office_id") or "")
            costs_result[key] = float(row.get("actual_personnel_costs", 0))
            hours_result[key] = {
                "total": float(row.get("actual_worked_hours", 0)),
                "stagiaire": float(row.get("stagiaire_hours", 0)),
                "sick": float(row.get("sick_hours", 0)),
                "leave": float(row.get("leave_hours", 0)),
                "adjusted": float(row.get("adjusted_worked_hours", 0)),
            }
        return {"actual_personnel_costs": costs_result, "actual_worked_hours": hours_result}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching analytics/actual-personnel-costs: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "analytics/actual-personnel-costs")


@router.get("/analytics/stability", response_model=StabilityResponse)
async def get_analytics_stability(
    start_date: date = Query(..., description="Start of period (YYYY-MM-DD) for churn measurement"),
    end_date: date = Query(..., description="End of period (YYYY-MM-DD); reference for active/sickness"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """
    Personnel stability: churn = (left in period / avg employees) x 100 over [start_date, end_date].
    Data from L4b (workforce.Employees, workforce.Sickness).
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        data = await l4b_client.fetch_appdb_workforce_stability(
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
        return data
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching analytics/stability: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "analytics/stability")


@router.get("/analytics/hr-issues", response_model=List[HRDataIssueResponse])
async def get_analytics_hr_issues(
    end_date: date = Query(..., description="Reference date (YYYY-MM-DD) for active employees"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """
    HR data quality issues for active employees as of end_date.
    Data from L4b (workforce.Employees). Scoped by venue/office.
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        data = await l4b_client.fetch_appdb_workforce_hr_issues(
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
        return [HRDataIssueResponse(**item) for item in data]
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching analytics/hr-issues: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "analytics/hr-issues")


@router.get("/analytics/hr-control-summary", response_model=List[HRControlSummaryResponse])
async def get_analytics_hr_control_summary(
    end_date: date = Query(..., description="Reference date (YYYY-MM-DD) for active employees"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """
    Per-office HR data completeness (Administration & HR pillar).
    Data from L4b. Scoped by venue/office.
    """
    try:
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )
        l4b_client = _require_l4b_client()
        data = await l4b_client.fetch_appdb_workforce_hr_control_summary(
            end_date=end_date.isoformat(),
            accountant_ids=accountant_ids,
        )
        return [HRControlSummaryResponse(**item) for item in data]
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching analytics/hr-control-summary: %s", e, exc_info=True)
        raise _l4b_error_to_http(e, "analytics/hr-control-summary")


# ---------------------------------------------------------------------------
# Budget Prognosis (from Excel upload, stored in workforce.BudgetPrognosis)
# ---------------------------------------------------------------------------

@router.get("/analytics/budget-prognosis")
async def get_budget_prognosis(
    start_date: date = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: date = Query(..., description="End date (YYYY-MM-DD)"),
    venue_ids: Optional[List[str]] = Query(None, description="Optional venue IDs filter (hashes from L3)"),
    office_id: Optional[str] = Query(None, description="Optional office ID filter"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Per-office budget hours and personnel costs from manually uploaded Excel data."""
    try:
        start_date, end_date, venue_ids = _cap_dashboard_params(start_date, end_date, venue_ids)
        resolved_venue_ids, resolved_office_id = resolve_venue_ids_to_nostradamus_office_ids(
            db, venue_ids=venue_ids, office_id=office_id
        )

        # Resolve accountant IDs to internal OfficeIds for the DB query
        accountant_ids = _accountant_ids_for_scope(
            resolved_venue_ids, resolved_office_id, had_scope_filter=bool(venue_ids or office_id)
        )

        # Map accountant IDs -> Office UUIDs
        office_uuid_map: dict[str, str] = {}
        if accountant_ids:
            for o in (
                db.query(Office)
                .filter(
                    Office.source_system == "nostradamus",
                    Office.accountant_id.isnot(None),
                )
                .all()
            ):
                aid = str(o.accountant_id or "").strip()
                if aid in set(accountant_ids):
                    office_uuid_map[aid] = str(o.office_id)

        office_uuids = list(office_uuid_map.values()) if office_uuid_map else None

        query = db.query(
            BudgetPrognosis.office_id,
            BudgetPrognosis.budget_date,
            BudgetPrognosis.budget_hours,
            BudgetPrognosis.personnel_costs,
        ).filter(
            BudgetPrognosis.budget_date >= start_date,
            BudgetPrognosis.budget_date <= end_date,
        )

        if office_uuids:
            query = query.filter(BudgetPrognosis.office_id.in_(office_uuids))

        rows = query.order_by(BudgetPrognosis.office_id, BudgetPrognosis.budget_date).all()

        # Map UUID -> accountant_id so frontend can match by venueId (accountant_id from getOffices)
        uuid_to_accountant: dict[str, str] = {}
        if office_uuid_map:
            uuid_to_accountant = {v: k for k, v in office_uuid_map.items()}
        else:
            uuids_in_result = list({str(row.office_id) for row in rows})
            if uuids_in_result:
                for o in db.query(Office).filter(
                    Office.source_system == "nostradamus",
                    Office.office_id.in_(uuids_in_result),
                    Office.accountant_id.isnot(None),
                ).all():
                    uuid_to_accountant[str(o.office_id)] = str(o.accountant_id or "").strip()

        result: dict[str, list[dict]] = {}
        for row in rows:
            oid = str(row.office_id)
            key = uuid_to_accountant.get(oid) or oid
            entry = {
                "date": row.budget_date.isoformat(),
                "budget_hours": float(row.budget_hours) if row.budget_hours is not None else None,
                "personnel_costs": float(row.personnel_costs) if row.personnel_costs is not None else None,
            }
            result.setdefault(key, []).append(entry)

        return {"budget_prognosis": result}

    except HTTPException:
        raise
    except Exception as e:
        logger.error("Error fetching analytics/budget-prognosis: %s", e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch budget prognosis data.",
        )


@router.post("/employees/resolve-export-names", response_model=EmployeeNameResolveResponse)
async def resolve_employee_export_names(
    body: EmployeeNameResolveRequest = Body(...),
    service_id: str = Depends(require_internal_auth),
) -> EmployeeNameResolveResponse:
    """Resolve employee source keys to display names for client-side Excel export.

    Names are processed transiently for export generation and are not
    persisted by our platform.  Only the requested keys are returned;
    the full Nostradamus staff list is never forwarded upstream.

    Privacy: this handler intentionally does NOT log any name data —
    only counts (requested, resolved, unresolved).
    """
    if not body.source_keys:
        return EmployeeNameResolveResponse(names={})

    requested_count = len(body.source_keys)
    if requested_count > 1000:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum 1 000 source_keys per request (received {requested_count}).",
        )

    logger.info("resolve-export-names: %d keys requested", requested_count)

    try:
        l4b_client = _require_l4b_client()
        nostra_response = await l4b_client.fetch_nostradamus("/nostradamus/staff")
        staff_data = (
            nostra_response.get("data", [])
            if isinstance(nostra_response, dict)
            else nostra_response
        )

        lookup: dict[str, EmployeeNameEntry] = {}
        for e in staff_data:
            sk = str(e.get("id") or e.get("card_id") or "")
            if sk:
                lookup[sk] = EmployeeNameEntry(
                    first_name=e.get("card_firstname") or e.get("staff_name"),
                    insertion=e.get("card_insertion"),
                    last_name=e.get("card_lastname"),
                )

        requested_keys = set(body.source_keys)
        result = {sk: lookup[sk] for sk in requested_keys if sk in lookup}

        resolved_count = len(result)
        logger.info(
            "resolve-export-names: %d resolved, %d unresolved",
            resolved_count, requested_count - resolved_count,
        )
        return EmployeeNameResolveResponse(names=result)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(
            "resolve-export-names failed (requested=%d): %s",
            requested_count, type(e).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to resolve employee names from Nostradamus.",
        )


@router.get("/cumulative-balances")
async def get_cumulative_balances(
    venue_ids: Optional[str] = Query(None, description="Comma-separated venue IDs"),
    office_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Cumulative hour balances (TvT) — proxied to L4b appdb with venue scope resolution."""
    from app.services.workforce.venue_scope_resolver import resolve_venue_ids_to_nostradamus_office_ids

    venue_list = [v.strip() for v in venue_ids.split(",") if v.strip()] if venue_ids else None
    had_scope = bool(venue_list or office_id)
    resolved_vids, resolved_oid = resolve_venue_ids_to_nostradamus_office_ids(
        db, venue_ids=venue_list, office_id=office_id,
    )
    accountant_ids: Optional[list[str]] = None
    if had_scope:
        ids = list(resolved_vids) if resolved_vids else []
        if resolved_oid and resolved_oid not in ids:
            ids.append(resolved_oid)
        accountant_ids = ids if ids else []
    if accountant_ids is not None and len(accountant_ids) == 0:
        return {"data": [], "total": 0}
    try:
        l4b_client = _require_l4b_client()
        return await l4b_client.fetch_appdb_workforce_cumulative_balances(accountant_ids)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Cumulative balances failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching cumulative balances: {e}",
        )

