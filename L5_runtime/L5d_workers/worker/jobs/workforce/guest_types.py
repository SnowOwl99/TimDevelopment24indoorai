"""
Sync job for workforce.GuestTypes table.
"""

import logging
from collections import defaultdict
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


_STAGING_INSERT_BATCH = 200


class GuestTypesSyncJob(WorkforceSyncJobBase):
    """Sync job for guest types/gast typen catalog. Uses bulk staging + MERGE (ADR-0008)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.GuestTypes",
            l4b_endpoint="/nostradamus/guest-types",
            bulk_upsert_chunk_size=3000,
        )

    def _staging_rows_from_chunk(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        ref_office = getattr(self, "_ref_office_id_by_accountant", {})
        skip_reasons = getattr(self, "_skip_reasons", None)
        staging_rows = []
        for r in records:
            office_id = ref_office.get(str(r["office_id"]))
            if office_id is None:
                if skip_reasons is not None:
                    skip_reasons["office_not_found"] += 1
                continue
            staging_rows.append({
                "source_system": self.source_system,
                "source_key": r["source_key"],
                "office_id": office_id,
                "type_id": r["type_id"],
                "parent_type_id": r.get("parent_type_id"),
                "name": r["name"],
            })
        return staging_rows

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        db.execute(text("TRUNCATE TABLE workforce.GuestTypesStaging"))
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
                placeholders.append(f"(:s{b}, :k{b}, :o{b}, :t{b}, :pt{b}, :n{b})")
                params[f"s{b}"] = row["source_system"]
                params[f"k{b}"] = row["source_key"]
                params[f"o{b}"] = row["office_id"]
                params[f"t{b}"] = row["type_id"]
                params[f"pt{b}"] = row["parent_type_id"]
                params[f"n{b}"] = row["name"]
            db.execute(text(
                "INSERT INTO workforce.GuestTypesStaging (SourceSystem, SourceKey, OfficeId, TypeId, ParentTypeId, Name) "
                "VALUES " + ", ".join(placeholders)
            ), params)
        merge_result = db.execute(text("""
            MERGE workforce.GuestTypes AS target
            USING workforce.GuestTypesStaging AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN UPDATE SET
                OfficeId = source.OfficeId, TypeId = source.TypeId, ParentTypeId = source.ParentTypeId, Name = source.Name,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN INSERT (OfficeId, TypeId, ParentTypeId, Name, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (source.OfficeId, source.TypeId, source.ParentTypeId, source.Name, source.SourceSystem, source.SourceKey, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action AS action;
        """))
        rows = merge_result.fetchall() if hasattr(merge_result, "fetchall") else []
        action_counts = {"INSERT": 0, "UPDATE": 0}
        for row in rows:
            action = row[0] if row else None
            if action in action_counts:
                action_counts[action] += 1
        db.execute(text("TRUNCATE TABLE workforce.GuestTypesStaging"))
        return {"records_synced": len(staging_rows), "records_inserted": action_counts["INSERT"], "records_updated": action_counts["UPDATE"], "records_skipped": skipped, "skip_reasons": skip_reasons}

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform guest type record from L4b format."""
        return {
            "office_id": record.get("office_id") or record.get("filiaal_id"),
            "type_id": record.get("type_id") or record.get("gast_type_id"),
            "parent_type_id": record.get("parent_type_id"),
            "name": record.get("name") or record.get("gast_type_name"),
            "source_key": record.get("id") or f"{record.get('office_id')}:{record.get('type_id')}",
        }
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """Generate composite source key: office_id + type_id."""
        office_id = str(record.get("office_id", ""))
        type_id = str(record.get("type_id", ""))
        return f"{office_id}:{type_id}"

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """Load office_id by AccountantId once (ADR-0008) to avoid N round-trips."""
        rows = db.execute(text("""
            SELECT AccountantId, OfficeId FROM workforce.Offices
        """)).fetchall()
        self._ref_office_id_by_accountant = {str(r[0]): r[1] for r in rows}
        logger.debug("GuestTypes: preloaded %d offices", len(self._ref_office_id_by_accountant))
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> None:
        """Upsert guest type record using MERGE statement."""
        office_accountant_id = str(record["office_id"])  # office_id from guest-types API is the AccountantId
        office_id = getattr(self, "_ref_office_id_by_accountant", {}).get(office_accountant_id)
        
        if office_id is None:
            if getattr(self, "_skip_reasons", None) is not None:
                self._skip_reasons["office_not_found"] += 1
            logger.warning(f"Office not found for guest type {source_key} (office_id/AccountantId={office_accountant_id}), skipping")
            return
        
        # Upsert guest type
        sql = text("""
            MERGE workforce.GuestTypes AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    TypeId = :type_id,
                    ParentTypeId = :parent_type_id,
                    Name = :name,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (
                    OfficeId, TypeId, ParentTypeId, Name,
                    SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                VALUES (
                    :office_id, :type_id, :parent_type_id, :name,
                    :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                );
        """)
        
        db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "type_id": record["type_id"],
            "parent_type_id": record.get("parent_type_id"),
            "name": record["name"],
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
            logger.info("GuestTypes skip reasons: %s", dict(self._skip_reasons))
        return stats