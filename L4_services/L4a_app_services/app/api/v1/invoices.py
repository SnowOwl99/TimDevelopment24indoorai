"""Invoice Router API endpoints. S2S auth: called from L3 Gateway."""
import json
import logging
from datetime import UTC, datetime
from typing import Any, Optional
from urllib.parse import quote
from uuid import UUID, uuid4

import redis.asyncio as aioredis
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

from app.core.config import settings
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.job_control import JobDefinition, JobRun
from app.services.job_control.asb_service import JobQueueService
from app.models.schemas.invoices import (
    EntityRoutingConfigCreate,
    EntityRoutingConfigItem,
    EntityRoutingConfigUpdate,
    FailedAttachmentItem,
    FailedAttachmentsResponse,
    InvoiceExplorerResponse,
    InvoiceExplorerRow,
    InvoiceHealthResponse,
    InvoiceHistoryResponse,
    InvoiceQueueItem,
    InvoiceQueueResponse,
    InvoiceResolveRequest,
    ReminderCreate,
    ReminderItem,
    ReminderLineItemCreate,
    ReminderLineItemItem,
    ReminderLineItemUpdate,
    ReminderUpdate,
    ReminderByInvoiceItem,
    RemindersByInvoiceResponse,
    ReminderExactDetailResponse,
    RemindersResponse,
    RemindersSummary,
    SupplierPatternConfigCreate,
    SupplierPatternConfigItem,
    SupplierPatternConfigUpdate,
    SystemSettingItem,
    SystemSettingUpdate,
)
from app.services.invoices.config_service import InvoiceConfigService
from app.services.invoices.invoice_service import InvoiceService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/invoices", tags=["invoices"])


# ── Health ────────────────────────────────────────────────────────────────────

