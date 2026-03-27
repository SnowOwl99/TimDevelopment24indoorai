"""Invoice Router config service — entity routing + supplier pattern CRUD."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database.invoices import (
    InvoiceEntityRoutingConfig,
    InvoiceSupplierPatternConfig,
    InvoiceSystemSetting,
)

logger = logging.getLogger(__name__)


class InvoiceConfigService:
    """CRUD for entity routing configuration and supplier patterns."""

    # ── Entity routing ────────────────────────────────────────────────

    @staticmethod
    def list_entities(db: Session) -> List[InvoiceEntityRoutingConfig]:
        return (
            db.query(InvoiceEntityRoutingConfig)
            .order_by(InvoiceEntityRoutingConfig.entity_name)
            .all()
        )

    @staticmethod
    def create_entity(
        db: Session,
        entity_name: str,
        destination_email: str,
        country: Optional[str] = None,
        patterns: Optional[str] = None,
        vat_number: Optional[str] = None,
        coc_number: Optional[str] = None,
        address: Optional[str] = None,
    ) -> InvoiceEntityRoutingConfig:
        entity = InvoiceEntityRoutingConfig(
            entity_name=entity_name,
            destination_email=destination_email,
            country=country,
            patterns=patterns,
            vat_number=vat_number,
            coc_number=coc_number,
            address=address,
        )
        db.add(entity)
        db.commit()
        db.refresh(entity)
        return entity

    @staticmethod
    def update_entity(
        db: Session,
        entity_config_id: UUID,
        updates: dict,
    ) -> Optional[InvoiceEntityRoutingConfig]:
        entity = db.query(InvoiceEntityRoutingConfig).filter(
            InvoiceEntityRoutingConfig.entity_config_id == entity_config_id,
        ).first()
        if not entity:
            return None
        for key, val in updates.items():
            if val is not None and hasattr(entity, key):
                setattr(entity, key, val)
        entity.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(entity)
        return entity

    @staticmethod
    def delete_entity(db: Session, entity_config_id: UUID) -> bool:
        entity = db.query(InvoiceEntityRoutingConfig).filter(
            InvoiceEntityRoutingConfig.entity_config_id == entity_config_id,
        ).first()
        if not entity:
            return False
        db.delete(entity)
        db.commit()
        return True

    # ── Supplier patterns ─────────────────────────────────────────────

    @staticmethod
    def list_patterns(db: Session) -> List[InvoiceSupplierPatternConfig]:
        return (
            db.query(InvoiceSupplierPatternConfig)
            .order_by(InvoiceSupplierPatternConfig.supplier_pattern)
            .all()
        )

    @staticmethod
    def create_pattern(
        db: Session,
        supplier_pattern: str,
        match_type: str,
        override_entity_name: str,
    ) -> InvoiceSupplierPatternConfig:
        pattern = InvoiceSupplierPatternConfig(
            supplier_pattern=supplier_pattern,
            match_type=match_type,
            override_entity_name=override_entity_name,
        )
        db.add(pattern)
        db.commit()
        db.refresh(pattern)
        return pattern

    @staticmethod
    def update_pattern(
        db: Session,
        pattern_id: UUID,
        updates: dict,
    ) -> Optional[InvoiceSupplierPatternConfig]:
        pattern = db.query(InvoiceSupplierPatternConfig).filter(
            InvoiceSupplierPatternConfig.pattern_id == pattern_id,
        ).first()
        if not pattern:
            return None
        for key, val in updates.items():
            if val is not None and hasattr(pattern, key):
                setattr(pattern, key, val)
        pattern.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(pattern)
        return pattern

    @staticmethod
    def delete_pattern(db: Session, pattern_id: UUID) -> bool:
        pattern = db.query(InvoiceSupplierPatternConfig).filter(
            InvoiceSupplierPatternConfig.pattern_id == pattern_id,
        ).first()
        if not pattern:
            return False
        db.delete(pattern)
        db.commit()
        return True

    # ── System settings ────────────────────────────────────────────────

    @staticmethod
    def list_settings(db: Session) -> List[InvoiceSystemSetting]:
        return db.query(InvoiceSystemSetting).order_by(InvoiceSystemSetting.setting_key).all()

    @staticmethod
    def get_setting(db: Session, key: str) -> Optional[InvoiceSystemSetting]:
        return db.query(InvoiceSystemSetting).filter(
            InvoiceSystemSetting.setting_key == key,
        ).first()

    @staticmethod
    def upsert_setting(
        db: Session,
        key: str,
        value: str,
        description: Optional[str] = None,
    ) -> InvoiceSystemSetting:
        setting = db.query(InvoiceSystemSetting).filter(
            InvoiceSystemSetting.setting_key == key,
        ).first()
        if setting:
            setting.setting_value = value
            if description is not None:
                setting.description = description
            setting.updated_at = datetime.now(timezone.utc)
        else:
            setting = InvoiceSystemSetting(
                setting_key=key,
                setting_value=value,
                description=description,
            )
            db.add(setting)
        db.commit()
        db.refresh(setting)
        return setting
