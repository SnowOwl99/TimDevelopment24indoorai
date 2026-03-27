"""
Sync job for workforce.Sickness table.
"""

import logging
from collections import defaultdict
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 200


class SicknessSyncJob(WorkforceSyncJobBase):
    """Sync job for sickness/ziekte data. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Sickness",
            l4b_endpoint="/nostradamus/sickness",
            bulk_upsert_chunk_size=3000,
        )

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load (office_id, employee_source_key) -> employee_id for bulk lookup (employee must be in office)."""
        office_rows = db.execute(text("SELECT AccountantId, OfficeId FROM workforce.Offices")).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in office_rows}
        emp_rows = db.execute(text(
            "SELECT OfficeId, SourceKey, EmployeeId FROM workforce.Employees WHERE SourceSystem = :sys"
        ), {"sys": self.source_system}).fetchall()
        self._ref_employee_id_by_office_sk = {(r[0], str(r[1])): r[2] for r in emp_rows}
        logger.debug("Sickness: preloaded %d offices, %d office+employee lookups", len(self._ref_office_id_by_accountant), len(self._ref_employee_id_by_office_sk))

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_emp = getattr(self, "_ref_employee_id_by_office_sk", {})
        staging_rows = []
        for r in records:
            office_id = ref_office.get(str(r["office_id"]))
            if office_id is None:
                continue
            employee_id = ref_emp.get((office_id, str(r["employee_id"])))
            if employee_id is None:
                continue
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "employee_id": employee_id,
                "start_date": r["start_date"],
                "end_date": r.get("end_date"),
                "days": r.get("days"),
                "hours": r.get("hours"),
                "type": r.get("type"),
                "type_name": r.get("type_name"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.SicknessStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}
        for start in range(0, len(staging_rows), _STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                b = start + i
                placeholders.append(f"(:s{b},:k{b},:o{b},:e{b},:sd{b},:ed{b},:d{b},:h{b},:ty{b},:tn{b})")
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"e{b}"] = row["employee_id"]
                params[f"sd{b}"] = row["start_date"]
                params[f"ed{b}"] = row["end_date"]
                params[f"d{b}"] = row["days"]
                params[f"h{b}"] = row["hours"]
                params[f"ty{b}"] = row["type"]
                params[f"tn{b}"] = row["type_name"]
            db.execute(text(
                "INSERT INTO workforce.SicknessStaging (SourceSystem, SourceKey, OfficeId, EmployeeId, StartDate, EndDate, Days, Hours, Type, TypeName) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        merge_result = db.execute(text("""
            MERGE workforce.Sickness AS target
            USING workforce.SicknessStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId, EmployeeId = source.EmployeeId, StartDate = source.StartDate, EndDate = source.EndDate,
                Days = source.Days, Hours = source.Hours, Type = source.Type, TypeName = source.TypeName,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (OfficeId, EmployeeId, StartDate, EndDate, Days, Hours, Type, TypeName, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (source.OfficeId, source.EmployeeId, source.StartDate, source.EndDate, source.Days, source.Hours, source.Type, source.TypeName, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.SicknessStaging"))
        return {"records_synced": len(staging_rows), "records_inserted": action_counts["INSERT"], "records_updated": action_counts["UPDATE"], "records_skipped": skipped, "skip_reasons": skip_reasons}

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform sickness record from L4b format.
        
        API fields:
        - sickness_start -> start_date (DATE NOT NULL)
        - sickness_end -> end_date (DATE NULL)
        - sickness_days -> days
        - sickness_hours -> hours
        - sickness_type -> type
        - sickness_type_name -> type_name
        - sickness_id -> source_key
        """
        start_date = record.get("start_date") or record.get("sickness_start")
        end_date = record.get("end_date") or record.get("sickness_end")
        
        # Normalize empty strings to None
        if start_date == "" or start_date == "None" or start_date is None:
            start_date = None
        if end_date == "" or end_date == "None":
            end_date = None
        
        # Validate StartDate is present (NOT NULL constraint)
        if not start_date:
            sickness_id = record.get("sickness_id") or record.get("id", "unknown")
            logger.warning(
                f"Missing start_date for sickness_id={sickness_id} "
                f"(employee={record.get('card_id')}). StartDate is required (NOT NULL). Skipping record."
            )
            return None  # Skip records with missing start_date
        
        # Normalize days - convert to int, set to NULL if 0 or negative (constraint: Days IS NULL OR Days > 0)
        days = record.get("days") or record.get("sickness_days")
        if days is not None:
            try:
                days_int = int(float(days))  # Handle both int and float strings
                if days_int <= 0:
                    days = None  # Set to NULL if 0 or negative
                else:
                    days = days_int
            except (ValueError, TypeError):
                days = None  # Invalid value, set to NULL
        
        # Normalize hours - convert to float, set to NULL if 0 or negative (constraint: Hours IS NULL OR Hours > 0)
        hours = record.get("hours") or record.get("sickness_hours")
        if hours is not None:
            try:
                hours_float = float(hours)
                if hours_float <= 0:
                    hours = None  # Set to NULL if 0 or negative
                else:
                    hours = hours_float
            except (ValueError, TypeError):
                hours = None  # Invalid value, set to NULL
        
        return {
            "office_id": record.get("office_id") or record.get("filiaal_id"),
            "employee_id": record.get("employee_id") or record.get("card_id"),
            "start_date": start_date,
            "end_date": end_date,
            "days": days,
            "hours": hours,
            "type": record.get("type") or record.get("sickness_type"),
            "type_name": record.get("type_name") or record.get("sickness_type_name"),
            "source_key": record.get("id") or record.get("sickness_id"),
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite source key: employee_id + start_date."""
        employee_id = str(record.get("employee_id", ""))
        start_date = str(record.get("start_date", ""))
        return f"{employee_id}:{start_date}"
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> bool:
        """Upsert sickness record using MERGE statement."""
        # Lookup foreign keys
        # Match office by AccountantId (numeric ID) instead of SourceKey (hashed)
        lookup_sql = text("""
            SELECT o.OfficeId, e.EmployeeId
            FROM workforce.Offices o
            INNER JOIN workforce.Employees e ON e.OfficeId = o.OfficeId
                AND e.SourceSystem = :source_system
                AND e.SourceKey = :employee_source_key
            WHERE o.AccountantId = :office_accountant_id
        """)
        
        office_accountant_id = str(record["office_id"])  # office_id from sickness API is the AccountantId
        employee_source_key = str(record["employee_id"])
        
        lookup_result = db.execute(lookup_sql, {
            "office_accountant_id": office_accountant_id,
            "source_system": self.source_system,
            "employee_source_key": employee_source_key,
        }).first()
        
        if not lookup_result:
            # Check what exists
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
                logger.warning(
                    f"Office not found for sickness {source_key} (office_id/AccountantId={office_accountant_id}). "
                    f"Run workforce.sync.offices first. Skipping sickness record."
                )
            elif not employee_exists:
                logger.warning(
                    f"Employee not found for sickness {source_key} (employee_id={employee_source_key}, office_id/AccountantId={office_accountant_id}). "
                    f"Run workforce.sync.employees first. Skipping sickness record."
                )
            else:
                logger.warning(
                    f"Office/Employee relationship not found for sickness {source_key} "
                    f"(office_id/AccountantId={office_accountant_id}, employee_id={employee_source_key}). "
                    f"Employee may belong to different office. Skipping sickness record."
                )
            return False
        
        office_id, employee_id = lookup_result
        
        # Upsert sickness
        sql = text("""
            MERGE workforce.Sickness AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    EmployeeId = :employee_id,
                    StartDate = :start_date,
                    EndDate = :end_date,
                    Days = :days,
                    Hours = :hours,
                    Type = :type,
                    TypeName = :type_name,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, EmployeeId, StartDate, EndDate, Days, Hours,
                    Type, TypeName, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :employee_id, :start_date, :end_date, :days, :hours,
                    :type, :type_name, :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                );
        """)
        
        try:
            db.execute(sql, {
                "source_key": source_key,
                "source_system": self.source_system,
                "office_id": office_id,
                "employee_id": employee_id,
                "start_date": record["start_date"],
                "end_date": record.get("end_date"),
                "days": record.get("days"),
                "hours": record.get("hours"),
                "type": record.get("type"),
                "type_name": record.get("type_name"),
            })
        except Exception as e:
            logger.error(
                f"Error upserting sickness record {source_key} "
                f"(employee={employee_id}, office={office_id}, start_date={record.get('start_date')}): {e}"
            )
            return False
        
        return True

