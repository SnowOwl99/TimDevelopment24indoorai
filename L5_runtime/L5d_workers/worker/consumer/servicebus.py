"""
Azure Service Bus receiver for consuming job messages.

Security Note: L5d Workers require "Listen" permissions on ASB.
They consume messages but do NOT need "Send" or "Manage" permissions.
"""

import logging
from typing import Optional
from azure.servicebus import ServiceBusClient, ServiceBusReceiver, AutoLockRenewer
from azure.servicebus.exceptions import ServiceBusError

# Import ServiceBusError - location varies by azure-servicebus version
try:
    from azure.servicebus.exceptions import ServiceBusError
except ImportError:
    try:
        from azure.core.exceptions import ServiceBusError
    except ImportError:
        ServiceBusError = Exception

logger = logging.getLogger(__name__)

# Global client cache
_servicebus_client: Optional[ServiceBusClient] = None


def get_servicebus_client(connection_string: str) -> ServiceBusClient:
    """
    Get or create Azure Service Bus client.
    
    Args:
        connection_string: ASB connection string with Listen permission
        
    Returns:
        ServiceBusClient instance
    """
    global _servicebus_client
    
    if _servicebus_client is None:
        try:
            _servicebus_client = ServiceBusClient.from_connection_string(connection_string)
            logger.info("Azure Service Bus client initialized for L5d Workers (Listen permission)")
        except ServiceBusError as e:
            logger.error(f"Failed to initialize Azure Service Bus client: {e}")
            raise
    
    return _servicebus_client


def get_servicebus_receiver(
    connection_string: str,
    queue_name: str,
    max_message_lock_duration: int = 300,
) -> ServiceBusReceiver:
    """
    Get a Service Bus receiver for consuming messages from a queue.
    
    Args:
        connection_string: ASB connection string (may contain EntityPath, which we ignore)
        queue_name: Queue name to consume from
        max_message_lock_duration: Maximum lock duration in seconds
        
    Returns:
        ServiceBusReceiver instance
    """
    # Remove EntityPath from connection string if present (it can cause issues)
    # The queue_name parameter should be used instead
    clean_connection_string = connection_string
    if ";EntityPath=" in connection_string:
        # Split on EntityPath and take only the part before it
        parts = connection_string.split(";EntityPath=")
        clean_connection_string = parts[0]
        if len(parts) > 1:
            # Warn if EntityPath doesn't match queue_name
            entity_path = parts[1].split(";")[0]  # Get EntityPath value (before any other params)
            if entity_path != queue_name:
                logger.warning(
                    f"Connection string has EntityPath={entity_path} but queue_name={queue_name}. "
                    f"Using queue_name parameter instead."
                )
    
    client = get_servicebus_client(clean_connection_string)
    receiver = client.get_queue_receiver(
        queue_name=queue_name,
        max_lock_duration=max_message_lock_duration,
    )
    logger.info(f"Created receiver for queue '{queue_name}' with lock duration {max_message_lock_duration}s")
    return receiver


