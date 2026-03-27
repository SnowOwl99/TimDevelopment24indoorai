"""
Sync job for exact.Receivables. Step 4.

Staging + MERGE (ADR-0008). ~50–500K rows across divisions.
31 cols × 60 rows = 1860 params per INSERT (< 2100).
"""

import logging
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, parse_datetime, safe_decimal, safe_int

logger = logging.getLogger(__name__)

_STAGING_INSERT_BATCH = 60
_CHUNK_SIZE = 5000


class ReceivablesSyncJob(ExactSyncJobBase):
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.Receivables",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=_CHUNK_SIZE,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return self.fetch_workforce_data_multi_division("receivables", payload_json)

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
            "account": parse_guid(record.get("Account")),
            "account_code": record.get("AccountCode"),
            "account_name": record.get("AccountName"),
            "amount_dc": safe_decimal(record.get("AmountDC")),
            "amount_fc": safe_decimal(record.get("AmountFC")),
            "currency": record.get("Currency"),
            "due_date": parse_datetime(record.get("DueDate")),
            "entry_date": parse_datetime(record.get("EntryDate")),
            "invoice_date": parse_datetime(record.get("InvoiceDate")),
            "invoice_number": safe_int(record.get("InvoiceNumber")),
            "status": safe_int(record.get("Status")),
            "payment_method": record.get("PaymentMethod"),
            "payment_reference": record.get("PaymentReference"),
            "payment_condition": record.get("PaymentCondition"),
            "bank_account_number": record.get("BankAccountNumber"),
            "transaction_entry_id": parse_guid(record.get("TransactionEntryID")),
            "transaction_amount_dc": safe_decimal(record.get("TransactionAmountDC")),
            "transaction_amount_fc": safe_decimal(record.get("TransactionAmountFC")),
            "your_ref": record.get("YourRef"),
            "gl_account": parse_guid(record.get("GLAccount")),
            "gl_account_code": record.get("GLAccountCode"),
            "is_fully_paid": record.get("IsFullyPaid"),
            "last_payment_date": parse_datetime(record.get("LastPaymentDate")),
            "direct_debit_mandate_reference": record.get("DirectDebitMandateReference"),
            "exact_created": parse_datetime(record.get("Created")),
            "exact_modified": parse_datetime(record.get("Modified")),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning("Receivables chunk: %d duplicates, deduped to %d", len(records) - len(by_key), len(by_key))
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE exact.ReceivablesStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                parts.append(
                    "(:si{i},:ei{i},:dc{i},:acc{i},:acoc{i},:aconame{i},"
                    ":adc{i},:afc{i},:cur{i},:dd{i},:ed{i},:id{i},:invn{i},:st{i},"
                    ":pm{i},:pr{i},:pc{i},:ban{i},:teid{i},:tadc{i},:tafc{i},:yr{i},"
                    ":gla{i},:glac{i},:ifp{i},:lpd{i},:ddmr{i},:ec{i},:em{i},:ss{i},:sk{i})".format(i=i)
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"ei{i}": r["exact_id"],
                    f"dc{i}": r["division_code"],
                    f"acc{i}": r.get("account"),
                    f"acoc{i}": r.get("account_code"),
                    f"aconame{i}": r.get("account_name"),
                    f"adc{i}": r.get("amount_dc"),
                    f"afc{i}": r.get("amount_fc"),
                    f"cur{i}": r.get("currency"),
                    f"dd{i}": r.get("due_date"),
                    f"ed{i}": r.get("entry_date"),
                    f"id{i}": r.get("invoice_date"),
                    f"invn{i}": r.get("invoice_number"),
                    f"st{i}": r.get("status"),
                    f"pm{i}": r.get("payment_method"),
                    f"pr{i}": r.get("payment_reference"),
                    f"pc{i}": r.get("payment_condition"),
                    f"ban{i}": r.get("bank_account_number"),
                    f"teid{i}": r.get("transaction_entry_id"),
                    f"tadc{i}": r.get("transaction_amount_dc"),
                    f"tafc{i}": r.get("transaction_amount_fc"),
                    f"yr{i}": r.get("your_ref"),
                    f"gla{i}": r.get("gl_account"),
                    f"glac{i}": r.get("gl_account_code"),
                    f"ifp{i}": r.get("is_fully_paid"),
                    f"lpd{i}": r.get("last_payment_date"),
                    f"ddmr{i}": r.get("direct_debit_mandate_reference"),
                    f"ec{i}": r.get("exact_created"),
                    f"em{i}": r.get("exact_modified"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text(
                "INSERT INTO exact.ReceivablesStaging "
                "(SourceId,ExactId,DivisionCode,Account,AccountCode,AccountName,"
                "AmountDC,AmountFC,Currency,DueDate,EntryDate,InvoiceDate,InvoiceNumber,Status,"
                "PaymentMethod,PaymentReference,PaymentCondition,BankAccountNumber,"
                "TransactionEntryID,TransactionAmountDC,TransactionAmountFC,YourRef,"
                "GLAccount,GLAccountCode,IsFullyPaid,LastPaymentDate,DirectDebitMandateReference,"
                "ExactCreated,ExactModified,SourceSystem,SourceKey) "
                "VALUES " + ", ".join(parts)
            ), params)

        result = db.execute(text("""
            MERGE exact.Receivables AS tgt
            USING exact.ReceivablesStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId=src.SourceId, tgt.ExactId=TRY_CAST(src.ExactId AS UNIQUEIDENTIFIER),
                tgt.DivisionCode=src.DivisionCode, tgt.Account=TRY_CAST(src.Account AS UNIQUEIDENTIFIER),
                tgt.AccountCode=src.AccountCode, tgt.AccountName=src.AccountName,
                tgt.AmountDC=src.AmountDC, tgt.AmountFC=src.AmountFC, tgt.Currency=src.Currency,
                tgt.DueDate=TRY_CAST(src.DueDate AS DATETIME2), tgt.EntryDate=TRY_CAST(src.EntryDate AS DATETIME2),
                tgt.InvoiceDate=TRY_CAST(src.InvoiceDate AS DATETIME2), tgt.InvoiceNumber=src.InvoiceNumber,
                tgt.Status=src.Status, tgt.PaymentMethod=src.PaymentMethod, tgt.PaymentReference=src.PaymentReference,
                tgt.PaymentCondition=src.PaymentCondition, tgt.BankAccountNumber=src.BankAccountNumber,
                tgt.TransactionEntryID=TRY_CAST(src.TransactionEntryID AS UNIQUEIDENTIFIER),
                tgt.TransactionAmountDC=src.TransactionAmountDC, tgt.TransactionAmountFC=src.TransactionAmountFC,
                tgt.YourRef=src.YourRef, tgt.GLAccount=TRY_CAST(src.GLAccount AS UNIQUEIDENTIFIER),
                tgt.GLAccountCode=src.GLAccountCode, tgt.IsFullyPaid=src.IsFullyPaid,
                tgt.LastPaymentDate=TRY_CAST(src.LastPaymentDate AS DATETIME2),
                tgt.DirectDebitMandateReference=src.DirectDebitMandateReference,
                tgt.ExactCreated=TRY_CAST(src.ExactCreated AS DATETIME2),
                tgt.ExactModified=TRY_CAST(src.ExactModified AS DATETIME2),
                tgt.LastSyncedAt=SYSUTCDATETIME(), tgt.UpdatedAt=SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId,ExactId,DivisionCode,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,
                 DueDate,EntryDate,InvoiceDate,InvoiceNumber,Status,PaymentMethod,PaymentReference,PaymentCondition,
                 BankAccountNumber,TransactionEntryID,TransactionAmountDC,TransactionAmountFC,YourRef,
                 GLAccount,GLAccountCode,IsFullyPaid,LastPaymentDate,DirectDebitMandateReference,
                 ExactCreated,ExactModified,SourceSystem,SourceKey,LastSyncedAt,CreatedAt,UpdatedAt)
            VALUES
                (src.SourceId,TRY_CAST(src.ExactId AS UNIQUEIDENTIFIER),src.DivisionCode,
                 TRY_CAST(src.Account AS UNIQUEIDENTIFIER),src.AccountCode,src.AccountName,
                 src.AmountDC,src.AmountFC,src.Currency,TRY_CAST(src.DueDate AS DATETIME2),
                 TRY_CAST(src.EntryDate AS DATETIME2),TRY_CAST(src.InvoiceDate AS DATETIME2),src.InvoiceNumber,
                 src.Status,src.PaymentMethod,src.PaymentReference,src.PaymentCondition,src.BankAccountNumber,
                 TRY_CAST(src.TransactionEntryID AS UNIQUEIDENTIFIER),src.TransactionAmountDC,src.TransactionAmountFC,
                 src.YourRef,TRY_CAST(src.GLAccount AS UNIQUEIDENTIFIER),src.GLAccountCode,
                 src.IsFullyPaid,TRY_CAST(src.LastPaymentDate AS DATETIME2),src.DirectDebitMandateReference,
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

        db.execute(text("TRUNCATE TABLE exact.ReceivablesStaging"))
        logger.info("Receivables MERGE: %d inserted, %d updated", inserted, updated)
        return {"records_synced": inserted + updated, "records_inserted": inserted, "records_updated": updated}
