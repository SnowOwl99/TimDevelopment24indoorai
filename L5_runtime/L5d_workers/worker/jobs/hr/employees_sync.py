"""
Sync job for hr.LoketEmployeesSync — employee data from Loket API per employer.
"""

import logging
from typing import Any, Dict, List

from sqlalchemy.orm import Session
from sqlalchemy import text

from worker.store.database import get_db_session

from .base import LoketSyncJobBase

logger = logging.getLogger(__name__)


def _str(val: Any) -> str | None:
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


def _date(val: Any) -> str | None:
    if val is None:
        return None
    if isinstance(val, str) and len(val) >= 10:
        return val[:10]
    return None


class LoketEmployeesSyncJob(LoketSyncJobBase):
    """Sync employees from Loket API to hr.LoketEmployeesSync (per employer from um.VenueMappings)."""

    _STAGING_TABLE = "hr.LoketEmployeesSync_STAGING"
    _TARGET_TABLE = "hr.LoketEmployeesSync"
    _MERGE_KEY_COLUMN = "LoketEmployeeId"
    _COL_SYNCED_AT = "LastSyncedAt"
    _COL_UPDATED_AT = "UpdatedAt"
    _STAGING_COLUMNS = [
        ("loket_employee_id", "LoketEmployeeId", "NVARCHAR(100)", None),
        ("loket_employer_id", "LoketEmployerId", "NVARCHAR(100)", None),
        ("venue_id", "VenueId", "UNIQUEIDENTIFIER", "UNIQUEIDENTIFIER"),
        ("first_name", "FirstName", "NVARCHAR(100)", None),
        ("last_name", "LastName", "NVARCHAR(100)", None),
        ("email", "Email", "NVARCHAR(200)", None),
        ("date_of_birth", "DateOfBirth", "DATE", "DATE"),
        ("employment_type", "EmploymentType", "NVARCHAR(50)", None),
        ("function_name", "FunctionName", "NVARCHAR(200)", None),
        ("start_date", "StartDate", "DATE", "DATE"),
        ("end_date", "EndDate", "DATE", "DATE"),
        ("contract_type", "ContractType", "NVARCHAR(50)", None),
        ("status", "Status", "NVARCHAR(50)", None),
        ("country_code", "CountryCode", "NVARCHAR(2)", None),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="hr.LoketEmployeesSync",
            l4b_endpoint="/loket/employers",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Fetch employees for each employer mapped via um.VenueMappings (source_system='loket')."""
        db = get_db_session()
        try:
            rows = db.execute(text("""
                SELECT SourceVenueId, VenueId
                FROM um.VenueMappings
                WHERE SourceSystem = 'loket'
            """)).fetchall()
        finally:
            db.close()

        employers = [(str(r[0]), str(r[1]) if r[1] else None) for r in rows]
        if not employers:
            logger.warning("No active Loket employers in um.VenueMappings")
            return []

        all_employees: List[Dict[str, Any]] = []
        for loket_employer_id, venue_id in employers:
            try:
                data = self.fetch_from_loket(f"/loket/employers/{loket_employer_id}/employees")
                for emp in data:
                    rec = dict(emp)
                    rec["_LoketEmployerId"] = loket_employer_id
                    rec["_VenueId"] = venue_id
                    all_employees.append(rec)
            except Exception as e:
                logger.warning("Failed to fetch employees for employer %s: %s", loket_employer_id, e)

        logger.info("Fetched %d employees from %d employers", len(all_employees), len(employers))
        return all_employees

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        eid = record.get("id") or record.get("employeeId")
        if eid is None:
            return {}
        loket_employer_id = record.get("_LoketEmployerId", "")
        venue_id = record.get("_VenueId")

        personal = record.get("personalDetails") or {}
        contact = record.get("contactInformation") or {}
        address = record.get("address") or {}
        country_obj = address.get("country") or {}

        return {
            "loket_employee_id": str(eid),
            "loket_employer_id": str(loket_employer_id),
            "venue_id": venue_id,
            "first_name": _str(personal.get("firstName")),
            "last_name": _str(personal.get("lastName")),
            "email": _str(
                contact.get("emailAddress")
                or contact.get("businessEmailAddress")
            ),
            "date_of_birth": _date(personal.get("dateOfBirth")),
            "employment_type": None,
            "function_name": None,
            "start_date": None,
            "end_date": None,
            "contract_type": None,
            "status": None,
            "country_code": _str(country_obj.get("isoCode")) or "NL",
        }
