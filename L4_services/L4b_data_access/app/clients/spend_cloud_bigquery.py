"""
SpendCloud BigQuery client.

All external SpendCloud/BigQuery traffic is routed through L4b per SAD routing policy.
Scope MUST be 'https://www.googleapis.com/auth/bigquery' (NOT bigquery.readonly —
readonly blocks job creation even with correct IAM roles).
"""

from __future__ import annotations

import json
import logging
from typing import Any, Optional

from app.core.config import settings

logger = logging.getLogger(__name__)

_client: Optional["SpendCloudBigQueryClient"] = None

_BQ_SCOPE = "https://www.googleapis.com/auth/bigquery"


def _normalize_service_account_json(raw: str) -> str:
    """
    Normalize JSON string that may contain literal newlines from env parsing.
    Dotenv often interprets \\n in .env values as real newlines, which makes
    the string invalid JSON (control characters not allowed inside JSON strings).
    Convert literal newlines/carriage returns back to escape sequences.
    """
    return raw.replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")


class SpendCloudBigQueryClient:
    """Client for querying SpendCloud data in Google BigQuery."""

    def __init__(self) -> None:
        from google.cloud import bigquery
        from google.oauth2 import service_account

        raw = settings.google_service_account_json
        normalized = _normalize_service_account_json(raw)
        creds_info = json.loads(normalized)
        credentials = service_account.Credentials.from_service_account_info(
            creds_info, scopes=[_BQ_SCOPE]
        )
        self.project = settings.google_bq_project_id
        self.dataset = settings.google_bq_dataset
        self.client = bigquery.Client(credentials=credentials, project=self.project)
        logger.info(
            "SpendCloud BigQuery client initialised (project=%s, dataset=%s)",
            self.project,
            self.dataset,
        )

    def _table(self, view_name: str) -> str:
        return f"`{self.project}.{self.dataset}.{view_name}`"

    def _query(self, sql: str) -> list[dict[str, Any]]:
        rows = self.client.query(sql).result()
        return [dict(r) for r in rows]

    # ------------------------------------------------------------------
    # Fetch methods (used by L5d sync workers via BQ proxy router)
    # ------------------------------------------------------------------

    def fetch_administrations(self) -> list[dict[str, Any]]:
        """Fetch all administrations (venues/entities). ~80 rows."""
        return self._query(f"""
            SELECT _id_, _number_, _export_number_, _name_, _active_, _deleted_
            FROM {self._table('raw_00_administration')}
        """)

    def fetch_invoice_statuses(self) -> list[dict[str, Any]]:
        """Fetch all invoice status definitions. ~15 rows."""
        return self._query(f"""
            SELECT _id_, _description_, _active_
            FROM {self._table('raw_01_invoice_status')}
        """)

    def fetch_relations(self) -> list[dict[str, Any]]:
        """Fetch all creditor/vendor relations. ~7K rows."""
        return self._query(f"""
            SELECT _id_, _number_, _name_, _searchcode_,
                   _vat_number_, _coc_number_, _address_, _postal_code_,
                   _city_, _emailaddress_, _phonenumber_,
                   _active_, _deleted_
            FROM {self._table('raw_00_relation')}
        """)

    def fetch_invoices(self, limit: int = 0) -> list[dict[str, Any]]:
        """Fetch all invoice headers. ~53K rows."""
        limit_clause = f"LIMIT {limit}" if limit > 0 else ""
        return self._query(f"""
            SELECT _id_, _administration_id_, _relation_id_,
                   _invoice_date_, _journal_number_,
                   _payment_reference_, _our_payment_reference_, _order_number_,
                   _invoice_status_id_,
                   _total_amount_, _total_amount_ex_vat_, _vat_amount_,
                   _period_, _remark_, _invoice_type_,
                   _export_id_, _locked_export_id_
            FROM {self._table('raw_01_invoice')}
            {limit_clause}
        """)

    def fetch_invoice_lines(self, limit: int = 0) -> list[dict[str, Any]]:
        """Fetch all invoice line items. ~150K rows."""
        limit_clause = f"LIMIT {limit}" if limit > 0 else ""
        return self._query(f"""
            SELECT _id_, _invoice_id_, _administration_id_,
                   _total_amount_, _total_amount_ex_vat_, _vat_amount_,
                   _period_, _description_, _remark_,
                   _ledger_id_, _costcenter_id_, _costunit_id_,
                   _costtype_id_, _project_id_, _quantity_
            FROM {self._table('raw_01_invoice_line')}
            {limit_clause}
        """)

    def test_connection(self) -> bool:
        """Verify the BigQuery connection works."""
        try:
            rows = self._query("SELECT 1 as ok")
            return len(rows) == 1
        except Exception:
            logger.exception("SpendCloud BigQuery connection test failed")
            return False

    def close(self) -> None:
        self.client.close()


def get_spend_cloud_bq_client() -> Optional[SpendCloudBigQueryClient]:
    """Singleton getter. Returns None if credentials are not configured."""
    global _client
    if _client is not None:
        return _client
    if not settings.google_service_account_json:
        logger.warning("GOOGLE_SERVICE_ACCOUNT_JSON not configured — SpendCloud disabled")
        return None
    try:
        _client = SpendCloudBigQueryClient()
        return _client
    except Exception:
        logger.exception("Failed to initialise SpendCloud BigQuery client")
        return None
