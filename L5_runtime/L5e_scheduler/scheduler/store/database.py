"""
Database connection and SQLAlchemy models for L5e Scheduler.
Read-only access to schedules, read/write for JobRuns and schedule timestamps.
"""

from sqlalchemy import create_engine, Column, String, DateTime, Boolean, Integer, Text, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from datetime import datetime
from typing import Optional
import logging

logger = logging.getLogger(__name__)

Base = declarative_base()


class JobDefinition(Base):
    """SQLAlchemy model for jobs.JobDefinitions table."""
    __tablename__ = "JobDefinitions"
    __table_args__ = {"schema": "jobs"}
    
    job_definition_id = Column("JobDefinitionId", UNIQUEIDENTIFIER, primary_key=True)
    name = Column("Name", String(200), nullable=False)
    job_type = Column("JobType", String(100), nullable=False, unique=True)
    is_enabled = Column("IsEnabled", Boolean, nullable=False, default=True)
    default_priority = Column("DefaultPriority", Integer, nullable=False, default=0)
    timeout_seconds = Column("TimeoutSeconds", Integer, nullable=False, default=3600)
    max_attempts = Column("MaxAttempts", Integer, nullable=False, default=3)
    default_queue_name = Column("DefaultQueueName", String(100), nullable=False, default="jobs-default")
    schema_version = Column("SchemaVersion", Integer, nullable=False, default=1)
    description = Column("Description", String(500), nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, nullable=True)
    created_at = Column("CreatedAt", DateTime, nullable=False)
    updated_at = Column("UpdatedAt", DateTime, nullable=False)


class JobSchedule(Base):
    """SQLAlchemy model for jobs.JobSchedules table."""
    __tablename__ = "JobSchedules"
    __table_args__ = {"schema": "jobs"}
    
    job_schedule_id = Column("JobScheduleId", UNIQUEIDENTIFIER, primary_key=True)
    job_definition_id = Column("JobDefinitionId", UNIQUEIDENTIFIER, ForeignKey("jobs.JobDefinitions.JobDefinitionId"), nullable=False)
    cron_expression = Column("CronExpression", String(100), nullable=True)
    timezone = Column("Timezone", String(50), nullable=False, default="Europe/Amsterdam")
    next_run_at_utc = Column("NextRunAtUtc", DateTime, nullable=True)
    last_run_at_utc = Column("LastRunAtUtc", DateTime, nullable=True)
    is_enabled = Column("IsEnabled", Boolean, nullable=False, default=True)
    schedule_payload_json = Column("SchedulePayloadJson", Text, nullable=True)
    description = Column("Description", String(500), nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, nullable=True)
    created_at = Column("CreatedAt", DateTime, nullable=False)
    updated_at = Column("UpdatedAt", DateTime, nullable=False)
    
    # Relationship
    job_definition = relationship("JobDefinition", foreign_keys=[job_definition_id])


class JobRun(Base):
    """SQLAlchemy model for jobs.JobRuns table."""
    __tablename__ = "JobRuns"
    __table_args__ = {"schema": "jobs"}
    
    job_run_id = Column("JobRunId", UNIQUEIDENTIFIER, primary_key=True)
    job_definition_id = Column("JobDefinitionId", UNIQUEIDENTIFIER, ForeignKey("jobs.JobDefinitions.JobDefinitionId"), nullable=False)
    job_schedule_id = Column("JobScheduleId", UNIQUEIDENTIFIER, ForeignKey("jobs.JobSchedules.JobScheduleId"), nullable=True)
    triggered_by = Column("TriggeredBy", String(50), nullable=False, default="schedule")
    triggered_by_user_id = Column("TriggeredByUserId", UNIQUEIDENTIFIER, nullable=True)
    scheduled_for_utc = Column("ScheduledForUtc", DateTime, nullable=True)
    enqueued_at_utc = Column("EnqueuedAtUtc", DateTime, nullable=True)
    started_at_utc = Column("StartedAtUtc", DateTime, nullable=True)
    finished_at_utc = Column("FinishedAtUtc", DateTime, nullable=True)
    status = Column("Status", String(50), nullable=False, default="queued")
    attempt = Column("Attempt", Integer, nullable=False, default=1)
    priority = Column("Priority", Integer, nullable=False, default=0)
    idempotency_key = Column("IdempotencyKey", String(200), nullable=True)
    payload_json = Column("PayloadJson", Text, nullable=True)
    result_summary_json = Column("ResultSummaryJson", Text, nullable=True)
    error_code = Column("ErrorCode", String(100), nullable=True)
    error_message = Column("ErrorMessage", Text, nullable=True)
    worker_instance_id = Column("WorkerInstanceId", String(100), nullable=True)
    correlation_id = Column("CorrelationId", String(100), nullable=True)
    created_at = Column("CreatedAt", DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column("UpdatedAt", DateTime, nullable=False, default=datetime.utcnow)


# Global engine and session factory
_engine = None
_SessionLocal = None


def init_database(database_url: str) -> None:
    """Initialize database connection."""
    global _engine, _SessionLocal
    
    if _engine is None:
        _engine = create_engine(
            database_url,
            pool_pre_ping=True,  # Verify connections before using
            pool_recycle=3600,   # Recycle connections after 1 hour
            echo=False,          # Set to True for SQL logging
        )
        _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)
        logger.info("Database connection initialized")
    
    return _engine


def get_db_session():
    """Get a database session."""
    if _SessionLocal is None:
        raise RuntimeError("Database not initialized. Call init_database() first.")
    return _SessionLocal()

