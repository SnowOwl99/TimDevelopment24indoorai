"""
Message handler for processing job messages from Azure Service Bus.
"""

import json
import logging
import os
from typing import Dict, Any, Optional
from uuid import UUID
from azure.servicebus import ServiceBusReceivedMessage

from worker.jobs.registry import get_job_handler, JobHandler
from worker.store.job_run import update_job_run_status, mark_job_run_failed
from worker.store.job_run_events import append_job_run_event
from worker.audit.logger import log_job_started, log_job_completed, log_job_failed
from worker.presence import mark_job_started, mark_job_finished

logger = logging.getLogger(__name__)
WORKER_INSTANCE_ID = os.getenv("WORKER_INSTANCE_ID") or os.getenv("HOSTNAME", "worker-unknown")


def parse_job_message(message: ServiceBusReceivedMessage) -> Optional[Dict[str, Any]]:
    """
    Parse a Service Bus message into a job message dictionary.
    
    Args:
        message: Service Bus received message
        
    Returns:
        Parsed message dictionary or None if parsing fails
    """
    try:
        # Log message details for debugging (INFO level so we can see it)
        body_type = type(message.body)
        body_len = len(message.body) if hasattr(message.body, '__len__') else 'N/A'
        logger.info(f"Parsing message {message.message_id}, body type: {body_type}, body length: {body_len}")
        logger.info(f"Message application properties: {message.application_properties}")
        
        # Decode message body
        # Azure Service Bus SDK may return body as bytes, str, or a generator
        if isinstance(message.body, bytes):
            body_str = message.body.decode('utf-8')
        elif isinstance(message.body, str):
            body_str = message.body
        elif hasattr(message.body, '__iter__') and not isinstance(message.body, (str, bytes)):
            # Handle generator or iterable (e.g., AmqpAnnotatedMessage.body)
            try:
                # Try to get body as bytes first
                if hasattr(message, 'raw_amqp_message') and hasattr(message.raw_amqp_message, 'body'):
                    # Try to get body from raw_amqp_message
                    raw_body = message.raw_amqp_message.body
                    if isinstance(raw_body, bytes):
                        body_str = raw_body.decode('utf-8')
                    elif isinstance(raw_body, str):
                        body_str = raw_body
                    else:
                        # Try to consume the generator/iterable
                        body_bytes = b''.join(raw_body) if hasattr(raw_body, '__iter__') else bytes(raw_body)
                        body_str = body_bytes.decode('utf-8')
                else:
                    # Fallback: try to consume the generator directly
                    body_bytes = b''.join(message.body) if hasattr(message.body, '__iter__') else bytes(message.body)
                    body_str = body_bytes.decode('utf-8')
            except Exception as e:
                logger.error(f"Failed to extract body from generator/iterable: {e}")
                body_str = None
        else:
            # Try to convert to string
            body_str = str(message.body)
        
        logger.info(f"Message body (first 200 chars): {body_str[:200] if body_str else '(empty)'}")
        
        # Check if body is empty
        if body_str is None or not body_str or body_str.strip() == '':
            logger.error(f"Message {message.message_id} has empty body. Application properties: {message.application_properties}")
            # Try to get job_run_id from application properties as fallback (handle byte keys)
            job_run_id = None
            if message.application_properties:
                job_run_id = message.application_properties.get("job_run_id") or message.application_properties.get(b"job_run_id")
                # If value is bytes, decode it
                if isinstance(job_run_id, bytes):
                    job_run_id = job_run_id.decode('utf-8')
            if job_run_id:
                logger.warning(f"Message {message.message_id} has empty body but job_run_id in properties: {job_run_id}. Reconstructing from properties.")
                # Try to reconstruct message from application properties (handle byte keys/values)
                def get_prop(key):
                    val = message.application_properties.get(key) or message.application_properties.get(key.encode() if isinstance(key, str) else key)
                    if isinstance(val, bytes):
                        return val.decode('utf-8')
                    return val
                
                message_dict = {
                    "job_run_id": job_run_id,
                    "job_definition_id": get_prop("job_definition_id"),
                    "job_type": get_prop("job_type"),
                    "priority": get_prop("priority") or 0,
                }
                logger.info(f"Reconstructed message dict: {message_dict}")
                return message_dict
            logger.error(f"Message {message.message_id} has empty body and no job_run_id in application properties")
            return None
        
        # Parse JSON
        message_dict = json.loads(body_str)
        
        # Extract job_run_id from message properties or body
        job_run_id = message_dict.get("job_run_id")
        if not job_run_id:
            # Try application properties (handle both string and byte keys)
            if message.application_properties:
                job_run_id = message.application_properties.get("job_run_id") or message.application_properties.get(b"job_run_id")
                # If value is bytes, decode it
                if isinstance(job_run_id, bytes):
                    job_run_id = job_run_id.decode('utf-8')
        
        if not job_run_id:
            logger.error(f"Message {message.message_id} missing job_run_id. Body: {body_str[:200] if len(body_str) > 200 else body_str}")
            return None
        
        message_dict["job_run_id"] = job_run_id
        return message_dict
        
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse message {message.message_id} as JSON: {e}")
        logger.error(f"Message body (first 500 chars): {body_str[:500] if 'body_str' in locals() else 'N/A'}")
        logger.error(f"Message body (raw repr): {repr(body_str) if 'body_str' in locals() else 'N/A'}")
        logger.error(f"Message application properties: {message.application_properties if hasattr(message, 'application_properties') else 'N/A'}")
        
        # Try fallback to application_properties even on JSON decode error
        if message.application_properties:
            job_run_id = message.application_properties.get("job_run_id") or message.application_properties.get(b"job_run_id")
            # If value is bytes, decode it
            if isinstance(job_run_id, bytes):
                job_run_id = job_run_id.decode('utf-8')
            if job_run_id:
                logger.warning(f"JSON parse failed but job_run_id found in properties: {job_run_id}. Attempting to reconstruct message.")
                # Helper to get property (handle byte keys/values)
                def get_prop(key):
                    val = message.application_properties.get(key) or message.application_properties.get(key.encode() if isinstance(key, str) else key)
                    if isinstance(val, bytes):
                        return val.decode('utf-8')
                    return val
                
                message_dict = {
                    "job_run_id": job_run_id,
                    "job_definition_id": get_prop("job_definition_id"),
                    "job_type": get_prop("job_type"),
                    "priority": get_prop("priority") or 0,
                }
                logger.info(f"Reconstructed message dict from properties: {message_dict}")
                return message_dict
        
        return None
    except Exception as e:
        logger.error(f"Unexpected error parsing message {message.message_id}: {e}", exc_info=True)
        return None


