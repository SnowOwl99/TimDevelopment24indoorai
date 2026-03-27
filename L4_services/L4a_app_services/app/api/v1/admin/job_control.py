"""
Job control API endpoints for admin operations.
Provides CRUD operations for jobs, schedules, runs, and queue management.
"""

from typing import Optional, List, Dict, Any
from uuid import UUID, uuid4
from datetime import datetime, UTC
import json
import asyncio
import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_, func, desc, text, case

from app.core.s2s_auth import require_internal_auth
from app.core.config import settings
from app.db.base import get_db
from app.models.database.job_control import JobRun, JobDefinition, JobSchedule
from app.models.database import User
from app.models.schemas.facilities_media import (
    WorkerCapacityResponse,
    WorkerLoadMetrics,
    WorkerCapacitySummary,
)
from app.services.job_control.asb_service import JobQueueService
import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/job-control", tags=["admin", "job-control"])

try:
    import redis.asyncio as aioredis
except ImportError:  # pragma: no cover - dependency should exist in runtime
    aioredis = None

_live_workers_cache: dict[str, dict[str, Any]] = {}
_live_workers_cache_ts: float = 0.0
_live_workers_cache_ttl_seconds: float = 30.0


async def _get_live_workers_from_redis() -> dict[str, dict[str, Any]]:
    """Read worker heartbeat payloads from Redis (best effort)."""
    if aioredis is None:
        return {}
    if not settings.redis_url or not settings.redis_url.strip():
        return {}

    # Redis probes can occasionally time out under transient network jitter.
    # Retry once before returning empty so Capacity UI does not flicker to zero.
    last_error: Exception | None = None
    for attempt in range(2):
        client = aioredis.from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=6,
            socket_timeout=6,
        )
        workers: dict[str, dict[str, Any]] = {}
        try:
            pattern = f"{settings.worker_presence_prefix}*"
            async for key in client.scan_iter(match=pattern, count=500):
                payload = await client.get(key)
                if not payload:
                    continue
                try:
                    item = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if not isinstance(item, dict):
                    continue
                worker_id = str(item.get("worker_instance_id") or "").strip()
                if not worker_id:
                    suffix = key.removeprefix(settings.worker_presence_prefix)
                    worker_id = suffix.strip()
                if not worker_id:
                    continue
                workers[worker_id] = item
            global _live_workers_cache, _live_workers_cache_ts
            _live_workers_cache = workers
            _live_workers_cache_ts = time.monotonic()
            return workers
        except Exception as exc:
            last_error = exc
            logger.warning(
                "Redis worker heartbeat probe attempt %s/2 failed: %s",
                attempt + 1,
                str(exc),
            )
            if attempt == 0:
                await asyncio.sleep(0.15)
        finally:
            await client.aclose()

    logger.warning("Redis worker heartbeat probe unavailable after retries: %s", str(last_error))
    cache_age = time.monotonic() - _live_workers_cache_ts
    if _live_workers_cache and cache_age <= _live_workers_cache_ttl_seconds:
        logger.info(
            "Using cached worker heartbeat snapshot (%s workers, age %.1fs)",
            len(_live_workers_cache),
            cache_age,
        )
        return dict(_live_workers_cache)
    return {}


def _extract_servicebus_entity_path(connection_string: str) -> str | None:
    """Extract EntityPath from a Service Bus connection string if present."""
    if not connection_string or ";EntityPath=" not in connection_string:
        return None
    try:
        tail = connection_string.split(";EntityPath=", 1)[1]
        return tail.split(";", 1)[0].strip() or None
    except Exception:
        return None


# ============================================================================
# Request/Response Models
# ============================================================================

class QueueMessageResponse(BaseModel):
    """Response model for a queue message."""
    sequence_number: int
    enqueued_time_utc: Optional[str]
    message_id: Optional[str]
    correlation_id: Optional[str]
    job_run_id: Optional[str]
    job_type: Optional[str]
    body: Dict[str, Any]


class QueueStatusResponse(BaseModel):
    """Response model for queue status."""
    queue_name: str
    active_message_count: int
    dead_letter_count: int
    note: Optional[str]


class JobDefinitionResponse(BaseModel):
    """Response model for job definition."""
    job_definition_id: str
    name: str
    job_type: str
    is_enabled: bool
    default_priority: int
    timeout_seconds: int
    max_attempts: int
    default_queue_name: str
    schema_version: int
    description: Optional[str]
    job_group: Optional[str] = None  # e.g., "workforce", "finance", "hr"
    created_at: str
    updated_at: str


class JobDefinitionCreateRequest(BaseModel):
    """
    Request to create a job definition.
    
    Note: This creates metadata only. The actual job implementation must exist
    in L5d workers (Python code). Creating a job definition here does NOT
    create the job handler - it only registers the job type in the system.
    """
    name: str
    job_type: str
    is_enabled: bool = True
    default_priority: int = 0
    timeout_seconds: int = 3600
    max_attempts: int = 3
    default_queue_name: str = "jobs-default"
    schema_version: int = 1
    description: Optional[str] = None
    job_group: Optional[str] = None  # e.g., "workforce", "finance", "hr"


class JobDefinitionUpdateRequest(BaseModel):
    """Request to update a job definition."""
    job_group: Optional[str] = None  # e.g., "workforce", "finance", "hr"
    name: Optional[str] = None
    is_enabled: Optional[bool] = None
    default_priority: Optional[int] = None
    timeout_seconds: Optional[int] = None
    max_attempts: Optional[int] = None
    default_queue_name: Optional[str] = None
    description: Optional[str] = None


class JobScheduleResponse(BaseModel):
    """Response model for job schedule."""
    job_schedule_id: str
    job_definition_id: str
    job_name: Optional[str] = None  # From JobDefinition
    cron_expression: Optional[str]
    timezone: str
    next_run_at_utc: Optional[str]
    last_run_at_utc: Optional[str]
    is_enabled: bool
    schedule_payload_json: Optional[Dict[str, Any]]
    description: Optional[str]
    created_at: str
    updated_at: str
    last_result: Optional[str] = None
    average_succeeded_duration_seconds: Optional[float] = None  # Avg of succeeded runs for this schedule


class JobScheduleCreateRequest(BaseModel):
    """Request to create a job schedule."""
    job_definition_id: str
    cron_expression: str
    timezone: str = "UTC"
    is_enabled: bool = True
    schedule_payload_json: Optional[Dict[str, Any]] = None
    description: Optional[str] = None


class JobScheduleUpdateRequest(BaseModel):
    """Request to update a job schedule."""
    cron_expression: Optional[str] = None
    timezone: Optional[str] = None
    is_enabled: Optional[bool] = None
    schedule_payload_json: Optional[Dict[str, Any]] = None
    description: Optional[str] = None


class JobRunResponse(BaseModel):
    """Response model for job run."""
    job_run_id: str
    job_definition_id: str
    job_schedule_id: Optional[str]
    job_name: Optional[str]  # Name from JobDefinition
    status: str
    triggered_by: str
    triggered_by_user_id: Optional[str]
    triggered_by_user_name: Optional[str] = None  # User's display name or email
    attempt: int
    priority: int
    payload_json: Optional[Dict[str, Any]]
    result_summary_json: Optional[Dict[str, Any]]
    error_code: Optional[str]
    error_message: Optional[str]
    scheduled_for_utc: Optional[str] = None  # When this run was scheduled (slot for day-view)
    enqueued_at_utc: Optional[str]
    started_at_utc: Optional[str]
    finished_at_utc: Optional[str]
    worker_instance_id: Optional[str]
    correlation_id: Optional[str]
    created_at: str
    updated_at: str


class JobRunDetailResponse(JobRunResponse):
    """Detailed response for job run with events."""
    events: List[Dict[str, Any]] = []  # Phase/progress events from jobs.JobRunEvents


class TriggerJobRunRequest(BaseModel):
    """Request to trigger a job run."""
    payload_json: Optional[Dict[str, Any]] = None
    priority: Optional[int] = None
    idempotency_key: Optional[str] = None
    scheduled_for_utc: Optional[str] = None  # ISO format datetime string


class JobCapacityResponse(BaseModel):
    """Response model for job capacity."""
    global_max_concurrent_jobs: int = 100
    max_concurrent_per_job_type: Dict[str, int] = {}
    max_concurrent_per_queue: Dict[str, int] = {}
    queue_metrics: List[Dict[str, Any]] = []
    rate_limit_per_minute: int = 10
    queue_depth: int = 0
    worker_count: int = 0
    job_failure_rate_1h: float = 0.0
    job_failure_rate_24h: float = 0.0
    failed_runs_24h: int = 0
    total_runs_24h: int = 0
    oldest_queued_job_age_seconds: int = 0


