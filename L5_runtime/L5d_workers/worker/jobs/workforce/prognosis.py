"""
Sync job for workforce.Prognosis table.
"""

import logging
from collections import defaultdict
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


# Max rows per multi-row INSERT into staging (SQL Server ~2100 params; 9 cols -> 233 max)
_PROGNOSIS_STAGING_INSERT_BATCH = 200


class PrognosisSyncJob(WorkforceSyncJobBase):
    """Sync job for forecasted guests/spending data. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Prognosis",
            l4b_endpoint="/nostradamus/prognosis",
            bulk_upsert_chunk_size=3000,
        )
    
    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform prognosis record from L4b format."""
        return {
            "office_id": record.get("office_id") or record.get("filiaal_id"),
            "type_id": record.get("type_id") or record.get("gast_type_id"),
            "prognosis_date": record.get("prognosis_date") or record.get("prognose_datum"),
            "prognosis_guests": record.get("prognosis_guests") or record.get("prognose_bezoekers"),
            "prognosis_spending": record.get("prognosis_spending") or record.get("prognose_besteding"),
            "prognosis_turnover": record.get("prognosis_turnover") or record.get("prognose_omzet"),
            "source_key": record.get("id") or f"{record.get('office_id')}:{record.get('type_id')}:{record.get('prognosis_date')}",
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite source key: office_id + type_id + date."""
        office_id = str(record.get("office_id", ""))
        type_id = str(record.get("type_id", ""))
        date_str = str(record.get("prognosis_date", ""))
        return f"{office_id}:{type_id}:{date_str}"

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load offices and guest types once (ADR-0008); build (accountant_id, type_id) -> (office_id, guest_type_id)."""
        office_rows = db.execute(text("""
            SELECT AccountantId, OfficeId FROM workforce.Offices
        """)).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in office_rows}
        gt_rows = db.execute(text("""
            SELECT OfficeId, TypeId, GuestTypeId FROM workforce.GuestTypes WHERE SourceSystem = :source_system
        """), {"source_system": self.source_system}).fetchall()
        self._ref_guest_type_by_office_type = {(r[0], r[1]): r[2] for r in gt_rows}
        logger.debug(
            "Prognosis: preloaded %d offices, %d guest types",
            len(self._ref_office_id_by_accountant),
            len(self._ref_guest_type_by_office_type),
        )
    
    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Resolve office/guest type and build list of staging row dicts; increment _skip_reasons for skips."""
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        ref_guest = getattr(self, "_ref_guest_type_by_office_type", {})
        skip_reasons = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_accountant_id = str(r["office_id"])
            type_id = r.get("type_id")
            office_id = ref_office.get(office_accountant_id)
            if office_id is None:
                if skip_reasons is not None:
                    skip_reasons["office_not_found"] += 1
                continue
            guest_type_id = ref_guest.get((office_id, type_id))
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "guest_type_id": guest_type_id,
                "type_id": type_id,
                "prognosis_date": r["prognosis_date"],
                "prognosis_guests": r.get("prognosis_guests"),
                "prognosis_spending": r.get("prognosis_spending"),
                "prognosis_turnover": r.get("prognosis_turnover"),
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Bulk upsert via workforce.PrognosisStaging + MERGE (ADR-0008)."""
        db.execute(text("TRUNCATE TABLE workforce.PrognosisStaging"))
        self._skip_reasons = defaultdict(int)
        staging_rows = self._staging_rows_from_chunk(records)
        skipped = len(records) - len(staging_rows)
        skip_reasons = dict(self._skip_reasons)
        if not staging_rows:
            return {"records_synced": 0, "records_inserted": 0, "records_updated": 0, "records_skipped": skipped, "skip_reasons": skip_reasons}

        # Multi-row INSERT into staging in sub-batches (SQL Server ~2100 param limit)
        n = len(staging_rows)
        cols = (
            "SourceSystem", "SourceKey", "OfficeId", "GuestTypeId", "TypeId",
            "PrognosisDate", "PrognosisGuests", "PrognosisSpending", "PrognosisTurnover",
        )
        for start in range(0, n, _PROGNOSIS_STAGING_INSERT_BATCH):
            batch = staging_rows[start : start + _PROGNOSIS_STAGING_INSERT_BATCH]
            placeholders = []
            params = {}
            for i, row in enumerate(batch):
                base = start + i
                placeholders.append(
                    f"(:s{base}, :k{base}, :o{base}, :g{base}, :t{base}, :d{base}, :pg{base}, :ps{base}, :pt{base})"
                )
                params[f"s{base}"] = row["source_system"]
                params[f"k{base}"] = row["source_key"]
                params[f"o{base}"] = row["office_id"]
                params[f"g{base}"] = row["guest_type_id"]
                params[f"t{base}"] = row["type_id"]
                params[f"d{base}"] = row["prognosis_date"]
                params[f"pg{base}"] = row["prognosis_guests"]
                params[f"ps{base}"] = row["prognosis_spending"]
                params[f"pt{base}"] = row["prognosis_turnover"]
            sql = text(
                "INSERT INTO workforce.PrognosisStaging (SourceSystem, SourceKey, OfficeId, GuestTypeId, TypeId, PrognosisDate, PrognosisGuests, PrognosisSpending, PrognosisTurnover) "
                "VALUES " + ", ".join(placeholders)
            )
            db.execute(sql, params)

        # One MERGE from staging into target; OUTPUT $action for insert/update counts
        merge_result = db.execute(text("""
            MERGE workforce.Prognosis AS target
            USING workforce.PrognosisStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = source.OfficeId,
                    GuestTypeId = source.GuestTypeId,
                    TypeId = source.TypeId,
                    PrognosisDate = source.PrognosisDate,
                    PrognosisGuests = source.PrognosisGuests,
                    PrognosisSpending = source.PrognosisSpending,
                    PrognosisTurnover = source.PrognosisTurnover,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, GuestTypeId, TypeId, PrognosisDate,
                    PrognosisGuests, PrognosisSpending, PrognosisTurnover,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    source.OfficeId, source.GuestTypeId, source.TypeId, source.PrognosisDate,
                    source.PrognosisGuests, source.PrognosisSpending, source.PrognosisTurnover,
                    source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                )
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.PrognosisStaging"))

        return {
            "records_synced": len(staging_rows),
            "records_inserted": action_counts["INSERT"],
            "records_updated": action_counts["UPDATE"],
            "records_skipped": skipped,
            "skip_reasons": skip_reasons,
        }

    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> None:
        """Upsert single prognosis record (used when bulk path is disabled)."""
        office_accountant_id = str(record["office_id"])
        type_id = record.get("type_id")
        office_id = getattr(self, "_ref_office_id_by_accountant", {}).get(office_accountant_id)
        if office_id is None:
            if getattr(self, "_skip_reasons", None) is not None:
                self._skip_reasons["office_not_found"] += 1
            logger.warning(f"Office not found for prognosis {source_key} (office_id/AccountantId={office_accountant_id}), skipping")
            return
        guest_type_id = getattr(self, "_ref_guest_type_by_office_type", {}).get((office_id, type_id))

        sql = text("""
            MERGE workforce.Prognosis AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    GuestTypeId = :guest_type_id,
                    TypeId = :type_id,
                    PrognosisDate = :prognosis_date,
                    PrognosisGuests = :prognosis_guests,
                    PrognosisSpending = :prognosis_spending,
                    PrognosisTurnover = :prognosis_turnover,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, GuestTypeId, TypeId, PrognosisDate,
                    PrognosisGuests, PrognosisSpending, PrognosisTurnover,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :guest_type_id, :type_id, :prognosis_date,
                    :prognosis_guests, :prognosis_spending, :prognosis_turnover,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                );
        """)
        db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "guest_type_id": guest_type_id,
            "type_id": record.get("type_id"),
            "prognosis_date": record["prognosis_date"],
            "prognosis_guests": record.get("prognosis_guests"),
            "prognosis_spending": record.get("prognosis_spending"),
            "prognosis_turnover": record.get("prognosis_turnover"),
        })

    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        **kwargs,
    ) -> Dict[str, Any]:
        """Run base upsert and attach skip_reasons for Job Run Details (e.g. office_not_found)."""
        self._skip_reasons = defaultdict(int)
        stats = super().upsert_workforce_data(data, payload_json, **kwargs)
        if self._skip_reasons:
            stats["skip_reasons"] = dict(self._skip_reasons)
            logger.info("Prognosis skip reasons: %s", dict(self._skip_reasons))
        return stats