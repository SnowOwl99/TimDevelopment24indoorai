"""Sync job for exact.Accounts. Step 3 — bulk staging + MERGE."""

from typing import Any, Dict, List

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime, safe_decimal


class AccountsSyncJob(ExactSyncJobBase):

    _STAGING_TABLE = "exact.AccountsStaging"
    _STAGING_COLUMNS = [
        ("source_id", "SourceId", "INT", None),
        ("exact_id", "ExactId", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("division_code", "DivisionCode", "INT", None),
        ("code", "Code", "NVARCHAR(20)", None),
        ("name", "Name", "NVARCHAR(500)", None),
        ("search_code", "SearchCode", "NVARCHAR(50)", None),
        ("status", "Status", "NVARCHAR(1)", None),
        ("is_supplier", "IsSupplier", "BIT", None),
        ("is_sales", "IsSales", "BIT", None),
        ("blocked", "Blocked", "BIT", None),
        ("vat_number", "VATNumber", "NVARCHAR(50)", None),
        ("chamber_of_commerce", "ChamberOfCommerce", "NVARCHAR(50)", None),
        ("address_line1", "AddressLine1", "NVARCHAR(255)", None),
        ("address_line2", "AddressLine2", "NVARCHAR(255)", None),
        ("postcode", "Postcode", "NVARCHAR(20)", None),
        ("city", "City", "NVARCHAR(200)", None),
        ("country", "Country", "NVARCHAR(10)", None),
        ("email", "Email", "NVARCHAR(255)", None),
        ("phone", "Phone", "NVARCHAR(50)", None),
        ("payment_condition_purchase", "PaymentConditionPurchase", "NVARCHAR(10)", None),
        ("payment_condition_sales", "PaymentConditionSales", "NVARCHAR(10)", None),
        ("gl_account_purchase", "GLAccountPurchase", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("gl_account_sales", "GLAccountSales", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("glap", "GLAP", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("glar", "GLAR", "NVARCHAR(50)", "UNIQUEIDENTIFIER"),
        ("purchase_currency", "PurchaseCurrency", "NVARCHAR(10)", None),
        ("sales_currency", "SalesCurrency", "NVARCHAR(10)", None),
        ("credit_line_purchase", "CreditLinePurchase", "DECIMAL(18,2)", None),
        ("credit_line_sales", "CreditLineSales", "DECIMAL(18,2)", None),
        ("discount_purchase", "DiscountPurchase", "DECIMAL(18,4)", None),
        ("discount_sales", "DiscountSales", "DECIMAL(18,4)", None),
        ("exact_created", "ExactCreated", "NVARCHAR(50)", "DATETIME2"),
        ("exact_modified", "ExactModified", "NVARCHAR(50)", "DATETIME2"),
    ]

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.Accounts",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=5000,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("accounts", payload_json)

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
            "name": record.get("Name") or "",
            "search_code": record.get("SearchCode"),
            "status": record.get("Status"),
            "is_supplier": record.get("IsSupplier"),
            "is_sales": record.get("IsSales"),
            "blocked": record.get("Blocked"),
            "vat_number": record.get("VATNumber"),
            "chamber_of_commerce": record.get("ChamberOfCommerce"),
            "address_line1": record.get("AddressLine1"),
            "address_line2": record.get("AddressLine2"),
            "postcode": record.get("Postcode"),
            "city": record.get("City"),
            "country": record.get("Country"),
            "email": record.get("Email"),
            "phone": record.get("Phone"),
            "payment_condition_purchase": record.get("PaymentConditionPurchase"),
            "payment_condition_sales": record.get("PaymentConditionSales"),
            "gl_account_purchase": parse_guid(record.get("GLAccountPurchase")),
            "gl_account_sales": parse_guid(record.get("GLAccountSales")),
            "glap": parse_guid(record.get("GLAP")),
            "glar": parse_guid(record.get("GLAR")),
            "purchase_currency": record.get("PurchaseCurrency"),
            "sales_currency": record.get("SalesCurrency"),
            "credit_line_purchase": safe_decimal(record.get("CreditLinePurchase")),
            "credit_line_sales": safe_decimal(record.get("CreditLineSales")),
            "discount_purchase": safe_decimal(record.get("DiscountPurchase")),
            "discount_sales": safe_decimal(record.get("DiscountSales")),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }
