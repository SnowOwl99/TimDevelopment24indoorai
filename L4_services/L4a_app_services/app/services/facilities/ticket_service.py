"""Facilities ticketing service."""
import calendar
import base64
import binascii
from dataclasses import dataclass
import re
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
from uuid import UUID, uuid4

from sqlalchemy.orm import Session, joinedload

from app.integrations.blob_storage import (
    get_blob_storage_service,
)
from app.models.database.facilities_matrix import MatrixRule, VenueResponderAssignment
from app.models.database.facilities_ticket import (
    Ticket,
    TicketComplication,
    TicketEvent,
    TicketInfoRequest,
    TicketInfoRequestAttachment,
    TicketIssueAttachment,
    TicketMaterialOrder,
    TicketMessage,
    TicketRequirementAnswer,
)
from app.models.database.facilities_media import MediaAsset
from app.models.database.venue import VenueManager
from app.models.schemas.facilities_ticket import (
    TicketApproveRequest,
    TicketCreateRequest,
    TicketIssueAttachmentResponse,
    TicketInfoRequestAttachmentResponse,
    TicketInfoRequestAnswerRequest,
    TicketInfoRequestCreateRequest,
    TicketInfoRequestResponse,
    TicketMessageCreateRequest,
    TicketMessageResponse,
    TicketRejectRequest,
    TicketResponse,
    TicketSelectedAnswerResponse,
    TicketTimelineItemResponse,
    MaterialOrderResponse,
    TicketTimelineResponse,
    TicketUpdateRequest,
)


IMPACT_TO_URGENCY = {
    "laag": "low",
    "midden": "medium",
    "hoog": "high",
    "critical": "critical",
}

RESOLVER_TO_QUEUE = {
    "intern_td": "internal_td_queue",
    "extern_expert": "external_expert_queue",
}

IMPACT_ORDER = {
    "laag": 0,
    "midden": 1,
    "hoog": 2,
    "critical": 3,
}

MAX_INFO_ATTACHMENT_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB
ALLOWED_INFO_ATTACHMENT_CONTENT_TYPES = {
    "application/msword",
    "application/pdf",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "image/gif",
    "image/jpeg",
    "image/png",
    "image/webp",
    "text/plain",
}
ALLOWED_ISSUE_ATTACHMENT_CONTENT_TYPES = {
    "image/gif",
    "image/jpeg",
    "image/png",
    "image/webp",
}


@dataclass
class TicketAttachmentContent:
    chunks: object
    status_code: int
    content_length: int
    content_type: str
    original_file_name: str
    content_range: Optional[str] = None
    etag: Optional[str] = None
    last_modified: Optional[datetime] = None


