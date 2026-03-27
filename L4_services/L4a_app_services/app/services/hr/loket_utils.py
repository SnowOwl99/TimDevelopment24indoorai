"""Shared Loket HR utilities used across employee_request_service and onboarding_service."""

import logging
from typing import Optional

from sqlalchemy.orm import Session

from app.integrations.l4b_client import L4bClient, get_l4b_client
from app.models.database.venue import VenueMapping

logger = logging.getLogger(__name__)


def resolve_loket_employer_id(db: Session, venue_id) -> Optional[str]:
    """Resolve the Loket employer external ID from um.VenueMappings.

    Prefers the primary mapping; falls back to any Loket mapping for the venue.
    """
    mapping = (
        db.query(VenueMapping)
        .filter(
            VenueMapping.venue_id == str(venue_id),
            VenueMapping.source_system == "loket",
        )
        .order_by(VenueMapping.is_primary.desc())
        .first()
    )
    if not mapping:
        return None
    return mapping.source_venue_id


def require_l4b_client() -> L4bClient:
    """Get the L4b client or raise a descriptive error."""
    client = get_l4b_client()
    if not client:
        raise RuntimeError("L4b client not configured")
    return client


def extract_concept_employee_id(result: dict) -> Optional[str]:
    """Extract the concept employee ID from a Loket create/update response.

    Loket returns the ID under different keys depending on the endpoint version.
    """
    cid = (
        result.get("id")
        or result.get("uniqueName")
        or result.get("conceptEmployeeId")
    )
    if not cid:
        key = result.get("key")
        if key:
            cid = str(key)
    return cid or None


def deep_merge(base: dict, overlay: dict) -> dict:
    """Recursively merge overlay into base, only overwriting leaf values.

    Preserves sibling keys at every nesting level so that updating
    personalDetails doesn't wipe out address, etc.
    """
    merged = dict(base)
    for key, value in overlay.items():
        if (
            key in merged
            and isinstance(merged[key], dict)
            and isinstance(value, dict)
        ):
            merged[key] = deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged
