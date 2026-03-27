"""
OpenCage geocoding client.

Forward-geocodes addresses via the OpenCage API so venue markers on the
brand-mapping map use real coordinates instead of country-centroid fallbacks.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from opencage.geocoder import OpenCageGeocode

from app.core.config import settings

logger = logging.getLogger(__name__)


class OpenCageClient:
    """Thin wrapper around the OpenCage Python SDK."""

    def __init__(self) -> None:
        if not settings.opencage_api_key:
            logger.warning("OPENCAGE_API_KEY not configured")
        self.geocoder = OpenCageGeocode(settings.opencage_api_key)

    def forward_geocode(
        self,
        query: str,
        country_code: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """
        Geocode an address string and return the best result.

        Args:
            query: Free-form address or place name.
            country_code: Optional ISO-3166-1 alpha-2 hint (e.g. "NL").

        Returns:
            ``{latitude, longitude, confidence, formatted_address}`` for the
            top result, or *None* if nothing was found.
        """
        if not settings.opencage_api_key:
            raise ValueError("OPENCAGE_API_KEY not configured in L4b")

        params: Dict[str, Any] = {"no_annotations": 1, "limit": 1}
        if country_code:
            params["countrycode"] = country_code.lower()

        try:
            results = self.geocoder.geocode(query, **params)
        except Exception:
            logger.exception("OpenCage geocode failed for query=%r", query)
            raise

        if not results:
            logger.info("No results for query=%r country=%s", query, country_code)
            return None

        best = results[0]
        geo = best.get("geometry", {})
        return {
            "latitude": geo.get("lat"),
            "longitude": geo.get("lng"),
            "confidence": best.get("confidence"),
            "formatted_address": best.get("formatted", ""),
        }

    def close(self) -> None:
        pass


_opencage_client: Optional[OpenCageClient] = None


def get_opencage_client() -> OpenCageClient:
    global _opencage_client
    if _opencage_client is None:
        _opencage_client = OpenCageClient()
    return _opencage_client
