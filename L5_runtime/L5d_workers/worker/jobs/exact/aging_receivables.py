"""
Sync job for exact.AgingReceivables. Step 6.

Snapshot strategy (ADR-0008): DELETE all rows for a division, then INSERT fresh data.
Data represents the current outstanding receivables aging at the moment of sync.
18 cols × 100 rows = 1800 params per INSERT (< 2100).
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List
from sqlalchemy.orm import Session
from sqlalchemy import text

from .base import ExactSyncJobBase
from .exact_utils import parse_guid, safe_decimal

logger = logging.getLogger(__name__)

_INSERT_BATCH = 100


class AgingReceivablesSyncJob(ExactSyncJobBase):
    def __init__(self, l4b_data_access_url: str):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name="exact.AgingReceivables",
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
                r = self.fetch_from_l4b(f"/exact/divisions/{code}/aging-receivables")
                rows = (r.get("data") if isinstance(r, dict) else r) or []
            except Exception as e:
                logger.warning("AgingReceivables: failed for division %s: %s", code, e)
                continue

            records = self._build_records(rows, int(code), snapshot_ts)
            if not records:
                continue

            result = db.execute(
                text("DELETE FROM exact.AgingReceivables WHERE DivisionCode = :dc AND SourceSystem = :ss"),
                {"dc": int(code), "ss": self.source_system},
            )
            deleted = result.rowcount
            total_deleted += deleted

            for offset in range(0, len(records), _INSERT_BATCH):
                chunk = records[offset : offset + _INSERT_BATCH]
                parts = []
                params: Dict[str, Any] = {}
                for i, rec in enumerate(chunk):
                    parts.append(
                        "(:si{i},:dc{i},:aid{i},:ac{i},:an{i},"
                        ":ag1a{i},:ag1d{i},:ag2a{i},:ag2d{i},:ag3a{i},:ag3d{i},:ag4a{i},:ag4d{i},"
                        ":ta{i},:cc{i},:sd{i},:ss{i},:sk{i})".format(i=i)
                    )
                    params.update({
                        f"si{i}": rec["source_id"],
                        f"dc{i}": rec["division_code"],
                        f"aid{i}": rec["account_id"],
                        f"ac{i}": rec.get("account_code"),
                        f"an{i}": rec.get("account_name"),
                        f"ag1a{i}": rec.get("age_group1_amount"),
                        f"ag1d{i}": rec.get("age_group1_description"),
                        f"ag2a{i}": rec.get("age_group2_amount"),
                        f"ag2d{i}": rec.get("age_group2_description"),
                        f"ag3a{i}": rec.get("age_group3_amount"),
                        f"ag3d{i}": rec.get("age_group3_description"),
                        f"ag4a{i}": rec.get("age_group4_amount"),
                        f"ag4d{i}": rec.get("age_group4_description"),
                        f"ta{i}": rec.get("total_amount"),
                        f"cc{i}": rec.get("currency_code"),
                        f"sd{i}": rec["snapshot_date"],
                        f"ss{i}": self.source_system,
                        f"sk{i}": rec["source_key"],
                    })
                db.execute(text(
                    "INSERT INTO exact.AgingReceivables "
                    "(SourceId,DivisionCode,AccountId,AccountCode,AccountName,"
                    "AgeGroup1Amount,AgeGroup1Description,AgeGroup2Amount,AgeGroup2Description,"
                    "AgeGroup3Amount,AgeGroup3Description,AgeGroup4Amount,AgeGroup4Description,"
                    "TotalAmount,CurrencyCode,SnapshotDate,SourceSystem,SourceKey) "
                    "VALUES " + ", ".join(parts)
                ), params)

            total_inserted += len(records)
            db.commit()
            logger.debug("AgingReceivables div %s: deleted %d, inserted %d", code, deleted, len(records))

        logger.info("AgingReceivables snapshot: %d deleted, %d inserted across all divisions", total_deleted, total_inserted)
        return {"records_synced": total_inserted, "records_inserted": total_inserted, "records_deleted": total_deleted}

    def _build_records(self, rows: List[Dict[str, Any]], division_code: int, snapshot_ts: str) -> List[Dict[str, Any]]:
        out = []
        for rec in rows:
            account_id = parse_guid(rec.get("AccountId") or rec.get("Account"))
            if not account_id:
                continue
            source_key = f"{division_code}-{account_id}"
            source_id = self.source_id_from_guid(account_id)
            out.append({
                "source_key": source_key,
                "source_id": source_id,
                "division_code": division_code,
                "account_id": account_id,
                "account_code": rec.get("AccountCode"),
                "account_name": rec.get("AccountName"),
                "age_group1_amount": safe_decimal(rec.get("AgeGroup1Amount")),
                "age_group1_description": rec.get("AgeGroup1Description"),
                "age_group2_amount": safe_decimal(rec.get("AgeGroup2Amount")),
                "age_group2_description": rec.get("AgeGroup2Description"),
                "age_group3_amount": safe_decimal(rec.get("AgeGroup3Amount")),
                "age_group3_description": rec.get("AgeGroup3Description"),
                "age_group4_amount": safe_decimal(rec.get("AgeGroup4Amount")),
                "age_group4_description": rec.get("AgeGroup4Description"),
                "total_amount": safe_decimal(rec.get("TotalAmount")),
                "currency_code": rec.get("CurrencyCode"),
                "snapshot_date": snapshot_ts,
            })
        return out
