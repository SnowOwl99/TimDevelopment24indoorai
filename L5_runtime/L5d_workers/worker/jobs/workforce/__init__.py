"""
Workforce sync job handlers.

All workforce sync jobs are registered here.
"""

import logging
from worker.jobs.registry import register_job_handler
from .base import WorkforceSyncJobBase
from .offices import OfficesSyncJob
from .departments import DepartmentsSyncJob
from .teams import TeamsSyncJob
from .functions import FunctionsSyncJob
from .employees import EmployeesSyncJob
from .contracts import ContractsSyncJob
from .hours import HoursSyncJob
from .planning import PlanningSyncJob
from .sickness import SicknessSyncJob
from .leave import LeaveSyncJob
from .summaries import SummariesSyncJob
from .guest_types import GuestTypesSyncJob
from .turnover import TurnoverSyncJob
from .prognosis import PrognosisSyncJob
from .cumulative_balances import CumulativeBalancesSyncJob
from .dashboard_stats import DashboardStatsJob

logger = logging.getLogger(__name__)


def register_workforce_jobs(l4b_data_access_url: str) -> None:
    """
    Register all workforce sync job handlers.
    
    Args:
        l4b_data_access_url: Base URL for L4b Data Access service
    """
    # Organizational structure jobs (dependencies first)
    register_job_handler("workforce.sync.offices", OfficesSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.departments", DepartmentsSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.teams", TeamsSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.functions", FunctionsSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.guest-types", GuestTypesSyncJob(l4b_data_access_url))
    
    # Employee master data
    register_job_handler("workforce.sync.employees", EmployeesSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.contracts", ContractsSyncJob(l4b_data_access_url))

    # Time-based transactional data
    register_job_handler("workforce.sync.hours", HoursSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.planning", PlanningSyncJob(l4b_data_access_url))
    
    # Absence data
    register_job_handler("workforce.sync.sickness", SicknessSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.leave", LeaveSyncJob(l4b_data_access_url))
    
    # Revenue data
    register_job_handler("workforce.sync.summaries", SummariesSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.turnover", TurnoverSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.prognosis", PrognosisSyncJob(l4b_data_access_url))
    register_job_handler("workforce.sync.cumulative-balances", CumulativeBalancesSyncJob(l4b_data_access_url))
    
    # Dashboard compute (async; result stored in JobRun.result_summary_json)
    register_job_handler("workforce.dashboard.stats", DashboardStatsJob(l4b_data_access_url))
    
    logger.info("All workforce sync job handlers registered")

