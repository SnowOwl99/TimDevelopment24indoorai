"""Sync job for exact.GLAccounts. Step 2 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime


class GLAccountsSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.GLAccountsStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("code", "Code", "NVARCHAR(20)", None),
        ("description", "Description", "NVARCHAR(500)", None),
        ("balance_side", "BalanceSide", "NVARCHAR(1)", None),
        ("balance_type", "BalanceType", "NVARCHAR(1)", None),
        ("type", "Type", "INT", None),
        ("type_description", "TypeDescription", "NVARCHAR(100)", None),
        ("is_blocked", "IsBlocked", "BIT", None),
        ("costcenter", "Costcenter", "NVARCHAR(50)", None),
        ("costunit", "Costunit", "NVARCHAR(50)", None),
        ("vat_code", "VATCode", "NVARCHAR(10)", None),
        ("search_code", "SearchCode", "NVARCHAR(50)", None),
        ("compress", "Compress", "BIT", None),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.GLAccounts",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("gl-accounts", payload_json)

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
            "balance_side": record.get("BalanceSide"),
            "balance_type": record.get("BalanceType"),
            "type": record.get("Type"),
            "type_description": record.get("TypeDescription"),
            "is_blocked": record.get("IsBlocked"),
            "costcenter": record.get("Costcenter"),
            "costunit": record.get("Costunit"),
            "vat_code": record.get("VATCode"),
            "search_code": record.get("SearchCode"),
            "compress": record.get("Compress"),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
