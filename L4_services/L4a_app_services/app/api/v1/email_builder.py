"""Email builder API — saved sections, image upload, public asset proxy."""
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import RedirectResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.integrations.blob_storage import get_brands_blob_storage_service
from app.models.database.brands import BrandAsset
from app.models.database.email import SavedSection
from app.models.schemas.email import (
    SavedSectionCreateRequest,
    SavedSectionListResponse,
    SavedSectionResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["email-builder"])

ALLOWED_IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp", "image/gif"}


# ─── Image Upload ────────────────────────────────────────

@router.post("/email-templates/upload-image")
async def upload_image(
    file: UploadFile = File(...),
    service_id: str = Depends(require_internal_auth),
) -> dict:
    """Upload an image to blob storage for use in email templates. Returns blob path."""
    content_type = file.content_type or "application/octet-stream"
    if content_type not in ALLOWED_IMAGE_MIMES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Only images allowed, got {content_type}")

    blob_svc = get_brands_blob_storage_service(required=True)
    import uuid
    asset_id = str(uuid.uuid4())[:8]
    blob_path = f"email-images/{asset_id}_{file.filename or 'image'}"
    content = await file.read()
    blob_svc.upload_bytes(blob_path, content, content_type=content_type)
    sas_url = blob_svc.generate_read_sas_url(blob_path)
    return {"blob_path": blob_path, "sas_url": sas_url}


# ─── Saved Sections CRUD ────────────────────────────────

@router.get("/email-builder/saved-sections", response_model=SavedSectionListResponse)
async def list_saved_sections(
    category: Optional[str] = Query(None),
    brand_id: Optional[UUID] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SavedSectionListResponse:
    q = db.query(SavedSection)
    if category:
        q = q.filter(SavedSection.category == category)
    if brand_id:
        q = q.filter(SavedSection.brand_id == brand_id)
    total = q.count()
    rows = q.order_by(SavedSection.updated_at.desc()).offset(offset).limit(limit).all()
    return SavedSectionListResponse(
        sections=[SavedSectionResponse.model_validate(r) for r in rows],
        total=total,
    )


@router.post("/email-builder/saved-sections", response_model=SavedSectionResponse, status_code=status.HTTP_201_CREATED)
async def create_saved_section(
    body: SavedSectionCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SavedSectionResponse:
    try:
        section = SavedSection(
            name=body.name,
            description=body.description,
            category=body.category,
            body_json=body.body_json,
            brand_id=body.brand_id,
        )
        db.add(section)
        db.commit()
        db.refresh(section)
        return SavedSectionResponse.model_validate(section)
    except SQLAlchemyError as e:
        logger.exception("DB error creating saved section: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.delete("/email-builder/saved-sections/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_saved_section(
    section_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    section = db.query(SavedSection).filter(SavedSection.section_id == section_id).first()
    if not section:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Section not found")
    try:
        db.delete(section)
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error deleting saved section: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ─── Public Email Assets Proxy ───────────────────────────

@router.get("/public/email-assets/{asset_id}")
async def public_email_asset_proxy(
    asset_id: UUID,
    db: Session = Depends(get_db),
) -> RedirectResponse:
    """Permanent proxy for images embedded in sent emails. Generates short-lived SAS and 302 redirects."""
    asset = db.query(BrandAsset).filter(BrandAsset.asset_id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")
    blob_svc = get_brands_blob_storage_service()
    if not blob_svc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Blob storage unavailable")
    sas_url = blob_svc.generate_read_sas_url(asset.blob_path, content_type=asset.content_type)
    if not sas_url:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to generate SAS URL")
    return RedirectResponse(url=sas_url, status_code=302)
