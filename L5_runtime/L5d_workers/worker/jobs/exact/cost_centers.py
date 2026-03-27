"""Sync job for exact.CostCenters. Step 3 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime


class CostCentersSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.CostCentersStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("code", "Code", "NVARCHAR(20)", None),
        ("description", "Description", "NVARCHAR(255)", None),
        ("end_date", "EndDate", "NVARCHAR(50)", "DATETIME2"),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.CostCenters",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("cost-centers", payload_json)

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
            "code": record.get("Code"),
            "description": record.get("Description"),
            "end_date": parse_datetime(record.get("EndDate")),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
