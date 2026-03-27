"""
Base class for SpendCloud sync jobs.

Extends WorkforceSyncJobBase with SpendCloud-specific defaults.
Follows the same staging + MERGE pattern (ADR-0008) used for Nostradamus.
"""

import logging
from typing import Dict, Any, List

from worker.jobs.workforce.base import WorkforceSyncJobBase

logger = logging.getLogger(__name__)


class SpendCloudSyncJobBase(WorkforceSyncJobBase):
    """Base class for all SpendCloud sync jobs."""

    def __init__(
        self,
        l4b_data_access_url: str,
        table_name: str,
        l4b_endpoint: str,
        upsert_batch_size: int = 5000,
        bulk_upsert_chunk_size: int = 0,
    ):
        super().__init__(
            l4b_data_access_url=l4b_data_access_url,
            table_name=table_name,
            l4b_endpoint=l4b_endpoint,
            upsert_batch_size=upsert_batch_size,
            bulk_upsert_chunk_size=bulk_upsert_chunk_size,
        )
        self.source_system = "spendcloud"

    def fetch_workforce_data(self, payload_json: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Fetch data from L4b SpendCloud BQ proxy endpoints."""
        response = self.fetch_from_l4b(self.l4b_endpoint)
        if isinstance(response, dict) and "data" in response:
            return response["data"]
        if isinstance(response, list):
            return response
        logger.warning("Unexpected response format from L4b %s: %s", self.l4b_endpoint, type(response))
        return []
