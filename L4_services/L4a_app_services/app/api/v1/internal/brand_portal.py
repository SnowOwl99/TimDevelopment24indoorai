"""
Brand portal internal API — scope brands by user's venue(s) and resolve venue addresses.

Returns only brands that are assigned to venues the user manages (VenueManager).
Also resolves venue physical addresses via entity_routing_config VenueMappings.
"""

import logging
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import and_, func as sqlfunc

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.venue import Venue, VenueManager, VenueMapping
from app.models.database.brands import Brand
from app.models.database.invoices import InvoiceEntityRoutingConfig
from app.models.schemas.brands import BrandListResponse, BrandResponse
from app.services.brands.brand_service import BrandService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal/brand-portal", tags=["brand-portal"])

OPS_MANAGER_TYPES = ("VM", "RM", "CM", "MD", "ADM")


@router.get("/user/{user_id}/brands", response_model=BrandListResponse, status_code=status.HTTP_200_OK)
async def get_brands_for_user(
    user_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> BrandListResponse:
    """
    Return active brands that the user can see via their venue assignments.
    User must be a venue manager (VM, RM, CM, MD, ADM); we collect distinct brand_id
    from those venues and return the corresponding active brands.
    """
    # Venue IDs the user manages
    venue_managers = (
        db.query(VenueManager.venue_id)
        .filter(
            and_(
                VenueManager.user_id == user_id,
                VenueManager.manager_type.in_(OPS_MANAGER_TYPES),
            )
        )
        .distinct()
        .all()
    )
    venue_ids = [v[0] for v in venue_managers]

    if not venue_ids:
        logger.info("Brand portal: user %s has no venue assignments", user_id)
        return BrandListResponse(brands=[])

    # Distinct brand_ids from those venues (exclude NULL)
    brand_id_rows = (
        db.query(Venue.brand_id)
        .filter(Venue.venue_id.in_(venue_ids), Venue.brand_id.isnot(None))
        .distinct()
        .all()
    )
    brand_ids = [b[0] for b in brand_id_rows]

    if not brand_ids:
        logger.info("Brand portal: user %s venues have no brand assigned", user_id)
        return BrandListResponse(brands=[])

    # Full brand list (active only) with pack/asset counts — reuse BrandService
    all_brand_data = BrandService.list_brands(db, include_inactive=False)
    # Filter to only brands in brand_ids
    allowed_set = set(brand_ids)
    filtered = [d for d in all_brand_data if d["brand"].brand_id in allowed_set]

    brands = [
        BrandResponse(
            brand_id=d["brand"].brand_id,
            name=d["brand"].name,
            slug=d["brand"].slug,
            is_active=d["brand"].is_active,
            created_at=d["brand"].created_at,
            updated_at=d["brand"].updated_at,
            active_pack_version=d.get("active_pack_version"),
            asset_count=d.get("asset_count"),
        )
        for d in filtered
    ]
    return BrandListResponse(brands=brands)


# ── Venue address resolution ────────────────────────────────────────

class VenueAddressItem(BaseModel):
    venue_id: UUID
    venue_name: str
    country_code: Optional[str]
    address: Optional[str]
    brand_id: Optional[UUID]
    brand_name: Optional[str]


class VenueAddressListResponse(BaseModel):
    venues: List[VenueAddressItem]


@router.get("/venue-addresses", response_model=VenueAddressListResponse, status_code=status.HTTP_200_OK)
async def get_venue_addresses(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueAddressListResponse:
    """
    Return all active venues with their physical address resolved via
    VenueMapping(source_system='entity_routing_config') -> EntityRoutingConfig.address.
    """
    # Two-step: get venues, then batch-resolve addresses via entity_routing_config mappings
    all_venues = (
        db.query(Venue)
        .filter(Venue.is_active == True)  # noqa: E712 — SQL Server BIT needs == not .is_()
        .order_by(Venue.name)
        .all()
    )
    venue_ids = [v.venue_id for v in all_venues]

    # Get entity_routing_config mappings for all venues
    erc_mappings = (
        db.query(VenueMapping.venue_id, VenueMapping.source_venue_id)
        .filter(
            VenueMapping.venue_id.in_(venue_ids),
            VenueMapping.source_system == "entity_routing_config",
        )
        .all()
    )
    # venue_id -> entity_config_id (as string, trimmed/lowered)
    venue_to_erc: dict[UUID, str] = {}
    erc_id_set: set[str] = set()
    for vm_venue_id, source_id in erc_mappings:
        normalized = source_id.strip().lower()
        venue_to_erc[vm_venue_id] = normalized
        erc_id_set.add(normalized)

    # Fetch addresses from EntityRoutingConfig
    erc_address_map: dict[str, str] = {}
    if erc_id_set:
        erc_rows = (
            db.query(InvoiceEntityRoutingConfig.entity_config_id, InvoiceEntityRoutingConfig.address)
            .filter(InvoiceEntityRoutingConfig.address.isnot(None))
            .all()
        )
        for eid, addr in erc_rows:
            normalized = str(eid).strip().lower()
            if normalized in erc_id_set and addr:
                erc_address_map[normalized] = addr

    # Build final list: venue_id -> resolved address
    rows = []
    for v in all_venues:
        erc_key = venue_to_erc.get(v.venue_id)
        address = erc_address_map.get(erc_key) if erc_key else None
        rows.append((v.venue_id, v.name, v.country_code, v.brand_id, address))

    # Batch-fetch brand names
    brand_ids = {r[3] for r in rows if r[3]}
    brand_map: dict[UUID, str] = {}
    if brand_ids:
        for b in db.query(Brand.brand_id, Brand.name).filter(Brand.brand_id.in_(brand_ids)).all():
            brand_map[b[0]] = b[1]

    items = [
        VenueAddressItem(
            venue_id=r[0],
            venue_name=r[1],
            country_code=r[2],
            brand_id=r[3],
            brand_name=brand_map.get(r[3]) if r[3] else None,
            address=r[4],
        )
        for r in rows
    ]
    return VenueAddressListResponse(venues=items)
