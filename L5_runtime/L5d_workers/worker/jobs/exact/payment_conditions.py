"""Sync job for exact.PaymentConditions. Step 2 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime, safe_decimal


class PaymentConditionsSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.PaymentConditionsStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("code", "Code", "NVARCHAR(10)", None),
        ("description", "Description", "NVARCHAR(255)", None),
        ("payment_days", "PaymentDays", "INT", None),
        ("payment_end_of_months", "PaymentEndOfMonths", "INT", None),
        ("payment_method", "PaymentMethod", "NVARCHAR(1)", None),
        ("discount_percentage", "DiscountPercentage", "DECIMAL(18,4)", None),
        ("discount_payment_days", "DiscountPaymentDays", "INT", None),
        ("discount_calculation", "DiscountCalculation", "NVARCHAR(1)", None),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.PaymentConditions",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("payment-conditions", payload_json)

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
            "payment_days": record.get("PaymentDays"),
            "payment_end_of_months": record.get("PaymentEndOfMonths"),
            "payment_method": record.get("PaymentMethod"),
            "discount_percentage": safe_decimal(record.get("DiscountPercentage")),
            "discount_payment_days": record.get("DiscountPaymentDays"),
            "discount_calculation": record.get("DiscountCalculation"),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
