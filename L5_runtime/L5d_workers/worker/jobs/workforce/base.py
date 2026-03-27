"""
Base class for workforce sync jobs.

Provides common functionality for syncing data from Nostradamus API via L4b
and writing to workforce.* tables in the App DB.
"""

import logging
import hashlib
import time
from collections import defaultdict
from typing import Dict, Any, Optional, List
from uuid import UUID
from datetime import datetime, date, timedelta
import re as _re
from sqlalchemy.orm import Session
from sqlalchemy import text
from sqlalchemy.exc import OperationalError as SQLAlchemyOperationalError

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session


def _is_db_connection_failure(exc: BaseException) -> bool:
    """True if the exception is a DB connection/link failure (e.g. 08S01) that may be retried with a new session."""
    if isinstance(exc, SQLAlchemyOperationalError) and getattr(exc, "orig", None):
        orig = exc.orig
        if hasattr(orig, "args") and len(orig.args) >= 1:
            # pyodbc: first arg is often SQLSTATE string
            state = orig.args[0] if isinstance(orig.args[0], str) else ""
            if state == "08S01":  # Communication link failure
                return True
    return False

logger = logging.getLogger(__name__)


class WorkforceSyncJobBase(BaseJob):
    """Base class for all workforce sync jobs."""
    
    def __init__(
        self,
        l4b_data_access_url: str,
        table_name: str,
        l4b_endpoint: str,
        upsert_batch_size: int = 5000,
        bulk_upsert_chunk_size: int = 0,
    ):
        """
        Initialize workforce sync job.

        Args:
            l4b_data_access_url: Base URL for L4b Data Access service
            table_name: Target table name (e.g., "workforce.Offices")
            l4b_endpoint: L4b endpoint for this data (e.g., "/nostradamus/offices")
            upsert_batch_size: Commit every N records (default 5000); 0 = single transaction
            bulk_upsert_chunk_size: If > 0, use bulk upsert (staging + MERGE) in chunks of this size (ADR-0008)
        """
        super().__init__(l4b_data_access_url)
        self.table_name = table_name
        self.l4b_endpoint = l4b_endpoint
        self.source_system = "nostradamus"
        self.upsert_batch_size = upsert_batch_size or 0  # 0 means one commit at end
        self.bulk_upsert_chunk_size = bulk_upsert_chunk_size or 0
    
    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        """
        Execute workforce sync job.
        
        Args:
            job_run_id: Job run UUID
            job_definition_id: Job definition UUID
            payload_json: Payload dictionary (may contain date ranges, filters, etc.)
            priority: Job priority
            
        Returns:
            Execution result dictionary
        """
        from worker.store.job_run import check_job_cancelled, JobCancelledError
        from worker.store.job_run_events import append_job_run_event

        # Store job_run_id for cancellation checks and phase events
        self._current_job_run_id = job_run_id

        def _emit_phase(message: str, event_type: str = "progress") -> None:
            if job_run_id:
                append_job_run_event(job_run_id, "info", event_type, message)

        logger.info(f"Starting {self.table_name} sync (run: {job_run_id})")

        try:
            # Check cancellation before fetching data
            if check_job_cancelled(job_run_id):
                raise JobCancelledError("Job was cancelled before data fetch")

            _emit_phase("Fetch started")
            # Fetch data from L4b (timed for bottleneck visibility)
            t_fetch_start = time.perf_counter()
            data = self.fetch_workforce_data(payload_json)
            fetch_duration_seconds = round(time.perf_counter() - t_fetch_start, 3)
            _emit_phase("Fetch completed")
            
            # Check cancellation after fetch
            if check_job_cancelled(job_run_id):
                raise JobCancelledError("Job was cancelled after data fetch")
            
            if not data:
                logger.warning(f"No data returned from L4b for {self.table_name}")
                return {
                    "success": True,
                    "result_summary": {
                        "records_synced": 0,
                        "message": "No data to sync",
                        "fetch_duration_seconds": fetch_duration_seconds,
                    },
                }

            _emit_phase("Transform started")
            # Transform and upsert data (will check cancellation during upsert; timed for bottleneck visibility)
            stats = self.upsert_workforce_data(data, payload_json, _emit_phase=_emit_phase)
            records_synced = stats.get("records_synced", 0)
            records_inserted = stats.get("records_inserted")
            records_updated = stats.get("records_updated")
            records_skipped = stats.get("records_skipped")
            records_deleted = stats.get("records_deleted")

            logger.info(
                f"Completed {self.table_name} sync: {records_synced} records synced "
                f"(run: {job_run_id})"
            )
            if (records_inserted or 0) + (records_updated or 0) > 0 or (records_skipped or 0) > 0 or (records_deleted or 0) > 0 or stats.get("skip_reasons"):
                parts = []
                if records_inserted:
                    parts.append(f"{records_inserted} inserted")
                if records_updated:
                    parts.append(f"{records_updated} updated")
                if records_skipped:
                    parts.append(f"{records_skipped} skipped")
                if records_deleted:
                    parts.append(f"{records_deleted} stale deleted")
                if parts:
                    logger.info(f"Upsert breakdown for {self.table_name}: {', '.join(parts)}")
                if stats.get("skip_reasons"):
                    logger.info(f"Skip reasons for {self.table_name}: %s", stats["skip_reasons"])

            result_summary = {
                "records_synced": records_synced,
                "table": self.table_name,
            }
            if records_inserted is not None:
                result_summary["records_inserted"] = records_inserted
            if records_updated is not None:
                result_summary["records_updated"] = records_updated
            if records_skipped is not None and records_skipped > 0:
                result_summary["records_skipped"] = records_skipped
            if records_deleted is not None and records_deleted > 0:
                result_summary["records_deleted"] = records_deleted
            if stats.get("skip_reasons"):
                result_summary["skip_reasons"] = stats["skip_reasons"]
            result_summary["fetch_duration_seconds"] = fetch_duration_seconds
            if stats.get("transform_duration_seconds") is not None:
                result_summary["transform_duration_seconds"] = stats["transform_duration_seconds"]
            if stats.get("db_duration_seconds") is not None:
                result_summary["db_duration_seconds"] = stats["db_duration_seconds"]

            return {
                "success": True,
                "result_summary": result_summary,
            }
            
        except JobCancelledError as e:
            logger.info(f"Job {job_run_id} was cancelled: {e}")
            return {
                "success": False,
                "error_code": "CANCELLED",
                "error_message": str(e),
            }
        except Exception as e:
            logger.error(f"Error syncing {self.table_name}: {e}", exc_info=True)
            return {
                "success": False,
                "error_code": "SYNC_ERROR",
                "error_message": str(e),
            }
    
    @staticmethod
    def _resolve_date_expr(expr: str) -> str:
        """Resolve a relative date expression to YYYY-MM-DD.

        Supported formats:
          - ``today``           -> today's date
          - ``today-14d``       -> 14 days ago
          - ``today+30d``       -> 30 days from now
          - ``today-2w``        -> 2 weeks ago
          - ``today+4w``        -> 4 weeks from now
          - ``2026-03-15``      -> returned as-is (already absolute)
        """
        expr = expr.strip()
        m = _re.fullmatch(r"today([+-]\d+)([dw])", expr)
        if m:
            offset = int(m.group(1))
            unit = m.group(2)
            days = offset * (7 if unit == "w" else 1)
            return (date.today() + timedelta(days=days)).isoformat()
        if expr == "today":
            return date.today().isoformat()
        return expr

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Fetch data from L4b Data Access service.
        
        Args:
            payload_json: Payload dictionary (may contain filters, date ranges, etc.)
            
        Returns:
            List of data records
        """
        # Build query parameters from payload, resolving rolling date expressions
        params = {}
        if "date_from" in payload_json:
            params["date_from"] = self._resolve_date_expr(str(payload_json["date_from"]))
        if "date_to" in payload_json:
            params["date_to"] = self._resolve_date_expr(str(payload_json["date_to"]))
        if "state" in payload_json:
            params["state"] = payload_json["state"]  # Planning: 0=unpublished, 1=published, 2=both (BI interface)
        if "filters" in payload_json:
            params["filters"] = payload_json["filters"]
        
        # Fetch from L4b (with S2S authentication)
        response = self.fetch_from_l4b(self.l4b_endpoint, params=params if params else None)
        
        # L4b returns NostradamusResponse format: {"data": [...], "element": "...", "count": N}
        if isinstance(response, dict) and "data" in response:
            return response["data"]
        elif isinstance(response, list):
            # Fallback: if L4b returns list directly
            return response
        else:
            logger.warning(f"Unexpected response format from L4b: {type(response)}")
            return []
    
    def upsert_workforce_data(
        self,
        data: List[Dict[str, Any]],
        payload_json: Dict[str, Any],
        _emit_phase: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """
        Upsert data into workforce table. Commits in batches (ADR-0008) when upsert_batch_size > 0.

        Args:
            data: List of data records from L4b
            payload_json: Payload dictionary
            _emit_phase: Optional callable(message: str) to emit phase events for the UI

        Returns:
            Dict with records_synced, records_inserted, records_updated, records_skipped (and optional skip_reasons)

        Raises:
            JobCancelledError: If job was cancelled during execution
        """
        from worker.store.job_run import check_job_cancelled, JobCancelledError

        def _noop(_msg: str) -> None:
            pass

        emit = _emit_phase or _noop

        session_holder: List[Session] = [get_db_session()]
        db = session_holder[0]
        records_synced = 0
        records_inserted = 0
        records_updated = 0
        records_skipped = 0
        batch_size = self.upsert_batch_size or 0
        transform_duration_seconds = 0.0
        db_duration_seconds = 0.0

        try:
            # Check cancellation before starting
            if check_job_cancelled(self._current_job_run_id):
                raise JobCancelledError("Job was cancelled before data upsert started")

            # Preload reference data once (ADR-0008): avoid N round-trips per record
            self.preload_reference_data(db, payload_json)

            if self.bulk_upsert_chunk_size > 0:
                # Bulk path (ADR-0008): transform all, then upsert in chunks via staging + MERGE
                return self._upsert_workforce_data_bulk(session_holder, data, batch_size, check_job_cancelled, JobCancelledError, emit)
            emit("DB upsert started")

            for i, record in enumerate(data):
                # Check cancellation every 100 records (to avoid too many DB queries)
                if i > 0 and i % 100 == 0:
                    if check_job_cancelled(self._current_job_run_id):
                        logger.info(f"Job cancelled during upsert (processed {records_synced} of {len(data)} records)")
                        raise JobCancelledError(f"Job was cancelled during execution (processed {records_synced} records)")

                try:
                    # Transform record (subclasses can override) — timed for bottleneck visibility
                    t_transform_start = time.perf_counter()
                    transformed = self.transform_record(record)
                    transform_duration_seconds += time.perf_counter() - t_transform_start

                    # Skip if transform returned empty dict (validation failed)
                    if not transformed:
                        records_skipped += 1
                        continue

                    # Generate source key (use source_key from transformed if present, otherwise generate)
                    source_key = transformed.get("source_key") or self.generate_source_key(transformed)

                    # Upsert: returns "insert", "update", True (synced unknown), or False (skipped) — timed
                    t_db_start = time.perf_counter()
                    result = self.upsert_record(db, transformed, source_key)
                    db_duration_seconds += time.perf_counter() - t_db_start
                    if result == "insert":
                        records_inserted += 1
                        records_synced += 1
                    elif result == "update":
                        records_updated += 1
                        records_synced += 1
                    elif result:
                        records_synced += 1
                    else:
                        records_skipped += 1
                except Exception as e:
                    # Log the error but continue with other records
                    logger.error(
                        f"Error processing record {i+1}/{len(data)}: {e}. "
                        f"Record keys: {list(record.keys()) if isinstance(record, dict) else 'N/A'}. "
                        f"Skipping this record and continuing.",
                        exc_info=True
                    )
                    records_skipped += 1
                    continue

                # Batch commit (ADR-0008): reduce long-running transactions (timed as DB)
                if batch_size > 0 and (i + 1) % batch_size == 0:
                    t_commit_start = time.perf_counter()
                    db.commit()
                    db_duration_seconds += time.perf_counter() - t_commit_start
                    logger.debug(f"{self.table_name}: committed batch at {i + 1} records")

            # Final cancellation check before commit
            if check_job_cancelled(self._current_job_run_id):
                raise JobCancelledError(f"Job was cancelled before commit (processed {records_synced} records)")

            t_commit_start = time.perf_counter()
            db.commit()
            db_duration_seconds += time.perf_counter() - t_commit_start
            logger.info(f"Upserted {records_synced} records into {self.table_name}")
            emit("DB upsert completed")

        except JobCancelledError:
            db.rollback()
            raise  # Re-raise cancellation error
        except Exception as e:
            db.rollback()
            logger.error(f"Error upserting data: {e}", exc_info=True)
            raise
        finally:
            session_holder[0].close()

        return {
            "records_synced": records_synced,
            "records_inserted": records_inserted,
            "records_updated": records_updated,
            "records_skipped": records_skipped,
            "transform_duration_seconds": round(transform_duration_seconds, 3),
            "db_duration_seconds": round(db_duration_seconds, 3),
        }

    def _upsert_workforce_data_bulk(
        self,
        session_holder: List[Session],
        data: List[Dict[str, Any]],
        batch_size: int,
        check_job_cancelled,
        JobCancelledError,
        _emit_phase: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """
        Bulk upsert path (ADR-0008): transform all records, then call upsert_bulk in chunks.
        Subclass must implement upsert_bulk(db, records) when bulk_upsert_chunk_size > 0.
        On DB connection failure (08S01), retries the chunk once with a fresh session.
        """
        def _noop(_msg: str) -> None:
            pass

        emit = _emit_phase or _noop

        records_synced = 0
        records_inserted = 0
        records_updated = 0
        records_skipped = 0
        skip_reasons_agg: Dict[str, int] = defaultdict(int)
        transform_duration_seconds = 0.0
        db_duration_seconds = 0.0
        collected: List[Dict[str, Any]] = []

        # Transform all and collect (with source_key)
        for i, record in enumerate(data):
            if i > 0 and i % 100 == 0 and check_job_cancelled(self._current_job_run_id):
                raise JobCancelledError(f"Job was cancelled during transform (at record {i})")
            t0 = time.perf_counter()
            transformed = self.transform_record(record)
            transform_duration_seconds += time.perf_counter() - t0
            if not transformed:
                records_skipped += 1
                continue
            source_key = transformed.get("source_key") or self.generate_source_key(transformed)
            transformed["source_key"] = source_key
            collected.append(transformed)

        emit("Transform completed")
        emit("DB upsert started")

        # Process in chunks (retry once with fresh session on connection failure 08S01)
        chunk_size = self.bulk_upsert_chunk_size
        for offset in range(0, len(collected), chunk_size):
            if check_job_cancelled(self._current_job_run_id):
                raise JobCancelledError(
                    f"Job was cancelled during bulk upsert (processed {records_synced} records)"
                )
            chunk = collected[offset : offset + chunk_size]
            t_db = time.perf_counter()
            try:
                result = self.upsert_bulk(session_holder[0], chunk)
            except Exception as e:
                if _is_db_connection_failure(e):
                    logger.warning(
                        "%s: DB connection failure (08S01) at chunk offset %d, retrying with new session",
                        self.table_name, offset,
                    )
                    try:
                        session_holder[0].close()
                    except Exception:
                        pass
                    session_holder[0] = get_db_session()
                    result = self.upsert_bulk(session_holder[0], chunk)
                else:
                    raise
            db_duration_seconds += time.perf_counter() - t_db
            records_synced += result.get("records_synced", 0)
            records_inserted += result.get("records_inserted", 0)
            records_updated += result.get("records_updated", 0)
            records_skipped += result.get("records_skipped", 0)
            for reason, count in result.get("skip_reasons", {}).items():
                skip_reasons_agg[reason] += count
            if batch_size > 0:
                t_commit = time.perf_counter()
                session_holder[0].commit()
                db_duration_seconds += time.perf_counter() - t_commit
                logger.debug(f"{self.table_name}: committed bulk chunk at {offset + len(chunk)} records")

        if check_job_cancelled(self._current_job_run_id):
            raise JobCancelledError(f"Job was cancelled before final commit (processed {records_synced} records)")

        # Post-chunk hook: runs once with ALL collected records (e.g. stale-record cleanup).
        t_finalize = time.perf_counter()
        finalize_result = self.finalize_bulk_upsert(session_holder[0], collected)
        db_duration_seconds += time.perf_counter() - t_finalize
        for reason, count in finalize_result.get("skip_reasons", {}).items():
            skip_reasons_agg[reason] += count

        t_commit = time.perf_counter()
        session_holder[0].commit()
        db_duration_seconds += time.perf_counter() - t_commit
        emit("DB upsert completed")
        logger.info(f"Upserted {records_synced} records into {self.table_name} (bulk)")
        if skip_reasons_agg:
            logger.info(f"Bulk skip reasons for {self.table_name}: %s", dict(skip_reasons_agg))

        out = {
            "records_synced": records_synced,
            "records_inserted": records_inserted,
            "records_updated": records_updated,
            "records_skipped": records_skipped,
            "records_deleted": finalize_result.get("records_deleted", 0),
            "transform_duration_seconds": round(transform_duration_seconds, 3),
            "db_duration_seconds": round(db_duration_seconds, 3),
        }
        if skip_reasons_agg:
            out["skip_reasons"] = dict(skip_reasons_agg)
        return out

    def upsert_bulk(
        self,
        db: Session,
        records: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Upsert a chunk of records in bulk (e.g. via staging table + MERGE).
        Override when bulk_upsert_chunk_size > 0. Return dict with at least records_synced;
        optionally records_inserted, records_updated, records_skipped.
        """
        raise NotImplementedError(
            "Subclass must implement upsert_bulk when bulk_upsert_chunk_size > 0"
        )

    def finalize_bulk_upsert(
        self,
        db: Session,
        all_records: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Optional hook called once after ALL bulk chunks have been upserted.
        Use for cross-chunk operations like stale-record cleanup that need
        visibility into the full record set, not just a single chunk.
        """
        return {}

    def preload_reference_data(self, db: Session, payload_json: Dict[str, Any]) -> None:
        """
        Optional hook: load reference data once before the upsert loop (ADR-0008).
        Subclasses that do per-record lookups (e.g. office by AccountantId) can override
        and set self._ref_* attributes to avoid N round-trips.
        """
        pass

    def transform_record(self, record: Dict[str, Any]) -> Dict[str, Any]:
        """
        Transform a record from L4b format to database format.
        
        Subclasses should override this to implement table-specific transformations.
        
        Args:
            record: Raw record from L4b
            
        Returns:
            Transformed record dictionary
        """
        return record
    
    def generate_source_key(self, record: Dict[str, Any]) -> str:
        """
        Generate a source key for a record.
        
        Default implementation uses the first available ID field.
        Subclasses can override for composite keys.
        
        Args:
            record: Transformed record
            
        Returns:
            Source key string
        """
        # Try common ID fields
        for field in ["id", "Id", "ID", "office_id", "employee_id", "department_id"]:
            if field in record and record[field]:
                return str(record[field])
        
        # Fallback: hash the entire record
        record_str = str(sorted(record.items()))
        return hashlib.sha256(record_str.encode()).hexdigest()[:50]
    
    def upsert_record(
        self,
        db: Session,
        record: Dict[str, Any],
        source_key: str,
    ) -> None:
        """
        Upsert a single record into the database.
        
        Subclasses should override this to implement table-specific upsert logic.
        
        Args:
            db: Database session
            record: Transformed record
            source_key: Source key for the record
        """
        raise NotImplementedError("Subclasses must implement upsert_record")

