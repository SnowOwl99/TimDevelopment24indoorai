"""
Venue access API endpoints.

Provides internal endpoints for L3 Gateway to determine which venues/offices
a user can access based on venue management assignments.

L3 fetches office IDs here (e.g. hashes from VenueMapping.SourceVenueId) and
passes them as venue_ids to L4a workforce endpoints. L4a decodes hashes to
numeric Nostradamus IDs using workforce.Offices in the workforce layer.

Results are cached in Redis (L5b) with a configurable TTL to avoid hitting
the database on every request.  Cache is keyed per user+source_system.
"""

import json
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from uuid import UUID
from sqlalchemy.orm import Session
from sqlalchemy import and_

import redis.asyncio as aioredis

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.venue import Venue, VenueManager, VenueMapping

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal/venue-access", tags=["venue-access"])
OPS_MANAGER_TYPES = ("VM", "RM", "CM", "MD", "ADM")

_CACHE_PREFIX = "venue_access:"
_redis: Optional[aioredis.Redis] = None
_redis_available: Optional[bool] = None


async def _get_redis() -> Optional[aioredis.Redis]:
    """Lazily connect to Redis.  Returns None if unavailable."""
    global _redis, _redis_available
    if _redis_available is False:
        return None
    if _redis is not None:
        return _redis
    if not settings.redis_url:
        _redis_available = False
        logger.info("Venue-access cache: Redis URL not configured — caching disabled")
        return None
    try:
        _redis = aioredis.from_url(settings.redis_url, decode_responses=True)
        await _redis.ping()
        _redis_available = True
        logger.info("Venue-access cache: Redis connected")
        return _redis
    except Exception as exc:
        _redis_available = False
        logger.warning("Venue-access cache: Redis unavailable, falling back to DB-only: %s", exc)
        return None


async def _cache_get(key: str) -> Optional[List[str]]:
    r = await _get_redis()
    if r is None:
        return None
    try:
        data = await r.get(key)
        if data is not None:
            return json.loads(data)
    except Exception as exc:
        logger.warning("Venue-access cache GET failed: %s", exc)
    return None


async def _cache_set(key: str, value: List[str], ttl: int) -> None:
    r = await _get_redis()
    if r is None:
        return
    try:
        await r.set(key, json.dumps(value), ex=ttl)
    except Exception as exc:
        logger.warning("Venue-access cache SET failed: %s", exc)


async def _cache_del(key: str) -> None:
    r = await _get_redis()
    if r is None:
        return
    try:
        await r.delete(key)
    except Exception as exc:
        logger.warning("Venue-access cache DEL failed: %s", exc)


def _office_ids_key(user_id: UUID, source_system: str, exclude_franchise: bool = False, only_franchise: bool = False) -> str:
    suffix = ":no_franchise" if exclude_franchise else ":only_franchise" if only_franchise else ""
    return f"{_CACHE_PREFIX}office_ids:{user_id}:{source_system}{suffix}"


def _venue_ids_key(user_id: UUID) -> str:
    return f"{_CACHE_PREFIX}venue_ids:{user_id}"


async def invalidate_user_venue_cache(user_id: UUID) -> None:
    """Invalidate all cached venue/office ID lookups for a user.

    Must be called whenever VenueManager assignments change so the next
    request picks up the fresh DB state.
    """
    for src in ("nostradamus", "bureau-de-wit", "exact"):
        await _cache_del(_office_ids_key(user_id, src, exclude_franchise=False, only_franchise=False))
        await _cache_del(_office_ids_key(user_id, src, exclude_franchise=True, only_franchise=False))
        await _cache_del(_office_ids_key(user_id, src, exclude_franchise=False, only_franchise=True))
    await _cache_del(_venue_ids_key(user_id))
    logger.info("Invalidated venue-access cache for user %s", user_id)


