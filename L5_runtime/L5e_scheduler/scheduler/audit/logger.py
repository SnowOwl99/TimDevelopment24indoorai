"""
Audit event logging to Audit Sink database.
"""

from datetime import datetime
from uuid import UUID
from typing import Optional
import logging
from sqlalchemy import create_engine, Column, String, DateTime, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

logger = logging.getLogger(__name__)

Base = declarative_base()


class AuditEvent(Base):
    """Audit event model (simplified - adjust to match your audit schema)."""
    __tablename__ = "AuditEvents"
    __table_args__ = {"schema": "audit"}
    
    event_id = Column("EventId", String, primary_key=True)
    event_type = Column("EventType", String, nullable=False)
    event_at = Column("EventAt", DateTime, nullable=False)
    schedule_id = Column("ScheduleId", String, nullable=True)
    job_run_id = Column("JobRunId", String, nullable=True)
    job_definition_id = Column("JobDefinitionId", String, nullable=True)
    job_type = Column("JobType", String, nullable=True)
    triggered_by = Column("TriggeredBy", String, nullable=True)
    scheduled_for_utc = Column("ScheduledForUtc", DateTime, nullable=True)
    details_json = Column("DetailsJson", Text, nullable=True)


# Global audit engine and session factory
_audit_engine = None
_AuditSessionLocal = None


def init_audit_logger(audit_database_url: str) -> None:
    """Initialize audit database connection."""
    global _audit_engine, _AuditSessionLocal
    
    if _audit_engine is None:
        _audit_engine = create_engine(
            audit_database_url,
            pool_pre_ping=True,
            pool_recycle=3600,
            echo=False,
        )
        _AuditSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_audit_engine)
        logger.info("Audit database connection initialized")


def log_job_triggered(
    schedule_id: UUID,
    job_run_id: UUID,
    job_definition_id: UUID,
    job_type: str,
    scheduled_for_utc: datetime,
) -> bool:
    """
    Log a "job triggered" audit event.
    
    Args:
        schedule_id: Schedule UUID
        job_run_id: Job run UUID
        job_definition_id: Job definition UUID
        job_type: Job type string
        scheduled_for_utc: When the job was scheduled to run
        
    Returns:
        True if successful, False otherwise
    """
    if _AuditSessionLocal is None:
        logger.warning("Audit logger not initialized, skipping audit event")
        return False
    
    try:
        from uuid import uuid4
        import json
        
        session = _AuditSessionLocal()
        
        event = AuditEvent(
            event_id=str(uuid4()),
            event_type="job_triggered",
            event_at=datetime.utcnow(),
            schedule_id=str(schedule_id),
            job_run_id=str(job_run_id),
            job_definition_id=str(job_definition_id),
            job_type=job_type,
            triggered_by="schedule",
            scheduled_for_utc=scheduled_for_utc,
            details_json=json.dumps({
                "triggered_by": "schedule",
                "schedule_id": str(schedule_id),
            }),
        )
        
        session.add(event)
        session.commit()
        session.close()
        
        logger.debug(f"Audit event logged for job run {job_run_id}")
        return True
        
    except Exception as e:
        # Don't fail scheduler if audit write fails
        logger.warning(f"Failed to log audit event for job run {job_run_id}: {e}")
        return False