class FacilitiesTicketService:
    """Service for facilities ticket create/list operations."""

    @staticmethod
    def _add_working_days(start: datetime, work_days: int) -> datetime:
        remaining = max(0, work_days)
        cursor = start
        while remaining > 0:
            cursor = cursor + timedelta(days=1)
            if cursor.weekday() < 5:  # Monday-Friday
                remaining -= 1
        return cursor

    @staticmethod
    def _add_calendar_month(start: datetime) -> datetime:
        target_year = start.year + (1 if start.month == 12 else 0)
        target_month = 1 if start.month == 12 else start.month + 1
        last_day = calendar.monthrange(target_year, target_month)[1]
        target_day = min(start.day, last_day)
        return start.replace(year=target_year, month=target_month, day=target_day)

    @staticmethod
    def _compute_sla_due_at(created_at: datetime, urgency: str) -> datetime:
        normalized = (urgency or "medium").lower()
        if normalized == "critical":
            return created_at + timedelta(hours=8)
        if normalized == "high":
            return created_at + timedelta(hours=24)
        if normalized == "medium":
            return FacilitiesTicketService._add_working_days(created_at, 5)
        return FacilitiesTicketService._add_calendar_month(created_at)

    @staticmethod
    def _to_selected_answer_response(
        selected: TicketRequirementAnswer,
    ) -> TicketSelectedAnswerResponse:
        payload = {
            "ticket_requirement_answer_id": selected.ticket_requirement_answer_id,
            "matrix_rule_id": selected.matrix_rule_id,
            "requirement_key": selected.requirement_key,
            "requirement_question_snapshot": selected.requirement_question_snapshot,
            "answer_key": selected.answer_key,
            "answer_label_snapshot": selected.answer_label_snapshot,
            "pop_up_tip": selected.pop_up_tip,
            "impact_level": selected.impact_level,
            "resolver_type": selected.resolver_type,
            "sort_order": selected.sort_order,
            "created_at": selected.created_at,
        }
        return TicketSelectedAnswerResponse.model_validate(payload)

    @staticmethod
    def _to_response(ticket: Ticket) -> TicketResponse:
        complication_types = sorted(
            {
                c.complication_type
                for c in (ticket.complications or [])
                if isinstance(c.complication_type, str) and c.complication_type.strip()
            }
        )
        selected_answers_sorted = sorted(
            ticket.selected_answers or [],
            key=lambda row: (row.sort_order, row.created_at),
        )
        issue_attachments_sorted = sorted(
            ticket.issue_attachments or [],
            key=lambda row: row.uploaded_at or datetime.min.replace(tzinfo=timezone.utc),
        )
        payload = {
            "ticket_id": ticket.ticket_id,
            "venue_id": ticket.venue_id,
            "matrix_rule_id": ticket.matrix_rule_id,
            "category_key": ticket.category_key,
            "sub_category_key": ticket.sub_category_key,
            "requirement_key": ticket.requirement_key,
            "answer_key": ticket.answer_key,
            "category_label_snapshot": ticket.category_label_snapshot,
            "sub_category_label_snapshot": ticket.sub_category_label_snapshot,
            "requirement_question_snapshot": ticket.requirement_question_snapshot,
            "answer_label_snapshot": ticket.answer_label_snapshot,
            "description": ticket.description,
            "review_notes": ticket.review_notes,
            "status": ticket.status,
            "urgency": ticket.urgency,
            "auto_assignment_queue": ticket.auto_assignment_queue,
            "assigned_to_user_id": ticket.assigned_to_user_id,
            "assigned_to_display_name": (
                ticket.assigned_to_user.display_name if ticket.assigned_to_user is not None else None
            ),
            "assigned_to_email": (
                ticket.assigned_to_user.email if ticket.assigned_to_user is not None else None
            ),
            "requested_by_user_id": ticket.requested_by_user_id,
            "requested_by_display_name": (
                ticket.requested_by_user.display_name if ticket.requested_by_user is not None else None
            ),
            "requested_by_email": (
                ticket.requested_by_user.email if ticket.requested_by_user is not None else None
            ),
            "venue_name": ticket.venue.name if ticket.venue is not None else None,
            "planned_for_date": getattr(ticket, "planned_for_date", None),
            "has_materials_ordered": bool(getattr(ticket, "has_materials_ordered", False)),
            "has_complication": bool(getattr(ticket, "has_complication", False)),
            "latest_material_delivery_date": getattr(ticket, "latest_material_delivery_date", None),
            "complication_types": complication_types,
            "selected_answers": [
                FacilitiesTicketService._to_selected_answer_response(selected)
                for selected in selected_answers_sorted
            ],
            "issue_attachments": [
                FacilitiesTicketService._to_issue_attachment_response(attachment)
                for attachment in issue_attachments_sorted
            ],
            "sla_due_at": (
                ticket.sla_due_at
                or FacilitiesTicketService._compute_sla_due_at(
                    (
                        ticket.created_at
                        if ticket.created_at is not None and ticket.created_at.tzinfo is not None
                        else (ticket.created_at or datetime.now(timezone.utc)).replace(tzinfo=timezone.utc)
                    ),
                    ticket.urgency,
                )
            ),
            "closed_at": ticket.closed_at,
            "vm_approved_at": getattr(ticket, "vm_approved_at", None),
            "vm_approved_by_user_id": getattr(ticket, "vm_approved_by_user_id", None),
            "vm_review_outcome": getattr(ticket, "vm_review_outcome", None),
            "vm_review_note": getattr(ticket, "vm_review_note", None),
            "rm_approved_at": getattr(ticket, "rm_approved_at", None),
            "rm_approved_by_user_id": getattr(ticket, "rm_approved_by_user_id", None),
            "created_at": ticket.created_at,
            "updated_at": ticket.updated_at,
        }
        return TicketResponse.model_validate(payload)

    @staticmethod
    def _to_message_response(message: TicketMessage) -> TicketMessageResponse:
        payload = {
            "message_id": message.message_id,
            "ticket_id": message.ticket_id,
            "author_user_id": message.author_user_id,
            "author_display_name": (
                message.author_user.display_name if message.author_user is not None else None
            ),
            "author_email": (
                message.author_user.email if message.author_user is not None else None
            ),
            "body": message.body,
            "visibility": message.visibility,
            "created_at": message.created_at,
            "edited_at": message.edited_at,
        }
        return TicketMessageResponse.model_validate(payload)

    @staticmethod
    def _decode_base64_payload(data: str) -> bytes:
        payload = data.strip()
        if not payload:
            raise ValueError("Attachment payload is empty")
        if payload.startswith("data:"):
            comma_index = payload.find(",")
            if comma_index < 0:
                raise ValueError("Attachment payload must be a valid data URL")
            payload = payload[comma_index + 1 :]
        payload = "".join(payload.split())
        try:
            raw = base64.b64decode(payload, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Attachment payload is not valid base64") from exc
        if not raw:
            raise ValueError("Attachment file is empty")
        if len(raw) > MAX_INFO_ATTACHMENT_SIZE_BYTES:
            raise ValueError(
                f"Attachment exceeds maximum size of {MAX_INFO_ATTACHMENT_SIZE_BYTES // (1024 * 1024)}MB"
            )
        return raw

    @staticmethod
    def _sanitize_file_name(file_name: str) -> str:
        cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", file_name.strip())
        cleaned = cleaned.strip("._")
        if not cleaned:
            cleaned = "attachment"
        return cleaned[:180]

    @staticmethod
    def _to_info_request_attachment_response(
        attachment: TicketInfoRequestAttachment,
    ) -> TicketInfoRequestAttachmentResponse:
        payload = {
            "attachment_id": attachment.attachment_id,
            "info_request_id": attachment.info_request_id,
            "ticket_id": attachment.ticket_id,
            "attachment_scope": attachment.attachment_scope,
            "blob_path": attachment.blob_path,
            "original_file_name": attachment.original_file_name,
            "content_type": attachment.content_type,
            "file_size_bytes": attachment.file_size_bytes,
            "uploaded_by_user_id": attachment.uploaded_by_user_id,
            "uploaded_by_display_name": (
                attachment.uploaded_by_user.display_name
                if attachment.uploaded_by_user is not None
                else None
            ),
            "uploaded_by_email": (
                attachment.uploaded_by_user.email
                if attachment.uploaded_by_user is not None
                else None
            ),
            "uploaded_at": attachment.uploaded_at,
            "access_url": None,
        }
        return TicketInfoRequestAttachmentResponse.model_validate(payload)

    @staticmethod
    def _to_issue_attachment_response(
        attachment: TicketIssueAttachment,
    ) -> TicketIssueAttachmentResponse:
        payload = {
            "attachment_id": attachment.attachment_id,
            "ticket_id": attachment.ticket_id,
            "blob_path": attachment.blob_path,
            "original_file_name": attachment.original_file_name,
            "content_type": attachment.content_type,
            "file_size_bytes": attachment.file_size_bytes,
            "uploaded_by_user_id": attachment.uploaded_by_user_id,
            "uploaded_by_display_name": (
                attachment.uploaded_by_user.display_name
                if attachment.uploaded_by_user is not None
                else None
            ),
            "uploaded_by_email": (
                attachment.uploaded_by_user.email
                if attachment.uploaded_by_user is not None
                else None
            ),
            "uploaded_at": attachment.uploaded_at,
            "access_url": None,
        }
        return TicketIssueAttachmentResponse.model_validate(payload)

    @staticmethod
    def _resolve_and_validate_media_assets(
        db: Session,
        media_asset_ids: list[UUID],
        ticket_venue_id: UUID,
        acting_user_id: UUID,
    ) -> list[MediaAsset]:
        """Resolve media assets by IDs and validate ownership/venue scope."""
        if not media_asset_ids:
            return []
        
        media_assets = (
            db.query(MediaAsset)
            .filter(MediaAsset.media_asset_id.in_(media_asset_ids))
            .all()
        )
        
        media_asset_by_id = {asset.media_asset_id: asset for asset in media_assets}
        missing_ids = [aid for aid in media_asset_ids if aid not in media_asset_by_id]
        if missing_ids:
            raise ValueError(f"Media assets not found: {missing_ids}")
        
        # Validate venue and ownership
        for asset in media_assets:
            if asset.venue_id != ticket_venue_id:
                raise ValueError(
                    f"Media asset {asset.media_asset_id} belongs to different venue"
                )
            if asset.created_by_user_id != acting_user_id:
                raise ValueError(
                    f"Media asset {asset.media_asset_id} created by different user"
                )
        
        return media_assets

    @staticmethod
    def _store_ticket_issue_attachment(
        db: Session,
        ticket_id: UUID,
        acting_user_id: UUID,
        attachment_input: object | None,
    ) -> Optional[TicketIssueAttachment]:
        if attachment_input is None:
            return None

        file_name_raw = str(getattr(attachment_input, "file_name", "")).strip()
        file_data_base64 = str(getattr(attachment_input, "file_data_base64", "")).strip()
        if not file_name_raw:
            raise ValueError("Issue attachment file_name is required")
        if not file_data_base64:
            raise ValueError("Issue attachment file_data_base64 is required")

        content_type_raw = getattr(attachment_input, "content_type", None)
        content_type = (
            str(content_type_raw).strip().lower()
            if isinstance(content_type_raw, str) and content_type_raw.strip()
            else None
        )
        if content_type is not None and content_type not in ALLOWED_ISSUE_ATTACHMENT_CONTENT_TYPES:
            raise ValueError(
                "Issue attachment content_type is not allowed. Supported formats: image/jpeg, image/png, image/webp, image/gif."
            )

        file_bytes = FacilitiesTicketService._decode_base64_payload(file_data_base64)
        file_name = FacilitiesTicketService._sanitize_file_name(file_name_raw)

        blob_service = get_blob_storage_service(required=True)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        blob_path = f"tickets/{ticket_id}/issue/{timestamp}__{uuid4()}__{file_name}"
        blob_service.upload_bytes(
            blob_path=blob_path,
            content=file_bytes,
            content_type=content_type,
        )

        attachment = TicketIssueAttachment(
            ticket_id=ticket_id,
            blob_path=blob_path,
            original_file_name=file_name_raw[:255],
            content_type=content_type,
            file_size_bytes=len(file_bytes),
            uploaded_by_user_id=acting_user_id,
        )
        db.add(attachment)
        db.flush()
        return attachment

    @staticmethod
    def _store_info_request_attachment(
        db: Session,
        ticket_id: UUID,
        info_request_id: UUID,
        attachment_scope: str,
        acting_user_id: UUID,
        attachment_input: object | None,
    ) -> Optional[TicketInfoRequestAttachment]:
        if attachment_input is None:
            return None

        file_name_raw = str(getattr(attachment_input, "file_name", "")).strip()
        file_data_base64 = str(getattr(attachment_input, "file_data_base64", "")).strip()
        if not file_name_raw:
            raise ValueError("Attachment file_name is required")
        if not file_data_base64:
            raise ValueError("Attachment file_data_base64 is required")

        content_type_raw = getattr(attachment_input, "content_type", None)
        content_type = (
            str(content_type_raw).strip().lower()
            if isinstance(content_type_raw, str) and content_type_raw.strip()
            else None
        )
        if content_type is not None and not (
            content_type.startswith("image/")
            or content_type in ALLOWED_INFO_ATTACHMENT_CONTENT_TYPES
        ):
            raise ValueError(
                "Attachment content_type is not allowed. Use an image or supported document type."
            )

        file_bytes = FacilitiesTicketService._decode_base64_payload(file_data_base64)
        file_name = FacilitiesTicketService._sanitize_file_name(file_name_raw)

        blob_service = get_blob_storage_service(required=True)
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        blob_path = (
            f"tickets/{ticket_id}/info-requests/{info_request_id}/"
            f"{attachment_scope}/{timestamp}__{uuid4()}__{file_name}"
        )
        blob_service.upload_bytes(
            blob_path=blob_path,
            content=file_bytes,
            content_type=content_type,
        )

        attachment = TicketInfoRequestAttachment(
            info_request_id=info_request_id,
            ticket_id=ticket_id,
            attachment_scope=attachment_scope,
            blob_path=blob_path,
            original_file_name=file_name_raw[:255],
            content_type=content_type,
            file_size_bytes=len(file_bytes),
            uploaded_by_user_id=acting_user_id,
        )
        db.add(attachment)
        db.flush()
        return attachment

    @staticmethod
    def _to_info_request_response(info_request: TicketInfoRequest) -> TicketInfoRequestResponse:
        attachments_sorted = sorted(
            info_request.attachments or [],
            key=lambda a: a.uploaded_at or datetime.min.replace(tzinfo=timezone.utc),
        )
        payload = {
            "info_request_id": info_request.info_request_id,
            "ticket_id": info_request.ticket_id,
            "requested_by_user_id": info_request.requested_by_user_id,
            "requested_by_display_name": (
                info_request.requested_by_user.display_name
                if info_request.requested_by_user is not None
                else None
            ),
            "requested_by_email": (
                info_request.requested_by_user.email
                if info_request.requested_by_user is not None
                else None
            ),
            "target_user_id": info_request.target_user_id,
            "target_user_display_name": (
                info_request.target_user.display_name
                if info_request.target_user is not None
                else None
            ),
            "target_user_email": (
                info_request.target_user.email
                if info_request.target_user is not None
                else None
            ),
            "question": info_request.question,
            "status": info_request.status,
            "answer_text": info_request.answer_text,
            "answered_by_user_id": info_request.answered_by_user_id,
            "answered_by_display_name": (
                info_request.answered_by_user.display_name
                if info_request.answered_by_user is not None
                else None
            ),
            "answered_by_email": (
                info_request.answered_by_user.email
                if info_request.answered_by_user is not None
                else None
            ),
            "requested_at": info_request.requested_at,
            "answered_at": info_request.answered_at,
            "closed_at": info_request.closed_at,
            "attachments": [
                FacilitiesTicketService._to_info_request_attachment_response(attachment)
                for attachment in attachments_sorted
            ],
        }
        return TicketInfoRequestResponse.model_validate(payload)

    @staticmethod
    def _event_title(event_type: str, from_value: Optional[str], to_value: Optional[str]) -> str:
        if event_type == "created":
            return "Ticket created"
        if event_type == "status_changed":
            if from_value and to_value:
                return f"Status changed: {from_value} -> {to_value}"
            return "Status changed"
        if event_type == "assignment_changed":
            return "Assignee updated"
        if event_type == "planned_date_set":
            return "Planned date updated"
        if event_type == "material_ordered":
            return "Materials ordered"
        if event_type == "complication_added":
            return "Complication logged"
        if event_type == "vm_approved":
            return "VM approved ticket"
        if event_type == "rm_approved":
            return "RM/CM approved ticket"
        if event_type == "approval_rejected":
            return "Approval rejected"
        if event_type == "info_requested":
            return "More information requested"
        if event_type == "info_answered":
            return "Information request answered"
        if event_type == "message_added":
            return "Thread message added"
        return event_type.replace("_", " ").title()

    @staticmethod
    def _impact_rank(impact_level: str) -> int:
        return IMPACT_ORDER.get(impact_level, IMPACT_ORDER["midden"])

    @staticmethod
    def _truncate_snapshot(value: str, max_length: int) -> str:
        normalized = value.strip()
        if len(normalized) <= max_length:
            return normalized
        if max_length <= 3:
            return normalized[:max_length]
        return f"{normalized[: max_length - 3].rstrip()}..."

    @staticmethod
    def list_tickets(
        db: Session,
        accessible_venue_ids: list[UUID],
        venue_id: Optional[UUID] = None,
        status: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[TicketResponse], int]:
        query = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.requested_by_user),
                joinedload(Ticket.assigned_to_user),
                joinedload(Ticket.complications),
                joinedload(Ticket.material_orders),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.issue_attachments).joinedload(
                    TicketIssueAttachment.uploaded_by_user
                ),
            )
            .filter(Ticket.venue_id.in_(accessible_venue_ids))
        )
        if venue_id is not None:
            query = query.filter(Ticket.venue_id == venue_id)
        if status is not None:
            query = query.filter(Ticket.status == status)

        total = query.count()
        rows = (
            query.order_by(Ticket.created_at.desc(), Ticket.ticket_id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return [FacilitiesTicketService._to_response(row) for row in rows], total

    @staticmethod
    def create_ticket(
        db: Session,
        body: TicketCreateRequest,
        requested_by_user_id: UUID,
    ) -> TicketResponse:
        selected_rule_ids: list[UUID] = []
        if body.matrix_rule_id is not None:
            selected_rule_ids.append(body.matrix_rule_id)
        selected_rule_ids.extend(body.matrix_rule_ids or [])

        deduped_rule_ids: list[UUID] = []
        seen_rule_ids: set[UUID] = set()
        for matrix_rule_id in selected_rule_ids:
            if matrix_rule_id in seen_rule_ids:
                continue
            deduped_rule_ids.append(matrix_rule_id)
            seen_rule_ids.add(matrix_rule_id)

        if not deduped_rule_ids:
            raise ValueError("At least one matrix rule selection is required")

        matrix_rules = (
            db.query(MatrixRule)
            .filter(
                MatrixRule.matrix_rule_id.in_(deduped_rule_ids),
                MatrixRule.is_active == True,  # noqa: E712
            )
            .all()
        )
        matrix_rule_by_id = {row.matrix_rule_id: row for row in matrix_rules}
        if len(matrix_rule_by_id) != len(deduped_rule_ids):
            missing = [rule_id for rule_id in deduped_rule_ids if rule_id not in matrix_rule_by_id]
            raise ValueError(f"Matrix rule not found or inactive: {missing[0]}")

        ordered_rules = [matrix_rule_by_id[rule_id] for rule_id in deduped_rule_ids]
        category_keys = {rule.category_key for rule in ordered_rules}
        sub_category_keys = {rule.sub_category_key for rule in ordered_rules}
        if len(category_keys) != 1 or len(sub_category_keys) != 1:
            raise ValueError(
                "All selected matrix answers must belong to the same category and subcategory"
            )

        requirement_keys = [rule.requirement_key for rule in ordered_rules]
        if len(set(requirement_keys)) != len(requirement_keys):
            raise ValueError("Only one answer per requirement can be selected")

        active_requirement_rows = (
            db.query(MatrixRule.requirement_key)
            .filter(
                MatrixRule.is_active == True,  # noqa: E712
                MatrixRule.category_key == ordered_rules[0].category_key,
                MatrixRule.sub_category_key == ordered_rules[0].sub_category_key,
            )
            .distinct()
            .all()
        )
        active_requirement_keys = {
            row[0]
            for row in active_requirement_rows
            if isinstance(row[0], str) and row[0].strip()
        }
        missing_requirement_keys = sorted(active_requirement_keys.difference(set(requirement_keys)))
        if missing_requirement_keys:
            raise ValueError(
                "All requirements must be answered before creating the ticket. "
                f"Missing requirement keys: {', '.join(missing_requirement_keys)}"
            )

        primary_rule = sorted(
            ordered_rules,
            key=lambda rule: (
                -FacilitiesTicketService._impact_rank(rule.impact_level),
                rule.sort_order,
                rule.requirement_question.lower(),
                rule.answer_label.lower(),
            ),
        )[0]
        strongest_impact = sorted(
            ordered_rules,
            key=lambda rule: FacilitiesTicketService._impact_rank(rule.impact_level),
            reverse=True,
        )[0].impact_level
        urgency = IMPACT_TO_URGENCY.get(strongest_impact, "medium")

        has_external_expert = any(rule.resolver_type == "extern_expert" for rule in ordered_rules)
        auto_assignment_queue = (
            "external_expert_queue" if has_external_expert else "internal_td_queue"
        )

        assigned_to_user_id = None
        if auto_assignment_queue == "internal_td_queue":
            assignment = (
                db.query(VenueResponderAssignment)
                .filter(
                    VenueResponderAssignment.venue_id == body.venue_id,
                    VenueResponderAssignment.resolver_queue == auto_assignment_queue,
                    VenueResponderAssignment.is_active == True,  # noqa: E712
                )
                .order_by(
                    VenueResponderAssignment.priority.asc(),
                    VenueResponderAssignment.created_at.asc(),
                )
                .first()
            )
            if assignment is not None:
                assigned_to_user_id = assignment.responder_user_id
        initial_status = "assigned" if assigned_to_user_id is not None else "unassigned"

        if len(ordered_rules) == 1:
            requirement_key = primary_rule.requirement_key
            answer_key = primary_rule.answer_key
            requirement_question_snapshot = primary_rule.requirement_question
            answer_label_snapshot = primary_rule.answer_label
        else:
            requirement_key = "__multi__"
            answer_key = "__multi__"
            requirement_question_snapshot = FacilitiesTicketService._truncate_snapshot(
                f"[{len(ordered_rules)} requirements] {primary_rule.requirement_question}",
                500,
            )
            answer_label_snapshot = FacilitiesTicketService._truncate_snapshot(
                f"[{len(ordered_rules)} answers] {primary_rule.answer_label}",
                300,
            )

        ticket = Ticket(
            venue_id=body.venue_id,
            matrix_rule_id=primary_rule.matrix_rule_id,
            category_key=primary_rule.category_key,
            sub_category_key=primary_rule.sub_category_key,
            requirement_key=requirement_key,
            answer_key=answer_key,
            category_label_snapshot=primary_rule.category_label,
            sub_category_label_snapshot=primary_rule.sub_category_label,
            requirement_question_snapshot=requirement_question_snapshot,
            answer_label_snapshot=answer_label_snapshot,
            description=body.description.strip(),
            review_notes=None,
            status=initial_status,
            urgency=urgency,
            auto_assignment_queue=auto_assignment_queue,
            assigned_to_user_id=assigned_to_user_id,
            requested_by_user_id=requested_by_user_id,
            planned_for_date=None,
            has_materials_ordered=False,
            has_complication=False,
            latest_material_delivery_date=None,
            sla_due_at=FacilitiesTicketService._compute_sla_due_at(datetime.now(timezone.utc), urgency),
            closed_at=None,
        )
        db.add(ticket)
        db.flush()
        for issue_attachment in body.issue_attachments or []:
            FacilitiesTicketService._store_ticket_issue_attachment(
                db=db,
                ticket_id=ticket.ticket_id,
                acting_user_id=requested_by_user_id,
                attachment_input=issue_attachment,
            )
        
        # Process media_asset_ids
        if body.media_asset_ids:
            media_assets = FacilitiesTicketService._resolve_and_validate_media_assets(
                db=db,
                media_asset_ids=body.media_asset_ids,
                ticket_venue_id=ticket.venue_id,
                acting_user_id=requested_by_user_id,
            )
            for asset in media_assets:
                # Create TicketIssueAttachment from MediaAsset
                attachment = TicketIssueAttachment(
                    ticket_id=ticket.ticket_id,
                    blob_path=asset.original_blob_path,
                    original_file_name=asset.file_name,
                    content_type=asset.mime_type,
                    file_size_bytes=asset.size_bytes,
                    uploaded_by_user_id=requested_by_user_id,
                )
                db.add(attachment)
                # Update MediaAsset ownership
                asset.owner_type = "ticket_issue"
                asset.owner_id = ticket.ticket_id
            db.flush()

        selected_rules_for_storage = sorted(
            ordered_rules,
            key=lambda rule: (
                rule.requirement_question.lower(),
                rule.sort_order,
                rule.answer_label.lower(),
                str(rule.matrix_rule_id),
            ),
        )
        for index, matrix_rule in enumerate(selected_rules_for_storage):
            db.add(
                TicketRequirementAnswer(
                    ticket_id=ticket.ticket_id,
                    matrix_rule_id=matrix_rule.matrix_rule_id,
                    requirement_key=matrix_rule.requirement_key,
                    requirement_question_snapshot=matrix_rule.requirement_question,
                    answer_key=matrix_rule.answer_key,
                    answer_label_snapshot=matrix_rule.answer_label,
                    pop_up_tip=matrix_rule.pop_up_tip,
                    impact_level=matrix_rule.impact_level,
                    resolver_type=matrix_rule.resolver_type,
                    sort_order=index,
                )
            )

        event = TicketEvent(
            ticket_id=ticket.ticket_id,
            event_type="created",
            from_value=None,
            to_value=initial_status,
            note=(
                f"Ticket created ({len(selected_rules_for_storage)} requirement answer"
                f"{'' if len(selected_rules_for_storage) == 1 else 's'})"
            ),
            created_by_user_id=requested_by_user_id,
        )
        db.add(event)
        db.commit()
        hydrated = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.requested_by_user),
                joinedload(Ticket.assigned_to_user),
                joinedload(Ticket.complications),
                joinedload(Ticket.material_orders),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.issue_attachments).joinedload(
                    TicketIssueAttachment.uploaded_by_user
                ),
            )
            .filter(Ticket.ticket_id == ticket.ticket_id)
            .first()
        )
        if hydrated is None:
            raise ValueError("Ticket created but not retrievable")
        return FacilitiesTicketService._to_response(hydrated)

    @staticmethod
    def update_ticket(
        db: Session,
        ticket_id: UUID,
        body: TicketUpdateRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketResponse]:
        ticket = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.requested_by_user),
                joinedload(Ticket.assigned_to_user),
                joinedload(Ticket.complications),
                joinedload(Ticket.material_orders),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.issue_attachments).joinedload(
                    TicketIssueAttachment.uploaded_by_user
                ),
            )
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if not ticket:
            return None

        now_utc = datetime.now(timezone.utc)
        fields_set = set(getattr(body, "model_fields_set", set()))
        resolution_note_logged_in_status_event = False
        assignee_field_present = "assigned_to_user_id" in fields_set
        status_field_present = "status" in fields_set
        planned_date_field_present = "planned_for_date" in fields_set
        workflow_action_field_present = "workflow_action" in fields_set

        def is_assignee_actor() -> bool:
            return ticket.assigned_to_user_id is not None and ticket.assigned_to_user_id == acting_user_id

        def require_assignee_actor(action_label: str) -> None:
            if not is_assignee_actor():
                raise ValueError(f"Only the assigned facilities responder can {action_label}")

        def add_event(
            event_type: str,
            from_value: Optional[str] = None,
            to_value: Optional[str] = None,
            note: Optional[str] = None,
        ) -> None:
            db.add(
                TicketEvent(
                    ticket_id=ticket_id,
                    event_type=event_type,
                    from_value=from_value,
                    to_value=to_value,
                    note=note,
                    created_by_user_id=acting_user_id,
                )
            )

        def set_status(new_status: str, note: Optional[str] = None) -> None:
            nonlocal resolution_note_logged_in_status_event
            if ticket.status == new_status:
                return
            previous_status = ticket.status
            ticket.status = new_status
            ticket.closed_at = now_utc if new_status == "done" else None
            if new_status in ("unassigned", "assigned"):
                ticket.planned_for_date = None
            add_event(
                "status_changed",
                from_value=previous_status,
                to_value=new_status,
                note=note if new_status == "done" else None,
            )
            if new_status == "done" and note:
                ticket.review_notes = (ticket.review_notes + "\n" + note) if ticket.review_notes else note
                resolution_note_logged_in_status_event = True

        def set_planned_date(new_date: date, note: Optional[str] = None) -> None:
            old_date = ticket.planned_for_date.isoformat() if ticket.planned_for_date else None
            if ticket.planned_for_date == new_date:
                return
            ticket.planned_for_date = new_date
            add_event(
                "planned_date_set",
                from_value=old_date,
                to_value=new_date.isoformat(),
                note=note,
            )

        # Assignment updates can auto-sync status for non-terminal flow.
        if assignee_field_present and body.assigned_to_user_id != ticket.assigned_to_user_id:
            old_assignee = str(ticket.assigned_to_user_id) if ticket.assigned_to_user_id else None
            ticket.assigned_to_user_id = body.assigned_to_user_id
            add_event(
                "assignment_changed",
                from_value=old_assignee,
                to_value=str(body.assigned_to_user_id) if body.assigned_to_user_id is not None else None,
            )

            if ticket.status != "done":
                if ticket.assigned_to_user_id is None:
                    set_status("unassigned")
                elif ticket.status == "unassigned":
                    set_status("assigned")

        if status_field_present and body.status is not None and body.status != ticket.status:
            target_status = body.status
            if target_status == "unassigned":
                if ticket.assigned_to_user_id is not None:
                    raise ValueError("Cannot move to unassigned while an assignee is set")
                set_status("unassigned")
            elif target_status == "assigned":
                if ticket.assigned_to_user_id is None:
                    raise ValueError("Assigned status requires assigned_to_user_id")
                if ticket.status not in ("unassigned", "assigned"):
                    raise ValueError("Ticket can only move to assigned from unassigned")
                set_status("assigned")
            elif target_status == "planned":
                if ticket.assigned_to_user_id is None:
                    raise ValueError("Planned status requires an assignee")
                if ticket.status not in ("assigned", "planned"):
                    raise ValueError("Ticket can only move to planned from assigned")
                if body.planned_for_date is None:
                    raise ValueError("Moving to planned requires planned_for_date")
                require_assignee_actor("plan work")
                set_status("planned")
                set_planned_date(body.planned_for_date, note="Planned work date set")
            elif target_status == "done":
                if ticket.status != "planned":
                    raise ValueError("Ticket can only move to done from planned")
                require_assignee_actor("mark this ticket done")
                if ticket.planned_for_date is None:
                    raise ValueError("Planned tickets require planned_for_date before completion")
                set_status("done", note=body.resolution_note)

        if planned_date_field_present and body.planned_for_date is not None:
            if ticket.status != "planned":
                raise ValueError("planned_for_date can only be set while ticket status is planned")
            require_assignee_actor("set planned date")
            set_planned_date(body.planned_for_date)

        if workflow_action_field_present and body.workflow_action is not None:
            if ticket.status != "planned":
                raise ValueError("workflow_action can only be used while ticket status is planned")
            require_assignee_actor("log planned workflow actions")

            if body.workflow_action == "materials_ordered":
                if not body.material_order_confirmation_image_data_url:
                    raise ValueError("materials_ordered requires material_order_confirmation_image_data_url (order confirmation upload)")
                if not body.material_order_invoice_image_data_url:
                    raise ValueError("materials_ordered requires material_order_invoice_image_data_url (invoice upload)")
                if not body.material_order_details:
                    raise ValueError("materials_ordered requires material_order_details")
                if body.material_order_expected_delivery_date is None:
                    raise ValueError("materials_ordered requires material_order_expected_delivery_date")

                ticket.has_materials_ordered = True
                ticket.latest_material_delivery_date = body.material_order_expected_delivery_date
                db.add(
                    TicketMaterialOrder(
                        ticket_id=ticket_id,
                        order_confirmation_image_data_url=body.material_order_confirmation_image_data_url,
                        invoice_image_data_url=body.material_order_invoice_image_data_url,
                        order_details=body.material_order_details,
                        expected_delivery_date=body.material_order_expected_delivery_date,
                        created_by_user_id=acting_user_id,
                    )
                )
                add_event(
                    "material_ordered",
                    from_value=None,
                    to_value=body.material_order_expected_delivery_date.isoformat(),
                    note=body.material_order_details,
                )
                # Materials delays execution; ticket is taken out of planned until re-planned.
                set_status("assigned")
            elif body.workflow_action == "complication":
                if not body.complication_type:
                    raise ValueError("complication action requires complication_type")

                ticket.has_complication = True
                db.add(
                    TicketComplication(
                        ticket_id=ticket_id,
                        complication_type=body.complication_type,
                        note=body.complication_note,
                        created_by_user_id=acting_user_id,
                    )
                )
                add_event(
                    "complication_added",
                    from_value=None,
                    to_value=body.complication_type,
                    note=body.complication_note,
                )
                # Complications interrupt planned execution; explicit replanning is required.
                set_status("assigned")

        if body.urgency is not None and body.urgency != ticket.urgency:
            from_val = ticket.urgency
            ticket.urgency = body.urgency
            created_anchor = ticket.created_at or now_utc
            if created_anchor.tzinfo is None:
                created_anchor = created_anchor.replace(tzinfo=timezone.utc)
            ticket.sla_due_at = FacilitiesTicketService._compute_sla_due_at(created_anchor, ticket.urgency)
            add_event(
                "urgency_changed",
                from_value=from_val,
                to_value=body.urgency,
            )

        # Allow review/approval notes to be logged even when status remains "done".
        if body.resolution_note and not resolution_note_logged_in_status_event:
            ticket.review_notes = (ticket.review_notes + "\n" + body.resolution_note) if ticket.review_notes else body.resolution_note
            add_event("review_added", note=body.resolution_note)

        db.commit()
        hydrated = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.requested_by_user),
                joinedload(Ticket.assigned_to_user),
                joinedload(Ticket.complications),
                joinedload(Ticket.material_orders),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.issue_attachments).joinedload(
                    TicketIssueAttachment.uploaded_by_user
                ),
            )
            .filter(Ticket.ticket_id == ticket_id)
            .first()
        )
        if hydrated is None:
            return None
        return FacilitiesTicketService._to_response(hydrated)

    @staticmethod
    def list_ticket_messages(
        db: Session,
        ticket_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[list[TicketMessageResponse]]:
        default_ts = datetime.min.replace(tzinfo=timezone.utc)
        ticket = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.messages).joinedload(TicketMessage.author_user),
            )
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if ticket is None:
            return None
        messages = sorted(ticket.messages or [], key=lambda m: m.created_at or default_ts)
        return [FacilitiesTicketService._to_message_response(m) for m in messages]

    @staticmethod
    def create_ticket_message(
        db: Session,
        ticket_id: UUID,
        body: TicketMessageCreateRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketMessageResponse]:
        ticket = (
            db.query(Ticket)
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if ticket is None:
            return None

        message_body = body.body.strip()
        if not message_body:
            raise ValueError("Message body cannot be empty")

        message = TicketMessage(
            ticket_id=ticket_id,
            author_user_id=acting_user_id,
            body=message_body,
            visibility=body.visibility,
        )
        db.add(message)
        db.add(
            TicketEvent(
                ticket_id=ticket_id,
                event_type="message_added",
                from_value=None,
                to_value=body.visibility,
                note=message_body[:500],
                created_by_user_id=acting_user_id,
            )
        )
        db.commit()

        hydrated = (
            db.query(TicketMessage)
            .options(joinedload(TicketMessage.author_user))
            .filter(TicketMessage.message_id == message.message_id)
            .first()
        )
        if hydrated is None:
            raise ValueError("Message created but not retrievable")
        return FacilitiesTicketService._to_message_response(hydrated)

    @staticmethod
    def list_ticket_info_requests(
        db: Session,
        ticket_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[list[TicketInfoRequestResponse]]:
        default_ts = datetime.min.replace(tzinfo=timezone.utc)
        ticket = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.info_requests).joinedload(TicketInfoRequest.requested_by_user),
                joinedload(Ticket.info_requests).joinedload(TicketInfoRequest.target_user),
                joinedload(Ticket.info_requests).joinedload(TicketInfoRequest.answered_by_user),
                joinedload(Ticket.info_requests)
                .joinedload(TicketInfoRequest.attachments)
                .joinedload(TicketInfoRequestAttachment.uploaded_by_user),
            )
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if ticket is None:
            return None

        info_requests = sorted(
            ticket.info_requests or [],
            key=lambda r: r.requested_at or default_ts,
            reverse=True,
        )
        return [FacilitiesTicketService._to_info_request_response(r) for r in info_requests]

    @staticmethod
    def get_issue_attachment_content(
        db: Session,
        ticket_id: UUID,
        attachment_id: UUID,
        accessible_venue_ids: list[UUID],
        range_header: Optional[str] = None,
    ) -> Optional[TicketAttachmentContent]:
        row = (
            db.query(TicketIssueAttachment)
            .join(Ticket, Ticket.ticket_id == TicketIssueAttachment.ticket_id)
            .filter(
                TicketIssueAttachment.attachment_id == attachment_id,
                TicketIssueAttachment.ticket_id == ticket_id,
                Ticket.venue_id.in_(accessible_venue_ids),
            )
            .first()
        )
        if row is None:
            return None

        blob_service = get_blob_storage_service(required=True)
        blob_stream = blob_service.download_stream(
            blob_path=row.blob_path,
            range_header=range_header,
        )

        return TicketAttachmentContent(
            chunks=blob_stream.chunks,
            status_code=blob_stream.status_code,
            content_length=blob_stream.content_length,
            content_type=row.content_type or blob_stream.content_type,
            original_file_name=row.original_file_name,
            content_range=blob_stream.content_range,
            etag=blob_stream.etag,
            last_modified=blob_stream.last_modified,
        )

    @staticmethod
    def get_info_request_attachment_content(
        db: Session,
        ticket_id: UUID,
        attachment_id: UUID,
        accessible_venue_ids: list[UUID],
        range_header: Optional[str] = None,
    ) -> Optional[TicketAttachmentContent]:
        row = (
            db.query(TicketInfoRequestAttachment)
            .join(Ticket, Ticket.ticket_id == TicketInfoRequestAttachment.ticket_id)
            .filter(
                TicketInfoRequestAttachment.attachment_id == attachment_id,
                TicketInfoRequestAttachment.ticket_id == ticket_id,
                Ticket.venue_id.in_(accessible_venue_ids),
            )
            .first()
        )
        if row is None:
            return None

        blob_service = get_blob_storage_service(required=True)
        blob_stream = blob_service.download_stream(
            blob_path=row.blob_path,
            range_header=range_header,
        )

        return TicketAttachmentContent(
            chunks=blob_stream.chunks,
            status_code=blob_stream.status_code,
            content_length=blob_stream.content_length,
            content_type=row.content_type or blob_stream.content_type,
            original_file_name=row.original_file_name,
            content_range=blob_stream.content_range,
            etag=blob_stream.etag,
            last_modified=blob_stream.last_modified,
        )

    @staticmethod
    def create_ticket_info_request(
        db: Session,
        ticket_id: UUID,
        body: TicketInfoRequestCreateRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketInfoRequestResponse]:
        ticket = (
            db.query(Ticket)
            .options(joinedload(Ticket.requested_by_user))
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if ticket is None:
            return None

        question = body.question.strip()
        if not question:
            raise ValueError("Question cannot be empty")

        target_user_id = body.target_user_id or ticket.requested_by_user_id
        info_request = TicketInfoRequest(
            ticket_id=ticket_id,
            requested_by_user_id=acting_user_id,
            target_user_id=target_user_id,
            question=question,
            status="open",
            answer_text=None,
            answered_by_user_id=None,
            answered_at=None,
            closed_at=None,
        )
        db.add(info_request)
        db.flush()
        attachment_created = FacilitiesTicketService._store_info_request_attachment(
            db=db,
            ticket_id=ticket_id,
            info_request_id=info_request.info_request_id,
            attachment_scope="request",
            acting_user_id=acting_user_id,
            attachment_input=body.attachment,
        )
        
        # Process media_asset_ids
        if body.media_asset_ids:
            media_assets = FacilitiesTicketService._resolve_and_validate_media_assets(
                db=db,
                media_asset_ids=body.media_asset_ids,
                ticket_venue_id=ticket.venue_id,
                acting_user_id=acting_user_id,
            )
            for asset in media_assets:
                # Create TicketInfoRequestAttachment from MediaAsset
                attachment = TicketInfoRequestAttachment(
                    info_request_id=info_request.info_request_id,
                    ticket_id=ticket_id,
                    attachment_scope="request",
                    blob_path=asset.original_blob_path,
                    original_file_name=asset.file_name,
                    content_type=asset.mime_type,
                    file_size_bytes=asset.size_bytes,
                    uploaded_by_user_id=acting_user_id,
                )
                db.add(attachment)
                # Update MediaAsset ownership
                asset.owner_type = "info_request_request"
                asset.owner_id = info_request.info_request_id
            db.flush()
        db.add(
            TicketEvent(
                ticket_id=ticket_id,
                event_type="info_requested",
                from_value=None,
                to_value=str(target_user_id) if target_user_id is not None else None,
                note=(
                    f"{question[:430]} [attachment: {attachment_created.original_file_name}]"
                    if attachment_created is not None
                    else question[:500]
                ),
                created_by_user_id=acting_user_id,
            )
        )
        db.commit()

        hydrated = (
            db.query(TicketInfoRequest)
            .options(
                joinedload(TicketInfoRequest.requested_by_user),
                joinedload(TicketInfoRequest.target_user),
                joinedload(TicketInfoRequest.answered_by_user),
                joinedload(TicketInfoRequest.attachments).joinedload(
                    TicketInfoRequestAttachment.uploaded_by_user
                ),
            )
            .filter(TicketInfoRequest.info_request_id == info_request.info_request_id)
            .first()
        )
        if hydrated is None:
            raise ValueError("Info request created but not retrievable")
        return FacilitiesTicketService._to_info_request_response(hydrated)

    @staticmethod
    def answer_ticket_info_request(
        db: Session,
        ticket_id: UUID,
        info_request_id: UUID,
        body: TicketInfoRequestAnswerRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketInfoRequestResponse]:
        info_request = (
            db.query(TicketInfoRequest)
            .join(Ticket, Ticket.ticket_id == TicketInfoRequest.ticket_id)
            .options(
                joinedload(TicketInfoRequest.requested_by_user),
                joinedload(TicketInfoRequest.target_user),
                joinedload(TicketInfoRequest.answered_by_user),
                joinedload(TicketInfoRequest.attachments).joinedload(
                    TicketInfoRequestAttachment.uploaded_by_user
                ),
            )
            .filter(
                TicketInfoRequest.info_request_id == info_request_id,
                TicketInfoRequest.ticket_id == ticket_id,
                Ticket.venue_id.in_(accessible_venue_ids),
            )
            .first()
        )
        if info_request is None:
            return None
        if info_request.status == "closed":
            raise ValueError("Info request is already closed")

        answer = body.answer.strip()
        if not answer:
            raise ValueError("Answer cannot be empty")

        now_utc = datetime.now(timezone.utc)
        info_request.answer_text = answer
        info_request.answered_by_user_id = acting_user_id
        info_request.answered_at = now_utc
        if body.close:
            info_request.status = "closed"
            info_request.closed_at = now_utc
        else:
            info_request.status = "answered"
            info_request.closed_at = None

        attachment_created = FacilitiesTicketService._store_info_request_attachment(
            db=db,
            ticket_id=ticket_id,
            info_request_id=info_request_id,
            attachment_scope="answer",
            acting_user_id=acting_user_id,
            attachment_input=body.attachment,
        )
        
        # Process media_asset_ids
        if body.media_asset_ids:
            # Get ticket to validate venue
            ticket = (
                db.query(Ticket)
                .filter(Ticket.ticket_id == ticket_id)
                .first()
            )
            if not ticket:
                raise ValueError("Ticket not found")
            
            media_assets = FacilitiesTicketService._resolve_and_validate_media_assets(
                db=db,
                media_asset_ids=body.media_asset_ids,
                ticket_venue_id=ticket.venue_id,
                acting_user_id=acting_user_id,
            )
            for asset in media_assets:
                # Create TicketInfoRequestAttachment from MediaAsset
                attachment = TicketInfoRequestAttachment(
                    info_request_id=info_request_id,
                    ticket_id=ticket_id,
                    attachment_scope="answer",
                    blob_path=asset.original_blob_path,
                    original_file_name=asset.file_name,
                    content_type=asset.mime_type,
                    file_size_bytes=asset.size_bytes,
                    uploaded_by_user_id=acting_user_id,
                )
                db.add(attachment)
                # Update MediaAsset ownership
                asset.owner_type = "info_request_answer"
                asset.owner_id = info_request_id
            db.flush()
        db.add(
            TicketEvent(
                ticket_id=ticket_id,
                event_type="info_answered",
                from_value=None,
                to_value=info_request.status,
                note=(
                    f"{answer[:430]} [attachment: {attachment_created.original_file_name}]"
                    if attachment_created is not None
                    else answer[:500]
                ),
                created_by_user_id=acting_user_id,
            )
        )
        db.commit()
        db.refresh(info_request)

        hydrated = (
            db.query(TicketInfoRequest)
            .options(
                joinedload(TicketInfoRequest.requested_by_user),
                joinedload(TicketInfoRequest.target_user),
                joinedload(TicketInfoRequest.answered_by_user),
                joinedload(TicketInfoRequest.attachments).joinedload(
                    TicketInfoRequestAttachment.uploaded_by_user
                ),
            )
            .filter(TicketInfoRequest.info_request_id == info_request_id)
            .first()
        )
        if hydrated is None:
            return None
        return FacilitiesTicketService._to_info_request_response(hydrated)

    @staticmethod
    def get_ticket_timeline(
        db: Session,
        ticket_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketTimelineResponse]:
        default_ts = datetime.min.replace(tzinfo=timezone.utc)
        ticket = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.events).joinedload(TicketEvent.created_by_user),
                joinedload(Ticket.messages).joinedload(TicketMessage.author_user),
                joinedload(Ticket.info_requests).joinedload(TicketInfoRequest.requested_by_user),
                joinedload(Ticket.info_requests).joinedload(TicketInfoRequest.target_user),
                joinedload(Ticket.info_requests).joinedload(TicketInfoRequest.answered_by_user),
                joinedload(Ticket.info_requests)
                .joinedload(TicketInfoRequest.attachments)
                .joinedload(TicketInfoRequestAttachment.uploaded_by_user),
                joinedload(Ticket.material_orders).joinedload(TicketMaterialOrder.created_by_user),
            )
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if ticket is None:
            return None

        events_sorted = sorted(ticket.events or [], key=lambda e: e.created_at or default_ts)
        messages_sorted = sorted(ticket.messages or [], key=lambda m: m.created_at or default_ts)
        info_requests_sorted = sorted(
            ticket.info_requests or [],
            key=lambda r: r.requested_at or default_ts,
            reverse=True,
        )

        items: list[TicketTimelineItemResponse] = []
        for event in events_sorted:
            if event.event_type in {"message_added", "info_requested", "info_answered"}:
                # These are rendered from first-class message/info-request records below.
                continue
            items.append(
                TicketTimelineItemResponse(
                    kind="event",
                    occurred_at=event.created_at,
                    title=FacilitiesTicketService._event_title(
                        event.event_type, event.from_value, event.to_value
                    ),
                    detail=event.note,
                    created_by_user_id=event.created_by_user_id,
                    created_by_display_name=(
                        event.created_by_user.display_name
                        if event.created_by_user is not None
                        else None
                    ),
                    created_by_email=(
                        event.created_by_user.email
                        if event.created_by_user is not None
                        else None
                    ),
                    reference_id=event.event_id,
                )
            )

        for message in messages_sorted:
            items.append(
                TicketTimelineItemResponse(
                    kind="message",
                    occurred_at=message.created_at,
                    title=f"Message ({message.visibility})",
                    detail=message.body,
                    created_by_user_id=message.author_user_id,
                    created_by_display_name=(
                        message.author_user.display_name
                        if message.author_user is not None
                        else None
                    ),
                    created_by_email=(
                        message.author_user.email
                        if message.author_user is not None
                        else None
                    ),
                    reference_id=message.message_id,
                )
            )

        for info_request in ticket.info_requests or []:
            request_attachments = [
                a.original_file_name
                for a in (info_request.attachments or [])
                if a.attachment_scope == "request"
            ]
            answer_attachments = [
                a.original_file_name
                for a in (info_request.attachments or [])
                if a.attachment_scope == "answer"
            ]
            request_detail = info_request.question
            if request_attachments:
                request_detail = (
                    f"{request_detail}\n\nAttachments: {', '.join(request_attachments)}"
                )
            items.append(
                TicketTimelineItemResponse(
                    kind="info_request",
                    occurred_at=info_request.requested_at,
                    title="More information requested",
                    detail=request_detail,
                    created_by_user_id=info_request.requested_by_user_id,
                    created_by_display_name=(
                        info_request.requested_by_user.display_name
                        if info_request.requested_by_user is not None
                        else None
                    ),
                    created_by_email=(
                        info_request.requested_by_user.email
                        if info_request.requested_by_user is not None
                        else None
                    ),
                    reference_id=info_request.info_request_id,
                )
            )
            if info_request.answered_at and info_request.answer_text:
                answer_detail = info_request.answer_text
                if answer_attachments:
                    answer_detail = (
                        f"{answer_detail}\n\nAttachments: {', '.join(answer_attachments)}"
                    )
                items.append(
                    TicketTimelineItemResponse(
                        kind="info_request",
                        occurred_at=info_request.answered_at,
                        title=(
                            "Information request answered and closed"
                            if info_request.status == "closed"
                            else "Information request answered"
                        ),
                        detail=answer_detail,
                        created_by_user_id=info_request.answered_by_user_id,
                        created_by_display_name=(
                            info_request.answered_by_user.display_name
                            if info_request.answered_by_user is not None
                            else None
                        ),
                        created_by_email=(
                            info_request.answered_by_user.email
                            if info_request.answered_by_user is not None
                            else None
                        ),
                        reference_id=info_request.info_request_id,
                    )
                )

        timeline_items = sorted(items, key=lambda i: i.occurred_at)
        material_orders_sorted = sorted(
            ticket.material_orders or [],
            key=lambda mo: mo.created_at or default_ts,
            reverse=True,
        )
        material_orders_payload = [
            MaterialOrderResponse(
                material_order_id=mo.material_order_id,
                ticket_id=mo.ticket_id,
                order_details=mo.order_details,
                expected_delivery_date=mo.expected_delivery_date,
                order_confirmation_image_data_url=mo.order_confirmation_image_data_url,
                invoice_image_data_url=mo.invoice_image_data_url,
                created_at=mo.created_at,
                created_by_user_id=mo.created_by_user_id,
                created_by_display_name=(
                    mo.created_by_user.display_name if mo.created_by_user is not None else None
                ),
            )
            for mo in material_orders_sorted
        ]
        return TicketTimelineResponse(
            items=timeline_items,
            info_requests=[
                FacilitiesTicketService._to_info_request_response(r)
                for r in info_requests_sorted
            ],
            messages=[
                FacilitiesTicketService._to_message_response(m)
                for m in messages_sorted
            ],
            material_orders=material_orders_payload,
        )

    @staticmethod
    def get_user_manager_types_for_venue(db: Session, user_id: UUID, venue_id: UUID) -> List[str]:
        """Return list of manager types (VM, RM, CM, MD) for user for the given venue."""
        rows = (
            db.query(VenueManager.manager_type)
            .filter(
                VenueManager.user_id == user_id,
                VenueManager.venue_id == venue_id,
                VenueManager.manager_type.in_(("VM", "RM", "CM", "MD")),
            )
            .distinct()
            .all()
        )
        return [r[0] for r in rows]

    @staticmethod
    def approve_ticket(
        db: Session,
        ticket_id: UUID,
        body: TicketApproveRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketResponse]:
        ticket = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.requested_by_user),
                joinedload(Ticket.assigned_to_user),
                joinedload(Ticket.complications),
                joinedload(Ticket.material_orders),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.issue_attachments).joinedload(
                    TicketIssueAttachment.uploaded_by_user
                ),
            )
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if not ticket or ticket.status != "done":
            return None
        roles = FacilitiesTicketService.get_user_manager_types_for_venue(db, acting_user_id, ticket.venue_id)
        if body.role == "vm":
            if "VM" not in roles:
                return None
            if ticket.vm_approved_at is not None:
                return None  # already approved by VM
            if body.vm_review_outcome is None:
                raise ValueError("VM approval requires vm_review_outcome (happy or unhappy)")
            ticket.vm_approved_at = datetime.now(timezone.utc)
            ticket.vm_approved_by_user_id = acting_user_id
            ticket.vm_review_outcome = body.vm_review_outcome
            ticket.vm_review_note = body.vm_review_note
            event = TicketEvent(
                ticket_id=ticket_id,
                event_type="vm_approved",
                from_value=None,
                to_value=body.vm_review_outcome,
                note=body.vm_review_note,
                created_by_user_id=acting_user_id,
            )
        else:  # rm
            if "RM" not in roles and "CM" not in roles:
                return None
            if ticket.rm_approved_at is not None:
                return None
            ticket.rm_approved_at = datetime.now(timezone.utc)
            ticket.rm_approved_by_user_id = acting_user_id
            event = TicketEvent(
                ticket_id=ticket_id,
                event_type="rm_approved",
                from_value=None,
                to_value="approved",
                note=None,
                created_by_user_id=acting_user_id,
            )
        db.add(event)
        db.commit()
        db.refresh(ticket)
        return FacilitiesTicketService._to_response(ticket)

    @staticmethod
    def reject_ticket(
        db: Session,
        ticket_id: UUID,
        body: TicketRejectRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> Optional[TicketResponse]:
        ticket = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.requested_by_user),
                joinedload(Ticket.assigned_to_user),
                joinedload(Ticket.complications),
                joinedload(Ticket.material_orders),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.issue_attachments).joinedload(
                    TicketIssueAttachment.uploaded_by_user
                ),
            )
            .filter(Ticket.ticket_id == ticket_id, Ticket.venue_id.in_(accessible_venue_ids))
            .first()
        )
        if not ticket or ticket.status != "done":
            return None
        roles = FacilitiesTicketService.get_user_manager_types_for_venue(db, acting_user_id, ticket.venue_id)
        if body.role == "vm":
            if "VM" not in roles:
                return None
        else:
            if "RM" not in roles and "CM" not in roles:
                return None

        had_vm_approval = ticket.vm_approved_at is not None
        had_rm_approval = ticket.rm_approved_at is not None

        reopened_status = "assigned" if ticket.assigned_to_user_id is not None else "unassigned"
        ticket.status = reopened_status
        ticket.closed_at = None
        ticket.planned_for_date = None

        # Re-opening due to rejection requires a full fresh two-step approval after fixes.
        ticket.vm_approved_at = None
        ticket.vm_approved_by_user_id = None
        ticket.vm_review_outcome = None
        ticket.vm_review_note = None
        ticket.rm_approved_at = None
        ticket.rm_approved_by_user_id = None

        reset_note = f" | approvals_reset(vm={had_vm_approval}, rm={had_rm_approval})"
        event = TicketEvent(
            ticket_id=ticket_id,
            event_type="approval_rejected",
            from_value="done",
            to_value=reopened_status,
            note=f"{body.comment}{reset_note}",
            created_by_user_id=acting_user_id,
        )
        db.add(event)
        db.commit()
        db.refresh(ticket)
        return FacilitiesTicketService._to_response(ticket)
