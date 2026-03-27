"""
Access-profile invalidation helpers.

When admin actions change a user's roles, permissions, department, venue
assignments, etc., call these helpers to expire the cached AccessProfile in
all of the affected user's active sessions.  L3's session-auth middleware
will detect the expired profile on the very next request and rebuild it
from the database — no logout required.
"""

import logging
from typing import Sequence
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database.user_role import UserRole
from app.models.database.venue import VenueManager
from app.services.session_store.redis_store import get_session_store

logger = logging.getLogger(__name__)


async def invalidate_access_profile(user_id: UUID) -> None:
    """Expire the access profile for a single user across all their sessions."""
    store = get_session_store()
    if not store:
        logger.debug("Session store unavailable — skipping access-profile invalidation for %s", user_id)
        return
    count = await store.expire_access_profiles_for_user(str(user_id))
    if count:
        logger.info("Expired access profile in %d session(s) for user %s", count, user_id)


async def invalidate_access_profiles(user_ids: Sequence[UUID]) -> None:
    """Expire the access profile for multiple users."""
    for uid in set(user_ids):
        await invalidate_access_profile(uid)


async def invalidate_access_profiles_for_role(db: Session, role_id: int) -> None:
    """Expire access profiles for every user holding a given role."""
    user_ids = [
        row.user_id
        for row in db.query(UserRole.user_id).filter(UserRole.role_id == role_id).all()
    ]
    if user_ids:
        logger.info("Role %d changed — invalidating access profiles for %d user(s)", role_id, len(user_ids))
        await invalidate_access_profiles(user_ids)


async def invalidate_access_profiles_for_venue(db: Session, venue_id: UUID) -> None:
    """Expire access profiles for every manager assigned to a venue."""
    user_ids = [
        row.user_id
        for row in db.query(VenueManager.user_id).filter(VenueManager.venue_id == venue_id).distinct().all()
    ]
    if user_ids:
        logger.info("Venue %s changed — invalidating access profiles for %d user(s)", venue_id, len(user_ids))
        await invalidate_access_profiles(user_ids)