# ============================================================================
# Queue Management Endpoints (Already implemented)
# ============================================================================

@router.get("/queues/{queue_name}/messages", response_model=List[QueueMessageResponse])
async def peek_queue_messages(
    queue_name: str,
    max_count: int = Query(10, ge=1, le=100, description="Maximum number of messages to peek"),
    service_id: str = Depends(require_internal_auth),
) -> List[QueueMessageResponse]:
    """Peek messages in a queue without removing them."""
    try:
        queue_service = JobQueueService()
        messages = queue_service.peek_queue(queue_name, max_count=max_count)
        
        result = []
        for msg in messages:
            body = msg.get("body", {})
            result.append(QueueMessageResponse(
                sequence_number=msg.get("sequence_number", 0),
                enqueued_time_utc=msg.get("enqueued_time_utc"),
                message_id=msg.get("message_id"),
                correlation_id=msg.get("correlation_id"),
                job_run_id=body.get("job_run_id") if isinstance(body, dict) else None,
                job_type=body.get("job_type") if isinstance(body, dict) else None,
                body=body if isinstance(body, dict) else {"raw": str(body)},
            ))
        
        return result
        
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error peeking queue messages: {str(e)}",
        )


@router.get("/queues/{queue_name}/status", response_model=QueueStatusResponse)
async def get_queue_status(
    queue_name: str,
    service_id: str = Depends(require_internal_auth),
) -> QueueStatusResponse:
    """Get queue status (depth, dead-letter count, etc.)."""
    try:
        queue_service = JobQueueService()
        status_data = queue_service.get_queue_status(queue_name)
        
        return QueueStatusResponse(
            queue_name=queue_name,
            active_message_count=status_data.get("active_message_count", 0),
            dead_letter_count=status_data.get("dead_letter_count", 0),
            note=status_data.get("note"),
        )
        
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error getting queue status: {str(e)}",
        )


@router.post("/runs/{job_run_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_job_run(
    job_run_id: UUID,
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Cancel a job run by removing it from the queue.
    
    Note: This can only cancel messages that are queued (status='queued').
    If the job is currently running, it will be marked as cancelled in the database,
    but the worker may continue processing until it checks the status.
    """
    try:
        job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
        if not job_run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Job run {job_run_id} not found",
            )
        
        # Check current status
        current_status = job_run.status
        
        # If already completed, failed, or cancelled, just return success
        if current_status in ["completed", "failed", "cancelled"]:
            return {
                "success": True,
                "job_run_id": str(job_run_id),
                "message": f"Job run {job_run_id} is already {current_status}",
                "status": current_status,
            }
        
        # If running, we can't remove from queue (it's locked by worker)
        # But we can mark it as cancelled in DB so worker can check and stop
        if current_status == "running":
            job_run.status = "cancelled"
            job_run.error_code = "ADMIN_CANCELLED"
            job_run.error_message = "Cancelled by admin while running (worker should check status and stop)"
            db.commit()
            return {
                "success": True,
                "job_run_id": str(job_run_id),
                "message": f"Job run {job_run_id} marked as cancelled. Worker will stop on next status check.",
                "status": "cancelled",
                "note": "Message was being processed, so it could not be removed from queue. Status updated in database.",
            }
        
        # For queued jobs, try to remove from queue
        job_def = db.query(JobDefinition).filter(
            JobDefinition.job_definition_id == job_run.job_definition_id
        ).first()
        
        if not job_def:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job definition not found",
            )
        
        queue_name = job_def.default_queue_name
        
        queue_service = JobQueueService()
        cancelled = queue_service.cancel_job(
            queue_name=queue_name,
            job_run_id=job_run_id,
            correlation_id=job_run.correlation_id,
        )
        
        if cancelled:
            # Successfully removed from queue
            job_run.status = "cancelled"
            job_run.error_code = "ADMIN_CANCELLED"
            job_run.error_message = "Cancelled by admin and removed from queue"
            db.commit()
            return {
                "success": True,
                "job_run_id": str(job_run_id),
                "message": f"Job run {job_run_id} cancelled and removed from queue",
                "status": "cancelled",
            }
        else:
            # Message not found in queue - might be already processed, in dead-letter, or currently locked
            # Still mark as cancelled in DB for consistency
            job_run.status = "cancelled"
            job_run.error_code = "ADMIN_CANCELLED"
            job_run.error_message = "Cancelled by admin (message not found in queue - may have been processed or is in dead-letter)"
            db.commit()
            return {
                "success": True,
                "job_run_id": str(job_run_id),
                "message": f"Job run {job_run_id} marked as cancelled. Message was not found in queue (may have been processed or is in dead-letter queue).",
                "status": "cancelled",
                "note": "Message not found in queue, but status updated in database.",
            }
        
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error cancelling job run: {str(e)}",
        )


@router.post("/runs/{job_run_id}/remove", status_code=status.HTTP_200_OK)
async def remove_job_run(
    job_run_id: UUID,
    dead_letter: bool = Query(False, description="Move to dead-letter queue instead of deleting"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Remove a job run from the queue (delete or move to dead-letter)."""
    try:
        job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
        if not job_run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Job run {job_run_id} not found",
            )
        
        job_def = db.query(JobDefinition).filter(
            JobDefinition.job_definition_id == job_run.job_definition_id
        ).first()
        
        if not job_def:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job definition not found",
            )
        
        queue_name = job_def.default_queue_name
        
        queue_service = JobQueueService()
        removed = queue_service.remove_job(
            queue_name=queue_name,
            job_run_id=job_run_id,
            correlation_id=job_run.correlation_id,
            dead_letter=dead_letter,
        )
        
        if not removed:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Job run {job_run_id} not found in queue {queue_name}",
            )
        
        if dead_letter:
            job_run.status = "failed"
            job_run.error_code = "ADMIN_REMOVED"
            job_run.error_message = "Moved to dead-letter queue by admin"
        else:
            job_run.status = "cancelled"
        
        db.commit()
        
        return {
            "success": True,
            "job_run_id": str(job_run_id),
            "message": f"Job run {job_run_id} removed from queue",
        }
        
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error removing job run: {str(e)}",
        )


