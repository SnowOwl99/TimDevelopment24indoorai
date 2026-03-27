"""Brand pack management API. S2S auth: called from L3 Gateway."""
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.integrations.blob_storage import get_brands_blob_storage_service
from app.models.schemas.brands import (
    BrandAssetCreateMetadata,
    BrandAssetListResponse,
    BrandAssetResponse,
    BrandCreateRequest,
    BrandListResponse,
    BrandPackCreateRequest,
    BrandPackListResponse,
    BrandPackResponse,
    BrandPackUpdateRequest,
    BrandResponse,
    BrandUpdateRequest,
)
from app.services.brands.brand_service import BrandService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/brands", tags=["admin", "brands"])

ALLOWED_UPLOAD_MIMES = {
    "image/png", "image/jpeg", "image/webp", "image/gif",
    "font/woff", "font/woff2", "font/ttf", "font/otf",
    "application/pdf", "video/mp4", "video/webm",
    "application/font-woff", "application/font-woff2",
    "application/x-font-ttf", "application/x-font-opentype",
}


def _brand_to_response(brand_data: dict) -> BrandResponse:
    b = brand_data["brand"]
    return BrandResponse(
        brand_id=b.brand_id,
        name=b.name,
        slug=b.slug,
        is_active=b.is_active,
        created_at=b.created_at,
        updated_at=b.updated_at,
        active_pack_version=brand_data.get("active_pack_version"),
        asset_count=brand_data.get("asset_count"),
    )


# ─── Brand CRUD ──────────────────────────────────────────

