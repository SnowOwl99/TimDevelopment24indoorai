"""Loket.nl API client.

Handles concept employee CRUD, documents, signatures, and convert-to-employee.
Uses OAuthTokenManager for token management (Key Vault in prod, dev file locally).
"""
import logging
import threading
from typing import Any, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_VERSIONED_ACCEPT = "application/json;version=2018-01-01"
_PLAIN_ACCEPT = "application/json"


class LoketClient:
    """Client for the Loket.nl REST API."""

    def __init__(self) -> None:
        self._base_url = settings.loket_api_base_url.rstrip("/")
        self._http = httpx.Client(timeout=60.0, follow_redirects=True)
        self._token_manager = None
        self._lock = threading.Lock()
        logger.info("LoketClient initialized (base_url=%s)", self._base_url)

    def _get_token_manager(self):
        if self._token_manager is not None:
            return self._token_manager
        with self._lock:
            if self._token_manager is not None:
                return self._token_manager
            from app.services.oauth_token_manager import OAuthTokenManager
            from app.services.oauth_token_manager.keyvault_store import KeyVaultTokenStore
            from app.services.oauth_token_manager.dev_store import DevFileTokenStore

            if settings.azure_key_vault_url:
                store = KeyVaultTokenStore(settings.azure_key_vault_url)
            else:
                store = DevFileTokenStore(settings.oauth_token_file)
            self._token_manager = OAuthTokenManager(store=store, db_url=settings.app_database_url)
            return self._token_manager

    def _headers(self, accept: str = _VERSIONED_ACCEPT) -> dict[str, str]:
        token = self._get_token_manager().get_access_token("loket")
        return {
            "Authorization": f"Bearer {token}",
            "Accept": accept,
            "Content-Type": "application/json",
        }

    def _request(
        self,
        method: str,
        path: str,
        *,
        json_data: Any = None,
        accept: str = _VERSIONED_ACCEPT,
        retry_on_401: bool = True,
    ) -> Any:
        url = f"{self._base_url}{path}"
        headers = self._headers(accept)
        response = self._http.request(method, url, headers=headers, json=json_data)

        if response.status_code == 401 and retry_on_401:
            logger.warning("Loket 401 on %s %s — forcing token refresh", method, path)
            self._get_token_manager().force_refresh("loket")
            headers = self._headers(accept)
            response = self._http.request(method, url, headers=headers, json=json_data)

        if response.status_code == 429:
            retry_after = response.headers.get("Retry-After", "60")
            logger.warning("Loket rate-limited on %s %s (Retry-After: %s)", method, path, retry_after)

        response.raise_for_status()
        if response.status_code == 204 or not response.content:
            return {}
        return response.json()

    @staticmethod
    def _extract_embedded(response: Any) -> list[dict]:
        """Extract _embedded list from Loket's paginated envelope.

        Loket returns: { totalSize, pageSize, _embedded: [...], ... }
        This helper unwraps to just the list.
        """
        if isinstance(response, list):
            return response
        if isinstance(response, dict):
            embedded = response.get("_embedded")
            if isinstance(embedded, list):
                return embedded
        return []

    # --- Employer methods ---

    def get_employers(self) -> list[dict]:
        """List all employers accessible with current token."""
        return self._extract_embedded(self._request("GET", "/providers/employers"))

    def get_payroll_administrations(self, employer_id: str) -> list[dict]:
        """List payroll administrations for an employer."""
        return self._extract_embedded(
            self._request("GET", f"/providers/employers/{employer_id}/payrolladministrations")
        )

    def get_functions(self, employer_id: str) -> list[dict]:
        """List functions (role definitions) for an employer."""
        return self._extract_embedded(
            self._request("GET", f"/providers/employers/{employer_id}/functions")
        )

    def get_document_templates(self, employer_id: str) -> list[dict]:
        """List document templates for an employer."""
        return self._extract_embedded(
            self._request("GET", f"/providers/employers/{employer_id}/documenttemplates")
        )

    # --- Concept Employee methods ---

    def create_concept_employee(self, employer_id: str, payload: dict) -> dict:
        return self._request("POST", f"/providers/employers/{employer_id}/conceptemployees", json_data=payload)

    def get_concept_employee(self, employer_id: str, concept_employee_id: str) -> dict:
        return self._request("GET", f"/providers/employers/{employer_id}/conceptemployees/{concept_employee_id}")

    def update_concept_employee(self, employer_id: str, concept_employee_id: str, payload: dict) -> dict:
        return self._request("PUT", f"/providers/employers/conceptemployees/{concept_employee_id}", json_data=payload)

    def update_concept_employee_bsn(self, employer_id: str, concept_employee_id: str, bsn: str) -> dict:
        return self._request(
            "PUT",
            f"/providers/employers/conceptemployees/{concept_employee_id}/citizenservicenumber",
            json_data={"citizenServiceNumber": bsn},
            accept=_VERSIONED_ACCEPT,
        )

    def invite_concept_employee(self, employer_id: str, concept_employee_id: str) -> dict:
        return self._request("POST", f"/providers/employers/{employer_id}/conceptemployees/{concept_employee_id}/invite")

    # --- Document methods ---

    def upload_document(self, concept_employee_id: str, document_payload: dict) -> dict:
        """Upload a document to a concept employee.
        Uses plain Accept header — versioned header triggers WAF 403.
        """
        return self._request(
            "POST",
            f"/providers/employers/conceptemployees/{concept_employee_id}/documents",
            json_data=document_payload,
            accept=_PLAIN_ACCEPT,
        )

    def list_documents(self, concept_employee_id: str) -> list[dict]:
        return self._extract_embedded(
            self._request("GET", f"/providers/employers/conceptemployees/{concept_employee_id}/documents")
        )

    def get_document(self, concept_employee_id: str, document_id: str) -> bytes:
        """Download a document binary."""
        url = f"{self._base_url}/providers/employers/conceptemployees/{concept_employee_id}/documents/{document_id}"
        token = self._get_token_manager().get_access_token("loket")
        response = self._http.get(url, headers={"Authorization": f"Bearer {token}", "Accept": "*/*"})
        response.raise_for_status()
        return response.content

    # --- Signature / Qwoater methods ---

    def initiate_signature(self, concept_employee_id: str, document_id: str) -> dict:
        return self._request(
            "POST",
            f"/providers/employers/conceptemployees/{concept_employee_id}/documents/{document_id}/signature",
        )

    def get_signature_status(self, concept_employee_id: str, document_id: str) -> dict:
        return self._request(
            "GET",
            f"/providers/employers/conceptemployees/{concept_employee_id}/documents/{document_id}/signature",
        )

    # --- Convert to employee ---

    def convert_to_employee(self, concept_employee_id: str, validate_only: bool = False) -> dict:
        headers_extra = {}
        if validate_only:
            headers_extra["X-ValidateOnly"] = "true"
        url = f"{self._base_url}/providers/employers/conceptemployees/{concept_employee_id}/convertToEmployee"
        headers = self._headers()
        headers.update(headers_extra)
        response = self._http.patch(url, headers=headers, json={})
        response.raise_for_status()
        if response.status_code == 204 or not response.content:
            return {}
        return response.json()

    # --- Metadata ---

    def get_concept_employee_metadata(self, employer_id: str) -> dict:
        return self._request("GET", f"/providers/employers/{employer_id}/conceptemployees/metadata")

    # --- Employee data (for sync/dashboards) ---

    def get_employees(self, employer_id: str) -> list[dict]:
        return self._extract_embedded(
            self._request("GET", f"/providers/employers/{employer_id}/employees")
        )

    def get_employment_comprehensive(self, employer_id: str) -> list[dict]:
        return self._extract_embedded(
            self._request("GET", f"/providers/employers/{employer_id}/employees/employments/comprehensive")
        )

    def update_employment_end_date(
        self, employer_id: str, employment_id: str, end_date: str
    ) -> dict:
        """Set employment end date (termination) via PutEmploymentByEmploymentId."""
        return self._request(
            "PUT",
            f"/providers/employers/{employer_id}/employments/{employment_id}",
            json_data={"endDate": end_date},
        )

    def close(self) -> None:
        self._http.close()
        if self._token_manager:
            self._token_manager.close()

    def test_connection(self) -> bool:
        try:
            employers = self.get_employers()
            logger.info("Loket connection test: found %d employers", len(employers) if isinstance(employers, list) else 0)
            return True
        except Exception:
            logger.exception("Loket connection test failed")
            return False


# --- Singleton ---

_client: Optional[LoketClient] = None


def get_loket_client() -> Optional[LoketClient]:
    """Get or create the Loket client singleton."""
    global _client
    if _client is not None:
        return _client
    if not settings.loket_api_base_url:
        logger.warning("LOKET_API_BASE_URL not configured — Loket integration disabled")
        return None
    try:
        _client = LoketClient()
        return _client
    except Exception:
        logger.exception("Failed to initialise Loket client")
        return None
