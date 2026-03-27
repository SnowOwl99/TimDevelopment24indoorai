"""
Sync job for workforce.Functions table.
"""

import logging
from typing import Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class FunctionsSyncJob(WorkforceSyncJobBase):
    """Sync job for functions/functie data."""
    
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="workforce.Functions",
            l4b_endpoint="/nostradamus/functions",
        )
    
    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Transform function record from L4b format.
        
        Nostradamus API fields:
        - function_id (INT, key)
        - function_name (VARCHAR(255))
        - department_id (INT) - links to department, which links to office
        - function_accountant (usually empty)
        - function_state (INT)
        """
        # Functions don't have office_id directly, they have department_id
        # We'll look up the office via the department
        name = record.get("function_name") or record.get("name") or record.get("functie_name")
        source_key = str(record.get("function_id") or record.get("id") or record.get("functie_id") or "")
        department_id = record.get("department_id") or record.get("afdeling_id")
        
        # Validate required fields
        if not name or not source_key or not department_id:
            logger.debug(
                f"Skipping function record with missing required fields: "
                f"name={name}, source_key={source_key}, department_id={department_id}"
            )
            return {}
        
        return {
            "department_id": department_id,
            "name": name,
            "description": record.get("description") or record.get("function_description") or record.get("functie_description"),
            "source_key": source_key,
        }
    
    def upsert_record(self, db: Session, record: Dict[str, Any], source_key: str) -> None:
        """Upsert function record using MERGE statement."""
        # Functions don't have office_id directly - they have department_id
        # Look up office via department
        lookup_sql = text("""
            SELECT o.OfficeId
            FROM workforce.Departments d
            JOIN workforce.Offices o ON d.OfficeId = o.OfficeId
            WHERE d.SourceSystem = :source_system 
            AND d.SourceKey = :dept_source_key
        """)
        
        dept_source_key = str(record["department_id"])
        lookup_result = db.execute(lookup_sql, {
            "source_system": self.source_system,
            "dept_source_key": dept_source_key,
        }).first()
        
        if not lookup_result:
            # Check if department exists
            dept_check = db.execute(text("""
                SELECT SourceKey, Name FROM workforce.Departments
                WHERE SourceSystem = :source_system AND SourceKey = :dept_source_key
            """), {
                "source_system": self.source_system,
                "dept_source_key": dept_source_key,
            }).first()
            
            if not dept_check:
                logger.warning(
                    f"Department not found for function '{record['name']}' (department_id={dept_source_key}). "
                    f"Run workforce.sync.departments first. Skipping function."
                )
            else:
                logger.warning(
                    f"Office lookup failed for function '{record['name']}' (department_id={dept_source_key}). "
                    f"Department exists but office relationship issue. Skipping function."
                )
            return
        
        office_id = lookup_result[0]
        
        # Upsert function using MERGE
        # Since the unique constraint on (OfficeId, Name) has been dropped,
        # we can have multiple functions with the same name in the same office.
        # Uniqueness is enforced by (SourceSystem, SourceKey).
        sql = text("""
            MERGE workforce.Functions AS target
            USING (SELECT :source_key AS SourceKey, :source_system AS SourceSystem) AS source
            ON target.SourceSystem = source.SourceSystem AND target.SourceKey = source.SourceKey
            WHEN MATCHED THEN
                UPDATE SET
                    OfficeId = :office_id,
                    Name = :name,
                    Description = :description,
                    LastSyncedAt = SYSUTCDATETIME(),
                    UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
                INSERT (OfficeId, Name, Description, SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
                VALUES (:office_id, :name, :description, :source_system, :source_key, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME());
        """)
        
        db.execute(sql, {
            "source_key": source_key,
            "source_system": self.source_system,
            "office_id": office_id,
            "name": record["name"],
            "description": record.get("description"),
        })

