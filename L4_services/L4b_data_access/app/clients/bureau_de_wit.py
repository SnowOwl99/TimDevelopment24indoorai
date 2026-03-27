"""
Bureau de Wit API client.

All external Bureau de Wit traffic is routed through L4b so L5d workers
stay compliant with the SAD/routing policy.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class BureauDeWitClient:
    """Client for Bureau de Wit REST API."""

    def __init__(self) -> None:
        if not settings.bureau_de_wit_access_key:
            logger.warning("BUREAU_DE_WIT_ACCESS_KEY not configured")

        self.base_url = settings.bureau_de_wit_base_url.rstrip("/")
        self.access_key = settings.bureau_de_wit_access_key
        self.client = httpx.Client(timeout=60.0, follow_redirects=True)

    @staticmethod
    def _decode_response_json(response: httpx.Response) -> Dict[str, Any]:
        """Decode JSON even when upstream uses non-UTF8 payload bytes."""
        try:
            parsed = response.json()
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

        raw = response.content
        for encoding in ("utf-8", "cp1252", "latin-1"):
            try:
                parsed = json.loads(raw.decode(encoding))
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                continue

        parsed = json.loads(raw.decode("utf-8", errors="replace"))
        if not isinstance(parsed, dict):
            raise ValueError("Unexpected non-object JSON response from Bureau de Wit")
        return parsed

    def fetch_page(
        self,
        endpoint: str,
        continueat: Optional[str],
        page_size_param_name: str,
        page_size: int,
    ) -> Dict[str, Any]:
        """
        Fetch one page from Bureau de Wit.

        Args:
            endpoint: '/getaudits' or '/getlabresults'
            continueat: cursor timestamp
            page_size_param_name: maxnumberofaudits or maxnumberoflabreports
            page_size: page size
        """
        if not self.access_key:
            raise ValueError("BUREAU_DE_WIT_ACCESS_KEY not configured in L4b")

        url = f"{self.base_url}{endpoint}"
        params: Dict[str, Any] = {page_size_param_name: page_size}
        if continueat:
            params["continueat"] = continueat

        response = self.client.get(
            url,
            params=params,
            headers={"AccessKey": self.access_key},
        )
        response.raise_for_status()
        data = self._decode_response_json(response)
        if not isinstance(data, dict):
            raise ValueError(f"Unexpected response format from {endpoint}: {type(data)}")
        return data

    def close(self) -> None:
        if hasattr(self, "client"):
            self.client.close()


_bureau_de_wit_client: Optional[BureauDeWitClient] = None


def get_bureau_de_wit_client() -> BureauDeWitClient:
    global _bureau_de_wit_client
    if _bureau_de_wit_client is None:
        _bureau_de_wit_client = BureauDeWitClient()
    return _bureau_de_wit_client
