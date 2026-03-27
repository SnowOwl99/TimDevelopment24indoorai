"""
Resolve venue/office IDs (possibly hashed) to source-system-specific IDs.

L3 passes venue_ids as received from venue-access (e.g. hashes). L4a decodes
them here using workforce.Offices (source_system=nostradamus) or um.VenueMappings
(for other source systems like bureau-de-wit, aggregator) so filtering and L4b
use the correct source IDs.
"""

import hashlib
import logging
import re
from typing import List, Optional, Set, Tuple

from sqlalchemy.orm import Session

from app.models.database.workforce import Office
from app.models.database.venue import VenueMapping

logger = logging.getLogger(__name__)

# 40-char hex (SHA-256 as used by L5d generate_office_hash)
_HEX_HASH_PATTERN = re.compile(r"^[a-fA-F0-9]{40}$")


def _office_hash(office_id: str) -> str:
    """Same as L5d: SHA-256 of 'office:{id}'."""
    return hashlib.sha256(f"office:{office_id}".encode()).hexdigest()


def _resolve_ids_to_accountant_ids(
    db: Session, ids: List[str], source_system: str = "nostradamus"
) -> List[str]:
    """Resolve a list of IDs (hashes or numeric) to Nostradamus AccountantIds."""
    if not ids:
        return []
    offices = (
        db.query(Office)
        .filter(
            Office.source_system == source_system,
            Office.accountant_id.isnot(None),
        )
        .all()
    )
    result: Set[str] = set()
    source_set = set(ids)
    for office in offices:
        aid = (office.accountant_id or "").strip()
        if not aid:
            continue
        sk = (office.source_key or "").strip()
        if aid in source_set or sk in source_set:
            result.add(aid)
            continue
        if _HEX_HASH_PATTERN.match(aid) is None and _office_hash(aid) in source_set:
            result.add(aid)
    for sid in ids:
        if _HEX_HASH_PATTERN.match(sid) is None and sid.isdigit():
            result.add(sid)
    return list(result)


def resolve_venue_ids_to_nostradamus_office_ids(
    db: Session,
    venue_ids: Optional[List[str]] = None,
    office_id: Optional[str] = None,
    source_system: str = "nostradamus",
) -> tuple[List[str], Optional[str]]:
    """
    Decode venue_ids and office_id (hashes or raw) to numeric Nostradamus AccountantIds.

    L3 sends hashes from venue-access; L4a decodes here using workforce.Offices.

    Returns:
        (resolved_venue_ids, resolved_office_id) for use in filtering and L4b.
    """
    resolved_venue_ids = _resolve_ids_to_accountant_ids(db, venue_ids or [], source_system)
    resolved_office_id: Optional[str] = None
    if office_id:
        single = _resolve_ids_to_accountant_ids(db, [office_id], source_system)
        resolved_office_id = single[0] if single else None
    if (venue_ids or []) and not resolved_venue_ids:
        logger.warning(
            "Venue scope resolver returned 0 office IDs for %s input ids (workforce.Offices may be empty or hashes not matched)",
            len(venue_ids or []),
        )
    return (resolved_venue_ids, resolved_office_id)


def resolve_venue_ids_to_source_ids(
    db: Session,
    venue_ids: Optional[List[str]],
    source_system: str,
) -> Tuple[Optional[List[str]], List[str]]:
    """
    Generic resolver: map internal venue_ids (hashes from L3/venue-access) to
    source-system-specific IDs via um.VenueMappings.

    Works for any source_system (bureau-de-wit, aggregator, etc.) that has
    rows in um.VenueMappings.

    Returns:
        (resolved_source_ids, unmapped_venue_ids)
        resolved_source_ids is None when no venue_ids filter was provided (= all).
        unmapped_venue_ids lists any venue_ids that had no mapping row.
    """
    if not venue_ids:
        return (None, [])

    mappings = (
        db.query(VenueMapping)
        .filter(VenueMapping.source_system == source_system)
        .all()
    )
    if not mappings:
        logger.warning(
            "No VenueMappings for source_system=%s; returning empty scope", source_system,
        )
        return ([], list(venue_ids))

    hash_to_source: dict[str, str] = {}
    raw_to_source: dict[str, str] = {}
    for m in mappings:
        venue_id_str = str(m.venue_id).lower()
        source_vid = str(m.source_venue_id).strip()
        raw_to_source[venue_id_str] = source_vid
        hashed = _office_hash(venue_id_str)
        hash_to_source[hashed] = source_vid

    resolved: list[str] = []
    unmapped: list[str] = []
    for vid in venue_ids:
        vid_lower = vid.lower()
        if vid_lower in raw_to_source:
            resolved.append(raw_to_source[vid_lower])
        elif vid_lower in hash_to_source:
            resolved.append(hash_to_source[vid_lower])
        else:
            unmapped.append(vid)

    if unmapped and resolved:
        logger.info(
            "resolve_venue_ids_to_source_ids(%s): %d resolved, %d unmapped",
            source_system, len(resolved), len(unmapped),
        )
    elif not resolved:
        logger.warning(
            "resolve_venue_ids_to_source_ids(%s): 0 resolved from %d input ids",
            source_system, len(venue_ids),
        )

    return (resolved, unmapped)
