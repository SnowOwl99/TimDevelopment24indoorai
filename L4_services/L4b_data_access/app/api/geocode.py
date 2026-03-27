"""
Geocoding API routes.

Exposes OpenCage forward-geocoding to internal callers (L5d worker).
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.clients.opencage_geocoder import get_opencage_client
from app.core.s2s_auth import require_internal_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/geocode", tags=["geocode"])


class ForwardGeocodeRequest(BaseModel):
    query: str = Field(..., description="Address or place name to geocode")
    country_code: Optional[str] = Field(
        default=None,
        description="ISO-3166-1 alpha-2 country hint (e.g. NL)",
        max_length=2,
    )


class ForwardGeocodeResponse(BaseModel):
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    confidence: Optional[int] = None
    formatted_address: Optional[str] = None


@router.post("/forward", response_model=ForwardGeocodeResponse)
async def forward_geocode(
    body: ForwardGeocodeRequest,
    _service_id: str = Depends(require_internal_auth),
) -> ForwardGeocodeResponse:
    """Forward-geocode an address via OpenCage."""
    try:
        client = get_opencage_client()
        result = client.forward_geocode(body.query, body.country_code)
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Geocode request failed")
        raise HTTPException(status_code=502, detail="Upstream geocoding error") from exc

    if result is None:
        return ForwardGeocodeResponse()

    return ForwardGeocodeResponse(**result)
