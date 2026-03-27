"""Invoice Router domain service — operator-facing queries and actions."""

from __future__ import annotations

import logging
import mimetypes
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.models.database.invoices import (
    InvoiceAttachment,
    InvoiceAnalysis,
    InvoiceEntityRoutingConfig,
    InvoiceManualReviewAction,
    InvoiceReminder,
    InvoiceReminderLineItem,
    InvoiceRoutingDecision,
    InvoiceTicket,
)
from app.models.database.venue import VenueMapping

logger = logging.getLogger(__name__)


class InvoiceService:
    """Read-heavy service: dashboards, queue review, history."""

    @staticmethod
    def get_health(db: Session) -> Dict[str, Any]:
        ticket_rows = db.execute(text(
            "SELECT ProcessingStatus, COUNT(*) AS cnt FROM invoices.Tickets GROUP BY ProcessingStatus"
        )).fetchall()
        tickets_by_status = {r[0]: r[1] for r in ticket_rows}

        att_rows = db.execute(text(
            "SELECT ProcessingStatus, COUNT(*) AS cnt FROM invoices.Attachments GROUP BY ProcessingStatus"
        )).fetchall()
        attachments_by_status = {r[0]: r[1] for r in att_rows}

        pending_review = db.execute(text(
            "SELECT COUNT(*) FROM invoices.RoutingDecisions WHERE RouteStatus = 'manual_review' AND IsFinal = 0"
        )).scalar() or 0

        latest_sync = db.execute(text(
            "SELECT MAX(CreatedAt) FROM invoices.Tickets"
        )).scalar()

        return {
            "total_tickets": sum(tickets_by_status.values()),
            "tickets_by_status": tickets_by_status,
            "total_attachments": sum(attachments_by_status.values()),
            "attachments_by_status": attachments_by_status,
            "pending_review_count": pending_review,
            "latest_sync_at": latest_sync,
        }

    @staticmethod
    def get_queue(
        db: Session,
        status_filter: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Dict[str, Any]], int]:
        """Get items needing manual review (or filter by route_status)."""
        base_where = "WHERE 1=1"
        params: Dict[str, Any] = {}
        if status_filter:
            base_where += " AND rd.RouteStatus = :status"
            params["status"] = status_filter
        else:
            base_where += " AND rd.RouteStatus = 'manual_review' AND rd.IsFinal = 0"

        count_sql = f"""
            SELECT COUNT(*)
            FROM invoices.RoutingDecisions rd
            INNER JOIN invoices.Attachments a ON rd.AttachmentId = a.AttachmentId
            INNER JOIN invoices.Tickets t ON a.TicketId = t.TicketId
            LEFT JOIN invoices.Analyses an ON rd.AnalysisId = an.AnalysisId
            {base_where}
        """
        total = db.execute(text(count_sql), params).scalar() or 0

        data_sql = f"""
            SELECT
                rd.DecisionId, rd.AttachmentId, t.TicketId, t.ZohoTicketId,
                t.Subject, t.SenderEmail, a.OriginalFileName,
                an.DocumentType, an.Confidence, an.SupplierName, an.LikelyEntity,
                rd.RouteStatus, rd.ReasonCode, rd.ReasonDetail,
                rd.DestinationEmail, rd.MatchedEntityName, rd.CreatedAt
            FROM invoices.RoutingDecisions rd
            INNER JOIN invoices.Attachments a ON rd.AttachmentId = a.AttachmentId
            INNER JOIN invoices.Tickets t ON a.TicketId = t.TicketId
            LEFT JOIN invoices.Analyses an ON rd.AnalysisId = an.AnalysisId
            {base_where}
            ORDER BY rd.CreatedAt DESC
            OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
        """
        params["limit"] = limit
        params["offset"] = offset
        rows = db.execute(text(data_sql), params).fetchall()

        items = []
        for r in rows:
            items.append({
                "decision_id": r[0],
                "attachment_id": r[1],
                "ticket_id": r[2],
                "zoho_ticket_id": r[3],
                "subject": r[4],
                "sender_email": r[5],
                "original_file_name": r[6],
                "document_type": r[7],
                "confidence": r[8],
                "supplier_name": r[9],
                "likely_entity": r[10],
                "route_status": r[11],
                "reason_code": r[12],
                "reason_detail": r[13],
                "destination_email": r[14],
                "matched_entity_name": r[15],
                "created_at": r[16],
            })
        return items, total

    @staticmethod
    def get_failed_attachments(db: Session) -> Tuple[List[Dict[str, Any]], int]:
        """Get all attachments with ProcessingStatus='failed', joined with ticket context."""
        total = db.execute(text(
            "SELECT COUNT(*) FROM invoices.Attachments WHERE ProcessingStatus = 'failed'"
        )).scalar() or 0

        rows = db.execute(text("""
            SELECT
                a.AttachmentId, a.TicketId, t.ZohoTicketId,
                t.Subject, t.SenderEmail, a.OriginalFileName,
                a.FailureReasonCode, a.RetryEligible,
                a.LastProcessedAtUtc, a.CreatedAt
            FROM invoices.Attachments a
            INNER JOIN invoices.Tickets t ON a.TicketId = t.TicketId
            WHERE a.ProcessingStatus = 'failed'
            ORDER BY a.LastProcessedAtUtc DESC, a.CreatedAt DESC
        """)).fetchall()

        items = []
        for r in rows:
            items.append({
                "attachment_id": r[0],
                "ticket_id": r[1],
                "zoho_ticket_id": r[2],
                "subject": r[3],
                "sender_email": r[4],
                "original_file_name": r[5],
                "failure_reason_code": r[6],
                "retry_eligible": bool(r[7]),
                "failed_at": r[8],
                "created_at": r[9],
            })
        return items, total

    @staticmethod
    def dismiss_failed_attachment(db: Session, attachment_id: UUID) -> bool:
        """Mark a failed attachment as dismissed (not retryable)."""
        result = db.execute(
            text("""
                UPDATE invoices.Attachments
                SET RetryEligible = 0,
                    FailureReasonCode = COALESCE(FailureReasonCode, 'dismissed'),
                    LastProcessedAtUtc = SYSUTCDATETIME()
                WHERE AttachmentId = :aid
                  AND ProcessingStatus = 'failed'
            """),
            {"aid": str(attachment_id)},
        )
        db.commit()
        return result.rowcount > 0

    @staticmethod
    def resolve_decision(
        db: Session,
        decision_id: UUID,
        action_type: str,
        user_id: str,
        override_entity_name: Optional[str] = None,
        override_email: Optional[str] = None,
        notes: Optional[str] = None,
    ) -> bool:
        """Resolve a manual review decision."""
        decision = db.query(InvoiceRoutingDecision).filter(
            InvoiceRoutingDecision.decision_id == decision_id,
        ).first()
        if not decision:
            return False

        new_status = {
            "approved": "ready_to_route",
            "rerouted": "ready_to_route",
            "skipped": "skipped",
            "retried": "pending",
        }.get(action_type, "manual_review")

        decision.route_status = new_status
        decision.is_final = new_status in ("ready_to_route", "skipped")
        if override_email:
            decision.destination_email = override_email
        if override_entity_name:
            decision.matched_entity_name = override_entity_name
            decision.reason_code = "manual_override"

        action = InvoiceManualReviewAction(
            decision_id=decision_id,
            resolved_by_user_id=user_id,
            action_type=action_type,
            override_entity_name=override_entity_name,
            override_email=override_email,
            notes=notes,
        )
        db.add(action)
        db.commit()
        return True

    @staticmethod
    def get_explorer(db: Session) -> List[Dict[str, Any]]:
        """Flat denormalized view: one row per attachment (or bare ticket)."""
        sql = """
            SELECT
                t.TicketId, t.ZohoTicketId, t.Subject, t.SenderEmail,
                t.ProcessingStatus AS TicketStatus, t.CreatedAt AS TicketCreatedAt,
                a.AttachmentId, a.OriginalFileName, a.ContentType, a.FileSizeBytes,
                a.ProcessingStatus AS AttachmentStatus, a.FailureReasonCode,
                an.AnalysisId, an.DocumentType, an.Confidence, an.SupplierName,
                an.InvoiceNumber, an.LikelyEntity, an.ModelName,
                rd.DecisionId, rd.RouteStatus, rd.ReasonCode, rd.ReasonDetail,
                rd.MatchedEntityName, rd.DestinationEmail, rd.IsFinal,
                rd.ForwardedAt, rd.CreatedAt AS DecisionCreatedAt
            FROM invoices.Tickets t
            LEFT JOIN invoices.Attachments a ON a.TicketId = t.TicketId
            LEFT JOIN invoices.Analyses an ON an.AttachmentId = a.AttachmentId AND an.IsActive = 1
            LEFT JOIN invoices.RoutingDecisions rd ON rd.AttachmentId = a.AttachmentId
                AND rd.DecisionVersion = (
                    SELECT MAX(rd2.DecisionVersion)
                    FROM invoices.RoutingDecisions rd2
                    WHERE rd2.AttachmentId = a.AttachmentId
                )
            ORDER BY t.CreatedAt DESC, a.CreatedAt
        """
        rows = db.execute(text(sql)).fetchall()
        result = []
        for r in rows:
            result.append({
                "ticket_id": r[0], "zoho_ticket_id": r[1], "subject": r[2],
                "sender_email": r[3], "ticket_status": r[4], "ticket_created_at": r[5],
                "attachment_id": r[6], "original_file_name": r[7], "content_type": r[8],
                "file_size_bytes": r[9], "attachment_status": r[10], "failure_reason_code": r[11],
                "analysis_id": r[12], "document_type": r[13], "confidence": r[14],
                "supplier_name": r[15], "invoice_number": r[16], "likely_entity": r[17],
                "model_name": r[18],
                "decision_id": r[19], "route_status": r[20], "reason_code": r[21],
                "reason_detail": r[22], "matched_entity_name": r[23],
                "destination_email": r[24], "is_final": r[25],
                "forwarded_at": r[26], "decision_created_at": r[27],
            })
        return result

    @staticmethod
    def get_attachment_stream(
        db: Session,
        attachment_id: UUID,
        range_header: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Stream an invoice attachment blob with proper Content-Type for inline display."""
        from app.integrations.blob_storage import get_invoices_blob_storage_service

        att = db.query(InvoiceAttachment).filter(
            InvoiceAttachment.attachment_id == attachment_id,
        ).first()
        if not att or not att.blob_path:
            return None

        blob_svc = get_invoices_blob_storage_service(required=True)
        blob_stream = blob_svc.download_stream(
            blob_path=att.blob_path,
            range_header=range_header,
        )

        content_type = att.content_type or blob_stream.content_type
        file_name = att.original_file_name or "attachment"
        if not content_type or content_type == "application/octet-stream":
            guessed, _ = mimetypes.guess_type(file_name)
            if guessed:
                content_type = guessed

        return {
            "chunks": blob_stream.chunks,
            "status_code": blob_stream.status_code,
            "content_length": blob_stream.content_length,
            "content_type": content_type,
            "content_range": blob_stream.content_range,
            "etag": blob_stream.etag,
            "file_name": file_name,
        }

    @staticmethod
    def get_attachment_view_url(db: Session, attachment_id: UUID) -> Optional[str]:
        """Generate a time-limited SAS URL for inline viewing of an invoice attachment."""
        from urllib.parse import quote as url_quote
        from app.integrations.blob_storage import get_invoices_blob_storage_service

        att = db.query(InvoiceAttachment).filter(
            InvoiceAttachment.attachment_id == attachment_id,
        ).first()
        if not att or not att.blob_path:
            return None

        file_name = (att.original_file_name or "attachment").strip().replace('"', "_")
        disposition = f"inline; filename*=UTF-8''{url_quote(file_name)}"

        blob_svc = get_invoices_blob_storage_service(required=True)
        return blob_svc.generate_read_sas_url(
            att.blob_path,
            content_disposition=disposition,
            content_type=att.content_type or None,
        )

    @staticmethod
    def get_history(
        db: Session,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Dict[str, Any]], int]:
        """Get ticket history."""
        total = db.execute(text("SELECT COUNT(*) FROM invoices.Tickets")).scalar() or 0

        rows = db.execute(text("""
            SELECT TicketId, ZohoTicketId, Subject, SenderEmail,
                   ProcessingStatus, AttachmentCount, ThreadCount, CreatedAt
            FROM invoices.Tickets
            ORDER BY CreatedAt DESC
            OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
        """), {"limit": limit, "offset": offset}).fetchall()

        items = []
        for r in rows:
            items.append({
                "ticket_id": r[0],
                "zoho_ticket_id": r[1],
                "subject": r[2],
                "sender_email": r[3],
                "processing_status": r[4],
                "attachment_count": r[5],
                "thread_count": r[6],
                "created_at": r[7],
            })
        return items, total

    # ── Reminders ─────────────────────────────────────────────────────────────

    @staticmethod
    def _resolve_intended_entity_id(db: Session, intended_entity: Optional[str]) -> Optional[UUID]:
        """Case-insensitive lookup of IntendedEntity against EntityRoutingConfig.EntityName."""
        if not intended_entity or not intended_entity.strip():
            return None
        match = (
            db.query(InvoiceEntityRoutingConfig.entity_config_id)
            .filter(func.lower(InvoiceEntityRoutingConfig.entity_name) == intended_entity.strip().lower())
            .first()
        )
        return match[0] if match else None

    @staticmethod
    def resolve_intended_entity_id_to_spendcloud_administration_id(
        db: Session, intended_entity_id: Optional[UUID]
    ) -> Optional[str]:
        """
        Resolve Invoice Router IntendedEntityId to SpendCloud administration ID (UUID string).
        Chain: entity_routing_config mapping (source_venue_id=EntityConfigId) -> venue_id
              -> spendcloud mapping -> source_venue_id = administration_id.
        """
        if not intended_entity_id:
            return None
        entity_config_str = str(intended_entity_id).lower()
        erc = (
            db.query(VenueMapping.venue_id)
            .filter(
                VenueMapping.source_system == "entity_routing_config",
                func.lower(VenueMapping.source_venue_id) == entity_config_str,
            )
            .first()
        )
        if not erc:
            return None
        venue_id = erc[0]
        sc = (
            db.query(VenueMapping.source_venue_id)
            .filter(
                VenueMapping.venue_id == venue_id,
                VenueMapping.source_system == "spendcloud",
            )
            .first()
        )
        return sc[0] if sc else None

    @staticmethod
    def batch_resolve_entity_ids_to_spendcloud_administration_ids(
        db: Session, entity_ids: List[UUID]
    ) -> Dict[str, Optional[str]]:
        """
        Batch-resolve entity_routing_config entity IDs to SpendCloud administration IDs.
        One query with LEFT JOIN + ROW_NUMBER to match .first() semantics per entity.
        Returns dict keyed by normalized entity_id string -> admin UUID or None if unmapped.
        """
        if not entity_ids:
            return {}
        id_strs = [str(eid).strip().lower() for eid in entity_ids if eid is not None]
        if not id_strs:
            return {}
        result: Dict[str, Optional[str]] = {sid: None for sid in id_strs}
        params: Dict[str, Any] = {f"id_{i}": sid for i, sid in enumerate(id_strs)}
        placeholders = ", ".join(f":id_{i}" for i in range(len(id_strs)))
        sql = text(
            f"""
            WITH cte AS (
                SELECT
                    LTRIM(RTRIM(erc.SourceVenueId)) AS entity_config_id,
                    sc.SourceVenueId AS sc_admin_id,
                    ROW_NUMBER() OVER (
                        PARTITION BY LTRIM(RTRIM(erc.SourceVenueId))
                        ORDER BY erc.CreatedAt DESC
                    ) AS rn
                FROM um.VenueMappings erc
                LEFT JOIN um.VenueMappings sc
                    ON sc.VenueId = erc.VenueId AND sc.SourceSystem = 'spendcloud'
                WHERE erc.SourceSystem = 'entity_routing_config'
                    AND LTRIM(RTRIM(erc.SourceVenueId)) IN ({placeholders})
            )
            SELECT entity_config_id, sc_admin_id FROM cte WHERE rn = 1
            """
        )
        rows = db.execute(sql, params).fetchall()
        for row in rows:
            eid = (str(row[0]) if row[0] else "").strip().lower()
            admin_id = (str(row[1]) if row[1] else "").strip() or None
            if eid in result:
                result[eid] = admin_id
        return result

    @staticmethod
    def batch_resolve_entity_ids_to_exact_division_ids(
        db: Session, entity_ids: List[UUID]
    ) -> Dict[str, Optional[str]]:
        """
        Batch-resolve entity_routing_config entity IDs to Exact division IDs (GUID from VenueMapping).
        Chain: entity_routing_config -> venue_id -> exact mapping -> source_venue_id (DivisionId GUID).
        Returns dict keyed by normalized entity_id string -> division_id (GUID) or None if unmapped.
        Caller resolves division_id to DivisionCode via L4b fetch_exact_division_by_id.
        """
        if not entity_ids:
            return {}
        id_strs = [str(eid).strip().lower() for eid in entity_ids if eid is not None]
        if not id_strs:
            return {}
        result: Dict[str, Optional[str]] = {sid: None for sid in id_strs}
        params: Dict[str, Any] = {f"id_{i}": sid for i, sid in enumerate(id_strs)}
        placeholders = ", ".join(f":id_{i}" for i in range(len(id_strs)))
        sql = text(
            f"""
            WITH cte AS (
                SELECT
                    LTRIM(RTRIM(erc.SourceVenueId)) AS entity_config_id,
                    ex.SourceVenueId AS exact_division_id,
                    ROW_NUMBER() OVER (
                        PARTITION BY LTRIM(RTRIM(erc.SourceVenueId))
                        ORDER BY erc.CreatedAt DESC
                    ) AS rn
                FROM um.VenueMappings erc
                LEFT JOIN um.VenueMappings ex
                    ON ex.VenueId = erc.VenueId AND ex.SourceSystem = 'exact'
                WHERE erc.SourceSystem = 'entity_routing_config'
                    AND LTRIM(RTRIM(erc.SourceVenueId)) IN ({placeholders})
            )
            SELECT entity_config_id, exact_division_id FROM cte WHERE rn = 1
            """
        )
        rows = db.execute(sql, params).fetchall()
        for row in rows:
            eid = (str(row[0]) if row[0] else "").strip().lower()
            div_id = (str(row[1]) if row[1] else "").strip() or None
            if eid in result:
                result[eid] = div_id
        return result

    @staticmethod
    def get_reminders(
        db: Session,
        status_filter: Optional[str] = None,
        doc_type_filter: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[Dict[str, Any]], int, Dict[str, Any]]:
        base_where = "WHERE r.IsDeleted = 0"
        params: Dict[str, Any] = {}
        if status_filter:
            base_where += " AND r.Status = :status"
            params["status"] = status_filter
        if doc_type_filter:
            base_where += " AND r.DocumentType = :doc_type"
            params["doc_type"] = doc_type_filter

        total = db.execute(
            text(f"SELECT COUNT(*) FROM invoices.Reminders r {base_where}"),
            params,
        ).scalar() or 0

        summary_sql = f"""
            SELECT
                SUM(CASE WHEN r.Status = 'open' THEN 1 ELSE 0 END),
                SUM(CASE WHEN r.Status = 'acknowledged' THEN 1 ELSE 0 END),
                SUM(CASE WHEN r.Status = 'disputed' THEN 1 ELSE 0 END),
                SUM(CASE WHEN r.Status = 'closed' THEN 1 ELSE 0 END),
                ISNULL(SUM(CASE WHEN r.Status IN ('open','acknowledged','disputed')
                           THEN r.TotalAmount ELSE 0 END), 0)
            FROM invoices.Reminders r
            {base_where}
        """
        s_row = db.execute(text(summary_sql), params).fetchone()
        summary = {
            "open_count": s_row[0] or 0,
            "acknowledged_count": s_row[1] or 0,
            "disputed_count": s_row[2] or 0,
            "closed_count": s_row[3] or 0,
            "total_outstanding": float(s_row[4]) if s_row[4] is not None else 0.0,
        }

        data_sql = f"""
            SELECT
                r.ReminderId, r.AttachmentId, r.TicketId, r.DocumentType,
                r.ReceivedDate, r.Creditor, r.IntendedEntity, r.IntendedEntityId,
                r.TotalAmount, r.Currency, r.DueDate, r.Source, r.LastExtractedAt,
                r.Status, r.Notes, r.HasUserEdits, r.LastUserEditAt,
                r.AccountingMatchStatus, r.PaymentStatus, r.ExactStatus,
                r.MatchedVendorCode, r.MatchedInvoiceRef, r.MatchedAt, r.MatchConfidence,
                r.IsDeleted, r.CreatedAt, r.UpdatedAt,
                (SELECT COUNT(*) FROM invoices.ReminderLineItems li WHERE li.ReminderId = r.ReminderId) AS LineItemCount,
                t.ZohoTicketId,
                t.Subject AS TicketSubject,
                t.ZohoCreatedTime AS TicketCreatedTime,
                a.OriginalFileName AS AttachmentFileName
            FROM invoices.Reminders r
            LEFT JOIN invoices.Tickets t ON t.TicketId = r.TicketId
            LEFT JOIN invoices.Attachments a ON a.AttachmentId = r.AttachmentId
            {base_where}
            ORDER BY r.CreatedAt DESC
            OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY
        """
        params["limit"] = limit
        params["offset"] = offset
        rows = db.execute(text(data_sql), params).fetchall()

        reminder_ids = [r[0] for r in rows]
        line_items_by_reminder: Dict[UUID, List[Dict[str, Any]]] = {rid: [] for rid in reminder_ids}
        if reminder_ids:
            line_item_rows = (
                db.query(
                    InvoiceReminderLineItem.line_item_id,
                    InvoiceReminderLineItem.reminder_id,
                    InvoiceReminderLineItem.invoice_number,
                    InvoiceReminderLineItem.amount,
                    InvoiceReminderLineItem.due_date,
                    InvoiceReminderLineItem.description,
                    InvoiceReminderLineItem.source,
                    InvoiceReminderLineItem.created_at,
                )
                .filter(InvoiceReminderLineItem.reminder_id.in_(reminder_ids))
                .all()
            )
            for li in line_item_rows:
                line_items_by_reminder.setdefault(li.reminder_id, []).append({
                    "line_item_id": li.line_item_id,
                    "reminder_id": li.reminder_id,
                    "invoice_number": li.invoice_number,
                    "amount": float(li.amount) if li.amount is not None else None,
                    "due_date": str(li.due_date) if li.due_date is not None else None,
                    "description": li.description,
                    "source": li.source,
                    "created_at": li.created_at,
                })

        items = []
        for r in rows:
            received = r[4]
            if received is None and r[30] is not None:
                received = r[30]
            rid = r[0]
            line_items = line_items_by_reminder.get(rid, [])
            items.append({
                "reminder_id": rid, "attachment_id": r[1], "ticket_id": r[2],
                "document_type": r[3], "received_date": received, "creditor": r[5],
                "intended_entity": r[6], "intended_entity_id": r[7],
                "total_amount": float(r[8]) if r[8] is not None else None,
                "currency": r[9],
                "due_date": str(r[10]) if r[10] is not None else None,
                "source": r[11], "last_extracted_at": r[12],
                "status": r[13], "notes": r[14],
                "has_user_edits": bool(r[15]), "last_user_edit_at": r[16],
                "accounting_match_status": r[17], "payment_status": r[18],
                "exact_status": r[19],
                "matched_vendor_code": r[20], "matched_invoice_ref": r[21],
                "matched_at": r[22], "match_confidence": r[23],
                "is_deleted": bool(r[24]), "created_at": r[25], "updated_at": r[26],
                "line_items": line_items,
                "line_item_count": len(line_items) or r[27],
                "zoho_ticket_id": r[28],
                "ticket_subject": r[29],
                "ticket_created_time": r[30],
                "attachment_file_name": r[31],
            })
        return items, total, summary

    @staticmethod
    def get_reminder(db: Session, reminder_id: UUID) -> Optional[Dict[str, Any]]:
        reminder = db.query(InvoiceReminder).filter(
            InvoiceReminder.reminder_id == reminder_id,
            InvoiceReminder.is_deleted == False,  # noqa: E712
        ).first()
        if not reminder:
            return None

        line_items = []
        for li in reminder.line_items:
            line_items.append({
                "line_item_id": li.line_item_id,
                "reminder_id": li.reminder_id,
                "invoice_number": li.invoice_number,
                "amount": float(li.amount) if li.amount is not None else None,
                "due_date": str(li.due_date) if li.due_date is not None else None,
                "description": li.description,
                "source": li.source,
                "created_at": li.created_at,
            })

        return {
            "reminder_id": reminder.reminder_id,
            "attachment_id": reminder.attachment_id,
            "ticket_id": reminder.ticket_id,
            "document_type": reminder.document_type,
            "received_date": reminder.received_date,
            "creditor": reminder.creditor,
            "intended_entity": reminder.intended_entity,
            "intended_entity_id": reminder.intended_entity_id,
            "total_amount": float(reminder.total_amount) if reminder.total_amount is not None else None,
            "currency": reminder.currency,
            "due_date": str(reminder.due_date) if reminder.due_date is not None else None,
            "source": reminder.source,
            "last_extracted_at": reminder.last_extracted_at,
            "status": reminder.status,
            "notes": reminder.notes,
            "has_user_edits": bool(reminder.has_user_edits),
            "last_user_edit_at": reminder.last_user_edit_at,
            "accounting_match_status": reminder.accounting_match_status,
            "payment_status": reminder.payment_status,
            "exact_status": reminder.exact_status,
            "matched_vendor_code": reminder.matched_vendor_code,
            "matched_invoice_ref": reminder.matched_invoice_ref,
            "matched_at": reminder.matched_at,
            "match_confidence": reminder.match_confidence,
            "is_deleted": bool(reminder.is_deleted),
            "created_at": reminder.created_at,
            "updated_at": reminder.updated_at,
            "line_items": line_items,
            "line_item_count": len(line_items),
            "zoho_ticket_id": reminder.ticket.zoho_ticket_id if reminder.ticket else None,
            "ticket_subject": reminder.ticket.subject if reminder.ticket else None,
            "ticket_created_time": reminder.ticket.zoho_created_time if reminder.ticket else None,
            "attachment_file_name": reminder.attachment.original_file_name if reminder.attachment else None,
        }

    @staticmethod
    def get_reminders_by_invoice(
        db: Session,
        status_filter: Optional[str] = None,
        limit: int = 500,
        offset: int = 0,
    ) -> Tuple[List[Dict[str, Any]], int]:
        """Aggregate reminders by logical invoice (invoice_number, intended_entity, creditor). Returns reminder_count and received_dates per group."""
        base_where = """
            r.DocumentType IN ('reminder','statement') AND r.IsDeleted = 0
        """
        params: Dict[str, Any] = {}
        if status_filter:
            base_where += " AND r.Status = :status"
            params["status"] = status_filter

        rows = db.execute(text(f"""
            SELECT
                li.InvoiceNumber AS invoice_number,
                r.IntendedEntity AS intended_entity,
                r.Creditor AS creditor,
                r.ReminderId AS reminder_id,
                COALESCE(r.ReceivedDate, r.CreatedAt) AS received_date,
                li.Amount AS line_amount
            FROM invoices.Reminders r
            INNER JOIN invoices.ReminderLineItems li ON li.ReminderId = r.ReminderId
            WHERE {base_where}
            ORDER BY li.InvoiceNumber, r.IntendedEntity, r.Creditor
        """), params).fetchall()

        key_to_count: Dict[Tuple[Optional[str], Optional[str], Optional[str]], int] = {}
        key_to_dates: Dict[Tuple[Optional[str], Optional[str], Optional[str]], List[str]] = {}
        key_to_amount: Dict[Tuple[Optional[str], Optional[str], Optional[str]], float] = {}
        seen_reminder_per_key: Dict[Tuple[Optional[str], Optional[str], Optional[str]], set] = {}

        for r in rows:
            inv_num = r[0] if r[0] else None
            intended = r[1] if r[1] else None
            cred = r[2] if r[2] else None
            reminder_id = r[3]
            recv = r[4]
            line_amount = r[5]
            key = (inv_num, intended, cred)
            if key not in seen_reminder_per_key:
                seen_reminder_per_key[key] = set()
                key_to_count[key] = 0
                key_to_dates[key] = []
                key_to_amount[key] = 0.0
            if reminder_id not in seen_reminder_per_key[key]:
                seen_reminder_per_key[key].add(reminder_id)
                key_to_count[key] += 1
            if line_amount is not None:
                key_to_amount[key] += float(line_amount)
            if recv:
                dt_str = recv.isoformat() if hasattr(recv, "isoformat") else str(recv)
                if dt_str not in key_to_dates[key]:
                    key_to_dates[key].append(dt_str)

        keys_sorted = sorted(key_to_count.keys(), key=lambda k: (k[0] or "", k[1] or "", k[2] or ""))
        total = len(keys_sorted)
        keys_page = keys_sorted[offset : offset + limit]
        items = []
        for k in keys_page:
            items.append({
                "invoice_number": k[0],
                "intended_entity": k[1],
                "creditor": k[2],
                "reminder_count": key_to_count[k],
                "received_dates": sorted(key_to_dates[k]),
                "total_amount": key_to_amount.get(k, 0.0),
            })
        return items, total

    @staticmethod
    def create_reminder(db: Session, data: Dict[str, Any]) -> Dict[str, Any]:
        intended_entity_id = InvoiceService._resolve_intended_entity_id(
            db, data.get("intended_entity"),
        )

        reminder = InvoiceReminder(
            document_type=data["document_type"],
            received_date=data.get("received_date"),
            creditor=data.get("creditor"),
            intended_entity=data.get("intended_entity"),
            intended_entity_id=intended_entity_id,
            total_amount=data.get("total_amount"),
            currency=data.get("currency", "EUR"),
            due_date=date.fromisoformat(data["due_date"]) if data.get("due_date") else None,
            notes=data.get("notes"),
            source="manual",
            status="open",
        )
        db.add(reminder)
        db.flush()

        for li_data in data.get("line_items", []):
            li = InvoiceReminderLineItem(
                reminder_id=reminder.reminder_id,
                invoice_number=li_data.get("invoice_number"),
                amount=li_data.get("amount"),
                due_date=date.fromisoformat(li_data["due_date"]) if li_data.get("due_date") else None,
                description=li_data.get("description"),
                source="manual",
            )
            db.add(li)

        db.commit()
        db.refresh(reminder)
        return InvoiceService.get_reminder(db, reminder.reminder_id)

    @staticmethod
    def update_reminder(
        db: Session, reminder_id: UUID, updates: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        reminder = db.query(InvoiceReminder).filter(
            InvoiceReminder.reminder_id == reminder_id,
            InvoiceReminder.is_deleted == False,  # noqa: E712
        ).first()
        if not reminder:
            return None

        doc_layer_fields = {"creditor", "received_date", "due_date", "total_amount", "currency"}
        touched_doc = False
        now = datetime.now(timezone.utc)

        for field, value in updates.items():
            if field == "intended_entity":
                reminder.intended_entity = value
                reminder.intended_entity_id = InvoiceService._resolve_intended_entity_id(db, value)
            elif field == "due_date":
                reminder.due_date = date.fromisoformat(value) if value else None
                touched_doc = True
            elif hasattr(reminder, field):
                setattr(reminder, field, value)
                if field in doc_layer_fields:
                    touched_doc = True

        if touched_doc:
            reminder.has_user_edits = True
            reminder.last_user_edit_at = now

        reminder.updated_at = now
        db.commit()
        db.refresh(reminder)
        return InvoiceService.get_reminder(db, reminder.reminder_id)

    @staticmethod
    def soft_delete_reminder(db: Session, reminder_id: UUID, user_id: Optional[str] = None) -> bool:
        reminder = db.query(InvoiceReminder).filter(
            InvoiceReminder.reminder_id == reminder_id,
            InvoiceReminder.is_deleted == False,  # noqa: E712
        ).first()
        if not reminder:
            return False
        now = datetime.now(timezone.utc)
        reminder.is_deleted = True
        reminder.deleted_at = now
        reminder.deleted_by = user_id
        reminder.updated_at = now
        db.commit()
        return True

    @staticmethod
    def add_reminder_line_item(db: Session, reminder_id: UUID, data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        reminder = db.query(InvoiceReminder).filter(
            InvoiceReminder.reminder_id == reminder_id,
            InvoiceReminder.is_deleted == False,  # noqa: E712
        ).first()
        if not reminder:
            return None

        li = InvoiceReminderLineItem(
            reminder_id=reminder_id,
            invoice_number=data.get("invoice_number"),
            amount=data.get("amount"),
            due_date=date.fromisoformat(data["due_date"]) if data.get("due_date") else None,
            description=data.get("description"),
            source="manual",
        )
        db.add(li)
        db.commit()
        db.refresh(li)
        return {
            "line_item_id": li.line_item_id,
            "reminder_id": li.reminder_id,
            "invoice_number": li.invoice_number,
            "amount": float(li.amount) if li.amount is not None else None,
            "due_date": str(li.due_date) if li.due_date is not None else None,
            "description": li.description,
            "source": li.source,
            "created_at": li.created_at,
        }

    @staticmethod
    def update_reminder_line_item(db: Session, line_item_id: UUID, data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        li = db.query(InvoiceReminderLineItem).filter(
            InvoiceReminderLineItem.line_item_id == line_item_id,
        ).first()
        if not li:
            return None

        for field, value in data.items():
            if field == "due_date":
                li.due_date = date.fromisoformat(value) if value else None
            elif hasattr(li, field):
                setattr(li, field, value)

        db.commit()
        db.refresh(li)
        return {
            "line_item_id": li.line_item_id,
            "reminder_id": li.reminder_id,
            "invoice_number": li.invoice_number,
            "amount": float(li.amount) if li.amount is not None else None,
            "due_date": str(li.due_date) if li.due_date is not None else None,
            "description": li.description,
            "source": li.source,
            "created_at": li.created_at,
        }

    @staticmethod
    def delete_reminder_line_item(db: Session, line_item_id: UUID) -> bool:
        li = db.query(InvoiceReminderLineItem).filter(
            InvoiceReminderLineItem.line_item_id == line_item_id,
        ).first()
        if not li:
            return False
        db.delete(li)
        db.commit()
        return True
