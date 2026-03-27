"""
Exact Online REST API client — multi-instance.

Supports multiple Exact Online instances (NL, GB, DE, etc.) via Chief Token
Manager auto-discovery. CTM list_tokens() returns all tokens linked to the
API key; each token maps to one Exact Online country instance.

L4b routes stay unchanged — division codes are globally unique across Exact
instances, so the client routes per-division calls to the correct instance.
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_TOKEN_BUFFER_SECONDS = 60
_MAX_PAGINATION_PAGES = 500

_COUNTRY_BASE_URLS: dict[str, str] = {
    "NL": "https://start.exactonline.nl",
    "GB": "https://start.exactonline.co.uk",
    "UK": "https://start.exactonline.co.uk",
    "DE": "https://start.exactonline.de",
    "BE": "https://start.exactonline.be",
    "FR": "https://start.exactonline.fr",
    "ES": "https://start.exactonline.es",
}

_COUNTRY_KEYWORDS = ["NL", "GB", "UK", "DE", "BE", "FR", "ES"]


@dataclass
class ExactInstance:
    """One Exact Online country instance (one CTM token)."""
    token_id: str
    country: str
    base_url: str
    description: str
    current_division: Optional[int] = None


class ExactOnlineClient:
    """
    Multi-instance Exact Online REST API client.

    On first use, discovers all instances from CTM (or uses a single configured
    token). Caches access tokens per instance. Routes division-scoped calls to
    the correct instance via a division_code → instance map.
    """

    def __init__(self) -> None:
        self.default_base_url = settings.exact_online_base_url.rstrip("/")
        self.ctm_base_url = settings.exact_online_chief_token_base_url.rstrip("/")
        self.ctm_api_key = settings.exact_online_chief_token_api_key
        self.configured_token_id = settings.exact_online_chief_token_id or ""
        self.default_division = settings.exact_online_default_division

        self._lock = threading.Lock()
        self._instances: list[ExactInstance] = []
        self._instance_tokens: dict[str, tuple[str, float]] = {}
        self._div_to_instance: dict[int, ExactInstance] = {}
        self._discovered = False

        self.client = httpx.Client(timeout=120.0, follow_redirects=True)

    # ------------------------------------------------------------------
    # Instance discovery
    # ------------------------------------------------------------------

    def _discover_instances(self) -> None:
        """Populate self._instances from CTM (idempotent, thread-safe)."""
        if self._discovered:
            return
        with self._lock:
            if self._discovered:
                return

            if self.configured_token_id:
                self._instances = [ExactInstance(
                    token_id=self.configured_token_id,
                    country="",
                    base_url=self.default_base_url,
                    description="configured via EXACT_CHIEF_TOKEN_ID",
                )]
                logger.info("Exact Online: single-instance mode (token %s…)", self.configured_token_id[:12])
            else:
                tokens = self._list_ctm_tokens()
                for t in tokens:
                    country = self._detect_country(t.get("description", ""))
                    base_url = _COUNTRY_BASE_URLS.get(country, self.default_base_url)
                    self._instances.append(ExactInstance(
                        token_id=t["id"],
                        country=country,
                        base_url=base_url,
                        description=t.get("description", ""),
                    ))
                logger.info(
                    "Exact Online: discovered %d instance(s) from CTM: %s",
                    len(self._instances),
                    ", ".join(f"{i.country or '?'}({i.token_id[:8]}…)" for i in self._instances),
                )
            self._discovered = True

    def _list_ctm_tokens(self) -> list[dict[str, Any]]:
        url = f"{self.ctm_base_url}/v1/oauth/tokens"
        headers = {"X-API-Key": self.ctm_api_key}
        resp = self.client.get(url, headers=headers)
        resp.raise_for_status()
        data = resp.json()
        return data if isinstance(data, list) else []

    @staticmethod
    def _detect_country(description: str) -> str:
        words = description.upper().split()
        for kw in _COUNTRY_KEYWORDS:
            if kw in words:
                return kw
        return ""

    # ------------------------------------------------------------------
    # Per-instance token management
    # ------------------------------------------------------------------

    def _get_access_token_for(self, instance: ExactInstance) -> str:
        """Get or refresh the access token for a specific instance. Thread-safe."""
        with self._lock:
            cached = self._instance_tokens.get(instance.token_id)
            if cached:
                header, exp = cached
                if time.time() < exp - _TOKEN_BUFFER_SECONDS:
                    return header

        url = f"{self.ctm_base_url}/v1/oauth/tokens/{instance.token_id}"
        headers = {"X-API-Key": self.ctm_api_key}
        resp = self.client.get(url, headers=headers)
        resp.raise_for_status()
        data = resp.json()

        access_token = data.get("accessToken")
        if not access_token:
            raise ValueError(f"CTM response missing accessToken for {instance.token_id}")
        token_type = data.get("tokenType", "Bearer").strip()

        expires_at_str = data.get("expiresAt")
        if expires_at_str:
            try:
                dt = datetime.fromisoformat(expires_at_str.replace("Z", "+00:00"))
                expires_at = dt.timestamp()
            except (ValueError, TypeError):
                expires_at = time.time() + 3600
        else:
            expires_at = time.time() + 3600

        header_value = f"{token_type} {access_token}".strip()
        with self._lock:
            self._instance_tokens[instance.token_id] = (header_value, expires_at)
        logger.info(
            "Access token refreshed for %s [%s] (expires in %ds)",
            instance.country or "default", instance.description[:40],
            int(expires_at - time.time()),
        )
        return header_value

    def _headers_for(self, instance: ExactInstance) -> dict[str, str]:
        token = self._get_access_token_for(instance)
        return {"Authorization": token, "Accept": "application/json"}

    # ------------------------------------------------------------------
    # Low-level HTTP (instance-aware)
    # ------------------------------------------------------------------

    def _get_for(
        self, instance: ExactInstance, path: str, params: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        base = instance.base_url
        url = f"{base}{path}" if path.startswith("/") else f"{base}/{path}"
        resp = self.client.get(url, headers=self._headers_for(instance), params=params)
        if resp.status_code == 429:
            logger.warning("Exact rate limit (429) for %s, Retry-After: %s", instance.country, resp.headers.get("Retry-After", "60"))
        if resp.status_code >= 400:
            body = resp.text[:500] if resp.text else "(empty)"
            logger.error("Exact API %d for %s %s: %s", resp.status_code, instance.country, path, body)
        resp.raise_for_status()
        if not resp.text or not resp.text.strip():
            return {}
        return resp.json()

    def _get_all_pages_for(
        self, instance: ExactInstance, path: str, params: Optional[dict[str, Any]] = None,
    ) -> tuple[list[dict[str, Any]], int]:
        """Paginated OData GET against a specific instance. Returns (results, total_pages)."""
        all_results: list[dict[str, Any]] = []
        page_count = 0
        current_url: Optional[str] = None
        current_params = params.copy() if params else {}

        while page_count < _MAX_PAGINATION_PAGES:
            if current_url is None:
                base = instance.base_url
                url = f"{base}{path}" if path.startswith("/") else f"{base}/{path}"
                resp = self.client.get(url, headers=self._headers_for(instance), params=current_params)
            else:
                from urllib.parse import urlparse
                parsed = urlparse(current_url)
                base_host = urlparse(instance.base_url).netloc
                if parsed.netloc and parsed.netloc != base_host:
                    logger.warning("__next host %s != %s; stopping", parsed.netloc, base_host)
                    break
                resp = self.client.get(current_url, headers=self._headers_for(instance))

            if resp.status_code == 429:
                logger.warning("Exact rate limit (429) for %s", instance.country)
            if resp.status_code >= 400:
                body = resp.text[:500] if resp.text else "(empty)"
                request_url = str(resp.url) if hasattr(resp, 'url') else (current_url or url)
                logger.error("Exact API %d for %s %s: %s", resp.status_code, instance.country, request_url, body)
            resp.raise_for_status()
            data = resp.json() if resp.text and resp.text.strip() else {}
            d = data.get("d", data) if isinstance(data, dict) else {}

            if isinstance(d, list):
                results = d
            elif isinstance(d, dict):
                results = d.get("results") or data.get("value") or []
            else:
                results = data.get("value") or []
            if isinstance(results, list):
                all_results.extend(results)

            next_link = d.get("__next") if isinstance(d, dict) else None
            if not next_link:
                break
            current_url = next_link
            current_params = {}
            page_count += 1

        if page_count >= _MAX_PAGINATION_PAGES:
            logger.warning("Pagination stopped at max %d pages (%s)", _MAX_PAGINATION_PAGES, instance.country)
        total_pages = page_count + 1  # first request + each __next
        return all_results, total_pages

    # ------------------------------------------------------------------
    # Division → instance routing
    # ------------------------------------------------------------------

    def _instance_for_division(self, division_code: int) -> ExactInstance:
        """Look up which instance owns a division. Lazy-builds the map."""
        self._discover_instances()
        if not self._div_to_instance:
            self.fetch_all_divisions()
        inst = self._div_to_instance.get(division_code)
        if inst is not None:
            return inst
        if self._instances:
            logger.warning("Division %d not in instance map; using first instance", division_code)
            return self._instances[0]
        raise ValueError(f"No Exact instance available for division {division_code}")

    # ------------------------------------------------------------------
    # High-level fetch methods (unchanged external interface)
    # ------------------------------------------------------------------

    def get_current_division_for(self, instance: ExactInstance) -> Optional[int]:
        """Get current division for one instance via /api/v1/current/Me."""
        try:
            data = self._get_for(instance, "/api/v1/current/Me", params={"$select": "CurrentDivision"})
            d = data.get("d", data)
            if isinstance(d, dict):
                results = d.get("results")
                div = (results[0].get("CurrentDivision") if isinstance(results, list) and results else d.get("CurrentDivision"))
            elif isinstance(d, list) and d:
                div = d[0].get("CurrentDivision") if isinstance(d[0], dict) else None
            else:
                div = None
            if div is not None and div != 0:
                return int(div)
            return None
        except Exception as e:
            logger.warning("Failed to get current division for %s: %s", instance.description[:40], e)
            return None

    def fetch_all_divisions(self) -> list[dict[str, Any]]:
        """Fetch divisions from ALL Exact instances and combine."""
        self._discover_instances()
        all_divisions: list[dict[str, Any]] = []

        for instance in self._instances:
            try:
                div_code = self.get_current_division_for(instance)
                if div_code is None:
                    if self.default_division and self.default_division != 0 and not instance.country:
                        div_code = self.default_division
                    else:
                        logger.warning("No current division for %s [%s]; skipping", instance.country, instance.description[:40])
                        continue
                instance.current_division = div_code

                path = f"/api/v1/{div_code}/system/AllDivisions"
                divs, _ = self._get_all_pages_for(instance, path, params={"$top": "60"})

                for d in divs:
                    code = d.get("Code")
                    if code is not None:
                        self._div_to_instance[int(code)] = instance

                all_divisions.extend(divs)
                logger.info(
                    "Fetched %d divisions from %s [%s]",
                    len(divs), instance.country or "default", instance.description[:40],
                )
            except Exception as e:
                logger.warning("Failed to fetch divisions for %s: %s", instance.description[:40], e)

        logger.info("Total divisions across all instances: %d", len(all_divisions))
        return all_divisions

    def fetch_division_endpoint(
        self,
        division: int,
        path_suffix: str,
        top: int = 60,
        select_fields: Optional[str] = None,
        filter_expr: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        instance = self._instance_for_division(division)
        path = f"/api/v1/{division}/{path_suffix.lstrip('/')}"
        params: dict[str, Any] = {"$top": str(top)}
        if select_fields:
            params["$select"] = select_fields
        if filter_expr:
            params["$filter"] = filter_expr
        results, _ = self._get_all_pages_for(instance, path, params=params)
        return results

    # Step 2 — Financial reference
    def fetch_gl_accounts(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(
            division, "financial/GLAccounts", top=60,
            select_fields="ID,Division,Code,Description,BalanceSide,BalanceType,Type,TypeDescription,IsBlocked,Costcenter,Costunit,VATCode,SearchCode,Compress,Created,Modified",
        )

    def fetch_journals(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "financial/Journals", top=60)

    def fetch_financial_periods(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "financial/FinancialPeriods", top=60)

    def fetch_vat_codes(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "vat/VATCodes", top=60)

    def fetch_payment_conditions(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "cashflow/PaymentConditions", top=60)

    # Step 3 — CRM
    def fetch_accounts(self, division: int) -> list[dict[str, Any]]:
        instance = self._instance_for_division(division)
        try:
            path = f"/api/v1/{division}/sync/CRM/Accounts"
            results, _ = self._get_all_pages_for(instance, path, params={"$top": "1000"})
            return results
        except Exception:
            return self.fetch_division_endpoint(division, "crm/Accounts", top=60)

    def fetch_bank_accounts(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "crm/BankAccounts", top=60)

    def fetch_cost_centers(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "hrm/Costcenters", top=60)

    def fetch_cost_units(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "hrm/Costunits", top=60)

    # Step 4 — Bulk (all bulk endpoints require $select, see gotcha #27)
    _TXN_LINES_SELECT = (
        "ID,Division,EntryID,EntryNumber,FinancialYear,FinancialPeriod,Date,"
        "GLAccount,GLAccountCode,GLAccountDescription,Account,AccountCode,AccountName,"
        "AmountDC,AmountFC,AmountVATFC,Currency,ExchangeRate,"
        "JournalCode,JournalDescription,LineNumber,LineType,Type,Status,"
        "Description,InvoiceNumber,DueDate,PaymentReference,"
        "CostCenter,CostUnit,VATCode,VATPercentage,YourRef,Created,Modified"
    )

    def fetch_transaction_lines(self, division: int, financial_year: Optional[int] = None, financial_period: Optional[int] = None) -> tuple[list[dict[str, Any]], int]:
        instance = self._instance_for_division(division)
        path = f"/api/v1/{division}/bulk/Financial/TransactionLines"
        params: dict[str, Any] = {
            "$top": "1000",
            "$select": self._TXN_LINES_SELECT,
        }
        if financial_year is not None and financial_period is not None:
            params["$filter"] = f"FinancialYear eq {financial_year} and FinancialPeriod eq {financial_period}"
        elif financial_year is not None:
            params["$filter"] = f"FinancialYear eq {financial_year}"
        results, total_pages = self._get_all_pages_for(instance, path, params=params)
        logger.info(
            "TransactionLines division %s: %d pages, %d rows",
            division, total_pages, len(results),
        )
        return results, total_pages

    def fetch_payments(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(
            division, "bulk/Cashflow/Payments", top=1000,
            select_fields=(
                "ID,Division,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,"
                "DueDate,EntryDate,InvoiceDate,InvoiceNumber,Status,PaymentMethod,"
                "PaymentReference,PaymentCondition,BankAccountNumber,"
                "TransactionEntryID,TransactionAmountDC,TransactionAmountFC,"
                "YourRef,GLAccount,GLAccountCode,Created,Modified"
            ),
        )

    def fetch_receivables(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(
            division, "bulk/Cashflow/Receivables", top=1000,
            select_fields=(
                "ID,Division,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,"
                "DueDate,EntryDate,InvoiceDate,InvoiceNumber,Status,PaymentMethod,"
                "PaymentReference,PaymentCondition,BankAccountNumber,"
                "TransactionEntryID,TransactionAmountDC,TransactionAmountFC,"
                "YourRef,GLAccount,GLAccountCode,IsFullyPaid,LastPaymentDate,"
                "DirectDebitMandateReference,Created,Modified"
            ),
        )

    # Step 5 — Invoices (require $select, see gotcha #27)
    def fetch_purchase_invoices(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(
            division, "purchase/PurchaseInvoices", top=60,
            select_fields=(
                "ID,Division,Supplier,Journal,JournalCode,Type,EntryNumber,"
                "Amount,AmountDC,AmountFCExclVat,VATAmount,Currency,ExchangeRate,"
                "InvoiceDate,DueDate,FinancialYear,FinancialPeriod,"
                "Status,PaymentCondition,PaymentReference,YourRef,"
                "Description,Remarks,Source,Modified"
            ),
        )

    def fetch_sales_invoices(self, division: int) -> list[dict[str, Any]]:
        instance = self._instance_for_division(division)
        _select = (
            "InvoiceID,Division,OrderedBy,InvoiceTo,Customer,InvoiceNumber,"
            "OrderedByName,InvoiceToName,AmountDC,AmountFC,AmountFCExclVat,"
            "VATAmountFC,Currency,ExchangeRate,InvoiceDate,DueDate,"
            "Journal,JournalCode,FinancialYear,FinancialPeriod,"
            "Status,Type,PaymentCondition,PaymentReference,YourRef,"
            "Description,Remarks,Source,Created,Modified"
        )
        try:
            path = f"/api/v1/{division}/sync/SalesInvoice/SalesInvoices"
            results, _ = self._get_all_pages_for(instance, path, params={"$top": "1000", "$select": _select})
            return results
        except Exception:
            return self.fetch_division_endpoint(
                division, "salesinvoice/SalesInvoices", top=60,
                select_fields=_select,
            )

    # Step 6 — Reporting (ReportingBalance requires $select, see gotcha #27)
    def fetch_reporting_balance(self, division: int, reporting_year: Optional[int] = None) -> list[dict[str, Any]]:
        if reporting_year is None:
            from datetime import datetime
            reporting_year = datetime.now().year
        return self.fetch_division_endpoint(
            division, "financial/ReportingBalance", top=60,
            select_fields=(
                "ID,Division,ReportingYear,ReportingPeriod,GLAccount,GLAccountCode,"
                "GLAccountDescription,BalanceType,Amount,AmountCredit,AmountDebit,"
                "Count,CostCenterCode,CostCenterDescription,CostUnitCode,"
                "CostUnitDescription,Status,Type"
            ),
            filter_expr=f"ReportingYear eq {reporting_year}",
        )

    def fetch_aging_payables(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "read/financial/AgingPayablesList", top=60)

    def fetch_aging_receivables(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "read/financial/AgingReceivablesList", top=60)

    def fetch_payables_list(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "read/financial/PayablesList", top=1000)

    def fetch_receivables_list(self, division: int) -> list[dict[str, Any]]:
        return self.fetch_division_endpoint(division, "read/financial/ReceivablesList", top=1000)

    # ------------------------------------------------------------------
    # Health / test
    # ------------------------------------------------------------------

    def test_connection(self) -> bool:
        """Verify we can discover instances and reach at least one."""
        try:
            if not self.ctm_api_key:
                return False
            self._discover_instances()
            if not self._instances:
                return False
            for instance in self._instances:
                div = self.get_current_division_for(instance)
                if div is not None:
                    return True
            return False
        except Exception:
            logger.exception("Exact Online connection test failed")
            return False

    def close(self) -> None:
        self.client.close()


_client: Optional[ExactOnlineClient] = None


def get_exact_online_client() -> Optional[ExactOnlineClient]:
    """Singleton getter. Returns None if CTM API key is not configured."""
    global _client
    if _client is not None:
        return _client
    if not settings.exact_online_chief_token_api_key:
        logger.warning("EXACT_API_KEY not configured — Exact Online disabled")
        return None
    if not settings.exact_online_chief_token_id:
        logger.info("EXACT_CHIEF_TOKEN_ID not set — will auto-discover all instances from CTM")
    try:
        _client = ExactOnlineClient()
        return _client
    except Exception:
        logger.exception("Failed to initialise Exact Online client")
        return None
