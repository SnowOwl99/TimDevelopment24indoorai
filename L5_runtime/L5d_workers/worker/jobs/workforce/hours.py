"""
Sync job for workforce.Hours table.
"""

import logging
from collections import defaultdict
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


# SQL Server hard limit is 2100 parameters per statement.
# Hours staging insert has 14 bind params per row; keep safety margin below limit.
_HOURS_STAGING_INSERT_BATCH = 140

class HoursSyncJob(WorkforceSyncJobBase):
    """Sync job for worked hours/uren data. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Hours",
            l4b_endpoint="/nostradamus/hours",
            bulk_upsert_chunk_size=3000,
        )
        self._skip_reasons: Dict[str, int] = defaultdict(int)

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load offices, employees, departments, teams for bulk lookup (ADR-0008)."""
        office_rows = db.execute(text("SELECT AccountantId, OfficeId FROM workforce.Offices")).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in office_rows}
        emp_rows = db.execute(text(
            "SELECT SourceKey, EmployeeId, OfficeId FROM workforce.Employees WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_employee_by_source_key = {str(r[0]): (r[1], r[2]) for r in emp_rows}
        dept_rows = db.execute(text(
            "SELECT OfficeId, SourceKey, DepartmentId FROM workforce.Departments WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_department_id = {(r[0], str(r[1])): r[2] for r in dept_rows}
        team_rows = db.execute(text(
            "SELECT DepartmentId, SourceKey, TeamId FROM workforce.Teams WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_team_id = {(r[0], str(r[1])): r[2] for r in team_rows}
        # Detect runtime schema capability for EnterTime/ExitTime:
        # - TIME: cannot represent cross-midnight shifts with date context.
        # - DATETIME2: can represent cross-midnight shifts.
        time_type_rows = db.execute(text("""
            SELECT COLUMN_NAME, DATA_TYPE
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = 'workforce'
              AND TABLE_NAME = 'Hours'
              AND COLUMN_NAME IN ('EnterTime', 'ExitTime')
        """)).fetchall()
        data_types = {str(r[1]).lower() for r in time_type_rows}
        self._hours_datetime_supported = ("datetime2" in data_types or "datetime" in data_types)
        logger.debug(
            "Hours: preloaded %d offices, %d employees, %d depts, %d teams (datetime_supported=%s)",
            len(self._ref_office_id_by_accountant), len(self._ref_employee_by_source_key),
            len(self._ref_department_id), len(self._ref_team_id),
            self._hours_datetime_supported,
        )

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_emp = getattr(self, "_ref_employee_by_source_key", {})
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
            emp = ref_emp.get(str(r["employee_id"]))
            if not emp:
                if skip is not None:
                    skip["employee_not_found"] += 1
                continue
            employee_id, _emp_office_id = emp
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
                "hours": r["hours"],
                "enter_time": r.get("enter_time"),
                "exit_time": r.get("exit_time"),
                "break_hours": r.get("break_hours"),
                "type": r.get("type"),
                "type_name": r.get("type_name"),
                "project_id": r.get("project_id"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.HoursStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}
        for start in range(0, len(staging_rows), _HOURS_STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _HOURS_STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(
                    f"(:s{b},:k{b},:o{b},:e{b},:d{b},:t{b},:dt{b},:h{b},:en{b},:ex{b},:bh{b},:ty{b},:tn{b},:p{b})"
                )
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"e{b}"] = row["employee_id"]
                params[f"d{b}"] = row["department_id"]
                params[f"t{b}"] = row["team_id"]
                params[f"dt{b}"] = row["date"]
                params[f"h{b}"] = row["hours"]
                params[f"en{b}"] = row["enter_time"]
                params[f"ex{b}"] = row["exit_time"]
                params[f"bh{b}"] = row["break_hours"]
                params[f"ty{b}"] = row["type"]
                params[f"tn{b}"] = row["type_name"]
                params[f"p{b}"] = row["project_id"]
            db.execute(text(
                "INSERT INTO workforce.HoursStaging (SourceSystem, SourceKey, OfficeId, EmployeeId, DepartmentId, TeamId, Date, Hours, EnterTime, ExitTime, BreakHours, Type, TypeName, ProjectId) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        merge_result = db.execute(text("""
            MERGE workforce.Hours AS target
            USING workforce.HoursStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId, EmployeeId = source.EmployeeId, DepartmentId = source.DepartmentId, TeamId = source.TeamId,
                Date = source.Date, Hours = source.Hours, EnterTime = source.EnterTime, ExitTime = source.ExitTime, BreakHours = source.BreakHours,
                Type = source.Type, TypeName = source.TypeName, ProjectId = source.ProjectId, LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (OfficeId, EmployeeId, DepartmentId, TeamId, Date, Hours, EnterTime, ExitTime, BreakHours, Type, TypeName, ProjectId, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (source.OfficeId, source.EmployeeId, source.DepartmentId, source.TeamId, source.Date, source.Hours, source.EnterTime, source.ExitTime, source.BreakHours, source.Type, source.TypeName, source.ProjectId, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1

        db.execute(text("TRUNCATE TABLE workforce.HoursStaging"))
        return {
            "records_synced": len(staging_rows),
            "records_inserted": action_counts["INSERT"],
            "records_updated": action_counts["UPDATE"],
            "records_skipped": skipped,
            "skip_reasons": skip_reasons,
        }

    def finalize_bulk_upsert(self, db: Session, all_records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Remove stale hours records that Nostradamus no longer returns.

        Runs once after ALL chunks have been MERGEd. Populates the staging
        table with every record's SourceKey so the DELETE … NOT IN subquery
        covers the full sync batch, not just a single chunk.
        """
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(all_records)
        dates_in_batch = {r["date"] for r in staging_rows if r.get("date")}
        if not staging_rows or not dates_in_batch:
            return {"records_deleted": 0}

        db.execute(text("TRUNCATE TABLE workforce.HoursStaging"))
        for start in range(0, len(staging_rows), _HOURS_STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _HOURS_STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(
                    f"(:s{b},:k{b},:o{b},:e{b},:d{b},:t{b},:dt{b},:h{b},:en{b},:ex{b},:bh{b},:ty{b},:tn{b},:p{b})"
                )
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"e{b}"] = row["employee_id"]
                params[f"d{b}"] = row["department_id"]
                params[f"t{b}"] = row["team_id"]
                params[f"dt{b}"] = row["date"]
                params[f"h{b}"] = row["hours"]
                params[f"en{b}"] = row["enter_time"]
                params[f"ex{b}"] = row["exit_time"]
                params[f"bh{b}"] = row["break_hours"]
                params[f"ty{b}"] = row["type"]
                params[f"tn{b}"] = row["type_name"]
                params[f"p{b}"] = row["project_id"]
            db.execute(text(
                "INSERT INTO workforce.HoursStaging (SourceSystem, SourceKey, OfficeId, EmployeeId, DepartmentId, TeamId, Date, Hours, EnterTime, ExitTime, BreakHours, Type, TypeName, ProjectId) "
                "VALUES " + ", ".join(placeholders)
            ), params)

        min_date = min(dates_in_batch)
        max_date = max(dates_in_batch)
        del_result = db.execute(text(
            "DELETE FROM workforce.Hours "
            "WHERE SourceSystem = :src_sys "
            "AND Date >= :min_date AND Date <= :max_date "
            "AND SourceKey NOT IN ("
            "  SELECT SourceKey FROM workforce.HoursStaging WHERE SourceSystem = :src_sys"
            ")"
        ), {"src_sys": self.source_system, "min_date": min_date, "max_date": max_date})
        records_deleted = del_result.rowcount
        if records_deleted > 0:
            logger.info(
                "Stale delete: removed %d orphaned hours records (date range %s to %s)",
                records_deleted, min_date, max_date,
            )

        db.execute(text("TRUNCATE TABLE workforce.HoursStaging"))
        return {"records_deleted": records_deleted}

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform hours record from L4b format.
        
        SDK fields:
        - hour_enter (DATETIME) -> enter_time (DATETIME2) - store full datetime string
        - hour_exit (DATETIME) -> exit_time (DATETIME2) - store full datetime string
        - hour_break (FLOAT/STRING) -> break_hours (DECIMAL) - convert to float
        
        Note: EnterTime and ExitTime are now DATETIME2(7) to support cross-day shifts (night shifts).
        """
        # Store full datetime strings (DATETIME2 can handle cross-day shifts)
        enter_time = None
        exit_time = None
        hour_enter = record.get("hour_enter")
        hour_exit = record.get("hour_exit")
        
        if hour_enter:
            # Store full datetime string (e.g., "2026-01-19 09:00:00")
            # SQL Server will parse it as DATETIME2
            if isinstance(hour_enter, str):
                # Validate it's a proper datetime format
                if hour_enter and not hour_enter.startswith("0000-00-00"):
                    enter_time = hour_enter
                else:
                    # Invalid datetime - set to NULL
                    enter_time = None
            else:
                enter_time = str(hour_enter) if hour_enter else None
        
        if hour_exit:
            # Check if exit time is invalid (MySQL zero date "0000-00-00 00:00:00")
            if isinstance(hour_exit, str) and hour_exit.startswith("0000-00-00"):
                # Invalid/missing exit time - set to NULL
                exit_time = None
            elif isinstance(hour_exit, str):
                # Store full datetime string - DATETIME2 can handle cross-day shifts
                exit_time = hour_exit
            else:
                exit_time = str(hour_exit) if hour_exit else None
        
        # Validate ExitTime > EnterTime and calculate hours from datetime values
        # This ensures data consistency - hours are calculated from actual times, not API values
        hours = None
        if enter_time and exit_time:
            try:
                from datetime import datetime
                enter_dt = datetime.fromisoformat(enter_time.replace(' ', 'T'))
                exit_dt = datetime.fromisoformat(exit_time.replace(' ', 'T'))
                
                # Check date component first (exit date should be >= enter date)
                enter_date = enter_dt.date()
                exit_date = exit_dt.date()
                
                if exit_date < enter_date:
                    # Exit date is before enter date - invalid data
                    self._skip_reasons["exit_date_before_enter"] += 1
                    hour_id = record.get("hour_id") or record.get("id", "unknown")
                    logger.debug(
                        "Invalid date data: ExitDate (%s) before EnterDate (%s) for hour_id=%s. Skipping.",
                        exit_date, enter_date, hour_id,
                    )
                    return None  # Skip invalid records

                # Check full datetime (exit must be after enter)
                if exit_dt <= enter_dt:
                    self._skip_reasons["exit_not_after_enter"] += 1
                    hour_id = record.get("hour_id") or record.get("id", "unknown")
                    logger.debug(
                        "Invalid time data: ExitTime (%s) is not after EnterTime (%s) for hour_id=%s. Skipping.",
                        exit_time, enter_time, hour_id,
                    )
                    return None  # Skip invalid records

                # DB safeguard: TIME columns cannot store overnight chronology.
                # If schema is TIME-based, reject cross-midnight records proactively
                # so MERGE does not fail on CK_Hours_ExitTimeAfterEnterTime.
                if not getattr(self, "_hours_datetime_supported", False):
                    if exit_dt.time() <= enter_dt.time():
                        self._skip_reasons["cross_midnight_not_supported"] += 1
                        hour_id = record.get("hour_id") or record.get("id", "unknown")
                        logger.debug(
                            "Cross-midnight hour_id=%s skipped (TIME schema): enter=%s exit=%s",
                            hour_id, enter_time, exit_time,
                        )
                        return None
                
                # Calculate gross hours from EnterTime and ExitTime
                time_diff = exit_dt - enter_dt
                hours = time_diff.total_seconds() / 3600.0

            except (ValueError, AttributeError) as e:
                self._skip_reasons["parse_error"] += 1
                hour_id = record.get("hour_id") or record.get("id", "unknown")
                logger.debug(
                    "Failed to parse datetime for hour_id=%s: %s. Skipping.", hour_id, e,
                )
                return None

        elif enter_time and not exit_time:
            self._skip_reasons["shift_not_ended"] += 1
            logger.debug(
                "Shift not yet ended for hour_id=%s (ExitTime NULL). Skipping.",
                record.get("hour_id") or record.get("id", "unknown"),
            )
            return None

        elif not enter_time:
            self._skip_reasons["missing_enter_time"] += 1
            logger.debug(
                "Missing EnterTime for hour_id=%s. Skipping.",
                record.get("hour_id") or record.get("id", "unknown"),
            )
            return None

        # Parse break hours and subtract from gross hours (breaks are unpaid)
        break_hours = None
        hour_break = record.get("hour_break")
        if hour_break is not None and hour_break != "":
            try:
                break_hours = float(hour_break)
                if break_hours < 0:
                    logger.warning(
                        f"Negative break hours: {break_hours} for hour_id={record.get('hour_id')}. "
                        f"Setting to 0."
                    )
                    break_hours = 0.0
            except (ValueError, TypeError):
                break_hours = None

        if hours is not None and break_hours is not None and break_hours > 0:
            hours -= break_hours

        # Validate net hours is positive (constraint requirement: Hours > 0)
        if hours is None or hours <= 0:
            self._skip_reasons["invalid_hours"] += 1
            logger.debug(
                "Invalid net hours (%s) for hour_id=%s (after break subtraction). Skipping.",
                hours, record.get("hour_id") or record.get("id", "unknown"),
            )
            return None

        return {
            "office_id": record.get("hour_office_id") or record.get("office_id"),
            "employee_id": record.get("employee_id") or record.get("card_id"),
            "department_id": record.get("department_id") or record.get("hour_department_id"),
            "team_id": record.get("team_id") or record.get("hour_team_id"),
            "date": record.get("date") or record.get("hour_date"),
            "hours": hours,
            "enter_time": enter_time,
            "exit_time": exit_time,
            "break_hours": break_hours,
            "type": record.get("type") or record.get("hour_type"),
            "type_name": record.get("type_name") or record.get("hour_type_name"),
            "project_id": record.get("project_id") or record.get("hour_project_id"),
            "source_key": record.get("id") or record.get("hour_id"),
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite source key: employee_id + office_id + date."""
        employee_id = str(record.get("employee_id", ""))
        office_id = str(record.get("office_id", ""))
        date_str = str(record.get("date", ""))
        return f"{employee_id}:{office_id}:{date_str}"
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> bool:
        """Upsert hours record using MERGE statement."""
        # Lookup foreign keys
        # Match office by AccountantId (numeric ID) instead of SourceKey (hashed)
        lookup_sql = text("""
            SELECT 
                o.OfficeId,
                e.EmployeeId,
                d.DepartmentId,
                t.TeamId
            FROM workforce.Offices o
            CROSS JOIN workforce.Employees e
            LEFT JOIN workforce.Departments d ON d.OfficeId = o.OfficeId
                AND d.SourceSystem = :source_system
                AND d.SourceKey = :dept_source_key
            LEFT JOIN workforce.Teams t ON t.DepartmentId = d.DepartmentId
                AND t.SourceSystem = :source_system
                AND t.SourceKey = :team_source_key
            WHERE o.AccountantId = :office_accountant_id
                AND e.SourceSystem = :source_system
                AND e.SourceKey = :employee_source_key
        """)
        
        office_accountant_id = str(record["office_id"])  # office_id from hours API is the AccountantId
        employee_source_key = str(record["employee_id"])
        dept_source_key = str(record.get("department_id", ""))
        team_source_key = str(record.get("team_id", ""))
        
        lookup_result = db.execute(lookup_sql, {
            "office_accountant_id": office_accountant_id,
            "source_system": self.source_system,
            "employee_source_key": employee_source_key,
            "dept_source_key": dept_source_key,
            "team_source_key": team_source_key,
        }).first()
        
        if not lookup_result:
            # Check what exists to set skip_reason
            check_office_sql = text("""
                SELECT AccountantId, Name FROM workforce.Offices
                WHERE AccountantId = :office_accountant_id
            """)
            office_exists = db.execute(check_office_sql, {
                "office_accountant_id": office_accountant_id,
            }).first()

            check_employee_sql = text("""
                SELECT SourceKey FROM workforce.Employees
                WHERE SourceSystem = :source_system AND SourceKey = :employee_source_key
            """)
            employee_exists = db.execute(check_employee_sql, {
                "source_system": self.source_system,
                "employee_source_key": employee_source_key,
            }).first()

            if not office_exists:
                self._skip_reasons["office_not_found"] += 1
                logger.debug(
                    "Office not found for hours %s (office_id/AccountantId=%s). Skipping.",
                    source_key, office_accountant_id,
                )
            elif not employee_exists:
                self._skip_reasons["employee_not_found"] += 1
                logger.debug(
                    "Employee not found for hours %s (employee_id=%s). Skipping.",
                    source_key, employee_source_key,
                )
            else:
                self._skip_reasons["office_employee_mismatch"] += 1
                logger.debug(
                    "Office/Employee relationship not found for hours %s. Skipping.",
                    source_key,
                )
            return False
        
        office_id, employee_id, department_id, team_id = lookup_result
        
        # MERGE on SourceKey (hour_id) - each shift is a separate record
        # This allows employees to have multiple shifts on the same day (e.g., morning + afternoon)
        sql = text("""
            MERGE workforce.Hours AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    EmployeeId = :employee_id,
                    DepartmentId = :department_id,
                    TeamId = :team_id,
                    Date = :date,
                    Hours = :hours,
                    EnterTime = :enter_time,
                    ExitTime = :exit_time,
                    BreakHours = :break_hours,
                    Type = :type,
                    TypeName = :type_name,
                    ProjectId = :project_id,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, EmployeeId, DepartmentId, TeamId, Date, Hours,
                    EnterTime, ExitTime, BreakHours, Type, TypeName, ProjectId,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :employee_id, :department_id, :team_id, :date, :hours,
                    :enter_time, :exit_time, :break_hours, :type, :type_name, :project_id,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                );
        """)
        
        try:
            db.execute(sql, {
                "employee_id": employee_id,
                "office_id": office_id,
                "date": record["date"],
                "source_key": source_key,
                "source_system": self.source_system,
                "department_id": department_id,
                "team_id": team_id,
                "hours": record["hours"],
                "enter_time": record.get("enter_time"),
                "exit_time": record.get("exit_time"),
                "break_hours": record.get("break_hours"),
                "type": record.get("type"),
                "type_name": record.get("type_name"),
                "project_id": record.get("project_id"),
            })
        except Exception as e:
            self._skip_reasons["upsert_error"] += 1
            logger.error(
                "Error upserting hours record %s (employee=%s, office=%s, date=%s): %s",
                source_key, employee_id, office_id, record["date"], e,
            )
            return False

        return True

    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        **kwargs,
    ) -> Dict[str, Any]:
        """Run base upsert and attach skip_reasons for diagnostics."""
        self._skip_reasons = defaultdict(int)
        stats = super().upsert_workforce_data(data, payload_json, **kwargs)
        if self._skip_reasons:
            stats["skip_reasons"] = dict(self._skip_reasons)
            logger.info("Hours skip reasons: %s", dict(self._skip_reasons))
        return stats
