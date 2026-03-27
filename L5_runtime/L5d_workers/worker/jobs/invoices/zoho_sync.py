"""
Invoice Router Zoho Sync Job.

DB-driven checkpointed pipeline:
  1. FETCH      — get open tickets from Zoho via L4b
  2. DEDUP      — filter to new/changed tickets (DB read)
  3. REGISTER   — persist ticket, thread, attachment rows (committed per ticket)
  4. UPLOAD     — DB query: status='discovered' → download + blob upload, checkpoint each
  5. EXTRACT    — DB query: status='uploaded'   → Azure DI (concurrent, SAS URL), checkpoint each
  6. CLASSIFY   — DB query: status='extracted'  → Foundry agent classification, checkpoint each
  7. RESOLVE    — DB query: status='classified' → entity routing, checkpoint each
  8. FORWARD    — DB query: route_status='ready_to_route' → Zoho sendReply forward, checkpoint each
  9. ROLL UP    — DB query: aggregate attachment statuses → update ticket status

Each processing stage (4-7) queries the database for its own candidates.
No in-memory state is threaded between stages. This makes the pipeline
fully self-healing: stranded attachments from a crashed or partial run
are automatically picked up on the next execution.

Design:
  - Short-lived DB transactions (one commit per logical checkpoint)
  - Blob Storage treated as an external side effect with explicit DB records
  - Attachment rows exist BEFORE blob upload with intended blob_path
  - Deterministic blob paths: invoices/{zoho_ticket_id}/{zoho_att_id}_{filename}
  - Stage 5 sends DI a SAS URL so it reads directly from blob (no worker memory)
  - Each attachment progresses independently through the lifecycle:
    discovered → uploaded → extracted → classified → resolved (or failed)
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
from typing import Any, Dict, Generator, List, Optional
from uuid import UUID, uuid4

import httpx
from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session

logger = logging.getLogger(__name__)


class ContentFilterError(Exception):
    """Raised when Azure content filtering blocks a classification request."""


class InvoiceRouterZohoSyncJob(BaseJob):
    """Invoice Router: Zoho Desk sync and processing pipeline."""

    _DOWNLOAD_POOL_SIZE = 8

    def __init__(self, l4b_data_access_url: str):
        super().__init__(l4b_data_access_url)
        self._blob_client = None
        self._di_available = False
        self._openai_available = False
        self._fetched_open_zoho_ids: set[str] = set()

    # ── Transaction helper ───────────────────────────────────────────────

    @contextmanager
    def _checkpoint(self) -> Generator[Session, None, None]:
        """Short-lived session for a single committed DB checkpoint."""
        db = get_db_session()
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    # ── Main pipeline ────────────────────────────────────────────────────

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        dry_run = payload_json.get("dry_run", False)
        reprocess = payload_json.get("reprocess", False)
        logger.info("Invoice Router starting (run=%s, dry_run=%s, reprocess=%s)", job_run_id, dry_run, reprocess)
        stats: Dict[str, Any] = defaultdict(int)

        try:
            # ── Stages 1-3: ingest new tickets ────────────────────────────
            self._emit_phase(job_run_id, "Fetch started")
            t0 = time.perf_counter()
            tickets = self._stage_fetch()
            stats["fetch_duration_s"] = round(time.perf_counter() - t0, 2)
            stats["tickets_fetched"] = len(tickets)
            self._emit_phase(job_run_id, "Fetch completed")

            self._fetched_open_zoho_ids = {
                t["zoho_ticket_id"] for t in tickets if t.get("zoho_ticket_id")
            }

            if tickets:
                t0 = time.perf_counter()
                with self._checkpoint() as db:
                    new_ticket_data = self._stage_dedup(db, tickets)
                stats["dedup_duration_s"] = round(time.perf_counter() - t0, 2)
                stats["tickets_new"] = len(new_ticket_data)

                if new_ticket_data:
                    t0 = time.perf_counter()
                    self._stage_register(new_ticket_data)
                    stats["register_duration_s"] = round(time.perf_counter() - t0, 2)
                    self._emit_phase(job_run_id, "Register completed")

            # ── Reprocess pre-stage (only when triggered explicitly) ────
            if reprocess:
                t0 = time.perf_counter()
                reprocess_stats = self._stage_reprocess_open_tickets()
                stats.update(reprocess_stats)
                stats["reprocess_duration_s"] = round(time.perf_counter() - t0, 2)

            # ── Stage 4: UPLOAD — all 'discovered' attachments from DB ────
            self._emit_phase(job_run_id, "Upload started")
            t0 = time.perf_counter()
            stats["attachments_uploaded"] = self._stage_upload()
            stats["upload_duration_s"] = round(time.perf_counter() - t0, 2)
            self._emit_phase(job_run_id, "Upload completed")

            # ── Stage 5: EXTRACT — all 'uploaded' attachments from DB ─────
            self._emit_phase(job_run_id, "Extract started")
            t0 = time.perf_counter()
            stats["attachments_extracted"] = self._stage_extract()
            stats["extract_duration_s"] = round(time.perf_counter() - t0, 2)
            self._emit_phase(job_run_id, "Extract completed")

            # ── Stage 6: CLASSIFY — all 'extracted' attachments from DB ───
            self._emit_phase(job_run_id, "Classify started")
            t0 = time.perf_counter()
            stats["attachments_classified"] = self._stage_classify()
            stats["classify_duration_s"] = round(time.perf_counter() - t0, 2)
            self._emit_phase(job_run_id, "Classify completed")

            # ── Stage 7: RESOLVE — all 'classified' attachments from DB ───
            self._emit_phase(job_run_id, "Resolve started")
            t0 = time.perf_counter()
            stats["attachments_resolved"] = self._stage_resolve(dry_run)
            stats["resolve_duration_s"] = round(time.perf_counter() - t0, 2)
            self._emit_phase(job_run_id, "Resolve completed")

            # ── Stage 8: FORWARD — ready_to_route decisions via Zoho ──────
            self._emit_phase(job_run_id, "Forward started")
            t0 = time.perf_counter()
            stats["attachments_forwarded"] = self._stage_forward(dry_run)
            stats["forward_duration_s"] = round(time.perf_counter() - t0, 2)
            self._emit_phase(job_run_id, "Forward completed")

            # ── Stage 9: ROLL UP — update ticket statuses from DB ─────────
            self._emit_phase(job_run_id, "Rollup started")
            stats["tickets_rolled_up"] = self._stage_rollup_ticket_status(dry_run)
            self._emit_phase(job_run_id, "Rollup completed")

            return self._ok(stats, "Pipeline complete")

        except Exception as e:
            logger.error("Invoice Router failed: %s", e, exc_info=True)
            return {
                "success": False,
                "error_code": "PIPELINE_ERROR",
                "error_message": str(e),
                "result_summary": dict(stats),
            }

    # ── DB query helpers ─────────────────────────────────────────────────

    def _load_attachments_by_status(self, status: str) -> List[Dict[str, Any]]:
        """Load all attachments with a given ProcessingStatus from the DB."""
        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        a.AttachmentId,
                        a.TicketId,
                        a.ZohoAttachmentId,
                        a.OriginalFileName,
                        a.ContentType,
                        a.BlobPath,
                        a.ProcessingStatus,
                        t.ZohoTicketId,
                        a.ZohoDownloadHref
                    FROM invoices.Attachments a
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    WHERE a.ProcessingStatus = :status
                """),
                {"status": status},
            ).fetchall()

        records = [
            {
                "attachment_id": str(r[0]),
                "ticket_id": str(r[1]),
                "zoho_attachment_id": r[2],
                "original_filename": r[3],
                "content_type": r[4],
                "blob_path": r[5],
                "status": r[6],
                "zoho_ticket_id": r[7],
                "att_href": r[8],
            }
            for r in rows
        ]
        logger.info("DB: %d attachments with status='%s'", len(records), status)
        return records

    def _load_retryable_upload_failures(self) -> List[Dict[str, Any]]:
        """Load attachments that failed upload but are eligible for retry."""
        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        a.AttachmentId,
                        a.TicketId,
                        a.ZohoAttachmentId,
                        a.OriginalFileName,
                        a.ContentType,
                        a.BlobPath,
                        a.ProcessingStatus,
                        t.ZohoTicketId,
                        a.ZohoDownloadHref
                    FROM invoices.Attachments a
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    WHERE a.ProcessingStatus = 'failed'
                      AND a.RetryEligible = 1
                      AND a.FailureReasonCode = 'upload_failed'
                """),
            ).fetchall()

        records = [
            {
                "attachment_id": str(r[0]),
                "ticket_id": str(r[1]),
                "zoho_attachment_id": r[2],
                "original_filename": r[3],
                "content_type": r[4],
                "blob_path": r[5],
                "status": r[6],
                "zoho_ticket_id": r[7],
                "att_href": r[8],
            }
            for r in rows
        ]
        return records

    def _load_retryable_extract_failures(self) -> List[Dict[str, Any]]:
        """Load attachments that failed extraction but are eligible for retry."""
        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        a.AttachmentId,
                        a.TicketId,
                        a.ZohoAttachmentId,
                        a.OriginalFileName,
                        a.ContentType,
                        a.BlobPath,
                        a.ProcessingStatus,
                        t.ZohoTicketId,
                        a.ZohoDownloadHref
                    FROM invoices.Attachments a
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    WHERE a.ProcessingStatus = 'failed'
                      AND a.RetryEligible = 1
                      AND a.FailureReasonCode IN ('di_extraction_failed', 'di_throttled')
                """),
            ).fetchall()

        records = [
            {
                "attachment_id": str(r[0]),
                "ticket_id": str(r[1]),
                "zoho_attachment_id": r[2],
                "original_filename": r[3],
                "content_type": r[4],
                "blob_path": r[5],
                "status": r[6],
                "zoho_ticket_id": r[7],
                "att_href": r[8],
            }
            for r in rows
        ]
        return records

    def _load_attachments_with_analysis(self, status: str) -> List[Dict[str, Any]]:
        """Load attachments + their active Analysis row (for classify/resolve stages).
        Includes ticket subject and latest thread message body for classification context
        (e.g. reminder emails where subject/body indicate reminder vs invoice).
        """
        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        a.AttachmentId,
                        a.TicketId,
                        a.ZohoAttachmentId,
                        a.OriginalFileName,
                        a.ContentType,
                        a.BlobPath,
                        a.ProcessingStatus,
                        t.ZohoTicketId,
                        an.AnalysisId,
                        an.DiExtractedText,
                        an.NormalizedOutputJson,
                        t.SenderEmail,
                        t.Subject,
                        (SELECT TOP 1 LEFT(tm.Content, 10000)
                         FROM invoices.ThreadMessages tm
                         WHERE tm.TicketId = t.TicketId
                         ORDER BY tm.CreatedAt DESC) AS LatestThreadContent
                    FROM invoices.Attachments a
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    LEFT JOIN invoices.Analyses an
                        ON an.AttachmentId = a.AttachmentId AND an.IsActive = 1
                    WHERE a.ProcessingStatus = :status
                """),
                {"status": status},
            ).fetchall()

        records = []
        for r in rows:
            rec = {
                "attachment_id": str(r[0]),
                "ticket_id": str(r[1]),
                "zoho_attachment_id": r[2],
                "original_filename": r[3],
                "content_type": r[4],
                "blob_path": r[5],
                "status": r[6],
                "zoho_ticket_id": r[7],
                "sender_email": r[11],
            }
            if r[8]:
                rec["analysis_id"] = str(r[8])
                rec["full_text"] = r[9] or ""
                if r[10]:
                    try:
                        rec["classification"] = json.loads(r[10])
                    except (json.JSONDecodeError, TypeError):
                        pass
            subject = (r[12] or "").strip() if len(r) > 12 else ""
            body_raw = (r[13] or "").strip() if len(r) > 13 else ""
            sender = (rec.get("sender_email") or "").strip()
            if subject or body_raw or sender:
                body_plain = re.sub(r"<[^>]+>", " ", body_raw)
                body_plain = re.sub(r"\s+", " ", body_plain).strip()[:8000]
                parts = []
                if subject:
                    parts.append(f"Email subject: {subject}")
                if body_plain:
                    parts.append(f"Email body: {body_plain}")
                if sender:
                    parts.append(f"Sender: {sender}")
                rec["thread_context"] = "\n".join(parts)
                logger.debug("thread_context for attachment %s: %s", rec["attachment_id"], rec["thread_context"][:200])
            else:
                rec["thread_context"] = None
            records.append(rec)

        logger.info("DB: %d attachments with status='%s' (with analysis)", len(records), status)
        return records

    # ── Stage 1: FETCH ──────────────────────────────────────────────────

    def _stage_fetch(self) -> List[Dict[str, Any]]:
        """Fetch all open tickets from Zoho via L4b (exhaustive pagination)."""
        logger.info("Stage 1: FETCH — getting open tickets from L4b")
        resp = self.fetch_from_l4b("/zoho-desk/tickets")
        tickets = resp.get("data", [])
        logger.info("Fetched %d open tickets", len(tickets))
        return tickets

    # ── Stage 2: DEDUP ──────────────────────────────────────────────────

    def _stage_dedup(
        self, db: Session, tickets: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Filter to tickets not yet fully ingested. Deduplicates within the batch."""
        logger.info("Stage 2: DEDUP")

        seen: Dict[str, Dict[str, Any]] = {}
        for t in tickets:
            zid = t.get("zoho_ticket_id")
            if zid and zid not in seen:
                seen[zid] = t
        unique_tickets = list(seen.values())
        if len(unique_tickets) < len(tickets):
            logger.info(
                "Removed %d in-batch duplicates",
                len(tickets) - len(unique_tickets),
            )

        zoho_ids = list(seen.keys())
        if not zoho_ids:
            return []

        # Tickets in 'discovered' state are treated as "not yet processed" —
        # they had their row committed but children registration may not have completed.
        existing_set: set = set()
        chunk_size = 500
        for i in range(0, len(zoho_ids), chunk_size):
            chunk = zoho_ids[i : i + chunk_size]
            placeholders = ", ".join(f":z{j}" for j in range(len(chunk)))
            params = {f"z{j}": zid for j, zid in enumerate(chunk)}
            rows = db.execute(
                text(
                    f"SELECT ZohoTicketId FROM invoices.Tickets "
                    f"WHERE ZohoTicketId IN ({placeholders}) "
                    f"AND ProcessingStatus != 'discovered'"
                ),
                params,
            ).fetchall()
            existing_set.update(str(r[0]) for r in rows)

        new_tickets = [
            t for t in unique_tickets if t["zoho_ticket_id"] not in existing_set
        ]
        logger.info(
            "Dedup: %d new tickets (of %d unique, %d already ingested)",
            len(new_tickets),
            len(unique_tickets),
            len(existing_set),
        )
        return new_tickets

    # ── Stage 3: REGISTER ────────────────────────────────────────────────

    def _stage_register(self, tickets: List[Dict[str, Any]]) -> None:
        """Register tickets, threads, and attachment rows. Committed per ticket.

        All state is persisted to DB — no return value needed.
        """
        logger.info("Stage 3: REGISTER — %d tickets", len(tickets))
        registered = 0

        for ticket_data in tickets:
            zoho_ticket_id = ticket_data["zoho_ticket_id"]
            try:
                ticket_id = self._checkpoint_upsert_ticket(ticket_data)

                try:
                    threads_resp = self.fetch_from_l4b(
                        f"/zoho-desk/tickets/{zoho_ticket_id}/threads"
                    )
                    threads = threads_resp.get("data", [])
                except Exception as e:
                    logger.warning(
                        "Failed to fetch threads for %s: %s", zoho_ticket_id, e
                    )
                    threads = []

                self._checkpoint_register_children(
                    ticket_id, zoho_ticket_id, threads
                )
                registered += 1

            except Exception as e:
                logger.error(
                    "Failed to register ticket %s: %s", zoho_ticket_id, e,
                    exc_info=True,
                )
                continue

        logger.info("Registered %d / %d tickets", registered, len(tickets))

    def _checkpoint_upsert_ticket(self, ticket_data: Dict[str, Any]) -> UUID:
        """Upsert a single ticket row in its own committed transaction."""
        ticket_id = uuid4()
        zoho_ticket_id = ticket_data["zoho_ticket_id"]

        with self._checkpoint() as db:
            result = db.execute(
                text("""
                    MERGE INTO invoices.Tickets AS target
                    USING (SELECT :ztid AS ZohoTicketId) AS source
                    ON target.ZohoTicketId = source.ZohoTicketId
                    WHEN NOT MATCHED THEN
                        INSERT (TicketId, ZohoTicketId, Subject, SenderEmail, ZohoStatus,
                                ZohoCreatedTime, ZohoDepartmentId, ProcessingStatus)
                        VALUES (:tid, :ztid, :subj, :email, :zstatus,
                                :zcreated, :zdept, 'discovered')
                    WHEN MATCHED THEN
                        UPDATE SET Subject = :subj, SenderEmail = :email,
                                   ZohoStatus = :zstatus,
                                   UpdatedAt = SYSUTCDATETIME()
                    OUTPUT inserted.TicketId;
                """),
                {
                    "tid": str(ticket_id),
                    "ztid": zoho_ticket_id,
                    "subj": ticket_data.get("subject"),
                    "email": ticket_data.get("sender_email"),
                    "zstatus": ticket_data.get("zoho_status"),
                    "zcreated": ticket_data.get("zoho_created_time"),
                    "zdept": ticket_data.get("zoho_department_id"),
                },
            )
            row = result.fetchone()
            if row:
                ticket_id = UUID(str(row[0]))

        logger.debug("Upserted ticket %s (Zoho: %s)", ticket_id, zoho_ticket_id)
        return ticket_id

    def _checkpoint_register_children(
        self,
        ticket_id: UUID,
        zoho_ticket_id: str,
        threads: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Register threads + attachment rows for a ticket. One committed transaction."""
        attachment_records: List[Dict[str, Any]] = []

        with self._checkpoint() as db:
            # Skip if children already registered (crash recovery — previous run
            # committed this ticket's children but crashed before later stages)
            existing_threads = db.execute(
                text(
                    "SELECT COUNT(*) FROM invoices.ThreadMessages WHERE TicketId = :tid"
                ),
                {"tid": str(ticket_id)},
            ).scalar()
            if existing_threads and existing_threads > 0:
                logger.debug(
                    "Ticket %s already has %d threads — skipping registration",
                    zoho_ticket_id,
                    existing_threads,
                )
                return []

            flattened_text_parts: List[str] = []
            latest_inbound_text: Optional[str] = None
            latest_inbound_at: Optional[str] = None
            latest_inbound_from: Optional[str] = None

            for thread in threads:
                msg_id = uuid4()
                content = thread.get("content") or ""
                raw_dir = (thread.get("direction") or "inbound").lower().strip()
                direction = {
                    "in": "inbound",
                    "out": "outbound",
                    "forward": "outbound",
                }.get(raw_dir, raw_dir)

                has_attachments = 1 if thread.get("attachments") else 0
                db.execute(
                    text("""
                        INSERT INTO invoices.ThreadMessages
                            (MessageId, TicketId, ZohoThreadId, Direction, Subject,
                             FromEmail, ToAddresses, CcAddresses, Content,
                             SentAt, ZohoCreatedTime, MessageIndex, HasAttachments)
                        VALUES (:mid, :tid, :ztid, :dir, :subj,
                                :femail, :to_addr, :cc_addr, :content,
                                :sent_at, :zcreated, :idx, :has_att)
                    """),
                    {
                        "mid": str(msg_id),
                        "tid": str(ticket_id),
                        "ztid": thread.get("zoho_thread_id"),
                        "dir": direction,
                        "subj": thread.get("subject"),
                        "femail": thread.get("from_email"),
                        "to_addr": thread.get("to_addresses"),
                        "cc_addr": thread.get("cc_addresses"),
                        "content": content[:4000] if content else None,
                        "sent_at": thread.get("sent_at"),
                        "zcreated": thread.get("zoho_created_time"),
                        "idx": thread.get("message_index", 0),
                        "has_att": has_attachments,
                    },
                )

                if content:
                    flattened_text_parts.append(content)
                if direction == "inbound" and content:
                    latest_inbound_text = content
                    latest_inbound_at = thread.get("zoho_created_time")
                    latest_inbound_from = thread.get("from_email")

                # Detect inline email images (logos, icons, tracking pixels)
                thread_attachments = thread.get("attachments", [])
                inline_ids = self._detect_inline_ids(content, thread_attachments)

                for att_meta in thread_attachments:
                    att_id = uuid4()
                    zoho_att_id = att_meta.get("zoho_attachment_id", "")
                    file_name = att_meta.get("original_file_name", "unknown")
                    safe_name = self._safe_blob_filename(file_name)
                    blob_path = (
                        f"invoices/{zoho_ticket_id}/{zoho_att_id}_{safe_name}"
                    )

                    is_inline = zoho_att_id in inline_ids
                    status = "skipped" if is_inline else "discovered"

                    db.execute(
                        text("""
                            INSERT INTO invoices.Attachments
                                (AttachmentId, TicketId, ThreadMessageId,
                                 ZohoAttachmentId, OriginalFileName, ContentType,
                                 FileSizeBytes, BlobPath, ZohoDownloadHref,
                                 IsInline, ProcessingStatus, LastProcessedAtUtc)
                            VALUES (:aid, :tid, :tmid, :zaid, :fname, :ctype,
                                    :fsize, :bpath, :href, :is_inline, :status,
                                    SYSUTCDATETIME())
                        """),
                        {
                            "aid": str(att_id),
                            "tid": str(ticket_id),
                            "tmid": str(msg_id),
                            "zaid": zoho_att_id,
                            "fname": file_name,
                            "ctype": att_meta.get("content_type"),
                            "fsize": att_meta.get("file_size_bytes"),
                            "bpath": blob_path,
                            "href": att_meta.get("href"),
                            "is_inline": 1 if is_inline else 0,
                            "status": status,
                        },
                    )

                    attachment_records.append({
                        "attachment_id": str(att_id),
                        "ticket_id": str(ticket_id),
                        "zoho_ticket_id": zoho_ticket_id,
                        "zoho_attachment_id": zoho_att_id,
                        "msg_id": str(msg_id),
                        "file_name": file_name,
                        "content_type": att_meta.get("content_type"),
                        "blob_path": blob_path,
                        "att_href": att_meta.get("href"),
                        "att_bytes": None,
                        "status": status,
                    })

                if inline_ids:
                    logger.info(
                        "Detected %d inline attachments (of %d total) for ticket %s",
                        len(inline_ids), len(thread_attachments), zoho_ticket_id,
                    )

            # Update ticket from 'discovered' → 'ingested' with thread aggregates
            total_attachments = sum(
                len(t.get("attachments", [])) for t in threads
            )
            db.execute(
                text("""
                    UPDATE invoices.Tickets
                    SET ThreadCount = :tc, AttachmentCount = :ac,
                        FlattenedThreadText = :ftt, LatestInboundText = :lit,
                        LatestInboundAt = :lia, LatestInboundFrom = :lif,
                        ProcessingStatus = 'ingested'
                    WHERE TicketId = :tid
                """),
                {
                    "tc": len(threads),
                    "ac": total_attachments,
                    "ftt": (
                        "\n---\n".join(flattened_text_parts)[:8000]
                        if flattened_text_parts
                        else None
                    ),
                    "lit": (
                        latest_inbound_text[:4000]
                        if latest_inbound_text
                        else None
                    ),
                    "lia": latest_inbound_at,
                    "lif": latest_inbound_from,
                    "tid": str(ticket_id),
                },
            )

        return attachment_records

    # ── Stage 4: UPLOAD ──────────────────────────────────────────────────

    def _refresh_missing_hrefs(self, attachments: List[Dict[str, Any]]) -> None:
        """For attachments missing att_href, fetch thread metadata from Zoho to recover it.

        Groups by ticket to minimize API calls.  Updates both the in-memory
        records and the DB so subsequent retries won't need to re-fetch.
        """
        missing = [a for a in attachments if not a.get("att_href")]
        if not missing:
            return

        tickets_to_fetch: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for a in missing:
            tickets_to_fetch[a["zoho_ticket_id"]].append(a)

        logger.info(
            "Refreshing download hrefs for %d attachments across %d tickets",
            len(missing), len(tickets_to_fetch),
        )

        for zoho_ticket_id, atts in tickets_to_fetch.items():
            try:
                threads_resp = self.fetch_from_l4b(
                    f"/zoho-desk/tickets/{zoho_ticket_id}/threads"
                )
                threads = threads_resp.get("data", [])

                href_map: Dict[str, str] = {}
                for thread in threads:
                    for att_meta in thread.get("attachments", []):
                        zaid = str(att_meta.get("zoho_attachment_id", ""))
                        href = att_meta.get("href")
                        if zaid and href:
                            href_map[zaid] = href

                for att in atts:
                    zaid = att.get("zoho_attachment_id", "")
                    href = href_map.get(zaid)
                    if href:
                        att["att_href"] = href
                        with self._checkpoint() as db:
                            db.execute(
                                text("""
                                    UPDATE invoices.Attachments
                                    SET ZohoDownloadHref = :href
                                    WHERE AttachmentId = :aid
                                """),
                                {"href": href, "aid": att["attachment_id"]},
                            )
            except Exception as e:
                logger.warning(
                    "Failed to refresh hrefs for ticket %s: %s",
                    zoho_ticket_id, e,
                )

        refreshed = sum(1 for a in missing if a.get("att_href"))
        logger.info("Refreshed %d / %d missing hrefs", refreshed, len(missing))

    def _stage_upload(self) -> int:
        """Download from Zoho, upload to blob, checkpoint each attachment.

        Queries DB for all attachments with status='discovered', plus any
        retry-eligible failed uploads from previous runs.
        """
        pending = self._load_attachments_by_status("discovered")
        retryable = self._load_retryable_upload_failures()
        if retryable:
            logger.info("Stage 4: UPLOAD — %d retryable failed attachments added to batch", len(retryable))
            pending.extend(retryable)
        if not pending:
            logger.info("Stage 4: UPLOAD — no pending attachments")
            return 0

        logger.info("Stage 4: UPLOAD — %d attachments", len(pending))

        self._refresh_missing_hrefs(pending)

        io_results = self._download_and_upload_batch(pending)

        uploaded = 0
        for record in pending:
            att_id = record["attachment_id"]
            io = io_results.get(att_id, {})

            if io.get("not_found"):
                logger.warning(
                    "Attachment %s no longer exists in Zoho — marking permanently failed", att_id
                )
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Attachments
                            SET ProcessingStatus = 'failed',
                                FailureReasonCode = 'attachment_not_found',
                                RetryEligible = 0,
                                LastProcessedAtUtc = SYSUTCDATETIME()
                            WHERE AttachmentId = :aid
                        """),
                        {"aid": att_id},
                    )
                continue

            if not io.get("blob_path"):
                logger.warning(
                    "Upload failed for attachment %s — marking failed", att_id
                )
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Attachments
                            SET ProcessingStatus = 'failed',
                                FailureReasonCode = 'upload_failed',
                                LastProcessedAtUtc = SYSUTCDATETIME()
                            WHERE AttachmentId = :aid
                        """),
                        {"aid": att_id},
                    )
                continue

            with self._checkpoint() as db:
                db.execute(
                    text("""
                        UPDATE invoices.Attachments
                        SET ProcessingStatus = 'uploaded',
                            ContentHash = :chash,
                            FailureReasonCode = NULL,
                            RetryEligible = 0,
                            LastProcessedAtUtc = SYSUTCDATETIME()
                        WHERE AttachmentId = :aid
                    """),
                    {"aid": att_id, "chash": io.get("content_hash")},
                )
            uploaded += 1

        logger.info("Uploaded %d / %d attachments", uploaded, len(pending))
        return uploaded

    # ── Stage 5: EXTRACT ─────────────────────────────────────────────────

    _DI_POOL_SIZE = 8

    def _stage_extract(self) -> int:
        """Run Document Intelligence on uploaded PDF attachments concurrently.

        Queries DB for all attachments with status='uploaded', plus any
        retry-eligible extraction failures from previous runs.
        Uses SAS URLs so DI reads directly from blob storage.
        """
        all_uploaded = self._load_attachments_by_status("uploaded")
        retryable = self._load_retryable_extract_failures()
        if retryable:
            logger.info("Stage 5: EXTRACT — %d retryable failed extractions added to batch", len(retryable))
            all_uploaded.extend(retryable)
        candidates = [
            r for r in all_uploaded
            if r.get("blob_path")
            and self._is_extractable(r)
        ]
        logger.info("Stage 5: EXTRACT — %d extractable attachments (of %d total)", len(candidates), len(all_uploaded))
        if not candidates:
            return 0

        if not self._get_di_client():
            logger.warning("Document Intelligence not configured; skipping extraction")
            return 0

        extracted = 0
        with ThreadPoolExecutor(max_workers=self._DI_POOL_SIZE) as pool:
            futures = {
                pool.submit(self._extract_single, att): att
                for att in candidates
            }
            for future in as_completed(futures):
                att = futures[future]
                try:
                    if future.result():
                        extracted += 1
                except Exception as e:
                    logger.error(
                        "DI worker exception for %s: %s",
                        att.get("attachment_id"), e,
                    )

        logger.info("Extracted %d / %d attachments", extracted, len(candidates))
        return extracted

    def _extract_single(self, att: Dict[str, Any]) -> bool:
        """Extract one attachment via DI and checkpoint the result. Thread-safe."""
        att_id = att["attachment_id"]
        blob_path = att.get("blob_path", "")

        try:
            blob_url = self._generate_blob_sas_url(blob_path) if blob_path else None

            di_result = self._call_document_intelligence(blob_url=blob_url)
            if not di_result:
                return False

            analysis_id = str(uuid4())
            di_text = di_result.get("full_text", "")

            raw_output = {
                "page_count": di_result.get("page_count", 0),
                "pages": di_result.get("pages", []),
                "tables": di_result.get("tables", []),
            }

            with self._checkpoint() as db:
                db.execute(
                    text("""
                        INSERT INTO invoices.Analyses
                            (AnalysisId, AttachmentId, ModelName, ModelVersion,
                             DiExtractedText, RawOutputJson, IsActive, AnalyzedAt)
                        VALUES (:aid, :attid, 'prebuilt-layout', 'v1',
                                :di_text, :raw, 1, SYSUTCDATETIME())
                    """),
                    {
                        "aid": analysis_id,
                        "attid": att_id,
                        "di_text": di_text or None,
                        "raw": json.dumps(raw_output),
                    },
                )
                db.execute(
                    text("""
                        UPDATE invoices.Attachments
                        SET ProcessingStatus = 'extracted',
                            FailureReasonCode = NULL,
                            RetryEligible = 0,
                            LastProcessedAtUtc = SYSUTCDATETIME()
                        WHERE AttachmentId = :aid
                    """),
                    {"aid": att_id},
                )

            logger.debug("Extracted %s → %d chars", att_id, len(di_text))
            return True

        except Exception as e:
            logger.error("DI failed for %s: %s", att_id, e)
            reason = (
                "di_throttled"
                if "throttl" in str(e).lower()
                else "di_extraction_failed"
            )
            try:
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Attachments
                            SET ProcessingStatus = 'failed',
                                FailureReasonCode = :reason,
                                RetryEligible = 1,
                                LastProcessedAtUtc = SYSUTCDATETIME()
                            WHERE AttachmentId = :aid
                        """),
                        {"aid": att_id, "reason": reason},
                    )
            except Exception as db_err:
                logger.error("Failed to mark attachment %s as failed: %s", att_id, db_err)
            return False

    # ── Stage 6: CLASSIFY ────────────────────────────────────────────────

    def _stage_classify(self) -> int:
        """Classify each extracted attachment via Foundry agent. Checkpoint each.

        Queries DB for all attachments with status='extracted' + their analysis row.
        """
        all_extracted = self._load_attachments_with_analysis("extracted")
        candidates = [
            r for r in all_extracted
            if r.get("full_text") and r.get("analysis_id")
        ]
        logger.info("Stage 6: CLASSIFY — %d attachments", len(candidates))

        # Load entity knowledge once (short-lived read)
        with self._checkpoint() as db:
            entity_rows = db.execute(
                text(
                    "SELECT EntityName, Patterns, VatNumber, CocNumber, Address "
                    "FROM invoices.EntityRoutingConfig WHERE IsActive = 1"
                )
            ).fetchall()

        known_entities: List[str] = []
        for row in entity_rows:
            lines = [f"  - {row[0]}"]
            vat = (row[2] or "").strip()
            if vat:
                vat_clean = re.sub(r'[\s.\-]', '', vat).upper()
                lines.append(f"    VAT: {vat_clean}")
            coc = (row[3] or "").strip()
            if coc:
                coc_clean = re.sub(r'\D', '', coc)
                lines.append(f"    CoC: {coc_clean}")
            addr = (row[4] or "").strip()
            if addr:
                addr_clean = re.sub(r'\s+', ' ', addr)
                lines.append(f"    Address: {addr_clean}")
            if row[1]:
                try:
                    aliases = json.loads(row[1])
                    if isinstance(aliases, list) and aliases:
                        lines.append(f"    Aliases: {', '.join(aliases)}")
                except (json.JSONDecodeError, TypeError):
                    pass
            known_entities.append("\n".join(lines))


        classified = 0
        total = len(candidates)
        throttle_s = 3.0
        for idx, att in enumerate(candidates):
            if idx == 0:
                logger.info("Sending first classification request to Foundry agent")
            try:
                full_text = att["full_text"]
                thread_ctx = att.get("thread_context")
                max_doc = 32000
                if thread_ctx and len(full_text) + len(thread_ctx) > max_doc:
                    thread_ctx = thread_ctx[: max_doc - len(full_text)]
                if thread_ctx:
                    thread_ctx = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", thread_ctx[:2000])
                classifier_input = f"Document text:\n{full_text[:32000]}"
                if thread_ctx:
                    classifier_input += (
                        f"\n\nEmail thread context:\n{thread_ctx}"
                    )

                if idx > 0:
                    time.sleep(throttle_s)

                classification, was_throttled = self._call_classification_llm(
                    full_text, thread_ctx, known_entities
                )
                if was_throttled:
                    throttle_s = min(throttle_s * 2, 15.0)
                else:
                    throttle_s = max(throttle_s * 0.9, 1.0)

                if not classification:
                    continue

                classification["document_type"] = self._normalize_doc_type(
                    classification.get("document_type", "")
                )

                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Analyses
                            SET ClassifierInputText = :cinput,
                                NormalizedOutputJson = :norm,
                                DocumentType = :dtype,
                                Confidence = :conf,
                                SupplierName = :supplier,
                                InvoiceNumber = :invnum,
                                LikelyEntity = :entity
                            WHERE AnalysisId = :aid
                        """),
                        {
                            "cinput": classifier_input[:32000],
                            "norm": json.dumps(classification),
                            "dtype": classification.get("document_type"),
                            "conf": classification.get("confidence"),
                            "supplier": classification.get("supplier_name"),
                            "invnum": classification.get("invoice_number"),
                            "entity": classification.get("likely_entity"),
                            "aid": att["analysis_id"],
                        },
                    )
                    db.execute(
                        text("""
                            UPDATE invoices.Attachments
                            SET ProcessingStatus = 'classified',
                                LastProcessedAtUtc = SYSUTCDATETIME()
                            WHERE AttachmentId = :aid
                        """),
                        {"aid": att["attachment_id"]},
                    )

                doc_type = classification.get("document_type")
                if doc_type in ("reminder", "statement"):
                    try:
                        self._upsert_reminder(att, classification)
                    except Exception:
                        logger.exception(
                            "Failed to upsert reminder for attachment %s",
                            att["attachment_id"],
                        )

                classified += 1
                if classified % 50 == 0:
                    logger.info("Classification progress: %d / %d", classified, total)

            except ContentFilterError as e:
                logger.warning(
                    "Content filter blocked %s (file: %s, ticket: %s): %s",
                    att["attachment_id"],
                    att.get("original_filename"),
                    att.get("zoho_ticket_id"),
                    e,
                )
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Attachments
                            SET ProcessingStatus = 'failed',
                                FailureReasonCode = 'content_filter',
                                RetryEligible = 0,
                                LastProcessedAtUtc = SYSUTCDATETIME()
                            WHERE AttachmentId = :aid
                        """),
                        {"aid": att["attachment_id"]},
                    )

            except Exception as e:
                logger.error(
                    "Classification failed for %s: %s",
                    att["attachment_id"],
                    e,
                )

        logger.info("Classified %d / %d attachments", classified, total)
        return classified

    # ── Stage 7: RESOLVE ─────────────────────────────────────────────────

    def _stage_resolve(self, dry_run: bool) -> int:
        """Apply entity routing to classified attachments. Checkpoint each.

        Queries DB for all attachments with status='classified' + their analysis row.
        """
        all_classified = self._load_attachments_with_analysis("classified")
        candidates = [
            r for r in all_classified
            if r.get("classification") and r.get("analysis_id")
        ]
        logger.info(
            "Stage 7: RESOLVE — %d attachments (dry_run=%s)",
            len(candidates),
            dry_run,
        )

        import os

        confidence_threshold = float(
            os.getenv("INVOICE_ROUTER_CONFIDENCE_THRESHOLD", "0.6")
        )

        # Load routing config once (short-lived read)
        with self._checkpoint() as db:
            config_rows = db.execute(
                text(
                    "SELECT EntityName, DestinationEmail "
                    "FROM invoices.EntityRoutingConfig WHERE IsActive = 1"
                )
            ).fetchall()
            pattern_rows = db.execute(
                text(
                    "SELECT SupplierPattern, MatchType, OverrideEntityName "
                    "FROM invoices.SupplierPatternConfig WHERE IsActive = 1"
                )
            ).fetchall()

        entity_map = {r[0].lower(): r[1] for r in config_rows}
        supplier_patterns = [
            {"pattern": r[0], "match_type": r[1], "override_entity": r[2]}
            for r in pattern_rows
        ]

        resolved = 0
        for att in candidates:
            classification = att["classification"]
            doc_type = (classification.get("document_type") or "").lower()
            confidence = classification.get("confidence", 0.0)
            supplier = classification.get("supplier_name") or ""
            likely_entity = classification.get("likely_entity") or ""

            reason_code = "no_entity_match"
            reason_detail = None
            route_status = "manual_review"
            destination_email = None
            matched_entity = None

            sender = (att.get("sender_email") or "").strip().lower()
            if sender == "scanner@24indoor.com":
                reason_code = "scanner_origin"
                route_status = "skipped"
                reason_detail = "Ticket originated from scanner@24indoor.com — skipped"
            elif doc_type not in ("invoice", "credit_note"):
                reason_code = "not_invoice"
                route_status = "skipped"
                reason_detail = f"Document classified as '{doc_type}'"
            elif confidence < confidence_threshold:
                reason_code = "low_confidence"
                route_status = "manual_review"
                reason_detail = (
                    f"Confidence {confidence:.2f} below "
                    f"threshold {confidence_threshold:.2f}"
                )
            else:
                override_entity = self._match_supplier_pattern(
                    supplier, supplier_patterns
                )
                if override_entity:
                    matched_entity = override_entity
                    reason_code = "supplier_override"
                elif likely_entity and likely_entity.lower() in entity_map:
                    matched_entity = likely_entity
                    reason_code = "auto_matched"
                else:
                    reason_code = "no_entity_match"
                    reason_detail = (
                        f"Entity '{likely_entity}' not in routing config"
                    )

                if matched_entity:
                    destination_email = entity_map.get(matched_entity.lower())
                    if destination_email:
                        route_status = (
                            "ready_to_route" if not dry_run else "pending"
                        )
                    else:
                        route_status = "manual_review"
                        reason_detail = (
                            f"Entity '{matched_entity}' has no destination email"
                        )

            decision_id = str(uuid4())
            with self._checkpoint() as db:
                db.execute(
                    text("""
                        INSERT INTO invoices.RoutingDecisions
                            (DecisionId, AnalysisId, AttachmentId, Classification,
                             DecisionVersion, RouteStatus, DestinationEmail,
                             MatchedEntityName, ReasonCode, ReasonDetail, IsFinal)
                        VALUES (:did, :aid, :attid, :classification,
                                1, :status, :email, :entity, :reason,
                                :detail, :final)
                    """),
                    {
                        "did": decision_id,
                        "aid": att["analysis_id"],
                        "attid": att["attachment_id"],
                        "classification": doc_type,
                        "status": route_status,
                        "email": destination_email,
                        "entity": matched_entity,
                        "reason": reason_code,
                        "detail": reason_detail,
                        "final": (
                            1
                            if route_status in ("skipped", "ready_to_route")
                            else 0
                        ),
                    },
                )
                db.execute(
                    text("""
                        UPDATE invoices.Attachments
                        SET ProcessingStatus = 'resolved',
                            LastProcessedAtUtc = SYSUTCDATETIME()
                        WHERE AttachmentId = :aid
                    """),
                    {"aid": att["attachment_id"]},
                )

            resolved += 1

        logger.info("Resolved %d attachments", resolved)
        return resolved

    # ── Stage 8: FORWARD ─────────────────────────────────────────────────

    def _stage_forward(self, dry_run: bool) -> int:
        """Forward each routable attachment as a separate Zoho Desk email.

        Gated by the DB-stored forward_enabled setting (checked first) and
        the env-var fallback. Each forward is checkpointed individually so
        a crashed run resumes exactly where it left off.

        Pre-flight: checks each ticket's current Zoho status before
        forwarding. Tickets that are no longer Open are skipped and their
        routing decisions marked accordingly.
        """
        if dry_run:
            logger.info("Stage 8: FORWARD — skipped (dry_run)")
            return 0

        if not self._is_forward_enabled():
            logger.info("Stage 8: FORWARD — skipped (forwarding disabled)")
            return 0

        import os
        from_email = os.getenv("INVOICE_ROUTER_FROM_EMAIL", "").strip()
        if not from_email:
            logger.error(
                "Stage 8: FORWARD — INVOICE_ROUTER_FROM_EMAIL not configured. "
                "Set this to a support email address configured in Zoho Desk."
            )
            return 0

        promoted = self._promote_pending_decisions()
        if promoted:
            logger.info("Stage 8: FORWARD — promoted %d pending decisions to ready_to_route", promoted)

        candidates = self._load_ready_to_forward()
        if not candidates:
            logger.info("Stage 8: FORWARD — no attachments to forward")
            return 0

        logger.info("Stage 8: FORWARD — %d attachments", len(candidates))

        open_tickets = self._preflight_check_tickets(candidates)

        forwarded = 0
        skipped_closed = 0
        throttle_s = 2.0

        for idx, rec in enumerate(candidates):
            decision_id = rec["decision_id"]
            dest_email = rec["destination_email"]
            zoho_ticket_id = rec["zoho_ticket_id"]

            if zoho_ticket_id not in open_tickets:
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.RoutingDecisions
                            SET RouteStatus = 'skipped',
                                ReasonCode = 'ticket_closed_externally',
                                ReasonDetail = :detail,
                                IsFinal = 1
                            WHERE DecisionId = :did
                        """),
                        {
                            "did": decision_id,
                            "detail": (
                                "Ticket no longer open in Zoho Desk "
                                "(closed or deleted externally)"
                            ),
                        },
                    )
                skipped_closed += 1
                logger.info(
                    "Skipped decision %s — ticket %s no longer open in Zoho",
                    decision_id, zoho_ticket_id,
                )
                continue

            try:
                html = self._build_forward_html(rec)

                attachment_ids = (
                    [rec["zoho_attachment_id"]]
                    if rec.get("zoho_attachment_id")
                    else None
                )

                if idx > 0:
                    time.sleep(throttle_s)

                self.post_to_l4b(
                    f"/zoho-desk/tickets/{zoho_ticket_id}/forward",
                    json_body={
                        "to": dest_email,
                        "content_html": html,
                        "from_email": from_email,
                        "attachment_ids": attachment_ids,
                    },
                )

                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.RoutingDecisions
                            SET RouteStatus = 'routed',
                                ForwardedAt = SYSUTCDATETIME(),
                                ForwardedTo = :email
                            WHERE DecisionId = :did
                        """),
                        {"did": decision_id, "email": dest_email},
                    )

                forwarded += 1
                logger.info(
                    "Forwarded attachment %s -> %s (decision %s) [%d/%d]",
                    rec["attachment_id"], dest_email, decision_id,
                    forwarded, len(candidates),
                )

            except Exception as e:
                logger.error(
                    "Forward failed for decision %s (ticket %s -> %s): %s",
                    decision_id, zoho_ticket_id, dest_email, e,
                    exc_info=True,
                )

        logger.info(
            "Forwarded %d / %d attachments (%d skipped — ticket closed externally)",
            forwarded, len(candidates), skipped_closed,
        )
        return forwarded

    def _preflight_check_tickets(
        self, candidates: List[Dict[str, Any]]
    ) -> set:
        """Return the set of zoho_ticket_ids that are still Open in Zoho.

        Fetches each unique ticket once via L4b. Tickets that cannot be
        fetched (404 / error) are treated as not-open.
        """
        unique_ids = {rec["zoho_ticket_id"] for rec in candidates}
        open_ids: set = set()

        for zoho_id in unique_ids:
            try:
                ticket = self.fetch_from_l4b(f"/zoho-desk/tickets/{zoho_id}")
                status = (ticket.get("zoho_status") or "").strip()
                if status.lower() == "open":
                    open_ids.add(zoho_id)
                else:
                    logger.info(
                        "Pre-flight: ticket %s has status '%s' — will skip",
                        zoho_id, status,
                    )
            except Exception as e:
                logger.warning(
                    "Pre-flight: could not fetch ticket %s "
                    "(treating as closed): %s",
                    zoho_id, e,
                )

        logger.info(
            "Pre-flight: %d / %d tickets still open",
            len(open_ids), len(unique_ids),
        )
        return open_ids

    def _promote_pending_decisions(self) -> int:
        """Promote 'pending' routing decisions (created during dry_run) to 'ready_to_route'.

        Only promotes decisions that have a destination email — these were fully
        resolved but held back because the run was in dry_run mode.
        """
        with self._checkpoint() as db:
            result = db.execute(
                text("""
                    UPDATE invoices.RoutingDecisions
                    SET RouteStatus = 'ready_to_route',
                        IsFinal = 1
                    WHERE RouteStatus = 'pending'
                      AND DestinationEmail IS NOT NULL
                      AND ForwardedAt IS NULL
                """)
            )
            return result.rowcount

    def _load_ready_to_forward(self) -> List[Dict[str, Any]]:
        """Load routing decisions that are ready to forward but not yet sent."""
        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        rd.DecisionId,
                        rd.AttachmentId,
                        rd.DestinationEmail,
                        rd.MatchedEntityName,
                        rd.RouteStatus,
                        rd.ReasonCode,
                        rd.ReasonDetail,
                        rd.Classification,
                        a.ZohoAttachmentId,
                        a.OriginalFileName,
                        t.ZohoTicketId,
                        t.Subject,
                        an.DocumentType,
                        an.Confidence,
                        an.SupplierName,
                        an.InvoiceNumber,
                        an.LikelyEntity
                    FROM invoices.RoutingDecisions rd
                    JOIN invoices.Attachments a ON a.AttachmentId = rd.AttachmentId
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    LEFT JOIN invoices.Analyses an ON an.AnalysisId = rd.AnalysisId
                    WHERE rd.RouteStatus = 'ready_to_route'
                      AND rd.ForwardedAt IS NULL
                      AND rd.DestinationEmail IS NOT NULL
                    ORDER BY rd.CreatedAt ASC
                """)
            ).fetchall()

        return [
            {
                "decision_id": str(r[0]),
                "attachment_id": str(r[1]),
                "destination_email": r[2],
                "matched_entity_name": r[3],
                "route_status": r[4],
                "reason_code": r[5],
                "reason_detail": r[6],
                "classification": r[7],
                "zoho_attachment_id": r[8],
                "original_file_name": r[9],
                "zoho_ticket_id": r[10],
                "subject": r[11],
                "document_type": r[12],
                "confidence": r[13],
                "supplier_name": r[14],
                "invoice_number": r[15],
                "likely_entity": r[16],
            }
            for r in rows
        ]

    def _build_forward_html(self, rec: Dict[str, Any]) -> str:
        """Build a branded HTML summary card for the forwarded attachment."""
        navy = "#2B3A67"
        green = "#389B5C"

        def _val(v: Any) -> str:
            if v is None:
                return "—"
            if isinstance(v, float):
                return f"{v * 100:.0f}%"
            return str(v)

        rows = [
            ("Document Type", _val(rec.get("document_type"))),
            ("Confidence", _val(rec.get("confidence"))),
            ("Supplier", _val(rec.get("supplier_name"))),
            ("Invoice #", _val(rec.get("invoice_number"))),
            ("AI Entity", _val(rec.get("likely_entity"))),
            ("Route Status", _val(rec.get("route_status"))),
            ("Reason", _val(rec.get("reason_code"))),
            ("Matched Entity", _val(rec.get("matched_entity_name"))),
            ("Dest. Email", _val(rec.get("destination_email"))),
            ("Final", "Yes" if rec.get("route_status") in ("ready_to_route", "routed") else "No"),
        ]

        row_html = ""
        for label, value in rows:
            row_html += (
                f'<tr><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;'
                f'color:#6b7280;font-size:13px">{label}</td>'
                f'<td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;'
                f'font-weight:600;font-size:13px">{value}</td></tr>'
            )

        subject = rec.get("subject") or rec.get("original_file_name") or "Invoice"

        return f"""
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto">
          <div style="background:{navy};color:#fff;padding:14px 20px;
                      border-radius:8px 8px 0 0;font-size:15px;font-weight:600">
            24Indoor Invoice Router — {subject}
          </div>
          <table style="width:100%;border-collapse:collapse;background:#fff;
                        border:1px solid #e5e7eb;border-top:none">
            <tbody>{row_html}</tbody>
          </table>
          <div style="background:{green};color:#fff;padding:10px 20px;
                      border-radius:0 0 8px 8px;font-size:12px;text-align:center">
            Automatically forwarded by 24Indoor.AI Invoice Router
          </div>
        </div>
        """

    def _is_forward_enabled(self) -> bool:
        """Check whether forwarding is enabled (DB setting overrides env var)."""
        try:
            with self._checkpoint() as db:
                row = db.execute(
                    text(
                        "SELECT SettingValue FROM invoices.SystemSettings "
                        "WHERE SettingKey = 'forward_enabled'"
                    )
                ).fetchone()
            if row and row[0] is not None:
                return str(row[0]).lower() in ("true", "1", "yes")
        except Exception:
            pass

        import os
        return os.getenv(
            "INVOICE_ROUTER_FORWARD_ENABLED", ""
        ).lower() in ("true", "1", "yes")

    def _is_auto_close_enabled(self) -> bool:
        """Check whether auto-closing forwarded tickets is enabled."""
        try:
            with self._checkpoint() as db:
                row = db.execute(
                    text(
                        "SELECT SettingValue FROM invoices.SystemSettings "
                        "WHERE SettingKey = 'auto_close_enabled'"
                    )
                ).fetchone()
            if row and row[0] is not None:
                val = str(row[0]).lower() in ("true", "1", "yes")
                logger.debug("auto_close_enabled from DB: %s (raw=%s)", val, row[0])
                return val
        except Exception:
            pass

        import os
        raw = os.getenv("INVOICE_ROUTER_AUTO_CLOSE_ENABLED", "")
        val = raw.lower() in ("true", "1", "yes")
        logger.debug("auto_close_enabled from env: %s (raw='%s')", val, raw)
        return val

    # ── Pre-stage: REPROCESS OPEN TICKETS ────────────────────────────────

    def _stage_reprocess_open_tickets(self) -> Dict[str, int]:
        """Retroactive inline detection + reset non-forwarded attachments for
        re-classification with the latest entity routing config.

        Step A: scan open-ticket attachments against stored thread HTML to
                detect inline images that weren't caught on initial ingest.
        Step B: reset non-forwarded, non-skipped attachments back to 'uploaded'
                so stages 5-7 re-process them.  Deletes stale analysis and
                routing-decision rows to avoid carry-over of old results.
        """
        logger.info("REPROCESS — retroactive inline detection + reset")
        marked_inline = 0
        reset_count = 0

        # ── Step A: retroactive inline detection ──────────────────────────
        with self._checkpoint() as db:
            candidates = db.execute(
                text("""
                    SELECT
                        a.AttachmentId,
                        a.ZohoAttachmentId,
                        a.OriginalFileName,
                        a.ContentType,
                        a.FileSizeBytes,
                        a.TicketId,
                        tm.ContentHtml
                    FROM invoices.Attachments a
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    LEFT JOIN invoices.ThreadMessages tm
                        ON tm.TicketId = a.TicketId
                    WHERE t.ProcessingStatus NOT IN ('closed')
                      AND a.IsInline = 0
                      AND a.ProcessingStatus NOT IN ('skipped', 'forwarded')
                      AND a.ContentType LIKE 'image/%'
                """)
            ).fetchall()

            ticket_groups: Dict[str, list] = defaultdict(list)
            ticket_html: Dict[str, str] = {}
            for row in candidates:
                tid = str(row.TicketId)
                ticket_groups[tid].append({
                    "attachment_id": str(row.AttachmentId),
                    "zoho_attachment_id": str(row.ZohoAttachmentId),
                    "original_file_name": row.OriginalFileName,
                    "content_type": row.ContentType,
                    "file_size_bytes": row.FileSizeBytes or 0,
                })
                if row.ContentHtml:
                    existing = ticket_html.get(tid, "")
                    ticket_html[tid] = existing + "\n" + row.ContentHtml

            inline_att_ids: list[str] = []
            for tid, att_list in ticket_groups.items():
                html = ticket_html.get(tid, "")
                detect_input = [
                    {
                        "zoho_attachment_id": a["zoho_attachment_id"],
                        "href": "",
                        "original_file_name": a["original_file_name"],
                        "content_type": a["content_type"],
                        "file_size_bytes": a["file_size_bytes"],
                    }
                    for a in att_list
                ]
                detected = self._detect_inline_ids(html, detect_input)
                for a in att_list:
                    if a["zoho_attachment_id"] in detected:
                        inline_att_ids.append(a["attachment_id"])

            if inline_att_ids:
                db.execute(
                    text("""
                        UPDATE invoices.Attachments
                        SET ProcessingStatus = 'skipped', IsInline = 1
                        WHERE CAST(AttachmentId AS NVARCHAR(36)) IN :ids
                    """).bindparams(bindparam("ids", expanding=True)),
                    {"ids": inline_att_ids},
                )
                marked_inline = len(inline_att_ids)

        logger.info("REPROCESS — marked %d attachments as inline", marked_inline)

        # ── Step B: reset non-forwarded attachments for re-classification ─
        with self._checkpoint() as db:
            to_reset = db.execute(
                text("""
                    SELECT a.AttachmentId
                    FROM invoices.Attachments a
                    JOIN invoices.Tickets t ON t.TicketId = a.TicketId
                    LEFT JOIN invoices.RoutingDecisions rd
                        ON rd.AttachmentId = a.AttachmentId AND rd.IsFinal = 1
                    WHERE t.ProcessingStatus NOT IN ('closed')
                      AND a.IsInline = 0
                      AND a.ProcessingStatus IN ('extracted','classified','resolved','failed')
                      AND (rd.RouteStatus IS NULL
                           OR rd.RouteStatus <> 'routed'
                           OR rd.ForwardedAt IS NULL)
                """)
            ).fetchall()

            reset_ids = [str(r.AttachmentId) for r in to_reset]

            if reset_ids:
                db.execute(
                    text("""
                        DELETE FROM invoices.RoutingDecisions
                        WHERE CAST(AttachmentId AS NVARCHAR(36)) IN :ids
                    """).bindparams(bindparam("ids", expanding=True)),
                    {"ids": reset_ids},
                )
                db.execute(
                    text("""
                        DELETE FROM invoices.Analyses
                        WHERE CAST(AttachmentId AS NVARCHAR(36)) IN :ids
                    """).bindparams(bindparam("ids", expanding=True)),
                    {"ids": reset_ids},
                )
                db.execute(
                    text("""
                        UPDATE invoices.Attachments
                        SET ProcessingStatus = 'uploaded'
                        WHERE CAST(AttachmentId AS NVARCHAR(36)) IN :ids
                    """).bindparams(bindparam("ids", expanding=True)),
                    {"ids": reset_ids},
                )
                reset_count = len(reset_ids)

        logger.info("REPROCESS — reset %d attachments to 'uploaded'", reset_count)
        return {"reprocess_marked_inline": marked_inline, "reprocess_reset": reset_count}

    # ── Stage 9: ROLL UP TICKET STATUS ───────────────────────────────────

    def _stage_rollup_ticket_status(self, dry_run: bool) -> int:
        """Update each ticket's ProcessingStatus based on its attachments' aggregate status.

        Queries the DB directly for attachment statuses per ticket.
        Only updates tickets that have attachments (skips zero-attachment tickets).
        Re-evaluates 'failed' tickets in case retried attachments have progressed.

        When auto-close is enabled and not in dry_run, tickets whose routing
        decisions are ALL 'routed' (no skipped/manual_review/pending/failed)
        are closed in Zoho Desk.
        """
        logger.info("Stage 9: ROLL UP — evaluating ticket statuses")

        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        t.TicketId,
                        t.ProcessingStatus AS TicketStatus,
                        STRING_AGG(a.ProcessingStatus, ',') AS AttStatuses
                    FROM invoices.Tickets t
                    JOIN invoices.Attachments a ON a.TicketId = t.TicketId
                    WHERE t.ProcessingStatus NOT IN ('routed', 'closed')
                    GROUP BY t.TicketId, t.ProcessingStatus
                """)
            ).fetchall()

        updated = 0
        for row in rows:
            tid = str(row[0])
            att_statuses = (row[2] or "").split(",")

            # Inline/skipped attachments don't affect ticket readiness
            meaningful = [s for s in att_statuses if s != "skipped"]

            if not meaningful:
                new_status = "routed"
            elif all(s == "resolved" for s in meaningful):
                new_status = "routed"
            elif all(s == "failed" for s in meaningful):
                new_status = "failed"
            elif any(s == "resolved" for s in meaningful):
                new_status = "routed"
            elif any(s == "classified" for s in meaningful):
                new_status = "classified"
            elif any(s == "extracted" for s in meaningful):
                new_status = "extracted"
            elif any(s == "uploaded" for s in meaningful):
                new_status = "ingested"
            elif any(s == "discovered" for s in meaningful):
                new_status = "ingested"
            else:
                continue

            if new_status == row[1]:
                continue

            with self._checkpoint() as db:
                db.execute(
                    text("""
                        UPDATE invoices.Tickets
                        SET ProcessingStatus = :status,
                            UpdatedAt = SYSUTCDATETIME()
                        WHERE TicketId = :tid
                    """),
                    {"status": new_status, "tid": tid},
                )
            updated += 1

        logger.info("Rolled up status for %d tickets", updated)

        auto_close = self._is_auto_close_enabled()
        if not dry_run and auto_close:
            self._auto_close_tickets()
        elif not dry_run and not auto_close:
            logger.info("Stage 9: AUTO-CLOSE — skipped (auto_close_enabled=false)")
        elif dry_run:
            logger.info("Stage 9: AUTO-CLOSE — skipped (dry_run)")

        if not dry_run:
            self._sync_externally_closed_tickets()

        return updated

    def _auto_close_tickets(self) -> None:
        """Close tickets in Zoho Desk if ALL their routing decisions are 'routed'.

        Queries all tickets with ProcessingStatus = 'routed' (not yet closed)
        and checks whether every routing decision is 'routed'. Only closes
        when every attachment has been successfully forwarded.
        """
        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT
                        t.TicketId,
                        t.ZohoTicketId,
                        STRING_AGG(rd.RouteStatus, ',') AS DecisionStatuses
                    FROM invoices.Tickets t
                    JOIN invoices.Attachments a ON a.TicketId = t.TicketId
                    JOIN invoices.RoutingDecisions rd ON rd.AttachmentId = a.AttachmentId
                    WHERE t.ProcessingStatus = 'routed'
                      AND ISNULL(t.ZohoStatus, '') <> 'Closed'
                    GROUP BY t.TicketId, t.ZohoTicketId
                """)
            ).fetchall()

        closed = 0
        for row in rows:
            tid = str(row[0])
            zoho_id = row[1]
            statuses = (row[2] or "").split(",")

            if not all(s == "routed" for s in statuses):
                logger.info(
                    "Stage 9: AUTO-CLOSE — ticket %s has non-routed decisions (%s), skipping close",
                    zoho_id, ", ".join(set(statuses)),
                )
                continue

            try:
                self.post_to_l4b(
                    f"/zoho-desk/tickets/{zoho_id}/close",
                    json_body={},
                )
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Tickets
                            SET ProcessingStatus = 'closed',
                                ZohoStatus = 'Closed',
                                UpdatedAt = SYSUTCDATETIME()
                            WHERE TicketId = :tid
                        """),
                        {"tid": tid},
                    )
                closed += 1
                logger.info("Stage 9: AUTO-CLOSE — closed ticket %s in Zoho", zoho_id)
            except Exception as e:
                logger.warning(
                    "Stage 9: AUTO-CLOSE — failed to close ticket %s: %s",
                    zoho_id, e,
                )

        logger.info("Stage 9: AUTO-CLOSE — closed %d / %d tickets", closed, len(rows))

        # Second branch: close tickets that are reminder/statement-only and fully ingested into Reminders
        with self._checkpoint() as db:
            reminder_only_rows = db.execute(
                text("""
                    WITH LatestAnalysis AS (
                        SELECT AttachmentId, DocumentType,
                               ROW_NUMBER() OVER (PARTITION BY AttachmentId ORDER BY AnalyzedAt DESC) AS rn
                        FROM invoices.Analyses
                    )
                    SELECT t.TicketId, t.ZohoTicketId
                    FROM invoices.Tickets t
                    WHERE t.ProcessingStatus IN ('classified', 'resolved')
                      AND ISNULL(t.ZohoStatus, '') <> 'Closed'
                      AND EXISTS (SELECT 1 FROM invoices.Attachments a2 WHERE a2.TicketId = t.TicketId)
                      AND NOT EXISTS (
                          SELECT 1 FROM invoices.Attachments a
                          WHERE a.TicketId = t.TicketId
                          AND (
                              NOT EXISTS (
                                  SELECT 1 FROM LatestAnalysis la
                                  WHERE la.AttachmentId = a.AttachmentId AND la.rn = 1
                                    AND la.DocumentType IN ('reminder', 'statement')
                              )
                              OR NOT EXISTS (SELECT 1 FROM invoices.Reminders r WHERE r.AttachmentId = a.AttachmentId)
                          )
                      )
                """)
            ).fetchall()

        for row in reminder_only_rows:
            tid = str(row[0])
            zoho_id = row[1]
            try:
                self.post_to_l4b(
                    f"/zoho-desk/tickets/{zoho_id}/close",
                    json_body={},
                )
                with self._checkpoint() as db:
                    db.execute(
                        text("""
                            UPDATE invoices.Tickets
                            SET ProcessingStatus = 'closed',
                                ZohoStatus = 'Closed',
                                UpdatedAt = SYSUTCDATETIME()
                            WHERE TicketId = :tid
                        """),
                        {"tid": tid},
                    )
                closed += 1
                logger.info("Stage 9: AUTO-CLOSE (reminder/statement) — closed ticket %s in Zoho", zoho_id)
            except Exception as e:
                logger.warning(
                    "Stage 9: AUTO-CLOSE (reminder/statement) — failed to close ticket %s: %s",
                    zoho_id, e,
                )

        if reminder_only_rows:
            logger.info("Stage 9: AUTO-CLOSE — reminder/statement branch: processed %d tickets", len(reminder_only_rows))

    def _sync_externally_closed_tickets(self) -> int:
        """Reconcile tickets closed externally in Zoho but still active in our DB.

        Uses the set of open Zoho ticket IDs from Stage 1 to detect tickets
        that are no longer open in Zoho. For those, marks ProcessingStatus and
        ZohoStatus as closed in the DB without calling the Zoho close API.
        """
        if not self._fetched_open_zoho_ids:
            logger.info("Stage 9: SYNC — skipped (no open-tickets reference from Stage 1)")
            return 0

        with self._checkpoint() as db:
            rows = db.execute(
                text("""
                    SELECT t.TicketId, t.ZohoTicketId
                    FROM invoices.Tickets t
                    WHERE t.ProcessingStatus NOT IN ('closed')
                """)
            ).fetchall()

        synced = 0
        for row in rows:
            tid = str(row[0])
            zoho_id = row[1]

            if zoho_id in self._fetched_open_zoho_ids:
                continue

            with self._checkpoint() as db:
                db.execute(
                    text("""
                        UPDATE invoices.Tickets
                        SET ProcessingStatus = 'closed',
                            ZohoStatus = 'Closed',
                            UpdatedAt = SYSUTCDATETIME()
                        WHERE TicketId = :tid
                    """),
                    {"tid": tid},
                )
            synced += 1
            logger.info(
                "Stage 9: SYNC — ticket %s closed externally in Zoho, marked closed in DB",
                zoho_id,
            )

        logger.info("Stage 9: SYNC — reconciled %d / %d tickets", synced, len(rows))
        return synced

    # ── Internal helpers ─────────────────────────────────────────────────

    _EXTRACTABLE_EXTENSIONS = {
        ".pdf", ".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".heif",
        ".docx", ".xlsx", ".pptx", ".html",
    }
    _EXTRACTABLE_MIME_FRAGMENTS = {"pdf", "image/", "officedocument", "html"}

    @classmethod
    def _is_extractable(cls, record: Dict[str, Any]) -> bool:
        """Check if an attachment can be processed by Document Intelligence."""
        content_type = (record.get("content_type") or "").lower()
        filename = (record.get("original_filename") or "").lower()

        if any(frag in content_type for frag in cls._EXTRACTABLE_MIME_FRAGMENTS):
            return True

        ext = filename[filename.rfind("."):] if "." in filename else ""
        return ext in cls._EXTRACTABLE_EXTENSIONS

    _INLINE_NAME_KEYWORDS = frozenset({
        "logo", "icon", "banner", "signature", "pixel", "spacer", "tracking",
    })
    _INLINE_HEURISTIC_MAX_BYTES = 50_000
    _INLINE_TINY_MAX_BYTES = 10_000

    @classmethod
    def _detect_inline_ids(
        cls,
        content_html: str,
        attachments: List[Dict[str, Any]],
    ) -> set:
        """Return zoho_attachment_ids that are inline email images.

        Layer 1 — HTML analysis: check if an attachment's Zoho ID or href
        appears inside an <img src="..."> tag in the thread HTML body.

        Layer 2 — Heuristic fallback: small image files (icons, pixels, logos)
        that were not caught by the HTML scan.
        """
        inline_ids: set = set()

        img_srcs = re.findall(
            r'<img[^>]+src=["\']([^"\']+)["\']', content_html or "", re.IGNORECASE,
        )

        for att in attachments:
            att_id = att.get("zoho_attachment_id", "")
            att_href = att.get("href", "")
            name = (att.get("original_file_name") or "").lower()
            ctype = (att.get("content_type") or "").lower()
            size = att.get("file_size_bytes") or 0

            # Layer 1: attachment referenced in an <img> tag
            for src in img_srcs:
                if (att_id and att_id in src) or (att_href and att_href in src):
                    inline_ids.add(att_id)
                    break

            if att_id in inline_ids:
                continue

            # Layer 2: heuristic — small image very likely to be inline
            if ctype.startswith("image/") and size < cls._INLINE_HEURISTIC_MAX_BYTES:
                if size < cls._INLINE_TINY_MAX_BYTES:
                    inline_ids.add(att_id)
                elif any(kw in name for kw in cls._INLINE_NAME_KEYWORDS):
                    inline_ids.add(att_id)

        return inline_ids

    def _ok(self, stats: Dict[str, Any], message: str) -> Dict[str, Any]:
        return {
            "success": True,
            "result_summary": {**dict(stats), "message": message},
        }

    @staticmethod
    def _safe_blob_filename(name: str) -> str:
        """Sanitize a filename for use in blob storage paths."""
        return re.sub(r"[^\w.\-]", "_", name)[:200]

    _DOC_TYPE_MAP = {
        "factuur": "invoice",
        "rekening": "invoice",
        "herinnering": "reminder",
        "aanmaning": "reminder",
        "credit_note": "credit_note",
        "creditnota": "credit_note",
        "statement": "statement",
        "overzicht": "statement",
        "statement_of_account": "statement",
        "rekeningoverzicht": "statement",
    }

    def _normalize_doc_type(self, raw: str) -> str:
        """Map localised/variant LLM doc-type labels to canonical values."""
        lowered = (raw or "").strip().lower()
        if lowered in ("invoice", "reminder", "credit_note", "statement", "other"):
            return lowered
        return self._DOC_TYPE_MAP.get(lowered, "other")

    @staticmethod
    def _parse_reminder_fields(classification: Dict[str, Any]) -> Dict[str, Any]:
        """Defensively extract reminder/statement fields from AI classification output.

        Never raises -- returns best-effort result so the reminder row
        is created even when extraction is partial or malformed.
        """
        _DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
        result: Dict[str, Any] = {
            "total_amount": None,
            "currency": "EUR",
            "due_date": None,
            "invoice_lines": [],
        }

        raw_amount = classification.get("total_amount")
        if raw_amount is not None:
            try:
                result["total_amount"] = float(raw_amount)
            except (ValueError, TypeError):
                logger.warning("Reminder: invalid total_amount=%r, setting to None", raw_amount)

        raw_currency = classification.get("currency")
        if raw_currency and isinstance(raw_currency, str) and len(raw_currency) <= 10:
            result["currency"] = raw_currency.upper()

        raw_due = classification.get("due_date")
        if raw_due and isinstance(raw_due, str) and _DATE_RE.match(raw_due):
            result["due_date"] = raw_due
        elif raw_due:
            logger.warning("Reminder: invalid due_date=%r, setting to None", raw_due)

        raw_lines = classification.get("invoice_lines")
        if not isinstance(raw_lines, list):
            if raw_lines is not None:
                logger.warning("Reminder: invoice_lines not a list (%s), setting to []", type(raw_lines).__name__)
            return result

        for idx, line in enumerate(raw_lines):
            if not isinstance(line, dict):
                logger.warning("Reminder: invoice_lines[%d] is not a dict, skipping", idx)
                continue
            parsed_line: Dict[str, Any] = {
                "invoice_number": None,
                "amount": None,
                "due_date": None,
                "description": None,
            }
            inv_num = line.get("invoice_number")
            if inv_num is not None:
                parsed_line["invoice_number"] = str(inv_num)[:200]

            line_amount = line.get("amount")
            if line_amount is not None:
                try:
                    parsed_line["amount"] = float(line_amount)
                except (ValueError, TypeError):
                    logger.warning("Reminder: invoice_lines[%d].amount=%r invalid", idx, line_amount)

            line_due = line.get("due_date")
            if line_due and isinstance(line_due, str) and _DATE_RE.match(line_due):
                parsed_line["due_date"] = line_due
            elif line_due:
                logger.warning("Reminder: invoice_lines[%d].due_date=%r invalid", idx, line_due)

            line_desc = line.get("description")
            if line_desc is not None:
                parsed_line["description"] = str(line_desc)[:1000]

            result["invoice_lines"].append(parsed_line)

        return result

    def _upsert_reminder(
        self,
        att: Dict[str, Any],
        classification: Dict[str, Any],
    ) -> None:
        """Auto-populate invoices.Reminders from a classified reminder/statement.

        Uses SELECT-then-INSERT/UPDATE (no MERGE). Pipeline-owned fields only
        are set/updated; user-owned and reconciliation fields are never overwritten.
        Line item replacement only affects Source='pipeline' rows.
        """
        fields = self._parse_reminder_fields(classification)
        attachment_id = att["attachment_id"]
        ticket_id = att.get("ticket_id")
        doc_type = classification.get("document_type", "reminder")
        creditor = classification.get("supplier_name")
        likely_entity = classification.get("likely_entity")
        received_date = att.get("zoho_created_time")

        with self._checkpoint() as db:
            existing = db.execute(
                text("SELECT ReminderId FROM invoices.Reminders WHERE AttachmentId = :att_id"),
                {"att_id": attachment_id},
            ).fetchone()

            if existing:
                reminder_id = existing[0]
                db.execute(
                    text("""
                        UPDATE invoices.Reminders
                        SET Creditor = :creditor,
                            TotalAmount = :total_amount,
                            Currency = :currency,
                            DueDate = :due_date,
                            DocumentType = :doc_type,
                            LastExtractedAt = SYSUTCDATETIME(),
                            UpdatedAt = SYSUTCDATETIME()
                        WHERE ReminderId = :rid
                    """),
                    {
                        "creditor": creditor,
                        "total_amount": fields["total_amount"],
                        "currency": fields["currency"],
                        "due_date": fields["due_date"],
                        "doc_type": doc_type,
                        "rid": str(reminder_id),
                    },
                )
                db.execute(
                    text("DELETE FROM invoices.ReminderLineItems WHERE ReminderId = :rid AND Source = 'pipeline'"),
                    {"rid": str(reminder_id)},
                )
            else:
                entity_id_row = None
                if likely_entity:
                    entity_id_row = db.execute(
                        text(
                            "SELECT EntityConfigId FROM invoices.EntityRoutingConfig "
                            "WHERE LOWER(EntityName) = LOWER(:name)"
                        ),
                        {"name": likely_entity},
                    ).fetchone()

                db.execute(
                    text("""
                        INSERT INTO invoices.Reminders (
                            AttachmentId, TicketId, DocumentType, ReceivedDate,
                            Creditor, TotalAmount, Currency, DueDate,
                            Source, LastExtractedAt,
                            IntendedEntity, IntendedEntityId, Status
                        ) VALUES (
                            :att_id, :ticket_id, :doc_type, :received_date,
                            :creditor, :total_amount, :currency, :due_date,
                            'pipeline', SYSUTCDATETIME(),
                            :intended_entity, :intended_entity_id, 'open'
                        )
                    """),
                    {
                        "att_id": attachment_id,
                        "ticket_id": ticket_id,
                        "doc_type": doc_type,
                        "received_date": received_date,
                        "creditor": creditor,
                        "total_amount": fields["total_amount"],
                        "currency": fields["currency"],
                        "due_date": fields["due_date"],
                        "intended_entity": likely_entity,
                        "intended_entity_id": str(entity_id_row[0]) if entity_id_row else None,
                    },
                )
                row = db.execute(
                    text("SELECT ReminderId FROM invoices.Reminders WHERE AttachmentId = :att_id"),
                    {"att_id": attachment_id},
                ).fetchone()
                reminder_id = row[0]

            for line in fields.get("invoice_lines", []):
                db.execute(
                    text("""
                        INSERT INTO invoices.ReminderLineItems (
                            ReminderId, InvoiceNumber, Amount, DueDate, Description, Source
                        ) VALUES (
                            :rid, :inv_num, :amount, :due_date, :description, 'pipeline'
                        )
                    """),
                    {
                        "rid": str(reminder_id),
                        "inv_num": line.get("invoice_number"),
                        "amount": line.get("amount"),
                        "due_date": line.get("due_date"),
                        "description": line.get("description"),
                    },
                )

        logger.info(
            "Upserted reminder for attachment %s (reminder_id=%s, lines=%d)",
            attachment_id, reminder_id, len(fields.get("invoice_lines", [])),
        )

    def _match_supplier_pattern(
        self, supplier: str, patterns: List[Dict[str, Any]]
    ) -> Optional[str]:
        """Match supplier name against pattern config. Returns override entity or None."""
        if not supplier:
            return None
        supplier_lower = supplier.lower()
        for p in patterns:
            match_type = p["match_type"]
            pattern = p["pattern"].lower()
            if match_type == "exact" and supplier_lower == pattern:
                return p["override_entity"]
            elif match_type == "contains" and pattern in supplier_lower:
                return p["override_entity"]
            elif match_type == "starts_with" and supplier_lower.startswith(pattern):
                return p["override_entity"]
        return None

    def fetch_from_l4b_bytes(
        self, endpoint: str, params: Optional[Dict[str, str]] = None
    ) -> bytes:
        """Fetch raw bytes from L4b (for attachment downloads)."""
        from worker.core.s2s_auth import get_s2s_auth

        url = f"{self.l4b_data_access_url}{endpoint}"
        s2s_auth = get_s2s_auth()
        headers = s2s_auth.get_auth_headers() if s2s_auth else {}
        resp = self.http_client.get(url, headers=headers, params=params)
        resp.raise_for_status()
        return resp.content

    def _get_blob_container(self):
        """Return (and cache) the invoices blob container client."""
        if getattr(self, "_blob_container_cached", None) is not None:
            return self._blob_container_cached

        import os
        from azure.storage.blob import BlobServiceClient

        conn_str = os.getenv("L5F_BLOB_CONNECTION_STRING", "")
        if not conn_str:
            raise RuntimeError("L5F_BLOB_CONNECTION_STRING not set")

        blob_service = BlobServiceClient.from_connection_string(conn_str)
        self._blob_container_cached = blob_service.get_container_client("invoices")
        return self._blob_container_cached

    def _upload_to_blob(
        self, blob_path: str, data: bytes, content_type: str | None = None,
    ) -> None:
        """Upload bytes to Azure Blob Storage (invoices container)."""
        from azure.storage.blob import ContentSettings

        container = self._get_blob_container()
        kwargs: dict = {"overwrite": True}
        if content_type:
            kwargs["content_settings"] = ContentSettings(
                content_type=content_type,
                content_disposition="inline",
            )
        container.upload_blob(blob_path, data, **kwargs)
        logger.debug("Uploaded blob: %s (%d bytes, type=%s)", blob_path, len(data), content_type)

    def _generate_blob_sas_url(self, blob_path: str, expiry_minutes: int = 30) -> str:
        """Generate a short-lived read-only SAS URL for a blob."""
        import os
        from datetime import datetime, timedelta, timezone
        from azure.storage.blob import BlobSasPermissions, generate_blob_sas

        conn_str = os.getenv("L5F_BLOB_CONNECTION_STRING", "")
        parts = dict(
            item.split("=", 1) for item in conn_str.split(";") if "=" in item
        )
        account_name = parts.get("AccountName", "")
        account_key = parts.get("AccountKey", "")
        container_name = os.getenv("L5F_BLOB_INVOICES_CONTAINER", "invoices")

        sas_token = generate_blob_sas(
            account_name=account_name,
            container_name=container_name,
            blob_name=blob_path,
            account_key=account_key,
            permission=BlobSasPermissions(read=True),
            expiry=datetime.now(timezone.utc) + timedelta(minutes=expiry_minutes),
        )
        return (
            f"https://{account_name}.blob.core.windows.net/"
            f"{container_name}/{blob_path}?{sas_token}"
        )

    def _download_and_upload_single(
        self, record: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Download one attachment from L4b and upload to blob. Thread-safe (no DB)."""
        zoho_ticket_id = record["zoho_ticket_id"]
        zoho_att_id = record.get("zoho_attachment_id", "")
        blob_path = record["blob_path"]

        try:
            endpoint = (
                f"/zoho-desk/tickets/{zoho_ticket_id}"
                f"/attachments/{zoho_att_id}/content"
            )
            att_href = record.get("att_href")
            att_bytes = self.fetch_from_l4b_bytes(
                endpoint, params={"href": att_href} if att_href else None
            )
            content_hash = hashlib.sha256(att_bytes).hexdigest()
            self._upload_to_blob(blob_path, att_bytes, content_type=record.get("content_type"))
            return {
                "att_bytes": att_bytes,
                "content_hash": content_hash,
                "blob_path": blob_path,
            }
        except httpx.HTTPStatusError as e:
            if e.response.status_code in (404, 410):
                logger.warning(
                    "Attachment %s no longer exists in Zoho (HTTP %d)",
                    zoho_att_id, e.response.status_code,
                )
                return {"not_found": True}
            logger.warning(
                "Failed to download/upload attachment %s: %s", zoho_att_id, e
            )
            return {}
        except Exception as e:
            logger.warning(
                "Failed to download/upload attachment %s: %s", zoho_att_id, e
            )
            return {}

    def _download_and_upload_batch(
        self, items: List[Dict[str, Any]]
    ) -> Dict[str, Dict[str, Any]]:
        """Download + upload all attachments in parallel. Returns {attachment_id: result}."""
        if not items:
            return {}
        results: Dict[str, Dict[str, Any]] = {}
        with ThreadPoolExecutor(max_workers=self._DOWNLOAD_POOL_SIZE) as pool:
            futures = {
                pool.submit(self._download_and_upload_single, item): item
                for item in items
            }
            for future in as_completed(futures):
                item = futures[future]
                results[item["attachment_id"]] = future.result()
        return results

    def _get_di_client(self):
        """Lazily create and cache a Document Intelligence client."""
        if getattr(self, "_di_client_cached", None) is not None:
            return self._di_client_cached

        import os
        from azure.ai.documentintelligence import DocumentIntelligenceClient
        from azure.core.credentials import AzureKeyCredential

        endpoint = os.getenv("AZURE_DOC_INTELLIGENCE_ENDPOINT", "")
        key = os.getenv("AZURE_DOC_INTELLIGENCE_KEY", "")
        if not endpoint or not key:
            return None

        self._di_client_cached = DocumentIntelligenceClient(
            endpoint=endpoint, credential=AzureKeyCredential(key)
        )
        return self._di_client_cached

    def _call_document_intelligence(
        self,
        pdf_bytes: Optional[bytes] = None,
        blob_url: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Call Azure DI to extract text. Prefers blob SAS URL over raw bytes."""
        from azure.ai.documentintelligence.models import AnalyzeDocumentRequest

        client = self._get_di_client()
        if not client:
            logger.info("Document Intelligence not configured; skipping")
            return None

        if blob_url:
            poller = client.begin_analyze_document(
                model_id="prebuilt-layout",
                body=AnalyzeDocumentRequest(url_source=blob_url),
            )
        elif pdf_bytes:
            poller = client.begin_analyze_document(
                model_id="prebuilt-layout",
                body=pdf_bytes,
                content_type="application/octet-stream",
            )
        else:
            return None

        result = poller.result()

        pages_summary = []
        if result.pages:
            for page in result.pages:
                pages_summary.append({
                    "page_number": page.page_number,
                    "width": page.width,
                    "height": page.height,
                    "unit": page.unit,
                    "word_count": len(page.words) if page.words else 0,
                    "line_count": len(page.lines) if page.lines else 0,
                })

        tables_summary = []
        if result.tables:
            for table in result.tables:
                cells = []
                for cell in (table.cells or []):
                    cells.append({
                        "row": cell.row_index,
                        "col": cell.column_index,
                        "text": cell.content,
                    })
                tables_summary.append({
                    "row_count": table.row_count,
                    "col_count": table.column_count,
                    "cells": cells,
                })

        return {
            "full_text": result.content or "",
            "page_count": len(result.pages) if result.pages else 0,
            "pages": pages_summary,
            "tables": tables_summary,
        }

    _AGENT_TOKEN_SCOPE = "https://ml.azure.com/.default"
    _AGENT_TOKEN_REFRESH_MARGIN = 300  # refresh 5 min before expiry

    def _get_agent_token(self) -> str:
        """Return a cached bearer token, refreshing only when near expiry."""
        now = time.time()
        cached = getattr(self, "_agent_token_cache", None)
        if cached and cached.expires_on - now > self._AGENT_TOKEN_REFRESH_MARGIN:
            return cached.token

        from azure.identity import DefaultAzureCredential

        if getattr(self, "_agent_credential", None) is None:
            self._agent_credential = DefaultAzureCredential(
                exclude_managed_identity_credential=True,
            )

        self._agent_token_cache = self._agent_credential.get_token(
            self._AGENT_TOKEN_SCOPE
        )
        logger.info("Acquired Foundry agent token (expires in %ds)",
                     int(self._agent_token_cache.expires_on - now))
        return self._agent_token_cache.token

    def _call_classification_llm(
        self,
        full_text: str,
        thread_context: Optional[str] = None,
        known_entities: Optional[List[str]] = None,
    ) -> tuple:
        """
        Call the Invoice Intelligence Foundry agent via its published
        OpenAI Responses protocol endpoint.  All classification instructions
        live in the Foundry agent config — this code only sends the document.

        Returns (classification_dict | None, was_throttled: bool).
        """
        import os
        import requests as http_requests

        agent_endpoint = os.getenv("INVOICE_ROUTER_AGENT_ENDPOINT", "")
        if not agent_endpoint:
            logger.info("Foundry agent endpoint not configured; skipping classification")
            return None, False

        clean_text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", full_text)
        user_content = f"Document text:\n{clean_text}"
        if thread_context:
            clean_ctx = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", thread_context[:2000])
            user_content += f"\n\nEmail thread context:\n{clean_ctx}"
        if known_entities:
            entity_list = "\n".join(known_entities)
            user_content += f"\n\nKnown 24 Indoor entities:\n{entity_list}"
            user_content += (
                "\n\nMatching priority:\n"
                "1. VAT number exact match is the strongest signal — always prefer it\n"
                "2. CoC/KvK number exact match is the next strongest\n"
                "3. Address + name/alias combination as secondary evidence\n"
                "4. Do not guess on name similarity alone when identifiers conflict\n"
                "5. If evidence is weak or contradictory, return null for likely_entity"
            )

        user_content += (
            "\n\nAdditional extraction for reminders and statements:\n"
            "If document_type is 'reminder' or 'statement', also extract:\n"
            "- total_amount (number or null)\n"
            "- currency (ISO 4217 code, default EUR)\n"
            "- due_date (YYYY-MM-DD or null, the most urgent / header-level due date)\n"
            "- invoice_lines: array of objects, each with:\n"
            "    invoice_number (string), amount (number or null),\n"
            "    due_date (YYYY-MM-DD or null), description (string or null)\n"
            "For statements of account, extract every invoice line separately.\n"
            "These fields are optional for invoices/credit_notes but required for reminders/statements."
        )

        token = self._get_agent_token()
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        payload = {"input": user_content}

        max_retries = 5
        hit_429 = False
        for attempt in range(max_retries):
            resp = http_requests.post(
                agent_endpoint, headers=headers, json=payload, timeout=120,
            )
            if resp.status_code == 429:
                hit_429 = True
                retry_after = int(resp.headers.get("Retry-After", 2 ** attempt))
                logger.info("Rate limited, backing off %ds (attempt %d/%d)",
                            retry_after, attempt + 1, max_retries)
                time.sleep(retry_after)
                continue

            if resp.status_code == 400:
                try:
                    err_body = resp.json().get("error", {})
                except Exception:
                    err_body = {}
                if err_body.get("code") == "content_filter":
                    raise ContentFilterError(
                        f"Content filter blocked: {err_body.get('message', '')[:200]}"
                    )
                logger.warning(
                    "Agent returned 400: %s", resp.text[:500]
                )
                resp.raise_for_status()

            if not resp.ok:
                logger.warning(
                    "Agent returned %d: %s", resp.status_code, resp.text[:500]
                )
            resp.raise_for_status()
            break
        else:
            logger.error("Exhausted retries after %d 429s", max_retries)
            return None, True

        body = resp.json()
        for item in body.get("output", []):
            if item.get("role") == "assistant":
                for block in item.get("content", []):
                    raw = block.get("text", "").strip()
                    if not raw:
                        continue
                    if raw.startswith("```"):
                        raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
                    return json.loads(raw), hit_429

        return None, hit_429
