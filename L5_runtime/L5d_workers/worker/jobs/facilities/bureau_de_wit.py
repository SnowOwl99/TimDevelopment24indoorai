"""
Bureau de Wit facilities sync job.

Fetches audits and/or lab results from Bureau de Wit REST API using AccessKey auth.
"""

import hashlib
import json
import logging
import time
from datetime import date, datetime, timezone
from typing import Any, Dict, Optional, Callable, List, Tuple
from uuid import UUID

from sqlalchemy import text

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session

logger = logging.getLogger(__name__)


class BureauDeWitSyncJob(BaseJob):
    """Sync job for Bureau de Wit facilities data."""

    def __init__(
        self,
        l4b_data_access_url: str,
        bureau_de_wit_base_url: str,
        bureau_de_wit_access_key: Optional[str],
        default_maxnumberofaudits: int = 40,
        default_maxnumberoflabreports: int = 40,
    ):
        super().__init__(l4b_data_access_url)
        # Kept for constructor compatibility; BDW upstream calls are routed via L4b per SAD.
        self.bureau_de_wit_base_url = bureau_de_wit_base_url.rstrip("/")
        self.bureau_de_wit_access_key = (bureau_de_wit_access_key or "").strip()
        self.default_maxnumberofaudits = max(1, int(default_maxnumberofaudits))
        self.default_maxnumberoflabreports = max(1, int(default_maxnumberoflabreports))

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        t_job_start = time.perf_counter()
        logger.info(
            "BDW job run=%s routing mode: via L4b (%s)",
            job_run_id,
            self.l4b_data_access_url,
        )
        include_audits = payload_json.get("include_audits", True)
        include_labresults = payload_json.get("include_labresults", True)
        materialize_audits_curated = bool(payload_json.get("materialize_audits_curated", True))
        max_pages = max(1, int(payload_json.get("max_pages", 500)))
        persist_raw = bool(payload_json.get("persist_raw", True))
        maxnumberofaudits = max(
            1, int(payload_json.get("maxnumberofaudits", self.default_maxnumberofaudits))
        )
        maxnumberoflabreports = max(
            1, int(payload_json.get("maxnumberoflabreports", self.default_maxnumberoflabreports))
        )

        # Allow either a shared continueat or endpoint-specific continueat values.
        default_continueat = payload_json.get("continueat")
        if not default_continueat:
            default_continueat = self._get_sync_cursor("audits")
        continueat_audits = self._normalize_continueat(
            payload_json.get("continueat_audits", default_continueat)
        )
        continueat_labresults = self._normalize_continueat(
            payload_json.get("continueat_labresults", default_continueat)
        )
        if not continueat_labresults:
            continueat_labresults = self._get_sync_cursor("labresults")

        summary: Dict[str, Any] = {
            "job_type": "facilities.sync.bureau-de-wit",
            "maxnumberofaudits": maxnumberofaudits,
            "maxnumberoflabreports": maxnumberoflabreports,
            "max_pages": max_pages,
            "persist_raw": persist_raw,
            "materialize_audits_curated": materialize_audits_curated,
            "sources": {},
        }
        fetch_duration_seconds = 0.0
        transform_duration_seconds = 0.0
        db_duration_seconds = 0.0

        staging_summary = {
            "reports_staged": 0,
            "nodes_staged": 0,
            "assessments_staged": 0,
            "merge_executed": False,
            "reports_inserted": 0,
            "reports_updated": 0,
            "nodes_inserted": 0,
            "nodes_updated": 0,
            "assessments_inserted": 0,
            "assessments_updated": 0,
        }
        ingest_run_id: Optional[UUID] = None

        if include_audits:
            try:
                self._emit_phase(job_run_id, "Audits fetch started")
                logger.info("BDW audits extract started (run=%s, page_size=%s)", job_run_id, maxnumberofaudits)
                on_audit_records: Optional[Callable[[List[Dict[str, Any]]], None]] = None
                if materialize_audits_curated:
                    ingest_run_id = job_run_id
                    self._start_ingest_run(ingest_run_id, "audits", continueat_audits)
                    self._clear_audit_staging(ingest_run_id)

                    def _stage_callback(records: List[Dict[str, Any]]) -> None:
                        nonlocal transform_duration_seconds, db_duration_seconds
                        stats = self._stage_audit_records(ingest_run_id, records)
                        staging_summary["reports_staged"] += int(stats.get("reports_staged", 0))
                        staging_summary["nodes_staged"] += int(stats.get("nodes_staged", 0))
                        staging_summary["assessments_staged"] += int(stats.get("assessments_staged", 0))
                        transform_duration_seconds += float(stats.get("transform_duration_seconds", 0.0))
                        db_duration_seconds += float(stats.get("db_duration_seconds", 0.0))

                    on_audit_records = _stage_callback

                summary["sources"]["audits"] = self._fetch_all_blocks(
                    endpoint="/getaudits",
                    records_key="audits",
                    source_type="audits",
                    continueat=continueat_audits,
                    page_size_param_name="maxnumberofaudits",
                    page_size=maxnumberofaudits,
                    max_pages=max_pages,
                    persist_raw=persist_raw,
                    on_records=on_audit_records,
                )
                fetch_duration_seconds += float(
                    summary["sources"]["audits"].get("fetch_duration_seconds", 0.0)
                )
                db_duration_seconds += float(
                    summary["sources"]["audits"].get("persist_db_duration_seconds", 0.0)
                )
                self._emit_phase(job_run_id, "Audits fetch completed")
                logger.info(
                    "BDW audits extract completed (run=%s, pages=%s, fetched=%s, raw_written=%s)",
                    job_run_id,
                    summary["sources"]["audits"].get("pages_fetched", 0),
                    summary["sources"]["audits"].get("records_fetched", 0),
                    summary["sources"]["audits"].get("records_written", 0),
                )

                if materialize_audits_curated and ingest_run_id:
                    t_merge_start = time.perf_counter()
                    merge_stats = self._merge_audit_staging(ingest_run_id)
                    db_duration_seconds += time.perf_counter() - t_merge_start
                    staging_summary["merge_executed"] = True
                    staging_summary["reports_inserted"] = int(merge_stats.get("reports_inserted", 0))
                    staging_summary["reports_updated"] = int(merge_stats.get("reports_updated", 0))
                    staging_summary["nodes_inserted"] = int(merge_stats.get("nodes_inserted", 0))
                    staging_summary["nodes_updated"] = int(merge_stats.get("nodes_updated", 0))
                    staging_summary["assessments_inserted"] = int(merge_stats.get("assessments_inserted", 0))
                    staging_summary["assessments_updated"] = int(merge_stats.get("assessments_updated", 0))
                    self._finish_ingest_run(
                        ingest_run_id=ingest_run_id,
                        status="succeeded",
                        continueat_end=summary["sources"]["audits"].get("next_continueat"),
                        raw_records_inserted=int(summary["sources"]["audits"].get("records_inserted", 0)),
                        reports_staged=staging_summary["reports_staged"],
                        nodes_staged=staging_summary["nodes_staged"],
                        assessments_staged=staging_summary["assessments_staged"],
                        error_summary=None,
                    )
                    summary["curated_audits"] = staging_summary
                    self._emit_phase(job_run_id, "Audits merge completed")
                    logger.info(
                        "BDW audits ELT run %s merged: reports i/u=%s/%s, nodes i/u=%s/%s, assessments i/u=%s/%s",
                        ingest_run_id,
                        staging_summary["reports_inserted"],
                        staging_summary["reports_updated"],
                        staging_summary["nodes_inserted"],
                        staging_summary["nodes_updated"],
                        staging_summary["assessments_inserted"],
                        staging_summary["assessments_updated"],
                    )
            except Exception as exc:
                if materialize_audits_curated and ingest_run_id:
                    self._finish_ingest_run(
                        ingest_run_id=ingest_run_id,
                        status="failed",
                        continueat_end=None,
                        raw_records_inserted=0,
                        reports_staged=staging_summary["reports_staged"],
                        nodes_staged=staging_summary["nodes_staged"],
                        assessments_staged=staging_summary["assessments_staged"],
                        error_summary=str(exc),
                    )
                raise

        if include_labresults:
            self._emit_phase(job_run_id, "Labresults fetch started")
            logger.info("BDW labresults extract started (run=%s, page_size=%s)", job_run_id, maxnumberoflabreports)
            summary["sources"]["labresults"] = self._fetch_all_blocks(
                endpoint="/getlabresults",
                records_key="labresults",
                source_type="labresults",
                continueat=continueat_labresults,
                page_size_param_name="maxnumberoflabreports",
                page_size=maxnumberoflabreports,
                max_pages=max_pages,
                persist_raw=persist_raw,
            )
            fetch_duration_seconds += float(
                summary["sources"]["labresults"].get("fetch_duration_seconds", 0.0)
            )
            db_duration_seconds += float(
                summary["sources"]["labresults"].get("persist_db_duration_seconds", 0.0)
            )
            self._emit_phase(job_run_id, "Labresults fetch completed")
            logger.info(
                "BDW labresults extract completed (run=%s, pages=%s, fetched=%s, raw_written=%s)",
                job_run_id,
                summary["sources"]["labresults"].get("pages_fetched", 0),
                summary["sources"]["labresults"].get("records_fetched", 0),
                summary["sources"]["labresults"].get("records_written", 0),
            )

        if not include_audits and not include_labresults:
            return {
                "success": False,
                "error_code": "INVALID_PAYLOAD",
                "error_message": "Nothing to fetch: include_audits and include_labresults are both false.",
            }

        total_duration_seconds = round(time.perf_counter() - t_job_start, 3)
        audits_source = summary.get("sources", {}).get("audits")
        labresults_source = summary.get("sources", {}).get("labresults")
        audits_fetched = int(audits_source.get("records_fetched", 0)) if isinstance(audits_source, dict) else 0
        labresults_fetched = int(labresults_source.get("records_fetched", 0)) if isinstance(labresults_source, dict) else 0
        audits_inserted_raw = int(audits_source.get("records_inserted", 0)) if isinstance(audits_source, dict) else 0
        audits_updated_raw = int(audits_source.get("records_updated", 0)) if isinstance(audits_source, dict) else 0
        lab_inserted_raw = int(labresults_source.get("records_inserted", 0)) if isinstance(labresults_source, dict) else 0
        lab_updated_raw = int(labresults_source.get("records_updated", 0)) if isinstance(labresults_source, dict) else 0
        summary["records_synced"] = audits_fetched + labresults_fetched

        records_inserted = 0
        records_updated = 0
        records_skipped = 0
        skip_reasons: Dict[str, int] = {}

        if summary.get("curated_audits"):
            records_inserted = (
                int(summary["curated_audits"].get("reports_inserted", 0))
                + int(summary["curated_audits"].get("nodes_inserted", 0))
                + int(summary["curated_audits"].get("assessments_inserted", 0))
            )
            records_updated = (
                int(summary["curated_audits"].get("reports_updated", 0))
                + int(summary["curated_audits"].get("nodes_updated", 0))
                + int(summary["curated_audits"].get("assessments_updated", 0))
            )
            summary["table"] = "facilities.BureauDeWitAuditReports"
            summary["tables"] = [
                "facilities.BureauDeWitAuditReports",
                "facilities.BureauDeWitAuditQuestionNodes",
                "facilities.BureauDeWitAuditQuestionAssessments",
            ]
        else:
            records_inserted = audits_inserted_raw + lab_inserted_raw
            records_updated = audits_updated_raw + lab_updated_raw
            summary["table"] = "facilities.BureauDeWitRaw"
            summary["tables"] = [
                "facilities.BureauDeWitAuditsRaw",
                "facilities.BureauDeWitLabResultsRaw",
            ]

        summary["records_inserted"] = records_inserted
        summary["records_updated"] = records_updated
        summary["records_skipped"] = records_skipped
        summary["skip_reasons"] = skip_reasons
        summary["fetch_duration_seconds"] = round(fetch_duration_seconds, 3)
        summary["transform_duration_seconds"] = round(transform_duration_seconds, 3)
        summary["db_duration_seconds"] = round(db_duration_seconds, 3)
        summary["total_duration_seconds"] = total_duration_seconds
        logger.info(
            "BDW sync completed (run=%s) fetch=%ss transform=%ss db=%ss total=%ss",
            job_run_id,
            summary["fetch_duration_seconds"],
            summary["transform_duration_seconds"],
            summary["db_duration_seconds"],
            summary["total_duration_seconds"],
        )

        # Return a workforce-style flat result contract for UI/reporting uniformity.
        result_summary: Dict[str, Any] = {
            "records_synced": summary["records_synced"],
            "table": summary["table"],
            "records_inserted": summary["records_inserted"],
            "records_updated": summary["records_updated"],
            "records_skipped": summary["records_skipped"],
            "skip_reasons": summary["skip_reasons"],
            "fetch_duration_seconds": summary["fetch_duration_seconds"],
            "transform_duration_seconds": summary["transform_duration_seconds"],
            "db_duration_seconds": summary["db_duration_seconds"],
        }

        return {
            "success": True,
            "result_summary": result_summary,
        }

    def _fetch_all_blocks(
        self,
        endpoint: str,
        records_key: str,
        source_type: str,
        continueat: Optional[str],
        page_size_param_name: str,
        page_size: int,
        max_pages: int,
        persist_raw: bool,
        on_records: Optional[Callable[[List[Dict[str, Any]]], None]] = None,
    ) -> Dict[str, Any]:
        pages_fetched = 0
        records_fetched = 0
        records_written = 0
        records_inserted = 0
        records_updated = 0
        next_continueat = continueat
        more = True
        declared_total = None
        fetch_duration_seconds = 0.0
        persist_db_duration_seconds = 0.0

        while more and pages_fetched < max_pages:
            t_fetch_start = time.perf_counter()
            page = self._fetch_page(
                endpoint=endpoint,
                continueat=next_continueat,
                page_size_param_name=page_size_param_name,
                page_size=page_size,
            )
            fetch_duration_seconds += time.perf_counter() - t_fetch_start
            pages_fetched += 1

            page_records = self._get_value(page, records_key)
            if isinstance(page_records, list):
                records_fetched += len(page_records)
                if persist_raw and page_records:
                    t_persist_start = time.perf_counter()
                    persist_stats = self._persist_records(source_type, page_records)
                    records_written += int(persist_stats.get("records_written", 0))
                    records_inserted += int(persist_stats.get("records_inserted", 0))
                    records_updated += int(persist_stats.get("records_updated", 0))
                    persist_db_duration_seconds += time.perf_counter() - t_persist_start
                if on_records and page_records:
                    on_records(page_records)

            if declared_total is None:
                # e.g. totalnumberofaudits / totalnumberoflabresults
                for key, value in page.items():
                    if self._normalize_key(key).startswith("totalnumberof"):
                        declared_total = value
                        break

            more = self._as_bool(self._get_value(page, "more"), default=False)
            returned_continueat = self._get_value(page, "continueat")

            if more and not returned_continueat:
                logger.warning(
                    "Bureau de Wit response has more=true but no continueat for endpoint %s. Stopping loop.",
                    endpoint,
                )
                more = False
            else:
                next_continueat = returned_continueat or next_continueat

        if persist_raw and next_continueat:
            self._set_sync_cursor(source_type, next_continueat)

        return {
            "endpoint": endpoint,
            "pages_fetched": pages_fetched,
            "records_fetched": records_fetched,
            "records_written": records_written,
            "records_inserted": records_inserted,
            "records_updated": records_updated,
            "declared_total": declared_total,
            "has_more": more,
            "next_continueat": next_continueat,
            "fetch_duration_seconds": round(fetch_duration_seconds, 3),
            "persist_db_duration_seconds": round(persist_db_duration_seconds, 3),
        }

    def _fetch_page(
        self,
        endpoint: str,
        continueat: Optional[str],
        page_size_param_name: str,
        page_size: int,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {
            page_size_param_name: page_size,
        }
        if continueat:
            params["continueat"] = continueat

        l4b_endpoint = f"/bdw{endpoint}"
        data = self.fetch_from_l4b(l4b_endpoint, params=params)

        if not isinstance(data, dict):
            raise ValueError(f"Unexpected response format from {endpoint}: {type(data)}")
        return data

    @staticmethod
    def _normalize_key(key: str) -> str:
        return "".join(ch for ch in key.lower() if ch.isalnum())

    @classmethod
    def _get_value(cls, payload: Dict[str, Any], key: str) -> Any:
        """Lookup value by key in a case/spacing-insensitive way."""
        target = cls._normalize_key(key)
        if key in payload:
            return payload[key]
        for payload_key, value in payload.items():
            if cls._normalize_key(str(payload_key)) == target:
                return value
        return None

    @staticmethod
    def _as_bool(value: Any, default: bool = False) -> bool:
        if value is None:
            return default
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return value != 0
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"true", "1", "yes", "y"}:
                return True
            if normalized in {"false", "0", "no", "n", ""}:
                return False
        return bool(value)

    @staticmethod
    def _normalize_continueat(value: Optional[str]) -> Optional[str]:
        """Ensure continueat is in DD/MM/YYYY HH:MM:SS format expected by the BDW API.

        The API ignores unrecognised formats and falls back to a full resync,
        so ISO values like '2024-02-27T00:00:00Z' must be converted.
        """
        if not value:
            return value
        raw = value.strip()

        iso_patterns = (
            ("%Y-%m-%dT%H:%M:%SZ", True),
            ("%Y-%m-%dT%H:%M:%S", False),
            ("%Y-%m-%d", False),
        )
        for fmt, _has_tz in iso_patterns:
            try:
                parsed = datetime.strptime(raw, fmt)
                converted = parsed.strftime("%d/%m/%Y %H:%M:%S")
                logger.info("Normalised continueat from ISO '%s' -> '%s'", raw, converted)
                return converted
            except ValueError:
                continue

        return value

    @staticmethod
    def _compute_payload_hash(payload: Dict[str, Any]) -> str:
        serialized = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(serialized.encode("utf-8")).hexdigest()

    def _start_ingest_run(
        self,
        ingest_run_id: UUID,
        source_type: str,
        continueat_start: Optional[str],
    ) -> None:
        try:
            session = get_db_session()
        except RuntimeError:
            logger.warning("Database not initialized; skipping ingest run tracking.")
            return

        try:
            session.execute(
                text(
                    """
                    MERGE facilities.BureauDeWitIngestRuns AS target
                    USING (
                        SELECT
                            :ingest_run_id AS IngestRunId,
                            :source_type AS SourceType,
                            :continueat_start AS ContinueAtStart
                    ) AS source
                    ON target.IngestRunId = source.IngestRunId
                    WHEN MATCHED THEN
                        UPDATE SET
                            SourceType = source.SourceType,
                            Status = 'running',
                            ContinueAtStart = source.ContinueAtStart,
                            StartedAt = SYSUTCDATETIME(),
                            FinishedAt = NULL,
                            ErrorSummary = NULL,
                            UpdatedAt = SYSUTCDATETIME()
                    WHEN NOT MATCHED THEN
                        INSERT (
                            IngestRunId, SourceType, Status, ContinueAtStart, StartedAt, CreatedAt, UpdatedAt
                        )
                        VALUES (
                            source.IngestRunId, source.SourceType, 'running', source.ContinueAtStart, SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME()
                        );
                    """
                ),
                {
                    "ingest_run_id": str(ingest_run_id),
                    "source_type": source_type,
                    "continueat_start": continueat_start,
                },
            )
            session.commit()
        except Exception:
            session.rollback()
            logger.warning("Could not write Bureau de Wit ingest run start row.", exc_info=True)
        finally:
            session.close()

    def _finish_ingest_run(
        self,
        ingest_run_id: UUID,
        status: str,
        continueat_end: Optional[str],
        raw_records_inserted: int,
        reports_staged: int,
        nodes_staged: int,
        assessments_staged: int,
        error_summary: Optional[str],
    ) -> None:
        try:
            session = get_db_session()
        except RuntimeError:
            return

        try:
            session.execute(
                text(
                    """
                    UPDATE facilities.BureauDeWitIngestRuns
                    SET
                        Status = :status,
                        ContinueAtEnd = :continueat_end,
                        RawRecordsInserted = :raw_records_inserted,
                        StageReportsInserted = :reports_staged,
                        StageNodesInserted = :nodes_staged,
                        StageAssessmentsInserted = :assessments_staged,
                        FinalReportsMerged = :reports_staged,
                        FinalNodesMerged = :nodes_staged,
                        FinalAssessmentsMerged = :assessments_staged,
                        ErrorSummary = :error_summary,
                        FinishedAt = SYSUTCDATETIME(),
                        UpdatedAt = SYSUTCDATETIME()
                    WHERE IngestRunId = :ingest_run_id
                    """
                ),
                {
                    "ingest_run_id": str(ingest_run_id),
                    "status": status,
                    "continueat_end": continueat_end,
                    "raw_records_inserted": raw_records_inserted,
                    "reports_staged": reports_staged,
                    "nodes_staged": nodes_staged,
                    "assessments_staged": assessments_staged,
                    "error_summary": error_summary,
                },
            )
            session.commit()
        except Exception:
            session.rollback()
            logger.warning("Could not update Bureau de Wit ingest run completion row.", exc_info=True)
        finally:
            session.close()

    def _clear_audit_staging(self, ingest_run_id: UUID) -> None:
        try:
            session = get_db_session()
        except RuntimeError:
            return

        try:
            for table_name in (
                "facilities.BureauDeWitAuditQuestionAssessmentsStaging",
                "facilities.BureauDeWitAuditQuestionNodesStaging",
                "facilities.BureauDeWitAuditsStaging",
            ):
                session.execute(
                    text(f"DELETE FROM {table_name} WHERE IngestRunId = :ingest_run_id"),
                    {"ingest_run_id": str(ingest_run_id)},
                )
            session.commit()
        except Exception:
            session.rollback()
            logger.warning("Could not clear Bureau de Wit audit staging tables.", exc_info=True)
            raise
        finally:
            session.close()

    @staticmethod
    def _safe_text(value: Any, max_len: Optional[int] = None) -> Optional[str]:
        if value is None:
            return None
        text_value = str(value)
        if max_len and len(text_value) > max_len:
            return text_value[:max_len]
        return text_value

    @staticmethod
    def _parse_datetime(value: Any) -> Optional[datetime]:
        if value is None:
            return None
        raw = str(value).strip()
        if not raw:
            return None

        patterns = (
            "%Y-%m-%dT%H:%M:%SZ",
            "%Y-%m-%dT%H:%M:%S",
            "%d/%m/%Y %H:%M:%S",
            "%d-%m-%Y",
            "%Y-%m-%d",
        )
        for pattern in patterns:
            try:
                parsed = datetime.strptime(raw, pattern)
                if parsed.tzinfo is not None:
                    parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
                return parsed
            except ValueError:
                continue
        return None

    @classmethod
    def _parse_action_deadline(cls, value: Any) -> Optional[date]:
        parsed = cls._parse_datetime(value)
        if parsed is None:
            return None
        return parsed.date()

    @staticmethod
    def _hash_path(path_value: str) -> bytes:
        return hashlib.sha256(path_value.encode("utf-8")).digest()

    @staticmethod
    def _truncate_path(path_value: str) -> str:
        if len(path_value) <= 900:
            return path_value
        return path_value[:900]

    def _flatten_audit_questions(
        self,
        audit_id: int,
        changed_on_raw: str,
        questions: Any,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        nodes: List[Dict[str, Any]] = []
        assessments: List[Dict[str, Any]] = []

        def walk(question_items: Any, parent_full_path: Optional[str], depth: int) -> None:
            if not isinstance(question_items, list):
                return
            for idx, item in enumerate(question_items, start=1):
                if not isinstance(item, dict):
                    continue
                question_type = self._safe_text(item.get("questiontype"), 64) or "UNKNOWN"
                question_nr = self._safe_text(item.get("questionnr"), 64)
                question_text = self._safe_text(item.get("question")) or ""
                segment = f"{idx}|{question_type}|{question_nr or ''}|{question_text}"
                full_path = segment if not parent_full_path else f"{parent_full_path}>>{segment}"
                full_parent = parent_full_path
                child_items = item.get("questions")
                is_leaf = not isinstance(child_items, list) or len(child_items) == 0

                nodes.append(
                    {
                        "AuditId": audit_id,
                        "ChangedOnRaw": changed_on_raw,
                        "NodePathKey": self._truncate_path(full_path),
                        "NodePathHash": self._hash_path(full_path),
                        "ParentNodePathKey": self._truncate_path(full_parent) if full_parent else None,
                        "ParentNodePathHash": self._hash_path(full_parent) if full_parent else None,
                        "DepthLevel": depth,
                        "SortOrder": idx,
                        "QuestionType": question_type,
                        "QuestionNr": question_nr,
                        "QuestionText": question_text,
                        "IsLeaf": bool(is_leaf),
                    }
                )

                has_assessment_data = any(
                    key in item
                    for key in (
                        "score",
                        "factor",
                        "n_a",
                        "scorecolor",
                        "scoretext",
                        "note",
                        "action",
                        "actionresponsible",
                        "actiondeadline",
                        "actionstatus",
                        "actioncause",
                    )
                )
                if is_leaf or has_assessment_data or question_type.upper() == "VRAAG":
                    assessments.append(
                        {
                            "AuditId": audit_id,
                            "ChangedOnRaw": changed_on_raw,
                            "NodePathKey": self._truncate_path(full_path),
                            "NodePathHash": self._hash_path(full_path),
                            "Score": item.get("score"),
                            "Factor": item.get("factor"),
                            "IsNotApplicable": item.get("n_a"),
                            "ScoreColor": self._safe_text(item.get("scorecolor"), 32),
                            "ScoreText": self._safe_text(item.get("scoretext"), 255),
                            "Note": self._safe_text(item.get("note")),
                            "Action": self._safe_text(item.get("action")),
                            "ActionResponsible": self._safe_text(item.get("actionresponsible"), 255),
                            "ActionDeadline": self._parse_action_deadline(item.get("actiondeadline")),
                            "ActionStatus": self._safe_text(item.get("actionstatus"), 100),
                            "ActionCause": self._safe_text(item.get("actioncause")),
                        }
                    )

                if isinstance(child_items, list) and child_items:
                    walk(child_items, full_path, depth + 1)

        walk(questions, parent_full_path=None, depth=0)
        return nodes, assessments

    def _stage_audit_records(
        self,
        ingest_run_id: UUID,
        records: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        t_transform_start = time.perf_counter()
        report_rows: List[Dict[str, Any]] = []
        node_rows: List[Dict[str, Any]] = []
        assessment_rows: List[Dict[str, Any]] = []

        for record in records:
            if not isinstance(record, dict):
                continue
            audit_id_raw = record.get("auditid")
            if audit_id_raw is None:
                continue
            try:
                audit_id = int(audit_id_raw)
            except (TypeError, ValueError):
                continue

            changed_on_raw = self._safe_text(record.get("changedon"), 64) or ""
            source_record_id = str(audit_id)
            payload_hash = self._compute_payload_hash(record)
            nodes, assessments = self._flatten_audit_questions(
                audit_id=audit_id,
                changed_on_raw=changed_on_raw,
                questions=record.get("questions"),
            )

            report_rows.append(
                {
                    "IngestRunId": str(ingest_run_id),
                    "AuditId": audit_id,
                    "AuditParentId": record.get("auditparentid"),
                    "AuditTypeId": record.get("audittypeid"),
                    "LocationId": record.get("locationid"),
                    "LocationName": self._safe_text(record.get("location"), 255),
                    "LocationHasCertification": record.get("locationhascertification"),
                    "ExternalLocationId": record.get("externallocationid"),
                    "Definitive": record.get("definitive"),
                    "Deleted": record.get("deleted"),
                    "City": self._safe_text(record.get("city"), 200),
                    "AuditDateUtc": self._parse_datetime(record.get("auditdate")),
                    "AuditDateRaw": self._safe_text(record.get("auditdate"), 64),
                    "Description": self._safe_text(record.get("description"), 500),
                    "ContactPerson": self._safe_text(record.get("contactperson"), 255),
                    "Auditor": self._safe_text(record.get("auditor"), 255),
                    "Score": record.get("score"),
                    "MaxScore": record.get("maxscore"),
                    "MajorPenalty": record.get("majorpenalty"),
                    "ScorePerc": record.get("scoreperc"),
                    "LinkToReport": self._safe_text(record.get("linktoreport"), 1000),
                    "ChangedOnUtc": self._parse_datetime(record.get("changedon")),
                    "ChangedOnRaw": changed_on_raw,
                    "SourceRecordId": source_record_id,
                    "PayloadHash": payload_hash,
                }
            )

            for node in nodes:
                node["IngestRunId"] = str(ingest_run_id)
                node_rows.append(node)
            for assessment in assessments:
                assessment["IngestRunId"] = str(ingest_run_id)
                assessment_rows.append(assessment)

        transform_duration_seconds = time.perf_counter() - t_transform_start

        if not report_rows:
            return {
                "reports_staged": 0,
                "nodes_staged": 0,
                "assessments_staged": 0,
                "transform_duration_seconds": round(transform_duration_seconds, 3),
                "db_duration_seconds": 0.0,
            }

        try:
            session = get_db_session()
        except RuntimeError:
            logger.warning("Database not initialized; skipping staging writes.")
            return {
                "reports_staged": 0,
                "nodes_staged": 0,
                "assessments_staged": 0,
                "transform_duration_seconds": round(transform_duration_seconds, 3),
                "db_duration_seconds": 0.0,
            }

        try:
            t_db_start = time.perf_counter()
            session.execute(
                text(
                    """
                    INSERT INTO facilities.BureauDeWitAuditsStaging
                    (
                        IngestRunId, AuditId, AuditParentId, AuditTypeId, LocationId, LocationName,
                        LocationHasCertification, ExternalLocationId, Definitive, Deleted, City,
                        AuditDateUtc, AuditDateRaw, Description, ContactPerson, Auditor, Score, MaxScore,
                        MajorPenalty, ScorePerc, LinkToReport, ChangedOnUtc, ChangedOnRaw, SourceRecordId, PayloadHash
                    )
                    VALUES
                    (
                        :IngestRunId, :AuditId, :AuditParentId, :AuditTypeId, :LocationId, :LocationName,
                        :LocationHasCertification, :ExternalLocationId, :Definitive, :Deleted, :City,
                        :AuditDateUtc, :AuditDateRaw, :Description, :ContactPerson, :Auditor, :Score, :MaxScore,
                        :MajorPenalty, :ScorePerc, :LinkToReport, :ChangedOnUtc, :ChangedOnRaw, :SourceRecordId, :PayloadHash
                    )
                    """
                ),
                report_rows,
            )

            if node_rows:
                session.execute(
                    text(
                        """
                        INSERT INTO facilities.BureauDeWitAuditQuestionNodesStaging
                        (
                            IngestRunId, AuditId, ChangedOnRaw, NodePathKey, NodePathHash,
                            ParentNodePathKey, ParentNodePathHash, DepthLevel, SortOrder,
                            QuestionType, QuestionNr, QuestionText, IsLeaf
                        )
                        VALUES
                        (
                            :IngestRunId, :AuditId, :ChangedOnRaw, :NodePathKey, :NodePathHash,
                            :ParentNodePathKey, :ParentNodePathHash, :DepthLevel, :SortOrder,
                            :QuestionType, :QuestionNr, :QuestionText, :IsLeaf
                        )
                        """
                    ),
                    node_rows,
                )

            if assessment_rows:
                session.execute(
                    text(
                        """
                        INSERT INTO facilities.BureauDeWitAuditQuestionAssessmentsStaging
                        (
                            IngestRunId, AuditId, ChangedOnRaw, NodePathKey, NodePathHash,
                            Score, Factor, IsNotApplicable, ScoreColor, ScoreText, Note, [Action],
                            ActionResponsible, ActionDeadline, ActionStatus, ActionCause
                        )
                        VALUES
                        (
                            :IngestRunId, :AuditId, :ChangedOnRaw, :NodePathKey, :NodePathHash,
                            :Score, :Factor, :IsNotApplicable, :ScoreColor, :ScoreText, :Note, :Action,
                            :ActionResponsible, :ActionDeadline, :ActionStatus, :ActionCause
                        )
                        """
                    ),
                    assessment_rows,
                )

            session.commit()
            db_duration_seconds = time.perf_counter() - t_db_start
            return {
                "reports_staged": len(report_rows),
                "nodes_staged": len(node_rows),
                "assessments_staged": len(assessment_rows),
                "transform_duration_seconds": round(transform_duration_seconds, 3),
                "db_duration_seconds": round(db_duration_seconds, 3),
            }
        except Exception:
            session.rollback()
            logger.warning("Could not stage Bureau de Wit audit records for curated ELT.", exc_info=True)
            raise
        finally:
            session.close()

    def _merge_audit_staging(self, ingest_run_id: UUID) -> Dict[str, int]:
        try:
            session = get_db_session()
        except RuntimeError:
            raise RuntimeError("Database not initialized; cannot merge staged audits.")

        try:
            result = session.execute(
                text("EXEC facilities.usp_BureauDeWit_MergeAuditEtl @IngestRunId = :ingest_run_id"),
                {"ingest_run_id": str(ingest_run_id)},
            )
            row = result.mappings().first()
            session.commit()
            if not row:
                return {
                    "reports_inserted": 0,
                    "reports_updated": 0,
                    "nodes_inserted": 0,
                    "nodes_updated": 0,
                    "assessments_inserted": 0,
                    "assessments_updated": 0,
                }
            return {
                "reports_inserted": int(row.get("reports_inserted") or 0),
                "reports_updated": int(row.get("reports_updated") or 0),
                "nodes_inserted": int(row.get("nodes_inserted") or 0),
                "nodes_updated": int(row.get("nodes_updated") or 0),
                "assessments_inserted": int(row.get("assessments_inserted") or 0),
                "assessments_updated": int(row.get("assessments_updated") or 0),
            }
        except Exception:
            session.rollback()
            logger.warning("Could not merge Bureau de Wit staged audits.", exc_info=True)
            raise
        finally:
            session.close()

    def _persist_records(self, source_type: str, records: list[dict[str, Any]]) -> Dict[str, int]:
        table_name = (
            "facilities.BureauDeWitAuditsRaw"
            if source_type == "audits"
            else "facilities.BureauDeWitLabResultsRaw"
        )
        id_key = "auditid" if source_type == "audits" else "labresultid"
        written = 0
        inserted = 0
        updated = 0
        try:
            session = get_db_session()
        except RuntimeError:
            logger.warning("Database not initialized; skipping Bureau de Wit raw persistence.")
            return {"records_written": 0, "records_inserted": 0, "records_updated": 0}
        try:
            for record in records:
                if not isinstance(record, dict):
                    continue
                source_record_id = record.get(id_key)
                if source_record_id is None:
                    continue
                payload_json = json.dumps(record, ensure_ascii=False)
                payload_hash = self._compute_payload_hash(record)
                changed_on = record.get("changedon")
                merge_result = session.execute(
                    text(
                        f"""
                        MERGE {table_name} AS target
                        USING (
                            SELECT
                                :source_record_id AS SourceRecordId,
                                :changed_on AS ChangedOnRaw,
                                :payload_json AS PayloadJson,
                                :payload_hash AS PayloadHash
                        ) AS source
                        ON target.SourceRecordId = source.SourceRecordId
                        WHEN MATCHED AND ISNULL(target.PayloadHash, '') <> ISNULL(source.PayloadHash, '')
                            THEN UPDATE SET
                                ChangedOnRaw = source.ChangedOnRaw,
                                PayloadJson = source.PayloadJson,
                                PayloadHash = source.PayloadHash,
                                UpdatedAt = SYSUTCDATETIME()
                        WHEN NOT MATCHED
                            THEN INSERT (SourceRecordId, ChangedOnRaw, PayloadJson, PayloadHash, CreatedAt, UpdatedAt)
                                 VALUES (source.SourceRecordId, source.ChangedOnRaw, source.PayloadJson, source.PayloadHash, SYSUTCDATETIME(), SYSUTCDATETIME())
                        OUTPUT $action AS MergeAction;
                        """
                    ),
                    {
                        "source_record_id": str(source_record_id),
                        "changed_on": str(changed_on) if changed_on is not None else None,
                        "payload_json": payload_json,
                        "payload_hash": payload_hash,
                    },
                )
                action_row = merge_result.mappings().first()
                if action_row:
                    action = str(action_row.get("MergeAction", "")).upper()
                    if action == "INSERT":
                        inserted += 1
                        written += 1
                    elif action == "UPDATE":
                        updated += 1
                        written += 1
            session.commit()
        except Exception:
            session.rollback()
            logger.warning(
                "Could not persist Bureau de Wit %s raw records.",
                source_type,
                exc_info=True,
            )
            written = 0
            inserted = 0
            updated = 0
        finally:
            session.close()
        return {
            "records_written": written,
            "records_inserted": inserted,
            "records_updated": updated,
        }

    def _get_sync_cursor(self, source_type: str) -> Optional[str]:
        try:
            session = get_db_session()
        except RuntimeError:
            return None
        try:
            row = session.execute(
                text(
                    """
                    SELECT ContinueAt
                    FROM facilities.BureauDeWitSyncCursor
                    WHERE SourceType = :source_type
                    """
                ),
                {"source_type": source_type},
            ).first()
            if row is None:
                return None
            return row[0]
        except Exception:
            logger.warning("Could not read Bureau de Wit sync cursor (table may not exist yet).")
            return None
        finally:
            session.close()

    def _set_sync_cursor(self, source_type: str, continueat: str) -> None:
        try:
            session = get_db_session()
        except RuntimeError:
            logger.warning("Database not initialized; skipping cursor persistence.")
            return
        try:
            session.execute(
                text(
                    """
                    MERGE facilities.BureauDeWitSyncCursor AS target
                    USING (
                        SELECT
                            :source_type AS SourceType,
                            :continueat AS ContinueAt
                    ) AS source
                    ON target.SourceType = source.SourceType
                    WHEN MATCHED
                        THEN UPDATE SET ContinueAt = source.ContinueAt, UpdatedAt = SYSUTCDATETIME()
                    WHEN NOT MATCHED
                        THEN INSERT (SourceType, ContinueAt, CreatedAt, UpdatedAt)
                             VALUES (source.SourceType, source.ContinueAt, SYSUTCDATETIME(), SYSUTCDATETIME());
                    """
                ),
                {"source_type": source_type, "continueat": continueat},
            )
            session.commit()
        except Exception:
            session.rollback()
            logger.warning("Could not write Bureau de Wit sync cursor (table may not exist yet).")
        finally:
            session.close()

