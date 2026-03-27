"""
Sync job for workforce.Departments table.
"""

import logging
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class DepartmentsSyncJob(WorkforceSyncJobBase):
    """Sync job for departments/afdeling data."""
    
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Departments",
            l4b_endpoint="/nostradamus/departments",
        )
    
    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Transform department record from L4b format.
        
        Nostradamus API fields (from documentation):
        - office_id (INT, key)
        - department_id (INT)
        - department_name (VARCHAR(255))
        - department_reference (VARCHAR(255))
        """
        return {
            "office_id": record.get("office_id") or record.get("filiaal_id"),
            "name": record.get("department_name") or record.get("name") or record.get("afdeling_name"),
            "reference": record.get("department_reference") or record.get("reference") or record.get("afdeling_reference"),
            "source_key": str(record.get("department_id") or record.get("id") or record.get("afdeling_id")),
        }
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> None:
        """Upsert department record using MERGE statement."""
        # Match office by AccountantId (numeric ID) instead of SourceKey (hashed)
        # The office_id from departments API matches the AccountantId in offices table
        office_sql = text("""
            SELECT OfficeId FROM workforce.Offices
            WHERE AccountantId = :accountant_id
        """)
        
        office_accountant_id = str(record["office_id"])  # office_id from departments API is the AccountantId
        office_result = db.execute(office_sql, {
            "accountant_id": office_accountant_id,
        }).first()
        
        if not office_result:
            # Check if office exists with different accountant ID or if it doesn't exist at all
            check_office_sql = text("""
                SELECT AccountantId, Name FROM workforce.Offices
                WHERE SourceSystem = :source_system
            """)
            existing_offices = db.execute(check_office_sql, {
                "source_system": self.source_system,
            }).fetchall()
            
            if existing_offices:
                logger.warning(
                    f"Office not found for department '{record['name']}' (office_id/AccountantId={office_accountant_id}). "
                    f"Existing offices: {[f'{o[1]} (AccountantId={o[0]})' for o in existing_offices[:5]]}. "
                    f"This may indicate: 1) Office not synced yet (run workforce.sync.offices first), "
                    f"2) AccountantId mismatch, or 3) Invalid office_id in Nostradamus data. Skipping department."
                )
            else:
                logger.warning(
                    f"Office not found for department '{record['name']}' (office_id/AccountantId={office_accountant_id}). "
                    f"No offices synced yet. Run workforce.sync.offices first. Skipping department."
                )
            return
        
        office_id = office_result[0]
        
        # Validate required fields
        if not record.get("name"):
            logger.warning(
                f"Department record missing 'name' field (source_key={source_key}, office_id={office_accountant_id}). "
                f"Available fields: {list(record.keys())}. Skipping department."
            )
            return
        
        # Upsert department
        # Strategy: First try to fix SourceKey for existing records with matching OfficeId+Name
        # Then use MERGE which will match on SourceSystem+SourceKey
        
        # Step 1: Update SourceKey for existing records with wrong SourceKey
        # This handles the migration case where existing records have SourceKey=office_id instead of department_id
        update_wrong_sourcekey_sql = text("""
            UPDATE workforce.Departments
            SET SourceKey = :source_key,
                SourceSystem = :source_system,
                Reference = :reference,
                LastSyncedAt = SYSUTCDATETIME(),
                UpdatedAt = SYSUTCDATETIME()
            WHERE OfficeId = :office_id
              AND Name = :name
              AND SourceSystem = :source_system
              AND SourceKey != :source_key
        """)
        
        try:
            rows_updated = db.execute(update_wrong_sourcekey_sql, {
                "source_key": source_key,
                "source_system": self.source_system,
                "office_id": office_id,
                "name": record["name"],
                "reference": record.get("reference"),
            }).rowcount
            
            if rows_updated > 0:
                # Commit the SourceKey fix immediately so MERGE can find it
                db.commit()
                logger.debug(f"Fixed SourceKey for department '{record['name']}' (OfficeId={office_id}) from old SourceKey to {source_key}")
        except Exception as e:
            # If update fails, rollback and continue to MERGE - it might be a new record
            db.rollback()
            logger.debug(f"Pre-update of SourceKey failed (may be new record): {e}")
        
        # Step 2: Now do the MERGE - this will match on the corrected SourceKey or insert new
        # If MERGE fails due to unique constraint, it means there's a record with same OfficeId+Name
        # but different SourceKey that we couldn't update (maybe different SourceSystem)
        sql = text("""
            MERGE workforce.Departments AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    Name = :name,
                    Reference = :reference,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (OfficeId, Name, Reference, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
                VALUES (:office_id, :name, :reference, :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME());
        """)
        
        try:
            db.execute(sql, {
                "source_key": source_key,
                "source_system": self.source_system,
                "office_id": office_id,
                "name": record["name"],
                "reference": record.get("reference"),
            })
        except Exception as e:
            # If MERGE fails with unique constraint violation, try to update by OfficeId+Name instead
            error_str = str(e)
            if "UQ_Departments_OfficeId_Name" in error_str or "Violation of UNIQUE KEY constraint" in error_str:
                logger.warning(
                    f"MERGE failed due to unique constraint for '{record['name']}' (OfficeId={office_id}, SourceKey={source_key}). "
                    f"Attempting to update by OfficeId+Name instead."
                )
                # Try to update the existing record by OfficeId+Name
                update_by_name_sql = text("""
                    UPDATE workforce.Departments
                    SET SourceKey = :source_key,
                        SourceSystem = :source_system,
                        Reference = :reference,
                        LastSyncedAt = SYSUTCDATETIME(),
                        UpdatedAt = SYSUTCDATETIME()
                    WHERE OfficeId = :office_id
                      AND Name = :name
                """)
                
                rows_updated = db.execute(update_by_name_sql, {
                    "source_key": source_key,
                    "source_system": self.source_system,
                    "office_id": office_id,
                    "name": record["name"],
                    "reference": record.get("reference"),
                }).rowcount
                
                if rows_updated == 0:
                    # This shouldn't happen, but if it does, re-raise the original error
                    logger.error(f"Failed to update department '{record['name']}' by OfficeId+Name. No rows updated.")
                    raise
                else:
                    logger.info(f"Updated department '{record['name']}' by OfficeId+Name (fixed SourceKey to {source_key})")
            else:
                # Re-raise if it's a different error
                raise

