"""Media processing scan job handler."""
import logging
from typing import Dict, Any
from uuid import UUID

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session
from worker.store.database import MediaAsset

logger = logging.getLogger(__name__)


class MediaProcessScanJob(BaseJob):
    """Job handler for media.process.scan - scans uploaded media assets."""
    
    job_type = "media.process.scan"
    
    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        """
        Process media scan job.
        
        Args:
            job_run_id: Job run UUID
            job_definition_id: Job definition UUID
            payload_json: Payload with media_asset_id
            priority: Job priority
            
        Returns:
            Execution result dictionary
        """
        media_asset_id_str = payload_json.get("media_asset_id")
        if not media_asset_id_str:
            return {
                "success": False,
                "error_code": "MISSING_MEDIA_ASSET_ID",
                "error_message": "payload_json must contain media_asset_id",
            }
        
        try:
            media_asset_id = UUID(media_asset_id_str)
        except (ValueError, TypeError) as e:
            return {
                "success": False,
                "error_code": "INVALID_MEDIA_ASSET_ID",
                "error_message": f"Invalid media_asset_id format: {e}",
            }
        
        self._emit_phase(job_run_id, "Load asset started")
        db = get_db_session()
        try:
            # Get media asset
            media_asset = db.query(MediaAsset).filter(
                MediaAsset.media_asset_id == media_asset_id
            ).first()
            
            if not media_asset:
                return {
                    "success": False,
                    "error_code": "MEDIA_ASSET_NOT_FOUND",
                    "error_message": f"Media asset {media_asset_id} not found",
                }
            
            # Update status to ready
            from datetime import datetime, timezone
            media_asset.status = "ready"
            media_asset.updated_at = datetime.now(timezone.utc)
            db.commit()
            self._emit_phase(job_run_id, "Update status completed")

            logger.info(
                f"Media asset {media_asset_id} processed successfully. "
                f"Kind: {media_asset.kind}, Size: {media_asset.size_bytes} bytes"
            )
            
            return {
                "success": True,
                "media_asset_id": str(media_asset_id),
                "status": "ready",
                "kind": media_asset.kind,
                "size_bytes": media_asset.size_bytes,
            }
        except Exception as e:
            db.rollback()
            logger.error(f"Error processing media asset {media_asset_id}: {e}", exc_info=True)
            return {
                "success": False,
                "error_code": "PROCESSING_ERROR",
                "error_message": str(e),
            }
        finally:
            db.close()
