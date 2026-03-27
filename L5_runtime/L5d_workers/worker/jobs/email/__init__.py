"""Email job handlers."""

from worker.jobs.registry import register_job_handler

from .schedule_eval import EmailScheduleEvalJob


def register_email_jobs(l4a_app_services_url: str) -> None:
    """Register email-related job handlers."""
    register_job_handler(
        "email.evaluate-scheduled-rules",
        EmailScheduleEvalJob(l4a_app_services_url),
    )
