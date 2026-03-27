"""
Sync job for workforce.Planning table.
"""

import logging
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Dict, Any, Optional, Tuple, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)

# One-time log per run of what Nostradamus sends for planning_start/planning_end
_logged_planning_time_format = False


def _parse_planning_time(value: Any) -> Tuple[Optional[str], int]:
    """Parse planning_start/planning_end (time or datetime string).
    Nostradamus uses HH >= 24 for next-day end (e.g. 32:00:00 = next day 08:00).
    Returns (time_str for SQL Server TIME, extra_days to add for end date).
    """
    if value is None:
        return None, 0
    s = str(value).strip()
    if not s or s.startswith("0000-00-00"):
        return None, 0
    m = re.match(r"^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$", s)
    if not m:
        m = re.match(r"^\d{4}-\d{2}-\d{2}[T\s](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?.*$", s)
    if not m:
        return None, 0
    h, mi = int(m.group(1)), int(m.group(2))
    sec_str = (m.group(3) or "0").strip()
    try:
        sec_val = int(float(sec_str))
    except (ValueError, TypeError):
        sec_val = 0
    extra_days = h // 24
    h_normalized = h % 24
    time_str = f"{h_normalized:02d}:{mi:02d}:{sec_val:02d}"
    return time_str, extra_days


_PLANNING_STAGING_INSERT_BATCH = 95  # 22 cols -> 2100/22

class PlanningSyncJob(WorkforceSyncJobBase):
    """Sync job for scheduled shifts/rooster data. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Planning",
            l4b_endpoint="/nostradamus/planning",
            bulk_upsert_chunk_size=3000,
        )
        self._skip_reasons: Dict[str, int] = defaultdict(int)

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load offices, employees, departments, teams for bulk lookup (ADR-0008)."""
        office_rows = db.execute(text("SELECT AccountantId, OfficeId FROM workforce.Offices")).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in office_rows}
        emp_rows = db.execute(text(
            "SELECT SourceKey, EmployeeId FROM workforce.Employees WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_employee_id_by_source_key = {str(r[0]): r[1] for r in emp_rows}
        dept_rows = db.execute(text(
            "SELECT OfficeId, SourceKey, DepartmentId FROM workforce.Departments WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_department_id = {(r[0], str(r[1])): r[2] for r in dept_rows}
        team_rows = db.execute(text(
            "SELECT DepartmentId, SourceKey, TeamId FROM workforce.Teams WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_team_id = {(r[0], str(r[1])): r[2] for r in team_rows}
        # Legacy schema compatibility:
        # Some DBs still enforce unique (EmployeeId, OfficeId, Date), which blocks
        # multiple shifts per employee/day. Detect it so we can avoid hard failures.
        uq_emp_day = db.execute(text("""
            SELECT 1
            FROM sys.key_constraints
            WHERE type = 'UQ'
              AND name = 'UQ_Planning_EmployeeId_OfficeId_Date'
              AND parent_object_id = OBJECT_ID('workforce.Planning')
        """)).first()
        self._planning_has_uq_employee_office_date = bool(uq_emp_day)
        logger.debug(
            "Planning: preloaded %d offices, %d employees, %d depts, %d teams (legacy_uq_employee_office_date=%s)",
            len(self._ref_office_id_by_accountant), len(self._ref_employee_id_by_source_key),
            len(self._ref_department_id), len(self._ref_team_id),
            self._planning_has_uq_employee_office_date,
        )

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_emp = getattr(self, "_ref_employee_id_by_source_key", {})
        ref_dept = getattr(self, "_ref_department_id", {})
        ref_team = getattr(self, "_ref_team_id", {})
        skip = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_id = ref_office.get(str(r["office_id"]))
            if office_id is None:
                if skip is not None:
                    skip["office_not_found"] += 1
                continue
            employee_id = ref_emp.get(str(r["employee_id"]))
            if employee_id is None:
                if skip is not None:
                    skip["employee_not_found"] += 1
                continue
            dept_sk = str(r.get("department_id") or "")
            team_sk = str(r.get("team_id") or "")
            department_id = ref_dept.get((office_id, dept_sk)) if dept_sk else None
            team_id = ref_team.get((department_id, team_sk)) if department_id and team_sk else None
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "employee_id": employee_id,
                "department_id": department_id,
                "team_id": team_id,
                "date": r["date"],
                "start_time": r.get("start_time"),
                "end_time": r.get("end_time"),
                "hours": r.get("hours"),
                "break_hours": r.get("break_hours"),
                "type": r.get("type"),
                "type_name": r.get("type_name"),
                "project_id": r.get("project_id"),
                "planning_costs": r.get("planning_costs"),
                "workplace_id": r.get("workplace_id"),
                "workplace_name": r.get("workplace_name"),
                "workplace_type": r.get("workplace_type"),
                "labels": r.get("labels"),
                "remarks": r.get("remarks"),
                "start_datetime": r.get("start_datetime"),
                "end_datetime": r.get("end_datetime"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.PlanningStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        n_before_dedupe = len(staging_rows)
        legacy_uq = bool(getattr(self, "_planning_has_uq_employee_office_date", False))

        def _dedupe_rank(row: Dict[str, Any]) -> tuple:
            return (
                row.get("end_datetime") or "",
                row.get("start_datetime") or "",
                str(row.get("source_key") or ""),
            )

        if legacy_uq:
            # Compatibility mode for legacy DB constraint:
            # keep one row per (EmployeeId, OfficeId, Date) to avoid merge failure.
            seen: Dict[tuple, Dict[str, Any]] = {}
            for row in staging_rows:
                k = (row["employee_id"], row["office_id"], row["date"])
                prev = seen.get(k)
                if prev is None or _dedupe_rank(row) >= _dedupe_rank(prev):
                    seen[k] = row
            staging_rows = list(seen.values())
        else:
            # Shift-level mode (preferred): duplicate means same
            # (EmployeeId, OfficeId, Date, StartTime, EndTime).
            seen: Dict[tuple, Dict[str, Any]] = {}
            for row in staging_rows:
                k = (
                    row["employee_id"],
                    row["office_id"],
                    row["date"],
                    row.get("start_time"),
                    row.get("end_time"),
                )
                prev = seen.get(k)
                if prev is None or _dedupe_rank(row) >= _dedupe_rank(prev):
                    seen[k] = row
            staging_rows = list(seen.values())
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if n_before_dedupe > len(staging_rows):
            reason = "duplicate_employee_office_date" if legacy_uq else "duplicate_employee_office_date_start_end"
            skip_reasons[reason] = skip_reasons.get(reason, 0) + (n_before_dedupe - len(staging_rows))
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}
        for start in range(0, len(staging_rows), _PLANNING_STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _PLANNING_STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                ph = f"(:s{b},:k{b},:o{b},:e{b},:d{b},:t{b},:dt{b},:st{b},:et{b},:h{b},:bh{b},:ty{b},:tn{b},:p{b},:pc{b},:wi{b},:wn{b},:wt{b},:l{b},:r{b},:sdt{b},:edt{b})"
                placeholders.append(ph)
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"e{b}"] = row["employee_id"]
                params[f"d{b}"] = row["department_id"]
                params[f"t{b}"] = row["team_id"]
                params[f"dt{b}"] = row["date"]
                params[f"st{b}"] = row["start_time"]
                params[f"et{b}"] = row["end_time"]
                params[f"h{b}"] = row["hours"]
                params[f"bh{b}"] = row["break_hours"]
                params[f"ty{b}"] = row["type"]
                params[f"tn{b}"] = row["type_name"]
                params[f"p{b}"] = row["project_id"]
                params[f"pc{b}"] = row["planning_costs"]
                params[f"wi{b}"] = row["workplace_id"]
                params[f"wn{b}"] = row["workplace_name"]
                params[f"wt{b}"] = row["workplace_type"]
                params[f"l{b}"] = row["labels"]
                params[f"r{b}"] = row["remarks"]
                params[f"sdt{b}"] = row["start_datetime"]
                params[f"edt{b}"] = row["end_datetime"]
            db.execute(text(
                "INSERT INTO workforce.PlanningStaging (SourceSystem, SourceKey, OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        if legacy_uq:
            # Compatibility merge for legacy unique constraint.
            merge_sql = text("""
                MERGE workforce.Planning AS target
                USING (
                    SELECT SourceSystem, SourceKey, OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime
                    FROM (
                        SELECT *,
                               ROW_NUMBER() OVER (
                                   PARTITION BY EmployeeId, OfficeId, Date
                                   ORDER BY EndDateTime DESC, StartDateTime DESC, SourceKey DESC
                               ) AS rn
                        FROM workforce.PlanningStaging
                    ) sub
                    WHERE rn = 1
                ) AS source
                ON target.EmployeeId = source.EmployeeId
                   AND target.OfficeId = source.OfficeId
                   AND target.Date = source.Date
                WHEN MATCHED THEN UPDATE SET
                    SourceSystem = source.SourceSystem, SourceKey = source.SourceKey,
                    OfficeId = source.OfficeId, EmployeeId = source.EmployeeId, DepartmentId = source.DepartmentId, TeamId = source.TeamId,
                    Date = source.Date, StartTime = source.StartTime, EndTime = source.EndTime, Hours = source.Hours, BreakHours = source.BreakHours,
                    Type = source.Type, TypeName = source.TypeName, ProjectId = source.ProjectId, PlanningCosts = source.PlanningCosts,
                    WorkplaceId = source.WorkplaceId, WorkplaceName = source.WorkplaceName, WorkplaceType = source.WorkplaceType, Labels = source.Labels, Remarks = source.Remarks,
                    StartDateTime = source.StartDateTime, EndDateTime = source.EndDateTime, LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN INSERT (OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
                VALUES (source.OfficeId, source.EmployeeId, source.DepartmentId, source.TeamId, source.Date, source.StartTime, source.EndTime, source.Hours, source.BreakHours, source.Type, source.TypeName, source.ProjectId, source.PlanningCosts, source.WorkplaceId, source.WorkplaceName, source.WorkplaceType, source.Labels, source.Remarks, source.StartDateTime, source.EndDateTime, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
                OUTPUT $action AS action;
            """)
        else:
            # Preferred merge: one planning row per shift-level business key
            # (EmployeeId, OfficeId, Date, StartTime, EndTime).
            merge_sql = text("""
                MERGE workforce.Planning AS target
                USING (
                    SELECT SourceSystem, SourceKey, OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime
                    FROM (
                        SELECT *,
                               ROW_NUMBER() OVER (
                                   PARTITION BY EmployeeId, OfficeId, Date, StartTime, EndTime
                                   ORDER BY EndDateTime DESC, StartDateTime DESC, SourceKey DESC
                               ) AS rn
                        FROM workforce.PlanningStaging
                    ) sub
                    WHERE rn = 1
                ) AS source
                ON target.EmployeeId = source.EmployeeId
                   AND target.OfficeId = source.OfficeId
                   AND target.Date = source.Date
                   AND (
                        (target.StartTime = source.StartTime)
                        OR (target.StartTime IS NULL AND source.StartTime IS NULL)
                   )
                   AND (
                        (target.EndTime = source.EndTime)
                        OR (target.EndTime IS NULL AND source.EndTime IS NULL)
                   )
                WHEN MATCHED THEN UPDATE SET
                    SourceSystem = source.SourceSystem, SourceKey = source.SourceKey,
                    OfficeId = source.OfficeId, EmployeeId = source.EmployeeId, DepartmentId = source.DepartmentId, TeamId = source.TeamId,
                    Date = source.Date, StartTime = source.StartTime, EndTime = source.EndTime, Hours = source.Hours, BreakHours = source.BreakHours,
                    Type = source.Type, TypeName = source.TypeName, ProjectId = source.ProjectId, PlanningCosts = source.PlanningCosts,
                    WorkplaceId = source.WorkplaceId, WorkplaceName = source.WorkplaceName, WorkplaceType = source.WorkplaceType, Labels = source.Labels, Remarks = source.Remarks,
                    StartDateTime = source.StartDateTime, EndDateTime = source.EndDateTime, LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
                WHEN NOT MATCHED THEN INSERT (OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
                VALUES (source.OfficeId, source.EmployeeId, source.DepartmentId, source.TeamId, source.Date, source.StartTime, source.EndTime, source.Hours, source.BreakHours, source.Type, source.TypeName, source.ProjectId, source.PlanningCosts, source.WorkplaceId, source.WorkplaceName, source.WorkplaceType, source.Labels, source.Remarks, source.StartDateTime, source.EndDateTime, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
                OUTPUT $action AS action;
            """)
        merge_result = db.execute(merge_sql)
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.PlanningStaging"))
        return {"records_synced": len(staging_rows), "records_inserted": action_counts["INSERT"], "records_updated": action_counts["UPDATE"], "records_skipped": skipped, "skip_reasons": skip_reasons}

    def finalize_bulk_upsert(self, db: Session, all_records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Remove stale planning records that Nostradamus no longer returns.

        Runs once after ALL chunks have been MERGEd.  Repopulates the staging
        table with every record's business key so the DELETE … NOT IN subquery
        covers the full sync batch, not just a single chunk.

        Uses (EmployeeId, OfficeId, Date, StartTime, EndTime) as the identity
        to match the MERGE key in upsert_bulk (shift-level mode).
        """
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(all_records)
        dates_in_batch = {r["date"] for r in staging_rows if r.get("date")}
        if not staging_rows or not dates_in_batch:
            return {"records_deleted": 0}

        db.execute(text("TRUNCATE TABLE workforce.PlanningStaging"))
        for start in range(0, len(staging_rows), _PLANNING_STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _PLANNING_STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                ph = f"(:s{b},:k{b},:o{b},:e{b},:d{b},:t{b},:dt{b},:st{b},:et{b},:h{b},:bh{b},:ty{b},:tn{b},:p{b},:pc{b},:wi{b},:wn{b},:wt{b},:l{b},:r{b},:sdt{b},:edt{b})"
                placeholders.append(ph)
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"e{b}"] = row["employee_id"]
                params[f"d{b}"] = row["department_id"]
                params[f"t{b}"] = row["team_id"]
                params[f"dt{b}"] = row["date"]
                params[f"st{b}"] = row["start_time"]
                params[f"et{b}"] = row["end_time"]
                params[f"h{b}"] = row["hours"]
                params[f"bh{b}"] = row["break_hours"]
                params[f"ty{b}"] = row["type"]
                params[f"tn{b}"] = row["type_name"]
                params[f"p{b}"] = row["project_id"]
                params[f"pc{b}"] = row["planning_costs"]
                params[f"wi{b}"] = row["workplace_id"]
                params[f"wn{b}"] = row["workplace_name"]
                params[f"wt{b}"] = row["workplace_type"]
                params[f"l{b}"] = row["labels"]
                params[f"r{b}"] = row["remarks"]
                params[f"sdt{b}"] = row["start_datetime"]
                params[f"edt{b}"] = row["end_datetime"]
            db.execute(text(
                "INSERT INTO workforce.PlanningStaging (SourceSystem, SourceKey, OfficeId, EmployeeId, DepartmentId, TeamId, Date, StartTime, EndTime, Hours, BreakHours, Type, TypeName, ProjectId, PlanningCosts, WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks, StartDateTime, EndDateTime) "
                "VALUES " + ", ".join(placeholders)
            ), params)

        min_date = min(dates_in_batch)
        max_date = max(dates_in_batch)

        legacy_uq = bool(getattr(self, "_planning_has_uq_employee_office_date", False))
        if legacy_uq:
            del_result = db.execute(text(
                "DELETE FROM workforce.Planning "
                "WHERE SourceSystem = :src_sys "
                "AND Date >= :min_date AND Date <= :max_date "
                "AND NOT EXISTS ("
                "  SELECT 1 FROM workforce.PlanningStaging s "
                "  WHERE s.SourceSystem = workforce.Planning.SourceSystem "
                "    AND s.EmployeeId = workforce.Planning.EmployeeId "
                "    AND s.OfficeId = workforce.Planning.OfficeId "
                "    AND s.Date = workforce.Planning.Date"
                ")"
            ), {"src_sys": self.source_system, "min_date": min_date, "max_date": max_date})
        else:
            del_result = db.execute(text(
                "DELETE FROM workforce.Planning "
                "WHERE SourceSystem = :src_sys "
                "AND Date >= :min_date AND Date <= :max_date "
                "AND NOT EXISTS ("
                "  SELECT 1 FROM workforce.PlanningStaging s "
                "  WHERE s.SourceSystem = workforce.Planning.SourceSystem "
                "    AND s.EmployeeId = workforce.Planning.EmployeeId "
                "    AND s.OfficeId = workforce.Planning.OfficeId "
                "    AND s.Date = workforce.Planning.Date "
                "    AND ("
                "      (s.StartTime = workforce.Planning.StartTime) "
                "      OR (s.StartTime IS NULL AND workforce.Planning.StartTime IS NULL)"
                "    ) "
                "    AND ("
                "      (s.EndTime = workforce.Planning.EndTime) "
                "      OR (s.EndTime IS NULL AND workforce.Planning.EndTime IS NULL)"
                "    )"
                ")"
            ), {"src_sys": self.source_system, "min_date": min_date, "max_date": max_date})

        records_deleted = del_result.rowcount
        if records_deleted > 0:
            logger.info(
                "Stale delete: removed %d orphaned planning records (date range %s to %s)",
                records_deleted, min_date, max_date,
            )

        db.execute(text("TRUNCATE TABLE workforce.PlanningStaging"))
        return {"records_deleted": records_deleted}

    def fetch_workforce_data(self, payload_json: Dict[str, Any]):
        """Apply BI interface defaults for planning (start, end, state) then fetch from L4b.
        Defaults: start = 1 week ago, end = today, state = 1 (published only).
        See https://nostradamus.atlassian.net/wiki/spaces/ED/pages/487587843/BI+interface
        """
        global _logged_planning_time_format
        _logged_planning_time_format = False
        payload = dict(payload_json) if payload_json else {}
        # BI interface: start default 1 week ago, end default empty (we use today for bounded sync)
        if "date_from" not in payload:
            payload["date_from"] = (date.today() - timedelta(days=7)).isoformat()
        if "date_to" not in payload:
            payload["date_to"] = date.today().isoformat()
        if "state" not in payload:
            payload["state"] = 1  # 1 = published week rosters only (BI interface default)
        logger.info("Planning sync filters: date_from=%s, date_to=%s, state=%s", payload.get("date_from"), payload.get("date_to"), payload.get("state"))
        return super().fetch_workforce_data(payload)

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform planning record from Nostradamus planning element.
        SDK fields: office_id, card_id, planning_department_id, planning_team_id,
        planning_date, planning_start, planning_end, planning_hours, planning_costs,
        planning_break, planning_project_id, planning_type_id,
        planning_workplace_id, planning_workspace_name, planning_workspace_type,
        planning_labels, planning_remarks (no planning_id; we generate source_key).
        """
        # Employee: SDK uses card_id (INT); support variants for robustness
        employee_id = (
            record.get("card_id")
            or record.get("employee_id")
            or record.get("CardId")
            or record.get("planning_card_id")
        )
        if employee_id is not None:
            employee_id = str(employee_id).strip() or None
        if not employee_id:
            self._skip_reasons["no_employee_id"] += 1
            return {}

        # DB constraint CK_Planning_HoursPositive: Hours must be NULL or > 0
        raw_hours = record.get("planning_hours") or record.get("hours")
        if raw_hours is not None:
            try:
                h = float(raw_hours)
                if h <= 0:
                    self._skip_reasons["hours_not_positive"] += 1
                    return {}
            except (TypeError, ValueError):
                pass

        # SDK: office_id, planning_date, planning_start, planning_end (time-only; end can be 32:00 = next day 08:00)
        office_id = record.get("office_id") or record.get("planning_office_id")
        date_val = record.get("planning_date") or record.get("date")
        raw_start = record.get("planning_start") or record.get("start_time")
        raw_end = record.get("planning_end") or record.get("end_time")
        start_time, start_extra_days = _parse_planning_time(raw_start)
        end_time, end_extra_days = _parse_planning_time(raw_end)
        # Build StartDateTime / EndDateTime: date + time, with end_extra_days for overnight (end mod 24 + days)
        start_datetime = None
        end_datetime = None
        if date_val and isinstance(date_val, str) and (start_time or end_time):
            try:
                base_date = datetime.strptime(date_val.strip()[:10], "%Y-%m-%d").date()
                if start_time:
                    start_datetime = f"{base_date.isoformat()} {start_time}"
                if end_time:
                    end_date = base_date + timedelta(days=end_extra_days)
                    end_datetime = f"{end_date.isoformat()} {end_time}"
            except (ValueError, TypeError):
                pass
        # Log once per run what Nostradamus actually sends
        global _logged_planning_time_format
        if not _logged_planning_time_format and (raw_start is not None or raw_end is not None):
            _logged_planning_time_format = True
            logger.info(
                "Nostradamus planning time format (first record): planning_start=%r, planning_end=%r -> end_extra_days=%s",
                raw_start, raw_end, end_extra_days,
            )
        return {
            "office_id": office_id,
            "employee_id": employee_id,
            "department_id": record.get("planning_department_id") or record.get("department_id"),
            "team_id": record.get("planning_team_id") or record.get("team_id"),
            "date": date_val,
            "start_time": start_time,
            "end_time": end_time,
            "start_datetime": start_datetime,
            "end_datetime": end_datetime,
            "hours": record.get("planning_hours") or record.get("hours"),
            "break_hours": record.get("planning_break") or record.get("break_hours"),
            "type": record.get("planning_type_id") or record.get("type") or record.get("planning_type"),
            "type_name": record.get("planning_type_name") or record.get("type_name"),
            "project_id": record.get("planning_project_id") or record.get("project_id"),
            "planning_costs": record.get("planning_costs"),
            "workplace_id": record.get("planning_workplace_id"),
            "workplace_name": record.get("planning_workspace_name"),
            "workplace_type": record.get("planning_workspace_type"),
            "labels": record.get("planning_labels"),
            "remarks": record.get("planning_remarks"),
            "source_key": record.get("planning_id") or record.get("id"),
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite fallback key for planning when no stable planning_id is provided.
        Includes shift-defining fields so multiple shifts on the same day do not collide.
        """
        employee_id = str(record.get("employee_id", ""))
        office_id = str(record.get("office_id", ""))
        date_str = str(record.get("date", ""))
        start_time = str(record.get("start_time") or "")
        end_time = str(record.get("end_time") or "")
        workplace_id = str(record.get("workplace_id") or "")
        project_id = str(record.get("project_id") or "")
        planning_type = str(record.get("type") or "")
        return f"{employee_id}:{office_id}:{date_str}:{start_time}:{end_time}:{workplace_id}:{project_id}:{planning_type}"
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> bool:
        """Upsert planning record using MERGE statement.
        Planning office is the shift location; employee may belong to a different (home) office,
        so we resolve Office and Employee independently.
        """
        office_accountant_id = str(record["office_id"])  # planning API uses Nostradamus AccountantId
        employee_source_key = str(record["employee_id"])
        dept_source_key = str(record.get("department_id", ""))
        team_source_key = str(record.get("team_id", ""))

        # 1) Resolve office by AccountantId (shift location)
        office_row = db.execute(
            text("SELECT OfficeId FROM workforce.Offices WHERE AccountantId = :aid"),
            {"aid": office_accountant_id},
        ).first()
        if not office_row:
            self._skip_reasons["office_not_found"] += 1
            logger.debug(
                "Office not found for planning %s (office_id/AccountantId=%s). Skipping.",
                source_key, office_accountant_id,
            )
            return
        office_id = office_row[0]

        # 2) Resolve employee by SourceKey only (employee can be planned at any office)
        employee_row = db.execute(
            text(
                "SELECT EmployeeId FROM workforce.Employees "
                "WHERE SourceSystem = :source_system AND SourceKey = :employee_source_key"
            ),
            {
                "source_system": self.source_system,
                "employee_source_key": employee_source_key,
            },
        ).first()
        if not employee_row:
            self._skip_reasons["employee_not_found"] += 1
            logger.debug(
                "Employee not found for planning %s (employee_id=%s, office_id/AccountantId=%s). Skipping.",
                source_key, employee_source_key, office_accountant_id,
            )
            return
        employee_id = employee_row[0]

        # 3) Optional: resolve department and team for the planning office
        dept_team_row = db.execute(
            text("""
                SELECT d.DepartmentId, t.TeamId
                FROM workforce.Departments d
                LEFT JOIN workforce.Teams t ON t.DepartmentId = d.DepartmentId
                    AND t.SourceSystem = :source_system AND t.SourceKey = :team_source_key
                WHERE d.OfficeId = :office_id
                    AND d.SourceSystem = :source_system AND d.SourceKey = :dept_source_key
            """),
            {
                "office_id": office_id,
                "source_system": self.source_system,
                "dept_source_key": dept_source_key,
                "team_source_key": team_source_key,
            },
        ).first()
        department_id = dept_team_row[0] if dept_team_row else None
        team_id = dept_team_row[1] if dept_team_row and dept_team_row[1] else None

        # Defensive: ensure StartTime/EndTime are valid TIME (no 24+ hours); SQL Server rejects e.g. 32:00:00
        start_time, _ = _parse_planning_time(record.get("start_time"))
        end_time, _ = _parse_planning_time(record.get("end_time"))
        
        # Upsert planning (includes optional workplace, labels, remarks from SDK)
        sql = text("""
            MERGE workforce.Planning AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    EmployeeId = :employee_id,
                    DepartmentId = :department_id,
                    TeamId = :team_id,
                    Date = :date,
                    StartTime = :start_time,
                    EndTime = :end_time,
                    Hours = :hours,
                    BreakHours = :break_hours,
                    Type = :type,
                    TypeName = :type_name,
                    ProjectId = :project_id,
                    PlanningCosts = :planning_costs,
                    WorkplaceId = :workplace_id,
                    WorkplaceName = :workplace_name,
                    WorkplaceType = :workplace_type,
                    Labels = :labels,
                    Remarks = :remarks,
                    StartDateTime = :start_datetime,
                    EndDateTime = :end_datetime,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, EmployeeId, DepartmentId, TeamId, Date,
                    StartTime, EndTime, Hours, BreakHours, Type, TypeName,
                    ProjectId, PlanningCosts,
                    WorkplaceId, WorkplaceName, WorkplaceType, Labels, Remarks,
                    StartDateTime, EndDateTime,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :employee_id, :department_id, :team_id, :date,
                    :start_time, :end_time, :hours, :break_hours, :type, :type_name,
                    :project_id, :planning_costs,
                    :workplace_id, :workplace_name, :workplace_type, :labels, :remarks,
                    :start_datetime, :end_datetime,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                );
        """)
        
        db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "employee_id": employee_id,
            "department_id": department_id,
            "team_id": team_id,
            "date": record["date"],
            "start_time": start_time,
            "end_time": end_time,
            "start_datetime": record.get("start_datetime"),
            "end_datetime": record.get("end_datetime"),
            "hours": record.get("hours"),
            "break_hours": record.get("break_hours"),
            "type": record.get("type"),
            "type_name": record.get("type_name"),
            "project_id": record.get("project_id"),
            "planning_costs": record.get("planning_costs"),
            "workplace_id": record.get("workplace_id"),
            "workplace_name": record.get("workplace_name"),
            "workplace_type": record.get("workplace_type"),
            "labels": record.get("labels"),
            "remarks": record.get("remarks"),
        })
        return True

    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        **kwargs,
    ) -> Dict[str, Any]:
        """Run base upsert and attach skip_reasons to the result for diagnostics."""
        self._skip_reasons = defaultdict(int)
        stats = super().upsert_workforce_data(data, payload_json, **kwargs)
        if self._skip_reasons:
            stats["skip_reasons"] = dict(self._skip_reasons)
            logger.info(
                "Planning skip reasons: %s",
                dict(self._skip_reasons),
            )
        return stats

