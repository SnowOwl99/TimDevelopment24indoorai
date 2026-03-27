"""
Descriptives analytics service.

Computes out-of-hours metrics (before 09:00, after 18:00), office analytics,
and shifts summary from workforce.Hours data. Mirrors Mockup Staff-Insight-V2 logic.
"""

import re
from typing import Any, Dict, List, Optional, Tuple

# Normal opening hours: 09:00 (540 min) - 18:00 (1080 min)
OPENING_MINUTES = 9 * 60
CLOSING_MINUTES = 18 * 60


def parse_time_to_minutes(time_str: Optional[str]) -> Optional[int]:
    """
    Parse time string to minutes since midnight.
    Handles "HH:MM", "HH:MM:SS", "YYYY-MM-DD HH:MM:SS". Nostradamus may use HH >= 24 for next-day.
    """
    if not time_str:
        return None
    s = str(time_str).strip()
    if not s or s.startswith("0000-00-00"):
        return None
    # Time only
    m = re.match(r"^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$", s)
    if not m:
        # Datetime
        m = re.match(r"^\d{4}-\d{2}-\d{2}[T\s](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?.*$", s)
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    sec_str = (m.group(3) or "0").strip()
    try:
        sec_val = int(float(sec_str))
    except (ValueError, TypeError):
        sec_val = 0
    # Normalize next-day times (e.g. 32:00 -> 8:00 next day); for minute comparison we use mod 24
    h = h % 24
    return h * 60 + mi + (sec_val // 60)


def compute_out_of_hours_for_record(
    enter_time: Optional[str],
    exit_time: Optional[str],
) -> Tuple[float, float]:
    """
    Return (hours_before_opening, hours_after_closing) for one shift.
    Opening 09:00, closing 18:00.
    """
    enter_min = parse_time_to_minutes(enter_time)
    exit_min = parse_time_to_minutes(exit_time)
    hours_before = 0.0
    hours_after = 0.0
    if enter_min is not None and enter_min < OPENING_MINUTES:
        hours_before = (OPENING_MINUTES - enter_min) / 60.0
    if exit_min is not None and exit_min > CLOSING_MINUTES:
        hours_after = (exit_min - CLOSING_MINUTES) / 60.0
    return hours_before, hours_after


def build_descriptives(
    hours_data: List[Dict[str, Any]],
    office_id_to_name: Dict[str, str],
    employee_id_to_name: Dict[str, str],
    start_date: str,
    end_date: str,
) -> Tuple[
    List[Dict[str, Any]],
    List[Dict[str, Any]],
    Dict[str, Any],
    List[Dict[str, Any]],
]:
    """
    From raw hours rows (from L4b appdb/workforce/hours), build:
    - office_analytics: list of OfficeAnalyticsDescriptives
    - out_of_hours_records: list of OutOfHoursRecordResponse
    - shifts_summary: ShiftsSummaryResponse
    - employee_analytics: per-employee totals for anomaly detection in descriptives UI

    hours_data items: hour_id, office_id, employee_id, date, hours, enter_time, exit_time
    """
    # Per-office aggregates
    office_totals: Dict[str, Dict[str, Any]] = {}
    employee_totals: Dict[str, Dict[str, Any]] = {}
    out_of_hours_records: List[Dict[str, Any]] = []
    total_shifts = 0
    total_hours_sum = 0.0

    def _office_name(oid: str, row: Dict[str, Any]) -> str:
        return (row.get("office_name") or "").strip() or office_id_to_name.get((oid or "").strip().lower()) or oid

    def _employee_name(eid: str, row: Dict[str, Any]) -> str:
        emp_num = (row.get("employee_number") or "").strip()
        return emp_num or employee_id_to_name.get((eid or "").strip().lower()) or eid

    for h in hours_data:
        office_id = str(h.get("office_id") or "")
        employee_id = str(h.get("employee_id") or "")
        date_val = h.get("date") or ""
        hours_val = float(h.get("hours") or 0)
        enter_time = h.get("enter_time")
        exit_time = h.get("exit_time")
        department_name = (h.get("department_name") or "").strip() or None
        personnel_number = (h.get("employee_number") or "").strip() or None
        function_name = (h.get("function_name") or "").strip() or None

        if not office_id:
            continue
        total_shifts += 1
        total_hours_sum += hours_val

        if office_id not in office_totals:
            office_totals[office_id] = {
                "total_worked_hours": 0.0,
                "out_of_hours_count": 0,
                "out_of_hours_hours": 0.0,
                "employee_ids": set(),
                "office_name": _office_name(office_id, h),
            }
        office_totals[office_id]["total_worked_hours"] += hours_val
        office_totals[office_id]["employee_ids"].add(employee_id)

        if employee_id not in employee_totals:
            employee_totals[employee_id] = {
                "employee_id": employee_id,
                "employee_name": _employee_name(employee_id, h),
                "personnel_number": personnel_number,
                "office_id": office_id,
                "office_name": _office_name(office_id, h),
                "department_name": department_name,
                "function_name": function_name,
                "total_hours": 0.0,
                "total_records": 0,
                "out_of_hours_records": 0,
                "out_of_hours_hours": 0.0,
            }
        employee_totals[employee_id]["total_hours"] += hours_val
        employee_totals[employee_id]["total_records"] += 1
        if personnel_number:
            employee_totals[employee_id]["personnel_number"] = personnel_number
        if department_name:
            employee_totals[employee_id]["department_name"] = department_name
        if function_name:
            employee_totals[employee_id]["function_name"] = function_name

        hours_before, hours_after = compute_out_of_hours_for_record(enter_time, exit_time)
        if hours_before > 0 or hours_after > 0:
            office_totals[office_id]["out_of_hours_count"] += 1
            office_totals[office_id]["out_of_hours_hours"] += hours_before + hours_after
            if hours_before > 0 and hours_after > 0:
                reason = "Vroege start en late einde"
            elif hours_before > 0:
                reason = "Vroege start (voor 09:00)"
            else:
                reason = "Late einde (na 18:00)"
            employee_totals[employee_id]["out_of_hours_records"] += 1
            employee_totals[employee_id]["out_of_hours_hours"] += (hours_before + hours_after)
            out_of_hours_records.append({
                "office_id": office_id,
                "office_name": _office_name(office_id, h),
                "employee_id": employee_id,
                "employee_name": _employee_name(employee_id, h),
                "personnel_number": personnel_number,
                "function_name": function_name,
                "department_name": department_name,
                "date": date_val,
                "enter_time": enter_time,
                "exit_time": exit_time,
                "hours": hours_val,
                "hours_before_opening": round(hours_before, 4),
                "hours_after_closing": round(hours_after, 4),
                "reason": reason,
            })

    # Build office analytics list (use stored office_name from first-seen row)
    office_analytics: List[Dict[str, Any]] = []
    for oid, agg in office_totals.items():
        total_worked = agg["total_worked_hours"]
        out_count = agg["out_of_hours_count"]
        out_hours = agg["out_of_hours_hours"]
        n_employees = len(agg["employee_ids"])
        out_pct = (out_hours / total_worked * 100.0) if total_worked > 0 else 0.0
        avg_hours = (total_worked / n_employees) if n_employees > 0 else 0.0
        office_analytics.append({
            "office_id": oid,
            "office_name": agg.get("office_name") or office_id_to_name.get((oid or "").strip().lower()) or oid,
            "total_worked_hours": round(total_worked, 2),
            "out_of_hours_count": out_count,
            "out_of_hours_percentage": round(out_pct, 2),
            "active_employees": n_employees,
            "average_hours_per_employee": round(avg_hours, 2),
        })

    shifts_summary = {
        "total_shifts": total_shifts,
        "total_hours": round(total_hours_sum, 2),
        "date_range": {"start": start_date, "end": end_date},
    }
    employee_analytics = [
        {
            "employee_id": row["employee_id"],
            "employee_name": row["employee_name"],
            "personnel_number": row.get("personnel_number"),
            "office_id": row["office_id"],
            "office_name": row["office_name"],
            "department_name": row.get("department_name"),
            "function_name": row.get("function_name"),
            "total_hours": round(float(row.get("total_hours", 0.0)), 2),
            "total_records": int(row.get("total_records", 0)),
            "out_of_hours_records": int(row.get("out_of_hours_records", 0)),
            "out_of_hours_hours": round(float(row.get("out_of_hours_hours", 0.0)), 2),
        }
        for row in employee_totals.values()
    ]
    return office_analytics, out_of_hours_records, shifts_summary, employee_analytics
