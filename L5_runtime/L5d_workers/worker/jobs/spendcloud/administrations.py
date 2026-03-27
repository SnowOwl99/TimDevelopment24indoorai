"""Sync job for spendcloud.Administrations table."""

import logging
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import SpendCloudSyncJobBase

logger = logging.getLogger(__name__)


class AdministrationsSyncJob(SpendCloudSyncJobBase):
    """Sync SpendCloud administrations (venue entities). ~80 rows."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="spendcloud.Administrations",
            l4b_endpoint="/spend-cloud/administrations",
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        src_id = record.get("_id_")
        if src_id is None:
            return {}
        return {
            "source_key": str(src_id),
            "source_id": int(src_id),
            "number": record.get("_number_"),
            "export_number": record.get("_export_number_"),
            "name": record.get("_name_") or f"Admin-{src_id}",
            "active": 0 if record.get("_deleted_") else int(bool(record.get("_active_", True))),
        }

    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str:
        params = {
            "source_key": source_key,
            "source_system": self.source_system,
            "source_id": record["source_id"],
            "number": record.get("number"),
            "export_number": record.get("export_number"),
            "name": record["name"],
            "active": record.get("active", 1),
        }
        updated = db.execute(text("""
            UPDATE spendcloud.Administrations
            SET Number = :number, ExportNumber = :export_number, Name = :name,
                Active = :active, SourceId = :source_id,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHERE SourceSystem = :source_system AND SourceKey = :source_key
        """), params).rowcount
        if updated:
            return "update"

        db.execute(text("""
            INSERT INTO spendcloud.Administrations
                (SourceId, Number, ExportNumber, Name, Active, SourceSystem, SourceKey,
                 LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (:source_id, :number, :export_number, :name, :active,
                    :source_system, :source_key,
                    SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
        """), params)
        return "insert"
