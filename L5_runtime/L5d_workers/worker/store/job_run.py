"""
Job run status and result management.
"""

import json
import logging
from typing import Optional, Dict, Any
from uuid import UUID
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from .database import get_db_session, JobRun, JobDefinition

logger = logging.getLogger(__name__)


def update_job_run_status(
    job_run_id: UUID,
    status: str,
    result_summary_json: Optional[Dict[str, Any]] = None,
    error_code: Optional[str] = None,
    error_message: Optional[str] = None,
    worker_instance_id: Optional[str] = None,
) -> None:
    """
    Update job run status and related fields.
    
    Args:
        job_run_id: Job run UUID
        status: New status (running, succeeded, failed, cancelled)
        result_summary_json: Result summary dictionary (for succeeded)
        error_code: Error code (for failed)
        error_message: Error message (for failed)
        worker_instance_id: Worker instance ID
    """
    db = get_db_session()
    try:
        job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
        if not job_run:
            logger.error(f"Job run {job_run_id} not found")
            return
        
        # Never overwrite a final success with failure (e.g. duplicate message processing)
        if status in ("failed", "cancelled") and job_run.status == "succeeded":
            logger.warning(
                "Job run %s already succeeded; not overwriting with status=%s",
                job_run_id,
                status,
            )
            return
        
        job_run.status = status
        job_run.updated_at = datetime.now(timezone.utc)
        
        if status == "running":
            if not job_run.started_at_utc:
                job_run.started_at_utc = datetime.now(timezone.utc)
        elif status in ("succeeded", "failed", "cancelled"):
            if not job_run.finished_at_utc:
                job_run.finished_at_utc = datetime.now(timezone.utc)
        
        if result_summary_json:
            job_run.result_summary_json = json.dumps(result_summary_json)
        
        if error_code:
            job_run.error_code = error_code
        
        if error_message:
            job_run.error_message = error_message
        
        if worker_instance_id:
            job_run.worker_instance_id = worker_instance_id
        
        db.commit()
        logger.debug(f"Updated job run {job_run_id} status to {status}")
        
    except Exception as e:
        db.rollback()
        logger.error(f"Failed to update job run {job_run_id} status: {e}")
        raise
    finally:
        db.close()


def mark_job_run_failed(
    job_run_id: UUID,
    error_code: str,
    error_message: str,
) -> None:
    """
    Mark a job run as failed.
    
    Args:
        job_run_id: Job run UUID
        error_code: Error code
        error_message: Error message
    """
    update_job_run_status(
        job_run_id=job_run_id,
        status="failed",
        error_code=error_code,
        error_message=error_message,
    )


def get_job_run(job_run_id: UUID) -> Optional[JobRun]:
    """
    Get a job run by ID.
    
    Args:
        job_run_id: Job run UUID
        
    Returns:
        JobRun instance or None if not found
    """
    db = get_db_session()
    try:
        return db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
    finally:
        db.close()


def get_job_definition(job_definition_id: UUID) -> Optional[JobDefinition]:
    """
    Get a job definition by ID.
    
    Args:
        job_definition_id: Job definition UUID
        
    Returns:
        JobDefinition instance or None if not found
    """
    db = get_db_session()
    try:
        return db.query(JobDefinition).filter(JobDefinition.job_definition_id == job_definition_id).first()
    finally:
        db.close()


def check_job_cancelled(job_run_id: UUID) -> bool:
    """
    Check if a job run has been cancelled.
    
    Args:
        job_run_id: Job run UUID
        
    Returns:
        True if job is cancelled, False otherwise
    """
    db = get_db_session()
    try:
        job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
        if not job_run:
            return False
        return job_run.status == "cancelled"
    except Exception as e:
        logger.warning(f"Error checking cancellation status for job run {job_run_id}: {e}")
        return False
    finally:
        db.close()


class JobCancelledError(Exception):
    """Exception raised when a job is cancelled during execution."""
    pass

