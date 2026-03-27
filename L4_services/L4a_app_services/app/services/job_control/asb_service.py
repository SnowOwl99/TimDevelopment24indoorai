"""
Service for managing jobs via Azure Service Bus.
Wraps ServiceBusAdminService with business logic.
"""

import logging
from typing import Optional, List, Dict, Any
from uuid import UUID
from datetime import datetime

from app.integrations.servicebus import ServiceBusAdminService
from app.core.config import settings

logger = logging.getLogger(__name__)


class JobQueueService:
    """Service for managing job queues via Azure Service Bus."""

    def __init__(self):
        """Initialize with ASB connection from settings."""
        if not settings.service_bus_connection_string:
            raise ValueError("SERVICE_BUS_CONNECTION_STRING is not configured")
        
        self.asb_service = ServiceBusAdminService(settings.service_bus_connection_string)

    def peek_queue(
        self,
        queue_name: str,
        max_count: int = 10,
    ) -> List[Dict[str, Any]]:
        """
        Peek messages in a queue.
        
        Args:
            queue_name: Queue name
            max_count: Maximum number of messages to peek
            
        Returns:
            List of message dictionaries
        """
        return self.asb_service.peek_messages(queue_name, max_count=max_count)

    def get_queue_status(self, queue_name: str) -> Dict[str, Any]:
        """
        Get queue status (depth, dead-letter count, etc.).
        
        Args:
            queue_name: Queue name
            
        Returns:
            Dictionary with queue status
        """
        return self.asb_service.get_queue_properties(queue_name)

    def peek_dead_letter_queue(
        self,
        queue_name: str,
        max_count: int = 100,
    ) -> List[Dict[str, Any]]:
        """
        Peek messages from the dead-letter queue.
        
        Args:
            queue_name: Queue name
            max_count: Maximum number of messages to peek
            
        Returns:
            List of message dictionaries with job_run_id if available
        """
        return self.asb_service.peek_dead_letter_queue(queue_name, max_count=max_count)

    def cancel_job(
        self,
        queue_name: str,
        job_run_id: Optional[UUID] = None,
        correlation_id: Optional[str] = None,
    ) -> bool:
        """
        Cancel a job by removing it from the queue.
        
        Args:
            queue_name: Queue name
            job_run_id: Job run ID to cancel
            correlation_id: Correlation ID to cancel
            
        Returns:
            True if job was cancelled, False if not found
        """
        return self.asb_service.cancel_job_message(
            queue_name=queue_name,
            job_run_id=job_run_id,
            correlation_id=correlation_id,
        )

    def remove_job(
        self,
        queue_name: str,
        job_run_id: Optional[UUID] = None,
        correlation_id: Optional[str] = None,
        dead_letter: bool = False,
    ) -> bool:
        """
        Remove a job from the queue (delete or move to dead-letter).
        
        Args:
            queue_name: Queue name
            job_run_id: Job run ID to remove
            correlation_id: Correlation ID to remove
            dead_letter: If True, move to dead-letter; if False, delete
            
        Returns:
            True if job was removed, False if not found
        """
        return self.asb_service.remove_job_message(
            queue_name=queue_name,
            job_run_id=job_run_id,
            correlation_id=correlation_id,
            dead_letter=dead_letter,
        )

    def re_enqueue_job(
        self,
        queue_name: str,
        job_run_id: UUID,
        job_definition_id: UUID,
        job_type: str,
        payload_json: Optional[str] = None,
        priority: int = 0,
        scheduled_for_utc: Optional[datetime] = None,
        job_schedule_id: Optional[UUID] = None,
    ) -> bool:
        """
        Re-enqueue a job.
        
        Args:
            queue_name: Queue name
            job_run_id: Job run ID
            job_definition_id: Job definition ID
            job_type: Job type
            payload_json: Optional payload
            priority: Job priority
            scheduled_for_utc: Optional scheduled time
            job_schedule_id: Optional schedule ID
            
        Returns:
            True if job was enqueued
        """
        return self.asb_service.re_enqueue_job(
            queue_name=queue_name,
            job_run_id=job_run_id,
            job_definition_id=job_definition_id,
            job_type=job_type,
            payload_json=payload_json,
            priority=priority,
            scheduled_for_utc=scheduled_for_utc,
            job_schedule_id=job_schedule_id,
        )

