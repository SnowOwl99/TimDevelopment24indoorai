"""
Staff Mix Optimizer: L4b data access endpoints.

Reads workforce.* tables for wage-tier mix, compliance, retention, and employee grid.
Hybrid time-split: past dates use workforce.Hours (actuals), future dates use workforce.Planning (forecast).
Age is period-aware: computed at the relevant date (shift date, period end, or hire date).
"""

import logging
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/appdb/workforce/staff-mix", tags=["appdb-staff-mix"])

# ── Shared helpers ──────────────────────────────────────────────────

_AGE_SQL = """
DATEDIFF(YEAR, e.DateOfBirth, {ref})
  - CASE WHEN MONTH(e.DateOfBirth) > MONTH({ref}) THEN 1 ELSE 0 END
"""

_AGE_BAND_SQL = """
CASE
  WHEN ({age_expr}) <= 15 THEN '14_15'
  WHEN ({age_expr}) = 16  THEN '16'
  WHEN ({age_expr}) = 17  THEN '17'
  WHEN ({age_expr}) = 18  THEN '18'
  WHEN ({age_expr}) = 19  THEN '19'
  WHEN ({age_expr}) = 20  THEN '20'
  ELSE '21_plus'
END
"""

FULL_TIME_HOURS = 40.0
AGE_BAND_MIDPOINTS = {
    "14_15": 14.5,
    "16": 16.0,
    "17": 17.0,
    "18": 18.0,
    "19": 19.0,
    "20": 20.0,
    "21_plus": 23.0,
}


def _ensure_app_db():
    if not settings.app_database_url:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="APP_DATABASE_URL not configured")


def _in_clause(prefix: str, values: List[Any]) -> tuple[str, Dict[str, Any]]:
    if not values:
        return "", {}
    placeholders = ", ".join(f":{prefix}_{i}" for i in range(len(values)))
    params = {f"{prefix}_{i}": values[i] for i in range(len(values))}
    return f"IN ({placeholders})", params


def _get_office_ids(session, accountant_ids: List[str]) -> List[Any]:
    if not accountant_ids:
        return []
    in_sql, in_params = _in_clause("aid", accountant_ids)
    r = session.execute(
        text(f"SELECT OfficeId FROM workforce.Offices WHERE AccountantId {in_sql}"),
        in_params,
    )
    return [row[0] for row in r.fetchall()]


def _resolve_scope(accountant_ids_param: Optional[str]) -> tuple[Optional[List[Any]], str, Dict[str, Any]]:
    office_ids_list: Optional[List[Any]] = None
    office_filter = ""
    office_in_params: Dict[str, Any] = {}
    if accountant_ids_param:
        id_list = [x.strip() for x in accountant_ids_param.split(",") if x.strip()]
        try:
            with get_app_db_session() as db:
                resolved = _get_office_ids(db, id_list)
                office_ids_list = resolved if resolved else []
        except Exception as e:
            logger.warning("Resolve accountant_ids failed: %s", e)
            office_ids_list = []
    if office_ids_list:
        in_sql, office_in_params = _in_clause("oid", office_ids_list)
        office_filter = f" AND e.OfficeId {in_sql}"
    return office_ids_list, office_filter, office_in_params


def _period_bucket_sql(granularity: str, date_col: str) -> str:
    if granularity == "weekly":
        return f"CONVERT(VARCHAR(4), DATEPART(YEAR, {date_col})) + '-W' + RIGHT('0' + CONVERT(VARCHAR(2), DATEPART(ISO_WEEK, {date_col})), 2)"
    elif granularity == "quarterly":
        return f"CONVERT(VARCHAR(4), DATEPART(YEAR, {date_col})) + '-Q' + CONVERT(VARCHAR(1), DATEPART(QUARTER, {date_col}))"
    return f"CONVERT(VARCHAR(7), {date_col}, 126)"  # monthly: YYYY-MM


def _today() -> str:
    return date.today().isoformat()


# ── Response models ─────────────────────────────────────────────────

class AgeBandRow(BaseModel):
    age_band: str
    headcount_eop: int = 0
    fte: float = 0.0
    hours_actual: float = 0.0
    hours_planned: float = 0.0
    cost_actual: float = 0.0
    cost_planned: float = 0.0
    contract_hours_sum: float = 0.0


class PeriodTotals(BaseModel):
    headcount_eop: int = 0
    fte: float = 0.0
    hours_actual: float = 0.0
    hours_planned: float = 0.0
    cost_actual: float = 0.0
    cost_planned: float = 0.0


class SummaryPeriod(BaseModel):
    period: str
    period_start: str
    period_end: str
    age_bands: List[AgeBandRow]
    totals: PeriodTotals


class CompliancePeriod(BaseModel):
    period: str
    compliant: int = 0
    near_breach: int = 0
    breach: int = 0
    total_checks: int = 0
    source: str = "actual"
    breach_reasons: Dict[str, int] = {}


class ShiftCoverageRule(BaseModel):
    shift_type: str
    rule_16_plus_pass_rate: float = 0.0
    rule_21_plus_pass_rate: float = 0.0
    breach_count: int = 0
    last_breach_date: Optional[str] = None


class UpcomingRiskFlag(BaseModel):
    date: str
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    office_name: str = ""
    reason: str = ""


class EmployeeGridRow(BaseModel):
    employee_id: str
    age_at_period_end: int = 0
    age_band: str = ""
    function_name: str = ""
    department_name: str = ""
    team_name: str = ""
    contract_hours: float = 0.0
    employment_type: str = ""
    contract_type: str = ""
    hours_planned: float = 0.0
    hours_actual: float = 0.0
    salary_rate: float = 0.0
    sick_days: float = 0.0
    leave_days: float = 0.0
    has_vog: bool = False
    has_bhv: bool = False
    has_sociale_hygiene: bool = False
    is_sleutelhouder: bool = False
    is_coverage_critical: bool = False
    till_capable: bool = False


