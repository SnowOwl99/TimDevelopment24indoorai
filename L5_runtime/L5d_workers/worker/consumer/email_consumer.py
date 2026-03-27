"""
Email send consumer for the email-send Service Bus queue.

Consumes pre-rendered email messages, sends via L4b Graph API, and updates
email.SendLog in the App DB. Simpler than the main job consumer: no job registry,
no lock renewal (emails send quickly). Max 5 delivery attempts before dead-letter.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Any, Callable, Optional

import httpx
from azure.servicebus.exceptions import ServiceBusError

from worker.core.s2s_auth import get_s2s_auth
from worker.consumer.servicebus import get_servicebus_receiver
from worker.store.database import get_db_session

logger = logging.getLogger(__name__)

EMAIL_MAX_DELIVERY_ATTEMPTS = 5


def _update_send_log(
    db_session,
    send_log_id: str,
    status: str,
    graph_message_id: Optional[str] = None,
    error_message: Optional[str] = None,
) -> None:
    """Update email.SendLog with result. Uses raw SQL to avoid L4a model dependency."""
    from sqlalchemy import text

    if status == "sent":
        db_session.execute(
            text("""
                UPDATE email.SendLog
                SET Status = :status, GraphMessageId = :graph_message_id,
                    SentAt = :sent_at, ErrorMessage = NULL
                WHERE SendLogId = :send_log_id
            """),
            {
                "status": status,
                "graph_message_id": graph_message_id or "",
                "sent_at": datetime.now(timezone.utc),
                "send_log_id": send_log_id,
            },
        )
    else:
        db_session.execute(
            text("""
                UPDATE email.SendLog
                SET Status = :status, ErrorMessage = :error_message
                WHERE SendLogId = :send_log_id
            """),
            {
                "status": status,
                "error_message": (error_message or "")[:2000],
                "send_log_id": send_log_id,
            },
        )
    db_session.commit()


def _process_email_message(
    message_body: dict[str, Any],
    l4b_url: str,
    db_url: str,
) -> bool:
    """
    Process a single email message: call L4b, update SendLog.

    Returns True on success, False on failure (message will be abandoned/retried).
    """
    send_log_id = message_body.get("send_log_id")
    if not send_log_id:
        logger.error("Email message missing send_log_id")
        return False

    from_address = message_body.get("from_address", "no-reply@24indoor.com")
    to_addresses = message_body.get("to_addresses") or []
    cc_addresses = message_body.get("cc_addresses") or []
    subject = message_body.get("subject", "")
    body_html = message_body.get("body_html", "")
    save_to_sent_items = message_body.get("save_to_sent_items", True)

    if not to_addresses:
        logger.error("Email message %s has no to_addresses", send_log_id)
        return False

    s2s = get_s2s_auth()
    if not s2s:
        logger.error("INTERNAL_S2S_SECRET not configured; cannot call L4b")
        return False

    url = f"{l4b_url.rstrip('/')}/email/send"
    payload = {
        "from_address": from_address,
        "to_addresses": to_addresses,
        "cc_addresses": cc_addresses if cc_addresses else None,
        "subject": subject,
        "body_html": body_html,
        "save_to_sent_items": save_to_sent_items,
    }

    db = get_db_session()
    try:
        with httpx.Client(timeout=60.0) as client:
            response = client.post(
                url,
                json=payload,
                headers=s2s.get_auth_headers(),
            )
            response.raise_for_status()
            data = response.json()
            graph_message_id = data.get("message_id", "")

        _update_send_log(
            db,
            send_log_id=send_log_id,
            status="sent",
            graph_message_id=graph_message_id,
        )
        logger.info("Email sent: send_log_id=%s, graph_message_id=%s", send_log_id, graph_message_id)
        return True
    except httpx.HTTPStatusError as e:
        err_msg = f"L4b returned {e.response.status_code}: {e.response.text[:500]}"
        logger.exception("Email send failed for %s: %s", send_log_id, err_msg)
        try:
            _update_send_log(db, send_log_id, "failed", error_message=err_msg)
        except Exception as db_err:
            logger.error("Failed to update SendLog: %s", db_err)
        return False
    except Exception as e:
        err_msg = str(e)
        logger.exception("Email send failed for %s: %s", send_log_id, err_msg)
        try:
            _update_send_log(db, send_log_id, "failed", error_message=err_msg)
        except Exception as db_err:
            logger.error("Failed to update SendLog: %s", db_err)
        return False
    finally:
        db.close()


def consume_email_messages(
    connection_string: str,
    queue_name: str,
    l4b_url: str,
    db_url: str,
    shutdown_flag: Optional[Callable[[], bool]] = None,
    max_lock_duration: int = 30,
    receive_timeout: int = 10,
) -> None:
    """
    Continuously consume messages from the email-send queue and send via L4b.

    Args:
        connection_string: Azure Service Bus connection string
        queue_name: Queue name (e.g. "email-send")
        l4b_url: Base URL for L4b Data Access (for POST /email/send)
        db_url: App DB URL (used by get_db_session; init_database must be called first)
        shutdown_flag: Optional callable returning True when shutdown requested
        max_lock_duration: Message lock duration in seconds (default 30)
        receive_timeout: Timeout for receive_messages in seconds
    """
    logger.info("Starting email consumer for queue: %s", queue_name)

    receiver = get_servicebus_receiver(
        connection_string=connection_string,
        queue_name=queue_name,
        max_message_lock_duration=max_lock_duration,
    )

    try:
        with receiver:
            logger.info("Email consumer connected to queue '%s'", queue_name)
            while True:
                if shutdown_flag and shutdown_flag():
                    logger.info("Email consumer shutdown requested")
                    break

                try:
                    messages = receiver.receive_messages(
                        max_message_count=1,
                        max_wait_time=receive_timeout,
                    )
                    if not isinstance(messages, list):
                        messages = list(messages)

                    if not messages:
                        continue

                    for message in messages:
                        if shutdown_flag and shutdown_flag():
                            receiver.abandon_message(message)
                            break

                        try:
                            body = message.body
                            if isinstance(body, bytes):
                                body = body.decode("utf-8")
                            payload = json.loads(body)
                        except (json.JSONDecodeError, TypeError) as e:
                            logger.error("Invalid email message JSON: %s", e)
                            receiver.complete_message(message)
                            continue

                        success = _process_email_message(payload, l4b_url, db_url)

                        if success:
                            try:
                                receiver.complete_message(message)
                                logger.info("Completed email message: %s", message.message_id)
                            except Exception as e:
                                logger.error("Failed to complete message: %s", e)
                        else:
                            exceeded = message.delivery_count >= EMAIL_MAX_DELIVERY_ATTEMPTS
                            if exceeded:
                                try:
                                    if hasattr(receiver, "dead_letter_message"):
                                        receiver.dead_letter_message(
                                            message,
                                            reason="MaxDeliveryCountExceeded",
                                            error_description=f"Failed after {message.delivery_count} attempts",
                                        )
                                    else:
                                        receiver.abandon_message(message)
                                    logger.warning("Dead-lettered email message after %d attempts", message.delivery_count)
                                except Exception as e:
                                    logger.error("Failed to dead-letter: %s", e)
                                    receiver.abandon_message(message)
                            else:
                                receiver.abandon_message(message)
                                logger.warning(
                                    "Email send failed (attempt %d/%d), abandoning for retry",
                                    message.delivery_count,
                                    EMAIL_MAX_DELIVERY_ATTEMPTS,
                                )

                except ServiceBusError as e:
                    logger.error("Service Bus error: %s", e)
                    if shutdown_flag and shutdown_flag():
                        break
    except KeyboardInterrupt:
        logger.info("Email consumer interrupted")
    except Exception as e:
        logger.exception("Fatal error in email consumer: %s", e)
        raise
    finally:
        logger.info("Email consumer stopped")