@router.post("/runs/{job_run_id}/re-enqueue", status_code=status.HTTP_200_OK)
async def re_enqueue_job_run(
    job_run_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Re-enqueue a job run by creating a new message in the queue."""
    try:
        job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
        if not job_run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Job run {job_run_id} not found",
            )
        
        job_def = db.query(JobDefinition).filter(
            JobDefinition.job_definition_id == job_run.job_definition_id
        ).first()
        
        if not job_def:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job definition not found",
            )
        
        queue_name = job_def.default_queue_name
        
        queue_service = JobQueueService()
        
        scheduled_for = None
        if job_run.scheduled_for_utc:
            scheduled_for = job_run.scheduled_for_utc
        
        enqueued = queue_service.re_enqueue_job(
            queue_name=queue_name,
            job_run_id=job_run.job_run_id,
            job_definition_id=job_def.job_definition_id,
            job_type=job_def.job_type,
            payload_json=job_run.payload_json,
            priority=job_run.priority,
            scheduled_for_utc=scheduled_for,
            job_schedule_id=job_run.job_schedule_id,
        )
        
        if not enqueued:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to re-enqueue job",
            )
        
        job_run.status = "queued"
        job_run.enqueued_at_utc = datetime.now(UTC)
        db.commit()
        
        return {
            "success": True,
            "job_run_id": str(job_run_id),
            "message": f"Job run {job_run_id} re-enqueued to {queue_name}",
        }
        
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error re-enqueueing job run: {str(e)}",
        )


# ============================================================================
# Job Definitions CRUD
# ============================================================================

@router.get("/jobs", response_model=Dict[str, Any])
async def get_jobs(
    search: Optional[str] = Query(None, description="Search by name or job_type"),
    is_enabled: Optional[bool] = Query(None, description="Filter by enabled status"),
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Get all job definitions with optional filtering."""
    try:
        query = db.query(JobDefinition)
        
        if search:
            search_filter = or_(
                JobDefinition.name.ilike(f"%{search}%"),
                JobDefinition.job_type.ilike(f"%{search}%"),
            )
            query = query.filter(search_filter)
        
        if is_enabled is not None:
            query = query.filter(JobDefinition.is_enabled == is_enabled)
        
        total = query.count()
        
        jobs = query.order_by(JobDefinition.name).offset(offset).limit(limit).all()
        
        return {
            "jobs": [
                JobDefinitionResponse(
                    job_definition_id=str(job.job_definition_id),
                    name=job.name,
                    job_type=job.job_type,
                    is_enabled=job.is_enabled,
                    default_priority=job.default_priority,
                    timeout_seconds=job.timeout_seconds,
                    max_attempts=job.max_attempts,
                    default_queue_name=job.default_queue_name,
                    schema_version=job.schema_version,
                    description=job.description,
                    job_group=getattr(job, 'job_group', None),  # Handle case where column doesn't exist yet
                    created_at=job.created_at.isoformat() if job.created_at else "",
                    updated_at=job.updated_at.isoformat() if job.updated_at else "",
                ).model_dump()
                for job in jobs
            ],
            "total": total,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching jobs: {str(e)}",
        )


@router.get("/jobs/{job_definition_id}", response_model=JobDefinitionResponse)
async def get_job(
    job_definition_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobDefinitionResponse:
    """Get a single job definition by ID."""
    job = db.query(JobDefinition).filter(JobDefinition.job_definition_id == job_definition_id).first()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job definition {job_definition_id} not found",
        )
    
    return JobDefinitionResponse(
        job_definition_id=str(job.job_definition_id),
        name=job.name,
        job_type=job.job_type,
        is_enabled=job.is_enabled,
        default_priority=job.default_priority,
        timeout_seconds=job.timeout_seconds,
        max_attempts=job.max_attempts,
        default_queue_name=job.default_queue_name,
        schema_version=job.schema_version,
        description=job.description,
        job_group=getattr(job, 'job_group', None),  # Handle case where column doesn't exist yet
        created_at=job.created_at.isoformat() if job.created_at else "",
        updated_at=job.updated_at.isoformat() if job.updated_at else "",
    )


@router.post("/jobs", response_model=JobDefinitionResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    request: JobDefinitionCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobDefinitionResponse:
    """Create a new job definition."""
    # Check if job_type already exists
    existing = db.query(JobDefinition).filter(JobDefinition.job_type == request.job_type).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Job type {request.job_type} already exists",
        )
    
    now = datetime.now(UTC)
    job = JobDefinition(
        job_definition_id=uuid4(),
        name=request.name,
        job_type=request.job_type,
        is_enabled=request.is_enabled,
        default_priority=request.default_priority,
        timeout_seconds=request.timeout_seconds,
        max_attempts=request.max_attempts,
        default_queue_name=request.default_queue_name,
        schema_version=request.schema_version,
        description=request.description,
        job_group=request.job_group,
        created_at=now,
        updated_at=now,
    )
    
    db.add(job)
    db.commit()
    db.refresh(job)
    
    return JobDefinitionResponse(
        job_definition_id=str(job.job_definition_id),
        name=job.name,
        job_type=job.job_type,
        is_enabled=job.is_enabled,
        default_priority=job.default_priority,
        timeout_seconds=job.timeout_seconds,
        max_attempts=job.max_attempts,
        default_queue_name=job.default_queue_name,
        schema_version=job.schema_version,
        description=job.description,
        job_group=getattr(job, 'job_group', None),  # Handle case where column doesn't exist yet
        created_at=job.created_at.isoformat() if job.created_at else "",
        updated_at=job.updated_at.isoformat() if job.updated_at else "",
    )


@router.put("/jobs/{job_definition_id}", response_model=JobDefinitionResponse)
async def update_job(
    job_definition_id: UUID,
    request: JobDefinitionUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobDefinitionResponse:
    """Update a job definition."""
    job = db.query(JobDefinition).filter(JobDefinition.job_definition_id == job_definition_id).first()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job definition {job_definition_id} not found",
        )
    
    # Update fields if provided
    if request.name is not None:
        job.name = request.name
    if request.is_enabled is not None:
        job.is_enabled = request.is_enabled
    if request.default_priority is not None:
        job.default_priority = request.default_priority
    if request.timeout_seconds is not None:
        job.timeout_seconds = request.timeout_seconds
    if request.max_attempts is not None:
        job.max_attempts = request.max_attempts
    if request.default_queue_name is not None:
        job.default_queue_name = request.default_queue_name
    if request.description is not None:
        job.description = request.description
    if request.job_group is not None:
        if hasattr(job, 'job_group'):
            job.job_group = request.job_group
        # If column doesn't exist yet, silently ignore (migration not run)
    
    job.updated_at = datetime.now(UTC)
    
    db.commit()
    db.refresh(job)
    
    return JobDefinitionResponse(
        job_definition_id=str(job.job_definition_id),
        name=job.name,
        job_type=job.job_type,
        is_enabled=job.is_enabled,
        default_priority=job.default_priority,
        timeout_seconds=job.timeout_seconds,
        max_attempts=job.max_attempts,
        default_queue_name=job.default_queue_name,
        schema_version=job.schema_version,
        description=job.description,
        job_group=getattr(job, 'job_group', None),  # Handle case where column doesn't exist yet
        created_at=job.created_at.isoformat() if job.created_at else "",
        updated_at=job.updated_at.isoformat() if job.updated_at else "",
    )


@router.delete("/jobs/{job_definition_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_job(
    job_definition_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    """Delete a job definition."""
    job = db.query(JobDefinition).filter(JobDefinition.job_definition_id == job_definition_id).first()
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job definition {job_definition_id} not found",
        )
    
    # Check if there are active schedules or runs
    schedules_count = db.query(JobSchedule).filter(JobSchedule.job_definition_id == job_definition_id).count()
    runs_count = db.query(JobRun).filter(JobRun.job_definition_id == job_definition_id).count()
    
    if schedules_count > 0 or runs_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete job definition with {schedules_count} schedules and {runs_count} runs",
        )
    
    db.delete(job)
    db.commit()


