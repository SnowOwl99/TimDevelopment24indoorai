"""Brand pack management service — brands, versioned packs, file assets."""
from __future__ import annotations

import logging
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.database.brands import Brand, BrandAsset, BrandPack

logger = logging.getLogger(__name__)


class BrandService:

    # ─── Brand CRUD ──────────────────────────────────────────

    @staticmethod
    def list_brands(db: Session, include_inactive: bool = False) -> list[dict[str, Any]]:
        q = db.query(Brand)
        if not include_inactive:
            q = q.filter(Brand.is_active == True)  # use == not .is_(); SQL Server BIT expects = 1 not IS 1
        brands = q.order_by(Brand.name).all()

        result = []
        for b in brands:
            active_pack = (
                db.query(BrandPack)
                .filter(BrandPack.brand_id == b.brand_id, BrandPack.status == "published")
                .first()
            )
            asset_count = (
                db.query(func.count(BrandAsset.asset_id))
                .filter(BrandAsset.brand_id == b.brand_id)
                .scalar()
            ) or 0
            result.append({
                "brand": b,
                "active_pack_version": active_pack.version if active_pack else None,
                "asset_count": asset_count,
            })
        return result

    @staticmethod
    def get_brand(db: Session, brand_id: UUID) -> Optional[Brand]:
        return db.query(Brand).filter(Brand.brand_id == brand_id).first()

    @staticmethod
    def create_brand(db: Session, name: str, slug: str) -> Brand:
        brand = Brand(name=name, slug=slug)
        db.add(brand)
        db.flush()
        return brand

    @staticmethod
    def update_brand(db: Session, brand: Brand, name: Optional[str] = None, is_active: Optional[bool] = None) -> Brand:
        if name is not None:
            brand.name = name
        if is_active is not None:
            brand.is_active = is_active
        db.flush()
        return brand

    # ─── Brand Pack Lifecycle ────────────────────────────────

    @staticmethod
    def list_packs(db: Session, brand_id: UUID) -> list[BrandPack]:
        return (
            db.query(BrandPack)
            .filter(BrandPack.brand_id == brand_id)
            .order_by(BrandPack.version.desc())
            .all()
        )

    @staticmethod
    def get_active_pack(db: Session, brand_id: UUID) -> Optional[BrandPack]:
        return (
            db.query(BrandPack)
            .filter(BrandPack.brand_id == brand_id, BrandPack.status == "published")
            .first()
        )

    @staticmethod
    def get_pack(db: Session, pack_id: UUID) -> Optional[BrandPack]:
        return db.query(BrandPack).filter(BrandPack.brand_pack_id == pack_id).first()

    @staticmethod
    def create_pack(
        db: Session,
        brand_id: UUID,
        tokens_json: str,
        component_presets_json: Optional[str] = None,
        config_json: Optional[str] = None,
        created_by: Optional[str] = None,
        clone_from_latest: bool = False,
    ) -> BrandPack:
        latest = (
            db.query(BrandPack)
            .filter(BrandPack.brand_id == brand_id)
            .order_by(BrandPack.version.desc())
            .first()
        )
        next_version = (latest.version + 1) if latest else 1

        if clone_from_latest and latest:
            tokens_json = tokens_json or latest.tokens_json
            component_presets_json = component_presets_json or latest.component_presets_json
            config_json = config_json or latest.config_json

        pack = BrandPack(
            brand_id=brand_id,
            version=next_version,
            status="draft",
            tokens_json=tokens_json,
            component_presets_json=component_presets_json,
            config_json=config_json,
            created_by=created_by,
        )
        db.add(pack)
        db.flush()
        return pack

    @staticmethod
    def update_pack(
        db: Session,
        pack: BrandPack,
        tokens_json: Optional[str] = None,
        component_presets_json: Optional[str] = None,
        config_json: Optional[str] = None,
    ) -> BrandPack:
        if pack.status != "draft":
            raise ValueError("Only draft packs can be edited")
        if tokens_json is not None:
            pack.tokens_json = tokens_json
        if component_presets_json is not None:
            pack.component_presets_json = component_presets_json
        if config_json is not None:
            pack.config_json = config_json
        db.flush()
        return pack

    @staticmethod
    def publish_pack(db: Session, pack: BrandPack, published_by: Optional[str] = None) -> BrandPack:
        if pack.status != "draft":
            raise ValueError("Only draft packs can be published")
        db.query(BrandPack).filter(
            BrandPack.brand_id == pack.brand_id,
            BrandPack.status == "published",
        ).update({"status": "archived"}, synchronize_session="fetch")
        pack.status = "published"
        pack.published_at = func.sysutcdatetime()
        pack.published_by = published_by
        db.flush()
        return pack

    # ─── Brand Assets ────────────────────────────────────────

    @staticmethod
    def list_assets(
        db: Session,
        brand_id: UUID,
        asset_type: Optional[str] = None,
        category: Optional[str] = None,
        approval_status: Optional[str] = None,
    ) -> list[BrandAsset]:
        q = db.query(BrandAsset).filter(BrandAsset.brand_id == brand_id)
        if asset_type:
            q = q.filter(BrandAsset.asset_type == asset_type)
        if category:
            q = q.filter(BrandAsset.category == category)
        if approval_status:
            q = q.filter(BrandAsset.approval_status == approval_status)
        return q.order_by(BrandAsset.created_at.desc()).all()

    @staticmethod
    def create_asset_record(
        db: Session,
        brand_id: UUID,
        blob_path: str,
        content_type: str,
        asset_type: str,
        name: str,
        category: Optional[str] = None,
        description: Optional[str] = None,
        alt_text: Optional[str] = None,
        variant: Optional[str] = None,
        locale: Optional[str] = None,
        ops_tags: Optional[str] = None,
        social_tags: Optional[str] = None,
        created_by: Optional[str] = None,
    ) -> BrandAsset:
        asset = BrandAsset(
            brand_id=brand_id,
            blob_path=blob_path,
            content_type=content_type,
            asset_type=asset_type,
            name=name,
            category=category,
            description=description,
            alt_text=alt_text,
            variant=variant,
            locale=locale,
            ops_tags=ops_tags,
            social_tags=social_tags,
            size_bytes=0,
            approval_status="approved",
            created_by=created_by,
        )
        db.add(asset)
        db.flush()
        return asset

    @staticmethod
    def update_asset_size(db: Session, asset: BrandAsset, size_bytes: int) -> None:
        asset.size_bytes = size_bytes
        db.flush()

    @staticmethod
    def get_asset(db: Session, asset_id: UUID) -> Optional[BrandAsset]:
        return db.query(BrandAsset).filter(BrandAsset.asset_id == asset_id).first()

    @staticmethod
    def delete_brand(db: Session, brand: Brand) -> None:
        """Delete a brand (cascades to packs and assets; venue FK is SET NULL)."""
        db.delete(brand)
        db.flush()

    @staticmethod
    def delete_asset(db: Session, asset: BrandAsset) -> None:
        db.delete(asset)
        db.flush()
