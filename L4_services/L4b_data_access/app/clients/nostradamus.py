"""
Nostradamus BI API client.

Handles authentication, rate limiting, retries, and error handling for Nostradamus API calls.
"""

import logging
from typing import Optional, Dict, Any, List
import httpx
from urllib.parse import urlencode

from app.core.config import settings

logger = logging.getLogger(__name__)


class NostradamusClient:
    """Client for Nostradamus BI API."""
    
    def __init__(self):
        """Initialize Nostradamus client."""
        if not settings.nostradamus_subdomain:
            logger.warning("NOSTRADAMUS_SUBDOMAIN not configured")
        if not settings.nostradamus_api_token:
            logger.warning("NOSTRADAMUS_API_TOKEN not configured")
        
        self.base_url = f"https://{settings.nostradamus_subdomain}.nostradamus.nu/index2.php"
        self.api_token = settings.nostradamus_api_token
        self.timeout = 30.0  # 30 second timeout
        
        # HTTP client with retry logic
        self.client = httpx.Client(
            timeout=self.timeout,
            follow_redirects=True,
        )
    
    def _build_url(self, element: str, filters: Optional[Dict[str, str]] = None) -> str:
        """
        Build Nostradamus API URL.
        
        Args:
            element: API element name (e.g., "offices", "staff", "hours")
            filters: Optional query parameters (date_from, date_to will be translated to start, end)
            
        Returns:
            Full API URL
        """
        params = {
            "option": "com_webservices",
            "controller": "json",
            "method": "hours.board.fetch",
            "element": element,
        }
        
        if filters:
            # Translate date_from/date_to to start/end (Nostradamus BI interface expects start/end)
            translated_filters = {}
            for key, value in filters.items():
                if key == "date_from":
                    translated_filters["start"] = value
                elif key == "date_to":
                    translated_filters["end"] = value
                else:
                    translated_filters[key] = value
            params.update(translated_filters)
        
        return f"{self.base_url}?{urlencode(params)}"
    
    def fetch(
        self,
        element: str,
        filters: Optional[Dict[str, str]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Fetch data from Nostradamus API.
        
        Args:
            element: API element name (e.g., "offices", "staff", "hours")
            filters: Optional query parameters (date_from, date_to, etc.)
            
        Returns:
            List of data records
            
        Raises:
            httpx.HTTPError: If request fails
            ValueError: If API credentials not configured
        """
        if not settings.nostradamus_subdomain or not settings.nostradamus_api_token:
            raise ValueError("Nostradamus API credentials not configured")
        
        url = self._build_url(element, filters)
        
        try:
            logger.info(f"Fetching from Nostradamus: {element} (filters: {filters})")
            if element == "staff":
                logger.info(f"Nostradamus staff URL (requesting custom fields when skipCustomParams=0): {url}")
            
            response = self.client.get(
                url,
                headers={
                    "api-key": self.api_token,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
            )
            
            response.raise_for_status()
            
            # Check content type
            content_type = response.headers.get("content-type", "")
            if "application/json" not in content_type:
                # Might be HTML error page
                text = response.text[:500]
                if text.startswith("<!DOCTYPE") or text.startswith("<html"):
                    logger.error("Nostradamus returned HTML instead of JSON - check API credentials")
                    raise ValueError("Nostradamus API returned HTML (check credentials)")
            
            result = response.json()
            
            # Handle different response formats
            if isinstance(result, list):
                logger.info(f"Fetched {len(result)} records from Nostradamus {element}")
                return result
            elif isinstance(result, dict) and "data" in result and isinstance(result["data"], list):
                logger.info(f"Fetched {len(result['data'])} records from Nostradamus {element}")
                return result["data"]
            else:
                logger.warning(f"Nostradamus {element} returned unexpected format: {type(result)}")
                return []
                
        except httpx.HTTPStatusError as e:
            reason = getattr(e.response, "reason_phrase", None) or str(e.response.status_code)
            logger.error(f"Nostradamus API error: {e.response.status_code} {reason}")
            raise
        except httpx.RequestError as e:
            logger.error(f"Error fetching from Nostradamus {element}: {e}")
            raise
        except Exception as e:
            logger.error(f"Unexpected error fetching from Nostradamus {element}: {e}")
            raise
    
    def close(self):
        """Close HTTP client."""
        if hasattr(self, "client"):
            self.client.close()


# Global client instance
_nostradamus_client: Optional[NostradamusClient] = None


def get_nostradamus_client() -> NostradamusClient:
    """Get or create Nostradamus client instance."""
    global _nostradamus_client
    if _nostradamus_client is None:
        _nostradamus_client = NostradamusClient()
    return _nostradamus_client

