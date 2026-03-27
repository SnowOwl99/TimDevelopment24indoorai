"""Context enrichment for mailing rules."""
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.database.venue import Venue, VenueManager
from app.models.database.user import User


# Key aliases: context may use different names for the same concept
_KEY_ALIASES = {
    "venue_id": ["venue_id"],
    "requester_user_id": ["requester_user_id", "requester_id"],
    "approver_user_id": ["approver_user_id", "approver_id"],
}


def enrich_context(db: Session, context: dict[str, Any]) -> dict[str, Any]:
    """
    Enrich context with venue name, venue managers, user email/name, app_url.
    Normalize key aliases.
    """
    result = dict(context)

    # Normalize key aliases
    for canonical, aliases in _KEY_ALIASES.items():
        for alias in aliases:
            if alias in result and canonical not in result:
                result[canonical] = result[alias]
                break

    # From venue_id: look up venue name and VenueManagers
    venue_id = result.get("venue_id")
    if venue_id:
        try:
            uid = UUID(str(venue_id)) if not isinstance(venue_id, UUID) else venue_id
            venue = db.query(Venue).filter(Venue.venue_id == uid).first()
            if venue:
                result["venue_name"] = venue.name
                managers = db.query(VenueManager).filter(VenueManager.venue_id == uid).all()
                manager_emails = []
                for m in managers:
                    u = db.query(User).filter(User.user_id == m.user_id).first()
                    if u and u.email:
                        manager_emails.append(u.email)
                result["venue_manager_emails"] = manager_emails
        except (ValueError, TypeError):
            pass

    # From requester_user_id / approver_user_id: look up user email/name
    for key in ("requester_user_id", "approver_user_id"):
        user_id = result.get(key)
        if user_id:
            try:
                uid = UUID(str(user_id)) if not isinstance(user_id, UUID) else user_id
                user = db.query(User).filter(User.user_id == uid).first()
                if user:
                    prefix = key.replace("_user_id", "")
                    result[f"{prefix}_email"] = user.email
                    result[f"{prefix}_name"] = user.display_name or user.email or ""
            except (ValueError, TypeError):
                pass

    # Add app_url from config
    result["app_url"] = getattr(settings, "app_url", "https://app.24indoor.com")

    return result
