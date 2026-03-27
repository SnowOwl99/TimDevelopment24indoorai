"""Sync job for exact.Journals. Step 2 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime


class JournalsSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.JournalsStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("code", "Code", "NVARCHAR(10)", None),
        ("description", "Description", "NVARCHAR(255)", None),
        ("type", "Type", "INT", None),
        ("currency", "Currency", "NVARCHAR(10)", None),
        ("gl_account", "GLAccount", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("gl_account_code", "GLAccountCode", "NVARCHAR(20)", None),
        ("bank_account_iban", "BankAccountIBAN", "NVARCHAR(50)", None),
        ("allow_vat", "AllowVAT", "BIT", None),
        ("is_blocked", "IsBlocked", "BIT", None),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.Journals",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("journals", payload_json)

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
            "type": record.get("Type"),
            "currency": record.get("Currency"),
            "gl_account": parse_guid(record.get("GLAccount")),
            "gl_account_code": record.get("GLAccountCode"),
            "bank_account_iban": record.get("BankAccountIBAN"),
            "allow_vat": record.get("AllowVAT"),
            "is_blocked": record.get("IsBlocked"),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
