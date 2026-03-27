"""
Azure Service Bus integration for job queue management.
Provides admin operations: cancel, remove, re-enqueue, and peek messages.
Requires Manage permission on the ASB connection string.
"""

import json
import logging
from typing import Optional, List, Dict, Any
from uuid import UUID
from datetime import datetime

from azure.servicebus import ServiceBusClient, ServiceBusReceiver, ServiceBusSender
from azure.servicebus.exceptions import ServiceBusError
from azure.servicebus._common.message import ServiceBusMessage

logger = logging.getLogger(__name__)


class ServiceBusAdminService:
    """Service for managing Azure Service Bus queues (admin operations)."""

    def __init__(self, connection_string: str):
        """
        Initialize Service Bus admin client.
        
        Args:
            connection_string: ASB connection string with Manage permission
        """
        if not connection_string:
            raise ValueError("Service Bus connection string is required")

        # Use namespace-level client: strip EntityPath if present so admin operations
        # can target multiple queues safely.
        normalized = connection_string
        self.configured_entity_path: Optional[str] = None
        if ";EntityPath=" in connection_string:
            parts = connection_string.split(";EntityPath=")
            normalized = parts[0]
            if len(parts) > 1:
                configured_entity_path = parts[1].split(";")[0]
                self.configured_entity_path = configured_entity_path
                logger.warning(
                    "SERVICE_BUS_CONNECTION_STRING contains EntityPath=%s; using namespace-level connection for multi-queue admin operations.",
                    configured_entity_path,
                )

        self.client = ServiceBusClient.from_connection_string(normalized)
        logger.info("Azure Service Bus admin client initialized")

    def peek_messages(
        self,
        queue_name: str,
        max_count: int = 10,
        sequence_number: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """
        Peek messages from a queue without removing them.
        
        Args:
            queue_name: Name of the queue
            max_count: Maximum number of messages to peek
            sequence_number: Optional sequence number to start from
            
        Returns:
            List of message dictionaries with metadata
        """
        try:
            receiver = self.client.get_queue_receiver(
                queue_name=queue_name,
                max_wait_time=1,  # Short wait time for peek
            )
            
            messages = receiver.peek_messages(max_message_count=max_count, sequence_number=sequence_number)
            
            result = []
            for msg in messages:
                try:
                    body = json.loads(str(msg)) if msg.body else {}
                except (json.JSONDecodeError, AttributeError):
                    body = {"raw": str(msg.body) if msg.body else ""}
                
                result.append({
                    "sequence_number": msg.sequence_number,
                    "enqueued_time_utc": msg.enqueued_time_utc.isoformat() if msg.enqueued_time_utc else None,
                    "message_id": msg.message_id,
                    "correlation_id": msg.correlation_id,
                    "content_type": msg.content_type,
                    "subject": msg.subject,
                    "reply_to": msg.reply_to,
                    "body": body,
                    "application_properties": dict(msg.application_properties) if msg.application_properties else {},
                })
            
            receiver.close()
            return result
            
        except ServiceBusError as e:
            logger.error(f"Error peeking messages from queue {queue_name}: {e}")
            raise

    def peek_dead_letter_queue(
        self,
        queue_name: str,
        max_count: int = 100,
    ) -> List[Dict[str, Any]]:
        """
        Peek messages from the dead-letter queue.
        
        Args:
            queue_name: Name of the queue
            max_count: Maximum number of messages to peek
            
        Returns:
            List of message dictionaries with job_run_id if available
        """
        try:
            dlq_receiver = self.client.get_queue_receiver(
                queue_name=queue_name,
                sub_queue="deadletter",
                max_wait_time=1,
            )
            
            messages = dlq_receiver.peek_messages(max_message_count=max_count)
            
            result = []
            for msg in messages:
                try:
                    # Try to extract job_run_id from application properties
                    job_run_id = None
                    if msg.application_properties:
                        # Handle both string and byte keys
                        job_run_id = msg.application_properties.get("job_run_id") or msg.application_properties.get(b"job_run_id")
                        if isinstance(job_run_id, bytes):
                            job_run_id = job_run_id.decode('utf-8')
                    
                    # Also try to parse from body
                    if not job_run_id and msg.body:
                        try:
                            if isinstance(msg.body, bytes):
                                body_str = msg.body.decode('utf-8')
                            else:
                                body_str = str(msg.body)
                            body_dict = json.loads(body_str)
                            job_run_id = body_dict.get("job_run_id")
                        except (json.JSONDecodeError, AttributeError, TypeError):
                            pass
                    
                    result.append({
                        "message_id": msg.message_id,
                        "correlation_id": msg.correlation_id,
                        "job_run_id": job_run_id,
                        "enqueued_time_utc": msg.enqueued_time_utc.isoformat() if msg.enqueued_time_utc else None,
                        "dead_letter_reason": getattr(msg, 'dead_letter_reason', None),
                        "dead_letter_error_description": getattr(msg, 'dead_letter_error_description', None),
                    })
                except Exception as e:
                    logger.warning(f"Error processing dead-letter message {msg.message_id}: {e}")
                    continue
            
            dlq_receiver.close()
            return result
            
        except ServiceBusError as e:
            logger.error(f"Error peeking dead-letter queue for {queue_name}: {e}")
            raise

    def get_queue_properties(self, queue_name: str) -> Dict[str, Any]:
        """
        Get queue properties (depth, active messages, dead-letter count, etc.).
        
        Args:
            queue_name: Name of the queue
            
        Returns:
            Dictionary with queue properties
        """
        try:
            # Note: Full queue properties require Service Bus Management API
            # For now, we'll use receiver to get basic info
            receiver = self.client.get_queue_receiver(
                queue_name=queue_name,
                max_wait_time=1,
            )
            
            # Peek to get message count estimate
            messages = receiver.peek_messages(max_message_count=100)
            message_count = len(messages)
            oldest_age_seconds = 0
            if messages:
                now_utc = datetime.utcnow()
                enqueued_times = [m.enqueued_time_utc for m in messages if getattr(m, "enqueued_time_utc", None)]
                if enqueued_times:
                    oldest_enqueued = min(enqueued_times)
                    # Convert timezone-aware datetime to naive UTC for subtraction
                    if oldest_enqueued.tzinfo is not None:
                        oldest_enqueued = oldest_enqueued.replace(tzinfo=None)
                    age = now_utc - oldest_enqueued
                    oldest_age_seconds = max(0, int(age.total_seconds()))
            
            # Try to get dead-letter count
            dlq_receiver = self.client.get_queue_receiver(
                queue_name=queue_name,
                sub_queue="deadletter",
                max_wait_time=1,
            )
            dlq_messages = dlq_receiver.peek_messages(max_message_count=100)
            dlq_count = len(dlq_messages)
            
            receiver.close()
            dlq_receiver.close()
            
            return {
                "queue_name": queue_name,
                "active_message_count": message_count,  # Approximate
                "dead_letter_count": dlq_count,  # Approximate
                "oldest_queued_job_age_seconds": oldest_age_seconds,
                "note": "Counts are approximate based on peek (max 100 messages)",
            }
            
        except ServiceBusError as e:
            logger.error(f"Error getting queue properties for {queue_name}: {e}")
            raise

    def cancel_job_message(
        self,
        queue_name: str,
        message_id: Optional[str] = None,
        correlation_id: Optional[str] = None,
        job_run_id: Optional[UUID] = None,
    ) -> bool:
        """
        Cancel a job by removing its message from the queue.
        Searches by message_id, correlation_id, or job_run_id in message properties.
        
        Note: This can only cancel messages that are in the queue and not currently locked.
        If a message is being processed (locked by a worker), it cannot be cancelled this way.
        The worker would need to check for cancellation status and stop processing.
        
        Args:
            queue_name: Name of the queue
            message_id: Optional message ID to match
            correlation_id: Optional correlation ID to match
            job_run_id: Optional job run ID to match (in application properties)
            
        Returns:
            True if message was found and removed, False otherwise
        """
        try:
            receiver = self.client.get_queue_receiver(
                queue_name=queue_name,
                max_wait_time=5,
            )
            
            # Try multiple batches to find the message (up to 500 messages total)
            max_batches = 5
            batch_size = 100
            
            for batch_num in range(max_batches):
                # Receive messages and check each one
                messages = receiver.receive_messages(max_message_count=batch_size, max_wait_time=5)
                
                if not messages:
                    # No more messages in queue
                    break
                
                for msg in messages:
                    match = False
                    
                    # Check message_id
                    if message_id and msg.message_id == message_id:
                        match = True
                    # Check correlation_id
                    elif correlation_id and msg.correlation_id == correlation_id:
                        match = True
                    # Check job_run_id in application properties (handle both string and byte keys)
                    elif job_run_id and msg.application_properties:
                        msg_job_run_id = msg.application_properties.get("job_run_id") or msg.application_properties.get(b"job_run_id")
                        # Handle byte values
                        if isinstance(msg_job_run_id, bytes):
                            msg_job_run_id = msg_job_run_id.decode('utf-8')
                        if msg_job_run_id and str(msg_job_run_id) == str(job_run_id):
                            match = True
                    
                    if match:
                        # Dead-letter the message (instead of completing) so it's preserved for inspection
                        try:
                            # Try dead_letter_message method (newer SDK)
                            if hasattr(receiver, 'dead_letter_message'):
                                receiver.dead_letter_message(
                                    msg,
                                    reason="AdminCancelled",
                                    error_description=f"Job cancelled by admin (job_run_id: {job_run_id})"
                                )
                            # Fallback to dead_letter method (older SDK)
                            elif hasattr(receiver, 'dead_letter'):
                                receiver.dead_letter(msg, reason="AdminCancelled")
                            else:
                                # If neither method exists, complete the message as fallback
                                logger.warning(f"Dead-letter methods not available, completing message instead")
                                receiver.complete_message(msg)
                        except Exception as e:
                            logger.error(f"Failed to dead-letter message: {e}, completing instead")
                            receiver.complete_message(msg)
                        
                        logger.info(f"Cancelled and dead-lettered job message: message_id={msg.message_id}, job_run_id={job_run_id}")
                        # Abandon remaining messages in this batch
                        for remaining_msg in messages:
                            if remaining_msg != msg:
                                receiver.abandon_message(remaining_msg)
                        receiver.close()
                        return True
                    else:
                        # Abandon (put back) messages that don't match
                        receiver.abandon_message(msg)
            
            receiver.close()
            logger.warning(f"Job message not found in queue {queue_name} (searched up to {max_batches * batch_size} messages). "
                          f"It may be currently being processed, already completed, or in dead-letter queue.")
            return False
            
        except ServiceBusError as e:
            logger.error(f"Error cancelling job message: {e}")
            raise

    def remove_job_message(
        self,
        queue_name: str,
        message_id: Optional[str] = None,
        correlation_id: Optional[str] = None,
        job_run_id: Optional[UUID] = None,
        dead_letter: bool = False,
    ) -> bool:
        """
        Remove a job message from the queue (cancel or move to dead-letter).
        
        Args:
            queue_name: Name of the queue
            message_id: Optional message ID to match
            correlation_id: Optional correlation ID to match
            job_run_id: Optional job run ID to match
            dead_letter: If True, move to dead-letter queue; if False, delete
            
        Returns:
            True if message was found and removed, False otherwise
        """
        try:
            receiver = self.client.get_queue_receiver(
                queue_name=queue_name,
                max_wait_time=5,
            )
            
            messages = receiver.receive_messages(max_message_count=100, max_wait_time=5)
            
            for msg in messages:
                match = False
                
                if message_id and msg.message_id == message_id:
                    match = True
                elif correlation_id and msg.correlation_id == correlation_id:
                    match = True
                elif job_run_id and msg.application_properties:
                    # Handle both string and byte keys
                    msg_job_run_id = msg.application_properties.get("job_run_id") or msg.application_properties.get(b"job_run_id")
                    # Handle byte values
                    if isinstance(msg_job_run_id, bytes):
                        msg_job_run_id = msg_job_run_id.decode('utf-8')
                    if msg_job_run_id and str(msg_job_run_id) == str(job_run_id):
                        match = True
                
                if match:
                    if dead_letter:
                        receiver.dead_letter_message(msg, reason="Admin removal")
                        logger.info(f"Moved job message to dead-letter: message_id={msg.message_id}")
                    else:
                        receiver.complete_message(msg)
                        logger.info(f"Removed job message: message_id={msg.message_id}")
                    
                    receiver.close()
                    return True
                else:
                    receiver.abandon_message(msg)
            
            receiver.close()
            return False
            
        except ServiceBusError as e:
            logger.error(f"Error removing job message: {e}")
            raise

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
        Re-enqueue a job by creating a new message.
        
        Args:
            queue_name: Name of the queue
            job_run_id: Job run ID
            job_definition_id: Job definition ID
            job_type: Job type identifier
            payload_json: Optional JSON payload
            priority: Job priority
            scheduled_for_utc: Optional scheduled time
            job_schedule_id: Optional schedule ID
            
        Returns:
            True if message was enqueued successfully
        """
        try:
            # If the connection string was queue-scoped (EntityPath=...), only that queue is allowed.
            if self.configured_entity_path and queue_name != self.configured_entity_path:
                raise ValueError(
                    "Queue mismatch: job targets queue "
                    f"'{queue_name}' but SERVICE_BUS_CONNECTION_STRING is scoped to "
                    f"EntityPath='{self.configured_entity_path}'. "
                    "Use a namespace-level connection string or update JobDefinitions.DefaultQueueName."
                )

            sender = self.client.get_queue_sender(queue_name=queue_name)
            
            # Create message body (same format as L5e scheduler)
            message_body = {
                "job_run_id": str(job_run_id),
                "job_definition_id": str(job_definition_id),
                "job_type": job_type,
                "priority": priority,
                "queue_name": queue_name,
                "triggered_by": "user" if job_schedule_id is None else "schedule",
            }
            
            # Add payload_json (parse if string, keep as dict if dict)
            if payload_json:
                if isinstance(payload_json, str):
                    try:
                        message_body["payload_json"] = json.loads(payload_json)
                    except json.JSONDecodeError:
                        message_body["payload_json"] = payload_json
                else:
                    message_body["payload_json"] = payload_json
            
            if scheduled_for_utc:
                message_body["scheduled_for_utc"] = scheduled_for_utc.isoformat() + "Z" if scheduled_for_utc.tzinfo is None else scheduled_for_utc.isoformat()
            
            if job_schedule_id:
                message_body["job_schedule_id"] = str(job_schedule_id)
            
            # Serialize message body
            message_body_json = json.dumps(message_body)
            message_body_bytes = message_body_json.encode("utf-8")
            
            # Create Service Bus message
            # Note: Azure Service Bus has a max TTL, but some SDK versions have conversion issues
            # For job messages, we want them to persist until processed
            # Use 30 days TTL which is long enough for job processing but avoids SDK conversion issues
            from datetime import timedelta
            message_ttl = timedelta(days=30)  # 30 days TTL (jobs should complete within hours/days)
            
            message = ServiceBusMessage(
                body=message_body_bytes,
                message_id=str(job_run_id),
                correlation_id=str(job_run_id),
                content_type="application/json",
                time_to_live=message_ttl,  # Prevent premature expiration
                application_properties={
                    "job_run_id": str(job_run_id),
                    "job_definition_id": str(job_definition_id),
                    "job_type": job_type,
                    "priority": priority,
                },
            )
            
            # Log message details for debugging
            logger.debug(f"Sending message to queue {queue_name}: job_run_id={job_run_id}, body_length={len(message_body_bytes)}, body_preview={message_body_json[:200]}")
            
            sender.send_messages(message)
            sender.close()
            
            logger.info(f"Re-enqueued job: job_run_id={job_run_id}, queue={queue_name}, body_size={len(message_body_bytes)} bytes")
            return True
            
        except ServiceBusError as e:
            logger.error(f"Error re-enqueueing job: {e}")
            raise

    def send_message_to_queue(self, queue_name: str, body: dict) -> bool:
        """
        Send a generic JSON message to a queue (e.g. email-send).

        Args:
            queue_name: Name of the queue
            body: Message body as dict (will be JSON-serialized)

        Returns:
            True if message was sent successfully
        """
        try:
            if self.configured_entity_path and queue_name != self.configured_entity_path:
                raise ValueError(
                    f"Queue mismatch: targets '{queue_name}' but connection scoped to '{self.configured_entity_path}'"
                )
            sender = self.client.get_queue_sender(queue_name=queue_name)
            message_body_json = json.dumps(body, default=str)
            message_body_bytes = message_body_json.encode("utf-8")
            message = ServiceBusMessage(
                body=message_body_bytes,
                content_type="application/json",
            )
            sender.send_messages(message)
            sender.close()
            logger.info("Sent message to queue %s, body_size=%d bytes", queue_name, len(message_body_bytes))
            return True
        except ServiceBusError as e:
            logger.error("Error sending message to queue %s: %s", queue_name, e)
            raise

    def close(self):
        """Close the Service Bus client."""
        if self.client:
            self.client.close()
            logger.info("Service Bus admin client closed")

