"""
Zoho Desk API client.

All external Zoho Desk traffic is routed through L4b so L5d workers
stay compliant with the SAD/routing policy (ADR-0018).

Handles OAuth2 refresh-token flow, pagination, and response normalization.
"""

from __future__ import annotations

import json
import logging
import time
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class ZohoDeskClient:
    """Client for Zoho Desk REST API v1."""

    def __init__(self) -> None:
        self.org_id = settings.zoho_desk_org_id
        self.api_url = settings.zoho_desk_api_url.rstrip("/")
        self.accounts_url = settings.zoho_desk_accounts_url.rstrip("/")
        self.client_id = settings.zoho_desk_client_id
        self.client_secret = settings.zoho_desk_client_secret
        self.refresh_token = settings.zoho_desk_refresh_token
        self.department_id = settings.zoho_desk_department_id

        self._access_token: Optional[str] = None
        self._token_expires_at: float = 0.0

        self.client = httpx.Client(timeout=60.0, follow_redirects=True)

    def _ensure_access_token(self) -> str:
        """Refresh the OAuth2 access token if expired or missing."""
        if self._access_token and time.time() < self._token_expires_at - 60:
            return self._access_token

        resp = self.client.post(
            f"{self.accounts_url}/oauth/v2/token",
            params={
                "grant_type": "refresh_token",
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "refresh_token": self.refresh_token,
            },
        )
        resp.raise_for_status()
        data = resp.json()

        self._access_token = data["access_token"]
        self._token_expires_at = time.time() + int(data.get("expires_in", 3600))
        logger.info("Zoho Desk access token refreshed (expires in %ss)", data.get("expires_in", 3600))
        return self._access_token

    def _headers(self) -> Dict[str, str]:
        token = self._ensure_access_token()
        return {
            "Authorization": f"Zoho-oauthtoken {token}",
            "orgId": self.org_id,
            "Content-Type": "application/json",
        }

    def _parse_json(self, resp: httpx.Response, endpoint: str) -> Any:
        """Parse response body as JSON; raise a clear error if empty or invalid."""
        text = (resp.text or "").strip()
        if not text:
            raise ValueError(
                f"Zoho API returned empty body (HTTP {resp.status_code}) for {endpoint}. "
                "Check Zoho API status, auth, or rate limits."
            )
        try:
            return json.loads(text)
        except json.JSONDecodeError as e:
            preview = text[:500] if len(text) > 500 else text
            raise ValueError(
                f"Zoho API returned non-JSON (HTTP {resp.status_code}) for {endpoint}: {preview!r}"
            ) from e

    def _get(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> Any:
        url = f"{self.api_url}/api/v1{endpoint}"
        resp = self.client.get(url, headers=self._headers(), params=params)
        if not resp.is_success:
            logger.error(
                "Zoho GET %s failed (HTTP %d): %s",
                endpoint, resp.status_code, resp.text[:1000],
            )
        resp.raise_for_status()
        if resp.status_code == 204:
            return None
        return self._parse_json(resp, endpoint)

    def _post(self, endpoint: str, json_body: Dict[str, Any]) -> Any:
        url = f"{self.api_url}/api/v1{endpoint}"
        resp = self.client.post(url, headers=self._headers(), json=json_body)
        if not resp.is_success:
            logger.error(
                "Zoho POST %s failed (HTTP %d): %s",
                endpoint, resp.status_code, resp.text[:1000],
            )
        resp.raise_for_status()
        return self._parse_json(resp, endpoint)

    def _put(self, endpoint: str, json_body: Dict[str, Any]) -> Any:
        url = f"{self.api_url}/api/v1{endpoint}"
        resp = self.client.put(url, headers=self._headers(), json=json_body)
        if not resp.is_success:
            logger.error(
                "Zoho PUT %s failed (HTTP %d): %s",
                endpoint, resp.status_code, resp.text[:1000],
            )
        resp.raise_for_status()
        return self._parse_json(resp, endpoint)

    def _get_bytes(self, url: str) -> bytes:
        resp = self.client.get(url, headers=self._headers())
        if not resp.is_success:
            logger.error(
                "Zoho GET (bytes) %s failed (HTTP %d): %s",
                url, resp.status_code, resp.text[:1000],
            )
        resp.raise_for_status()
        return resp.content

    # ── Tickets ─────────────────────────────────────────────────────────

    def get_open_tickets(self) -> List[Dict[str, Any]]:
        """Fetch ALL open tickets from the configured department, paginating exhaustively."""
        all_tickets: List[Dict[str, Any]] = []
        page_from = 0
        limit = 100

        while True:
            params: Dict[str, Any] = {
                "status": "Open",
                "limit": limit,
                "from": page_from,
                "sortBy": "createdTime",
            }
            if self.department_id:
                params["departmentId"] = self.department_id

            data = self._get("/tickets", params=params)
            if data is None:
                break
            tickets = data.get("data", []) if isinstance(data, dict) else data
            if not tickets:
                break

            all_tickets.extend(tickets)
            logger.info("Fetched %d tickets (total so far: %d)", len(tickets), len(all_tickets))

            if len(tickets) < limit:
                break
            page_from += limit

        return all_tickets

    def get_ticket_details(self, ticket_id: str) -> Dict[str, Any]:
        return self._get(f"/tickets/{ticket_id}")

    # ── Threads ─────────────────────────────────────────────────────────

    def get_ticket_threads(self, ticket_id: str) -> List[Dict[str, Any]]:
        """Fetch all thread entries for a ticket."""
        data = self._get(f"/tickets/{ticket_id}/threads")
        return data.get("data", []) if isinstance(data, dict) else data

    def get_thread_detail(self, ticket_id: str, thread_id: str) -> Dict[str, Any]:
        return self._get(f"/tickets/{ticket_id}/threads/{thread_id}")

    # ── Attachments ─────────────────────────────────────────────────────

    def download_attachment(self, ticket_id: str, attachment_id: str) -> bytes:
        """Download attachment bytes by ticket + attachment ID."""
        url = f"{self.api_url}/api/v1/tickets/{ticket_id}/attachments/{attachment_id}/content"
        return self._get_bytes(url)

    def download_attachment_by_href(self, href: str) -> bytes:
        """Download attachment bytes using the direct href URL."""
        return self._get_bytes(href)

    # ── Forwarding ─────────────────────────────────────────────────────

    def send_forward(
        self,
        ticket_id: str,
        to: str,
        content_html: str,
        from_email: str,
        attachment_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Forward a ticket thread via Zoho Desk sendReply with isForward=true.

        Creates an outgoing forward thread within the existing ticket,
        preserving the ticket conversation history.

        ``from_email`` must be a support email address configured in Zoho Desk.
        """
        body: Dict[str, Any] = {
            "channel": "EMAIL",
            "to": to,
            "cc": "",
            "bcc": "",
            "fromEmailAddress": from_email,
            "content": content_html,
            "contentType": "html",
            "isForward": True,
            "isPrivate": False,
        }
        if attachment_ids:
            body["attachmentIds"] = attachment_ids

        result = self._post(f"/tickets/{ticket_id}/sendReply", body)
        logger.info(
            "Forwarded ticket %s to %s (thread_id=%s)",
            ticket_id, to, result.get("id"),
        )
        return result

    # ── Ticket updates ────────────────────────────────────────────────

    def close_ticket(self, ticket_id: str) -> Dict[str, Any]:
        """Close a ticket in Zoho Desk by setting its status to 'Closed'."""
        result = self._put(f"/tickets/{ticket_id}", {"status": "Closed"})
        logger.info("Closed ticket %s", ticket_id)
        return result

    # ── Normalized output ───────────────────────────────────────────────

    _DIRECTION_MAP = {
        "in": "inbound",
        "inbound": "inbound",
        "out": "outbound",
        "outbound": "outbound",
        "internal": "internal",
        "forward": "outbound",
    }

    def _normalize_direction(self, raw_direction: Optional[str]) -> str:
        if not raw_direction:
            return "inbound"
        return self._DIRECTION_MAP.get(raw_direction.lower().strip(), "unknown")

    def normalize_ticket(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        """Normalize a Zoho ticket into a stable contract for L5d."""
        return {
            "zoho_ticket_id": str(raw.get("id", "")),
            "subject": raw.get("subject"),
            "sender_email": raw.get("email"),
            "zoho_status": raw.get("status"),
            "zoho_created_time": raw.get("createdTime"),
            "zoho_department_id": raw.get("departmentId"),
        }

    def normalize_thread(self, raw: Dict[str, Any], index: int = 0) -> Dict[str, Any]:
        """Normalize a Zoho thread entry."""
        to_list = raw.get("to") or raw.get("toAddress")
        cc_list = raw.get("cc") or raw.get("ccAddress")
        return {
            "zoho_thread_id": str(raw.get("id", "")),
            "direction": self._normalize_direction(raw.get("direction")),
            "subject": raw.get("subject"),
            "from_email": raw.get("fromEmailAddress") or (raw.get("author", {}) or {}).get("email"),
            "to_addresses": "; ".join(to_list) if isinstance(to_list, list) else to_list,
            "cc_addresses": "; ".join(cc_list) if isinstance(cc_list, list) else cc_list,
            "content": raw.get("content") or raw.get("plainText"),
            "sent_at": raw.get("createdTime"),
            "zoho_created_time": raw.get("createdTime"),
            "has_attach": bool(raw.get("hasAttach")),
            "attachment_count": raw.get("attachmentCount", 0),
            "message_index": index,
        }

    def normalize_attachment_meta(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        """Normalize attachment metadata from a thread entry."""
        if logger.isEnabledFor(logging.DEBUG):
            logger.debug("Raw Zoho attachment keys: %s", list(raw.keys()))
        return {
            "zoho_attachment_id": str(raw.get("id", "")),
            "original_file_name": raw.get("name", "unknown"),
            "content_type": raw.get("contentType"),
            "file_size_bytes": raw.get("size"),
            "href": raw.get("href"),
        }

    def close(self) -> None:
        if hasattr(self, "client"):
            self.client.close()


_zoho_desk_client: Optional[ZohoDeskClient] = None


def get_zoho_desk_client() -> ZohoDeskClient:
    global _zoho_desk_client
    if _zoho_desk_client is None:
        _zoho_desk_client = ZohoDeskClient()
    return _zoho_desk_client
