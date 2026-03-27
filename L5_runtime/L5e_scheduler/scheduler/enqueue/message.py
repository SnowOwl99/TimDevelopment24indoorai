"""
Message formatting for Azure Service Bus job messages.
"""

from datetime import datetime
from typing import Optional, Dict, Any
from uuid import UUID
import json
import logging

logger = logging.getLogger(__name__)


def format_job_message(
    job_run_id: UUID,
    job_definition_id: UUID,
    job_type: str,
    payload_json: Optional[str] = None,
    priority: int = 0,
    queue_name: str = "jobs-default",
    scheduled_for_utc: Optional[datetime] = None,
    job_schedule_id: Optional[UUID] = None,
) -> Dict[str, Any]:
    """
    Format a job message for Azure Service Bus.
    
    Args:
        job_run_id: Job run UUID
        job_definition_id: Job definition UUID
        job_type: Job type string (e.g., "nostradamus.sync.employees")
        payload_json: Optional payload JSON string
        priority: Job priority
        queue_name: Target queue name
        scheduled_for_utc: When the job was scheduled to run
        job_schedule_id: Schedule UUID (if triggered by schedule)
        
    Returns:
        Dictionary ready for JSON serialization
    """
    message = {
        "job_run_id": str(job_run_id),
        "job_definition_id": str(job_definition_id),
        "job_type": job_type,
        "priority": priority,
        "queue_name": queue_name,
        "triggered_by": "schedule",
    }
    
    if payload_json:
        try:
            # Parse and re-serialize to validate JSON
            payload_dict = json.loads(payload_json)
            message["payload_json"] = payload_dict
        except json.JSONDecodeError as e:
            logger.warning(f"Invalid payload JSON for job run {job_run_id}: {e}")
            message["payload_json"] = None
    
    if scheduled_for_utc:
        message["scheduled_for_utc"] = scheduled_for_utc.isoformat() + "Z"
    
    if job_schedule_id:
        message["job_schedule_id"] = str(job_schedule_id)
    
    return message

