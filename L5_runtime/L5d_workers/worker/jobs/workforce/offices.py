"""
Sync job for workforce.Offices table.
"""

import logging
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class OfficesSyncJob(WorkforceSyncJobBase):
    """Sync job for offices/filial data."""
    
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Offices",
            l4b_endpoint="/nostradamus/offices",
        )
    
    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Transform office record from L4b format.
        
        Nostradamus API fields:
        - office_id (INT, key)
        - office_name (VARCHAR(255)) - office name
        - office_id_accountant (VARCHAR(255)) - accountant ID
        """
        return {
            "name": record.get("office_name") or record.get("name") or record.get("filiaal_name"),
            "accountant_id": record.get("office_id_accountant") or record.get("accountant_id") or record.get("filiaal_id"),
            "source_key": str(record.get("office_id") or record.get("id") or record.get("filiaal_id")),
        }
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> str | bool:
        """
        Upsert office record using MERGE statement.

        Matches by SourceSystem+SourceKey first, but also by Name to recover
        from historical key drift while Name is globally unique.
        Returns "insert"/"update" for accurate sync metrics.
        """
        params = {
            "source_key": source_key,
            "source_system": self.source_system,
            "name": record["name"],
            "accountant_id": record.get("accountant_id"),
        }

        # 1) Fast path: update existing row by stable source identity.
        updated_by_key = db.execute(
            text("""
                UPDATE workforce.Offices
                SET
                    Name = :name,
                    AccountantId = :accountant_id,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
                WHERE SourceSystem = :source_system
                  AND SourceKey = :source_key
            """),
            params,
        ).rowcount or 0
        if updated_by_key > 0:
            return "update"

        # 2) Reconcile historical key drift: claim existing row by unique Name.
        updated_by_name = db.execute(
            text("""
                UPDATE workforce.Offices
                SET
                    SourceSystem = :source_system,
                    AccountantId = :accountant_id,
                    SourceKey = :source_key,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
                WHERE Name = :name
            """),
            params,
        ).rowcount or 0
        if updated_by_name > 0:
            return "update"

        # 3) Insert brand-new office only when name does not exist.
        inserted = db.execute(
            text("""
                INSERT INTO workforce.Offices (
                    Name, AccountantId, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt
                )
                SELECT
                    :name, :accountant_id, :source_system, :source_key,
                    SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM workforce.Offices
                    WHERE Name = :name
                )
            """),
            params,
        ).rowcount or 0
        if inserted > 0:
            return "insert"

        return True

