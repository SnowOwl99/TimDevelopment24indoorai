"""Facilities media API schemas."""
from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


UploadSessionContextType = Literal["ticket_issue", "info_request_request", "info_request_answer"]
UploadSessionStatus = Literal["active", "completed", "aborted", "expired"]
MediaKind = Literal["image", "video", "document"]
MediaAssetStatus = Literal["uploaded", "processing", "ready", "failed"]


class UploadSessionCreateRequest(BaseModel):
    """Request to create a new upload session."""

    context_type: UploadSessionContextType
    ticket_id: Optional[UUID] = None
    info_request_id: Optional[UUID] = None
    venue_id: UUID
    file_name: str = Field(..., min_length=1, max_length=255)
    mime_type: str = Field(..., min_length=1, max_length=255)
    size_bytes: int = Field(..., gt=0)
    media_kind: MediaKind
    checksum_sha256: str = Field(..., min_length=64, max_length=64)


class UploadSessionPartResponse(BaseModel):
    """Response for a single upload part."""

    upload_part_id: UUID
    upload_session_id: UUID
    part_no: int
    size_bytes: int
    checksum_sha256: str
    created_at: datetime

    class Config:
        from_attributes = True


class UploadSessionResponse(BaseModel):
    """Response for an upload session."""

    upload_session_id: UUID
    context_type: UploadSessionContextType
    ticket_id: Optional[UUID] = None
    info_request_id: Optional[UUID] = None
    venue_id: UUID
    file_name: str
    mime_type: str
    size_bytes: int
    media_kind: MediaKind
    checksum_sha256: str
    part_size_bytes: int
    parts_expected: int
    status: UploadSessionStatus
    upload_blob_path: str
    media_asset_id: Optional[UUID] = None
    created_by_user_id: UUID
    expires_at: datetime
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    parts: list[UploadSessionPartResponse] = Field(default_factory=list)

    class Config:
        from_attributes = True


class UploadSessionCompleteRequest(BaseModel):
    """Request to complete an upload session."""

    pass  # No additional fields needed - completion is based on all parts being uploaded


class UploadSessionCompleteResponse(BaseModel):
    """Response after completing an upload session."""

    upload_session_id: UUID
    media_asset_id: UUID
    status: UploadSessionStatus
    processing_job_run_id: Optional[UUID] = None  # Set if video processing job was enqueued


class WorkerLoadMetrics(BaseModel):
    """Per-worker load metrics."""

    worker_instance_id: str
    busy: bool
    available: bool
    current_running_jobs: int
    running_task_types: list[str] = Field(default_factory=list)
    total_jobs_24h: int
    total_jobs_all_time: int
    time_under_load_seconds_24h: float
    load_total_percent_24h: float


class WorkerCapacitySummary(BaseModel):
    """Summary of worker capacity across all workers."""

    total_workers: int
    busy_workers: int
    available_workers: int
    total_running_jobs: int
    total_jobs_24h: int
    total_jobs_all_time: int
    total_time_under_load_seconds_24h: float = 0.0
    average_load_total_percent_24h: float = 0.0
    task_family_counts: dict[str, int] = Field(default_factory=dict)  # e.g., {"scheduled": 5, "media": 2, "other": 10}


class WorkerCapacityResponse(BaseModel):
    """Response for worker capacity monitoring."""

    workers: list[WorkerLoadMetrics]
    summary: WorkerCapacitySummary