def consume_messages(
    connection_string: str,
    queue_name: str,
    message_handler,
    max_concurrent: int = 5,
    receive_timeout: int = 30,
    max_message_lock_duration: int = 300,
    shutdown_flag=None,
    lock_renewal_duration: int = 600,
) -> None:
    """
    Continuously consume messages from Azure Service Bus and process them.
    Uses AutoLockRenewer so long-running jobs (e.g. planning sync ~6 min) keep the
    message lock and can complete the message after processing.
    
    Args:
        connection_string: ASB connection string
        queue_name: Queue name to consume from
        message_handler: Callable that processes a message (message) -> bool
                         Returns True on success, False on failure
        max_concurrent: Maximum number of concurrent message processing
        receive_timeout: Timeout in seconds for receiving messages
        max_message_lock_duration: Maximum lock duration in seconds (queue setting)
        shutdown_flag: Optional callable that returns True if shutdown is requested
        lock_renewal_duration: Seconds to keep renewing the message lock (default 600 = 10 min)
    """
    logger.info(f"Starting message consumption from queue: {queue_name}")
    
    receiver = get_servicebus_receiver(
        connection_string=connection_string,
        queue_name=queue_name,
        max_message_lock_duration=max_message_lock_duration,
    )
    
    try:
        with receiver:
            logger.info(f"Connected to queue '{queue_name}', waiting for messages...")
            poll_count = 0
            while True:
                # Check shutdown flag before blocking on receive
                if shutdown_flag and shutdown_flag():
                    logger.info("Shutdown requested, stopping message consumption")
                    break
                
                try:
                    # Use shorter timeout to allow checking shutdown flag more frequently
                    # But still use the configured timeout for actual message waiting
                    check_interval = min(5, receive_timeout)  # Check every 5 seconds or timeout, whichever is shorter
                    
                    # Log polling every 10 attempts (roughly every 50 seconds with 5s timeout)
                    poll_count += 1
                    if poll_count % 10 == 0:
                        logger.info(f"Polling for messages (attempt {poll_count}, queue: {queue_name}, timeout: {check_interval}s)...")
                    elif poll_count == 1:
                        # Log first attempt immediately
                        logger.info(f"First polling attempt for queue '{queue_name}' (timeout: {check_interval}s)")
                    
                    # Receive messages (batch of 1 for simplicity)
                    # Note: max_wait_time is in seconds
                    messages = None
                    try:
                        # Log at INFO level for first few attempts to debug
                        if poll_count <= 3:
                            logger.info(f"Calling receive_messages(max_message_count=1, max_wait_time={check_interval}s)...")
                        else:
                            logger.debug(f"Calling receive_messages(max_message_count=1, max_wait_time={check_interval}s)...")
                        
                        # Try to receive messages - this will block for up to check_interval seconds
                        messages = receiver.receive_messages(
                            max_message_count=1,
                            max_wait_time=check_interval,
                        )
                        
                        # Convert to list if it's an iterator/generator
                        if messages and not isinstance(messages, list):
                            messages = list(messages)
                        
                        if messages and len(messages) > 0:
                            logger.info(f"Received {len(messages)} message(s) from queue")
                        else:
                            # Log at INFO for first few attempts, then DEBUG
                            if poll_count <= 3:
                                logger.info(f"No messages received (timeout: {check_interval}s). Queue may be empty or messages may be locked.")
                            else:
                                logger.debug(f"No messages received (timeout: {check_interval}s)")
                    except Exception as receive_error:
                        logger.error(f"Error receiving messages: {receive_error}", exc_info=True)
                        # Continue polling even on error
                        messages = None
                        continue
                    
                    # Check shutdown flag after receive
                    if shutdown_flag and shutdown_flag():
                        logger.info("Shutdown requested, stopping message consumption")
                        break
                    
                    if not messages:
                        # No messages received, continue polling
                        continue
                    
                    # Reset poll count when we receive a message
                    poll_count = 0
                    
                    for message in messages:
                        # Check shutdown flag before processing
                        if shutdown_flag and shutdown_flag():
                            logger.info("Shutdown requested, releasing message and stopping")
                            # Release the message so it can be picked up by another worker
                            receiver.abandon_message(message)
                            break
                        
                        try:
                            logger.info(
                                f"Received message: {message.message_id}, "
                                f"delivery_count: {message.delivery_count}"
                            )
                            
                            # Renew lock in background so long-running jobs (e.g. planning ~6 min) don't lose the lock
                            lock_renewal = AutoLockRenewer(
                                max_lock_renewal_duration=lock_renewal_duration,
                                max_workers=1,
                            )
                            lock_renewal.register(
                                receiver,
                                message,
                                max_lock_renewal_duration=lock_renewal_duration,
                            )
                            try:
                                success = message_handler(message)
                            finally:
                                lock_renewal.close(wait=True)
                            
                            # Check if message exceeded max delivery count (only matters when job failed)
                            max_attempts = 3
                            exceeded_max = message.delivery_count >= max_attempts
                            
                            # If exceeded max attempts and job failed, ensure job run is marked before dead-lettering
                            if exceeded_max and not success:
                                # Try to get job_run_id from message to mark as failed
                                job_run_id = None
                                if hasattr(message, 'application_properties') and message.application_properties:
                                    job_run_id_str = message.application_properties.get("job_run_id") or message.application_properties.get(b"job_run_id")
                                    if isinstance(job_run_id_str, bytes):
                                        job_run_id_str = job_run_id_str.decode('utf-8')
                                    if job_run_id_str:
                                        try:
                                            from uuid import UUID
                                            job_run_id = UUID(job_run_id_str)
                                        except (ValueError, TypeError):
                                            pass
                                
                                # If we have job_run_id, mark it as failed (dead-lettered) — not cancelled
                                if job_run_id:
                                    try:
                                        from worker.store.job_run import update_job_run_status
                                        # Check current status - only update if not already in final state
                                        from worker.store.database import get_db_session, JobRun
                                        db = get_db_session()
                                        try:
                                            job_run = db.query(JobRun).filter(JobRun.job_run_id == job_run_id).first()
                                            if job_run and job_run.status not in ("succeeded", "failed", "cancelled"):
                                                # Mark as failed (dead-lettered); "cancelled" is only for user-initiated cancel
                                                update_job_run_status(
                                                    job_run_id=job_run_id,
                                                    status="failed",
                                                    error_code="DEAD_LETTERED",
                                                    error_message=f"Message exceeded max delivery attempts ({message.delivery_count} >= {max_attempts}). Dead-lettered by Azure Service Bus.",
                                                )
                                                logger.info(f"Marked job run {job_run_id} as failed (dead-lettered) due to max delivery count exceeded")
                                        finally:
                                            db.close()
                                    except Exception as e:
                                        logger.error(f"Failed to mark job run {job_run_id} as failed: {e}", exc_info=True)
                            
                            if success:
                                # Job succeeded: always complete the message (remove from queue)
                                # even if delivery_count >= max_attempts (e.g. previous attempts timed out)
                                try:
                                    receiver.complete_message(message)
                                    logger.info(f"Completed message: {message.message_id}")
                                except Exception as e:
                                    logger.error(f"Failed to complete message (lock may have expired): {e}")
                            elif exceeded_max:
                                # Job failed and exceeded max attempts - dead-letter it
                                logger.error(
                                    f"Message {message.message_id} failed after max attempts ({message.delivery_count} >= {max_attempts}). "
                                    f"Dead-lettering message."
                                )
                                try:
                                    if hasattr(receiver, 'dead_letter_message'):
                                        receiver.dead_letter_message(
                                            message,
                                            reason="MaxDeliveryCountExceeded",
                                            error_description=f"Message failed after {message.delivery_count} delivery attempts"
                                        )
                                    elif hasattr(receiver, 'dead_letter'):
                                        receiver.dead_letter(message, reason="MaxDeliveryCountExceeded")
                                    else:
                                        receiver.abandon_message(message)
                                    logger.info(f"Dead-lettered message {message.message_id}")
                                except Exception as e:
                                    logger.error(f"Failed to dead-letter message: {e}, abandoning instead")
                                    try:
                                        receiver.abandon_message(message)
                                    except Exception as abandon_error:
                                        logger.error(f"Failed to abandon message: {abandon_error}")
                            else:
                                # Job failed but retries left - abandon so it can be redelivered
                                logger.warning(
                                    f"Message handler returned False for {message.message_id} "
                                    f"(attempt {message.delivery_count}/{max_attempts}), abandoning for retry"
                                )
                                try:
                                    receiver.abandon_message(message)
                                except Exception as e:
                                    logger.error(f"Failed to abandon message: {e}")
                                
                        except Exception as e:
                            logger.error(
                                f"Error processing message {message.message_id}: {e}",
                                exc_info=True
                            )
                            # Don't complete - let it retry or dead-letter
                    
                    # Break outer loop if shutdown was requested
                    if shutdown_flag and shutdown_flag():
                        break
                            
                except ServiceBusError as e:
                    logger.error(f"Service Bus error receiving messages: {e}")
                    # Check shutdown flag even on errors
                    if shutdown_flag and shutdown_flag():
                        logger.info("Shutdown requested after error, stopping")
                        break
                    # Continue polling - transient errors may resolve
                    
    except KeyboardInterrupt:
        logger.info("Received keyboard interrupt, stopping message consumption")
    except Exception as e:
        logger.error(f"Fatal error in message consumption loop: {e}", exc_info=True)
        raise
    finally:
        logger.info("Message consumption stopped")

