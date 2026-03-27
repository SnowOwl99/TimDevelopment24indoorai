"""L6 Aggregator API client with dedicated HMAC authentication.

Generates X-L6-Token headers that include method/path/canonical query
in the HMAC signature, matching the guard in L6's security layer.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time
from typing import Any, Optional
from urllib.parse import parse_qs, urlencode

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_CALLER_ID = "l4b-data-access"


def _canonical_query(params: dict[str, Any]) -> str:
    """Sort and normalize query params for deterministic HMAC input."""
    normalized: dict[str, str] = {}
    for key in sorted(params):
        val = str(params[key]).strip()
        if val:
            normalized[key.lower()] = val
    return urlencode(normalized, doseq=False)


def _generate_l6_token(method: str, path: str, params: dict[str, Any]) -> str:
    """Build the X-L6-Token value: caller:timestamp:hmac_hex."""
    ts = str(int(time.time()))
    canon_q = _canonical_query(params)
    message = f"{_CALLER_ID}:{ts}:{method.upper()}:{path}:{canon_q}"
    sig = hmac.new(
        settings.l6_api_secret.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{_CALLER_ID}:{ts}:{sig}"


class AggregatorApiClient:
    """HTTP client for the L6 Aggregator API."""

    def __init__(self) -> None:
        self.base_url = settings.aggregator_api_url.rstrip("/")
        self._client = httpx.Client(timeout=120.0, follow_redirects=True)
        logger.info("AggregatorApiClient initialised → %s", self.base_url)

    def _get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        params = {k: v for k, v in (params or {}).items() if v is not None and str(v).strip()}
        token = _generate_l6_token("GET", path, params)
        url = f"{self.base_url}{path}"
        r = self._client.get(url, params=params, headers={"X-L6-Token": token})
        r.raise_for_status()
        return r.json()

    # --- Reference data ---

    def distinct_venues(self) -> list[dict[str, Any]]:
        data = self._get("/venues/distinct")
        return data.get("venues", [])

    # --- Aggregated endpoints ---

    def revenue_daily(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
        ownership: Optional[str] = None,
        main_category: Optional[str] = None,
        sub_category: Optional[str] = None,
        pricing: Optional[str] = None,
        sales_channel: Optional[str] = None,
        payment_method: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        data = self._get("/revenue/daily", {
            "date_from": date_from,
            "date_to": date_to,
            "venue_codes": venue_codes,
            "country": country,
            "ownership": ownership,
            "main_category": main_category,
            "sub_category": sub_category,
            "pricing": pricing,
            "sales_channel": sales_channel,
            "payment_method": payment_method,
        })
        return data.get("data", [])

    def revenue_daily_by_category(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
        main_category: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        data = self._get("/revenue/daily-by-category", {
            "date_from": date_from,
            "date_to": date_to,
            "venue_codes": venue_codes,
            "country": country,
            "main_category": main_category,
        })
        return data.get("data", [])

    def revenue_by_venue(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
        ownership: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        data = self._get("/revenue/by-venue", {
            "date_from": date_from,
            "date_to": date_to,
            "venue_codes": venue_codes,
            "country": country,
            "ownership": ownership,
        })
        return data.get("data", [])

    def revenue_comparison(
        self,
        curr_from: str,
        curr_to: str,
        prev_from: str,
        prev_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        data = self._get("/revenue/comparison", {
            "curr_from": curr_from,
            "curr_to": curr_to,
            "prev_from": prev_from,
            "prev_to": prev_to,
            "venue_codes": venue_codes,
            "country": country,
        })
        return data.get("data", [])

    def revenue_hourly(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
        main_category: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        data = self._get("/revenue/hourly", {
            "date_from": date_from,
            "date_to": date_to,
            "venue_codes": venue_codes,
            "country": country,
            "main_category": main_category,
        })
        return data.get("data", [])

    def top_products(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
        top_n: int = 50,
        main_category: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        data = self._get("/products/top", {
            "date_from": date_from,
            "date_to": date_to,
            "venue_codes": venue_codes,
            "country": country,
            "top_n": top_n,
            "main_category": main_category,
        })
        return data.get("data", [])

    # --- Health ---

    def health(self) -> bool:
        try:
            r = self._client.get(f"{self.base_url}/health", timeout=5.0)
            return r.status_code == 200
        except Exception:
            return False

    def close(self) -> None:
        if hasattr(self, "_client"):
            self._client.close()


_client_instance: Optional[AggregatorApiClient] = None


def get_aggregator_api_client() -> AggregatorApiClient:
    global _client_instance
    if _client_instance is None:
        _client_instance = AggregatorApiClient()
    return _client_instance
