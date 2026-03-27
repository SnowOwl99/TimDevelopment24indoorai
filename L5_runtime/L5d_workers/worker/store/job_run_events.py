"""
Append phase/progress events to jobs.JobRunEvents for a job run.

Workers call this at the start and end of each step (fetch, transform, DB upsert)
so the UI can show exactly where a running job is.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Optional, Dict, Any
from uuid import UUID

from .database import get_db_session, JobRunEvent

logger = logging.getLogger(__name__)


def append_job_run_event(
    job_run_id: UUID,
    level: str,
    event_type: str,
    message: str,
    data_json: Optional[Dict[str, Any]] = None,
) -> None:
    """
    Append an event to jobs.JobRunEvents for the given job run.

    Args:
        job_run_id: Job run UUID
        level: 'info', 'warning', 'error', 'debug'
        event_type: 'progress', 'checkpoint', 'log', 'metric', 'status_change'
        message: Human-readable message (e.g. "Fetch started", "Fetch completed")
        data_json: Optional structured data (stored as JSON string)
    """
    db = get_db_session()
    try:
        event = JobRunEvent(
            job_run_id=job_run_id,
            event_at_utc=datetime.now(timezone.utc),
            level=level,
            event_type=event_type,
            message=message,
            data_json=json.dumps(data_json) if data_json is not None else None,
        )
        db.add(event)
        db.commit()
        logger.debug("Job run event: %s - %s", event_type, message)
    except Exception as e:
        db.rollback()
        logger.warning("Failed to append job run event for %s: %s", job_run_id, e)
        # Do not raise - event write failure must not fail the job
    finally:
        db.close()
