"""Onboarding API endpoints. Public, token-based (no S2S auth)."""

import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.db.base import get_db
from app.models.schemas.hr import (
    OnboardingValidateResponse,
    OnboardingSubmitResponse,
)
from app.services.hr.onboarding_service import OnboardingService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/onboarding", tags=["onboarding"])


@router.get("/validate", response_model=OnboardingValidateResponse)
async def validate_onboarding_token(
    token: str = Query(..., description="Onboarding token"),
    db: Session = Depends(get_db),
) -> OnboardingValidateResponse:
    """Validate onboarding token. Returns employee and venue info if valid."""
    result = OnboardingService.validate_token(db, token)
    return OnboardingValidateResponse(
        is_valid=result.get("is_valid", False),
        employee_first_name=result.get("employee_first_name"),
        employee_last_name=result.get("employee_last_name"),
        venue_name=result.get("venue_name"),
        expires_at=result.get("expires_at") if result.get("is_valid") else None,
    )


@router.post("/submit", response_model=OnboardingSubmitResponse)
async def submit_onboarding_form(
    token: str = Form(...),
    data: str = Form(...),
    id_front: Optional[UploadFile] = File(None),
    id_back: Optional[UploadFile] = File(None),
    bank_card: Optional[UploadFile] = File(None),
    immigration_form: Optional[UploadFile] = File(None),
    vog: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
) -> OnboardingSubmitResponse:
    """Submit onboarding form (multipart). Maps to Loket, updates concept employee, uploads docs."""
    try:
        form_data = json.loads(data)
    except (json.JSONDecodeError, TypeError) as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid JSON in 'data' field: {e}",
        ) from e

    files: list[tuple[str, str, bytes]] = []
    for field_name, upload in [
        ("id_front", id_front),
        ("id_back", id_back),
        ("bank_card", bank_card),
        ("immigration_form", immigration_form),
        ("vog", vog),
    ]:
        if upload is not None:
            content = await upload.read()
            files.append((field_name, upload.filename or field_name, content))

    result = await OnboardingService.submit_form(db, token, form_data, files=files)
    return OnboardingSubmitResponse(
        success=result.get("success", False),
        message=result.get("message", ""),
    )


@router.get("/metadata/{metadata_type}")
async def get_onboarding_metadata(
    metadata_type: str,
    db: Session = Depends(get_db),
) -> dict:
    """Return nationality/country/document type options for onboarding form."""
    result = OnboardingService.get_metadata(db, metadata_type)
    if not result.get("options") and metadata_type not in ("nationality", "country", "document_type"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown metadata type: {metadata_type}",
        )
    return result
