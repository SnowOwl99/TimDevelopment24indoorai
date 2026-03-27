"""
Zoho Desk internal data-access endpoints.

These endpoints are internal-only (S2S) and expose normalized Zoho Desk
ticket/thread/attachment data to L5d workers.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel

from app.clients.zoho_desk import get_zoho_desk_client
from app.core.s2s_auth import require_internal_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/zoho-desk", tags=["zoho-desk"])


_FORWARDED_STATUS_CODES = {404, 410, 422}


def _handle_error(prefix: str, error: Exception) -> None:
    if isinstance(error, httpx.HTTPStatusError):
        upstream_code = error.response.status_code
        if upstream_code in _FORWARDED_STATUS_CODES:
            raise HTTPException(
                status_code=upstream_code,
                detail=f"{prefix}: upstream returned {upstream_code}",
            ) from error
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"{prefix}: upstream returned {upstream_code}",
        ) from error
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{prefix}: {str(error)}",
    ) from error


@router.get("/tickets")
async def get_open_tickets(
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Fetch all open tickets from Zoho Desk, paginating exhaustively. Returns normalized ticket list."""
    try:
        client = get_zoho_desk_client()
        raw_tickets = client.get_open_tickets()
        normalized = [client.normalize_ticket(t) for t in raw_tickets]
        return {"data": normalized, "count": len(normalized)}
    except Exception as e:
        logger.error("Error fetching Zoho tickets for service %s: %s", service_id, e, exc_info=True)
        _handle_error("Error fetching Zoho tickets", e)


@router.get("/tickets/{ticket_id}")
async def get_ticket_detail(
    ticket_id: str,
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Fetch a single ticket's details."""
    try:
        client = get_zoho_desk_client()
        raw = client.get_ticket_details(ticket_id)
        return client.normalize_ticket(raw)
    except Exception as e:
        logger.error("Error fetching Zoho ticket %s: %s", ticket_id, e, exc_info=True)
        _handle_error(f"Error fetching ticket {ticket_id}", e)


@router.get("/tickets/{ticket_id}/threads")
async def get_ticket_threads(
    ticket_id: str,
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Fetch all thread entries for a ticket, normalized with message content."""
    try:
        client = get_zoho_desk_client()
        raw_threads = client.get_ticket_threads(ticket_id)
        normalized = []
        for idx, t in enumerate(raw_threads):
            detail = client.get_thread_detail(ticket_id, str(t.get("id", "")))
            norm = client.normalize_thread(detail, index=idx)
            attachments = []
            if detail.get("attachments"):
                for att in detail["attachments"]:
                    attachments.append(client.normalize_attachment_meta(att))
            norm["attachments"] = attachments
            normalized.append(norm)
        return {"data": normalized, "count": len(normalized)}
    except Exception as e:
        logger.error("Error fetching threads for ticket %s: %s", ticket_id, e, exc_info=True)
        _handle_error(f"Error fetching threads for ticket {ticket_id}", e)


class ForwardRequest(BaseModel):
    to: str
    content_html: str
    from_email: str
    attachment_ids: Optional[list[str]] = None


@router.post("/tickets/{ticket_id}/forward")
async def forward_ticket(
    ticket_id: str,
    body: ForwardRequest,
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Forward a ticket to a recipient via Zoho Desk sendReply (isForward=true)."""
    try:
        client = get_zoho_desk_client()
        result = client.send_forward(
            ticket_id=ticket_id,
            to=body.to,
            content_html=body.content_html,
            attachment_ids=body.attachment_ids,
            from_email=body.from_email,
        )
        return {"data": result, "thread_id": result.get("id")}
    except Exception as e:
        logger.error(
            "Error forwarding ticket %s to %s: %s",
            ticket_id, body.to, e, exc_info=True,
        )
        _handle_error(f"Error forwarding ticket {ticket_id}", e)


@router.post("/tickets/{ticket_id}/close")
async def close_ticket(
    ticket_id: str,
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Close a ticket in Zoho Desk."""
    try:
        client = get_zoho_desk_client()
        result = client.close_ticket(ticket_id)
        return {"data": result}
    except Exception as e:
        logger.error("Error closing ticket %s: %s", ticket_id, e, exc_info=True)
        _handle_error(f"Error closing ticket {ticket_id}", e)


@router.get("/tickets/{ticket_id}/attachments/{attachment_id}/content")
async def download_attachment(
    ticket_id: str,
    attachment_id: str,
    href: str = Query(default=None, description="Direct download URL from attachment metadata (preferred)"),
    service_id: str = Depends(require_internal_auth),
) -> Response:
    """Download raw attachment bytes from Zoho Desk.

    Prefers the ``href`` query param (direct Zoho download URL from attachment
    metadata) because the standard ``/attachments/{id}/content`` path often
    returns 404 on Zoho EU.
    """
    try:
        client = get_zoho_desk_client()
        if href:
            content = client.download_attachment_by_href(href)
        else:
            content = client.download_attachment(ticket_id, attachment_id)
        return Response(
            content=content,
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="attachment-{attachment_id}"'},
        )
    except Exception as e:
        logger.error("Error downloading attachment %s/%s: %s", ticket_id, attachment_id, e, exc_info=True)
        _handle_error(f"Error downloading attachment {attachment_id}", e)
