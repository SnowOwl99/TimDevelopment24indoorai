"""
Sync job for exact.ReceivablesList.

Snapshot strategy: DELETE all rows for a division, then INSERT fresh data.
Each row is an individual open receivable invoice.
15 cols × 100 rows = 1500 params per INSERT (< 2100).
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase
from .exact_utils import parse_datetime, safe_decimal, safe_int

logger = logging.getLogger(__name__)

_INSERT_BATCH = 100


class ReceivablesListSyncJob(ExactSyncJobBase):
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.ReceivablesList",
            l4b_endpoint="/exact/divisions",
            bulk_upsert_chunk_size=0,
        )

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        return []

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        return {}

    def _execute_impl(self, db: Session, payload_json: Dict[str, Any]) -> Dict[str, Any]:
        snapshot_ts = datetime.now(timezone.utc).isoformat()
        divisions_resp = self.fetch_from_l4b("/exact/divisions")
        divisions = (
            divisions_resp.get("data") if isinstance(divisions_resp, dict) else divisions_resp
        ) or []

        total_deleted = 0
        total_inserted = 0

        for div in divisions:
            code = div.get("Code")
            if code is None:
                continue
            try:
                r = self.fetch_from_l4b(f"/exact/divisions/{code}/receivables-list")
                rows = (r.get("data") if isinstance(r, dict) else r) or []
            except Exception as e:
                logger.warning("ReceivablesList: failed for division %s: %s", code, e)
                continue

            records = self._build_records(rows, int(code), snapshot_ts)
            if not records:
                continue

            result = db.execute(
                text("DELETE FROM exact.ReceivablesList WHERE DivisionCode = :dc AND SourceSystem = :ss"),
                {"dc": int(code), "ss": self.source_system},
            )
            total_deleted += result.rowcount

            for offset in range(0, len(records), _INSERT_BATCH):
                chunk = records[offset : offset + _INSERT_BATCH]
                parts = []
                params: Dict[str, Any] = {}
                for i, rec in enumerate(chunk):
                    parts.append(
                        "(:si{i},:dc{i},:ac{i},:an{i},:amt{i},:ait{i},:cc{i},:desc{i},"
                        ":dd{i},:en{i},:hid{i},:id{i},:inv{i},:yr{i},:sd{i},:ss{i},:sk{i})".format(i=i)
                    )
                    params.update({
                        f"si{i}": rec["source_id"],
                        f"dc{i}": rec["division_code"],
                        f"ac{i}": rec.get("account_code"),
                        f"an{i}": rec.get("account_name"),
                        f"amt{i}": rec.get("amount"),
                        f"ait{i}": rec.get("amount_in_transit"),
                        f"cc{i}": rec.get("currency_code"),
                        f"desc{i}": rec.get("description"),
                        f"dd{i}": rec.get("due_date"),
                        f"en{i}": rec.get("entry_number"),
                        f"hid{i}": rec.get("hid"),
                        f"id{i}": rec.get("invoice_date"),
                        f"inv{i}": rec.get("invoice_number"),
                        f"yr{i}": rec.get("your_ref"),
                        f"sd{i}": rec["snapshot_date"],
                        f"ss{i}": self.source_system,
                        f"sk{i}": rec["source_key"],
                    })
                db.execute(text(
                    "INSERT INTO exact.ReceivablesList "
                    "(SourceId,DivisionCode,AccountCode,AccountName,Amount,AmountInTransit,"
                    "CurrencyCode,Description,DueDate,EntryNumber,HID,InvoiceDate,"
                    "InvoiceNumber,YourRef,SnapshotDate,SourceSystem,SourceKey) "
                    "VALUES " + ", ".join(parts)
                ), params)

            total_inserted += len(records)
            db.commit()
            logger.debug("ReceivablesList div %s: deleted %d, inserted %d",
                         code, result.rowcount, len(records))

        logger.info("ReceivablesList snapshot: %d deleted, %d inserted across all divisions",
                     total_deleted, total_inserted)
        return {
            "records_synced": total_inserted,
            "records_inserted": total_inserted,
            "records_deleted": total_deleted,
        }

    def _build_records(
        self, rows: List[Dict[str, Any]], division_code: int, snapshot_ts: str,
    ) -> List[Dict[str, Any]]:
        out = []
        for idx, rec in enumerate(rows):
            hid = safe_int(rec.get("HID"))
            entry_number = safe_int(rec.get("EntryNumber"))
            invoice_number = safe_int(rec.get("InvoiceNumber"))
            source_key = f"{division_code}-{hid or entry_number or idx}"
            source_id = abs(hash(source_key)) % (2**31)

            out.append({
                "source_key": source_key,
                "source_id": source_id,
                "division_code": division_code,
                "account_code": rec.get("AccountCode"),
                "account_name": rec.get("AccountName"),
                "amount": safe_decimal(rec.get("Amount")),
                "amount_in_transit": safe_decimal(rec.get("AmountInTransit")),
                "currency_code": rec.get("CurrencyCode"),
                "description": (rec.get("Description") or "")[:500],
                "due_date": parse_datetime(rec.get("DueDate")),
                "entry_number": entry_number,
                "hid": hid,
                "invoice_date": parse_datetime(rec.get("InvoiceDate")),
                "invoice_number": invoice_number,
                "your_ref": (rec.get("YourRef") or "")[:200] or None,
                "snapshot_date": snapshot_ts,
            })
        return out
