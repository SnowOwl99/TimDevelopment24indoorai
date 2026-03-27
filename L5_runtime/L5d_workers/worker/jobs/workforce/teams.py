"""
Sync job for workforce.Teams table.
"""

import logging
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class TeamsSyncJob(WorkforceSyncJobBase):
    """Sync job for teams data."""
    
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Teams",
            l4b_endpoint="/nostradamus/teams",
        )
    
    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """Transform team record from L4b format."""
        # Map name from multiple possible field names (team_name is primary, then name)
        name = record.get("team_name") or record.get("name")
        
        # Map source_key from multiple possible field names (team_id is primary, then id)
        source_key = record.get("team_id") or record.get("id")
        
        # Map office_id and department_id
        office_id = record.get("office_id") or record.get("filiaal_id")
        department_id = record.get("department_id") or record.get("afdeling_id")
        
        # Validate required fields
        if not name or not office_id or not department_id or not source_key:
            logger.debug(
                f"Skipping team record with missing required fields: "
                f"name={name}, office_id={office_id}, department_id={department_id}, source_key={source_key}"
            )
            return {}
        
        return {
            "office_id": office_id,
            "department_id": department_id,
            "name": name,
            "source_key": source_key,
        }
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> None:
        """Upsert team record using MERGE statement."""
        # Get OfficeId and DepartmentId
        # Match office by AccountantId (numeric ID) instead of SourceKey (hashed)
        lookup_sql = text("""
            SELECT o.OfficeId, d.DepartmentId
            FROM workforce.Offices o
            JOIN workforce.Departments d ON o.OfficeId = d.OfficeId
            WHERE o.AccountantId = :office_accountant_id
            AND d.SourceSystem = :source_system AND d.SourceKey = :dept_source_key
        """)
        
        office_accountant_id = str(record["office_id"])  # office_id from teams API is the AccountantId
        dept_source_key = str(record["department_id"])
        lookup_result = db.execute(lookup_sql, {
            "office_accountant_id": office_accountant_id,
            "source_system": self.source_system,
            "dept_source_key": dept_source_key,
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
            
            check_dept_sql = text("""
                SELECT SourceKey, Name FROM workforce.Departments
                WHERE SourceSystem = :source_system AND SourceKey = :dept_source_key
            """)
            dept_exists = db.execute(check_dept_sql, {
                "source_system": self.source_system,
                "dept_source_key": dept_source_key,
            }).first()
            
            if not office_exists:
                logger.warning(
                    f"Office not found for team '{record['name']}' (office_id/AccountantId={office_accountant_id}). "
                    f"Run workforce.sync.offices first. Skipping team."
                )
            elif not dept_exists:
                logger.warning(
                    f"Department not found for team '{record['name']}' (department_id={dept_source_key}, office_id/AccountantId={office_accountant_id}). "
                    f"This department may be inactive or not yet synced. Skipping team."
                )
            else:
                logger.warning(
                    f"Office or Department lookup failed for team '{record['name']}' "
                    f"(office_id/AccountantId={office_accountant_id}, department_id={dept_source_key}). "
                    f"Possible relationship mismatch. Skipping team."
                )
            return
        
        office_id, department_id = lookup_result
        
        # Step 1: Pre-update existing records with wrong SourceKey
        # This fixes records that were inserted with incorrect SourceKey values
        # (e.g., if they were synced before the SourceKey mapping was correct)
        update_wrong_sourcekey_sql = text("""
            UPDATE workforce.Teams
            SET SourceKey = :source_key,
                SourceSystem = :source_system,
                OfficeId = :office_id,
                DepartmentId = :department_id,
                Name = :name,
                LastSyncedAt = SYSUTCDATETIME(),
                UpdatedAt = SYSUTCDATETIME()
            WHERE DepartmentId = :department_id
              AND Name = :name
              AND SourceSystem = :source_system
              AND SourceKey != :source_key
        """)
        
        try:
            rows_updated = db.execute(update_wrong_sourcekey_sql, {
                "source_key": source_key,
                "source_system": self.source_system,
                "office_id": office_id,
                "department_id": department_id,
                "name": record["name"],
            }).rowcount
            
            if rows_updated > 0:
                # Commit the SourceKey fix immediately so MERGE can find it
                db.commit()
                logger.debug(f"Fixed SourceKey for team '{record['name']}' (DepartmentId={department_id}) from old SourceKey to {source_key}")
        except Exception as e:
            # If update fails, rollback and continue to MERGE - it might be a new record
            db.rollback()
            logger.debug(f"Pre-update of SourceKey failed (may be new record): {e}")
        
        # Step 2: Now do the MERGE - this will match on the corrected SourceKey or insert new
        # If MERGE fails due to unique constraint, it means there's a record with same DepartmentId+Name
        # but different SourceKey that we couldn't update (maybe different SourceSystem)
        sql = text("""
            MERGE workforce.Teams AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    DepartmentId = :department_id,
                    Name = :name,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (OfficeId, DepartmentId, Name, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
                VALUES (:office_id, :department_id, :name, :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME());
        """)
        
        try:
            db.execute(sql, {
                "source_key": source_key,
                "source_system": self.source_system,
                "office_id": office_id,
                "department_id": department_id,
                "name": record["name"],
            })
        except Exception as e:
            # If MERGE fails with unique constraint violation, try to update by DepartmentId+Name instead
            error_str = str(e)
            if "UQ_Teams_DepartmentId_Name" in error_str or "Violation of UNIQUE KEY constraint" in error_str:
                logger.warning(
                    f"MERGE failed due to unique constraint for '{record['name']}' (DepartmentId={department_id}, SourceKey={source_key}). "
                    f"Attempting to update by DepartmentId+Name instead."
                )
                # Try to update the existing record by DepartmentId+Name
                update_by_name_sql = text("""
                    UPDATE workforce.Teams
                    SET SourceKey = :source_key,
                        SourceSystem = :source_system,
                        OfficeId = :office_id,
                        DepartmentId = :department_id,
                        Name = :name,
                        LastSyncedAt = SYSUTCDATETIME(),
                        UpdatedAt = SYSUTCDATETIME()
                    WHERE DepartmentId = :department_id
                      AND Name = :name
                """)
                
                rows_updated = db.execute(update_by_name_sql, {
                    "source_key": source_key,
                    "source_system": self.source_system,
                    "office_id": office_id,
                    "department_id": department_id,
                    "name": record["name"],
                }).rowcount
                
                if rows_updated == 0:
                    # This shouldn't happen, but if it does, re-raise the original error
                    logger.error(f"Failed to update team '{record['name']}' by DepartmentId+Name. No rows updated.")
                    raise
                else:
                    logger.info(f"Updated team '{record['name']}' by DepartmentId+Name (fixed SourceKey to {source_key})")
            else:
                # Re-raise if it's a different error
                raise

