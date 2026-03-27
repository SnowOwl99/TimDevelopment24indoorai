"""Send Log API endpoints. S2S auth: called from L3 Gateway."""
import logging
from datetime import datetime
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.email import EmailSendLog
from app.models.schemas.email import SendLogResponse, SendLogListResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mailing/send-log", tags=["admin", "mailing"])


@router.get("", response_model=SendLogListResponse)
async def list_send_log(
    rule_id: Optional[UUID] = Query(None, alias="rule_id"),
    template_id: Optional[UUID] = Query(None, alias="template_id"),
    status_filter: Optional[str] = Query(None, alias="status"),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SendLogListResponse:
    try:
        q = db.query(EmailSendLog)
        if rule_id:
            q = q.filter(EmailSendLog.mailing_rule_id == rule_id)
        if template_id:
            q = q.filter(EmailSendLog.template_id == template_id)
        if status_filter:
            q = q.filter(EmailSendLog.status == status_filter)
        if date_from:
            q = q.filter(EmailSendLog.created_at >= date_from)
        if date_to:
            q = q.filter(EmailSendLog.created_at <= date_to)
        total = q.count()
        rows = q.order_by(EmailSendLog.created_at.desc()).offset(offset).limit(limit).all()
        return SendLogListResponse(
            entries=[SendLogResponse.model_validate(r) for r in rows],
            total=total,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error listing send log: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
