"""
Sync job for workforce.Contracts table.

Fetches contracts from Nostradamus (element=contracts) via L4b and upserts
into workforce.Contracts. Resolves contract.card_id to EmployeeId via
workforce.Employees (SourceSystem=nostradamus, SourceKey=card_id).
Run workforce.sync.employees before this job so employees exist.
"""

import logging
from datetime import date
from typing import Any, Dict
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


def _parse_date(value: Any) -> date | None:
    """Parse date from string or date. Returns None if missing/invalid."""
    if value is None:
        return None
    if isinstance(value, date):
        return value
    if isinstance(value, str) and value.strip():
        try:
            return date.fromisoformat(value[:10])
        except ValueError:
            return None
    return None


def _decimal(value: Any) -> float | None:
    """Parse decimal/float. Returns None if missing/invalid."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value) if value != 0 else None
    if isinstance(value, str) and value.strip():
        try:
            v = float(value)
            return v if v != 0 else None
        except ValueError:
            return None
    return None


class ContractsSyncJob(WorkforceSyncJobBase):
    """Sync job for contracts (Contracten) from Nostradamus."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Contracts",
            l4b_endpoint="/nostradamus/contracts",
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Transform contract record from L4b (Nostradamus element=contracts).

        Nostradamus fields: id, parent_id, card_id, contract_week_hours,
        contract_type, contract_start_date, contract_end_date,
        contract_probation_end, profile, cao, contract_number, etc.
        """
        source_key = str(record.get("id") or record.get("contract_id") or "")
        card_id = record.get("card_id") or record.get("parent_id")
        if not source_key or not card_id:
            logger.debug(
                "Skipping contract with missing id or card_id: id=%s, card_id=%s",
                record.get("id"),
                card_id,
            )
            return {}

        start_date = _parse_date(
            record.get("contract_start_date")
            or record.get("start_date")
            or record.get("contract_start")
        )
        if not start_date:
            logger.debug("Skipping contract %s: missing contract_start_date", source_key)
            return {}

        end_date = _parse_date(
            record.get("contract_end_date")
            or record.get("end_date")
            or record.get("contract_end")
        )
        if end_date and start_date and end_date < start_date:
            logger.warning(
                "Contract %s: end_date %s < start_date %s; setting end_date to None",
                source_key,
                end_date,
                start_date,
            )
            end_date = None

        contract_type = (
            record.get("contract_type")
            or record.get("type")
            or record.get("contract_profile")
        )
        if not contract_type:
            contract_type = "unknown"

        return {
            "source_key": source_key,
            "card_id": str(card_id),
            "type": contract_type if isinstance(contract_type, str) else str(contract_type),
            "start_date": start_date,
            "end_date": end_date,
            "hours_per_week": _decimal(
                record.get("contract_week_hours")
                or record.get("hours_per_week")
                or record.get("contract_hours")
            ),
            "salary": _decimal(
                record.get("salary") or record.get("contract_salary") or record.get("monthly_salary")
            ),
            "contract_number": record.get("contract_number") or record.get("contract_num"),
            "profile": record.get("profile"),
            "cao": record.get("cao"),
            "probation_end_date": _parse_date(
                record.get("contract_probation_end") or record.get("probation_end")
            ),
        }

    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str | bool:
        """Upsert contract: resolve card_id to EmployeeId, then MERGE on (SourceSystem, SourceKey)."""
        lookup_sql = text("""
            SELECT EmployeeId FROM workforce.Employees
            WHERE SourceSystem = :source_system AND SourceKey = :card_id
        """)
        row = db.execute(
            lookup_sql,
            {"source_system": self.source_system, "card_id": record["card_id"]},
        ).first()

        if not row:
            logger.warning(
                "Employee not found for contract %s (card_id=%s). Run workforce.sync.employees first. Skipping.",
                source_key,
                record["card_id"],
            )
            return False

        employee_id = row[0]

        merge_sql = text("""
            MERGE workforce.Contracts AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    EmployeeId = :employee_id,
                    Type = :type,
                    StartDate = :start_date,
                    EndDate = :end_date,
                    HoursPerWeek = :hours_per_week,
                    Salary = :salary,
                    ContractNumber = :contract_number,
                    Profile = :profile,
                    Cao = :cao,
                    ProbationEndDate = :probation_end_date,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    EmployeeId, Type, StartDate, EndDate, HoursPerWeek, Salary,
                    ContractNumber, Profile, Cao, ProbationEndDate,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :employee_id, :type, :start_date, :end_date, :hours_per_week, :salary,
                    :contract_number, :profile, :cao, :probation_end_date,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                )
            OUTPUT $action AS MergeAction;
        """)

        result = db.execute(
            merge_sql,
            {
                "source_key": source_key,
                "source_system": self.source_system,
                "employee_id": employee_id,
                "type": record["type"],
                "start_date": record["start_date"],
                "end_date": record["end_date"],
                "hours_per_week": record.get("hours_per_week"),
                "salary": record.get("salary"),
                "contract_number": record.get("contract_number"),
                "profile": record.get("profile"),
                "cao": record.get("cao"),
                "probation_end_date": record.get("probation_end_date"),
            },
        )
        row = result.fetchone()
        action = (row[0] if row else "").strip().upper() if row else ""
        if action == "INSERT":
            return "insert"
        if action == "UPDATE":
            return "update"
        return True
