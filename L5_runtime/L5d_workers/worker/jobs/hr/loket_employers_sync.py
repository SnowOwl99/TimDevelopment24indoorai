"""
Sync job for loket.Employers — employer list from external Loket API.

Fetches from L4b /loket/employers, upserts into loket.Employers via staging + MERGE.
Separate from the legacy hr.LoketEmployersSync; this populates the dedicated loket schema.
"""

import logging
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from .base import LoketSyncJobBase

logger = logging.getLogger(__name__)


def _str(val: Any) -> str | None:
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


class LoketEmployersRefSyncJob(LoketSyncJobBase):
    """Sync employers from Loket API into loket.Employers (reference data schema)."""

    _STAGING_TABLE = "loket.Employers_Staging"
    _TARGET_TABLE = "loket.Employers"
    _MERGE_KEY_COLUMN = "ExternalEmployerId"
    _STAGING_COLUMNS = [
        ("external_employer_id", "ExternalEmployerId", "VARCHAR(100)", None),
        ("name", "Name", "NVARCHAR(500)", None),
        ("country_code", "CountryCode", "VARCHAR(10)", None),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="loket.Employers",
            l4b_endpoint="/loket/employers",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_from_loket("/loket/employers")

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        eid = record.get("id") or record.get("employerId")
        if eid is None:
            return {}

        name = _str(record.get("companyName") or record.get("name")) or "Unknown"

        country_code = "NL"
        addr = record.get("address")
        if isinstance(addr, dict):
            country = addr.get("country")
            if isinstance(country, dict):
                country_code = _str(country.get("isoCode")) or "NL"

        return {
            "external_employer_id": str(eid),
            "name": name,
            "country_code": country_code,
        }
