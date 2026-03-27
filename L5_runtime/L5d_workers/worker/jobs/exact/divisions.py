"""
Sync job for exact.Divisions table.

Uses bulk staging + MERGE (ADR-0008), same as SpendCloud Invoices/InvoiceLines.
Scales to large division sets; data cleaning in transform_record, dedupe in upsert_bulk.
"""

import logging
from typing import Any, Dict, List
from uuid import UUID
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase

logger = logging.getLogger(__name__)

# Sub-batch size keeps params per INSERT under SQL Server limit (~2100). 13 cols × 60 = 780.
_STAGING_INSERT_BATCH = 60


def _parse_guid(value: Any) -> Any:
    """Return UUID string or None for exact.Divisions Customer column."""
    if value is None:
        return None
    if isinstance(value, str) and value.strip():
        return value.strip()
    if isinstance(value, UUID):
        return str(value)
    return None


def _safe_int(value: Any) -> Any:
    if value is None:
        return None
    try:
        return int(value)
    except (ValueError, TypeError):
        return None


class DivisionsSyncJob(ExactSyncJobBase):
    """Sync Exact Online divisions (AllDivisions). Staging + MERGE for scale."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.Divisions",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Map Exact AllDivisions fields to exact.Divisions columns; clean types."""
        code = record.get("Code")
        if code is None:
            return {}
        return {
            "source_key": str(code),
            "source_id": _safe_int(code) or 0,
            "division_code": _safe_int(code) or 0,
            "division_name": record.get("Description"),
            "description": record.get("Description"),
            "country": record.get("Country"),
            "currency": record.get("Currency"),
            "customer": _parse_guid(record.get("Customer")),
            "hid": _safe_int(record.get("Hid")),
            "main": bool(record.get("IsMainDivision", False)) if record.get("IsMainDivision") is not None else None,
            "status": _safe_int(record.get("Status")),
            "vat_number": record.get("VATNumber"),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning(
                "Divisions chunk had %d duplicate source_key(s); using last per key (deduped to %d)",
                len(records) - len(by_key),
                len(by_key),
            )
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE exact.DivisionsStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            values_parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                values_parts.append(
                    "(:si{i}, :dc{i}, :dn{i}, :desc{i}, :country{i}, :curr{i}, :cust{i},"
                    " :hid{i}, :main{i}, :status{i}, :vat{i}, :ss{i}, :sk{i})".format(i=i)
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"dc{i}": r["division_code"],
                    f"dn{i}": r.get("division_name"),
                    f"desc{i}": r.get("description"),
                    f"country{i}": r.get("country"),
                    f"curr{i}": r.get("currency"),
                    f"cust{i}": r.get("customer"),
                    f"hid{i}": r.get("hid"),
                    f"main{i}": r.get("main"),
                    f"status{i}": r.get("status"),
                    f"vat{i}": r.get("vat_number"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text("""
                INSERT INTO exact.DivisionsStaging
                    (SourceId, DivisionCode, DivisionName, Description, Country, Currency,
                     Customer, HID, Main, Status, VATNumber, SourceSystem, SourceKey)
                VALUES """ + ", ".join(values_parts)), params)

        result = db.execute(text("""
            MERGE exact.Divisions AS tgt
            USING exact.DivisionsStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId = src.SourceId,
                tgt.DivisionCode = src.DivisionCode,
                tgt.DivisionName = src.DivisionName,
                tgt.Description = src.Description,
                tgt.Country = src.Country,
                tgt.Currency = src.Currency,
                tgt.Customer = CASE WHEN src.Customer IS NOT NULL AND LEN(TRIM(src.Customer)) > 0
                    THEN TRY_CAST(src.Customer AS UNIQUEIDENTIFIER) ELSE NULL END,
                tgt.HID = src.HID,
                tgt.Main = src.Main,
                tgt.Status = src.Status,
                tgt.VATNumber = src.VATNumber,
                tgt.LastSyncedAt = SYSUTCDATETIME(),
                tgt.UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId, DivisionCode, DivisionName, Description, Country, Currency,
                 Customer, HID, Main, Status, VATNumber, SourceSystem, SourceKey,
                 LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES
                (src.SourceId, src.DivisionCode, src.DivisionName, src.Description, src.Country, src.Currency,
                 CASE WHEN src.Customer IS NOT NULL AND LEN(TRIM(src.Customer)) > 0
                     THEN TRY_CAST(src.Customer AS UNIQUEIDENTIFIER) ELSE NULL END,
                 src.HID, src.Main, src.Status, src.VATNumber,
                 src.SourceSystem, src.SourceKey,
                 SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            action = row[0]
            if action == "INSERT":
                inserted += 1
            elif action == "UPDATE":
                updated += 1

        db.execute(text("TRUNCATE TABLE exact.DivisionsStaging"))

        logger.info("Divisions MERGE: %d inserted, %d updated", inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }

    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str:
        """Per-record fallback (not used when bulk_upsert_chunk_size > 0)."""
        params = {
            "source_key": source_key,
            "source_system": self.source_system,
            "source_id": record["source_id"],
            "division_code": record["division_code"],
            "division_name": record.get("division_name"),
            "description": record.get("description"),
            "country": record.get("country"),
            "currency": record.get("currency"),
            "customer": record.get("customer"),
            "hid": record.get("hid"),
            "main": record.get("main"),
            "status": record.get("status"),
            "vat_number": record.get("vat_number"),
        }
        updated = db.execute(text("""
            UPDATE exact.Divisions
            SET SourceId = :source_id, DivisionCode = :division_code, DivisionName = :division_name,
                Description = :description, Country = :country, Currency = :currency,
                Customer = CASE WHEN :customer IS NOT NULL AND LEN(TRIM(:customer)) > 0
                    THEN TRY_CAST(:customer AS UNIQUEIDENTIFIER) ELSE NULL END,
                HID = :hid, Main = :main, Status = :status, VATNumber = :vat_number,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHERE SourceSystem = :source_system AND SourceKey = :source_key
        """), params).rowcount
        if updated:
            return "update"

        db.execute(text("""
            INSERT INTO exact.Divisions
                (SourceId, DivisionCode, DivisionName, Description, Country, Currency,
                 Customer, HID, Main, Status, VATNumber, SourceSystem, SourceKey,
                 LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (:source_id, :division_code, :division_name, :description, :country, :currency,
                    CASE WHEN :customer IS NOT NULL AND LEN(TRIM(:customer)) > 0
                        THEN TRY_CAST(:customer AS UNIQUEIDENTIFIER) ELSE NULL END,
                    :hid, :main, :status, :vat_number, :source_system, :source_key,
                    SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
        """), params)
        return "insert"
