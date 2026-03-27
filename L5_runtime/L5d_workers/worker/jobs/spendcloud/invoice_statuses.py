"""Sync job for spendcloud.InvoiceStatuses table."""

import logging
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import SpendCloudSyncJobBase

logger = logging.getLogger(__name__)


class InvoiceStatusesSyncJob(SpendCloudSyncJobBase):
    """Sync SpendCloud invoice statuses. ~15 rows."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="spendcloud.InvoiceStatuses",
            l4b_endpoint="/spend-cloud/invoice-statuses",
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        src_id = record.get("_id_")
        if src_id is None:
            return {}
        return {
            "source_key": str(src_id),
            "source_id": int(src_id),
            "description": record.get("_description_"),
            "active": int(bool(record.get("_active_", True))),
        }

    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str:
        params = {
            "source_key": source_key,
            "source_system": self.source_system,
            "source_id": record["source_id"],
            "description": record.get("description"),
            "active": record.get("active", 1),
        }
        updated = db.execute(text("""
            UPDATE spendcloud.InvoiceStatuses
            SET Description = :description, Active = :active, SourceId = :source_id,
                LastSyncedAt = SYSUTCDATETIME(), UpdatedAt = SYSUTCDATETIME()
            WHERE SourceSystem = :source_system AND SourceKey = :source_key
        """), params).rowcount
        if updated:
            return "update"

        db.execute(text("""
            INSERT INTO spendcloud.InvoiceStatuses
                (SourceId, Description, Active, SourceSystem, SourceKey,
                 LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES (:source_id, :description, :active,
                    :source_system, :source_key,
                    SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
        """), params)
        return "insert"
