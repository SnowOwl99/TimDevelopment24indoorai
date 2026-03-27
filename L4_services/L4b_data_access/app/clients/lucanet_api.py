"""L6 LucaNet API client — HMAC-authenticated HTTP client for LucaNet endpoints.

The LucaNet endpoints live under /lucanet/* on the same L6 server as the
Aggregator endpoints, authenticated with the same HMAC secret.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time
from typing import Any, Optional
from urllib.parse import urlencode

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_CALLER_ID = "l4b-data-access"


def _canonical_query(params: dict[str, Any]) -> str:
    normalized: dict[str, str] = {}
    for key in sorted(params):
        val = str(params[key]).strip()
        if val:
            normalized[key.lower()] = val
    return urlencode(normalized, doseq=False)


def _generate_l6_token(method: str, path: str, params: dict[str, Any]) -> str:
    ts = str(int(time.time()))
    canon_q = _canonical_query(params)
    message = f"{_CALLER_ID}:{ts}:{method.upper()}:{path}:{canon_q}"
    sig = hmac.new(
        settings.l6_api_secret.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{_CALLER_ID}:{ts}:{sig}"


class LucaNetApiClient:
    """HTTP client for the L6 LucaNet endpoints."""

    def __init__(self) -> None:
        self.base_url = settings.aggregator_api_url.rstrip("/")
        self._client = httpx.Client(timeout=300.0, follow_redirects=True)
        logger.info("LucaNetApiClient initialised -> %s/lucanet", self.base_url)

    def _get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        params = {k: v for k, v in (params or {}).items() if v is not None and str(v).strip()}
        token = _generate_l6_token("GET", path, params)
        url = f"{self.base_url}{path}"
        r = self._client.get(url, params=params, headers={"X-L6-Token": token})
        r.raise_for_status()
        return r.json()

    # --- Discovery ---

    def list_tables(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/tables").get("tables", [])

    def list_columns(self, schema_name: Optional[str] = None, table_name: Optional[str] = None) -> list[dict[str, Any]]:
        p: dict[str, Any] = {}
        if schema_name:
            p["schema_name"] = schema_name
        if table_name:
            p["table_name"] = table_name
        return self._get("/lucanet/columns", p).get("columns", [])

    def preview_table(self, table_name: str, schema_name: str = "dbo", row_limit: int = 100) -> dict[str, Any]:
        return self._get("/lucanet/preview", {"schema_name": schema_name, "table_name": table_name, "row_limit": row_limit})

    # --- Dimensions ---

    def organisations(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/organisations").get("organisations", [])

    def accounts(self, workspace_id: Optional[str] = None) -> list[dict[str, Any]]:
        p: dict[str, Any] = {}
        if workspace_id:
            p["workspace_id"] = workspace_id
        return self._get("/lucanet/accounts", p).get("accounts", [])

    def periods(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/periods").get("periods", [])

    def data_levels(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/data-levels").get("data_levels", [])

    def adjustment_levels(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/adjustment-levels").get("adjustment_levels", [])

    def workspaces(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/workspaces").get("workspaces", [])

    def transaction_types(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/transaction-types").get("transaction_types", [])

    def partners(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/partners").get("partners", [])

    def exchange_rates(self, period_from: Optional[str] = None, period_to: Optional[str] = None) -> list[dict[str, Any]]:
        p: dict[str, Any] = {}
        if period_from:
            p["period_from"] = period_from
        if period_to:
            p["period_to"] = period_to
        return self._get("/lucanet/exchange-rates", p).get("exchange_rates", [])

    def last_export(self) -> dict[str, Any] | None:
        return self._get("/lucanet/last-export").get("last_export")

    # --- Extraction (for nightly sync pipeline, no caching) ---

    def extract_export_info(self) -> dict[str, Any] | None:
        return self._get("/lucanet/extract/export-info").get("export_info")

    def extract_facts(self, period_id: str) -> dict[str, Any]:
        return self._get("/lucanet/extract/facts", {"period_id": period_id})

    def extract_facts_count(self, period_id: Optional[str] = None) -> dict[str, Any]:
        p: dict[str, Any] = {}
        if period_id:
            p["period_id"] = period_id
        return self._get("/lucanet/extract/facts-count", p)

    def extract_accounts(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/accounts").get("data", [])

    def extract_organisations(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/organisations").get("data", [])

    def extract_periods(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/periods").get("data", [])

    def extract_data_levels(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/data-levels").get("data", [])

    def extract_adjustment_levels(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/adjustment-levels").get("data", [])

    def extract_workspaces(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/workspaces").get("data", [])

    def extract_transaction_types(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/transaction-types").get("data", [])

    def extract_partners(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/partners").get("data", [])

    def extract_exchange_rates(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/exchange-rates").get("data", [])

    def extract_schema_info(self) -> list[dict[str, Any]]:
        return self._get("/lucanet/extract/schema-info").get("tables", [])

    # --- Health ---

    def health(self) -> bool:
        try:
            r = self._client.get(f"{self.base_url}/health", timeout=5.0)
            return r.json().get("lucanet_db") == "ok"
        except Exception:
            return False

    def close(self) -> None:
        if hasattr(self, "_client"):
            self._client.close()


_client_instance: Optional[LucaNetApiClient] = None


def get_lucanet_api_client() -> LucaNetApiClient:
    global _client_instance
    if _client_instance is None:
        _client_instance = LucaNetApiClient()
    return _client_instance
