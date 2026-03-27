"""Mailing API endpoints. S2S auth: called from L3 Gateway / L5d job."""
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.services.email.mailing_service import MailingService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mailing", tags=["mailing"])


@router.post("/evaluate-scheduled")
async def evaluate_scheduled_rules(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> dict:
    """Called by L5d job to evaluate due scheduled rules."""
    try:
        count = MailingService.evaluate_scheduled_rules(db)
        return {"processed": count, "status": "ok"}
    except SQLAlchemyError as e:
        logger.exception("DB error evaluating scheduled rules: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    except Exception as e:
        logger.exception("Error evaluating scheduled rules: %s", e)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e)) from e
