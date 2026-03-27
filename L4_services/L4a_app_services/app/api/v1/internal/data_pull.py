"""Internal data-pull endpoints (called by L3 gateway only).

Handles budget prognosis Excel uploads and status queries.
"""
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.services.data_pull.budget_prognosis_service import (
    get_budget_prognosis_sheet_names,
    get_budget_prognosis_status,
    parse_and_upsert_budget_prognosis,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal/data-pull", tags=["data-pull"])

MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB
ALLOWED_CONTENT_TYPES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "application/octet-stream",
}


def _extract_user_id(req: Request) -> Optional[UUID]:
    raw = req.headers.get("X-User-Id")
    if not raw:
        return None
    try:
        return UUID(raw.strip())
    except ValueError:
        return None


def _extract_allowed_venue_ids(req: Request) -> Optional[set[UUID]]:
    """Parse X-Allowed-Venue-Ids header.  Returns None if header is absent (= no scope restriction)."""
    raw = req.headers.get("X-Allowed-Venue-Ids", "").strip()
    if not raw:
        return None
    result: set[UUID] = set()
    for part in raw.split(","):
        part = part.strip()
        if part:
            try:
                result.add(UUID(part))
            except ValueError:
                continue
    return result if result else None


@router.post("/budget-prognosis/upload")
async def upload_budget_prognosis(
    request: Request,
    file: UploadFile = File(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    if file.content_type and file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file type: {file.content_type}. Expected .xlsx",
        )

    file_bytes = await file.read()
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File too large ({len(file_bytes)} bytes). Max {MAX_FILE_SIZE} bytes.",
        )
    if len(file_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    uploaded_by = _extract_user_id(request)
    allowed_office_ids = _extract_allowed_venue_ids(request)

    try:
        result = parse_and_upsert_budget_prognosis(
            db=db,
            file_bytes=file_bytes,
            filename=file.filename or "unknown.xlsx",
            uploaded_by=uploaded_by,
            allowed_office_ids=allowed_office_ids,
        )
    except Exception:
        logger.exception("Budget prognosis upload failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to process budget prognosis file.",
        )

    return result.to_dict()


@router.get("/budget-prognosis/status")
async def budget_prognosis_status(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        return get_budget_prognosis_status(db)
    except Exception:
        logger.exception("Failed to fetch budget prognosis status")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch budget prognosis status.",
        )


@router.get("/budget-prognosis/sheet-names")
async def budget_prognosis_sheet_names(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        return {"sheet_names": get_budget_prognosis_sheet_names(db)}
    except Exception:
        logger.exception("Failed to fetch budget prognosis sheet names")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch budget prognosis sheet names.",
        )
