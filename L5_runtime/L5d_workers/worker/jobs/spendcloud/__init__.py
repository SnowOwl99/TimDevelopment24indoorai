"""
SpendCloud sync job handlers.

All SpendCloud sync jobs are registered here.
"""

import logging
from worker.jobs.registry import register_job_handler
from .administrations import AdministrationsSyncJob
from .invoice_statuses import InvoiceStatusesSyncJob
from .relations import RelationsSyncJob
from .invoices import InvoicesSyncJob
from .invoice_lines import InvoiceLinesSyncJob

logger = logging.getLogger(__name__)


def register_spendcloud_jobs(l4b_data_access_url: str) -> None:
    """
    Register all SpendCloud sync job handlers.

    Args:
        l4b_data_access_url: Base URL for L4b Data Access service
    """
    # Reference data (sync first — invoices depend on these)
    register_job_handler(
        "spendcloud.sync.administrations",
        AdministrationsSyncJob(l4b_data_access_url),
    )
    register_job_handler(
        "spendcloud.sync.invoice-statuses",
        InvoiceStatusesSyncJob(l4b_data_access_url),
    )
    register_job_handler(
        "spendcloud.sync.relations",
        RelationsSyncJob(l4b_data_access_url),
    )

    # Transactional data
    register_job_handler(
        "spendcloud.sync.invoices",
        InvoicesSyncJob(l4b_data_access_url),
    )
    register_job_handler(
        "spendcloud.sync.invoice-lines",
        InvoiceLinesSyncJob(l4b_data_access_url),
    )

    logger.info("All SpendCloud sync job handlers registered")
