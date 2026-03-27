"""
Email schedule evaluation job.

Calls L4a POST /mailing/evaluate-scheduled to evaluate due scheduled mailing rules
and enqueue individual emails to the email-send queue.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

import httpx

from worker.core.s2s_auth import get_s2s_auth
from worker.jobs.registry import JobHandler

logger = logging.getLogger(__name__)


class EmailScheduleEvalJob(JobHandler):
    """Evaluates due scheduled mailing rules via L4a."""

    def __init__(self, l4a_app_services_url: str) -> None:
        self.l4a_base = (l4a_app_services_url or "").rstrip("/")
        self._client = httpx.Client(timeout=120.0)

    def execute(
        self,
        job_run_id: str,
        job_definition_id: str,
        payload_json: Optional[Dict[str, Any]] = None,
        priority: int = 0,
    ) -> Dict[str, Any]:
        try:
            if not self.l4a_base:
                logger.info("Email schedule eval skipped: L4A_APP_SERVICES_URL not configured")
                return {
                    "success": True,
                    "result_summary": {
                        "processed": 0,
                        "skipped": True,
                        "message": "L4a URL not configured",
                    },
                }
            s2s = get_s2s_auth()
            if not s2s:
                logger.warning("Email schedule eval skipped: INTERNAL_S2S_SECRET not configured")
                return {
                    "success": True,
                    "result_summary": {
                        "processed": 0,
                        "skipped": True,
                        "message": "S2S secret not configured",
                    },
                }
            url = f"{self.l4a_base}/mailing/evaluate-scheduled"
            headers = s2s.get_auth_headers()
            response = self._client.post(url, headers=headers)
            response.raise_for_status()
            data = response.json()
            processed = data.get("processed", 0)
            logger.info("Email schedule eval completed: processed=%d", processed)
            return {
                "success": True,
                "result_summary": {
                    "processed": processed,
                    "status": data.get("status", "ok"),
                },
            }
        except httpx.HTTPStatusError as e:
            logger.exception("Email schedule eval L4a error: %s", e)
            return {
                "success": False,
                "error_code": "UPSTREAM_ERROR",
                "error_message": f"L4a returned {e.response.status_code}: {e.response.text[:500]}",
            }
        except Exception as e:
            logger.exception("Email schedule eval failed: %s", e)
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
