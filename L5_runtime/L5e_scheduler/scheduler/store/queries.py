"""
Database queries for schedules and job runs.
"""

from sqlalchemy.orm import Session
from sqlalchemy import and_
from datetime import datetime
from typing import List, Optional
from uuid import UUID, uuid4
import logging

from .database import JobSchedule, JobDefinition, JobRun

logger = logging.getLogger(__name__)


def get_due_schedules(db: Session, max_batch_size: int = 100) -> List[JobSchedule]:
    """
    Get schedules that are due to run (NextRunAtUtc <= NOW()).
    
    Args:
        db: Database session
        max_batch_size: Maximum number of schedules to return
        
    Returns:
        List of due schedules
    """
    now = datetime.utcnow()
    
    schedules = (
        db.query(JobSchedule)
        .filter(
            and_(
                JobSchedule.is_enabled == True,
                JobSchedule.next_run_at_utc.isnot(None),
                JobSchedule.next_run_at_utc <= now,
            )
        )
        .order_by(JobSchedule.next_run_at_utc.asc())
        .limit(max_batch_size)
        .all()
    )
    
    logger.info(f"Found {len(schedules)} due schedule(s)")
    return schedules


def get_job_definition(db: Session, job_definition_id: UUID) -> Optional[JobDefinition]:
    """
    Get job definition by ID.
    
    Args:
        db: Database session
        job_definition_id: Job definition UUID
        
    Returns:
        JobDefinition or None if not found
    """
    job_def = (
        db.query(JobDefinition)
        .filter(JobDefinition.job_definition_id == job_definition_id)
        .first()
    )
    
    if job_def is None:
        logger.warning(f"Job definition {job_definition_id} not found")
    
    return job_def


def create_job_run(
    db: Session,
    job_definition_id: UUID,
    job_schedule_id: UUID,
    scheduled_for_utc: datetime,
    payload_json: Optional[str] = None,
    priority: int = 0,
) -> JobRun:
    """
    Create a new JobRun record with status 'queued'.
    
    Args:
        db: Database session
        job_definition_id: Job definition UUID
        job_schedule_id: Schedule UUID
        scheduled_for_utc: When the job was scheduled to run
        payload_json: Optional payload JSON string
        priority: Job priority
        
    Returns:
        Created JobRun
    """
    job_run = JobRun(
        job_run_id=uuid4(),
        job_definition_id=job_definition_id,
        job_schedule_id=job_schedule_id,
        triggered_by="schedule",
        scheduled_for_utc=scheduled_for_utc,
        enqueued_at_utc=datetime.utcnow(),
        status="queued",
        attempt=1,
        priority=priority,
        payload_json=payload_json,
    )
    
    db.add(job_run)
    db.commit()
    db.refresh(job_run)
    
    logger.info(f"Created JobRun {job_run.job_run_id} for schedule {job_schedule_id}")
    return job_run


def update_schedule_timestamps(
    db: Session,
    schedule_id: UUID,
    last_run_utc: datetime,
    next_run_utc: datetime,
) -> None:
    """
    Update schedule's LastRunAtUtc and NextRunAtUtc timestamps.
    
    Args:
        db: Database session
        schedule_id: Schedule UUID
        last_run_utc: Last run timestamp
        next_run_utc: Next run timestamp
    """
    schedule = (
        db.query(JobSchedule)
        .filter(JobSchedule.job_schedule_id == schedule_id)
        .first()
    )
    
    if schedule is None:
        logger.warning(f"Schedule {schedule_id} not found for timestamp update")
        return
    
    schedule.last_run_at_utc = last_run_utc
    schedule.next_run_at_utc = next_run_utc
    schedule.updated_at = datetime.utcnow()
    
    db.commit()
    logger.info(f"Updated schedule {schedule_id}: last_run={last_run_utc}, next_run={next_run_utc}")

