"""Sync job for exact.FinancialPeriods. Step 2 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime


class FinancialPeriodsSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.FinancialPeriodsStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("fin_year", "FinYear", "SMALLINT", None),
        ("fin_period", "FinPeriod", "SMALLINT", None),
        ("start_date", "StartDate", "NVARCHAR(50)", "DATETIME2"),
        ("end_date", "EndDate", "NVARCHAR(50)", "DATETIME2"),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.FinancialPeriods",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("financial-periods", payload_json)

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        eid = record.get("ID")
        if not eid:
            return {}
        div = record.get("_DivisionCode") or record.get("Division")
        if div is None:
            return {}
        return {
            "source_key": str(eid),
            "source_id": self.source_id_from_guid(eid),
            "exact_id": parse_guid(eid),
            "division_code": int(div),
            "fin_year": record.get("FinYear"),
            "fin_period": record.get("FinPeriod"),
            "start_date": parse_datetime(record.get("StartDate")),
            "end_date": parse_datetime(record.get("EndDate")),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
