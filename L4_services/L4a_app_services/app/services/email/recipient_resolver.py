"""Recipient resolution for mailing rules."""
import json
import logging
from typing import Any

from sqlalchemy.orm import Session

from app.models.database.user import User
from app.models.database.venue import VenueManager
from app.services.email.context_enrichment import enrich_context

logger = logging.getLogger(__name__)


def resolve_recipients(db: Session, config: list[dict], context: dict[str, Any]) -> list[str]:
    """
    Resolve recipient config to list of email addresses.
    Handles: static, role, variable, venue_role, all_users types.
    Deduplicates and returns list of email addresses.
    """
    enriched = enrich_context(db, context)
    emails: set[str] = set()

    for entry in config:
        if not isinstance(entry, dict):
            continue
        t = entry.get("type")
        if t == "static" and "emails" in entry:
            for e in entry["emails"] or []:
                if e and isinstance(e, str) and "@" in e:
                    emails.add(e.strip().lower())
        elif t == "variable" and "variable" in entry:
            key = entry["variable"]
            val = enriched.get(key)
            if val and isinstance(val, str) and "@" in val:
                emails.add(val.strip().lower())
        elif t == "venue_role" and "venue_roles" in entry:
            venue_id = enriched.get("venue_id")
            if venue_id:
                managers = db.query(VenueManager).filter(
                    VenueManager.venue_id == venue_id,
                    VenueManager.manager_type.in_(entry["venue_roles"] or []),
                ).all()
                for m in managers:
                    u = db.query(User).filter(User.user_id == m.user_id).first()
                    if u and u.email:
                        emails.add(u.email.strip().lower())
        elif t == "role":
            # Role-based: would need Role -> User mapping; placeholder
            logger.warning("Recipient type 'role' not fully implemented")
        elif t == "all_users":
            users = db.query(User).filter(User.is_active).all()
            for u in users:
                if u.email:
                    emails.add(u.email.strip().lower())

    return sorted(emails)