@router.get("/user/{user_id}/office-ids")
async def get_user_accessible_office_ids(
    user_id: UUID,
    source_system: str = Query("nostradamus", description="Source system to map from (default: 'nostradamus')"),
    exclude_franchise: bool = Query(False, description="Exclude venues flagged as franchise"),
    only_franchise: bool = Query(False, description="Return ONLY franchise venues"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> List[str]:
    """
    Get list of office IDs (from source system) that a user can access.

    Returns raw SourceVenueId from VenueMappings (may be hashes). L3 passes
    these as venue_ids to L4a workforce endpoints; L4a decodes hashes to
    numeric Nostradamus IDs using workforce.Offices in the workforce layer.

    Franchise filtering:
      - exclude_franchise=true  -> remove IsFranchise=1 venues (show own only)
      - only_franchise=true     -> keep ONLY IsFranchise=1 venues
      - both false (default)    -> return all accessible venues

    Results cached in Redis with VENUE_ACCESS_CACHE_TTL (default 10 min).
    """
    cache_key = _office_ids_key(user_id, source_system, exclude_franchise, only_franchise)
    cached = await _cache_get(cache_key)
    if cached is not None:
        logger.debug("office-ids cache HIT for user %s (%d ids)", user_id, len(cached))
        return cached

    try:
        venue_managers = db.query(VenueManager).filter(
            and_(
                VenueManager.user_id == user_id,
                VenueManager.manager_type.in_(OPS_MANAGER_TYPES),
            )
        ).all()

        if not venue_managers:
            await _cache_set(cache_key, [], settings.venue_access_cache_ttl)
            return []

        venue_ids = [vm.venue_id for vm in venue_managers]

        if exclude_franchise or only_franchise:
            franchise_venue_ids = {
                v.venue_id for v in
                db.query(Venue.venue_id).filter(
                    and_(Venue.venue_id.in_(venue_ids), Venue.is_franchise == True)
                ).all()
            }
            if exclude_franchise:
                venue_ids = [vid for vid in venue_ids if vid not in franchise_venue_ids]
            elif only_franchise:
                venue_ids = [vid for vid in venue_ids if vid in franchise_venue_ids]
            if not venue_ids:
                await _cache_set(cache_key, [], settings.venue_access_cache_ttl)
                return []

        mappings = db.query(VenueMapping).filter(
            and_(
                VenueMapping.venue_id.in_(venue_ids),
                VenueMapping.source_system == source_system
            )
        ).all()

        office_ids = [mapping.source_venue_id for mapping in mappings]
        logger.info(
            "User %s has access to %d offices via %d venues (exclude_franchise=%s, only_franchise=%s, cache MISS)",
            user_id, len(office_ids), len(venue_ids), exclude_franchise, only_franchise,
        )

        await _cache_set(cache_key, office_ids, settings.venue_access_cache_ttl)
        return office_ids
    except Exception as e:
        logger.error("Error getting accessible office IDs for user %s: %s", user_id, e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error getting accessible office IDs: {str(e)}",
        )


@router.get("/user/{user_id}/venue-ids")
async def get_user_accessible_venue_ids(
    user_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> List[str]:
    """
    Get list of venue IDs that a user can access
    based on their venue management assignments.

    Returns venue IDs where user is assigned as VM, RM, CM, MD, or ADM.
    Results cached in Redis with VENUE_ACCESS_CACHE_TTL (default 10 min).
    """
    cache_key = _venue_ids_key(user_id)
    cached = await _cache_get(cache_key)
    if cached is not None:
        logger.debug("venue-ids cache HIT for user %s (%d ids)", user_id, len(cached))
        return cached

    try:
        venue_managers = db.query(VenueManager).filter(
            and_(
                VenueManager.user_id == user_id,
                VenueManager.manager_type.in_(OPS_MANAGER_TYPES),
            )
        ).all()

        venue_ids = [str(vm.venue_id) for vm in venue_managers]
        logger.info("User %s has access to %d venues (cache MISS)", user_id, len(venue_ids))

        await _cache_set(cache_key, venue_ids, settings.venue_access_cache_ttl)
        return venue_ids
    except Exception as e:
        logger.error("Error getting accessible venue IDs for user %s: %s", user_id, e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error getting accessible venue IDs: {str(e)}",
        )


@router.get("/user/{user_id}/venue/{venue_id}/manager-types")
async def get_user_manager_types_for_venue(
    user_id: UUID,
    venue_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> List[str]:
    """
    Get manager types (VM, RM, CM, MD, ADM) for a user for a specific venue.
    Used by facilities ticket review to show Approve as VM / Approve as RM etc.
    """
    try:
        venue_managers = db.query(VenueManager).filter(
            and_(
                VenueManager.user_id == user_id,
                VenueManager.venue_id == venue_id,
                VenueManager.manager_type.in_(OPS_MANAGER_TYPES),
            )
        ).all()
        return list(dict.fromkeys([vm.manager_type for vm in venue_managers]))
    except Exception as e:
        logger.error("Error getting manager types for user %s venue %s: %s", user_id, venue_id, e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e),
        )
