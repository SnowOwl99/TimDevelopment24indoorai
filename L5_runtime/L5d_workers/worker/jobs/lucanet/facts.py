"""LucaNet facts sync job.

For each period in DimPeriod: extracts all facts from L6 via L4b,
DELETEs existing rows for that period in L5a, and INSERTs fresh
rows in 10K batches. No MERGE — simpler and safer for snapshot data.

On success, triggers lucanet.build.aggregates.
"""

import logging
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional
from uuid import UUID

from sqlalchemy import text

from worker.store.database import get_db_session
from .base import LucaNetSyncJobBase

logger = logging.getLogger(__name__)

FACT_COLUMNS = [
    "ReportElementID", "DataLevelID", "AdjustmentLevelID", "PartnerID",
    "TransactionTypeID", "OrganisationElementID", "PeriodID",
    "DisplayCurrency", "TransactionCurrency", "StructureTransactionTypeID",
    "Value", "ReportElementName", "DataLevelName", "AdjustmentLevelName",
    "OrganisationElementName", "PartnerName", "TransactionTypeName",
    "SyncBatchId",
]


class FactsSyncJob(LucaNetSyncJobBase):
    """lucanet.sync.facts — DELETE+INSERT per period, 10K batches."""

    NEXT_JOB_TYPE = "lucanet.build.aggregates"

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        if payload_json.get("sync_batch_id"):
            import uuid as _uuid
            self.sync_batch_id = _uuid.UUID(payload_json["sync_batch_id"])

        sync_log_id = self._create_sync_log("lucanet.sync.facts")
        total_rows = 0
        total_value = Decimal("0")

        try:
            periods = self._get_period_list()
            if not periods:
                self._emit_phase(job_run_id, "No periods found in DimPeriod — skipping")
                self._complete_sync_log(sync_log_id, "succeeded", local_row_count=0)
                return {"success": True, "total_rows": 0, "periods": 0}

            self._emit_phase(job_run_id, f"Syncing facts for {len(periods)} periods")

            for idx, period_id in enumerate(periods):
                rows_synced, value_sum = self._sync_period(job_run_id, period_id, idx, len(periods))
                total_rows += rows_synced
                total_value += value_sum

            self._complete_sync_log(
                sync_log_id, "succeeded",
                local_row_count=total_rows,
                local_value_sum=total_value,
            )
            self._emit_phase(job_run_id, f"Facts sync complete: {total_rows:,} rows across {len(periods)} periods")

            chain_payload = {"sync_batch_id": str(self.sync_batch_id)}
            self._trigger_next_job(job_run_id, chain_payload)

            return {"success": True, "total_rows": total_rows, "periods": len(periods)}

        except Exception as e:
            self._complete_sync_log(sync_log_id, "failed", error_message=str(e))
            raise

    def _get_period_list(self) -> List[str]:
        """Get all period IDs from DimPeriod."""
        rows = self._fetch_rows("SELECT PeriodID FROM lucanet.DimPeriod ORDER BY PeriodID")
        return [r["PeriodID"] for r in rows]

    def _sync_period(
        self,
        job_run_id: UUID,
        period_id: str,
        idx: int,
        total: int,
    ) -> tuple[int, Decimal]:
        """Sync one period: extract from L6, DELETE old, INSERT new."""
        self._emit_phase(job_run_id, f"Period {idx + 1}/{total}: {period_id}")

        resp = self.fetch_from_l4b("/lucanet/extract/facts", {"period_id": period_id})
        raw_rows = resp.get("data", [])

        if not raw_rows:
            logger.info("Period %s: 0 rows from source", period_id)
            self._execute_raw_sql(
                "DELETE FROM lucanet.Facts WHERE PeriodID = :period_id",
                {"period_id": period_id},
            )
            return 0, Decimal("0")

        transformed = []
        period_value = Decimal("0")
        for row in raw_rows:
            t = self._transform_fact(row)
            if t:
                transformed.append(t)
                val = t.get("Value")
                if val is not None:
                    try:
                        period_value += Decimal(str(val))
                    except (InvalidOperation, ValueError):
                        pass

        self._execute_raw_sql(
            "DELETE FROM lucanet.Facts WHERE PeriodID = :period_id",
            {"period_id": period_id},
        )

        count = self._batch_insert("lucanet.Facts", FACT_COLUMNS, transformed, batch_size=10000)
        logger.info("Period %s: %d rows synced (value sum: %s)", period_id, count, period_value)

        return count, period_value

    def _transform_fact(self, row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Transform a raw fact row for insertion."""
        reid = row.get("ReportElementID")
        org_id = row.get("OrganisationElementID")
        if not reid or org_id is None:
            return None

        value = row.get("Value")
        if value is not None:
            try:
                value = str(Decimal(str(value)))
            except (InvalidOperation, ValueError):
                value = None

        return {
            "ReportElementID": str(reid),
            "DataLevelID": int(row.get("DataLevelID", 0)),
            "AdjustmentLevelID": int(row.get("AdjustmentLevelID", 0)),
            "PartnerID": int(row.get("PartnerID", 0)),
            "TransactionTypeID": int(row.get("TransactionTypeID", 0)),
            "OrganisationElementID": int(org_id),
            "PeriodID": str(row.get("PeriodID", "")),
            "DisplayCurrency": str(row.get("DisplayCurrency", "")),
            "TransactionCurrency": str(row.get("TransactionCurrency", "")),
            "StructureTransactionTypeID": str(row.get("StructureTransactionTypeID", "")),
            "Value": value,
            "ReportElementName": row.get("ReportElementName"),
            "DataLevelName": row.get("DataLevelName"),
            "AdjustmentLevelName": row.get("AdjustmentLevelName"),
            "OrganisationElementName": row.get("OrganisationElementName"),
            "PartnerName": row.get("PartnerName"),
            "TransactionTypeName": row.get("TransactionTypeName"),
            "SyncBatchId": str(self.sync_batch_id),
        }
