"""
Invoice Router: Reconcile reminders with Exact Online (automatic job).

Calls L4a POST /invoices/reminders/reconcile-exact to set ExactStatus (received | paid)
from exact.TransactionLines. Runs on a schedule; L4a URL and S2S secret must be set.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional
from uuid import UUID

import httpx

from worker.core.s2s_auth import get_s2s_auth
from worker.jobs.registry import JobHandler

logger = logging.getLogger(__name__)


class ReconcileExactJob(JobHandler):
    """Calls L4a reconcile-exact endpoint to update reminder ExactStatus from TransactionLines."""

    def __init__(
        self,
        l4a_app_services_url: Optional[str] = None,
    ):
        self.l4a_base = (l4a_app_services_url or "").rstrip("/")
        self._client = httpx.Client(timeout=120.0)

    def execute(
        self,
        job_run_id: str,
        job_definition_id: str,
        payload_json: Optional[Dict[str, Any]] = None,
        priority: int = 0,
    ) -> Dict[str, Any]:
        payload = payload_json or {}
        try:
            if not self.l4a_base:
                logger.info("Reconcile Exact skipped: L4A_APP_SERVICES_URL not configured")
                return {
                    "success": True,
                    "result_summary": {
                        "updated": 0,
                        "skipped": True,
                        "message": "L4a URL not configured",
                    },
                }
            s2s = get_s2s_auth()
            if not s2s:
                logger.warning("Reconcile Exact skipped: INTERNAL_S2S_SECRET not configured")
                return {
                    "success": True,
                    "result_summary": {
                        "updated": 0,
                        "skipped": True,
                        "message": "S2S secret not configured",
                    },
                }
            url = f"{self.l4a_base}/invoices/reminders/reconcile-exact"
            params: Dict[str, Any] = {"exported_only": "true"}
            if payload.get("reminder_ids"):
                params["reminder_ids"] = payload["reminder_ids"]
            headers = s2s.get_auth_headers()
            response = self._client.post(url, params=params, headers=headers)
            response.raise_for_status()
            data = response.json()
            return {
                "success": True,
                "result_summary": {
                    "updated": data.get("updated", 0),
                    "matched": data.get("matched", 0),
                    "unmatched": data.get("unmatched", 0),
                    "truncated": data.get("truncated", False),
                },
            }
        except httpx.HTTPStatusError as e:
            logger.exception("Reconcile Exact L4a error: %s", e)
            return {
                "success": False,
                "error_code": "UPSTREAM_ERROR",
                "error_message": f"L4a returned {e.response.status_code}: {e.response.text[:500]}",
            }
        except Exception as e:
            logger.exception("Reconcile Exact failed: %s", e)
            return {
                "success": False,
                "error_code": "EXECUTION_ERROR",
                "error_message": str(e),
            }

    def __del__(self) -> None:
        try:
            self._client.close()
        except Exception:
            pass
