"""Microsoft Graph API email client for sending emails via client credentials flow."""
import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_TOKEN_BUFFER_SECONDS = 60
_MAX_RETRIES = 3
_INITIAL_RETRY_DELAY = 1.0


class GraphEmailClient:
    """Sends email via Microsoft Graph API using app-only (client credentials) auth.

    Requires Mail.Send application permission (not delegated) in the app registration.
    """

    def __init__(self) -> None:
        self._tenant_id = settings.graph_tenant_id
        self._client_id = settings.graph_client_id
        self._client_secret = settings.graph_client_secret
        self._http = httpx.Client(timeout=30.0)
        self._access_token: Optional[str] = None
        self._token_expires_at: Optional[datetime] = None
        self._lock = threading.Lock()
        logger.info("GraphEmailClient initialized (tenant=%s)", self._tenant_id)

    def _get_access_token(self) -> str:
        if self._access_token and self._token_expires_at:
            if self._token_expires_at > datetime.now(timezone.utc) + timedelta(seconds=_TOKEN_BUFFER_SECONDS):
                return self._access_token

        with self._lock:
            if self._access_token and self._token_expires_at:
                if self._token_expires_at > datetime.now(timezone.utc) + timedelta(seconds=_TOKEN_BUFFER_SECONDS):
                    return self._access_token

            token_url = f"https://login.microsoftonline.com/{self._tenant_id}/oauth2/v2.0/token"
            response = self._http.post(
                token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self._client_id,
                    "client_secret": self._client_secret,
                    "scope": "https://graph.microsoft.com/.default",
                },
            )
            response.raise_for_status()
            data = response.json()

            self._access_token = data["access_token"]
            expires_in = data.get("expires_in", 3600)
            self._token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
            logger.info("Graph access token obtained (expires in %ds)", expires_in)
            return self._access_token

    def send_email(
        self,
        from_address: str,
        to_addresses: list[str],
        subject: str,
        body_html: str,
        cc_addresses: Optional[list[str]] = None,
        save_to_sent_items: bool = True,
    ) -> str:
        """Send an email via Graph API. Returns the Graph message ID."""
        token = self._get_access_token()
        url = f"https://graph.microsoft.com/v1.0/users/{from_address}/sendMail"

        to_recipients = [{"emailAddress": {"address": addr}} for addr in to_addresses]
        cc_recipients = [{"emailAddress": {"address": addr}} for addr in (cc_addresses or [])]

        payload = {
            "message": {
                "subject": subject,
                "body": {"contentType": "HTML", "content": body_html},
                "toRecipients": to_recipients,
                "ccRecipients": cc_recipients,
            },
            "saveToSentItems": save_to_sent_items,
        }

        delay = _INITIAL_RETRY_DELAY
        last_error = None

        for attempt in range(1, _MAX_RETRIES + 1):
            try:
                response = self._http.post(
                    url,
                    json=payload,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Content-Type": "application/json",
                    },
                )

                if response.status_code == 401:
                    logger.warning("Graph 401 — refreshing token")
                    self._access_token = None
                    token = self._get_access_token()
                    continue

                if response.status_code == 429:
                    retry_after = int(response.headers.get("Retry-After", str(int(delay))))
                    logger.warning("Graph rate-limited (429), retrying after %ds", retry_after)
                    time.sleep(retry_after)
                    continue

                if response.status_code == 403:
                    raise PermissionError(
                        f"Graph 403 Forbidden sending from {from_address}. "
                        "Check Mail.Send permission and sender restrictions."
                    )

                response.raise_for_status()

                message_id = response.headers.get("Message-Id", "")
                logger.info(
                    "Email sent via Graph: from=%s, to=%s, subject=%s",
                    from_address, to_addresses, subject[:50],
                )
                return message_id

            except (httpx.HTTPStatusError, httpx.ConnectError) as e:
                last_error = e
                if attempt < _MAX_RETRIES:
                    logger.warning("Graph send attempt %d/%d failed: %s", attempt, _MAX_RETRIES, e)
                    time.sleep(delay)
                    delay *= 2

        raise RuntimeError(f"Failed to send email after {_MAX_RETRIES} attempts: {last_error}")

    def close(self) -> None:
        self._http.close()


_client: Optional[GraphEmailClient] = None


def get_graph_email_client() -> Optional[GraphEmailClient]:
    """Get or create the Graph email client singleton."""
    global _client
    if _client is not None:
        return _client
    if not settings.graph_tenant_id or not settings.graph_client_id:
        logger.warning("GRAPH_TENANT_ID/GRAPH_CLIENT_ID not configured — email sending disabled")
        return None
    try:
        _client = GraphEmailClient()
        return _client
    except Exception:
        logger.exception("Failed to initialise Graph email client")
        return None
