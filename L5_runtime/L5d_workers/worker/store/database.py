"""
Database connection and SQLAlchemy models for L5d Workers.
"""

import logging
from typing import Optional
from sqlalchemy import create_engine, Column, String, Integer, BigInteger, DateTime, Text, Boolean, DECIMAL, ForeignKey
from sqlalchemy.orm import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from uuid import UUID
from datetime import datetime

logger = logging.getLogger(__name__)

Base = declarative_base()

# Global engine and session factory
_engine: Optional[object] = None
_SessionLocal: Optional[sessionmaker] = None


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
    created_at = Column("CreatedAt", DateTime, nullable=False)
    updated_at = Column("UpdatedAt", DateTime, nullable=False)


class JobRun(Base):
    """SQLAlchemy model for jobs.JobRuns table."""
    __tablename__ = "JobRuns"
    __table_args__ = {"schema": "jobs"}
    
    job_run_id = Column("JobRunId", UNIQUEIDENTIFIER, primary_key=True)
    job_definition_id = Column("JobDefinitionId", UNIQUEIDENTIFIER, ForeignKey("jobs.JobDefinitions.JobDefinitionId"), nullable=False)
    job_schedule_id = Column("JobScheduleId", UNIQUEIDENTIFIER, nullable=True)
    status = Column("Status", String(50), nullable=False)  # queued, running, succeeded, failed, cancelled
    triggered_by = Column("TriggeredBy", String(50), nullable=False)  # user, schedule, system
    attempt = Column("Attempt", Integer, nullable=False, default=1)
    payload_json = Column("PayloadJson", Text, nullable=True)
    result_summary_json = Column("ResultSummaryJson", Text, nullable=True)
    error_code = Column("ErrorCode", String(100), nullable=True)
    error_message = Column("ErrorMessage", Text, nullable=True)
    enqueued_at_utc = Column("EnqueuedAtUtc", DateTime, nullable=True)
    started_at_utc = Column("StartedAtUtc", DateTime, nullable=True)
    finished_at_utc = Column("FinishedAtUtc", DateTime, nullable=True)
    worker_instance_id = Column("WorkerInstanceId", String(200), nullable=True)
    correlation_id = Column("CorrelationId", UNIQUEIDENTIFIER, nullable=True)
    created_at = Column("CreatedAt", DateTime, nullable=False)
    updated_at = Column("UpdatedAt", DateTime, nullable=False)
    
    # Relationships
    job_definition = relationship("JobDefinition", foreign_keys=[job_definition_id])


class JobRunEvent(Base):
    """SQLAlchemy model for jobs.JobRunEvents table (phase/progress events during a run)."""
    __tablename__ = "JobRunEvents"
    __table_args__ = {"schema": "jobs"}

    job_run_event_id = Column("JobRunEventId", BigInteger, primary_key=True, autoincrement=True)
    job_run_id = Column("JobRunId", UNIQUEIDENTIFIER, ForeignKey("jobs.JobRuns.JobRunId", ondelete="CASCADE"), nullable=False)
    event_at_utc = Column("EventAtUtc", DateTime, nullable=False)
    level = Column("Level", String(20), nullable=False)  # info, warning, error, debug
    event_type = Column("EventType", String(50), nullable=False)  # progress, checkpoint, log, metric, status_change
    message = Column("Message", Text, nullable=True)
    data_json = Column("DataJson", Text, nullable=True)


class MediaAsset(Base):
    """SQLAlchemy model for facilities.MediaAssets table."""
    __tablename__ = "MediaAssets"
    __table_args__ = {"schema": "facilities"}
    
    media_asset_id = Column("MediaAssetId", UNIQUEIDENTIFIER, primary_key=True)
    owner_type = Column("OwnerType", String(50), nullable=False)
    owner_id = Column("OwnerId", UNIQUEIDENTIFIER, nullable=False)
    venue_id = Column("VenueId", UNIQUEIDENTIFIER, nullable=False)
    kind = Column("Kind", String(32), nullable=False)
    mime_type = Column("MimeType", String(255), nullable=False)
    file_name = Column("FileName", String(255), nullable=False)
    size_bytes = Column("SizeBytes", Integer, nullable=False)
    checksum_sha256 = Column("ChecksumSha256", String(64), nullable=False)
    original_blob_path = Column("OriginalBlobPath", String(1000), nullable=False)
    status = Column("Status", String(32), nullable=False)
    processing_job_run_id = Column("ProcessingJobRunId", UNIQUEIDENTIFIER, nullable=True)
    created_by_user_id = Column("CreatedByUserId", UNIQUEIDENTIFIER, nullable=False)
    created_at = Column("CreatedAt", DateTime, nullable=False)
    updated_at = Column("UpdatedAt", DateTime, nullable=False)


def init_database(connection_string: str) -> None:
    """
    Initialize database connection.
    
    Args:
        connection_string: SQLAlchemy URL format (e.g., mssql+pyodbc://...)
    """
    global _engine, _SessionLocal
    
    try:
        # SQLAlchemy expects URL format, not ODBC connection string
        # If it's already in URL format, use it directly
        if not connection_string.startswith(('mssql+pyodbc://', 'mssql://', 'sqlite://')):
            logger.warning(f"Connection string doesn't look like SQLAlchemy URL format. Got: {connection_string[:50]}...")
        
        _engine = create_engine(
            connection_string,
            pool_pre_ping=True,
            echo=False,  # Set to True for SQL query logging
        )
        _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_engine)
        logger.info("Database connection initialized")
    except Exception as e:
        logger.error(f"Failed to initialize database connection: {e}")
        raise


def get_db_session() -> Session:
    """
    Get a database session.
    
    Returns:
        SQLAlchemy session
    """
    if _SessionLocal is None:
        raise RuntimeError("Database not initialized. Call init_database() first.")
    
    return _SessionLocal()

