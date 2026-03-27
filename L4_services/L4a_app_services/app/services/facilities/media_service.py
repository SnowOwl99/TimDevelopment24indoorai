"""Facilities media service for chunked uploads and media asset management."""
import base64
import hashlib
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID, uuid4

from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func

from app.core.config import settings
from app.integrations.blob_storage import get_blob_storage_service
from app.models.database.facilities_media import MediaAsset, UploadSession, UploadPart
from app.models.database.job_control import JobDefinition, JobRun
from app.models.schemas.facilities_media import (
    UploadSessionCreateRequest,
    UploadSessionResponse,
    UploadSessionPartResponse,
    UploadSessionCompleteResponse,
)
from app.services.job_control.asb_service import JobQueueService

logger = logging.getLogger(__name__)


class FacilitiesMediaService:
    """Service for managing facilities media uploads and assets."""

    @staticmethod
    def _as_utc_aware(dt: datetime) -> datetime:
        """Normalize DB datetimes so timezone comparisons are always safe."""
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)

    @staticmethod
    def _compute_block_id(part_no: int) -> str:
        """Generate deterministic base64-encoded block ID from part number."""
        # Use fixed-width encoding: pad part_no to 8 bytes, base64 encode
        part_bytes = part_no.to_bytes(8, byteorder="big", signed=False)
        return base64.b64encode(part_bytes).decode("ascii")

    @staticmethod
    def _compute_sha256(content: bytes) -> str:
        """Compute SHA256 checksum of content."""
        return hashlib.sha256(content).hexdigest()

    @staticmethod
    def _validate_size_by_kind(size_bytes: int, media_kind: str) -> None:
        """Validate file size against media kind limits."""
        max_sizes = {
            "image": settings.l5f_media_max_image_bytes,
            "video": settings.l5f_media_max_video_bytes,
            "document": settings.l5f_media_max_document_bytes,
        }
        max_size = max_sizes.get(media_kind)
        if max_size is None:
            raise ValueError(f"Unknown media_kind: {media_kind}")
        if size_bytes > max_size:
            raise ValueError(
                f"File size {size_bytes} exceeds maximum for {media_kind}: {max_size}"
            )

    @staticmethod
    def create_upload_session(
        db: Session,
        body: UploadSessionCreateRequest,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> UploadSessionResponse:
        """Create a new upload session for chunked upload."""
        if body.venue_id not in accessible_venue_ids:
            raise ValueError("Venue not in accessible venue scope")

        FacilitiesMediaService._validate_size_by_kind(body.size_bytes, body.media_kind)

        part_size_bytes = settings.l5f_media_upload_part_size_bytes
        parts_expected = (body.size_bytes + part_size_bytes - 1) // part_size_bytes

        if parts_expected > settings.l5f_media_upload_max_parts:
            raise ValueError(
                f"File requires {parts_expected} parts, exceeds maximum {settings.l5f_media_upload_max_parts}"
            )

        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=settings.l5f_media_upload_session_ttl_minutes
        )

        upload_blob_path = f"media/uploads/{uuid4()}/{body.file_name}"

        session = UploadSession(
            context_type=body.context_type,
            ticket_id=body.ticket_id,
            info_request_id=body.info_request_id,
            venue_id=body.venue_id,
            file_name=body.file_name,
            mime_type=body.mime_type,
            size_bytes=body.size_bytes,
            media_kind=body.media_kind,
            checksum_sha256=body.checksum_sha256,
            part_size_bytes=part_size_bytes,
            parts_expected=parts_expected,
            status="active",
            upload_blob_path=upload_blob_path,
            created_by_user_id=acting_user_id,
            expires_at=expires_at,
        )
        db.add(session)
        db.flush()
        # Persist session so subsequent /parts requests can resolve it.
        db.commit()
        db.refresh(session)

        return UploadSessionResponse.model_validate(session)

    @staticmethod
    def get_upload_session(
        db: Session,
        upload_session_id: UUID,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> UploadSessionResponse:
        """Get an upload session by ID."""
        session = (
            db.query(UploadSession)
            .options(joinedload(UploadSession.parts))
            .filter(UploadSession.upload_session_id == upload_session_id)
            .first()
        )
        if not session:
            raise ValueError("Upload session not found")

        if session.venue_id not in accessible_venue_ids:
            raise ValueError("Upload session venue not in accessible scope")

        if session.created_by_user_id != acting_user_id:
            raise ValueError("Upload session created by different user")

        parts_response = [
            UploadSessionPartResponse.model_validate(part) for part in session.parts
        ]

        response = UploadSessionResponse.model_validate(session)
        response.parts = parts_response
        return response

    @staticmethod
    def upload_part(
        db: Session,
        upload_session_id: UUID,
        part_no: int,
        content_bytes: bytes,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
        checksum_sha256: Optional[str] = None,
    ) -> UploadSessionPartResponse:
        """Upload a single part of a chunked upload."""
        session = (
            db.query(UploadSession)
            .filter(UploadSession.upload_session_id == upload_session_id)
            .first()
        )
        if not session:
            raise ValueError("Upload session not found")

        if session.venue_id not in accessible_venue_ids:
            raise ValueError("Upload session venue not in accessible scope")

        if session.created_by_user_id != acting_user_id:
            raise ValueError("Upload session created by different user")

        if session.status != "active":
            raise ValueError(f"Upload session is not active (status: {session.status})")

        # Check expiration
        now = datetime.now(timezone.utc)
        if FacilitiesMediaService._as_utc_aware(session.expires_at) < now:
            session.status = "expired"
            db.commit()
            raise ValueError("Upload session has expired")

        if part_no < 0 or part_no >= session.parts_expected:
            raise ValueError(
                f"Part number {part_no} out of range (expected 0-{session.parts_expected - 1})"
            )

        computed_checksum = FacilitiesMediaService._compute_sha256(content_bytes)
        if checksum_sha256 and checksum_sha256.lower() != computed_checksum.lower():
            raise ValueError("Checksum mismatch")

        block_id = FacilitiesMediaService._compute_block_id(part_no)
        blob_path = f"{session.upload_blob_path}.part{part_no:06d}"

        blob_service = get_blob_storage_service(required=True)
        blob_service.stage_block(blob_path=session.upload_blob_path, block_id=block_id, content=content_bytes)

        # Upsert part record (idempotent)
        existing_part = (
            db.query(UploadPart)
            .filter(
                UploadPart.upload_session_id == upload_session_id,
                UploadPart.part_no == part_no,
            )
            .first()
        )

        if existing_part:
            existing_part.size_bytes = len(content_bytes)
            existing_part.checksum_sha256 = computed_checksum
            existing_part.blob_path = blob_path
            existing_part.block_id = block_id
            db.flush()
            db.commit()
            db.refresh(existing_part)
            return UploadSessionPartResponse.model_validate(existing_part)
        else:
            part = UploadPart(
                upload_session_id=upload_session_id,
                part_no=part_no,
                blob_path=blob_path,
                block_id=block_id,
                size_bytes=len(content_bytes),
                checksum_sha256=computed_checksum,
            )
            db.add(part)
            db.flush()
            db.commit()
            db.refresh(part)
            return UploadSessionPartResponse.model_validate(part)

    @staticmethod
    def complete_upload_session(
        db: Session,
        upload_session_id: UUID,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> UploadSessionCompleteResponse:
        """Complete an upload session by committing blocks and creating media asset."""
        session = (
            db.query(UploadSession)
            .options(joinedload(UploadSession.parts))
            .filter(UploadSession.upload_session_id == upload_session_id)
            .first()
        )
        if not session:
            raise ValueError("Upload session not found")

        if session.venue_id not in accessible_venue_ids:
            raise ValueError("Upload session venue not in accessible scope")

        if session.created_by_user_id != acting_user_id:
            raise ValueError("Upload session created by different user")

        if session.status != "active":
            raise ValueError(f"Upload session is not active (status: {session.status})")

        # Check expiration
        now = datetime.now(timezone.utc)
        if FacilitiesMediaService._as_utc_aware(session.expires_at) < now:
            session.status = "expired"
            db.commit()
            raise ValueError("Upload session has expired")

        # Verify all expected parts exist
        parts_by_no = {part.part_no: part for part in session.parts}
        missing_parts = [
            i for i in range(session.parts_expected) if i not in parts_by_no
        ]
        if missing_parts:
            raise ValueError(f"Missing parts: {missing_parts}")

        # Sort parts by part_no and collect block IDs
        sorted_parts = sorted(parts_by_no.values(), key=lambda p: p.part_no)
        block_ids = [part.block_id for part in sorted_parts]

        # Commit blocks to blob
        blob_service = get_blob_storage_service(required=True)
        blob_service.commit_block_list(
            blob_path=session.upload_blob_path,
            block_ids=block_ids,
            content_type=session.mime_type,
        )

        # Create MediaAsset (unlinked state - will be linked when attached to ticket/info-request)
        media_asset = MediaAsset(
            owner_type="unlinked",
            owner_id=None,
            venue_id=session.venue_id,
            kind=session.media_kind,
            mime_type=session.mime_type,
            file_name=session.file_name,
            size_bytes=session.size_bytes,
            checksum_sha256=session.checksum_sha256,
            original_blob_path=session.upload_blob_path,
            status="uploaded",
            created_by_user_id=acting_user_id,
        )
        db.add(media_asset)
        db.flush()

        processing_job_run_id = None

        # For video, enqueue processing job if definition exists and is enabled
        if session.media_kind == "video":
            job_def = (
                db.query(JobDefinition)
                .filter(
                    JobDefinition.job_type == "media.process.scan",
                    JobDefinition.is_enabled == True,  # noqa: E712
                )
                .first()
            )

            if job_def:
                try:
                    job_run_id = uuid4()
                    now_utc = datetime.now(timezone.utc)
                    payload_json_str = f'{{"media_asset_id": "{media_asset.media_asset_id}"}}'
                    job_run = JobRun(
                        job_run_id=job_run_id,
                        job_definition_id=job_def.job_definition_id,
                        triggered_by="system",
                        triggered_by_user_id=None,
                        status="queued",
                        attempt=1,
                        priority=job_def.default_priority,
                        payload_json=payload_json_str,
                        correlation_id=str(job_run_id),
                        enqueued_at_utc=None,  # Will be set after successful enqueue
                        created_at=now_utc,
                        updated_at=now_utc,
                    )
                    db.add(job_run)
                    db.flush()

                    queue_service = JobQueueService()
                    enqueued = queue_service.re_enqueue_job(
                        queue_name=job_def.default_queue_name,
                        job_run_id=job_run.job_run_id,
                        job_definition_id=job_def.job_definition_id,
                        job_type=job_def.job_type,
                        payload_json=payload_json_str,
                        priority=job_run.priority,
                    )

                    if enqueued:
                        job_run.enqueued_at_utc = datetime.now(timezone.utc)
                        media_asset.status = "processing"
                        media_asset.processing_job_run_id = job_run.job_run_id
                        processing_job_run_id = job_run.job_run_id
                        db.flush()
                    else:
                        logger.warning(
                            f"Failed to enqueue processing job for media asset {media_asset.media_asset_id}"
                        )
                        # Keep status as 'uploaded' - don't break completion
                        # JobRun remains in queued state but wasn't actually enqueued
                except Exception as e:
                    logger.exception(
                        f"Error enqueueing processing job for media asset {media_asset.media_asset_id}: {e}"
                    )
                    # Keep status as 'uploaded' - don't break completion

        # Update session
        session.status = "completed"
        session.media_asset_id = media_asset.media_asset_id
        session.completed_at = datetime.now(timezone.utc)
        db.commit()

        return UploadSessionCompleteResponse(
            upload_session_id=session.upload_session_id,
            media_asset_id=media_asset.media_asset_id,
            status="completed",
            processing_job_run_id=processing_job_run_id,
        )

    @staticmethod
    def abort_upload_session(
        db: Session,
        upload_session_id: UUID,
        acting_user_id: UUID,
        accessible_venue_ids: list[UUID],
    ) -> None:
        """Abort an upload session and clean up temporary blob."""
        session = (
            db.query(UploadSession)
            .filter(UploadSession.upload_session_id == upload_session_id)
            .first()
        )
        if not session:
            raise ValueError("Upload session not found")

        if session.venue_id not in accessible_venue_ids:
            raise ValueError("Upload session venue not in accessible scope")

        if session.created_by_user_id != acting_user_id:
            raise ValueError("Upload session created by different user")

        if session.status not in ("active", "aborted"):
            raise ValueError(f"Cannot abort session with status: {session.status}")

        # Delete temporary blob if it exists
        if session.upload_blob_path:
            try:
                blob_service = get_blob_storage_service(required=False)
                if blob_service:
                    blob_service.delete_blob(session.upload_blob_path)
            except Exception as e:
                logger.warning(f"Failed to delete blob {session.upload_blob_path}: {e}")

        session.status = "aborted"
        db.commit()
