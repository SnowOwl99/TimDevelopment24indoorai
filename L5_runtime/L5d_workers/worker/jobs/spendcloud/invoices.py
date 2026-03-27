"""
Sync job for spendcloud.Invoices table.

Uses bulk staging + MERGE (ADR-0008) for ~53K rows.
Short runtime avoids Service Bus message lock expiry (see gotchas.mdc #26).
"""

import logging
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import SpendCloudSyncJobBase

logger = logging.getLogger(__name__)

# Sub-batch size keeps params per INSERT under SQL Server limit (~2100). 19 cols × 60 = 1140.
_STAGING_INSERT_BATCH = 60


class InvoicesSyncJob(SpendCloudSyncJobBase):
    """Sync SpendCloud invoice headers. ~53K rows — bulk staging + MERGE."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="spendcloud.Invoices",
            l4b_endpoint="/spend-cloud/invoices",
            bulk_upsert_chunk_size=5000,
        )

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        src_id = record.get("_id_")
        if src_id is None:
            return {}

        def _safe_decimal(val):
            if val is None:
                return None
            try:
                return float(val)
            except (ValueError, TypeError):
                return None

        def _safe_int(val):
            if val is None:
                return None
            try:
                return int(val)
            except (ValueError, TypeError):
                return None

        return {
            "source_key": str(src_id),
            "source_id": int(src_id),
            "administration_source_id": _safe_int(record.get("_administration_id_")),
            "relation_source_id": _safe_int(record.get("_relation_id_")),
            "invoice_date": record.get("_invoice_date_"),
            "journal_number": record.get("_journal_number_"),
            "payment_reference": record.get("_payment_reference_"),
            "our_payment_reference": record.get("_our_payment_reference_"),
            "order_number": record.get("_order_number_"),
            "invoice_status_id": _safe_int(record.get("_invoice_status_id_")),
            "total_amount": _safe_decimal(record.get("_total_amount_")),
            "total_amount_ex_vat": _safe_decimal(record.get("_total_amount_ex_vat_")),
            "vat_amount": _safe_decimal(record.get("_vat_amount_")),
            "period": record.get("_period_"),
            "remark": record.get("_remark_"),
            "invoice_type": _safe_int(record.get("_invoice_type_")),
            "export_id": _safe_int(record.get("_export_id_")),
            "locked_export_id": _safe_int(record.get("_locked_export_id_")),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        # Deduplicate by (SourceSystem, SourceKey): source can return same _id_ multiple times; MERGE requires unique keys in staging.
        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning(
                "Invoices chunk had %d duplicate source_key(s); using last occurrence per key (deduped to %d)",
                len(records) - len(by_key),
                len(by_key),
            )
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE spendcloud.InvoicesStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            values_parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                values_parts.append(
                    f"(:si{i}, :aid{i}, :rid{i}, :dt{i}, :jn{i}, :pr{i}, :opr{i},"
                    f" :on{i}, :isid{i}, :ta{i}, :taev{i}, :va{i}, :per{i}, :rem{i},"
                    f" :it{i}, :eid{i}, :leid{i}, :ss{i}, :sk{i})"
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"aid{i}": r.get("administration_source_id"),
                    f"rid{i}": r.get("relation_source_id"),
                    f"dt{i}": str(r["invoice_date"]) if r.get("invoice_date") else None,
                    f"jn{i}": r.get("journal_number"),
                    f"pr{i}": r.get("payment_reference"),
                    f"opr{i}": r.get("our_payment_reference"),
                    f"on{i}": r.get("order_number"),
                    f"isid{i}": r.get("invoice_status_id"),
                    f"ta{i}": r.get("total_amount"),
                    f"taev{i}": r.get("total_amount_ex_vat"),
                    f"va{i}": r.get("vat_amount"),
                    f"per{i}": str(r["period"]) if r.get("period") else None,
                    f"rem{i}": r.get("remark"),
                    f"it{i}": r.get("invoice_type"),
                    f"eid{i}": r.get("export_id"),
                    f"leid{i}": r.get("locked_export_id"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text(f"""
                INSERT INTO spendcloud.InvoicesStaging
                    (SourceId, AdministrationSourceId, RelationSourceId,
                     InvoiceDate, JournalNumber, PaymentReference, OurPaymentReference,
                     OrderNumber, InvoiceStatusId,
                     TotalAmount, TotalAmountExVat, VatAmount,
                     Period, Remark, InvoiceType, ExportId, LockedExportId,
                     SourceSystem, SourceKey)
                VALUES {", ".join(values_parts)}
            """), params)

        result = db.execute(text("""
            MERGE spendcloud.Invoices AS tgt
            USING spendcloud.InvoicesStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId = src.SourceId,
                tgt.AdministrationSourceId = src.AdministrationSourceId,
                tgt.RelationSourceId = src.RelationSourceId,
                tgt.InvoiceDate = src.InvoiceDate,
                tgt.JournalNumber = src.JournalNumber,
                tgt.PaymentReference = src.PaymentReference,
                tgt.OurPaymentReference = src.OurPaymentReference,
                tgt.OrderNumber = src.OrderNumber,
                tgt.InvoiceStatusId = src.InvoiceStatusId,
                tgt.TotalAmount = src.TotalAmount,
                tgt.TotalAmountExVat = src.TotalAmountExVat,
                tgt.VatAmount = src.VatAmount,
                tgt.Period = src.Period,
                tgt.Remark = src.Remark,
                tgt.InvoiceType = src.InvoiceType,
                tgt.ExportId = src.ExportId,
                tgt.LockedExportId = src.LockedExportId,
                tgt.LastSyncedAt = SYSUTCDATETIME(),
                tgt.UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId, AdministrationSourceId, RelationSourceId,
                 InvoiceDate, JournalNumber, PaymentReference, OurPaymentReference,
                 OrderNumber, InvoiceStatusId,
                 TotalAmount, TotalAmountExVat, VatAmount,
                 Period, Remark, InvoiceType, ExportId, LockedExportId,
                 SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES
                (src.SourceId, src.AdministrationSourceId, src.RelationSourceId,
                 src.InvoiceDate, src.JournalNumber, src.PaymentReference, src.OurPaymentReference,
                 src.OrderNumber, src.InvoiceStatusId,
                 src.TotalAmount, src.TotalAmountExVat, src.VatAmount,
                 src.Period, src.Remark, src.InvoiceType, src.ExportId, src.LockedExportId,
                 src.SourceSystem, src.SourceKey,
                 SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME())
            OUTPUT $action;
        """))

        inserted = updated = 0
        for row in result:
            action = row[0]
            if action == "INSERT":
                inserted += 1
            elif action == "UPDATE":
                updated += 1

        db.execute(text("TRUNCATE TABLE spendcloud.InvoicesStaging"))

        logger.info("Invoices MERGE: %d inserted, %d updated", inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }
