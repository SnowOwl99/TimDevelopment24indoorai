"""HR job handlers (Loket signature polling, sync jobs)."""

import logging

from worker.jobs.registry import register_job_handler
from worker.jobs.hr.signature_poll import LoketSignaturePollJob
from worker.jobs.hr.employees_sync import LoketEmployeesSyncJob
from worker.jobs.hr.loket_employers_sync import LoketEmployersRefSyncJob
from worker.jobs.hr.loket_administrations_sync import LoketAdministrationsSyncJob

logger = logging.getLogger(__name__)


def register_hr_jobs(l4b_data_access_url: str) -> None:
    """Register HR job handlers."""
    register_job_handler(
        "loket.poll.signatures",
        LoketSignaturePollJob(l4b_data_access_url=l4b_data_access_url),
    )
    register_job_handler(
        "loket.sync.employees",
        LoketEmployeesSyncJob(l4b_data_access_url=l4b_data_access_url),
    )
    register_job_handler(
        "loket.sync.employers-ref",
        LoketEmployersRefSyncJob(l4b_data_access_url=l4b_data_access_url),
    )
    register_job_handler(
        "loket.sync.payroll-administrations",
        LoketAdministrationsSyncJob(l4b_data_access_url=l4b_data_access_url),
    )
    logger.info("HR job handlers registered")
