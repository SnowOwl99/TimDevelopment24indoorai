"""
Base job class for all job handlers.
"""

import logging
from typing import Dict, Any, Optional
from uuid import UUID
import httpx

from .registry import JobHandler
from worker.core.s2s_auth import get_s2s_auth

logger = logging.getLogger(__name__)


class UpstreamUnavailableError(Exception):
    """Raised when L4b returns 503 (e.g. Nostradamus endpoint not available for this tenant). Non-retriable."""
    pass


class BaseJob(JobHandler):
    """Base class for all job handlers."""
    
    def __init__(self, l4b_data_access_url: str):
        """
        Initialize base job.
        
        Args:
            l4b_data_access_url: Base URL for L4b Data Access service
        """
        self.l4b_data_access_url = l4b_data_access_url.rstrip("/")
        self.http_client = httpx.Client(timeout=300.0)  # 5 minute timeout
    
    def execute(
        self,
        job_run_id: str | UUID,
        job_definition_id: str | UUID,
        payload_json: Optional[Dict[str, Any]] = None,
        priority: int = 0,
    ) -> Dict[str, Any]:
        """
        Execute the job. Subclasses should override _execute_impl.
        
        Args:
            job_run_id: Job run UUID
            job_definition_id: Job definition UUID
            payload_json: Optional payload dictionary
            priority: Job priority
            
        Returns:
            Execution result dictionary
        """
        try:
            # Convert to UUID if not already a UUID object
            if not isinstance(job_run_id, UUID):
                job_run_id = UUID(job_run_id)
            if not isinstance(job_definition_id, UUID):
                job_definition_id = UUID(job_definition_id)
            
            return self._execute_impl(
                job_run_id=job_run_id,
                job_definition_id=job_definition_id,
                payload_json=payload_json or {},
                priority=priority,
            )
        except UpstreamUnavailableError as e:
            return {
                "success": False,
                "error_code": "UPSTREAM_UNAVAILABLE",
                "error_message": str(e),
            }
        except Exception as e:
            logger.error(f"Error executing job: {e}", exc_info=True)
            return {
                "success": False,
                "error_code": "EXECUTION_ERROR",
                "error_message": str(e),
            }
    
    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        """
        Job-specific execution logic. Subclasses must implement.

        Args:
            job_run_id: Job run UUID
            job_definition_id: Job definition UUID
            payload_json: Payload dictionary
            priority: Job priority

        Returns:
            Execution result dictionary
        """
        raise NotImplementedError("Subclasses must implement _execute_impl")

    def _emit_phase(self, job_run_id: UUID, message: str, event_type: str = "progress") -> None:
        """Emit a phase event for the job run (visible in run detail timeline). Fails softly."""
        try:
            from worker.store.job_run_events import append_job_run_event
            append_job_run_event(job_run_id, "info", event_type, message)
        except Exception as e:
            logger.debug("Failed to emit phase event for %s: %s", job_run_id, e)
    
    def fetch_from_l4b(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Fetch data from L4b Data Access service with S2S authentication.
        
        Args:
            endpoint: L4b endpoint (e.g., "/nostradamus/offices")
            params: Optional query parameters
            
        Returns:
            Response data dictionary
            
        Raises:
            httpx.HTTPError: If request fails
            ValueError: If S2S authentication not configured
        """
        url = f"{self.l4b_data_access_url}{endpoint}"
        
        # Get S2S authentication headers
        s2s_auth = get_s2s_auth()
        if not s2s_auth:
            raise ValueError("INTERNAL_S2S_SECRET not configured - cannot authenticate to L4b")
        
        headers = s2s_auth.get_auth_headers()
        
        try:
            response = self.http_client.get(url, params=params, headers=headers)
            if response.status_code == 503:
                try:
                    body = response.json()
                    detail = body.get("detail", body) if isinstance(body, dict) else {}
                    msg = (
                        detail.get("message", "Upstream service unavailable")
                        if isinstance(detail, dict)
                        else str(detail) if detail else "Upstream service unavailable"
                    )
                except Exception:
                    msg = "Upstream service unavailable (L4b returned 503)"
                raise UpstreamUnavailableError(msg)
            response.raise_for_status()
            return response.json()
        except UpstreamUnavailableError:
            raise
        except httpx.HTTPError as e:
            logger.error(f"Failed to fetch from L4b {endpoint}: {e}")
            raise
    
    def post_to_l4b(
        self,
        endpoint: str,
        json_body: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """POST data to L4b Data Access service with S2S authentication."""
        url = f"{self.l4b_data_access_url}{endpoint}"

        s2s_auth = get_s2s_auth()
        if not s2s_auth:
            raise ValueError("INTERNAL_S2S_SECRET not configured - cannot authenticate to L4b")

        headers = s2s_auth.get_auth_headers()

        try:
            response = self.http_client.post(url, json=json_body, headers=headers)
            if response.status_code == 503:
                try:
                    body = response.json()
                    detail = body.get("detail", body) if isinstance(body, dict) else {}
                    msg = (
                        detail.get("message", "Upstream service unavailable")
                        if isinstance(detail, dict)
                        else str(detail) if detail else "Upstream service unavailable"
                    )
                except Exception:
                    msg = "Upstream service unavailable (L4b returned 503)"
                raise UpstreamUnavailableError(msg)
            response.raise_for_status()
            return response.json()
        except UpstreamUnavailableError:
            raise
        except httpx.HTTPError as e:
            logger.error(f"Failed to POST to L4b {endpoint}: {e}")
            raise

    def __del__(self):
        """Cleanup HTTP client."""
        if hasattr(self, "http_client"):
            try:
                self.http_client.close()
            except Exception:
                pass

