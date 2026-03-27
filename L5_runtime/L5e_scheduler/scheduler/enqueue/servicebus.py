"""
Azure Service Bus client and enqueueing logic.

Security Note: L5e Scheduler only requires "Send" permissions on ASB.
It does NOT need "Listen" (consumption) or "Manage" (administration) permissions.
This follows the least-privilege security principle.
- L5d Workers: "Listen" permission (consume messages)
- L4a Admin Dashboard: "Manage" permission (monitor queue, dead-letter, etc.)
- L5e Scheduler: "Send" permission only (enqueue messages)
"""

from typing import Optional, Dict, Any
from uuid import UUID
from datetime import datetime
import logging
from azure.servicebus import ServiceBusClient, ServiceBusMessage

# Import ServiceBusError - location varies by azure-servicebus version
try:
    from azure.servicebus.exceptions import ServiceBusError
except ImportError:
    try:
        from azure.core.exceptions import ServiceBusError
    except ImportError:
        # Fallback: use generic Exception if ServiceBusError not found
        # This shouldn't happen with azure-servicebus>=7.11, but handle gracefully
        ServiceBusError = Exception

from .message import format_job_message

logger = logging.getLogger(__name__)

# Global client cache
_servicebus_client: Optional[ServiceBusClient] = None


def get_servicebus_client(connection_string: str) -> ServiceBusClient:
    """
    Get or create Azure Service Bus client.
    
    Args:
        connection_string: ASB connection string
        
    Returns:
        ServiceBusClient instance
    """
    global _servicebus_client
    
    if _servicebus_client is None:
        _servicebus_client = ServiceBusClient.from_connection_string(connection_string)
        logger.info("Azure Service Bus client initialized")
    
    return _servicebus_client


def enqueue_job_run(
    connection_string: str,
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
    Enqueue a job run message to Azure Service Bus.
    
    Args:
        connection_string: ASB connection string
        queue_name: Target queue name
        job_run_id: Job run UUID
        job_definition_id: Job definition UUID
        job_type: Job type string
        payload_json: Optional payload JSON string
        priority: Job priority
        scheduled_for_utc: When the job was scheduled to run
        job_schedule_id: Schedule UUID
        
    Returns:
        True if successful, False otherwise
    """
    try:
        client = get_servicebus_client(connection_string)
        sender = client.get_queue_sender(queue_name=queue_name)
        
        # Format message
        message_dict = format_job_message(
            job_run_id=job_run_id,
            job_definition_id=job_definition_id,
            job_type=job_type,
            payload_json=payload_json,
            priority=priority,
            queue_name=queue_name,
            scheduled_for_utc=scheduled_for_utc,
            job_schedule_id=job_schedule_id,
        )
        
        # Create Service Bus message
        import json
        from datetime import timedelta
        message_body = json.dumps(message_dict)
        
        # Set a reasonable TTL (30 days) for job messages to prevent premature expiration
        # Job messages should persist until processed, not expire due to TTL
        # Using 30 days instead of 365 to avoid Azure Service Bus SDK conversion issues
        message_ttl = timedelta(days=30)
        
        message = ServiceBusMessage(
            body=message_body.encode('utf-8'),
            content_type="application/json",
            time_to_live=message_ttl,  # Prevent premature expiration
        )
        
        # Set message properties
        message.application_properties = {
            "job_run_id": str(job_run_id),
            "job_type": job_type,
            "priority": priority,
        }
        
        # Send message
        with sender:
            sender.send_messages(message)
        
        logger.info(f"Enqueued job run {job_run_id} to queue {queue_name}")
        return True
        
    except ServiceBusError as e:
        logger.error(f"Failed to enqueue job run {job_run_id}: {e}")
        return False
    except Exception as e:
        logger.error(f"Unexpected error enqueueing job run {job_run_id}: {e}")
        return False

