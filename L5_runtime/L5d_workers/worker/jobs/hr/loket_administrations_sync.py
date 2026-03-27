"""
Sync job for loket.PayrollAdministrations — per-employer payroll admins from Loket API.

Fetches from L4b /loket/employers/{id}/payrolladministrations for each active employer,
upserts into loket.PayrollAdministrations via staging + MERGE.
"""

import logging
from typing import Any, Dict, List

from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import LoketSyncJobBase

logger = logging.getLogger(__name__)


def _str(val: Any) -> str | None:
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


class LoketAdministrationsSyncJob(LoketSyncJobBase):
    """Sync payroll administrations into loket.PayrollAdministrations."""

    _STAGING_TABLE = "loket.PayrollAdministrations_Staging"
    _TARGET_TABLE = "loket.PayrollAdministrations"
    _MERGE_KEY_COLUMN = "ExternalAdministrationId"
    _STAGING_COLUMNS = [
        ("external_administration_id", "ExternalAdministrationId", "VARCHAR(100)", None),
        ("external_employer_id", "ExternalEmployerId", "VARCHAR(100)", None),
        ("name", "Name", "NVARCHAR(500)", None),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="loket.PayrollAdministrations",
            l4b_endpoint="/loket/employers",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Fetch payroll administrations for all active employers in loket.Employers."""
        employers = self.fetch_from_loket("/loket/employers")
        all_admins: List[Dict[str, Any]] = []

        for emp in employers:
            eid = emp.get("id") or emp.get("employerId") or emp.get("Id")
            if eid is None:
                continue
            try:
                admins = self.fetch_from_loket(f"/loket/employers/{eid}/payrolladministrations")
                for admin in admins:
                    admin["_parent_employer_id"] = str(eid)
                all_admins.extend(admins)
            except Exception:
                logger.exception("Failed to fetch payroll administrations for employer %s", eid)

        logger.info("Fetched %d payroll administrations across %d employers", len(all_admins), len(employers))
        return all_admins

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        aid = (
            record.get("id")
            or record.get("payrollAdministrationId")
            or record.get("Id")
        )
        if aid is None:
            return {}
        return {
            "external_administration_id": str(aid),
            "external_employer_id": str(record.get("_parent_employer_id", "")),
            "name": _str(
                record.get("name") or record.get("description") or record.get("Name")
            ) or "Unknown",
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Custom upsert: resolve ExternalEmployerId to EmployerId FK before MERGE."""
        if not records:
            return {"records_synced": 0}

        by_key: Dict[str, Dict[str, Any]] = {}
        for r in records:
            k = r.get("external_administration_id")
            ek = r.get("external_employer_id")
            if k and ek:
                by_key[f"{k}|{ek}"] = r
        records = list(by_key.values())

        batch_size = max(1, 2000 // 4)
        db.execute(text(f"TRUNCATE TABLE {self._STAGING_TABLE}"))

        for offset in range(0, len(records), batch_size):
            chunk = records[offset : offset + batch_size]
            parts: List[str] = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                parts.append(f"(:a{i}, :e{i}, :n{i})")
                params[f"a{i}"] = r["external_administration_id"]
                params[f"e{i}"] = r["external_employer_id"]
                params[f"n{i}"] = r["name"]
            db.execute(
                text(
                    f"INSERT INTO {self._STAGING_TABLE} "
                    f"([ExternalAdministrationId], [ExternalEmployerId], [Name]) "
                    f"VALUES {', '.join(parts)}"
                ),
                params,
            )

        result = db.execute(text("""
            MERGE loket.PayrollAdministrations AS tgt
            USING (
                SELECT
                    s.ExternalAdministrationId,
                    e.EmployerId,
                    s.Name
                FROM loket.PayrollAdministrations_Staging s
                JOIN loket.Employers e ON e.ExternalEmployerId = s.ExternalEmployerId
            ) AS src
                ON tgt.ExternalAdministrationId = src.ExternalAdministrationId
                   AND tgt.EmployerId = src.EmployerId
            WHEN MATCHED THEN UPDATE SET
                tgt.Name = src.Name,
                tgt.IsActive = 1,
                tgt.SyncedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (ExternalAdministrationId, EmployerId, Name, IsActive, SyncedAt, CreatedAt)
            VALUES
                (src.ExternalAdministrationId, src.EmployerId, src.Name, 1, SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            if row[0] == "INSERT":
                inserted += 1
            elif row[0] == "UPDATE":
                updated += 1

        db.execute(text(f"TRUNCATE TABLE {self._STAGING_TABLE}"))
        logger.info("PayrollAdministrations MERGE: %d inserted, %d updated", inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }
