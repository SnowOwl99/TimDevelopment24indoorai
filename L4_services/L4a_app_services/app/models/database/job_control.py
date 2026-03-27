"""
Database models for job control (jobs schema).
These models mirror the jobs schema tables for L4a access.
"""

from sqlalchemy import Column, String, DateTime, Boolean, Integer, BigInteger, Text, ForeignKey
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import relationship
from datetime import datetime

from app.db.base import Base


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
    job_group = Column("JobGroup", String(100), nullable=True)  # e.g., "workforce", "finance", "hr"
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
    triggered_by_user_id = Column("TriggeredByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), nullable=True)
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
    
    # Relationships
    job_definition = relationship("JobDefinition", foreign_keys=[job_definition_id])
    job_schedule = relationship("JobSchedule", foreign_keys=[job_schedule_id])
    triggered_by_user = relationship("User", foreign_keys=[triggered_by_user_id], lazy="select")
    events = relationship("JobRunEvent", back_populates="job_run", order_by="JobRunEvent.event_at_utc", lazy="select")


class JobRunEvent(Base):
    """Phase/progress events during a job run (jobs.JobRunEvents)."""
    __tablename__ = "JobRunEvents"
    __table_args__ = {"schema": "jobs"}

    job_run_event_id = Column("JobRunEventId", BigInteger, primary_key=True, autoincrement=True)
    job_run_id = Column("JobRunId", UNIQUEIDENTIFIER, ForeignKey("jobs.JobRuns.JobRunId", ondelete="CASCADE"), nullable=False)
    event_at_utc = Column("EventAtUtc", DateTime, nullable=False)
    level = Column("Level", String(20), nullable=False)
    event_type = Column("EventType", String(50), nullable=False)
    message = Column("Message", Text, nullable=True)
    data_json = Column("DataJson", Text, nullable=True)

    job_run = relationship("JobRun", back_populates="events")

