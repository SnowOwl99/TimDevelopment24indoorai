"""LucaNet sync job handlers.

Pipeline (event-driven chain):
  1. lucanet.sync.dimensions  (CRON 06:00 UTC)
  2. lucanet.sync.facts       (triggered by 1)
  3. lucanet.build.aggregates (triggered by 2)
  4. lucanet.reconcile        (triggered by 3)
"""

from worker.jobs.registry import register_job_handler

from .dimensions import DimensionsSyncJob
from .facts import FactsSyncJob
from .aggregates import AggregatesBuilderJob
from .reconcile import ReconcileJob


def register_lucanet_jobs(l4b_data_access_url: str) -> None:
    """Register all LucaNet sync job handlers."""
    register_job_handler("lucanet.sync.dimensions", DimensionsSyncJob(l4b_data_access_url))
    register_job_handler("lucanet.sync.facts", FactsSyncJob(l4b_data_access_url))
    register_job_handler("lucanet.build.aggregates", AggregatesBuilderJob(l4b_data_access_url))
    register_job_handler("lucanet.reconcile", ReconcileJob(l4b_data_access_url))