@router.get("/health", response_model=InvoiceHealthResponse)
async def get_health(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> InvoiceHealthResponse:
    try:
        data = InvoiceService.get_health(db)
        return InvoiceHealthResponse(**data)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Queue / Manual Review ─────────────────────────────────────────────────────

@router.get("/queue", response_model=InvoiceQueueResponse)
async def get_queue(
    route_status: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> InvoiceQueueResponse:
    try:
        items, total = InvoiceService.get_queue(db, status_filter=route_status, limit=limit, offset=offset)
        return InvoiceQueueResponse(
            items=[InvoiceQueueItem(**i) for i in items],
            total=total,
            limit=limit,
            offset=offset,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch("/queue/{decision_id}")
async def resolve_queue_item(
    decision_id: UUID,
    body: InvoiceResolveRequest,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        ok = InvoiceService.resolve_decision(
            db,
            decision_id=decision_id,
            action_type=body.action_type,
            user_id=user_id,
            override_entity_name=body.override_entity_name,
            override_email=body.override_email,
            notes=body.notes,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Decision not found")
    return {"decision_id": str(decision_id), "status": "resolved"}


# ── Failed Attachments ────────────────────────────────────────────────────────

@router.get("/failed-attachments", response_model=FailedAttachmentsResponse)
async def get_failed_attachments(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> FailedAttachmentsResponse:
    try:
        items, total = InvoiceService.get_failed_attachments(db)
        return FailedAttachmentsResponse(
            items=[FailedAttachmentItem(**i) for i in items],
            total=total,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch("/failed-attachments/{attachment_id}/dismiss")
async def dismiss_failed_attachment(
    attachment_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        ok = InvoiceService.dismiss_failed_attachment(db, attachment_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Failed attachment not found")
    return {"attachment_id": str(attachment_id), "status": "dismissed"}


# ── Explorer ─────────────────────────────────────────────────────────────────

@router.get("/explorer", response_model=InvoiceExplorerResponse)
async def get_explorer(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> InvoiceExplorerResponse:
    try:
        rows = InvoiceService.get_explorer(db)
        return InvoiceExplorerResponse(
            rows=[InvoiceExplorerRow(**r) for r in rows],
            total=len(rows),
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Attachment Viewer ────────────────────────────────────────────────────────

def _content_disposition_inline(file_name: str) -> str:
    cleaned = file_name.strip().replace('"', "_") or "attachment"
    return f"inline; filename*=UTF-8''{quote(cleaned)}"


@router.get("/attachments/{attachment_id}/content")
async def stream_attachment_content(
    attachment_id: UUID,
    range_header: Optional[str] = Header(default=None, alias="Range"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        result = InvoiceService.get_attachment_stream(db, attachment_id, range_header)
    except RuntimeError as e:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)) from e
    except FileNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Blob not found")
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not result:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found or has no blob")

    disposition = _content_disposition_inline(result["file_name"])
    media = result["content_type"]

    headers: dict[str, str] = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": disposition,
        "Content-Length": str(result["content_length"]),
    }
    if result.get("content_range"):
        headers["Content-Range"] = result["content_range"]
    if result.get("etag"):
        headers["ETag"] = result["etag"]

    return StreamingResponse(
        content=result["chunks"],
        status_code=result["status_code"],
        media_type=media,
        headers=headers,
    )


@router.get("/attachments/{attachment_id}/view-url")
async def get_attachment_view_url(
    attachment_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        url = InvoiceService.get_attachment_view_url(db, attachment_id)
    except RuntimeError as e:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not url:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found or has no blob")
    return {"url": url}


# ── History ───────────────────────────────────────────────────────────────────

@router.get("/history", response_model=InvoiceHistoryResponse)
async def get_history(
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> InvoiceHistoryResponse:
    try:
        items, total = InvoiceService.get_history(db, limit=limit, offset=offset)
        from app.models.schemas.invoices import InvoiceHistoryItem
        return InvoiceHistoryResponse(
            items=[InvoiceHistoryItem(**i) for i in items],
            total=total,
            limit=limit,
            offset=offset,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Entity Routing Config ────────────────────────────────────────────────────

@router.get("/config/entities", response_model=list[EntityRoutingConfigItem])
async def list_entities(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[EntityRoutingConfigItem]:
    return [EntityRoutingConfigItem.model_validate(e) for e in InvoiceConfigService.list_entities(db)]


@router.post("/config/entities", response_model=EntityRoutingConfigItem, status_code=status.HTTP_201_CREATED)
async def create_entity(
    body: EntityRoutingConfigCreate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EntityRoutingConfigItem:
    try:
        entity = InvoiceConfigService.create_entity(
            db,
            entity_name=body.entity_name,
            destination_email=body.destination_email,
            country=body.country,
            patterns=body.patterns,
            vat_number=body.vat_number,
            coc_number=body.coc_number,
            address=body.address,
        )
        return EntityRoutingConfigItem.model_validate(entity)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch("/config/entities/{entity_config_id}", response_model=EntityRoutingConfigItem)
async def update_entity(
    entity_config_id: UUID,
    body: EntityRoutingConfigUpdate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EntityRoutingConfigItem:
    updates = body.model_dump(exclude_unset=True)
    entity = InvoiceConfigService.update_entity(db, entity_config_id, updates)
    if not entity:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entity config not found")
    return EntityRoutingConfigItem.model_validate(entity)


@router.delete("/config/entities/{entity_config_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_entity(
    entity_config_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    if not InvoiceConfigService.delete_entity(db, entity_config_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entity config not found")


# ── Supplier Pattern Config ──────────────────────────────────────────────────

@router.get("/config/patterns", response_model=list[SupplierPatternConfigItem])
async def list_patterns(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[SupplierPatternConfigItem]:
    return [SupplierPatternConfigItem.model_validate(p) for p in InvoiceConfigService.list_patterns(db)]


@router.post("/config/patterns", response_model=SupplierPatternConfigItem, status_code=status.HTTP_201_CREATED)
async def create_pattern(
    body: SupplierPatternConfigCreate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SupplierPatternConfigItem:
    try:
        pattern = InvoiceConfigService.create_pattern(
            db,
            supplier_pattern=body.supplier_pattern,
            match_type=body.match_type,
            override_entity_name=body.override_entity_name,
        )
        return SupplierPatternConfigItem.model_validate(pattern)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch("/config/patterns/{pattern_id}", response_model=SupplierPatternConfigItem)
async def update_pattern(
    pattern_id: UUID,
    body: SupplierPatternConfigUpdate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SupplierPatternConfigItem:
    updates = body.model_dump(exclude_unset=True)
    pattern = InvoiceConfigService.update_pattern(db, pattern_id, updates)
    if not pattern:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern config not found")
    return SupplierPatternConfigItem.model_validate(pattern)


@router.delete("/config/patterns/{pattern_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pattern(
    pattern_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    if not InvoiceConfigService.delete_pattern(db, pattern_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern config not found")


# ── Reprocess ────────────────────────────────────────────────────────────────

@router.post("/reprocess", status_code=status.HTTP_202_ACCEPTED)
async def trigger_reprocess(
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Enqueue an Invoice Router run with reprocess=true.

    This triggers retroactive inline detection and re-classification of
    non-forwarded attachments on all open tickets.
    """
    job_def = (
        db.query(JobDefinition)
        .filter(JobDefinition.job_type == "invoices.router.zoho-sync")
        .first()
    )
    if not job_def:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job definition 'invoices.router.zoho-sync' not found",
        )
    if not job_def.is_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invoice Router job is currently disabled",
        )

    triggered_by_user_id = None
    user_id_header = req.headers.get("X-User-Id")
    if user_id_header:
        try:
            triggered_by_user_id = UUID(user_id_header)
        except ValueError:
            pass

    payload = json.dumps({"reprocess": True})
    job_run_id = uuid4()
    now = datetime.now(UTC)

    job_run = JobRun(
        job_run_id=job_run_id,
        job_definition_id=job_def.job_definition_id,
        job_schedule_id=None,
        triggered_by="user",
        triggered_by_user_id=triggered_by_user_id,
        scheduled_for_utc=now,
        status="queued",
        attempt=1,
        priority=job_def.default_priority,
        payload_json=payload,
        correlation_id=str(job_run_id),
        enqueued_at_utc=now,
        created_at=now,
        updated_at=now,
    )
    db.add(job_run)
    db.commit()
    db.refresh(job_run)

    try:
        queue_service = JobQueueService()
        enqueued = queue_service.re_enqueue_job(
            queue_name=job_def.default_queue_name,
            job_run_id=job_run_id,
            job_definition_id=job_def.job_definition_id,
            job_type=job_def.job_type,
            payload_json=payload,
            priority=job_def.default_priority,
            scheduled_for_utc=now,
            job_schedule_id=None,
        )
        if not enqueued:
            job_run.status = "failed"
            job_run.error_code = "ENQUEUE_FAILED"
            job_run.error_message = "Failed to enqueue reprocess job"
            job_run.finished_at_utc = datetime.now(UTC)
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to enqueue reprocess job to Service Bus",
            )
    except HTTPException:
        raise
    except Exception as e:
        job_run.status = "failed"
        job_run.error_code = "ENQUEUE_ERROR"
        job_run.error_message = str(e)
        job_run.finished_at_utc = datetime.now(UTC)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error enqueuing reprocess job: {e}",
        ) from e

    return {
        "job_run_id": str(job_run_id),
        "status": "queued",
        "message": "Reprocess job enqueued",
    }


# ── Reminders / Statements ────────────────────────────────────────────────────

@router.get("/reminders", response_model=RemindersResponse)
async def list_reminders(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    document_type: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RemindersResponse:
    try:
        items, total, summary = InvoiceService.get_reminders(
            db, status_filter=status_filter, doc_type_filter=document_type,
            limit=limit, offset=offset,
        )
        return RemindersResponse(
            items=[ReminderItem(**i) for i in items],
            total=total, limit=limit, offset=offset,
            summary=RemindersSummary(**summary),
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/reminders/by-invoice", response_model=RemindersByInvoiceResponse)
async def get_reminders_by_invoice(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=500, ge=1, le=2000),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RemindersByInvoiceResponse:
    """Aggregate reminders by logical invoice (invoice_number, intended_entity, creditor). Returns reminder_count and received_dates per group."""
    try:
        items, total = InvoiceService.get_reminders_by_invoice(
            db, status_filter=status_filter, limit=limit, offset=offset,
        )
        return RemindersByInvoiceResponse(
            items=[ReminderByInvoiceItem(**i) for i in items],
            total=total, limit=limit, offset=offset,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/reminders/{reminder_id}", response_model=ReminderItem)
async def get_reminder(
    reminder_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ReminderItem:
    try:
        data = InvoiceService.get_reminder(db, reminder_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found")
    return ReminderItem(**data)


@router.get("/reminders/{reminder_id}/exact-detail", response_model=ReminderExactDetailResponse)
async def get_reminder_exact_detail(
    reminder_id: UUID,
    service_id: str = Depends(require_internal_auth),
):
    """
    Per-line Exact detail for the reminder: for each line item, matching TransactionLine(s)
    with amount_dc, status (received/paid), account_name (vendor), and refs. Links our amount to Exact.
    """
    from app.db.base import get_session_factory
    from app.integrations.l4b_client import get_l4b_client
    from app.services.invoices.reconciliation_service import get_reminder_exact_detail as get_detail

    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    try:
        data = await get_detail(
            reminder_id=str(reminder_id),
            session_factory=get_session_factory,
            l4b=l4b,
        )
        return ReminderExactDetailResponse(**data)
    except Exception as e:
        logger.exception("Exact detail for reminder %s: %s", reminder_id, e)
        raise HTTPException(status_code=500, detail=str(e)) from e


@router.post("/reminders", response_model=ReminderItem, status_code=status.HTTP_201_CREATED)
async def create_reminder(
    body: ReminderCreate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ReminderItem:
    try:
        data = InvoiceService.create_reminder(db, body.model_dump())
        return ReminderItem(**data)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch("/reminders/{reminder_id}", response_model=ReminderItem)
async def update_reminder(
    reminder_id: UUID,
    body: ReminderUpdate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ReminderItem:
    updates = body.model_dump(exclude_unset=True)
    try:
        data = InvoiceService.update_reminder(db, reminder_id, updates)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found")
    return ReminderItem(**data)


@router.delete("/reminders/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reminder(
    reminder_id: UUID,
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    user_id = req.headers.get("X-User-Id")
    try:
        ok = InvoiceService.soft_delete_reminder(db, reminder_id, user_id=user_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found")


@router.post("/reminders/{reminder_id}/line-items", response_model=ReminderLineItemItem, status_code=status.HTTP_201_CREATED)
async def add_reminder_line_item(
    reminder_id: UUID,
    body: ReminderLineItemCreate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ReminderLineItemItem:
    try:
        data = InvoiceService.add_reminder_line_item(db, reminder_id, body.model_dump())
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found")
    return ReminderLineItemItem(**data)


@router.patch("/reminders/line-items/{line_item_id}", response_model=ReminderLineItemItem)
async def update_reminder_line_item(
    line_item_id: UUID,
    body: ReminderLineItemUpdate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ReminderLineItemItem:
    updates = body.model_dump(exclude_unset=True)
    try:
        data = InvoiceService.update_reminder_line_item(db, line_item_id, updates)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Line item not found")
    return ReminderLineItemItem(**data)


@router.delete("/reminders/line-items/{line_item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reminder_line_item(
    line_item_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    try:
        ok = InvoiceService.delete_reminder_line_item(db, line_item_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Line item not found")


# ── System Settings ──────────────────────────────────────────────────────────

@router.get("/config/settings", response_model=list[SystemSettingItem])
async def list_settings(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[SystemSettingItem]:
    return [SystemSettingItem.model_validate(s) for s in InvoiceConfigService.list_settings(db)]


@router.put("/config/settings/{setting_key}", response_model=SystemSettingItem)
async def upsert_setting(
    setting_key: str,
    body: SystemSettingUpdate,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SystemSettingItem:
    try:
        setting = InvoiceConfigService.upsert_setting(db, key=setting_key, value=body.value)
        return SystemSettingItem.model_validate(setting)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── SpendCloud Reconciliation ────────────────────────────────────────────────

@router.post("/reminders/reconcile-spendcloud")
async def reconcile_reminders_with_spendcloud(
    reminder_ids: Optional[list[str]] = Query(default=None, description="Specific reminder IDs to reconcile (omit for all open)"),
    service_id: str = Depends(require_internal_auth),
):
    """
    Cross-reference open reminders with SpendCloud invoice data.

    For each reminder, extracts the invoice number / payment reference and checks
    if a matching record exists in the synced spendcloud.Invoices table (via L4b).
    Returns a list of reminders with their match status.
    """
    from app.db.base import get_session_factory
    from app.integrations.l4b_client import get_l4b_client
    from app.services.invoices.reconciliation_service import reconcile_reminders_with_spendcloud as run_reconcile

    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    async def get_admin_data_for_reconcile():
        cached = await _get_spendcloud_admin_cached()
        if cached is not None:
            return cached.get("data", []) or []
        resp = await l4b.fetch_spendcloud_administrations()
        await _set_spendcloud_admin_cached(resp)
        return resp.get("data", []) or []

    try:
        return await run_reconcile(
            session_factory=get_session_factory,
            l4b=l4b,
            reminder_ids=reminder_ids,
            get_admin_data_async=get_admin_data_for_reconcile,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Reconcile error: %s", e)
        raise HTTPException(status_code=500, detail=f"Reconciliation failed: {e}")


# ── Exact Online Reconciliation ─────────────────────────────────────────

@router.post("/reminders/reconcile-exact")
async def reconcile_reminders_with_exact(
    reminder_ids: Optional[list[str]] = Query(default=None, description="Specific reminder IDs (omit for all open)"),
    exported_only: bool = Query(default=False, description="Only reminders with SpendCloud match (accounting_match_status=matched)"),
    service_id: str = Depends(require_internal_auth),
):
    """
    Resolve reminder entity -> Exact division, match creditor and invoice refs to Exact PurchaseInvoices,
    set ExactStatus (received | paid) and persist to DB.
    """
    from app.db.base import get_session_factory
    from app.integrations.l4b_client import get_l4b_client
    from app.services.invoices.reconciliation_service import reconcile_reminders_with_exact as run_reconcile

    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    try:
        return await run_reconcile(
            session_factory=get_session_factory,
            l4b=l4b,
            reminder_ids=reminder_ids,
            exported_only=exported_only,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Reconcile Exact error: %s", e)
        raise HTTPException(status_code=500, detail=f"Exact reconciliation failed: {e}")


# ── SpendCloud Read Endpoints (pass-through to L4b appdb) ────────────────

@router.get("/spendcloud/invoices")
async def get_spendcloud_invoices(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    administration_id: Optional[int] = None,
    status_id: Optional[int] = None,
    limit: int = Query(default=500, le=10000),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb SpendCloud invoices."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_spendcloud_invoices(
        date_from=date_from, date_to=date_to,
        administration_id=administration_id, status_id=status_id,
        limit=limit, offset=offset,
    )


# Redis cache for SpendCloud administrations (shared client; cluster-aware per redis_store pattern)
_SPENDCLOUD_ADMIN_CACHE_KEY = "l4a:invoices:spendcloud:administrations"
_SPENDCLOUD_ADMIN_CACHE_TTL = 300  # 5 min

_invoices_redis_client: Optional[Any] = None

async def _get_invoices_redis() -> Optional[Any]:
    """Lazy shared Redis client for invoices cache. Cluster-aware when REDIS_CLUSTER=true."""
    global _invoices_redis_client
    if not settings.redis_url or not settings.redis_url.strip():
        return None
    if _invoices_redis_client is not None:
        return _invoices_redis_client
    try:
        if getattr(settings, "redis_cluster", False):
            from redis.asyncio.cluster import RedisCluster
            _invoices_redis_client = RedisCluster.from_url(
                settings.redis_url, decode_responses=True
            )
        else:
            _invoices_redis_client = aioredis.from_url(
                settings.redis_url, decode_responses=True
            )
        await _invoices_redis_client.ping()
        return _invoices_redis_client
    except Exception as exc:
        logger.warning("Invoices Redis cache unavailable: %s", exc)
        return None


async def _get_spendcloud_admin_cached() -> Optional[Any]:
    """Get SpendCloud administrations from cache. Logs hit/miss."""
    r = await _get_invoices_redis()
    if r is None:
        return None
    try:
        data = await r.get(_SPENDCLOUD_ADMIN_CACHE_KEY)
        if data is not None:
            logger.debug("SpendCloud administrations cache hit")
            return json.loads(data)
        logger.debug("SpendCloud administrations cache miss")
    except Exception as exc:
        logger.debug("SpendCloud administrations cache GET failed: %s", exc)
    return None


async def _set_spendcloud_admin_cached(value: Any) -> None:
    r = await _get_invoices_redis()
    if r is None:
        return
    try:
        await r.set(
            _SPENDCLOUD_ADMIN_CACHE_KEY,
            json.dumps(value, default=str),
            ex=_SPENDCLOUD_ADMIN_CACHE_TTL,
        )
    except Exception as exc:
        logger.debug("SpendCloud administrations cache SET failed: %s", exc)


@router.get("/spendcloud/administrations")
async def get_spendcloud_administrations(
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb SpendCloud administrations. Cached in Redis 5 min (permission enforced at L3)."""
    cached = await _get_spendcloud_admin_cached()
    if cached is not None:
        return cached
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    result = await l4b.fetch_spendcloud_administrations()
    await _set_spendcloud_admin_cached(result)
    return result


@router.get("/spendcloud/relations")
async def get_spendcloud_relations(
    search: Optional[str] = None,
    limit: int = Query(default=100, le=1000),
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb SpendCloud relations."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_spendcloud_relations(search=search, limit=limit)


@router.get("/spendcloud/summary")
async def get_spendcloud_summary(
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb SpendCloud summary."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_spendcloud_summary()


@router.get("/exact/divisions")
async def get_exact_divisions(
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb Exact Online divisions (for venue mapping dropdown)."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_exact_divisions()