def handle_job_message(message: ServiceBusReceivedMessage) -> bool:
    """
    Handle a single job message from Azure Service Bus.
    
    Args:
        message: Service Bus received message
        
    Returns:
        True if message was processed successfully, False otherwise
    """
    # Parse message
    job_message = parse_job_message(message)
    if not job_message:
        # Try to get job_run_id from application properties to mark as failed
        job_run_id_str = None
        if message.application_properties:
            job_run_id_str = message.application_properties.get("job_run_id") or message.application_properties.get(b"job_run_id")
            # If value is bytes, decode it
            if isinstance(job_run_id_str, bytes):
                job_run_id_str = job_run_id_str.decode('utf-8')
        
        if job_run_id_str:
            try:
                job_run_id = UUID(job_run_id_str)
                # Check delivery count - if >= 3, mark as failed
                max_attempts = 3  # Default max attempts
                if message.delivery_count >= max_attempts:
                    logger.error(
                        f"Message {message.message_id} failed to parse after {message.delivery_count} attempts. "
                        f"Marking job run {job_run_id} as failed."
                    )
                    mark_job_run_failed(
                        job_run_id=job_run_id,
                        error_code="MESSAGE_PARSE_ERROR",
                        error_message=f"Failed to parse message after {message.delivery_count} delivery attempts. Message body may be corrupted or in wrong format.",
                    )
                    # Return True so message is completed/dead-lettered
                    return True
                else:
                    logger.warning(
                        f"Message {message.message_id} failed to parse (attempt {message.delivery_count}/{max_attempts}). "
                        f"Will retry. Job run: {job_run_id}"
                    )
            except (ValueError, TypeError) as e:
                logger.error(f"Invalid job_run_id in application properties: {job_run_id_str}, error: {e}")
        else:
            logger.error(f"Message {message.message_id} failed to parse and no job_run_id in application properties")
        return False
    
    job_run_id = UUID(job_message["job_run_id"])
    job_type = job_message.get("job_type")
    
    if not job_type:
        logger.error(f"Message {message.message_id} missing job_type")
        # Check delivery count - if >= 3, mark as failed
        max_attempts = 3
        if message.delivery_count >= max_attempts:
            logger.error(
                f"Message {message.message_id} missing job_type after {message.delivery_count} attempts. "
                f"Marking job run {job_run_id} as failed."
            )
            mark_job_run_failed(
                job_run_id=job_run_id,
                error_code="MISSING_JOB_TYPE",
                error_message=f"Message missing job_type after {message.delivery_count} delivery attempts.",
            )
            return True  # Complete message so it goes to dead-letter
        return False
    
    logger.info(f"Processing job: {job_type} (run: {job_run_id})")
    
    # Get job handler
    handler = get_job_handler(job_type)
    if not handler:
        logger.error(f"No handler registered for job type: {job_type}")
        mark_job_run_failed(
            job_run_id=job_run_id,
            error_code="NO_HANDLER",
            error_message=f"No handler registered for job type: {job_type}",
        )
        return False
    
    job_marked_started = False
    try:
        # Check if job was cancelled before starting
        from worker.store.job_run import check_job_cancelled
        if check_job_cancelled(job_run_id):
            logger.warning(f"Job {job_type} (run: {job_run_id}) was cancelled before execution started")
            update_job_run_status(
                job_run_id=job_run_id,
                status="cancelled",
                error_code="ADMIN_CANCELLED",
                error_message="Job was cancelled before execution started",
            )
            return True  # Complete message so it doesn't retry
        
        # Update status to 'running'
        update_job_run_status(
            job_run_id=job_run_id,
            status="running",
            worker_instance_id=WORKER_INSTANCE_ID,
        )
        append_job_run_event(job_run_id, "info", "progress", "Initializing job execution...")
        mark_job_started(job_type)
        job_marked_started = True
        
        # Log job started
        log_job_started(
            job_run_id=job_run_id,
            job_type=job_type,
            job_definition_id=UUID(job_message.get("job_definition_id", "")),
        )
        
        # Execute job
        result = handler.execute(
            job_run_id=job_run_id,
            job_definition_id=UUID(job_message.get("job_definition_id", "")),
            payload_json=job_message.get("payload_json"),
            priority=job_message.get("priority", 0),
        )
        
        if result.get("success", False):
            append_job_run_event(job_run_id, "info", "status_change", "Job completed successfully")
            # Update status to 'succeeded'
            try:
                update_job_run_status(
                    job_run_id=job_run_id,
                    status="succeeded",
                    result_summary_json=result.get("result_summary"),
                    worker_instance_id=WORKER_INSTANCE_ID,
                )
            except Exception as status_error:
                # If status update fails, log it and try once more without result_summary
                logger.error(
                    f"Failed to update job run status to 'succeeded' for {job_type} (run: {job_run_id}): {status_error}",
                    exc_info=True
                )
                try:
                    update_job_run_status(
                        job_run_id=job_run_id,
                        status="succeeded",
                        worker_instance_id=WORKER_INSTANCE_ID,
                    )
                except Exception as retry_error:
                    logger.error(
                        f"Failed to update job run status on retry for {job_type} (run: {job_run_id}): {retry_error}",
                        exc_info=True
                    )
                    # Persist result and mark failed so run does not stay "running" and UI shows sync count
                    update_job_run_status(
                        job_run_id=job_run_id,
                        status="failed",
                        result_summary_json=result.get("result_summary"),
                        error_code="STATUS_UPDATE_FAILED",
                        error_message=f"Job completed but status update failed: {retry_error}",
                        worker_instance_id=WORKER_INSTANCE_ID,
                    )
                    mark_job_run_failed(
                        job_run_id=job_run_id,
                        error_code="STATUS_UPDATE_FAILED",
                        error_message=f"Job completed but status update failed: {retry_error}",
                    )
                    logger.error(
                        "Job run %s marked as failed due to status update failure (result_summary persisted)",
                        job_run_id,
                    )
                    return False
            
            # Log job completed
            try:
                log_job_completed(
                    job_run_id=job_run_id,
                    job_type=job_type,
                    result_summary=result.get("result_summary"),
                )
            except Exception as log_error:
                logger.warning(f"Failed to log job completed for {job_type} (run: {job_run_id}): {log_error}")
            
            logger.info(f"Job {job_type} (run: {job_run_id}) completed successfully")
            return True
        else:
            # Update status to 'failed' (include result_summary if present, e.g. partial success)
            error_code = result.get("error_code", "EXECUTION_ERROR")
            error_message = result.get("error_message", "Job execution failed")
            append_job_run_event(job_run_id, "error", "status_change", f"Job failed: {error_message}")
            update_job_run_status(
                job_run_id=job_run_id,
                status="failed",
                result_summary_json=result.get("result_summary"),
                error_code=error_code,
                error_message=error_message,
                worker_instance_id=WORKER_INSTANCE_ID,
            )
            
            mark_job_run_failed(
                job_run_id=job_run_id,
                error_code=error_code,
                error_message=error_message,
            )
            
            # Log job failed
            log_job_failed(
                job_run_id=job_run_id,
                job_type=job_type,
                error_code=error_code,
                error_message=error_message,
            )
            
            logger.error(f"Job {job_type} (run: {job_run_id}) failed: {error_message}")
            # Complete message for non-retriable failures so it is not redelivered/dead-lettered
            if error_code == "UPSTREAM_UNAVAILABLE":
                logger.info(
                    f"Job {job_type} (run: {job_run_id}) failed with UPSTREAM_UNAVAILABLE; completing message (no retry)."
                )
                return True
            return False
            
    except Exception as e:
        # Check if it's a cancellation error
        from worker.store.job_run import JobCancelledError
        if isinstance(e, JobCancelledError):
            logger.info(f"Job {job_type} (run: {job_run_id}) was cancelled during execution")
            append_job_run_event(job_run_id, "info", "status_change", "Job cancelled")
            update_job_run_status(
                job_run_id=job_run_id,
                status="cancelled",
                error_code="ADMIN_CANCELLED",
                error_message="Job was cancelled during execution",
                worker_instance_id=WORKER_INSTANCE_ID,
            )
            return True  # Complete message so it doesn't retry

        # Unexpected error
        error_message = str(e)
        append_job_run_event(job_run_id, "error", "status_change", f"Job failed: {error_message}")
        logger.error(
            f"Unexpected error executing job {job_type} (run: {job_run_id}): {e}",
            exc_info=True
        )

        update_job_run_status(
            job_run_id=job_run_id,
            status="failed",
            error_code="UNEXPECTED_ERROR",
            error_message=error_message,
            worker_instance_id=WORKER_INSTANCE_ID,
        )
        
        mark_job_run_failed(
            job_run_id=job_run_id,
            error_code="UNEXPECTED_ERROR",
            error_message=error_message,
        )
        
        log_job_failed(
            job_run_id=job_run_id,
            job_type=job_type,
            error_code="UNEXPECTED_ERROR",
            error_message=error_message,
        )
        
        return False
    finally:
        if job_marked_started:
            mark_job_finished(job_type)

