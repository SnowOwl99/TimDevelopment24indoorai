"""
Sync job for exact.SalesInvoices. Step 5.

Staging + MERGE (ADR-0008). ~50–200K rows across divisions.
28 cols × 70 rows = 1960 params per INSERT (< 2100).
"""

import logging
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime, safe_decimal, safe_int

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 70
_CHUNK_SIZE = 5000


class SalesInvoicesSyncJob(ExactSyncJobBase):
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.SalesInvoices",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=_CHUNK_SIZE,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("sales-invoices", payload_json)

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        eid = record.get("InvoiceID") or record.get("ID")
        if not eid:
            return {}
        div = record.get("_DivisionCode") or record.get("Division")
        if div is None:
            return {}
        customer = record.get("OrderedBy") or record.get("InvoiceTo") or record.get("Customer")
        return {
            "source_key": str(eid),
            "source_id": self.source_id_from_guid(eid),
            "exact_id": parse_guid(eid),
            "division_code": int(div),
            "invoice_number": safe_int(record.get("InvoiceNumber")),
            "customer": parse_guid(customer),
            "customer_name": record.get("OrderedByName") or record.get("InvoiceToName"),
            "amount": safe_decimal(record.get("AmountDC")),
            "amount_fc": safe_decimal(record.get("AmountFC")),
            "amount_fc_excl_vat": safe_decimal(record.get("AmountFCExclVat")),
            "vat_amount": safe_decimal(record.get("VATAmountFC")),
            "currency": record.get("Currency"),
            "exchange_rate": safe_decimal(record.get("ExchangeRate")),
            "invoice_date": parse_datetime(record.get("InvoiceDate")),
            "due_date": parse_datetime(record.get("DueDate")),
            "journal": record.get("Journal") or record.get("JournalCode") or "",
            "financial_year": safe_int(record.get("FinancialYear")),
            "financial_period": safe_int(record.get("FinancialPeriod")),
            "status": safe_int(record.get("Status")),
            "type": safe_int(record.get("Type")),
            "payment_condition": record.get("PaymentCondition"),
            "payment_reference": record.get("PaymentReference"),
            "your_ref": record.get("YourRef"),
            "description": record.get("Description"),
            "remarks": record.get("Remarks"),
            "source": safe_int(record.get("Source")),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning("SalesInvoices chunk: %d duplicates, deduped to %d", len(records) - len(by_key), len(by_key))
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE exact.SalesInvoicesStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                parts.append(
                    "(:si{i},:ei{i},:dc{i},:invn{i},:cust{i},:custn{i},:amt{i},:afc{i},:afev{i},:vat{i},"
                    ":cur{i},:exr{i},:id{i},:dd{i},:jnl{i},:fy{i},:fp{i},:st{i},:t{i},"
                    ":pc{i},:pr{i},:yr{i},:desc{i},:rem{i},:src{i},:ec{i},:em{i},:ss{i},:sk{i})".format(i=i)
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"ei{i}": r["exact_id"],
                    f"dc{i}": r["division_code"],
                    f"invn{i}": r.get("invoice_number"),
                    f"cust{i}": r.get("customer"),
                    f"custn{i}": r.get("customer_name"),
                    f"amt{i}": r.get("amount"),
                    f"afc{i}": r.get("amount_fc"),
                    f"afev{i}": r.get("amount_fc_excl_vat"),
                    f"vat{i}": r.get("vat_amount"),
                    f"cur{i}": r.get("currency"),
                    f"exr{i}": r.get("exchange_rate"),
                    f"id{i}": r.get("invoice_date"),
                    f"dd{i}": r.get("due_date"),
                    f"jnl{i}": r.get("journal"),
                    f"fy{i}": r.get("financial_year"),
                    f"fp{i}": r.get("financial_period"),
                    f"st{i}": r.get("status"),
                    f"t{i}": r.get("type"),
                    f"pc{i}": r.get("payment_condition"),
                    f"pr{i}": r.get("payment_reference"),
                    f"yr{i}": r.get("your_ref"),
                    f"desc{i}": r.get("description"),
                    f"rem{i}": r.get("remarks"),
                    f"src{i}": r.get("source"),
                    f"ec{i}": r.get("exact_created"),
                    f"em{i}": r.get("exact_modified"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text(
                "INSERT INTO exact.SalesInvoicesStaging "
                "(SourceId,ExactId,DivisionCode,InvoiceNumber,Customer,CustomerName,Amount,AmountFC,AmountFCExclVat,VATAmount,"
                "Currency,ExchangeRate,InvoiceDate,DueDate,Journal,FinancialYear,FinancialPeriod,Status,Type,"
                "PaymentCondition,PaymentReference,YourRef,Description,Remarks,Source,ExactCreated,ExactModified,SourceSystem,SourceKey) "
                "VALUES " + ", ".join(parts)
            ), params)

        result = db.execute(text("""
            MERGE exact.SalesInvoices AS tgt
            USING exact.SalesInvoicesStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId=src.SourceId, tgt.ExactId=TRY_CAST(src.ExactId AS UNIQUEIDENTIFIER),
                tgt.DivisionCode=src.DivisionCode, tgt.InvoiceNumber=src.InvoiceNumber,
                tgt.Customer=TRY_CAST(src.Customer AS UNIQUEIDENTIFIER), tgt.CustomerName=src.CustomerName,
                tgt.Amount=src.Amount, tgt.AmountFC=src.AmountFC, tgt.AmountFCExclVat=src.AmountFCExclVat,
                tgt.VATAmount=src.VATAmount, tgt.Currency=src.Currency, tgt.ExchangeRate=src.ExchangeRate,
                tgt.InvoiceDate=TRY_CAST(src.InvoiceDate AS DATETIME2), tgt.DueDate=TRY_CAST(src.DueDate AS DATETIME2),
                tgt.Journal=src.Journal, tgt.FinancialYear=src.FinancialYear, tgt.FinancialPeriod=src.FinancialPeriod,
                tgt.Status=src.Status, tgt.Type=src.Type, tgt.PaymentCondition=src.PaymentCondition,
                tgt.PaymentReference=src.PaymentReference, tgt.YourRef=src.YourRef,
                tgt.Description=src.Description, tgt.Remarks=src.Remarks, tgt.Source=src.Source,
                tgt.ExactCreated=TRY_CAST(src.ExactCreated AS DATETIME2),
                tgt.ExactModified=TRY_CAST(src.ExactModified AS DATETIME2),
                tgt.LastSyncedAt=SYSUTCDATETIME(), tgt.UpdatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId,ExactId,DivisionCode,InvoiceNumber,Customer,CustomerName,Amount,AmountFC,AmountFCExclVat,VATAmount,
                 Currency,ExchangeRate,InvoiceDate,DueDate,Journal,FinancialYear,FinancialPeriod,Status,Type,
                 PaymentCondition,PaymentReference,YourRef,Description,Remarks,Source,ExactCreated,ExactModified,
                 SourceSystem,SourceKey,LastSyncedAt,CreatedAt,UpdatedAt)
            VALUES
                (src.SourceId,TRY_CAST(src.ExactId AS UNIQUEIDENTIFIER),src.DivisionCode,src.InvoiceNumber,
                 TRY_CAST(src.Customer AS UNIQUEIDENTIFIER),src.CustomerName,
                 src.Amount,src.AmountFC,src.AmountFCExclVat,src.VATAmount,src.Currency,src.ExchangeRate,
                 TRY_CAST(src.InvoiceDate AS DATETIME2),TRY_CAST(src.DueDate AS DATETIME2),
                 src.Journal,src.FinancialYear,src.FinancialPeriod,src.Status,src.Type,src.PaymentCondition,
                 src.PaymentReference,src.YourRef,src.Description,src.Remarks,src.Source,
                 TRY_CAST(src.ExactCreated AS DATETIME2),TRY_CAST(src.ExactModified AS DATETIME2),
                 src.SourceSystem,src.SourceKey,SYSUTCDATETIME(),SYSUTCDATETIME(),SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            if row[0] == "INSERT":
                inserted += 1
            elif row[0] == "UPDATE":
                updated += 1

        db.execute(text("TRUNCATE TABLE exact.SalesInvoicesStaging"))
        logger.info("SalesInvoices MERGE: %d inserted, %d updated", inserted, updated)
        return {"records_synced": inserted + updated, "records_inserted": inserted, "records_updated": updated}
