"""
Dashboard stats job for workforce KPIs.

Fetches aggregated stats from L4b app DB endpoint (workforce.* tables). The app DB
is populated by L5d sync jobs that pull from Nostradamus via L4b. This job does not
call Nostradamus or query the DB directly; it calls GET /appdb/workforce/dashboard/stats.
"""

import logging
from typing import Any, Dict
from uuid import UUID

from worker.jobs.base import BaseJob

logger = logging.getLogger(__name__)


class DashboardStatsJob(BaseJob):
    """Compute workforce dashboard stats from L4b app DB (async job)."""

    def __init__(self, l4b_data_access_url: str):
        super().__init__(l4b_data_access_url)

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        """
        Fetch dashboard stats from L4b app DB (workforce.*). Data is populated by L5d sync jobs from Nostradamus.
        Payload: start_date, end_date (ISO), resolved_venue_ids, office_id.
        """
        start_date_str = payload_json.get("start_date")
        end_date_str = payload_json.get("end_date")
        if not start_date_str or not end_date_str:
            return {
                "success": False,
                "error_code": "INVALID_PAYLOAD",
                "error_message": "start_date and end_date are required",
            }
        resolved_venue_ids = payload_json.get("resolved_venue_ids")
        if isinstance(resolved_venue_ids, str):
            resolved_venue_ids = [resolved_venue_ids] if resolved_venue_ids else None
        office_id = payload_json.get("office_id")

        params: Dict[str, Any] = {
            "start_date": start_date_str,
            "end_date": end_date_str,
        }
        accountant_ids = list(resolved_venue_ids) if resolved_venue_ids else []
        if office_id and office_id not in accountant_ids:
            accountant_ids.append(office_id)
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids)

        try:
            self._emit_phase(job_run_id, "Fetch started")
            result = self.fetch_from_l4b("/appdb/workforce/dashboard/stats", params=params)
            self._emit_phase(job_run_id, "Fetch completed")
        except Exception as e:
            logger.error("Dashboard stats job %s: L4b app DB failed: %s", job_run_id, e)
            return {
                "success": False,
                "error_code": "L4B_APPDB_ERROR",
                "error_message": str(e),
            }
        # L4b returns the same shape as result_summary (DashboardStatsResponse)
        logger.info("Dashboard stats job %s: stats from L4b app DB", job_run_id)
        return {"success": True, "result_summary": result}
