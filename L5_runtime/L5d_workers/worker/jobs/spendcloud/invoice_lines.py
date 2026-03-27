"""
Sync job for spendcloud.InvoiceLines table.

Uses bulk staging + MERGE (ADR-0008) for ~150K rows.
Short runtime avoids Service Bus message lock expiry (see gotchas.mdc #26).
"""

import logging
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import SpendCloudSyncJobBase

logger = logging.getLogger(__name__)

# Sub-batch size keeps params per INSERT under SQL Server limit (~2100). 17 cols × 80 = 1360.
_STAGING_INSERT_BATCH = 80


class InvoiceLinesSyncJob(SpendCloudSyncJobBase):
    """Sync SpendCloud invoice line items. ~150K rows — bulk staging + MERGE."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="spendcloud.InvoiceLines",
            l4b_endpoint="/spend-cloud/invoice-lines",
            bulk_upsert_chunk_size=10000,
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
            "invoice_source_id": _safe_int(record.get("_invoice_id_")) or 0,
            "administration_id": _safe_int(record.get("_administration_id_")),
            "total_amount": _safe_decimal(record.get("_total_amount_")),
            "total_amount_ex_vat": _safe_decimal(record.get("_total_amount_ex_vat_")),
            "vat_amount": _safe_decimal(record.get("_vat_amount_")),
            "period": record.get("_period_"),
            "description": record.get("_description_"),
            "remark": record.get("_remark_"),
            "ledger_id": _safe_int(record.get("_ledger_id_")),
            "costcenter_id": _safe_int(record.get("_costcenter_id_")),
            "costunit_id": _safe_int(record.get("_costunit_id_")),
            "costtype_id": _safe_int(record.get("_costtype_id_")),
            "project_id": _safe_int(record.get("_project_id_")),
            "quantity": _safe_decimal(record.get("_quantity_")),
        }

    def upsert_bulk(self, db: Session, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not records:
            return {"records_synced": 0}

        # Deduplicate by (SourceSystem, SourceKey): source can return same _id_ multiple times; MERGE requires unique keys in staging.
        by_key = {r["source_key"]: r for r in records}
        if len(by_key) < len(records):
            logger.warning(
                "InvoiceLines chunk had %d duplicate source_key(s); using last occurrence per key (deduped to %d)",
                len(records) - len(by_key),
                len(by_key),
            )
        records = list(by_key.values())

        db.execute(text("TRUNCATE TABLE spendcloud.InvoiceLinesStaging"))

        for offset in range(0, len(records), _STAGING_INSERT_BATCH):
            chunk = records[offset : offset + _STAGING_INSERT_BATCH]
            values_parts = []
            params: Dict[str, Any] = {}
            for i, r in enumerate(chunk):
                values_parts.append(
                    f"(:si{i}, :iid{i}, :aid{i}, :ta{i}, :taev{i}, :va{i},"
                    f" :per{i}, :desc{i}, :rem{i}, :lid{i}, :ccid{i}, :cuid{i},"
                    f" :ctid{i}, :pid{i}, :qty{i}, :ss{i}, :sk{i})"
                )
                params.update({
                    f"si{i}": r["source_id"],
                    f"iid{i}": r["invoice_source_id"],
                    f"aid{i}": r.get("administration_id"),
                    f"ta{i}": r.get("total_amount"),
                    f"taev{i}": r.get("total_amount_ex_vat"),
                    f"va{i}": r.get("vat_amount"),
                    f"per{i}": str(r["period"]) if r.get("period") else None,
                    f"desc{i}": r.get("description"),
                    f"rem{i}": r.get("remark"),
                    f"lid{i}": r.get("ledger_id"),
                    f"ccid{i}": r.get("costcenter_id"),
                    f"cuid{i}": r.get("costunit_id"),
                    f"ctid{i}": r.get("costtype_id"),
                    f"pid{i}": r.get("project_id"),
                    f"qty{i}": r.get("quantity"),
                    f"ss{i}": self.source_system,
                    f"sk{i}": r["source_key"],
                })

            db.execute(text(f"""
                INSERT INTO spendcloud.InvoiceLinesStaging
                    (SourceId, InvoiceSourceId, AdministrationId,
                     TotalAmount, TotalAmountExVat, VatAmount,
                     Period, Description, Remark,
                     LedgerId, CostcenterId, CostunitId, CosttypeId, ProjectId, Quantity,
                     SourceSystem, SourceKey)
                VALUES {", ".join(values_parts)}
            """), params)

        result = db.execute(text("""
            MERGE spendcloud.InvoiceLines AS tgt
            USING spendcloud.InvoiceLinesStaging AS src
                ON tgt.SourceSystem = src.SourceSystem AND tgt.SourceKey = src.SourceKey
            WHEN MATCHED THEN UPDATE SET
                tgt.SourceId = src.SourceId,
                tgt.InvoiceSourceId = src.InvoiceSourceId,
                tgt.AdministrationId = src.AdministrationId,
                tgt.TotalAmount = src.TotalAmount,
                tgt.TotalAmountExVat = src.TotalAmountExVat,
                tgt.VatAmount = src.VatAmount,
                tgt.Period = src.Period,
                tgt.Description = src.Description,
                tgt.Remark = src.Remark,
                tgt.LedgerId = src.LedgerId,
                tgt.CostcenterId = src.CostcenterId,
                tgt.CostunitId = src.CostunitId,
                tgt.CosttypeId = src.CosttypeId,
                tgt.ProjectId = src.ProjectId,
                tgt.Quantity = src.Quantity,
                tgt.LastSyncedAt = SYSUTCDATETIME(),
                tgt.UpdatedAt = SYSUTCDATETIME()
            WHEN NOT MATCHED BY TARGET THEN INSERT
                (SourceId, InvoiceSourceId, AdministrationId,
                 TotalAmount, TotalAmountExVat, VatAmount,
                 Period, Description, Remark,
                 LedgerId, CostcenterId, CostunitId, CosttypeId, ProjectId, Quantity,
                 SourceSystem, SourceKey, LastSyncedAt, CreatedAt, UpdatedAt)
            VALUES
                (src.SourceId, src.InvoiceSourceId, src.AdministrationId,
                 src.TotalAmount, src.TotalAmountExVat, src.VatAmount,
                 src.Period, src.Description, src.Remark,
                 src.LedgerId, src.CostcenterId, src.CostunitId, src.CosttypeId,
                 src.ProjectId, src.Quantity,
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

        db.execute(text("TRUNCATE TABLE spendcloud.InvoiceLinesStaging"))

        logger.info("InvoiceLines MERGE: %d inserted, %d updated", inserted, updated)
        return {
            "records_synced": inserted + updated,
            "records_inserted": inserted,
            "records_updated": updated,
        }
