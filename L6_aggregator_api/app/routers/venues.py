"""Venue reference data endpoints."""

from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.db.connection import execute_query
from app.queries.venues import DISTINCT_VENUES
from app.security.hmac_auth import require_l6_auth

router = APIRouter(prefix="/venues", tags=["venues"])


class Venue(BaseModel):
    venue_code: str
    venue_name: str
    venue_city: str
    country_code: str
    venue_ownership: str
    venue_opening_date: Optional[str] = None


class VenuesResponse(BaseModel):
    venues: list[Venue]
    total: int


@router.get("/distinct", response_model=VenuesResponse)
def distinct_venues(caller: str = Depends(require_l6_auth)):
    rows = execute_query(DISTINCT_VENUES)
    venues = []
    for r in rows:
        opening = r.get("VenueOpeningDate")
        if isinstance(opening, date):
            opening = opening.isoformat()
        venues.append(Venue(
            venue_code=str(r.get("VenueCode", "")).strip(),
            venue_name=str(r.get("VenueName", "")).strip(),
            venue_city=str(r.get("VenueCity", "")).strip(),
            country_code=str(r.get("CountryCode", "")).strip(),
            venue_ownership=str(r.get("VenueOwnership", "")).strip(),
            venue_opening_date=str(opening) if opening else None,
        ))
    return VenuesResponse(venues=venues, total=len(venues))
