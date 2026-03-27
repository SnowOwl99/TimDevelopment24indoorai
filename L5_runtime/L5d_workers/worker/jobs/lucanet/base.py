"""Base class for LucaNet sync jobs.

Extends BaseJob with:
- Pre-flight check (MetaInfo.ExportStart comparison)
- SyncLog integration (audit trail per sync run)
- Event-driven job chaining (enqueue next job on success)
"""

import json
import logging
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID

from sqlalchemy import text

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session

logger = logging.getLogger(__name__)


class LucaNetSyncJobBase(BaseJob):
    """Base for all LucaNet pipeline jobs."""

    NEXT_JOB_TYPE: Optional[str] = None

    def __init__(self, l4b_data_access_url: str):
        super().__init__(l4b_data_access_url)
        self.sync_batch_id: uuid.UUID = uuid.uuid4()

    def _get_export_info(self) -> Optional[Dict[str, Any]]:
        """Fetch latest LucaNet export metadata from L6 via L4b."""
        resp = self.fetch_from_l4b("/lucanet/extract/export-info")
        return resp.get("export_info")

    def _get_last_sync_export_start(self) -> Optional[str]:
        """Get the SourceExportStart from the most recent successful sync."""
        db = get_db_session()
        try:
            row = db.execute(text(
                "SELECT TOP 1 SourceExportStart "
                "FROM lucanet.SyncLog "
                "WHERE Status = 'succeeded' AND SourceExportStart IS NOT NULL "
                "ORDER BY StartedAt DESC"
            )).first()
            if row and row[0]:
                return row[0].isoformat() if isinstance(row[0], datetime) else str(row[0])
            return None
        finally:
            db.close()

    def _pre_flight_check(self, job_run_id: UUID) -> Optional[Dict[str, Any]]:
        """Check if LucaNet export has changed since last sync.

        Returns export_info if sync should proceed, None to skip.
        """
        self._emit_phase(job_run_id, "Pre-flight: checking LucaNet export status")
        export_info = self._get_export_info()
        if not export_info:
            logger.warning("No export info available from LucaNet — proceeding anyway")
            return {"ExportStart": None, "ExportLineQuantity": None}

        current_export_start = export_info.get("ExportStart")
        last_known = self._get_last_sync_export_start()

        if last_known and current_export_start and current_export_start == last_known:
            self._emit_phase(job_run_id, f"Pre-flight: export unchanged ({current_export_start}), skipping sync")
            logger.info("LucaNet export unchanged (%s), skipping sync", current_export_start)
            return None

        self._emit_phase(job_run_id, f"Pre-flight: new export detected ({current_export_start})")
        return export_info

    def _create_sync_log(self, job_type: str, export_info: Optional[Dict[str, Any]] = None) -> int:
        """Create a SyncLog entry and return its ID."""
        db = get_db_session()
        try:
            export_start = None
            export_lines = None
            if export_info:
                es = export_info.get("ExportStart")
                if es:
                    try:
                        export_start = datetime.fromisoformat(es) if isinstance(es, str) else es
                    except (ValueError, TypeError):
                        export_start = None
                el = export_info.get("ExportLineQuantity")
                if el is not None:
                    try:
                        export_lines = int(el)
                    except (ValueError, TypeError):
                        pass

            result = db.execute(text(
                "INSERT INTO lucanet.SyncLog "
                "(SyncBatchId, JobType, Status, SourceExportStart, SourceExportLines) "
                "OUTPUT INSERTED.SyncLogId "
                "VALUES (:batch_id, :job_type, 'running', :export_start, :export_lines)"
            ), {
                "batch_id": str(self.sync_batch_id),
                "job_type": job_type,
                "export_start": export_start,
                "export_lines": export_lines,
            })
            sync_log_id = result.scalar()
            db.commit()
            return sync_log_id
        finally:
            db.close()

    def _complete_sync_log(
        self,
        sync_log_id: int,
        status: str,
        *,
        local_row_count: Optional[int] = None,
        local_value_sum: Optional[Decimal] = None,
        error_message: Optional[str] = None,
    ) -> None:
        """Update SyncLog entry on completion."""
        db = get_db_session()
        try:
            db.execute(text(
                "UPDATE lucanet.SyncLog SET "
                "CompletedAt = SYSUTCDATETIME(), "
                "Status = :status, "
                "LocalRowCount = :local_row_count, "
                "LocalValueSum = :local_value_sum, "
                "ErrorMessage = :error_message "
                "WHERE SyncLogId = :sync_log_id"
            ), {
                "status": status,
                "local_row_count": local_row_count,
                "local_value_sum": str(local_value_sum) if local_value_sum is not None else None,
                "error_message": error_message[:4000] if error_message else None,
                "sync_log_id": sync_log_id,
            })
            db.commit()
        finally:
            db.close()

    def _trigger_next_job(self, job_run_id: UUID, payload: Optional[Dict[str, Any]] = None) -> None:
        """Enqueue the next job in the pipeline via Service Bus."""
        if not self.NEXT_JOB_TYPE:
            return

        self._emit_phase(job_run_id, f"Triggering next job: {self.NEXT_JOB_TYPE}")
        logger.info("Triggering next job: %s", self.NEXT_JOB_TYPE)

        db = get_db_session()
        try:
            row = db.execute(text(
                "SELECT JobDefinitionId, DefaultQueueName "
                "FROM jobs.JobDefinitions "
                "WHERE JobType = :job_type AND IsEnabled = 1"
            ), {"job_type": self.NEXT_JOB_TYPE}).first()

            if not row:
                logger.warning("No enabled job definition found for %s", self.NEXT_JOB_TYPE)
                return

            next_def_id = row[0]
            queue_name = row[1] or "jobs-default"

            next_run_id = uuid.uuid4()
            payload_str = json.dumps(payload) if payload else None

            db.execute(text(
                "INSERT INTO jobs.JobRuns "
                "(JobRunId, JobDefinitionId, Status, TriggeredBy, Attempt, PayloadJson, EnqueuedAtUtc) "
                "VALUES (:run_id, :def_id, 'queued', 'job_chain', 1, :payload, SYSUTCDATETIME())"
            ), {
                "run_id": str(next_run_id),
                "def_id": str(next_def_id),
                "payload": payload_str,
            })
            db.commit()

            self._send_to_service_bus(
                queue_name=queue_name,
                job_run_id=next_run_id,
                job_definition_id=next_def_id,
                job_type=self.NEXT_JOB_TYPE,
                payload_json=payload,
            )
            logger.info("Enqueued %s (run=%s)", self.NEXT_JOB_TYPE, next_run_id)
        except Exception:
            logger.exception("Failed to trigger next job %s", self.NEXT_JOB_TYPE)
        finally:
            db.close()

    def _send_to_service_bus(
        self,
        queue_name: str,
        job_run_id: uuid.UUID,
        job_definition_id: Any,
        job_type: str,
        payload_json: Optional[Dict[str, Any]] = None,
    ) -> None:
        """Send a job message to Azure Service Bus."""
        from worker.config import WorkerConfig
        config = WorkerConfig()

        from azure.servicebus import ServiceBusClient, ServiceBusMessage
        client = ServiceBusClient.from_connection_string(config.service_bus_connection_string)

        message_body = json.dumps({
            "job_run_id": str(job_run_id),
            "job_definition_id": str(job_definition_id),
            "job_type": job_type,
            "priority": 0,
            "queue_name": queue_name,
            "triggered_by": "job_chain",
            "payload_json": payload_json or {},
        })

        with client:
            sender = client.get_queue_sender(queue_name=queue_name)
            with sender:
                sender.send_messages(ServiceBusMessage(message_body))

    def _execute_raw_sql(self, sql: str, params: Optional[Dict[str, Any]] = None) -> Any:
        """Execute raw SQL against L5a (Azure SQL)."""
        db = get_db_session()
        try:
            result = db.execute(text(sql), params or {})
            db.commit()
            return result
        finally:
            db.close()

    def _fetch_rows(self, sql: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        """Fetch rows from L5a as list of dicts."""
        db = get_db_session()
        try:
            result = db.execute(text(sql), params or {})
            columns = list(result.keys())
            return [dict(zip(columns, row)) for row in result.fetchall()]
        finally:
            db.close()

    def _batch_insert(
        self,
        table: str,
        columns: List[str],
        rows: List[Dict[str, Any]],
        batch_size: int = 10000,
    ) -> int:
        """Insert rows in batches using parameterized VALUES. Returns total inserted."""
        if not rows:
            return 0

        total = 0
        for i in range(0, len(rows), batch_size):
            batch = rows[i:i + batch_size]
            placeholders = []
            params: Dict[str, Any] = {}
            for row_idx, row in enumerate(batch):
                row_placeholders = []
                for col in columns:
                    param_name = f"p{row_idx}_{col}"
                    val = row.get(col)
                    if val == "":
                        val = None
                    params[param_name] = val
                    row_placeholders.append(f":{param_name}")
                placeholders.append(f"({', '.join(row_placeholders)})")

            col_list = ", ".join(columns)
            values_str = ",\n".join(placeholders)
            sql = f"INSERT INTO {table} ({col_list}) VALUES {values_str}"

            db = get_db_session()
            try:
                db.execute(text(sql), params)
                db.commit()
                total += len(batch)
            finally:
                db.close()

        return total
