"""Sync job for exact.VATCodes. Step 2 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime, safe_decimal


class VATCodesSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.VATCodesStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("code", "Code", "NVARCHAR(10)", None),
        ("description", "Description", "NVARCHAR(255)", None),
        ("type", "Type", "NVARCHAR(1)", None),
        ("percentage", "Percentage", "DECIMAL(18,4)", None),
        ("gl_to_claim", "GLToClaim", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("gl_to_pay", "GLToPay", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("is_blocked", "IsBlocked", "BIT", None),
        ("eu_sales_listing", "EUSalesListing", "NVARCHAR(1)", None),
        ("vat_transaction_type", "VATTransactionType", "NVARCHAR(1)", None),
        ("tax_return_type", "TaxReturnType", "SMALLINT", None),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.VATCodes",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("vat-codes", payload_json)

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
            "percentage": safe_decimal(record.get("Percentage")),
            "gl_to_claim": parse_guid(record.get("GLToClaim")),
            "gl_to_pay": parse_guid(record.get("GLToPay")),
            "is_blocked": record.get("IsBlocked"),
            "eu_sales_listing": record.get("EUSalesListing"),
            "vat_transaction_type": record.get("VATTransactionType"),
            "tax_return_type": record.get("TaxReturnType"),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