# ── 1. Summary endpoint ────────────────────────────────────────────

@router.get("/summary")
def get_staff_mix_summary(
    start_date: str = Query(...),
    end_date: str = Query(...),
    granularity: str = Query("monthly", regex="^(weekly|monthly|quarterly)$"),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"periods": []}

    today = _today()
    period_bucket = _period_bucket_sql(granularity, "d.Date")
    age_at_date = _AGE_SQL.format(ref="d.Date")
    age_band = _AGE_BAND_SQL.format(age_expr=age_at_date)

    # Office filter for Hours/Planning tables (use h/p.OfficeId)
    h_office_filter = office_filter.replace("e.OfficeId", "h.OfficeId") if office_filter else ""
    p_office_filter = office_filter.replace("e.OfficeId", "p.OfficeId") if office_filter else ""

    sql = f"""
    WITH dates AS (
        SELECT DISTINCT Date FROM (
            SELECT Date FROM workforce.Hours WHERE Date BETWEEN :start_date AND :end_date
            UNION
            SELECT Date FROM workforce.Planning WHERE Date BETWEEN :start_date AND :end_date
        ) u
    ),
    actual_hours AS (
        SELECT
            {_period_bucket_sql(granularity, "h.Date")} AS period,
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="h.Date"))} AS age_band,
            SUM(h.Hours) AS hours_actual,
            SUM(h.Hours * ISNULL(e.SalaryRate, 0)) AS cost_actual
        FROM workforce.Hours h
        JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId
        WHERE h.Date BETWEEN :start_date AND :end_date
            AND h.Date <= :today
            AND e.DateOfBirth IS NOT NULL
            {h_office_filter}
        GROUP BY {_period_bucket_sql(granularity, "h.Date")},
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="h.Date"))}
    ),
    planned_hours AS (
        SELECT
            {_period_bucket_sql(granularity, "p.Date")} AS period,
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="p.Date"))} AS age_band,
            SUM(ISNULL(p.Hours, 0)) AS hours_planned,
            SUM(ISNULL(p.Hours, 0) * ISNULL(e.SalaryRate, 0)) AS cost_planned
        FROM workforce.Planning p
        JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId
        WHERE p.Date BETWEEN :start_date AND :end_date
            AND e.DateOfBirth IS NOT NULL
            {p_office_filter}
        GROUP BY {_period_bucket_sql(granularity, "p.Date")},
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="p.Date"))}
    ),
    all_periods AS (
        SELECT period FROM actual_hours
        UNION
        SELECT period FROM planned_hours
    )
    SELECT
        ap.period,
        ISNULL(a.age_band, p.age_band) AS age_band,
        ISNULL(a.hours_actual, 0) AS hours_actual,
        ISNULL(a.cost_actual, 0) AS cost_actual,
        ISNULL(p.hours_planned, 0) AS hours_planned,
        ISNULL(p.cost_planned, 0) AS cost_planned
    FROM all_periods ap
    LEFT JOIN actual_hours a ON a.period = ap.period
    FULL OUTER JOIN planned_hours p ON p.period = ISNULL(a.period, ap.period)
        AND p.age_band = ISNULL(a.age_band, p.age_band)
    WHERE ISNULL(a.age_band, p.age_band) IS NOT NULL
    ORDER BY ap.period, ISNULL(a.age_band, p.age_band)
    """

    # Headcount EOP query - per period, count active employees at period end
    headcount_sql = f"""
    WITH date_spine AS (
        SELECT CAST(:start_date AS DATE) AS dt
        UNION ALL
        SELECT DATEADD(DAY, 1, dt) FROM date_spine WHERE dt < CAST(:end_date AS DATE)
    ),
    period_ends AS (
        SELECT
            {_period_bucket_sql(granularity, "ds.dt")} AS period,
            MAX(ds.dt) AS period_end
        FROM date_spine ds
        GROUP BY {_period_bucket_sql(granularity, "ds.dt")}
    )
    SELECT
        pe.period,
        pe.period_end,
        {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="pe.period_end"))} AS age_band,
        COUNT(*) AS headcount_eop,
        SUM(ISNULL(e.ContractHours, 0)) / {FULL_TIME_HOURS} AS fte,
        SUM(ISNULL(e.ContractHours, 0)) AS contract_hours_sum
    FROM period_ends pe
    CROSS APPLY (
        SELECT EmployeeId, DateOfBirth, ContractHours, OfficeId
        FROM workforce.Employees e2
        WHERE e2.StartDate <= pe.period_end
          AND (e2.EndDate IS NULL OR e2.EndDate >= pe.period_end)
          AND e2.DateOfBirth IS NOT NULL
          {"AND e2.OfficeId " + _in_clause("oid", office_ids_list)[0] if office_ids_list else ""}
    ) e
    GROUP BY pe.period, pe.period_end,
        {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="pe.period_end"))}
    ORDER BY pe.period
    OPTION (MAXRECURSION 2000)
    """

    # Office-level breakdown for venue-specific views
    office_sql = f"""
    WITH office_actual AS (
        SELECT
            {_period_bucket_sql(granularity, "h.Date")} AS period,
            h.OfficeId AS office_id,
            ISNULL(o.Name, '') AS office_name,
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="h.Date"))} AS age_band,
            SUM(h.Hours) AS hours_actual,
            SUM(h.Hours * ISNULL(e.SalaryRate, 0)) AS cost_actual
        FROM workforce.Hours h
        JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId
        LEFT JOIN workforce.Offices o ON o.OfficeId = h.OfficeId
        WHERE h.Date BETWEEN :start_date AND :end_date
            AND h.Date <= :today
            AND e.DateOfBirth IS NOT NULL
            {h_office_filter}
        GROUP BY {_period_bucket_sql(granularity, "h.Date")}, h.OfficeId, ISNULL(o.Name, ''),
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="h.Date"))}
    ),
    office_planned AS (
        SELECT
            {_period_bucket_sql(granularity, "p.Date")} AS period,
            p.OfficeId AS office_id,
            ISNULL(o.Name, '') AS office_name,
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="p.Date"))} AS age_band,
            SUM(ISNULL(p.Hours, 0)) AS hours_planned,
            SUM(ISNULL(p.Hours, 0) * ISNULL(e.SalaryRate, 0)) AS cost_planned
        FROM workforce.Planning p
        JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId
        LEFT JOIN workforce.Offices o ON o.OfficeId = p.OfficeId
        WHERE p.Date BETWEEN :start_date AND :end_date
            AND e.DateOfBirth IS NOT NULL
            {p_office_filter}
        GROUP BY {_period_bucket_sql(granularity, "p.Date")}, p.OfficeId, ISNULL(o.Name, ''),
            {_AGE_BAND_SQL.format(age_expr=_AGE_SQL.format(ref="p.Date"))}
    ),
    office_union AS (
        SELECT period, office_id, office_name, age_band,
               hours_actual, cost_actual,
               CAST(0 AS FLOAT) AS hours_planned, CAST(0 AS FLOAT) AS cost_planned
        FROM office_actual
        UNION ALL
        SELECT period, office_id, office_name, age_band,
               CAST(0 AS FLOAT) AS hours_actual, CAST(0 AS FLOAT) AS cost_actual,
               hours_planned, cost_planned
        FROM office_planned
    )
    SELECT
        period, office_id, office_name, age_band,
        SUM(hours_actual) AS hours_actual,
        SUM(cost_actual) AS cost_actual,
        SUM(hours_planned) AS hours_planned,
        SUM(cost_planned) AS cost_planned
    FROM office_union
    GROUP BY period, office_id, office_name, age_band
    ORDER BY period, office_name, age_band
    """

    # _AGE_SQL is defined with alias "e"; this query uses alias "e2".
    age_sql_e2 = _AGE_SQL.replace("e.DateOfBirth", "e2.DateOfBirth")
    office_age_band = _AGE_BAND_SQL.format(age_expr=age_sql_e2.format(ref="pe.period_end"))

    office_headcount_sql = f"""
    WITH date_spine AS (
        SELECT CAST(:start_date AS DATE) AS dt
        UNION ALL
        SELECT DATEADD(DAY, 1, dt) FROM date_spine WHERE dt < CAST(:end_date AS DATE)
    ),
    period_ends AS (
        SELECT
            {_period_bucket_sql(granularity, "ds.dt")} AS period,
            MAX(ds.dt) AS period_end
        FROM date_spine ds
        GROUP BY {_period_bucket_sql(granularity, "ds.dt")}
    )
    SELECT
        pe.period,
        e2.OfficeId AS office_id,
        ISNULL(o.Name, '') AS office_name,
        {office_age_band} AS age_band,
        COUNT(*) AS headcount_eop,
        SUM(ISNULL(e2.ContractHours, 0)) / {FULL_TIME_HOURS} AS fte,
        SUM(ISNULL(e2.ContractHours, 0)) AS contract_hours_sum
    FROM period_ends pe
    JOIN workforce.Employees e2
      ON e2.StartDate <= pe.period_end
     AND (e2.EndDate IS NULL OR e2.EndDate >= pe.period_end)
     AND e2.DateOfBirth IS NOT NULL
     {"AND e2.OfficeId " + _in_clause("oid", office_ids_list)[0] if office_ids_list else ""}
    LEFT JOIN workforce.Offices o ON o.OfficeId = e2.OfficeId
    GROUP BY pe.period, e2.OfficeId, ISNULL(o.Name, ''),
        {office_age_band}
    ORDER BY pe.period, office_name
    OPTION (MAXRECURSION 2000)
    """

    # Explicit active snapshot at end_date (for 21+ coverage KPI)
    active_snapshot_sql = f"""
    SELECT
        COUNT(*) AS active_headcount,
        SUM(CASE WHEN ({_AGE_SQL.format(ref="CAST(:end_date AS DATE)")}) >= 21 THEN 1 ELSE 0 END) AS active_21_plus
    FROM workforce.Employees e
    WHERE e.StartDate <= :end_date
      AND (e.EndDate IS NULL OR e.EndDate >= :end_date)
      AND e.DateOfBirth IS NOT NULL
      {office_filter}
    """

    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "today": today, **office_in_params}

            rows = db.execute(text(sql), params).fetchall()
            hc_rows = db.execute(text(headcount_sql), params).fetchall()
            office_rows = db.execute(text(office_sql), params).fetchall()
            office_hc_rows = db.execute(text(office_headcount_sql), params).fetchall()
            active_snapshot_row = db.execute(text(active_snapshot_sql), params).fetchone()

            # Build headcount lookup: (period, age_band) -> {headcount_eop, fte, contract_hours_sum, period_end}
            hc_lookup: Dict[tuple, Dict[str, Any]] = {}
            period_ends: Dict[str, str] = {}
            for r in hc_rows:
                key = (r[0], r[2])  # period, age_band
                hc_lookup[key] = {"headcount_eop": r[3], "fte": float(r[4] or 0), "contract_hours_sum": float(r[5] or 0)}
                period_ends[r[0]] = str(r[1])

            # Build periods from hours/planning data
            period_data: Dict[str, Dict[str, Dict[str, float]]] = {}
            for r in rows:
                period, ab = str(r[0]), str(r[1])
                if period not in period_data:
                    period_data[period] = {}
                if ab not in period_data[period]:
                    period_data[period][ab] = {"hours_actual": 0, "hours_planned": 0, "cost_actual": 0, "cost_planned": 0}
                period_data[period][ab]["hours_actual"] += float(r[2] or 0)
                period_data[period][ab]["cost_actual"] += float(r[3] or 0)
                period_data[period][ab]["hours_planned"] += float(r[4] or 0)
                period_data[period][ab]["cost_planned"] += float(r[5] or 0)

            # Also include periods that only have headcount data
            for (p, ab), hc in hc_lookup.items():
                if p not in period_data:
                    period_data[p] = {}
                if ab not in period_data[p]:
                    period_data[p][ab] = {"hours_actual": 0, "hours_planned": 0, "cost_actual": 0, "cost_planned": 0}

            all_bands = ["14_15", "16", "17", "18", "19", "20", "21_plus"]
            periods_out: List[Dict[str, Any]] = []
            for period in sorted(period_data.keys()):
                bands_out = []
                totals = PeriodTotals()
                for ab in all_bands:
                    d = period_data[period].get(ab, {"hours_actual": 0, "hours_planned": 0, "cost_actual": 0, "cost_planned": 0})
                    hc = hc_lookup.get((period, ab), {"headcount_eop": 0, "fte": 0.0, "contract_hours_sum": 0.0})
                    band = AgeBandRow(
                        age_band=ab,
                        headcount_eop=hc["headcount_eop"],
                        fte=round(hc["fte"], 2),
                        hours_actual=round(d["hours_actual"], 2),
                        hours_planned=round(d["hours_planned"], 2),
                        cost_actual=round(d["cost_actual"], 2),
                        cost_planned=round(d["cost_planned"], 2),
                        contract_hours_sum=round(hc["contract_hours_sum"], 2),
                    )
                    bands_out.append(band)
                    totals.headcount_eop += band.headcount_eop
                    totals.fte += band.fte
                    totals.hours_actual += band.hours_actual
                    totals.hours_planned += band.hours_planned
                    totals.cost_actual += band.cost_actual
                    totals.cost_planned += band.cost_planned
                totals.fte = round(totals.fte, 2)
                totals.hours_actual = round(totals.hours_actual, 2)
                totals.hours_planned = round(totals.hours_planned, 2)
                totals.cost_actual = round(totals.cost_actual, 2)
                totals.cost_planned = round(totals.cost_planned, 2)

                pe = period_ends.get(period, end_date)
                periods_out.append(SummaryPeriod(
                    period=period,
                    period_start=start_date,
                    period_end=pe,
                    age_bands=bands_out,
                    totals=totals,
                ).model_dump())

            # Build office-level lookups for chart distribution/toggle views
            office_data: Dict[tuple, Dict[str, Dict[str, float]]] = {}
            office_names: Dict[tuple, str] = {}
            for r in office_rows:
                period, oid, oname, ab = str(r[0]), str(r[1]), str(r[2] or ""), str(r[3])
                key = (period, oid)
                office_names[key] = oname
                if key not in office_data:
                    office_data[key] = {}
                office_data[key][ab] = {
                    "hours_actual": float(r[4] or 0),
                    "cost_actual": float(r[5] or 0),
                    "hours_planned": float(r[6] or 0),
                    "cost_planned": float(r[7] or 0),
                }

            office_hc_lookup: Dict[tuple, Dict[str, Any]] = {}
            for r in office_hc_rows:
                key = (str(r[0]), str(r[1]), str(r[3]))  # period, office_id, age_band
                office_hc_lookup[key] = {
                    "headcount_eop": int(r[4] or 0),
                    "fte": float(r[5] or 0),
                    "contract_hours_sum": float(r[6] or 0),
                }

            office_periods_out: List[Dict[str, Any]] = []
            for (period, office_id), band_map in sorted(office_data.items(), key=lambda x: (x[0][0], x[1] and office_names.get(x[0], ""))):
                bands_out = []
                totals = PeriodTotals()
                weighted_age_sum = 0.0
                for ab in all_bands:
                    d = band_map.get(ab, {"hours_actual": 0, "hours_planned": 0, "cost_actual": 0, "cost_planned": 0})
                    hc = office_hc_lookup.get((period, office_id, ab), {"headcount_eop": 0, "fte": 0.0, "contract_hours_sum": 0.0})
                    band = AgeBandRow(
                        age_band=ab,
                        headcount_eop=int(hc["headcount_eop"]),
                        fte=round(float(hc["fte"]), 2),
                        hours_actual=round(float(d["hours_actual"]), 2),
                        hours_planned=round(float(d["hours_planned"]), 2),
                        cost_actual=round(float(d["cost_actual"]), 2),
                        cost_planned=round(float(d["cost_planned"]), 2),
                        contract_hours_sum=round(float(hc["contract_hours_sum"]), 2),
                    )
                    bands_out.append(band.model_dump())
                    totals.headcount_eop += band.headcount_eop
                    totals.fte += band.fte
                    totals.hours_actual += band.hours_actual
                    totals.hours_planned += band.hours_planned
                    totals.cost_actual += band.cost_actual
                    totals.cost_planned += band.cost_planned
                    weighted_age_sum += AGE_BAND_MIDPOINTS.get(ab, 0) * band.hours_actual

                avg_hourly_cost = (totals.cost_actual / totals.hours_actual) if totals.hours_actual > 0 else 0.0
                age_index = (weighted_age_sum / totals.hours_actual) if totals.hours_actual > 0 else 0.0
                office_periods_out.append({
                    "period": period,
                    "office_id": office_id,
                    "office_name": office_names.get((period, office_id), ""),
                    "age_bands": bands_out,
                    "totals": {
                        "headcount_eop": totals.headcount_eop,
                        "fte": round(totals.fte, 2),
                        "hours_actual": round(totals.hours_actual, 2),
                        "hours_planned": round(totals.hours_planned, 2),
                        "cost_actual": round(totals.cost_actual, 2),
                        "cost_planned": round(totals.cost_planned, 2),
                        "avg_hourly_cost": round(avg_hourly_cost, 2),
                        "age_index": round(age_index, 2),
                    },
                })

            active_headcount = int(active_snapshot_row[0] or 0) if active_snapshot_row else 0
            active_21_plus = int(active_snapshot_row[1] or 0) if active_snapshot_row else 0
            return {
                "periods": periods_out,
                "office_periods": office_periods_out,
                "active_snapshot": {
                    "active_headcount": active_headcount,
                    "active_21_plus": active_21_plus,
                    "pct_21_plus": round((active_21_plus / active_headcount * 100), 1) if active_headcount > 0 else 0.0,
                },
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix summary failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Staff mix summary query failed")


# ── 2. Compliance endpoint ─────────────────────────────────────────

@router.get("/compliance")
def get_staff_mix_compliance(
    start_date: str = Query(...),
    end_date: str = Query(...),
    granularity: str = Query("monthly", regex="^(weekly|monthly|quarterly)$"),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"periods": [], "shift_coverage_matrix": [], "simulator_aggregates": {}, "upcoming_risk_flags": []}

    today = _today()
    h_filter = office_filter.replace("e.OfficeId", "h.OfficeId") if office_filter else ""
    p_filter = office_filter.replace("e.OfficeId", "p.OfficeId") if office_filter else ""

    # Past compliance: Hours (day-level)
    past_sql = f"""
    SELECT
        {_period_bucket_sql(granularity, "h.Date")} AS period,
        h.OfficeId, h.Date,
        MAX(CASE WHEN ({_AGE_SQL.format(ref="h.Date")}) >= 16 THEN 1 ELSE 0 END) AS has_16_plus,
        MAX(CASE WHEN ({_AGE_SQL.format(ref="h.Date")}) >= 21 THEN 1 ELSE 0 END) AS has_21_plus
    FROM workforce.Hours h
    JOIN workforce.Employees e ON e.EmployeeId = h.EmployeeId
    WHERE h.Date BETWEEN :start_date AND :today
        AND h.Date <= :end_date
        AND e.DateOfBirth IS NOT NULL
        {h_filter}
    GROUP BY {_period_bucket_sql(granularity, "h.Date")}, h.OfficeId, h.Date
    """

    # Future compliance: Planning (shift-level)
    future_sql = f"""
    SELECT
        {_period_bucket_sql(granularity, "p.Date")} AS period,
        p.OfficeId, p.Date, p.StartTime, p.EndTime,
        MAX(CASE WHEN ({_AGE_SQL.format(ref="p.Date")}) >= 16 THEN 1 ELSE 0 END) AS has_16_plus,
        MAX(CASE WHEN ({_AGE_SQL.format(ref="p.Date")}) >= 21 THEN 1 ELSE 0 END) AS has_21_plus,
        MAX(p.TypeName) AS shift_type,
        o.Name AS office_name
    FROM workforce.Planning p
    JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId
    LEFT JOIN workforce.Offices o ON o.OfficeId = p.OfficeId
    WHERE p.Date > :today
        AND p.Date <= :end_date
        AND e.DateOfBirth IS NOT NULL
        {p_filter}
    GROUP BY {_period_bucket_sql(granularity, "p.Date")}, p.OfficeId, p.Date, p.StartTime, p.EndTime, o.Name
    """

    # Shift coverage matrix: from Planning (all dates in range)
    coverage_sql = f"""
    SELECT
        ISNULL(p.TypeName, 'Unknown') AS shift_type,
        COUNT(*) AS total_checks,
        SUM(CASE WHEN has_16 = 1 THEN 1 ELSE 0 END) AS pass_16,
        SUM(CASE WHEN has_21 = 1 THEN 1 ELSE 0 END) AS pass_21,
        SUM(CASE WHEN has_16 = 0 OR has_21 = 0 THEN 1 ELSE 0 END) AS breach_count,
        MAX(CASE WHEN has_16 = 0 OR has_21 = 0 THEN CONVERT(VARCHAR(10), p_date, 126) ELSE NULL END) AS last_breach_date
    FROM (
        SELECT
            p.OfficeId, p.Date AS p_date, p.StartTime, p.EndTime,
            MAX(p.TypeName) AS TypeName,
            MAX(CASE WHEN ({_AGE_SQL.format(ref="p.Date")}) >= 16 THEN 1 ELSE 0 END) AS has_16,
            MAX(CASE WHEN ({_AGE_SQL.format(ref="p.Date")}) >= 21 THEN 1 ELSE 0 END) AS has_21
        FROM workforce.Planning p
        JOIN workforce.Employees e ON e.EmployeeId = p.EmployeeId
        WHERE p.Date BETWEEN :start_date AND :end_date
            AND e.DateOfBirth IS NOT NULL
            {p_filter}
        GROUP BY p.OfficeId, p.Date, p.StartTime, p.EndTime
    ) p
    GROUP BY ISNULL(p.TypeName, 'Unknown')
    """

    # Simulator aggregates
    sim_sql = f"""
    SELECT
        COUNT(*) AS total_shift_blocks,
        SUM(CASE WHEN p.WorkplaceName LIKE '%kassa%' OR p.WorkplaceName LIKE '%till%' OR p.WorkplaceName LIKE '%Kassa%' THEN 1 ELSE 0 END) AS total_till_blocks
    FROM (
        SELECT p.OfficeId, p.Date, p.StartTime, p.EndTime, MAX(p.WorkplaceName) AS WorkplaceName
        FROM workforce.Planning p
        WHERE p.Date BETWEEN :start_date AND :end_date
            {p_filter.replace('e.OfficeId', 'p.OfficeId') if office_filter else ''}
        GROUP BY p.OfficeId, p.Date, p.StartTime, p.EndTime
    ) p
    """

    try:
        with get_app_db_session() as db:
            params = {"start_date": start_date, "end_date": end_date, "today": today, **office_in_params}

            # Process past compliance
            past_rows = db.execute(text(past_sql), params).fetchall()
            # Process future compliance
            future_rows = db.execute(text(future_sql), params).fetchall()
            # Coverage matrix
            cov_rows = db.execute(text(coverage_sql), params).fetchall()
            # Simulator
            sim_rows = db.execute(text(sim_sql), params).fetchall()

            # Aggregate past into periods
            period_agg: Dict[str, Dict[str, int]] = {}
            for r in past_rows:
                period = str(r[0])
                has16, has21 = int(r[3] or 0), int(r[4] or 0)
                if period not in period_agg:
                    period_agg[period] = {"compliant": 0, "near_breach": 0, "breach": 0, "total": 0, "miss16": 0, "miss21": 0, "miss_both": 0, "source_actual": 0, "source_planned": 0}
                period_agg[period]["total"] += 1
                period_agg[period]["source_actual"] += 1
                if has16 and has21:
                    period_agg[period]["compliant"] += 1
                elif has16 or has21:
                    period_agg[period]["near_breach"] += 1
                    if not has16:
                        period_agg[period]["miss16"] += 1
                    if not has21:
                        period_agg[period]["miss21"] += 1
                else:
                    period_agg[period]["breach"] += 1
                    period_agg[period]["miss_both"] += 1

            # Aggregate future into periods + collect risk flags
            risk_flags: List[Dict[str, Any]] = []
            for r in future_rows:
                period = str(r[0])
                has16, has21 = int(r[5] or 0), int(r[6] or 0)
                shift_type = str(r[7] or "")
                office_name = str(r[8] or "")
                if period not in period_agg:
                    period_agg[period] = {"compliant": 0, "near_breach": 0, "breach": 0, "total": 0, "miss16": 0, "miss21": 0, "miss_both": 0, "source_actual": 0, "source_planned": 0}
                period_agg[period]["total"] += 1
                period_agg[period]["source_planned"] += 1
                if has16 and has21:
                    period_agg[period]["compliant"] += 1
                elif has16 or has21:
                    period_agg[period]["near_breach"] += 1
                    if not has16:
                        period_agg[period]["miss16"] += 1
                    if not has21:
                        period_agg[period]["miss21"] += 1
                    reason = "Missing 16+ on shift" if not has16 else "Missing 21+ on shift"
                    risk_flags.append({"date": str(r[2]), "start_time": str(r[3]) if r[3] else None, "end_time": str(r[4]) if r[4] else None, "office_name": office_name, "reason": reason})
                else:
                    period_agg[period]["breach"] += 1
                    period_agg[period]["miss_both"] += 1
                    risk_flags.append({"date": str(r[2]), "start_time": str(r[3]) if r[3] else None, "end_time": str(r[4]) if r[4] else None, "office_name": office_name, "reason": "Missing both 16+ and 21+ on shift"})

            periods_out = []
            for period in sorted(period_agg.keys()):
                a = period_agg[period]
                source = "actual" if a["source_planned"] == 0 else ("planned" if a["source_actual"] == 0 else "mixed")
                periods_out.append(CompliancePeriod(
                    period=period,
                    compliant=a["compliant"],
                    near_breach=a["near_breach"],
                    breach=a["breach"],
                    total_checks=a["total"],
                    source=source,
                    breach_reasons={"missing_16_plus": a["miss16"], "missing_21_plus": a["miss21"], "missing_both": a["miss_both"]},
                ).model_dump())

            coverage_out = []
            for r in cov_rows:
                total = int(r[1] or 1)
                coverage_out.append(ShiftCoverageRule(
                    shift_type=str(r[0]),
                    rule_16_plus_pass_rate=round(int(r[2] or 0) / total * 100, 1),
                    rule_21_plus_pass_rate=round(int(r[3] or 0) / total * 100, 1),
                    breach_count=int(r[4] or 0),
                    last_breach_date=str(r[5]) if r[5] else None,
                ).model_dump())

            sim_agg = {"total_shift_blocks": 0, "total_till_shift_blocks": 0}
            if sim_rows:
                sim_agg["total_shift_blocks"] = int(sim_rows[0][0] or 0)
                sim_agg["total_till_shift_blocks"] = int(sim_rows[0][1] or 0)

            return {
                "periods": periods_out,
                "shift_coverage_matrix": coverage_out,
                "simulator_aggregates": sim_agg,
                "upcoming_risk_flags": risk_flags[:50],
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix compliance failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Staff mix compliance query failed")


# ── 3. Retention endpoint ──────────────────────────────────────────

@router.get("/retention")
def get_staff_mix_retention(
    start_date: str = Query(...),
    end_date: str = Query(...),
    accountant_ids: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"hiring_mix": [], "retention_cohorts": [], "absence_by_age_band": []}

    age_at_hire = _AGE_SQL.format(ref="e.StartDate")
    age_at_end = _AGE_SQL.format(ref="CAST(:end_date AS DATE)")
    hire_band = _AGE_BAND_SQL.format(age_expr=age_at_hire)
    eop_band = _AGE_BAND_SQL.format(age_expr=age_at_end)

    # Hiring mix — CTE computes age band per employee to avoid GROUP BY ambiguity
    hiring_sql = f"""
    WITH hire_emp AS (
        SELECT
            e.StartDate,
            {hire_band} AS age_band
        FROM workforce.Employees e
        WHERE e.StartDate BETWEEN :start_date AND :end_date
            AND e.DateOfBirth IS NOT NULL
            {office_filter}
    )
    SELECT
        {_period_bucket_sql("monthly", "h.StartDate")} AS period,
        h.age_band,
        COUNT(*) AS hired
    FROM hire_emp h
    GROUP BY {_period_bucket_sql("monthly", "h.StartDate")}, h.age_band
    ORDER BY period
    """

    # Retention cohorts — CTE pre-computes age band
    retention_sql = f"""
    WITH ret_emp AS (
        SELECT
            e.StartDate,
            e.EndDate,
            {hire_band} AS age_band
        FROM workforce.Employees e
        WHERE e.StartDate BETWEEN DATEADD(MONTH, -12, CAST(:end_date AS DATE)) AND :end_date
            AND e.DateOfBirth IS NOT NULL
            {office_filter}
    )
    SELECT
        {_period_bucket_sql("monthly", "r.StartDate")} AS hire_period,
        r.age_band,
        COUNT(*) AS hired,
        SUM(CASE WHEN r.EndDate IS NULL OR r.EndDate > DATEADD(MONTH, 1, r.StartDate) THEN 1 ELSE 0 END) AS remaining_1m,
        SUM(CASE WHEN r.EndDate IS NULL OR r.EndDate > DATEADD(MONTH, 3, r.StartDate) THEN 1 ELSE 0 END) AS remaining_3m,
        SUM(CASE WHEN r.EndDate IS NULL OR r.EndDate > DATEADD(MONTH, 6, r.StartDate) THEN 1 ELSE 0 END) AS remaining_6m
    FROM ret_emp r
    GROUP BY {_period_bucket_sql("monthly", "r.StartDate")}, r.age_band
    ORDER BY hire_period
    """

    # Absence by age band — CTE pre-computes age band per active employee
    absence_sql = f"""
    WITH abs_emp AS (
        SELECT
            e.EmployeeId,
            e.ContractHours,
            {eop_band} AS age_band
        FROM workforce.Employees e
        WHERE e.StartDate <= :end_date
            AND (e.EndDate IS NULL OR e.EndDate >= :end_date)
            AND e.DateOfBirth IS NOT NULL
            AND ISNULL(e.ContractHours, 0) > 0
            {office_filter}
    )
    SELECT
        ae.age_band,
        SUM(ISNULL(s.sick_days, 0)) AS sick_days,
        SUM(ISNULL(s.sick_hours, 0)) AS sick_hours,
        SUM(ISNULL(l.leave_days, 0)) AS leave_days,
        SUM(ISNULL(l.leave_hours, 0)) AS leave_hours,
        COUNT(DISTINCT ae.EmployeeId) AS headcount_eop,
        SUM(ISNULL(ae.ContractHours, 0)) / {FULL_TIME_HOURS} AS fte
    FROM abs_emp ae
    LEFT JOIN (
        SELECT EmployeeId, SUM(ISNULL(Days, 0)) AS sick_days, SUM(ISNULL(Hours, 0)) AS sick_hours
        FROM workforce.Sickness
        WHERE (StartDate <= :end_date AND (EndDate IS NULL OR EndDate >= :start_date))
        GROUP BY EmployeeId
    ) s ON s.EmployeeId = ae.EmployeeId
    LEFT JOIN (
        SELECT EmployeeId, SUM(ISNULL(Days, 0)) AS leave_days, SUM(ISNULL(Hours, 0)) AS leave_hours
        FROM workforce.Leave
        WHERE (StartDate <= :end_date AND (EndDate IS NULL OR EndDate >= :start_date))
        GROUP BY EmployeeId
    ) l ON l.EmployeeId = ae.EmployeeId
    GROUP BY ae.age_band
    """

    try:
        with get_app_db_session() as db:
            params = {"start_date": start_date, "end_date": end_date, **office_in_params}

            hiring_rows = db.execute(text(hiring_sql), params).fetchall()
            retention_rows = db.execute(text(retention_sql), params).fetchall()
            absence_rows = db.execute(text(absence_sql), params).fetchall()

            hiring_out = [{"period": str(r[0]), "age_band": str(r[1]), "hired": int(r[2])} for r in hiring_rows]
            retention_out = [
                {"hire_period": str(r[0]), "age_band": str(r[1]), "hired": int(r[2]),
                 "remaining_1m": int(r[3]), "remaining_3m": int(r[4]), "remaining_6m": int(r[5])}
                for r in retention_rows
            ]
            absence_out = [
                {"age_band": str(r[0]), "sick_days": float(r[1] or 0), "sick_hours": float(r[2] or 0),
                 "leave_days": float(r[3] or 0), "leave_hours": float(r[4] or 0),
                 "headcount_eop": int(r[5]), "fte": round(float(r[6] or 0), 2)}
                for r in absence_rows
            ]

            return {"hiring_mix": hiring_out, "retention_cohorts": retention_out, "absence_by_age_band": absence_out}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix retention failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Staff mix retention query failed")


# ── 4. Employees grid endpoint ─────────────────────────────────────

@router.get("/employees")
def get_staff_mix_employees(
    start_date: str = Query(...),
    end_date: str = Query(...),
    accountant_ids: Optional[str] = Query(None),
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    sort_by: str = Query("age_band", regex="^(age_band|hours_actual|hours_planned|salary_rate|sick_days|function_name)$"),
    sort_dir: str = Query("asc", regex="^(asc|desc)$"),
    age_band_filter: Optional[str] = Query(None, description="Comma-separated age bands to filter"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    office_ids_list, office_filter, office_in_params = _resolve_scope(accountant_ids)
    if office_ids_list is not None and len(office_ids_list) == 0:
        return {"rows": [], "total": 0}

    age_at_end = _AGE_SQL.format(ref="CAST(:end_date AS DATE)")
    age_band_expr = _AGE_BAND_SQL.format(age_expr=age_at_end)

    age_band_filter_sql = ""
    age_band_params: Dict[str, Any] = {}
    if age_band_filter:
        bands = [b.strip() for b in age_band_filter.split(",") if b.strip()]
        if bands:
            in_sql, age_band_params = _in_clause("abf", bands)
            age_band_filter_sql = f" AND ({age_band_expr}) {in_sql}"

    sort_col_map = {
        "age_band": f"({age_band_expr})",
        "hours_actual": "ISNULL(ha.hours_actual, 0)",
        "hours_planned": "ISNULL(hp.hours_planned, 0)",
        "salary_rate": "ISNULL(e.SalaryRate, 0)",
        "sick_days": "ISNULL(s.sick_days, 0)",
        "function_name": "ISNULL(f.Name, '')",
    }
    order_col = sort_col_map.get(sort_by, f"({age_band_expr})")
    order_dir = "DESC" if sort_dir == "desc" else "ASC"

    sql = f"""
    SELECT
        e.EmployeeId,
        ({age_at_end}) AS age_at_period_end,
        ({age_band_expr}) AS age_band,
        ISNULL(f.Name, '') AS function_name,
        ISNULL(d.Name, '') AS department_name,
        ISNULL(t.Name, '') AS team_name,
        ISNULL(e.ContractHours, 0) AS contract_hours,
        ISNULL(e.EmploymentType, '') AS employment_type,
        ISNULL(e.ContractType, '') AS contract_type,
        ISNULL(hp.hours_planned, 0) AS hours_planned,
        ISNULL(ha.hours_actual, 0) AS hours_actual,
        ISNULL(e.SalaryRate, 0) AS salary_rate,
        ISNULL(s.sick_days, 0) AS sick_days,
        ISNULL(lv.leave_days, 0) AS leave_days,
        CASE WHEN e.Vog IS NOT NULL AND e.Vog != '' THEN 1 ELSE 0 END AS has_vog,
        CASE WHEN e.Bhv IS NOT NULL AND e.Bhv != '' THEN 1 ELSE 0 END AS has_bhv,
        CASE WHEN e.SocialeHygiene IS NOT NULL
                  AND LTRIM(RTRIM(e.SocialeHygiene)) != ''
                  AND (
                      LOWER(LTRIM(RTRIM(e.SocialeHygiene))) IN ('ja', 'yes', 'true', '1')
                      OR LEN(LTRIM(RTRIM(e.SocialeHygiene))) >= 8
                  )
             THEN 1 ELSE 0 END AS has_sociale_hygiene,
        CASE WHEN e.Sleutelhouder IS NOT NULL AND e.Sleutelhouder != '' THEN 1 ELSE 0 END AS is_sleutelhouder,
        CASE WHEN ({age_at_end}) >= 21 THEN 1 ELSE 0 END AS is_coverage_critical,
        CASE WHEN ({age_at_end}) >= 16
                  AND e.SocialeHygiene IS NOT NULL
                  AND LTRIM(RTRIM(e.SocialeHygiene)) != ''
                  AND (
                      LOWER(LTRIM(RTRIM(e.SocialeHygiene))) IN ('ja', 'yes', 'true', '1')
                      OR LEN(LTRIM(RTRIM(e.SocialeHygiene))) >= 8
                  )
             THEN 1 ELSE 0 END AS till_capable
    FROM workforce.Employees e
    LEFT JOIN workforce.Functions f ON f.FunctionId = e.FunctionId
    LEFT JOIN workforce.Departments d ON d.DepartmentId = e.DepartmentId
    LEFT JOIN workforce.Teams t ON t.TeamId = e.TeamId
    LEFT JOIN (
        SELECT EmployeeId, SUM(ISNULL(Hours, 0)) AS hours_planned
        FROM workforce.Planning WHERE Date BETWEEN :start_date AND :end_date
        GROUP BY EmployeeId
    ) hp ON hp.EmployeeId = e.EmployeeId
    LEFT JOIN (
        SELECT EmployeeId, SUM(Hours) AS hours_actual
        FROM workforce.Hours WHERE Date BETWEEN :start_date AND :end_date
        GROUP BY EmployeeId
    ) ha ON ha.EmployeeId = e.EmployeeId
    LEFT JOIN (
        SELECT EmployeeId, SUM(ISNULL(Days, 0)) AS sick_days
        FROM workforce.Sickness WHERE StartDate <= :end_date AND (EndDate IS NULL OR EndDate >= :start_date)
        GROUP BY EmployeeId
    ) s ON s.EmployeeId = e.EmployeeId
    LEFT JOIN (
        SELECT EmployeeId, SUM(ISNULL(Days, 0)) AS leave_days
        FROM workforce.Leave WHERE StartDate <= :end_date AND (EndDate IS NULL OR EndDate >= :start_date)
        GROUP BY EmployeeId
    ) lv ON lv.EmployeeId = e.EmployeeId
    WHERE e.StartDate <= :end_date
        AND (e.EndDate IS NULL OR e.EndDate >= :end_date)
        AND e.DateOfBirth IS NOT NULL
        {office_filter}
        {age_band_filter_sql}
    ORDER BY {order_col} {order_dir}
    OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
    """

    count_sql = f"""
    SELECT COUNT(*)
    FROM workforce.Employees e
    WHERE e.StartDate <= :end_date
        AND (e.EndDate IS NULL OR e.EndDate >= :end_date)
        AND e.DateOfBirth IS NOT NULL
        {office_filter}
        {age_band_filter_sql}
    """

    try:
        with get_app_db_session() as db:
            params = {"start_date": start_date, "end_date": end_date, "limit": limit, "offset": offset, **office_in_params, **age_band_params}

            total_count = db.execute(text(count_sql), params).scalar() or 0
            rows = db.execute(text(sql), params).fetchall()

            out = []
            for r in rows:
                out.append(EmployeeGridRow(
                    employee_id=str(r[0]),
                    age_at_period_end=int(r[1] or 0),
                    age_band=str(r[2] or ""),
                    function_name=str(r[3]),
                    department_name=str(r[4]),
                    team_name=str(r[5]),
                    contract_hours=float(r[6] or 0),
                    employment_type=str(r[7]),
                    contract_type=str(r[8]),
                    hours_planned=round(float(r[9] or 0), 2),
                    hours_actual=round(float(r[10] or 0), 2),
                    salary_rate=float(r[11] or 0),
                    sick_days=float(r[12] or 0),
                    leave_days=float(r[13] or 0),
                    has_vog=bool(r[14]),
                    has_bhv=bool(r[15]),
                    has_sociale_hygiene=bool(r[16]),
                    is_sleutelhouder=bool(r[17]),
                    is_coverage_critical=bool(r[18]),
                    till_capable=bool(r[19]),
                ).model_dump())

            return {"rows": out, "total": total_count, "limit": limit, "offset": offset}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Staff mix employees failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Staff mix employees query failed")
