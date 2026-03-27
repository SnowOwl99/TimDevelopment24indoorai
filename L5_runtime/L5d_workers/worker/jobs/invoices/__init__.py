"""
Invoice Router job handlers.
"""

import logging
from typing import Optional

from worker.jobs.registry import register_job_handler
from .zoho_sync import InvoiceRouterZohoSyncJob
from .reconcile_exact import ReconcileExactJob

logger = logging.getLogger(__name__)


def register_invoice_jobs(
    l4b_data_access_url: str,
    l4a_app_services_url: Optional[str] = None,
) -> None:
    """Register invoice router job handlers."""
    register_job_handler(
        "invoices.router.zoho-sync",
        InvoiceRouterZohoSyncJob(l4b_data_access_url=l4b_data_access_url),
    )
    register_job_handler(
        "invoices.router.reconcile-exact",
        ReconcileExactJob(l4a_app_services_url=l4a_app_services_url),
    )
    logger.info("Invoice router job handlers registered")