@router.get("", response_model=BrandListResponse)
async def list_brands(
    include_inactive: bool = Query(False),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandListResponse:
    try:
        brand_data = BrandService.list_brands(db, include_inactive=include_inactive)
        return BrandListResponse(brands=[_brand_to_response(d) for d in brand_data])
    except SQLAlchemyError as e:
        logger.exception("DB error listing brands: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/{brand_id}", response_model=BrandResponse)
async def get_brand(
    brand_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandResponse:
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    active_pack = BrandService.get_active_pack(db, brand_id)
    from sqlalchemy import func as sqlfunc
    from app.models.database.brands import BrandAsset
    asset_count = db.query(sqlfunc.count(BrandAsset.asset_id)).filter(BrandAsset.brand_id == brand_id).scalar() or 0
    return BrandResponse(
        brand_id=brand.brand_id,
        name=brand.name,
        slug=brand.slug,
        is_active=brand.is_active,
        created_at=brand.created_at,
        updated_at=brand.updated_at,
        active_pack_version=active_pack.version if active_pack else None,
        asset_count=asset_count,
    )


@router.post("", response_model=BrandResponse, status_code=status.HTTP_201_CREATED)
async def create_brand(
    body: BrandCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandResponse:
    from app.models.database.brands import Brand as BrandModel
    existing = db.query(BrandModel).filter(BrandModel.slug == body.slug).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Brand with this slug already exists")
    try:
        brand = BrandService.create_brand(db, name=body.name, slug=body.slug)
        db.commit()
        db.refresh(brand)
        return BrandResponse(
            brand_id=brand.brand_id, name=brand.name, slug=brand.slug,
            is_active=brand.is_active, created_at=brand.created_at, updated_at=brand.updated_at,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error creating brand: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.put("/{brand_id}", response_model=BrandResponse)
async def update_brand(
    brand_id: UUID,
    body: BrandUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandResponse:
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    try:
        BrandService.update_brand(db, brand, name=body.name, is_active=body.is_active)
        db.commit()
        db.refresh(brand)
        return BrandResponse(
            brand_id=brand.brand_id, name=brand.name, slug=brand.slug,
            is_active=brand.is_active, created_at=brand.created_at, updated_at=brand.updated_at,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error updating brand: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.delete("/{brand_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_brand(
    brand_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    """Delete a brand. Cascades to packs/assets; venue FKs are set to NULL."""
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    blob_svc = get_brands_blob_storage_service()
    if blob_svc:
        assets = BrandService.list_assets(db, brand_id)
        for asset in assets:
            if asset.blob_path and asset.blob_path != "pending":
                blob_svc.delete_blob(asset.blob_path)
    try:
        BrandService.delete_brand(db, brand)
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error deleting brand: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ─── Brand Pack Lifecycle ────────────────────────────────

@router.get("/{brand_id}/packs", response_model=BrandPackListResponse)
async def list_packs(
    brand_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandPackListResponse:
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    packs = BrandService.list_packs(db, brand_id)
    return BrandPackListResponse(packs=[BrandPackResponse.model_validate(p) for p in packs])


@router.get("/{brand_id}/packs/active", response_model=BrandPackResponse)
async def get_active_pack(
    brand_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandPackResponse:
    pack = BrandService.get_active_pack(db, brand_id)
    if not pack:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No published pack for this brand")
    return BrandPackResponse.model_validate(pack)


@router.post("/{brand_id}/packs", response_model=BrandPackResponse, status_code=status.HTTP_201_CREATED)
async def create_pack(
    brand_id: UUID,
    body: BrandPackCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandPackResponse:
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    try:
        pack = BrandService.create_pack(
            db, brand_id=brand_id,
            tokens_json=body.tokens_json,
            component_presets_json=body.component_presets_json,
            config_json=body.config_json,
            clone_from_latest=body.clone_from_latest,
        )
        db.commit()
        db.refresh(pack)
        return BrandPackResponse.model_validate(pack)
    except SQLAlchemyError as e:
        logger.exception("DB error creating brand pack: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.put("/packs/{pack_id}", response_model=BrandPackResponse)
async def update_pack(
    pack_id: UUID,
    body: BrandPackUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandPackResponse:
    pack = BrandService.get_pack(db, pack_id)
    if not pack:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pack not found")
    try:
        BrandService.update_pack(
            db, pack,
            tokens_json=body.tokens_json,
            component_presets_json=body.component_presets_json,
            config_json=body.config_json,
        )
        db.commit()
        db.refresh(pack)
        return BrandPackResponse.model_validate(pack)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error updating brand pack: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.post("/packs/{pack_id}/publish", response_model=BrandPackResponse)
async def publish_pack(
    pack_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandPackResponse:
    pack = BrandService.get_pack(db, pack_id)
    if not pack:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pack not found")
    try:
        BrandService.publish_pack(db, pack)
        db.commit()
        db.refresh(pack)
        return BrandPackResponse.model_validate(pack)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error publishing brand pack: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ─── Brand Assets ────────────────────────────────────────

@router.get("/{brand_id}/assets", response_model=BrandAssetListResponse)
async def list_assets(
    brand_id: UUID,
    asset_type: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandAssetListResponse:
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    assets = BrandService.list_assets(db, brand_id, asset_type=asset_type, category=category, approval_status=approval_status)
    blob_svc = get_brands_blob_storage_service()
    results = []
    for a in assets:
        sas_url = blob_svc.generate_read_sas_url(a.blob_path) if blob_svc else None
        resp = BrandAssetResponse.model_validate(a)
        resp.sas_url = sas_url
        results.append(resp)
    return BrandAssetListResponse(assets=results)


@router.post("/{brand_id}/assets", response_model=BrandAssetResponse, status_code=status.HTTP_201_CREATED)
async def upload_asset(
    brand_id: UUID,
    file: UploadFile = File(...),
    asset_type: str = Form(...),
    name: str = Form(...),
    category: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    alt_text: Optional[str] = Form(None),
    variant: Optional[str] = Form(None),
    locale: Optional[str] = Form(None),
    ops_tags: Optional[str] = Form(None),
    social_tags: Optional[str] = Form(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandAssetResponse:
    brand = BrandService.get_brand(db, brand_id)
    if not brand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Brand not found")
    content_type = file.content_type or "application/octet-stream"
    if content_type not in ALLOWED_UPLOAD_MIMES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"File type {content_type} is not allowed")
    if content_type == "image/svg+xml":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SVG files are not allowed (XSS risk)")

    blob_svc = get_brands_blob_storage_service(required=True)
    try:
        asset = BrandService.create_asset_record(
            db, brand_id=brand_id, blob_path="pending",
            content_type=content_type, asset_type=asset_type, name=name,
            category=category, description=description, alt_text=alt_text,
            variant=variant, locale=locale, ops_tags=ops_tags, social_tags=social_tags,
        )
        db.commit()
        db.refresh(asset)
        blob_path = f"brands/{brand.slug}/{asset_type}/{asset.asset_id}_{file.filename or 'file'}"
        content = await file.read()
        blob_svc.upload_bytes(blob_path, content, content_type=content_type)
        asset.blob_path = blob_path
        asset.size_bytes = len(content)
        db.commit()
        db.refresh(asset)
        sas_url = blob_svc.generate_read_sas_url(blob_path)
        resp = BrandAssetResponse.model_validate(asset)
        resp.sas_url = sas_url
        return resp
    except SQLAlchemyError as e:
        logger.exception("DB error uploading asset: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.delete("/assets/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_asset(
    asset_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    asset = BrandService.get_asset(db, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")
    blob_svc = get_brands_blob_storage_service()
    if blob_svc and asset.blob_path and asset.blob_path != "pending":
        blob_svc.delete_blob(asset.blob_path)
    try:
        BrandService.delete_asset(db, asset)
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error deleting asset: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