@router.post("/jobs/{job_definition_id}/run", status_code=status.HTTP_201_CREATED)
async def trigger_job_run(
    job_definition_id: UUID,
    request: TriggerJobRunRequest,
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Create a new job run and enqueue it to Azure Service Bus."""
    # Extract user ID from X-User-Id header (passed by L3 Gateway)
    triggered_by_user_id = None
    user_id_header = req.headers.get("X-User-Id")
    if user_id_header:
        try:
            triggered_by_user_id = UUID(user_id_header)
        except ValueError:
            logger.warning(f"Invalid X-User-Id header: {user_id_header}")
    
    try:
        job_def = db.query(JobDefinition).filter(
            JobDefinition.job_definition_id == job_definition_id
        ).first()
        
        if not job_def:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Job definition {job_definition_id} not found",
            )
        
        if not job_def.is_enabled:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Job definition is disabled",
            )
        
        job_run_id = uuid4()
        scheduled_for = None
        if request.scheduled_for_utc:
            try:
                scheduled_for = datetime.fromisoformat(request.scheduled_for_utc.replace('Z', '+00:00'))
            except Exception as e:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid scheduled_for_utc format: {e}",
                )
        else:
            scheduled_for = datetime.now(UTC)
        
        payload_json_str = None
        if request.payload_json:
            payload_json_str = json.dumps(request.payload_json)
        
        # Check for duplicate job run using idempotency_key
        if request.idempotency_key:
            existing_run = db.query(JobRun).filter(
                JobRun.idempotency_key == request.idempotency_key
            ).first()
            if existing_run:
                # Return existing run instead of creating duplicate
                import logging
                logger = logging.getLogger(__name__)
                logger.warning(f"Duplicate job run request with idempotency_key {request.idempotency_key}, returning existing run {existing_run.job_run_id}")
                return {
                    "success": True,
                    "job_run_id": str(existing_run.job_run_id),
                    "job_definition_id": str(job_definition_id),
                    "job_type": job_def.job_type,
                    "status": existing_run.status,
                    "message": f"Job run already exists with idempotency_key (run: {existing_run.job_run_id})",
                    "duplicate": True,
                }
        
        job_run = JobRun(
            job_run_id=job_run_id,
            job_definition_id=job_definition_id,
            job_schedule_id=None,
            triggered_by="user",
            triggered_by_user_id=triggered_by_user_id,  # Extracted from X-User-Id header
            scheduled_for_utc=scheduled_for,
            status="queued",
            attempt=1,
            priority=request.priority if request.priority is not None else job_def.default_priority,
            idempotency_key=request.idempotency_key,
            payload_json=payload_json_str,
            correlation_id=str(job_run_id),  # Set correlation_id to job_run_id by default
            enqueued_at_utc=datetime.now(UTC),
            created_at=datetime.now(UTC),
            updated_at=datetime.now(UTC),
        )
        
        db.add(job_run)
        db.commit()
        db.refresh(job_run)
        
        queue_service = JobQueueService()
        try:
            enqueued = queue_service.re_enqueue_job(
                queue_name=job_def.default_queue_name,
                job_run_id=job_run_id,
                job_definition_id=job_definition_id,
                job_type=job_def.job_type,
                payload_json=payload_json_str,
                priority=job_run.priority,
                scheduled_for_utc=scheduled_for,
                job_schedule_id=None,
            )
            
            if not enqueued:
                # Mark job run as failed if enqueue failed
                job_run.status = "failed"
                job_run.error_code = "ENQUEUE_FAILED"
                job_run.error_message = "Failed to enqueue job to Azure Service Bus"
                job_run.finished_at_utc = datetime.now(UTC)
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to enqueue job to Azure Service Bus",
                )
        except Exception as e:
            # Mark job run as failed if enqueue raised an exception
            job_run.status = "failed"
            job_run.error_code = "ENQUEUE_ERROR"
            job_run.error_message = f"Error enqueueing job to Azure Service Bus: {str(e)}"
            job_run.finished_at_utc = datetime.now(UTC)
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Failed to enqueue job to Azure Service Bus: {str(e)}",
            )
        
        return {
            "success": True,
            "job_run_id": str(job_run_id),
            "job_definition_id": str(job_definition_id),
            "job_type": job_def.job_type,
            "status": "queued",
            "message": f"Job run {job_run_id} created and enqueued to {job_def.default_queue_name}",
        }
        
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Error triggering job run {job_definition_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error triggering job run: {str(e)}",
        )


# ============================================================================
# Job Schedules CRUD
# ============================================================================

@router.get("/schedules", response_model=Dict[str, Any])
async def get_schedules(
    job_definition_id: Optional[UUID] = Query(None, description="Filter by job definition"),
    is_enabled: Optional[bool] = Query(None, description="Filter by enabled status"),
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Get all job schedules with optional filtering."""
    try:
        query = db.query(JobSchedule)
        
        if job_definition_id:
            query = query.filter(JobSchedule.job_definition_id == job_definition_id)
        
        if is_enabled is not None:
            query = query.filter(JobSchedule.is_enabled == is_enabled)
        
        total = query.count()
        
        from sqlalchemy.orm import joinedload
        schedules = (
            query.options(joinedload(JobSchedule.job_definition))
            .order_by(JobSchedule.created_at.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        
        def _first_non_null(*values):
            for v in values:
                if v is not None:
                    return v
            return None

        def _norm_id(value: Any) -> str:
            return str(value).strip().strip("{}").lower()

        # Average duration from succeeded runs: use best-available start timestamp.
        # This avoids blanks when StartedAtUtc wasn't set but EnqueuedAtUtc exists.
        avg_duration_rows = db.execute(
            text("""
            SELECT JobScheduleId, AVG(
              DATEDIFF(second, COALESCE(StartedAtUtc, EnqueuedAtUtc, CreatedAt), FinishedAtUtc)
            ) AS avg_sec
            FROM jobs.JobRuns
            WHERE LOWER(Status) = 'succeeded' AND JobScheduleId IS NOT NULL
              AND FinishedAtUtc IS NOT NULL
            GROUP BY JobScheduleId
            """)
        ).fetchall()
        avg_duration_by_schedule = {_norm_id(r[0]): float(r[1]) for r in avg_duration_rows}
        avg_by_job_def_rows = db.execute(
            text("""
            SELECT JobDefinitionId, AVG(
              DATEDIFF(second, COALESCE(StartedAtUtc, EnqueuedAtUtc, CreatedAt), FinishedAtUtc)
            ) AS avg_sec
            FROM jobs.JobRuns
            WHERE LOWER(Status) = 'succeeded'
              AND FinishedAtUtc IS NOT NULL
            GROUP BY JobDefinitionId
            """)
        ).fetchall()
        avg_duration_by_job_def = {_norm_id(r[0]): float(r[1]) for r in avg_by_job_def_rows}

        # Fallback average when no successful runs exist:
        # use terminal runs (failed/cancelled/succeeded), per schedule / job definition.
        avg_any_by_schedule_rows = db.execute(
            text("""
            SELECT JobScheduleId, AVG(
              DATEDIFF(second, COALESCE(StartedAtUtc, EnqueuedAtUtc, CreatedAt), FinishedAtUtc)
            ) AS avg_sec
            FROM jobs.JobRuns
            WHERE JobScheduleId IS NOT NULL
              AND LOWER(Status) IN ('succeeded', 'failed', 'cancelled')
              AND FinishedAtUtc IS NOT NULL
            GROUP BY JobScheduleId
            """)
        ).fetchall()
        avg_any_by_schedule = {_norm_id(r[0]): float(r[1]) for r in avg_any_by_schedule_rows}
        avg_any_by_job_def_rows = db.execute(
            text("""
            SELECT JobDefinitionId, AVG(
              DATEDIFF(second, COALESCE(StartedAtUtc, EnqueuedAtUtc, CreatedAt), FinishedAtUtc)
            ) AS avg_sec
            FROM jobs.JobRuns
            WHERE LOWER(Status) IN ('succeeded', 'failed', 'cancelled')
              AND FinishedAtUtc IS NOT NULL
            GROUP BY JobDefinitionId
            """)
        ).fetchall()
        avg_any_by_job_def = {_norm_id(r[0]): float(r[1]) for r in avg_any_by_job_def_rows}

        # Latest terminal run status (last_result): exclude queued/running.
        latest_status_by_schedule_rows = db.execute(
            text("""
            WITH ranked AS (
              SELECT
                JobScheduleId,
                Status,
                ROW_NUMBER() OVER (
                  PARTITION BY JobScheduleId
                  ORDER BY COALESCE(FinishedAtUtc, StartedAtUtc, EnqueuedAtUtc, CreatedAt) DESC
                ) AS rn
              FROM jobs.JobRuns
              WHERE JobScheduleId IS NOT NULL
                AND LOWER(Status) IN ('succeeded', 'failed', 'cancelled')
            )
            SELECT JobScheduleId, LOWER(Status) AS Status
            FROM ranked
            WHERE rn = 1
            """)
        ).fetchall()
        latest_status_by_schedule = {_norm_id(r[0]): r[1] for r in latest_status_by_schedule_rows}
        latest_status_by_job_def_rows = db.execute(
            text("""
            WITH ranked AS (
              SELECT
                JobDefinitionId,
                Status,
                ROW_NUMBER() OVER (
                  PARTITION BY JobDefinitionId
                  ORDER BY COALESCE(FinishedAtUtc, StartedAtUtc, EnqueuedAtUtc, CreatedAt) DESC
                ) AS rn
              FROM jobs.JobRuns
              WHERE LOWER(Status) IN ('succeeded', 'failed', 'cancelled')
            )
            SELECT JobDefinitionId, LOWER(Status) AS Status
            FROM ranked
            WHERE rn = 1
            """)
        ).fetchall()
        latest_status_by_job_def = {_norm_id(r[0]): r[1] for r in latest_status_by_job_def_rows}
        
        return {
            "schedules": [
                JobScheduleResponse(
                    job_schedule_id=str(schedule.job_schedule_id),
                    job_definition_id=str(schedule.job_definition_id),
                    job_name=schedule.job_definition.name if schedule.job_definition else None,
                    cron_expression=schedule.cron_expression,
                    timezone=schedule.timezone,
                    next_run_at_utc=schedule.next_run_at_utc.isoformat() if schedule.next_run_at_utc else None,
                    last_run_at_utc=schedule.last_run_at_utc.isoformat() if schedule.last_run_at_utc else None,
                    is_enabled=schedule.is_enabled,
                    schedule_payload_json=json.loads(schedule.schedule_payload_json) if schedule.schedule_payload_json else None,
                    description=schedule.description,
                    created_at=schedule.created_at.isoformat() if schedule.created_at else "",
                    updated_at=schedule.updated_at.isoformat() if schedule.updated_at else "",
                    last_result=_first_non_null(
                        latest_status_by_schedule.get(_norm_id(schedule.job_schedule_id)),
                        latest_status_by_job_def.get(_norm_id(schedule.job_definition_id))
                    ),
                    average_succeeded_duration_seconds=_first_non_null(
                        avg_duration_by_schedule.get(_norm_id(schedule.job_schedule_id)),
                        avg_duration_by_job_def.get(_norm_id(schedule.job_definition_id)),
                        avg_any_by_schedule.get(_norm_id(schedule.job_schedule_id)),
                        avg_any_by_job_def.get(_norm_id(schedule.job_definition_id))
                    ),
                ).model_dump()
                for schedule in schedules
            ],
            "total": total,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching schedules: {str(e)}",
        )


@router.get("/schedules/{job_schedule_id}", response_model=JobScheduleResponse)
async def get_schedule(
    job_schedule_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobScheduleResponse:
    """Get a single job schedule by ID."""
    from sqlalchemy.orm import joinedload
    schedule = (
        db.query(JobSchedule)
        .options(joinedload(JobSchedule.job_definition))
        .filter(JobSchedule.job_schedule_id == job_schedule_id)
        .first()
    )
    if not schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job schedule {job_schedule_id} not found",
        )
    
    avg_row = db.execute(
        text("""
        SELECT AVG(DATEDIFF(second, COALESCE(StartedAtUtc, EnqueuedAtUtc, CreatedAt), FinishedAtUtc))
        FROM jobs.JobRuns
        WHERE LOWER(Status) = 'succeeded' AND JobScheduleId = :sid
          AND FinishedAtUtc IS NOT NULL
        """),
        {"sid": str(schedule.job_schedule_id)},
    ).fetchone()
    avg_duration = float(avg_row[0]) if avg_row and avg_row[0] is not None else None
    latest_status_row = db.execute(
        text("""
        SELECT TOP 1 Status
        FROM jobs.JobRuns
        WHERE JobScheduleId = :sid
          AND LOWER(Status) IN ('succeeded', 'failed', 'cancelled')
        ORDER BY COALESCE(FinishedAtUtc, StartedAtUtc, EnqueuedAtUtc, CreatedAt) DESC
        """),
        {"sid": str(schedule.job_schedule_id)},
    ).fetchone()
    last_result = latest_status_row[0].lower() if latest_status_row and latest_status_row[0] else None

    return JobScheduleResponse(
        job_schedule_id=str(schedule.job_schedule_id),
        job_definition_id=str(schedule.job_definition_id),
        job_name=schedule.job_definition.name if schedule.job_definition else None,
        cron_expression=schedule.cron_expression,
        timezone=schedule.timezone,
        next_run_at_utc=schedule.next_run_at_utc.isoformat() if schedule.next_run_at_utc else None,
        last_run_at_utc=schedule.last_run_at_utc.isoformat() if schedule.last_run_at_utc else None,
        is_enabled=schedule.is_enabled,
        schedule_payload_json=json.loads(schedule.schedule_payload_json) if schedule.schedule_payload_json else None,
        description=schedule.description,
        created_at=schedule.created_at.isoformat() if schedule.created_at else "",
        updated_at=schedule.updated_at.isoformat() if schedule.updated_at else "",
        last_result=last_result,
        average_succeeded_duration_seconds=avg_duration,
    )


@router.post("/schedules", response_model=JobScheduleResponse, status_code=status.HTTP_201_CREATED)
async def create_schedule(
    request: JobScheduleCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobScheduleResponse:
    """Create a new job schedule."""
    import croniter
    import pytz
    
    def calculate_next_run(cron_expr: str, timezone_str: str) -> datetime:
        """Calculate next run time from cron expression."""
        tz = pytz.timezone(timezone_str)
        now_utc = datetime.now(UTC)
        now_local = now_utc.astimezone(tz)
        cron = croniter.croniter(cron_expr, now_local)
        next_run_local = cron.get_next(datetime)
        if next_run_local.tzinfo is None:
            next_run_local = tz.localize(next_run_local)
        next_run_utc = next_run_local.astimezone(pytz.UTC).replace(tzinfo=None)
        return next_run_utc
    
    # Verify job definition exists
    job_def = db.query(JobDefinition).filter(JobDefinition.job_definition_id == UUID(request.job_definition_id)).first()
    if not job_def:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job definition {request.job_definition_id} not found",
        )
    
    # Calculate next run time
    next_run = calculate_next_run(request.cron_expression, request.timezone)
    
    now = datetime.now(UTC)
    schedule = JobSchedule(
        job_schedule_id=uuid4(),
        job_definition_id=UUID(request.job_definition_id),
        cron_expression=request.cron_expression,
        timezone=request.timezone,
        next_run_at_utc=next_run,
        is_enabled=request.is_enabled,
        schedule_payload_json=json.dumps(request.schedule_payload_json) if request.schedule_payload_json else None,
        description=request.description,
        created_at=now,
        updated_at=now,
    )
    
    db.add(schedule)
    db.commit()
    db.refresh(schedule)
    
    return JobScheduleResponse(
        job_schedule_id=str(schedule.job_schedule_id),
        job_definition_id=str(schedule.job_definition_id),
        job_name=job_def.name,
        cron_expression=schedule.cron_expression,
        timezone=schedule.timezone,
        next_run_at_utc=schedule.next_run_at_utc.isoformat() if schedule.next_run_at_utc else None,
        last_run_at_utc=schedule.last_run_at_utc.isoformat() if schedule.last_run_at_utc else None,
        is_enabled=schedule.is_enabled,
        schedule_payload_json=json.loads(schedule.schedule_payload_json) if schedule.schedule_payload_json else None,
        description=schedule.description,
        created_at=schedule.created_at.isoformat() if schedule.created_at else "",
        updated_at=schedule.updated_at.isoformat() if schedule.updated_at else "",
    )


@router.put("/schedules/{job_schedule_id}", response_model=JobScheduleResponse)
async def update_schedule(
    job_schedule_id: UUID,
    request: JobScheduleUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobScheduleResponse:
    """Update a job schedule."""
    import croniter
    import pytz
    
    def calculate_next_run(cron_expr: str, timezone_str: str) -> datetime:
        """Calculate next run time from cron expression."""
        tz = pytz.timezone(timezone_str)
        now_utc = datetime.now(UTC)
        now_local = now_utc.astimezone(tz)
        cron = croniter.croniter(cron_expr, now_local)
        next_run_local = cron.get_next(datetime)
        if next_run_local.tzinfo is None:
            next_run_local = tz.localize(next_run_local)
        next_run_utc = next_run_local.astimezone(pytz.UTC).replace(tzinfo=None)
        return next_run_utc
    
    schedule = db.query(JobSchedule).filter(JobSchedule.job_schedule_id == job_schedule_id).first()
    if not schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job schedule {job_schedule_id} not found",
        )
    
    # Update fields if provided
    if request.cron_expression is not None:
        schedule.cron_expression = request.cron_expression
        # Recalculate next run if cron changed
        schedule.next_run_at_utc = calculate_next_run(request.cron_expression, schedule.timezone)
    
    if request.timezone is not None:
        schedule.timezone = request.timezone
        # Recalculate next run if timezone changed
        if schedule.cron_expression:
            schedule.next_run_at_utc = calculate_next_run(schedule.cron_expression, request.timezone)
    
    if request.is_enabled is not None:
        schedule.is_enabled = request.is_enabled
    
    if request.schedule_payload_json is not None:
        schedule.schedule_payload_json = json.dumps(request.schedule_payload_json)
    
    if request.description is not None:
        schedule.description = request.description
    
    schedule.updated_at = datetime.now(UTC)
    
    db.commit()
    db.refresh(schedule)
    job_def = db.query(JobDefinition).filter(JobDefinition.job_definition_id == schedule.job_definition_id).first()
    
    return JobScheduleResponse(
        job_schedule_id=str(schedule.job_schedule_id),
        job_definition_id=str(schedule.job_definition_id),
        job_name=job_def.name if job_def else None,
        cron_expression=schedule.cron_expression,
        timezone=schedule.timezone,
        next_run_at_utc=schedule.next_run_at_utc.isoformat() if schedule.next_run_at_utc else None,
        last_run_at_utc=schedule.last_run_at_utc.isoformat() if schedule.last_run_at_utc else None,
        is_enabled=schedule.is_enabled,
        schedule_payload_json=json.loads(schedule.schedule_payload_json) if schedule.schedule_payload_json else None,
        description=schedule.description,
        created_at=schedule.created_at.isoformat() if schedule.created_at else "",
        updated_at=schedule.updated_at.isoformat() if schedule.updated_at else "",
    )


@router.delete("/schedules/{job_schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_schedule(
    job_schedule_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    """Delete a job schedule."""
    schedule = db.query(JobSchedule).filter(JobSchedule.job_schedule_id == job_schedule_id).first()
    if not schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job schedule {job_schedule_id} not found",
        )
    
    db.delete(schedule)
    db.commit()


@router.post("/schedules/{job_schedule_id}/trigger", status_code=status.HTTP_201_CREATED)
async def trigger_schedule(
    job_schedule_id: UUID,
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Trigger a schedule immediately (creates a job run)."""
    # Extract user ID from X-User-Id header (passed by L3 Gateway)
    triggered_by_user_id = None
    user_id_header = req.headers.get("X-User-Id")
    if user_id_header:
        try:
            triggered_by_user_id = UUID(user_id_header)
        except ValueError:
            logger.warning(f"Invalid X-User-Id header: {user_id_header}")
    
    schedule = db.query(JobSchedule).filter(JobSchedule.job_schedule_id == job_schedule_id).first()
    if not schedule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job schedule {job_schedule_id} not found",
        )
    
    job_def = db.query(JobDefinition).filter(JobDefinition.job_definition_id == schedule.job_definition_id).first()
    if not job_def:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job definition not found",
        )
    
    if not job_def.is_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Job definition is disabled",
        )
    
    job_run_id = uuid4()
    scheduled_for = datetime.now(UTC)
    
    # Use schedule payload if available
    payload_json_str = schedule.schedule_payload_json
    
    job_run = JobRun(
        job_run_id=job_run_id,
        job_definition_id=schedule.job_definition_id,
        job_schedule_id=job_schedule_id,
        triggered_by="user",
        triggered_by_user_id=triggered_by_user_id,  # Extracted from X-User-Id header
        scheduled_for_utc=scheduled_for,
        status="queued",
        attempt=1,
        priority=job_def.default_priority,
        payload_json=payload_json_str,
        enqueued_at_utc=datetime.now(UTC),
        created_at=datetime.now(UTC),
        updated_at=datetime.now(UTC),
    )
    
    db.add(job_run)
    db.commit()
    db.refresh(job_run)
    
    queue_service = JobQueueService()
    enqueued = queue_service.re_enqueue_job(
        queue_name=job_def.default_queue_name,
        job_run_id=job_run_id,
        job_definition_id=job_def.job_definition_id,
        job_type=job_def.job_type,
        payload_json=payload_json_str,
        priority=job_def.default_priority,
        scheduled_for_utc=scheduled_for,
        job_schedule_id=job_schedule_id,
    )
    
    if not enqueued:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to enqueue job to Azure Service Bus",
        )
    
    return {
        "success": True,
        "job_run_id": str(job_run_id),
        "job_definition_id": str(schedule.job_definition_id),
        "job_type": job_def.job_type,
        "status": "queued",
        "message": f"Schedule triggered, job run {job_run_id} created and enqueued",
    }


# ============================================================================
# Job Runs Query
# ============================================================================

@router.get("/runs", response_model=Dict[str, Any])
async def get_runs(
    status: Optional[str] = Query(None, description="Filter by status"),
    job_definition_id: Optional[UUID] = Query(None, description="Filter by job definition"),
    triggered_by: Optional[str] = Query(None, description="Filter by triggered_by"),
    time_window: Optional[str] = Query(None, description="Time window: 1h, 24h, 7d, 30d"),
    search: Optional[str] = Query(None, description="Search in job_run_id, correlation_id, error_message"),
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Get all job runs with optional filtering."""
    from datetime import timedelta
    
    try:
        query = db.query(JobRun)
        
        if status:
            query = query.filter(JobRun.status == status)
        
        if job_definition_id:
            query = query.filter(JobRun.job_definition_id == job_definition_id)
        
        if triggered_by:
            query = query.filter(JobRun.triggered_by == triggered_by)
        
        if time_window:
            now = datetime.now(UTC)
            if time_window == "1h":
                cutoff = now - timedelta(hours=1)
            elif time_window == "24h":
                cutoff = now - timedelta(hours=24)
            elif time_window == "7d":
                cutoff = now - timedelta(days=7)
            elif time_window == "30d":
                cutoff = now - timedelta(days=30)
            else:
                cutoff = now - timedelta(days=7)  # Default to 7 days
            
            query = query.filter(JobRun.created_at >= cutoff)
        
        if search:
            search_filter = or_(
                JobRun.job_run_id.cast(str).ilike(f"%{search}%"),
                JobRun.correlation_id.cast(str).ilike(f"%{search}%"),
                JobRun.error_message.ilike(f"%{search}%"),
            )
            query = query.filter(search_filter)
        
        total = query.count()
        
        # Eager load JobDefinition to get job name, and User to get triggered_by_user_name
        from sqlalchemy.orm import joinedload
        runs = query.options(
            joinedload(JobRun.job_definition),
            joinedload(JobRun.triggered_by_user).load_only(User.user_id, User.email, User.display_name)
        ).order_by(desc(JobRun.created_at)).offset(offset).limit(limit).all()
        
        return {
            "runs": [
                JobRunResponse(
                    job_run_id=str(run.job_run_id),
                    job_definition_id=str(run.job_definition_id),
                    job_schedule_id=str(run.job_schedule_id) if run.job_schedule_id else None,
                    job_name=run.job_definition.name if run.job_definition else None,
                    status=run.status,
                    triggered_by=run.triggered_by,
                    triggered_by_user_id=str(run.triggered_by_user_id) if run.triggered_by_user_id else None,
                    triggered_by_user_name=run.triggered_by_user.display_name or run.triggered_by_user.email if run.triggered_by_user else None,
                    attempt=run.attempt,
                    priority=run.priority,
                    payload_json=json.loads(run.payload_json) if run.payload_json else None,
                    result_summary_json=json.loads(run.result_summary_json) if run.result_summary_json else None,
                    error_code=run.error_code,
                    error_message=run.error_message,
                    scheduled_for_utc=run.scheduled_for_utc.isoformat() if run.scheduled_for_utc else None,
                    enqueued_at_utc=run.enqueued_at_utc.isoformat() if run.enqueued_at_utc else None,
                    started_at_utc=run.started_at_utc.isoformat() if run.started_at_utc else None,
                    finished_at_utc=run.finished_at_utc.isoformat() if run.finished_at_utc else None,
                    worker_instance_id=run.worker_instance_id,
                    correlation_id=run.correlation_id or str(run.job_run_id),  # Use job_run_id as fallback
                    created_at=run.created_at.isoformat() if run.created_at else "",
                    updated_at=run.updated_at.isoformat() if run.updated_at else "",
                ).model_dump()
                for run in runs
            ],
            "total": total,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching runs: {str(e)}",
        )


@router.get("/runs/{job_run_id}", response_model=JobRunDetailResponse)
async def get_run(
    job_run_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobRunDetailResponse:
    """Get a single job run by ID with details."""
    from sqlalchemy.orm import joinedload
    run = db.query(JobRun).options(
        joinedload(JobRun.job_definition),
        joinedload(JobRun.events),
    ).filter(JobRun.job_run_id == job_run_id).first()
    if not run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job run {job_run_id} not found",
        )

    events = [
        {
            "job_run_event_id": e.job_run_event_id,
            "job_run_id": str(e.job_run_id),
            "event_at_utc": e.event_at_utc.isoformat() if e.event_at_utc else None,
            "level": e.level,
            "event_type": e.event_type,
            "message": e.message,
            "data_json": e.data_json,
        }
        for e in (run.events or [])
    ]

    return JobRunDetailResponse(
        job_run_id=str(run.job_run_id),
        job_definition_id=str(run.job_definition_id),
        job_schedule_id=str(run.job_schedule_id) if run.job_schedule_id else None,
        job_name=run.job_definition.name if run.job_definition else None,
        status=run.status,
        triggered_by=run.triggered_by,
        triggered_by_user_id=str(run.triggered_by_user_id) if run.triggered_by_user_id else None,
        triggered_by_user_name=run.triggered_by_user.display_name or run.triggered_by_user.email if run.triggered_by_user else None,
        attempt=run.attempt,
        priority=run.priority,
        payload_json=json.loads(run.payload_json) if run.payload_json else None,
        result_summary_json=json.loads(run.result_summary_json) if run.result_summary_json else None,
        error_code=run.error_code,
        error_message=run.error_message,
        enqueued_at_utc=run.enqueued_at_utc.isoformat() if run.enqueued_at_utc else None,
        started_at_utc=run.started_at_utc.isoformat() if run.started_at_utc else None,
        finished_at_utc=run.finished_at_utc.isoformat() if run.finished_at_utc else None,
        worker_instance_id=run.worker_instance_id,
        correlation_id=run.correlation_id or str(run.job_run_id),  # Use job_run_id as fallback
        created_at=run.created_at.isoformat() if run.created_at else "",
        updated_at=run.updated_at.isoformat() if run.updated_at else "",
        events=events,
    )


@router.post("/runs/{job_run_id}/retry", status_code=status.HTTP_201_CREATED)
async def retry_job_run(
    job_run_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Retry a failed job run by creating a new run."""
    original_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
    if not original_run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Job run {job_run_id} not found",
        )
    
    if original_run.status not in ("failed", "cancelled"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot retry job run with status {original_run.status}",
        )
    
    job_def = db.query(JobDefinition).filter(JobDefinition.job_definition_id == original_run.job_definition_id).first()
    if not job_def:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job definition not found",
        )
    
    # Create new job run
    new_job_run_id = uuid4()
    scheduled_for = datetime.now(UTC)
    
    new_run = JobRun(
        job_run_id=new_job_run_id,
        job_definition_id=original_run.job_definition_id,
        job_schedule_id=original_run.job_schedule_id,
        triggered_by="user",
        triggered_by_user_id=None,  # TODO: Extract from request context
        scheduled_for_utc=scheduled_for,
        status="queued",
        attempt=1,  # Reset attempt counter
        priority=original_run.priority,
        payload_json=original_run.payload_json,  # Use same payload
        enqueued_at_utc=datetime.now(UTC),
        created_at=datetime.now(UTC),
        updated_at=datetime.now(UTC),
    )
    
    db.add(new_run)
    db.commit()
    db.refresh(new_run)
    
    queue_service = JobQueueService()
    enqueued = queue_service.re_enqueue_job(
        queue_name=job_def.default_queue_name,
        job_run_id=new_job_run_id,
        job_definition_id=job_def.job_definition_id,
        job_type=job_def.job_type,
        payload_json=original_run.payload_json,
        priority=original_run.priority,
        scheduled_for_utc=scheduled_for,
        job_schedule_id=original_run.job_schedule_id,
    )
    
    if not enqueued:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to enqueue retry job to Azure Service Bus",
        )
    
    return {
        "success": True,
        "job_run_id": str(new_job_run_id),
        "original_job_run_id": str(job_run_id),
        "job_definition_id": str(original_run.job_definition_id),
        "job_type": job_def.job_type,
        "status": "queued",
        "message": f"Job run {job_run_id} retried, new run {new_job_run_id} created and enqueued",
    }


# ============================================================================
# Capacity Endpoints
# ============================================================================

@router.get("/capacity", response_model=JobCapacityResponse)
async def get_capacity(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobCapacityResponse:
    """Get job capacity metrics and system health."""
    from datetime import timedelta
    
    try:
        # Get queue status (best effort). If Service Bus is scoped to a single EntityPath
        # and queue names differ, do not fail the whole capacity endpoint.
        queue_depth = 0
        oldest_age_seconds = 0
        queue_metrics: List[Dict[str, Any]] = []
        queue_names = [
            row[0]
            for row in (
                db.query(JobDefinition.default_queue_name)
                .filter(JobDefinition.default_queue_name.isnot(None))
                .distinct()
                .all()
            )
            if row and row[0]
        ]
        configured_entity_path = _extract_servicebus_entity_path(
            settings.service_bus_connection_string
        )
        if configured_entity_path:
            # When connection strings are queue-scoped, probing other queues may fail
            # with CBS auth errors. Limit probing to that queue in this mode.
            queue_names = [configured_entity_path]
        elif not queue_names:
            queue_names = ["jobs-default"]
        try:
            queue_service = JobQueueService()
            for queue_name in queue_names:
                try:
                    queue_status = queue_service.get_queue_status(queue_name)
                    active_count = int(queue_status.get("active_message_count", 0) or 0)
                    dead_letter_count = int(queue_status.get("dead_letter_count", 0) or 0)
                    queue_depth += active_count
                    oldest_age_seconds = max(
                        oldest_age_seconds,
                        int(queue_status.get("oldest_queued_job_age_seconds", 0) or 0),
                    )
                    queue_metrics.append(
                        {
                            "queue_name": queue_name,
                            "active_message_count": active_count,
                            "dead_letter_count": dead_letter_count,
                            "oldest_queued_job_age_seconds": int(
                                queue_status.get("oldest_queued_job_age_seconds", 0) or 0
                            ),
                            "probe_status": "ok",
                            "note": queue_status.get("note"),
                        }
                    )
                except Exception as queue_error:
                    logger.warning(
                        "Skipping queue status for '%s': %s",
                        queue_name,
                        str(queue_error),
                    )
                    queue_metrics.append(
                        {
                            "queue_name": queue_name,
                            "active_message_count": 0,
                            "dead_letter_count": 0,
                            "oldest_queued_job_age_seconds": 0,
                            "probe_status": "error",
                            "note": str(queue_error),
                        }
                    )
        except Exception as asb_error:
            logger.warning("Service Bus capacity probe unavailable: %s", str(asb_error))
            for queue_name in queue_names:
                queue_metrics.append(
                    {
                        "queue_name": queue_name,
                        "active_message_count": 0,
                        "dead_letter_count": 0,
                        "oldest_queued_job_age_seconds": 0,
                        "probe_status": "error",
                        "note": f"Service Bus probe unavailable: {str(asb_error)}",
                    }
                )
        
        # Calculate failure rates
        now = datetime.now(UTC)
        # Convert to timezone-naive for database comparisons (SQL Server DateTime is naive)
        now_naive = now.replace(tzinfo=None)
        one_hour_ago = now_naive - timedelta(hours=1)
        one_day_ago = now_naive - timedelta(days=1)
        
        total_runs_1h = db.query(func.count(JobRun.job_run_id)).filter(
            JobRun.created_at >= one_hour_ago
        ).scalar() or 0
        
        failed_runs_1h = db.query(func.count(JobRun.job_run_id)).filter(
            and_(
                JobRun.created_at >= one_hour_ago,
                JobRun.status == "failed"
            )
        ).scalar() or 0
        
        total_runs_24h = db.query(func.count(JobRun.job_run_id)).filter(
            JobRun.created_at >= one_day_ago
        ).scalar() or 0
        
        failed_runs_24h = db.query(func.count(JobRun.job_run_id)).filter(
            and_(
                JobRun.created_at >= one_day_ago,
                JobRun.status == "failed"
            )
        ).scalar() or 0
        
        failure_rate_1h = (failed_runs_1h / total_runs_1h * 100) if total_runs_1h > 0 else 0.0
        failure_rate_24h = (failed_runs_24h / total_runs_24h * 100) if total_runs_24h > 0 else 0.0
        
        # Get active worker count (jobs with status=running in last 5 minutes)
        five_min_ago = now_naive - timedelta(minutes=5)
        active_workers = db.query(func.count(func.distinct(JobRun.worker_instance_id))).filter(
            and_(
                JobRun.status == "running",
                JobRun.started_at_utc >= five_min_ago
            )
        ).scalar() or 0
        live_workers = await _get_live_workers_from_redis()
        worker_count = len(live_workers) if live_workers else int(active_workers)
        
        return JobCapacityResponse(
            global_max_concurrent_jobs=100,  # TODO: Store in database
            max_concurrent_per_job_type={},  # TODO: Store in database
            max_concurrent_per_queue={},  # TODO: Store in database
            queue_metrics=queue_metrics,
            rate_limit_per_minute=10,  # TODO: Store in database
            queue_depth=queue_depth,
            worker_count=worker_count,
            job_failure_rate_1h=failure_rate_1h,
            job_failure_rate_24h=failure_rate_24h,
            failed_runs_24h=failed_runs_24h,
            total_runs_24h=total_runs_24h,
            oldest_queued_job_age_seconds=oldest_age_seconds,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching capacity: {str(e)}",
               )


@router.get("/capacity/workers", response_model=WorkerCapacityResponse)
async def get_capacity_workers(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> WorkerCapacityResponse:
    """Get worker capacity metrics with per-worker load details."""
    from datetime import timedelta
    
    try:
        now = datetime.now(UTC)
        now_naive = now.replace(tzinfo=None)
        one_day_ago = now_naive - timedelta(days=1)
        five_min_ago = now_naive - timedelta(minutes=5)
        
        # Get all workers with running jobs
        running_jobs = (
            db.query(JobRun)
            .join(JobDefinition, JobDefinition.job_definition_id == JobRun.job_definition_id)
            .filter(
                JobRun.status == "running",
                JobRun.started_at_utc >= five_min_ago,
            )
            .all()
        )
        
        # Group by worker_instance_id
        worker_data: dict[str, dict] = {}
        for job_run in running_jobs:
            worker_id = job_run.worker_instance_id or "unknown"
            if worker_id not in worker_data:
                worker_data[worker_id] = {
                    "running_jobs": [],
                    "task_types": set(),
                }
            worker_data[worker_id]["running_jobs"].append(job_run)
            if job_run.job_definition:
                worker_data[worker_id]["task_types"].add(job_run.job_definition.job_type)
        
        # Get all-time stats per worker
        all_workers_query = (
            db.query(
                JobRun.worker_instance_id,
                func.count(JobRun.job_run_id).label("total_all_time"),
                func.sum(
                    case(
                        (JobRun.created_at >= one_day_ago, 1),
                        else_=0,
                    )
                ).label("total_24h"),
            )
            .filter(JobRun.worker_instance_id.isnot(None))
            .group_by(JobRun.worker_instance_id)
        )
        
        all_workers_stats = {
            row[0]: {"total_all_time": row[1] or 0, "total_24h": row[2] or 0}
            for row in all_workers_query.all()
        }
        
        # Prefer live worker presence from Redis when available.
        live_workers = await _get_live_workers_from_redis()

        # Build worker metrics
        workers: list[WorkerLoadMetrics] = []
        all_worker_ids = set(all_workers_stats.keys()) | set(worker_data.keys()) | set(live_workers.keys())
        for worker_id in sorted(all_worker_ids):
            data = worker_data.get(worker_id, {"running_jobs": [], "task_types": set()})
            heartbeat = live_workers.get(worker_id, {})

            running_count = int(
                heartbeat.get("current_running_jobs", len(data["running_jobs"])) or 0
            )
            task_types_list = sorted(
                list(heartbeat.get("running_task_types") or list(data["task_types"]))
            )
            
            stats = all_workers_stats.get(worker_id, {"total_all_time": 0, "total_24h": 0})
            
            # Calculate time under load from actual job run timestamps
            # Get all job runs for this worker in the last 24h
            worker_runs_24h = (
                db.query(JobRun)
                .filter(
                    JobRun.worker_instance_id == worker_id,
                    JobRun.created_at >= one_day_ago,
                )
                .all()
            )
            
            time_under_load_24h = 0
            for run in worker_runs_24h:
                if run.started_at_utc and run.finished_at_utc:
                    # Completed job: use actual duration
                    duration = (run.finished_at_utc - run.started_at_utc).total_seconds()
                    time_under_load_24h += max(0, duration)
                elif run.started_at_utc:
                    # Running job: use time from start to now
                    duration = (now_naive - run.started_at_utc).total_seconds()
                    time_under_load_24h += max(0, duration)
            
            # Load percentage: time under load / 24h in seconds * 100, capped at 100%
            load_total_percent_24h = min(100.0, (time_under_load_24h / 86400.0) * 100.0)
            busy = bool(heartbeat.get("status") == "busy" or running_count > 0)
            
            workers.append(
                WorkerLoadMetrics(
                    worker_instance_id=worker_id,
                    busy=busy,
                    available=not busy,
                    current_running_jobs=running_count,
                    running_task_types=task_types_list,
                    total_jobs_24h=stats["total_24h"],
                    total_jobs_all_time=stats["total_all_time"],
                    time_under_load_seconds_24h=time_under_load_24h,
                    load_total_percent_24h=load_total_percent_24h,
                )
            )
        
        # Calculate summary
        total_workers = len(all_worker_ids)
        busy_workers = sum(1 for w in workers if w.busy)
        available_workers = total_workers - busy_workers
        total_running_jobs = sum(w.current_running_jobs for w in workers)
        total_jobs_24h = sum(w.total_jobs_24h for w in workers)
        total_jobs_all_time = sum(w.total_jobs_all_time for w in workers)
        
        # Task family counts
        task_family_counts: dict[str, int] = {
            "media_upload": 0,
            "media_processing": 0,
            "scheduled": 0,
            "other": 0,
        }
        for job_run in running_jobs:
            if job_run.job_definition:
                job_type = job_run.job_definition.job_type
                if job_type.startswith("media.upload"):
                    task_family_counts["media_upload"] += 1
                elif job_type.startswith("media."):
                    task_family_counts["media_processing"] += 1
                elif job_type.startswith("workforce."):
                    task_family_counts["scheduled"] += 1
                else:
                    task_family_counts["other"] += 1

        total_time_under_load_seconds_24h = int(
            sum(worker.time_under_load_seconds_24h for worker in workers)
        )
        average_load_total_percent_24h = (
            float(sum(worker.load_total_percent_24h for worker in workers) / len(workers))
            if workers
            else 0.0
        )
        
        summary = WorkerCapacitySummary(
            total_workers=total_workers,
            busy_workers=busy_workers,
            available_workers=available_workers,
            total_running_jobs=total_running_jobs,
            total_jobs_24h=total_jobs_24h,
            total_jobs_all_time=total_jobs_all_time,
            total_time_under_load_seconds_24h=total_time_under_load_seconds_24h,
            average_load_total_percent_24h=average_load_total_percent_24h,
            task_family_counts=task_family_counts,
        )
        
        return WorkerCapacityResponse(workers=workers, summary=summary)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching worker capacity: {str(e)}",
        ) from e


@router.post("/runs/sync-dead-lettered", status_code=status.HTTP_200_OK)
async def sync_dead_lettered_runs(
    queue_name: str = Query("jobs-default", description="Queue name to check"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """
    Sync job runs that have been dead-lettered by Azure Service Bus.
    Checks the dead-letter queue and marks corresponding job runs as failed.
    """
    from datetime import datetime, UTC
    
    try:
        queue_service = JobQueueService()
        
        # Peek dead-letter queue to find job_run_ids
        dlq_messages = queue_service.peek_dead_letter_queue(queue_name, max_count=500)
        
        updated_count = 0
        not_found_count = 0
        already_final_count = 0
        
        for dlq_msg in dlq_messages:
            job_run_id_str = dlq_msg.get("job_run_id")
            if not job_run_id_str:
                continue
            
            try:
                job_run_id = UUID(job_run_id_str)
            except (ValueError, TypeError):
                continue
            
            # Find the job run
            job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
            if not job_run:
                not_found_count += 1
                continue
            
            # Only update if still in queued or running status
            if job_run.status in ("queued", "running"):
                # Mark as cancelled (dead-lettered) instead of failed
                job_run.status = "cancelled"
                job_run.error_code = "DEAD_LETTERED"
                dead_letter_reason = dlq_msg.get("dead_letter_reason", "Unknown")
                dead_letter_error = dlq_msg.get("dead_letter_error_description", "")
                job_run.error_message = f"Message dead-lettered by Azure Service Bus. Reason: {dead_letter_reason}. {dead_letter_error}".strip()
                
                # Set finished_at if not already set
                if not job_run.finished_at_utc:
                    job_run.finished_at_utc = datetime.now(UTC)
                
                updated_count += 1
            else:
                already_final_count += 1
        
        db.commit()
        
        return {
            "success": True,
            "queue_name": queue_name,
            "dead_letter_messages_checked": len(dlq_messages),
            "job_runs_updated": updated_count,
            "job_runs_not_found": not_found_count,
            "job_runs_already_final": already_final_count,
            "message": f"Synced {updated_count} job run(s) from dead-letter queue",
        }
        
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Service Bus not configured: {str(e)}",
        )
    except Exception as e:
        logger.error(f"Error syncing dead-lettered runs: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error syncing dead-lettered runs: {str(e)}",
        )


@router.put("/capacity", response_model=JobCapacityResponse)
async def update_capacity(
    request: JobCapacityResponse,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> JobCapacityResponse:
    """Update job capacity limits."""
    # TODO: Store capacity limits in database (jobs.JobCapacity table)
    # For now, just return the request (no persistence)
    return request
