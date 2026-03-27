"""
Facilities job handlers.
"""

import logging
from typing import Optional

from worker.jobs.registry import register_job_handler
from .bureau_de_wit import BureauDeWitSyncJob

logger = logging.getLogger(__name__)


def register_facilities_jobs(
    l4b_data_access_url: str,
    bureau_de_wit_base_url: str,
    bureau_de_wit_access_key: Optional[str],
    bureau_de_wit_maxnumberofaudits: int,
    bureau_de_wit_maxnumberoflabreports: int,
) -> None:
    """Register facilities job handlers."""
    register_job_handler(
        "facilities.sync.bureau-de-wit",
        BureauDeWitSyncJob(
            l4b_data_access_url=l4b_data_access_url,
            bureau_de_wit_base_url=bureau_de_wit_base_url,
            bureau_de_wit_access_key=bureau_de_wit_access_key,
            default_maxnumberofaudits=bureau_de_wit_maxnumberofaudits,
            default_maxnumberoflabreports=bureau_de_wit_maxnumberoflabreports,
        ),
    )
    logger.info("Facilities job handlers registered")

