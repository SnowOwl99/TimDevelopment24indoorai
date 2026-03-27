"""LucaNet reconciliation job.

Compares row counts and value sums between the LucaNet source (via L6)
and the local L5a copy. Updates SyncLog with reconciliation results.
Logs warnings if mismatches exceed threshold.

This is the final job in the pipeline chain — no NEXT_JOB_TYPE.
"""

import logging
from decimal import Decimal, InvalidOperation
from typing import Any, Dict
from uuid import UUID

from .base import LucaNetSyncJobBase

logger = logging.getLogger(__name__)

RECONCILIATION_ROW_THRESHOLD_PCT = 0.01
RECONCILIATION_VALUE_THRESHOLD_PCT = 0.001


class ReconcileJob(LucaNetSyncJobBase):
    """lucanet.reconcile — compare source vs local for data integrity."""

    NEXT_JOB_TYPE = None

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

        sync_log_id = self._create_sync_log("lucanet.reconcile")

        try:
            self._emit_phase(job_run_id, "Fetching source totals from L6")
            source_resp = self.fetch_from_l4b("/lucanet/extract/facts-count")
            source_count = int(source_resp.get("row_count", 0))
            source_value = Decimal(str(source_resp.get("value_sum", "0") or "0"))

            self._emit_phase(job_run_id, "Fetching local totals from L5a")
            local_rows = self._fetch_rows(
                "SELECT COUNT(*) AS row_count, ISNULL(SUM(Value), 0) AS value_sum "
                "FROM lucanet.Facts"
            )
            local_count = int(local_rows[0]["row_count"]) if local_rows else 0
            try:
                local_value = Decimal(str(local_rows[0]["value_sum"])) if local_rows else Decimal("0")
            except (InvalidOperation, ValueError):
                local_value = Decimal("0")

            row_diff = abs(source_count - local_count)
            row_pct = (row_diff / source_count * 100) if source_count > 0 else 0

            value_diff = abs(source_value - local_value)
            value_pct = float(value_diff / abs(source_value) * 100) if source_value != 0 else 0

            reconciliation_ok = (
                row_pct <= RECONCILIATION_ROW_THRESHOLD_PCT * 100
                and value_pct <= RECONCILIATION_VALUE_THRESHOLD_PCT * 100
            )

            status_msg = "PASS" if reconciliation_ok else "FAIL"
            detail = (
                f"Rows: source={source_count:,} local={local_count:,} diff={row_diff:,} ({row_pct:.3f}%) | "
                f"Value: source={source_value} local={local_value} diff={value_diff} ({value_pct:.4f}%)"
            )
            self._emit_phase(job_run_id, f"Reconciliation {status_msg}: {detail}")

            if not reconciliation_ok:
                logger.warning("LucaNet reconciliation FAILED: %s", detail)
            else:
                logger.info("LucaNet reconciliation passed: %s", detail)

            self._update_reconciliation(
                sync_log_id,
                source_count=source_count,
                source_value=source_value,
                local_count=local_count,
                local_value=local_value,
                reconciliation_ok=reconciliation_ok,
            )

            self._complete_sync_log(
                sync_log_id,
                "succeeded",
                local_row_count=local_count,
                local_value_sum=local_value,
            )

            return {
                "success": True,
                "reconciliation_ok": reconciliation_ok,
                "source_row_count": source_count,
                "local_row_count": local_count,
                "row_diff": row_diff,
                "source_value_sum": str(source_value),
                "local_value_sum": str(local_value),
            }

        except Exception as e:
            self._complete_sync_log(sync_log_id, "failed", error_message=str(e))
            raise

    def _update_reconciliation(
        self,
        sync_log_id: int,
        *,
        source_count: int,
        source_value: Decimal,
        local_count: int,
        local_value: Decimal,
        reconciliation_ok: bool,
    ) -> None:
        """Write reconciliation fields to SyncLog."""
        from sqlalchemy import text
        from worker.store.database import get_db_session

        db = get_db_session()
        try:
            db.execute(text(
                "UPDATE lucanet.SyncLog SET "
                "SourceRowCount = :source_count, "
                "SourceValueSum = :source_value, "
                "LocalRowCount = :local_count, "
                "LocalValueSum = :local_value, "
                "ReconciliationOk = :recon_ok "
                "WHERE SyncLogId = :sync_log_id"
            ), {
                "source_count": source_count,
                "source_value": str(source_value),
                "local_count": local_count,
                "local_value": str(local_value),
                "recon_ok": 1 if reconciliation_ok else 0,
                "sync_log_id": sync_log_id,
            })
            db.commit()
        finally:
            db.close()
