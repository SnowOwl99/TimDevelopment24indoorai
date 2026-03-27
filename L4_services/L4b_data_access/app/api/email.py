"""L4b Email API router — thin proxy for sending email via Microsoft Graph."""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.clients.graph_email import GraphEmailClient, get_graph_email_client
from app.core.s2s_auth import require_internal_auth

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/email", tags=["email"], dependencies=[Depends(require_internal_auth)])


def _require_client() -> GraphEmailClient:
    client = get_graph_email_client()
    if client is None:
        raise HTTPException(status_code=503, detail="Graph email client not configured")
    return client


class SendEmailRequest(BaseModel):
    from_address: str = Field(default="no-reply@24indoor.com")
    to_addresses: list[str]
    cc_addresses: Optional[list[str]] = None
    subject: str
    body_html: str
    save_to_sent_items: bool = True


class SendEmailResponse(BaseModel):
    message_id: str
    status: str = "sent"


@router.post("/send", response_model=SendEmailResponse)
def send_email(request: SendEmailRequest, client: GraphEmailClient = Depends(_require_client)):
    try:
        message_id = client.send_email(
            from_address=request.from_address,
            to_addresses=request.to_addresses,
            subject=request.subject,
            body_html=request.body_html,
            cc_addresses=request.cc_addresses,
            save_to_sent_items=request.save_to_sent_items,
        )
        return SendEmailResponse(message_id=message_id, status="sent")
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        logger.exception("Failed to send email via Graph")
        raise HTTPException(status_code=502, detail=str(e))
